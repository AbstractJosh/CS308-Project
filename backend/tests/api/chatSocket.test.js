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
