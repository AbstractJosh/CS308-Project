// Sprint 4 (Ulukan, SCRUM-123): live chat over Socket.IO, on the API's own port (handbook 4.1,
// 7.7 and 8). Every client event answers through its acknowledgement callback, like an HTTP
// response: the data, or { error, status, details? }. Contract in docs/API.md "Chat".
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { forbidden, HttpError, unauthorized } from '../utils/httpError.js';
import { verifyToken } from '../utils/jwt.js';
import { chatEmptySchema, chatMessageSchema, chatStartSchema, chatTargetSchema } from '../utils/validators.js';
import * as chatService from '../services/chat.service.js';

// Through Vite in development: /api is forwarded with ws: true (vite.config.js).
export const CHAT_SOCKET_PATH = '/api/socket.io';
export const AGENTS_ROOM = 'agents';
export const roomOf = (conversationId) => `chat:${conversationId}`;

// Handshake auth: { token } for a customer or support agent, { guestToken? } for a guest (no
// token yet before their first chat). Managers and bad tokens are refused (connect_error).
export function identify(auth = {}) {
  if (auth.token) {
    let payload;
    try {
      payload = verifyToken(auth.token);
    } catch {
      throw unauthorized();
    }
    if (payload.role !== 'CUSTOMER' && payload.role !== 'SUPPORT_AGENT') {
      throw forbidden();
    }
    return { user: { id: payload.sub, role: payload.role } };
  }
  const { guestToken } = auth;
  return { guestToken: typeof guestToken === 'string' && guestToken ? guestToken : undefined };
}

// 20 new chats per 15 minutes per IP, so a guest cannot flood the agents' queue.
// ponytail: in memory, one server process; a shared store if the API ever runs twice.
const START_LIMIT = 20;
const START_WINDOW_MS = 15 * 60 * 1000;
const starts = new Map();
export function allowStart(ip, now = Date.now()) {
  if (env.nodeEnv === 'test') return true;
  const entry = starts.get(ip);
  if (!entry || entry.resetAt <= now) {
    starts.set(ip, { count: 1, resetAt: now + START_WINDOW_MS });
    return true;
  }
  entry.count += 1;
  return entry.count <= START_LIMIT;
}

// Registers one client event: validates the payload with a zod schema, runs the handler and
// answers through the ack, the way validate() and errorHandler.js do for HTTP.
export function on(socket, event, schema, handler) {
  socket.on(event, async (...args) => {
    const ack = typeof args.at(-1) === 'function' ? args.pop() : () => {};
    try {
      const parsed = schema.safeParse(args[0] ?? {});
      if (!parsed.success) {
        const details = parsed.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message }));
        return ack({ error: details[0]?.message || 'Invalid input', status: 400, details });
      }
      return ack(await handler(parsed.data));
    } catch (err) {
      if (err instanceof HttpError) return ack({ error: err.message, status: err.status });
      if (env.nodeEnv !== 'test') console.error(err);
      return ack({ error: 'Something went wrong. Please try again.', status: 500 });
    }
  });
}

// SCRUM-124: every agent gets the whole queue again after any change to it.
async function sendQueue(io) {
  io.to(AGENTS_ROOM).emit('queue:update', { conversations: await chatService.listQueue() });
}

const forAgents = (socket) => {
  if (socket.data.viewer.user?.role !== 'SUPPORT_AGENT') throw new HttpError(403, 'You do not have permission to do this');
};

async function registerChatEvents(io, socket) {
  const viewer = () => socket.data.viewer;

  // chat:start {} resumes the current chat; chat:start { body } starts one (or continues it).
  // The socket joins the chat's room, so it gets the chat's live events.
  on(socket, 'chat:start', chatStartSchema, async ({ body }) => {
    if (!body) {
      const current = await chatService.resumeConversation(viewer());
      if (current.conversation) socket.join(roomOf(current.conversation.id));
      return current;
    }
    if (!allowStart(socket.handshake.address)) {
      throw new HttpError(429, 'Too many chats started. Please try again later.');
    }
    const { created, conversation, messages, message, guestToken } = await chatService.startConversation(viewer(), body);
    if (guestToken) socket.data.viewer = { guestToken };
    socket.join(roomOf(conversation.id));
    // SCRUM-124: the message goes live to the chat; a new chat also changes the agents' queue.
    socket.to(roomOf(conversation.id)).emit('message:send', { conversation, message });
    if (created) await sendQueue(io);
    return guestToken ? { conversation, messages, guestToken } : { conversation, messages };
  });

  // SCRUM-124: the message reaches everyone in the chat, the sender too (clients drop doubles by id).
  on(socket, 'message:send', chatMessageSchema, async ({ conversationId, body }) => {
    const { conversation, message } = await chatService.sendMessage(conversationId, viewer(), body);
    io.to(roomOf(conversationId)).emit('message:send', { conversation, message });
    return { message };
  });

  on(socket, 'chat:claim', chatTargetSchema, async ({ conversationId }) => {
    forAgents(socket);
    const claimed = await chatService.claimConversation(conversationId, viewer());
    socket.join(roomOf(conversationId));
    io.to(roomOf(conversationId)).emit('chat:claim', { conversation: claimed.conversation });
    await sendQueue(io);
    return claimed;
  });

  on(socket, 'chat:close', chatTargetSchema, async ({ conversationId }) => {
    const { conversation, closed } = await chatService.closeConversation(conversationId, viewer());
    if (closed) {
      io.to(roomOf(conversationId)).emit('chat:close', { conversation });
      await sendQueue(io);
    }
    return { conversation };
  });

  // SCRUM-125: the customer's profile, orders, cart and wishlist for the agent's side panel.
  on(socket, 'context:get', chatTargetSchema, async ({ conversationId }) => {
    forAgents(socket);
    return chatService.getCustomerContext(conversationId);
  });

  // SCRUM-169: the messages of a chat this agent claimed, again after a page reload.
  on(socket, 'messages:get', chatTargetSchema, async ({ conversationId }) => {
    forAgents(socket);
    return chatService.getHistory(conversationId, viewer());
  });

  on(socket, 'queue:update', chatEmptySchema, async () => {
    forAgents(socket);
    return { conversations: await chatService.listQueue() };
  });

  // Agents hear the queue, and after a reconnect they rejoin the chats they claimed.
  // Registered after the events, so nothing the client sends meanwhile is lost.
  if (viewer().user?.role === 'SUPPORT_AGENT') {
    socket.join(AGENTS_ROOM);
    try {
      (await chatService.activeChatIds(viewer().user.id)).forEach((id) => socket.join(roomOf(id)));
    } catch (err) {
      if (env.nodeEnv !== 'test') console.error(err);
    }
  }
}

// Call once with the HTTP server (server.js).
export function attachChatSocket(server) {
  const io = new Server(server, { path: CHAT_SOCKET_PATH, cors: { origin: env.clientUrl } });
  io.use((socket, next) => {
    try {
      socket.data.viewer = identify(socket.handshake.auth);
      next();
    } catch (err) {
      next(err);
    }
  });
  io.on('connection', (socket) => registerChatEvents(io, socket));
  return io;
}
