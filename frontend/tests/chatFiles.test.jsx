import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { io } from 'socket.io-client';
import SupportChat, { GUEST_CHAT_KEY } from '../src/components/SupportChat.jsx';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { authApi } from '../src/api/endpoints.js';
import { tokenStore } from '../src/api/client.js';

// SCRUM-169: files in the support chat. The socket is a fake (as in supportChat.test.jsx) and so
// is fetch: `uploads` holds the files sent, and every GET answers the file's content.
vi.mock('socket.io-client', () => ({ io: vi.fn() }));

const waiting = { id: 4, status: 'WAITING', customerId: null, customerName: 'Guest', agentId: null };
const hello = { id: 1, conversationId: 4, senderType: 'CUSTOMER', senderId: null, body: 'Hello', createdAt: '2026-12-31T10:00:00Z', attachment: null };
const image = { id: 11, fileName: 'machine.png', mimeType: 'image/png', sizeBytes: 5 };
const manual = { id: 12, fileName: 'manual.pdf', mimeType: 'application/pdf', sizeBytes: 5 };
const withFile = (id, attachment, body = '') => ({ ...hello, id, body, attachment });

let handlers;
let answers;
let sent;
let uploads;
let opened;
let uploadAnswer;

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  handlers = {};
  sent = [];
  uploads = [];
  opened = [];
  answers = { 'chat:start': { conversation: waiting, messages: [hello] } };
  uploadAnswer = json(201, { message: withFile(2, image) });
  io.mockImplementation(() => {
    const socket = {
      on: (event, handler) => ((handlers[event] = handler), socket),
      timeout: () => socket,
      emitWithAck: async (event, payload) => (sent.push([event, payload]), answers[event]),
      disconnect: vi.fn(),
    };
    return socket;
  });
  vi.stubGlobal('fetch', vi.fn(async (url, { method, headers, body }) => {
    if (method === 'POST') {
      uploads.push({ url, headers, file: body.get('file'), body: body.get('body') });
      return uploadAnswer;
    }
    opened.push({ url, headers });
    return { ok: true, status: 200, blob: async () => new Blob(['bytes']) };
  }));
  URL.createObjectURL = vi.fn(() => 'blob:chat-file');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  io.mockReset();
});

// Opens the chat as a guest with a chat, or as a logged-in customer.
async function openChat({ customer = false } = {}) {
  const user = userEvent.setup({ applyAccept: false });
  if (customer) {
    tokenStore.set('login-token');
    vi.spyOn(authApi, 'me').mockResolvedValue({ user: { id: 1, name: 'Ada', role: 'CUSTOMER' } });
  } else {
    localStorage.setItem(GUEST_CHAT_KEY, 'secret');
  }
  render(
    <AuthProvider>
      <SupportChat />
    </AuthProvider>,
  );
  await waitFor(() => expect(io).toHaveBeenCalled());
  await act(async () => handlers.connect());
  await user.click(screen.getByRole('button', { name: 'Open support chat' }));
  return user;
}

const pick = (user, file) => user.upload(screen.getByLabelText('File to send'), file);
const sendButton = () => screen.getByRole('button', { name: 'Send message' });
const png = () => new File(['bytes'], 'machine.png', { type: 'image/png' });

describe('files in the support chat', () => {
  it('sends a guest\'s image with the text next to it and shows a preview', async () => {
    const user = await openChat();
    await pick(user, png());
    expect(screen.getByText('machine.png')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Message' }), ' It leaks ');
    uploadAnswer = json(201, { message: withFile(2, image, 'It leaks') });
    await user.click(sendButton());

    expect(await screen.findByRole('img', { name: 'machine.png' })).toHaveAttribute('src', 'blob:chat-file');
    expect(screen.getByText('It leaks')).toBeInTheDocument();
    expect(uploads).toHaveLength(1);
    expect(uploads[0]).toMatchObject({ url: '/api/chat/attachments?conversationId=4', body: 'It leaks' });
    expect(uploads[0].file.name).toBe('machine.png');
    expect(uploads[0].headers['X-Guest-Token']).toBe('secret');
    // The browser sets the multipart Content-Type itself, with its boundary.
    expect(uploads[0].headers).not.toHaveProperty('Content-Type');
    expect(opened[0]).toMatchObject({ url: '/api/chat/attachments/11', headers: { 'X-Guest-Token': 'secret' } });
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Remove machine.png' })).not.toBeInTheDocument();
  });

  it('uses the login of a customer', async () => {
    const user = await openChat({ customer: true });
    await pick(user, png());
    await user.click(sendButton());
    await screen.findByRole('img', { name: 'machine.png' });
    expect(uploads[0].headers).toEqual({ Authorization: 'Bearer login-token' });
    expect(opened[0].headers).toEqual({ Authorization: 'Bearer login-token' });
  });

  it('starts a chat first when a new visitor sends only a file', async () => {
    answers['chat:start'] = { conversation: null, messages: [] };
    const user = await openChat();
    answers['chat:start'] = { conversation: waiting, messages: [{ ...hello, body: 'machine.png' }], guestToken: 'new' };
    await pick(user, png());
    await user.click(sendButton());

    await screen.findByRole('img', { name: 'machine.png' });
    expect(sent.at(-1)).toEqual(['chat:start', { body: 'machine.png' }]);
    expect(uploads[0]).toMatchObject({ url: '/api/chat/attachments?conversationId=4', body: '' });
    expect(uploads[0].headers['X-Guest-Token']).toBe('new');
  });

  it('refuses a wrong type and a file that is too big before sending', async () => {
    const user = await openChat();
    await pick(user, new File(['MZ'], 'setup.exe', { type: 'application/x-msdownload' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Only PDF files, images and videos can be sent');
    expect(sendButton()).toBeDisabled();

    const big = png();
    Object.defineProperty(big, 'size', { value: 20 * 1024 * 1024 + 1 });
    await pick(user, big);
    expect(screen.getByRole('alert')).toHaveTextContent('The file is too big. The limit is 20 MB.');
    expect(sendButton()).toBeDisabled();
    expect(uploads).toEqual([]);

    await pick(user, png());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove machine.png' }));
    expect(sendButton()).toBeDisabled();
  });

  it('shows the server\'s error and keeps the file and the text', async () => {
    const user = await openChat();
    uploadAnswer = json(400, { error: 'Only PDF files, images and videos can be sent' });
    await pick(user, png());
    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'Look');
    await user.click(sendButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Only PDF files, images and videos can be sent');
    expect(screen.getByRole('button', { name: 'Remove machine.png' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('Look');
  });

  it('opens a PDF from the agent in a new tab', async () => {
    const tab = { location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(tab);
    const user = await openChat();
    act(() => handlers['message:send']({ conversation: waiting, message: { ...withFile(3, manual), senderType: 'AGENT' } }));
    // Nothing is downloaded until it is clicked.
    expect(opened).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Open manual.pdf' }));
    await waitFor(() => expect(tab.location.href).toBe('blob:chat-file'));
    expect(opened[0].url).toBe('/api/chat/attachments/12');
  });

  it('closes the tab and says why when a file cannot be opened', async () => {
    const tab = { location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(tab);
    answers['chat:start'] = { conversation: waiting, messages: [withFile(3, manual)] };
    const user = await openChat();
    fetch.mockResolvedValue(json(404, { error: 'File not found' }));
    await user.click(screen.getByRole('button', { name: 'Open manual.pdf' }));
    expect(await screen.findByText('File not found')).toBeInTheDocument();
    expect(tab.close).toHaveBeenCalled();
  });
});
