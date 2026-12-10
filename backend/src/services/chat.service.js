// Sprint 4 (Ulukan, SCRUM-123): live chat between a customer or guest and a support agent
// (req 13, handbook 7.7). The Socket.IO events in realtime/chatSocket.js call these functions;
// the access rules are in utils/chatRules.js. Contract in docs/API.md "Chat".
import db from '../db/knex.js';
import { forbidden, notFound, unauthorized } from '../utils/httpError.js';
import { canRead, canStart, hashGuestToken, newGuestToken } from '../utils/chatRules.js';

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

// Message objects: { id, conversationId, senderType, senderId, body, createdAt }, oldest first.
export const getMessages = (conversationId) =>
  db('chat_messages').where({ conversation_id: conversationId }).orderBy('id', 'asc').select(MESSAGE_COLUMNS);

export async function addMessage(trx, conversationId, viewer, body) {
  const senderType = viewer.user?.role === 'SUPPORT_AGENT' ? 'AGENT' : 'CUSTOMER';
  const [message] = await trx('chat_messages')
    .insert({ conversation_id: conversationId, sender_type: senderType, sender_id: viewer.user?.id ?? null, body })
    .returning(MESSAGE_COLUMNS);
  await trx('chat_conversations').where({ id: conversationId }).update({ updated_at: trx.fn.now() });
  return message;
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
