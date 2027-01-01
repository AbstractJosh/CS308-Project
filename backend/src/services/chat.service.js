// Sprint 4 (Ulukan, SCRUM-123): live chat between a customer or guest and a support agent
// (req 13, handbook 7.7). The Socket.IO events in realtime/chatSocket.js call these functions;
// the access rules are in utils/chatRules.js. Contract in docs/API.md "Chat".
import db from '../db/knex.js';
import { conflict, forbidden, notFound, unauthorized } from '../utils/httpError.js';
import {
  canClaim,
  canClose,
  canRead,
  canSend,
  canStart,
  hashGuestToken,
  isInChat,
  newGuestToken,
} from '../utils/chatRules.js';
import { deleteChatFile, saveChatFile } from '../utils/chatFiles.js';
import { getCart } from './cart.service.js';
import { listOrders } from './order.service.js';
import { getWishlist } from './wishlist.service.js';

const RULE_COLUMNS = ['id', 'status', 'customer_id', 'agent_id', 'guest_token'];
const MESSAGE_COLUMNS = ['id', 'conversation_id', 'sender_type', 'sender_id', 'body', 'created_at'];

// Conversation objects: { id, status, customerId, customerName, agentId, createdAt, updatedAt }.
// They never carry the guest token.
export function conversations() {
  return db('chat_conversations as cv')
    .leftJoin('users as u', 'u.id', 'cv.customer_id')
    .select('cv.id', 'cv.status', 'cv.customer_id', 'u.name as customer_name', 'cv.agent_id', 'cv.created_at', 'cv.updated_at');
}

export const toConversation = (row) => ({ ...row, customerName: row.customerName ?? 'Guest' });

export async function getConversation(id) {
  return toConversation(await conversations().where('cv.id', id).first());
}

// Message objects: { id, conversationId, senderType, senderId, body, createdAt, attachment },
// oldest first. attachment (SCRUM-169) is { id, fileName, mimeType, sizeBytes } or null.
export async function getMessages(conversationId) {
  const rows = await db('chat_messages as m')
    .leftJoin('chat_attachments as a', 'a.message_id', 'm.id')
    .where('m.conversation_id', conversationId)
    .orderBy('m.id', 'asc')
    .select(MESSAGE_COLUMNS.map((column) => `m.${column}`))
    .select('a.id as file_id', 'a.file_name', 'a.mime_type', 'a.size_bytes');
  return rows.map(({ fileId, fileName, mimeType, sizeBytes, ...message }) => ({
    ...message,
    attachment: fileId ? { id: fileId, fileName, mimeType, sizeBytes } : null,
  }));
}

export async function addMessage(trx, conversationId, viewer, body) {
  const senderType = viewer.user?.role === 'SUPPORT_AGENT' ? 'AGENT' : 'CUSTOMER';
  const [message] = await trx('chat_messages')
    .insert({ conversation_id: conversationId, sender_type: senderType, sender_id: viewer.user?.id ?? null, body })
    .returning(MESSAGE_COLUMNS);
  await trx('chat_conversations').where({ id: conversationId }).update({ updated_at: trx.fn.now() });
  return { ...message, attachment: null };
}

// The chat's row for the rules. No login and no guest token: 401. Unknown id: 404.
// Someone else's chat: 403.
export async function loadFor(id, viewer) {
  if (!viewer.user && !viewer.guestToken) throw unauthorized();
  const row = await db('chat_conversations').where({ id }).first(RULE_COLUMNS);
  if (!row) throw notFound('Conversation not found');
  if (!canRead(row, viewer)) throw forbidden();
  return row;
}

// The viewer's current chat row, or undefined: a customer's chat that is not closed, or the
// guest's chat for their token (closed too, so the guest sees that it ended).
function currentChat(viewer, { openOnly }) {
  const query = db('chat_conversations');
  if (viewer.user) query.where({ customer_id: viewer.user.id }).whereNot({ status: 'CLOSED' });
  else if (viewer.guestToken) {
    query.where({ guest_token: hashGuestToken(viewer.guestToken) });
    if (openOnly) query.whereNot({ status: 'CLOSED' });
  } else return undefined;
  return query.first('id');
}

// chat:start without a body: the current chat and its messages, or { conversation: null }.
export async function resumeConversation(viewer) {
  if (!canStart(viewer)) throw forbidden('Only customers and guests can start a chat');
  const row = await currentChat(viewer, { openOnly: false });
  if (!row) return { conversation: null, messages: [] };
  return { conversation: await getConversation(row.id), messages: await getMessages(row.id) };
}

// chat:start { body }: continues the current open chat, or starts a WAITING one. A guest who
// starts a new chat gets a new guestToken, once (only its hash is stored).
export async function startConversation(viewer, body) {
  if (!canStart(viewer)) throw forbidden('Only customers and guests can start a chat');
  const open = await currentChat(viewer, { openOnly: true });
  const guestToken = viewer.user || open ? undefined : newGuestToken();

  const { id, message } = await db.transaction(async (trx) => {
    let conversationId = open?.id;
    if (!conversationId) {
      [{ id: conversationId }] = await trx('chat_conversations')
        .insert({
          customer_id: viewer.user?.id ?? null,
          guest_token: guestToken ? hashGuestToken(guestToken) : null,
        })
        .returning('id');
    }
    const sender = guestToken ? { guestToken } : viewer;
    return { id: conversationId, message: await addMessage(trx, conversationId, sender, body) };
  });

  return {
    created: !open,
    conversation: await getConversation(id),
    messages: await getMessages(id),
    message,
    guestToken,
  };
}

