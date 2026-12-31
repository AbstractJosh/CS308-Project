// SCRUM-123 (Ulukan): the live chat's Socket.IO server on a real HTTP server, with real
// socket.io-client connections. The chat service is mocked, so these tests check only the
// socket layer: who may connect, payload validation, the ack answers and the rooms.
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { createServer } from 'node:http';
import { io as connectClient } from 'socket.io-client';
import { signToken } from '../../src/utils/jwt.js';
import { forbidden } from '../../src/utils/httpError.js';
import * as chatService from '../../src/services/chat.service.js';
import { attachChatSocket, CHAT_SOCKET_PATH } from '../../src/realtime/chatSocket.js';

vi.mock('../../src/services/chat.service.js', () => ({
  resumeConversation: vi.fn(),
  startConversation: vi.fn(),
  // SCRUM-124
  sendMessage: vi.fn(),
  claimConversation: vi.fn(),
  closeConversation: vi.fn(),
  listQueue: vi.fn(),
  activeChatIds: vi.fn(),
  // SCRUM-125
  getCustomerContext: vi.fn(),
  // SCRUM-169
  getHistory: vi.fn(),
}));

let server;
let url;
let clients = [];

beforeAll(async () => {
  server = createServer();
  attachChatSocket(server);
  await new Promise((resolve) => server.listen(0, resolve));
  url = `http://localhost:${server.address().port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  vi.resetAllMocks();
  chatService.activeChatIds.mockResolvedValue([]);
  chatService.listQueue.mockResolvedValue([]);
});

afterEach(() => {
  clients.forEach((client) => client.disconnect());
  clients = [];
});

const token = (id, role) => signToken({ id, role });

// Resolves with the connected client, or rejects with the connect_error message.
function connect(auth = {}) {
  const client = connectClient(url, { path: CHAT_SOCKET_PATH, auth, transports: ['websocket'], forceNew: true });
  clients.push(client);
  return new Promise((resolve, reject) => {
    client.on('connect', () => resolve(client));
    client.on('connect_error', (err) => reject(err.message));
  });
}

const waiting = { id: 4, status: 'WAITING', customerId: 7, customerName: 'Ada', agentId: null };
const hello = { id: 1, conversationId: 4, senderType: 'CUSTOMER', senderId: 7, body: 'Hello' };

describe('connecting', () => {
  it('lets customers, support agents and guests in', async () => {
    await expect(connect({ token: token(7, 'CUSTOMER') })).resolves.toBeTruthy();
    await expect(connect({ token: token(9, 'SUPPORT_AGENT') })).resolves.toBeTruthy();
    await expect(connect({})).resolves.toBeTruthy();
    await expect(connect({ guestToken: 'abc' })).resolves.toBeTruthy();
  });

  it('refuses a forged login token and the managers', async () => {
    await expect(connect({ token: 'forged' })).rejects.toBe('Please log in first');
    await expect(connect({ token: token(2, 'PRODUCT_MANAGER') })).rejects.toBe('You do not have permission to do this');
    await expect(connect({ token: token(3, 'SALES_MANAGER') })).rejects.toBe('You do not have permission to do this');
  });
});

describe('chat:start', () => {
  it('resumes the customer\'s current chat with {}', async () => {
    chatService.resumeConversation.mockResolvedValue({ conversation: waiting, messages: [hello] });
    const client = await connect({ token: token(7, 'CUSTOMER') });
    const answer = await client.emitWithAck('chat:start', {});
    expect(answer).toEqual({ conversation: waiting, messages: [hello] });
    expect(chatService.resumeConversation).toHaveBeenCalledWith({ user: { id: 7, role: 'CUSTOMER' } });
  });

  it('starts a guest chat, answers the guest token once and remembers it on the socket', async () => {
    chatService.startConversation.mockResolvedValue({
      conversation: { ...waiting, customerId: null, customerName: 'Guest' },
      messages: [hello],
      guestToken: 'secret',
    });
    chatService.resumeConversation.mockResolvedValue({ conversation: null, messages: [] });
    const client = await connect({});

    const answer = await client.emitWithAck('chat:start', { body: '  Hello ' });
    expect(answer.guestToken).toBe('secret');
    expect(chatService.startConversation).toHaveBeenCalledWith({ guestToken: undefined }, 'Hello');

    await client.emitWithAck('chat:start', {});
    expect(chatService.resumeConversation).toHaveBeenCalledWith({ guestToken: 'secret' });
  });

  it('answers 400 with details for a bad body', async () => {
    const client = await connect({ token: token(7, 'CUSTOMER') });
    for (const body of ['   ', 5, 'x'.repeat(2001)]) {
      const answer = await client.emitWithAck('chat:start', { body });
      expect(answer.status).toBe(400);
      expect(answer.details[0].field).toBe('body');
    }
    expect(chatService.startConversation).not.toHaveBeenCalled();
  });

  it('passes the service\'s 403 for an agent through the ack', async () => {
    chatService.startConversation.mockRejectedValue(forbidden('Only customers and guests can start a chat'));
    const client = await connect({ token: token(9, 'SUPPORT_AGENT') });
    const answer = await client.emitWithAck('chat:start', { body: 'Hi' });
    expect(answer).toEqual({ error: 'Only customers and guests can start a chat', status: 403 });
  });

  it('hides unexpected errors behind a 500', async () => {
    chatService.resumeConversation.mockRejectedValue(new Error('connection refused'));
    const client = await connect({ token: token(7, 'CUSTOMER') });
    const answer = await client.emitWithAck('chat:start', {});
    expect(answer).toEqual({ error: 'Something went wrong. Please try again.', status: 500 });
  });
});

// SCRUM-124: live events. Resolves with the event's payload, or 'nothing' after a short wait.
function next(client, event, ms = 300) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve('nothing'), ms);
    client.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

const active = { ...waiting, status: 'ACTIVE', agentId: 9 };
const reply = { id: 2, conversationId: 4, senderType: 'AGENT', senderId: 9, body: 'On its way' };

// A customer in chat 4 and the agent who claimed it, both in the chat's room.
async function claimedChat() {
  chatService.resumeConversation.mockResolvedValue({ conversation: waiting, messages: [hello] });
  chatService.claimConversation.mockResolvedValue({ conversation: active, messages: [hello] });
  const customer = await connect({ token: token(7, 'CUSTOMER') });
  const agent = await connect({ token: token(9, 'SUPPORT_AGENT') });
  await customer.emitWithAck('chat:start', {});
  await agent.emitWithAck('chat:claim', { conversationId: 4 });
  return { customer, agent };
}

describe('live chat events', () => {
  it('tells every agent about a new chat with queue:update', async () => {
    chatService.startConversation.mockResolvedValue({ created: true, conversation: waiting, messages: [hello], message: hello });
    chatService.listQueue.mockResolvedValue([waiting]);
    const agent = await connect({ token: token(9, 'SUPPORT_AGENT') });
    const customer = await connect({ token: token(7, 'CUSTOMER') });

    const queued = next(agent, 'queue:update');
    await customer.emitWithAck('chat:start', { body: 'Hello' });
    expect(await queued).toEqual({ conversations: [waiting] });
  });

  it('chat:claim answers the chat and tells the customer and the other agents', async () => {
    chatService.resumeConversation.mockResolvedValue({ conversation: waiting, messages: [hello] });
    chatService.claimConversation.mockResolvedValue({ conversation: active, messages: [hello] });
    chatService.listQueue.mockResolvedValue([active]);
    const customer = await connect({ token: token(7, 'CUSTOMER') });
    const agent = await connect({ token: token(9, 'SUPPORT_AGENT') });
    const otherAgent = await connect({ token: token(10, 'SUPPORT_AGENT') });
    await customer.emitWithAck('chat:start', {});

    const claimedForCustomer = next(customer, 'chat:claim');
    const queueForOther = next(otherAgent, 'queue:update');
    const answer = await agent.emitWithAck('chat:claim', { conversationId: 4 });

    expect(answer).toEqual({ conversation: active, messages: [hello] });
    expect(chatService.claimConversation).toHaveBeenCalledWith(4, { user: { id: 9, role: 'SUPPORT_AGENT' } });
    expect(await claimedForCustomer).toEqual({ conversation: active });
    expect(await queueForOther).toEqual({ conversations: [active] });
  });

  it('message:send reaches everyone in the chat and nobody else', async () => {
    const { customer, agent } = await claimedChat();
    const stranger = await connect({ token: token(8, 'CUSTOMER') });
    chatService.sendMessage.mockResolvedValue({ conversation: active, message: reply });

    const toCustomer = next(customer, 'message:send');
    const toAgent = next(agent, 'message:send');
    const toStranger = next(stranger, 'message:send');
    const answer = await agent.emitWithAck('message:send', { conversationId: 4, body: 'On its way' });

    expect(answer).toEqual({ message: reply });
    expect(await toCustomer).toEqual({ conversation: active, message: reply });
    expect(await toAgent).toEqual({ conversation: active, message: reply });
    expect(await toStranger).toBe('nothing');
  });

  it('chat:close tells the chat and the agents once', async () => {
    const { customer, agent } = await claimedChat();
    const closed = { ...active, status: 'CLOSED' };
    chatService.closeConversation.mockResolvedValue({ conversation: closed, closed: true });

    const toAgent = next(agent, 'chat:close');
    const queue = next(agent, 'queue:update');
    expect(await customer.emitWithAck('chat:close', { conversationId: 4 })).toEqual({ conversation: closed });
    expect(await toAgent).toEqual({ conversation: closed });
    expect(await queue).toEqual({ conversations: [] });

    chatService.closeConversation.mockResolvedValue({ conversation: closed, closed: false });
    const again = next(agent, 'chat:close');
    await customer.emitWithAck('chat:close', { conversationId: 4 });
    expect(await again).toBe('nothing');
  });

  it('keeps chat:claim and queue:update for support agents', async () => {
    const customer = await connect({ token: token(7, 'CUSTOMER') });
    expect((await customer.emitWithAck('chat:claim', { conversationId: 4 })).status).toBe(403);
    expect((await customer.emitWithAck('queue:update', {})).status).toBe(403);
    expect(chatService.claimConversation).not.toHaveBeenCalled();
    expect(chatService.listQueue).not.toHaveBeenCalled();
  });

  it('answers 400 for a bad conversation id', async () => {
    const agent = await connect({ token: token(9, 'SUPPORT_AGENT') });
    for (const conversationId of [undefined, 'abc', 0, 1.5]) {
      const answer = await agent.emitWithAck('message:send', { conversationId, body: 'Hi' });
      expect(answer.status).toBe(400);
      expect(answer.details[0].field).toBe('conversationId');
    }
  });

  it('puts a reconnecting agent back into the chats they claimed', async () => {
    chatService.activeChatIds.mockResolvedValue([4]);
    chatService.resumeConversation.mockResolvedValue({ conversation: active, messages: [] });
    chatService.sendMessage.mockResolvedValue({ conversation: active, message: hello });
    const agent = await connect({ token: token(9, 'SUPPORT_AGENT') });
    const customer = await connect({ token: token(7, 'CUSTOMER') });
    await customer.emitWithAck('chat:start', {});
    await new Promise((resolve) => setTimeout(resolve, 50));

    const toAgent = next(agent, 'message:send');
    await customer.emitWithAck('message:send', { conversationId: 4, body: 'Hello' });
    expect(await toAgent).toEqual({ conversation: active, message: hello });
  });
});

// SCRUM-125: the agent's side panel.
describe('context:get', () => {
  it('answers the customer, orders, cart and wishlist to a support agent', async () => {
    const context = {
      customer: { id: 7, name: 'Ada', email: 'ada@example.com', homeAddress: 'Tuzla, Istanbul' },
      orders: [{ id: 1, status: 'IN_TRANSIT' }],
      cart: { items: [], itemCount: 0, subtotal: 0 },
      wishlist: [],
    };
    chatService.getCustomerContext.mockResolvedValue(context);
    const agent = await connect({ token: token(9, 'SUPPORT_AGENT') });
    expect(await agent.emitWithAck('context:get', { conversationId: 4 })).toEqual(context);
    expect(chatService.getCustomerContext).toHaveBeenCalledWith(4);
  });

  it('keeps it from customers and guests', async () => {
    const customer = await connect({ token: token(7, 'CUSTOMER') });
    const guest = await connect({ guestToken: 'abc' });
    expect((await customer.emitWithAck('context:get', { conversationId: 4 })).status).toBe(403);
    expect((await guest.emitWithAck('context:get', { conversationId: 4 })).status).toBe(403);
    expect(chatService.getCustomerContext).not.toHaveBeenCalled();
  });
});

// SCRUM-169: the messages of a claimed chat again, for example after the agent reloads the page.
describe('messages:get', () => {
  it('answers the chat and its messages to the agent', async () => {
    chatService.getHistory.mockResolvedValue({ conversation: active, messages: [hello, reply] });
    const agent = await connect({ token: token(9, 'SUPPORT_AGENT') });
    expect(await agent.emitWithAck('messages:get', { conversationId: 4 })).toEqual({
      conversation: active,
      messages: [hello, reply],
    });
    expect(chatService.getHistory).toHaveBeenCalledWith(4, { user: { id: 9, role: 'SUPPORT_AGENT' } });
  });

  it('keeps it from customers and guests', async () => {
    const customer = await connect({ token: token(7, 'CUSTOMER') });
    const guest = await connect({ guestToken: 'abc' });
    expect((await customer.emitWithAck('messages:get', { conversationId: 4 })).status).toBe(403);
    expect((await guest.emitWithAck('messages:get', { conversationId: 4 })).status).toBe(403);
    expect(chatService.getHistory).not.toHaveBeenCalled();
  });
});
