// SCRUM-169 (Ulukan): sending and opening chat files, and the agent's message history. The
// routes, the chat service and the disk are real; only the database is a small fake.
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { existsSync, readdirSync, readFileSync, rmSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { io as connectClient } from 'socket.io-client';
import app from '../../src/app.js';
import { attachChatSocket } from '../../src/realtime/chatSocket.js';
import { getHistory } from '../../src/services/chat.service.js';
import { signToken } from '../../src/utils/jwt.js';
import { hashGuestToken } from '../../src/utils/chatRules.js';

// The uploads go to a temporary folder. Set before config/env.js is imported.
const dir = await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  process.env.UPLOADS_DIR = mkdtempSync(`${tmpdir()}/crema-chat-files-`);
  return process.env.UPLOADS_DIR;
});

// db('table').where(...)...: records the calls and answers from the rows below. Rows come back
// camelCase, like db/knex.js does for the real database.
const fake = vi.hoisted(() => ({ chats: [], messages: [], files: [], failInsert: false }));
vi.mock('../../src/db/knex.js', () => {
  const camelKey = (key) => key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
  const camel = (row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [camelKey(key), value]));

  function answer(table, calls) {
    const args = (name) => calls.find(([call]) => call === name)?.slice(1);
    const where = args('where');
    const id = typeof where?.[0] === 'object' ? where[0].id : where?.[1];
    const inserted = args('insert')?.[0];

    if (table.startsWith('chat_conversations')) {
      return args('update') ? 1 : fake.chats.find((chat) => chat.id === id);
    }
    if (table === 'chat_messages') {
      const message = { id: fake.messages.length + 1, ...camel(inserted), createdAt: '2026-12-31T10:00:00.000Z' };
      fake.messages.push(message);
      return [message];
    }
    if (table === 'chat_attachments') {
      if (fake.failInsert) throw new Error('connection lost');
      const file = { id: fake.files.length + 1, ...camel(inserted) };
      fake.files.push(file);
      const columns = args('returning')[0].map(camelKey);
      return [Object.fromEntries(columns.map((column) => [column, file[column]]))];
    }
    if (table === 'chat_attachments as a') {
      const file = fake.files.find((row) => row.id === id);
      return file && { ...file, conversationId: fake.messages.find((m) => m.id === file.messageId).conversationId };
    }
    if (table === 'chat_messages as m') {
      return fake.messages
        .filter((message) => message.conversationId === id)
        .map((message) => {
          const { id: fileId = null, fileName = null, mimeType = null, sizeBytes = null } =
            fake.files.find((file) => file.messageId === message.id) ?? {};
          return { ...message, fileId, fileName, mimeType, sizeBytes };
        });
    }
    throw new Error(`No fake for ${table}`);
  }

  const db = (table) => {
    const calls = [];
    const chain = new Proxy(
      {},
      {
        get: (_, name) =>
          name === 'then'
            ? (resolve, reject) => Promise.resolve().then(() => answer(table, calls)).then(resolve, reject)
            : (...args) => (calls.push([name, ...args]), chain),
      },
    );
    return chain;
  };
  db.fn = { now: () => 'now()' };
  db.transaction = (callback) => callback(db);
  return { default: db };
});

let server;
let url;

beforeAll(async () => {
  await new Promise((resolve) => (server = app.listen(0, resolve)));
  app.set('io', attachChatSocket(server));
  url = `http://localhost:${server.address().port}`;
});

afterAll(async () => {
  await app.get('io').close(); // the sockets and the HTTP server
  rmSync(dir, { recursive: true, force: true });
});

const GUEST = 'g'.repeat(48);
const bearer = (id, role) => ({ Authorization: `Bearer ${signToken({ id, role })}` });
const customer = bearer(7, 'CUSTOMER');
const otherCustomer = bearer(8, 'CUSTOMER');
const agent = bearer(9, 'SUPPORT_AGENT');
const otherAgent = bearer(10, 'SUPPORT_AGENT');
const manager = bearer(2, 'PRODUCT_MANAGER');
const guest = { 'X-Guest-Token': GUEST };
const wrongGuest = { 'X-Guest-Token': 'x'.repeat(48) };

const pdf = Buffer.from('%PDF-1.7 a small invoice');
const png = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n', 'latin1'), Buffer.from('pixels')]);
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.from('frames')]);

const savedFiles = () => (existsSync(path.join(dir, 'chat')) ? readdirSync(path.join(dir, 'chat')) : []);