// Closed: 409. An agent who has not claimed it: 403.
export async function checkCanSend(id, viewer) {
  const row = await loadFor(id, viewer);
  if (row.status === 'CLOSED') throw conflict('This chat is closed');
  if (!canSend(row, viewer)) throw forbidden('Claim this chat before you reply');
}

// SCRUM-124: message:send { conversationId, body }.
export async function sendMessage(id, viewer, body) {
  await checkCanSend(id, viewer);
  const message = await db.transaction((trx) => addMessage(trx, id, viewer, body));
  return { conversation: await getConversation(id), message };
}

// SCRUM-169: a message with a file { buffer, fileName, mimeType }; body may be ''. Checked again
// here, because the chat may have ended while the file was on its way.
export async function sendFile(id, viewer, body, { buffer, fileName, mimeType }) {
  await checkCanSend(id, viewer);
  const storagePath = await saveChatFile(buffer);
  try {
    const message = await db.transaction(async (trx) => {
      const sent = await addMessage(trx, id, viewer, body);
      const [attachment] = await trx('chat_attachments')
        .insert({
          message_id: sent.id,
          file_name: fileName,
          mime_type: mimeType,
          size_bytes: buffer.length,
          storage_path: storagePath,
        })
        .returning(['id', 'file_name', 'mime_type', 'size_bytes']);
      return { ...sent, attachment };
    });
    return { conversation: await getConversation(id), message };
  } catch (err) {
    await deleteChatFile(storagePath).catch(() => {});
    throw err;
  }
}

// SCRUM-169: a file for the people in its chat: { fileName, mimeType, storagePath, ... }.
export async function getFile(id, viewer) {
  const file = await db('chat_attachments as a')
    .join('chat_messages as m', 'm.id', 'a.message_id')
    .where('a.id', id)
    .first('m.conversation_id', 'a.file_name', 'a.mime_type', 'a.storage_path');
  if (!file) throw notFound('File not found');
  if (!isInChat(await loadFor(file.conversationId, viewer), viewer)) throw forbidden();
  return file;
}

// SCRUM-169: messages:get { conversationId }: every message of a chat for the agent who claimed
// it. chat:claim gives them only once.
export async function getHistory(id, viewer) {
  if (!isInChat(await loadFor(id, viewer), viewer)) throw forbidden('Only the agent who claimed this chat can read it');
  return { conversation: await getConversation(id), messages: await getMessages(id) };
}

// SCRUM-124: chat:claim { conversationId }. The update only matches a WAITING row, so two
// agents can never both claim it; the second gets 409.
export async function claimConversation(id, viewer) {
  const row = await loadFor(id, viewer);
  if (!canClaim(row, viewer)) throw conflict('This chat is no longer waiting');
  const updated = await db('chat_conversations')
    .where({ id, status: 'WAITING' })
    .update({ status: 'ACTIVE', agent_id: viewer.user.id, updated_at: db.fn.now() });
  if (updated !== 1) throw conflict('This chat is no longer waiting');
  return { conversation: await getConversation(id), messages: await getMessages(id) };
}

// SCRUM-124: chat:close { conversationId }: the owner or the agent who claimed it.
// Closing twice is fine; closed tells the caller whether anything changed.
export async function closeConversation(id, viewer) {
  const row = await loadFor(id, viewer);
  if (!canClose(row, viewer)) throw forbidden();
  if (row.status === 'CLOSED') return { conversation: await getConversation(id), closed: false };
  await db('chat_conversations').where({ id }).update({ status: 'CLOSED', updated_at: db.fn.now() });
  return { conversation: await getConversation(id), closed: true };
}

// SCRUM-124: queue:update. Every chat that is not closed, oldest first: agents show the WAITING
// ones as the queue and their own ACTIVE ones as their chats.
export async function listQueue() {
  const rows = await conversations()
    .whereNot('cv.status', 'CLOSED')
    .orderBy([{ column: 'cv.created_at' }, { column: 'cv.id' }]);
  return rows.map(toConversation);
}

// The ACTIVE chats an agent claimed, so a reconnecting agent rejoins their rooms.
export async function activeChatIds(agentId) {
  const rows = await db('chat_conversations').where({ agent_id: agentId, status: 'ACTIVE' }).select('id');
  return rows.map((row) => row.id);
}

// SCRUM-125: context:get { conversationId }, read-only facts for the support agent next to the
// chat (handbook 7.7: profile, cart, orders with their delivery status, wishlist).
// A guest has no account: customer null and nothing else.
export async function getCustomerContext(id) {
  const row = await db('chat_conversations as cv')
    .leftJoin('users as u', 'u.id', 'cv.customer_id')
    .where('cv.id', id)
    .first('cv.customer_id', 'u.name', 'u.email', 'u.home_address');
  if (!row) throw notFound('Conversation not found');
  if (!row.customerId) return { customer: null, orders: [], cart: null, wishlist: [] };

  const userId = row.customerId;
  const [orders, cart, wishlist] = await Promise.all([listOrders(userId), getCart(userId), getWishlist(userId)]);
  return { customer: { id: userId, name: row.name, email: row.email, homeAddress: row.homeAddress }, orders, cart, wishlist };
}
