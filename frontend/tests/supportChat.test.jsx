import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { io } from 'socket.io-client';
import SupportChat, { CHAT_SOCKET_PATH, GUEST_CHAT_KEY } from '../src/components/SupportChat.jsx';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { authApi } from '../src/api/endpoints.js';
import { tokenStore } from '../src/api/client.js';

// SCRUM-128: the support chat in the corner. socket.io-client is replaced by a fake socket:
// `answers` holds what the server answers to each event, and serverSends() plays a live event.
vi.mock('socket.io-client', () => ({ io: vi.fn() }));

let socket;
let answers;
let sent;

function fakeSocket(options) {
  const handlers = {};
  const fake = {
    auth: options.auth,
    on: (event, handler) => {
      handlers[event] = handler;
      return fake;
    },
    timeout: () => fake,
    emitWithAck: async (event, payload) => {
      sent.push([event, payload]);
      const answer = answers[event];
      return typeof answer === 'function' ? answer(payload) : answer;
    },
    disconnect: vi.fn(),
    connect: () => act(async () => handlers.connect()),
    serverSends: (event, data) => act(() => handlers[event](data)),
  };
  return fake;
}

const waiting = { id: 4, status: 'WAITING', customerId: null, customerName: 'Guest', agentId: null };
const hello = { id: 1, conversationId: 4, senderType: 'CUSTOMER', senderId: null, body: 'Hello', createdAt: '2026-12-08T10:00:00Z' };
const reply = { id: 2, conversationId: 4, senderType: 'AGENT', senderId: 9, body: 'Hi, how can I help?', createdAt: '2026-12-08T10:01:00Z' };
const none = { conversation: null, messages: [] };

async function renderChat(user) {
  if (user) {
    tokenStore.set('login-token');
    vi.spyOn(authApi, 'me').mockResolvedValue({ user });
  }
  render(
    <AuthProvider>
      <SupportChat />
    </AuthProvider>,
  );
  if (user?.role !== 'CUSTOMER' && user) return;
  await waitFor(() => expect(io).toHaveBeenCalled());
  await socket.connect();
}

beforeEach(() => {
  answers = { 'chat:start': none };
  sent = [];
  io.mockImplementation((options) => {
    socket = fakeSocket(options);
    return socket;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  io.mockReset();
});

describe('support chat widget', () => {
  it('starts collapsed and opens and closes with the round button', async () => {
    const user = userEvent.setup();
    await renderChat();
    const toggle = screen.getByRole('button', { name: 'Open support chat' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'Support chat' })).not.toBeInTheDocument();

    await user.click(toggle);
    expect(screen.getByRole('region', { name: 'Support chat' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveFocus();

    await user.click(screen.getAllByRole('button', { name: 'Minimise support chat' })[0]);
    expect(screen.queryByRole('region', { name: 'Support chat' })).not.toBeInTheDocument();
  });

  it('connects a guest to the chat socket and asks for the current chat', async () => {
    await renderChat();
    expect(io).toHaveBeenCalledWith({ path: CHAT_SOCKET_PATH, auth: { guestToken: undefined } });
    expect(sent).toEqual([['chat:start', {}]]);
  });

  it('lets a guest start a chat and keeps the guest token for later', async () => {
    const user = userEvent.setup();
    await renderChat();
    answers['chat:start'] = { conversation: waiting, messages: [hello], guestToken: 'secret' };

    await user.click(screen.getByRole('button', { name: 'Open support chat' }));
    await user.type(screen.getByRole('textbox', { name: 'Message' }), '  Hello {enter}');

    expect(sent.at(-1)).toEqual(['chat:start', { body: 'Hello' }]);
    expect(await screen.findByText('Hello')).toBeInTheDocument();
    expect(screen.getByText('Waiting for a support agent')).toBeInTheDocument();
    expect(localStorage.getItem(GUEST_CHAT_KEY)).toBe('secret');
    expect(socket.auth).toEqual({ guestToken: 'secret' });
  });

  it('shows a live reply, with a dot on the button while the chat is collapsed', async () => {
    const user = userEvent.setup();
    localStorage.setItem(GUEST_CHAT_KEY, 'secret');
    answers['chat:start'] = { conversation: waiting, messages: [hello] };
    await renderChat();
    expect(socket.auth).toEqual({ guestToken: 'secret' });

    socket.serverSends('chat:claim', { conversation: { ...waiting, status: 'ACTIVE', agentId: 9 } });
    socket.serverSends('message:send', { conversation: { ...waiting, status: 'ACTIVE', agentId: 9 }, message: reply });

    await user.click(screen.getByRole('button', { name: 'Open support chat, new reply' }));
    expect(screen.getByText('Hi, how can I help?')).toBeInTheDocument();
    expect(screen.getByText('A support agent is with you')).toBeInTheDocument();

    // Reading the reply clears the dot.
    await user.click(screen.getAllByRole('button', { name: 'Minimise support chat' })[0]);
    expect(screen.getByRole('button', { name: 'Open support chat' })).toBeInTheDocument();
  });

  it('continues a customer\'s open chat with message:send and their login', async () => {
    const user = userEvent.setup();
    const mine = { ...waiting, customerId: 1, customerName: 'Demo Customer' };
    answers['chat:start'] = { conversation: mine, messages: [hello] };
    answers['message:send'] = { message: { ...hello, id: 3, body: 'Any news?' } };
    await renderChat({ id: 1, name: 'Demo Customer', role: 'CUSTOMER' });
    expect(io).toHaveBeenLastCalledWith({ path: CHAT_SOCKET_PATH, auth: { token: 'login-token' } });

    await user.click(screen.getByRole('button', { name: 'Open support chat' }));
    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'Any news?{enter}');

    expect(sent.at(-1)).toEqual(['message:send', { conversationId: 4, body: 'Any news?' }]);
    expect(await screen.findByText('Any news?')).toBeInTheDocument();
  });

  it('shows the server\'s error and keeps the draft', async () => {
    const user = userEvent.setup();
    await renderChat();
    answers['chat:start'] = { error: 'Too many chats started. Please try again later.', status: 429 };

    await user.click(screen.getByRole('button', { name: 'Open support chat' }));
    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'Hello{enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many chats started');
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('Hello');
  });

  it('lets the customer end the chat', async () => {
    const user = userEvent.setup();
    answers['chat:start'] = { conversation: waiting, messages: [hello] };
    answers['chat:close'] = { conversation: { ...waiting, status: 'CLOSED' } };
    await renderChat();

    await user.click(screen.getByRole('button', { name: 'Open support chat' }));
    await user.click(screen.getByRole('button', { name: 'End chat' }));
    expect(sent.at(-1)).toEqual(['chat:close', { conversationId: 4 }]);
    expect(await screen.findByText('This chat has ended')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveAttribute('placeholder', 'Start a new chat…');
  });

  it('forgets a saved guest token that no longer opens a chat', async () => {
    localStorage.setItem(GUEST_CHAT_KEY, 'old');
    await renderChat();
    expect(localStorage.getItem(GUEST_CHAT_KEY)).toBeNull();
  });

  it('is not shown to staff and opens no socket', async () => {
    await renderChat({ id: 9, name: 'Support Agent', role: 'SUPPORT_AGENT' });
    await waitFor(() => expect(authApi.me).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('button', { name: /support chat/ })).not.toBeInTheDocument());
    expect(io).not.toHaveBeenCalled();
  });
});