beforeEach(() => {
  // Chat 4: customer 7 with agent 9. Chat 5: a guest with agent 9.
  fake.chats = [
    { id: 4, status: 'ACTIVE', customerId: 7, customerName: 'Ada', agentId: 9, guestToken: null },
    { id: 5, status: 'ACTIVE', customerId: null, customerName: null, agentId: 9, guestToken: hashGuestToken(GUEST) },
  ];
  fake.messages = [];
  fake.files = [];
  fake.failInsert = false;
  savedFiles().forEach((name) => unlinkSync(path.join(dir, 'chat', name)));
});

const send = (who, buffer, fileName, { chat = 4, body } = {}) => {
  const req = request(server).post(`/api/chat/attachments?conversationId=${chat}`).set(who);
  if (body !== undefined) req.field('body', body);
  return buffer ? req.attach('file', buffer, fileName) : req;
};

describe('POST /api/chat/attachments', () => {
  it('saves a customer\'s PDF and answers the message with its file', async () => {
    const res = await send(customer, pdf, 'invoice.pdf', { body: '  My invoice ' });
    expect(res.status).toBe(201);
    expect(res.body.message).toMatchObject({
      conversationId: 4,
      senderType: 'CUSTOMER',
      senderId: 7,
      body: 'My invoice',
      attachment: { id: 1, fileName: 'invoice.pdf', mimeType: 'application/pdf', sizeBytes: pdf.length },
    });
    expect(Object.keys(res.body.message.attachment).sort()).toEqual(['fileName', 'id', 'mimeType', 'sizeBytes']);
    expect(savedFiles()).toHaveLength(1);
    expect(readFileSync(path.join(dir, 'chat', savedFiles()[0]))).toEqual(pdf);
  });

  it('takes an image from a guest and a video from the agent, without a text', async () => {
    const image = await send(guest, png, 'machine.png', { chat: 5 });
    expect(image.status).toBe(201);
    expect(image.body.message).toMatchObject({ senderId: null, body: '', attachment: { mimeType: 'image/png' } });

    const video = await send(agent, mp4, 'how-to.mp4', { chat: 5 });
    expect(video.status).toBe(201);
    expect(video.body.message).toMatchObject({ senderType: 'AGENT', attachment: { mimeType: 'video/mp4' } });
  });

  it('keeps Turkish letters in the file name', async () => {
    const res = await send(customer, pdf, 'şubat faturası.pdf');
    expect(res.body.message.attachment.fileName).toBe('şubat faturası.pdf');
  });

  it('checks the content, not the name: a script called .png is refused', async () => {
    const res = await send(customer, Buffer.from('<script>alert(1)</script>'), 'photo.png');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Only PDF files, images and videos can be sent');
    expect(savedFiles()).toEqual([]);
    expect(fake.messages).toEqual([]);
  });

  it('refuses a file over 20 MB with 413', async () => {
    const big = Buffer.concat([pdf, Buffer.alloc(20 * 1024 * 1024)]);
    const res = await send(customer, big, 'big.pdf');
    expect(res.status).toBe(413);
    expect(res.body.error).toBe('The file is too big. The limit is 20 MB.');
    expect(savedFiles()).toEqual([]);
  });

  it('lets only the people in the chat send, before the file is read', async () => {
    expect((await send({}, pdf, 'a.pdf')).status).toBe(401);
    expect((await send({ Authorization: 'Bearer forged' }, pdf, 'a.pdf')).status).toBe(401);
    for (const who of [otherCustomer, otherAgent, manager, wrongGuest, guest]) {
      expect((await send(who, pdf, 'a.pdf')).status).toBe(403);
    }
    expect((await send(customer, pdf, 'a.pdf', { chat: 99 })).status).toBe(404);
    expect(savedFiles()).toEqual([]);
  });

  it('answers 409 when the chat has ended', async () => {
    fake.chats[0].status = 'CLOSED';
    const res = await send(customer, pdf, 'a.pdf');
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('This chat is closed');
  });

  // Answering while a big upload is still on its way cuts the connection, and the browser then
  // shows "cannot reach the server" instead of the reason.
  it('still gets its answer to the sender of a big file it refuses early', async () => {
    const big = Buffer.concat([pdf, Buffer.alloc(19 * 1024 * 1024)]);
    fake.chats[0].status = 'CLOSED';
    expect((await send(customer, big, 'big.pdf')).status).toBe(409);
    expect((await send(otherCustomer, big, 'big.pdf')).status).toBe(403);
    expect((await send({}, big, 'big.pdf')).status).toBe(401);
    expect((await send(customer, big, 'big.pdf', { chat: 'abc' })).status).toBe(400);
  });

  it('answers 400 without a file, with a bad chat id or with a text that is too long', async () => {
    const noFile = await send(customer, null, null, { body: 'Hi' });
    expect(noFile.status).toBe(400);
    expect(noFile.body.error).toBe('Choose a file to send');
    expect((await request(server).post('/api/chat/attachments?conversationId=4').set(customer)).status).toBe(400);
    expect((await send(customer, pdf, 'a.pdf', { chat: 'abc' })).status).toBe(400);
    expect((await send(customer, pdf, 'a.pdf', { body: 'x'.repeat(2001) })).status).toBe(400);
    const wrongField = await request(server)
      .post('/api/chat/attachments?conversationId=4')
      .set(customer)
      .attach('photo', pdf, 'a.pdf');
    expect(wrongField.status).toBe(400);
    expect(savedFiles()).toEqual([]);
  });

  it('leaves no file behind when the database fails', async () => {
    fake.failInsert = true;
    expect((await send(customer, pdf, 'a.pdf')).status).toBe(500);
    expect(savedFiles()).toEqual([]);
  });

  it('shows the file to both sides at once', async () => {
    const connect = (auth) =>
      new Promise((resolve) => {
        const client = connectClient(url, { path: '/api/socket.io', auth, transports: ['websocket'], forceNew: true });
        client.on('connect', () => resolve(client));
      });
    const token = (id, role) => signToken({ id, role });
    // The rooms are tested in chatSocket.test.js; here both sockets are put in chat 4's room.
    const clients = await Promise.all([
      connect({ token: token(7, 'CUSTOMER') }),
      connect({ token: token(9, 'SUPPORT_AGENT') }),
    ]);
    app.get('io').socketsJoin('chat:4');
    const heard = clients.map((client) => new Promise((resolve) => client.once('message:send', resolve)));

    const { body } = await send(customer, pdf, 'invoice.pdf');
    for (const event of await Promise.all(heard)) {
      expect(event.message).toEqual(body.message);
      expect(event.conversation).toMatchObject({ id: 4, status: 'ACTIVE' });
    }
    clients.forEach((client) => client.disconnect());
  });
});

describe('GET /api/chat/attachments/:id', () => {
  const open = (who, id = 1) => request(server).get(`/api/chat/attachments/${id}`).set(who).buffer(true);

  it('opens the file for the customer, the guest and the agent of the chat', async () => {
    await send(customer, pdf, 'invoice.pdf');
    await send(guest, png, 'makine ş.png', { chat: 5 });

    for (const who of [customer, agent]) {
      const res = await open(who, 1);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cache-control']).toContain('private');
      expect(res.headers['content-length']).toBe(String(pdf.length));
    }
    for (const who of [guest, agent]) {
      const res = await open(who, 2);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('image/png');
      expect(res.headers['content-disposition']).toBe("attachment; filename*=UTF-8''makine%20%C5%9F.png");
      expect(res.body).toEqual(png);
    }
  });

  it('keeps everyone else out', async () => {
    await send(customer, pdf, 'invoice.pdf');
    expect((await open({})).status).toBe(401);
    for (const who of [otherCustomer, otherAgent, manager, guest, wrongGuest]) {
      expect((await open(who)).status).toBe(403);
    }
  });

  it('answers 404 for an unknown file, or one that is gone from the disk', async () => {
    expect((await open(customer, 99)).status).toBe(404);
    await send(customer, pdf, 'invoice.pdf');
    unlinkSync(path.join(dir, 'chat', savedFiles()[0]));
    const res = await open(customer);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'File not found' });
  });
});

describe('getHistory (messages:get)', () => {
  const viewer = (id) => ({ user: { id, role: 'SUPPORT_AGENT' } });

  it('gives the agent every message of their own chat, with the files', async () => {
    await send(customer, pdf, 'invoice.pdf', { body: 'Look' });
    fake.messages.push({ id: 2, conversationId: 4, senderType: 'AGENT', senderId: 9, body: 'Thanks' });
    const { conversation, messages } = await getHistory(4, viewer(9));
    expect(conversation).toMatchObject({ id: 4, agentId: 9 });
    expect(messages).toMatchObject([
      { id: 1, body: 'Look', attachment: { id: 1, fileName: 'invoice.pdf', mimeType: 'application/pdf' } },
      { id: 2, body: 'Thanks', attachment: null },
    ]);
  });

  it('refuses another agent, and any agent before the chat is claimed', async () => {
    await expect(getHistory(4, viewer(10))).rejects.toMatchObject({ status: 403 });
    fake.chats[0] = { ...fake.chats[0], status: 'WAITING', agentId: null };
    await expect(getHistory(4, viewer(9))).rejects.toMatchObject({ status: 403 });
  });
});
