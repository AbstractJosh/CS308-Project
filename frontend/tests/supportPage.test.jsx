import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { io } from 'socket.io-client';
import SupportPage from '../src/pages/SupportPage.jsx';
import { CHAT_SOCKET_PATH } from '../src/components/SupportChat.jsx';
import { tokenStore } from '../src/api/client.js';

vi.mock('socket.io-client', () => ({ io: vi.fn() }));
vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: () => ({ user: { id: 9, name: 'Support Agent', role: 'SUPPORT_AGENT' } }),
}));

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

const NOTE = 'Messages from before this page was loaded are not shown. New messages appear here.';
const times = { createdAt: '2026-12-22T10:00:00Z', updatedAt: '2026-12-22T10:00:00Z' };
const waiting = { id: 4, status: 'WAITING', customerId: null, customerName: 'Guest', agentId: null, ...times };
const claimed = { ...waiting, status: 'ACTIVE', agentId: 9 };
const mine = { id: 5, status: 'ACTIVE', customerId: 1, customerName: 'Demo Customer', agentId: 9, ...times };
const others = { id: 6, status: 'ACTIVE', customerId: 2, customerName: 'Other Customer', agentId: 12, ...times };
const hello = { id: 1, conversationId: 4, senderType: 'CUSTOMER', senderId: null, body: 'Hello', createdAt: '2026-12-22T10:00:00Z' };
const reply = { id: 2, conversationId: 4, senderType: 'AGENT', senderId: 9, body: 'How can I help?', createdAt: '2026-12-22T10:01:00Z' };
const question = { id: 3, conversationId: 5, senderType: 'CUSTOMER', senderId: 1, body: 'Any news?', createdAt: '2026-12-22T10:02:00Z' };

async function renderPage(conversations = [waiting, mine, others]) {
  answers['queue:update'] = { conversations };
  render(<SupportPage />);
  await socket.connect();
}

async function claimChat(user) {
  await user.click(screen.getByRole('button', { name: 'Claim chat #4' }));
  await screen.findByRole('textbox', { name: 'Reply' });
}

function chatPanel() {
  return within(screen.getByRole('region', { name: 'Open chat' }));
}

beforeEach(() => {
  tokenStore.set('login-token');
  answers = { 'chat:claim': { conversation: claimed, messages: [hello] } };
  sent = [];
  io.mockImplementation((options) => {
    socket = fakeSocket(options);
    return socket;
  });
});

afterEach(() => {
  tokenStore.clear();
  io.mockReset();
});

describe('SupportPage', () => {
  it('connects with the login token and lists waiting chats and the agent\'s own chats', async () => {
    await renderPage();
    expect(io).toHaveBeenCalledWith({ path: CHAT_SOCKET_PATH, auth: { token: 'login-token' } });
    expect(sent).toEqual([['queue:update', {}]]);
    expect(screen.getByRole('heading', { name: 'Chat queue' })).toBeInTheDocument();

    const queue = within(screen.getByRole('region', { name: 'Waiting (1)' }));
    expect(queue.getByText('Guest')).toBeInTheDocument();
    expect(queue.getByRole('button', { name: 'Claim chat #4' })).toBeEnabled();
    const own = within(screen.getByRole('region', { name: 'Your chats (1)' }));
    expect(own.getByRole('button', { name: 'Open chat #5' })).toHaveTextContent('Demo Customer');
    expect(screen.queryByText('Other Customer')).not.toBeInTheDocument();
  });

  it('shows empty texts when there are no chats', async () => {
    await renderPage([]);
    expect(screen.getByText('No one is waiting.')).toBeInTheDocument();
    expect(screen.getByText('You have no open chats.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'No chat open' })).toBeInTheDocument();
  });

  it('shows the connection status and the server\'s connect error', async () => {
    answers['queue:update'] = { conversations: [] };
    render(<SupportPage />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Connecting to the chat server…');

    socket.serverSends('connect_error', new Error('Please log in again'));
    expect(status).toHaveTextContent('Please log in again');

    await socket.connect();
    expect(status).toHaveTextContent('Connected. New chats show up here by themselves.');

    socket.serverSends('disconnect');
    expect(status).toHaveTextContent('Connecting to the chat server…');
  });

  it('claims a waiting chat and shows its messages and the reply box', async () => {
    const user = userEvent.setup();
    await renderPage();
    await claimChat(user);

    expect(sent.at(-1)).toEqual(['chat:claim', { conversationId: 4 }]);
    expect(chatPanel().getByText('Hello')).toBeInTheDocument();
    expect(chatPanel().getByText('Active')).toHaveClass('status-pill', 'status-delivered');
  });

  it('shows an error when another agent already took the chat', async () => {
    const user = userEvent.setup();
    answers['chat:claim'] = { error: 'This chat is no longer waiting', status: 409 };
    await renderPage();
    await user.click(screen.getByRole('button', { name: 'Claim chat #4' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This chat is no longer waiting');
    expect(screen.getByRole('heading', { name: 'No chat open' })).toBeInTheDocument();
  });

  it('sends a trimmed reply and shows it only once', async () => {
    const user = userEvent.setup();
    answers['message:send'] = { message: reply };
    await renderPage();
    await claimChat(user);
    const input = screen.getByRole('textbox', { name: 'Reply' });
    await user.type(input, '  How can I help?  ');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(sent.at(-1)).toEqual(['message:send', { conversationId: 4, body: 'How can I help?' }]);
    expect(await screen.findByText('How can I help?')).toBeInTheDocument();
    socket.serverSends('message:send', { conversation: claimed, message: reply });
    expect(screen.getAllByText('How can I help?')).toHaveLength(1);
    expect(input).toHaveValue('');
  });

  it('shows the error and keeps the draft when a reply fails', async () => {
    const user = userEvent.setup();
    answers['message:send'] = { error: 'This chat is closed', status: 409 };
    await renderPage();
    await claimChat(user);
    await user.type(screen.getByRole('textbox', { name: 'Reply' }), 'Hi{enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('This chat is closed');
    expect(screen.getByRole('textbox', { name: 'Reply' })).toHaveValue('Hi');
  });

  it('shows a live customer message in the open chat', async () => {
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole('button', { name: 'Open chat #5' }));
    socket.serverSends('message:send', { conversation: mine, message: question });

    expect(chatPanel().getByText('Any news?')).toBeInTheDocument();
    expect(screen.queryByText('New message')).not.toBeInTheDocument();
  });

  it('marks a chat that is not open until the agent opens it', async () => {
    const user = userEvent.setup();
    await renderPage();
    socket.serverSends('message:send', { conversation: mine, message: question });
    const button = screen.getByRole('button', { name: 'Open chat #5' });
    expect(within(button).getByText('New message')).toBeInTheDocument();

    await user.click(button);
    expect(screen.queryByText('New message')).not.toBeInTheDocument();
    expect(chatPanel().getByText('Any news?')).toBeInTheDocument();
  });

  it('replaces the lists when the server sends a new queue', async () => {
    await renderPage([]);
    socket.serverSends('queue:update', { conversations: [{ ...waiting, id: 7 }] });
    expect(screen.getByRole('button', { name: 'Claim chat #7' })).toBeInTheDocument();
    expect(screen.queryByText('No one is waiting.')).not.toBeInTheDocument();
  });

  it('ends the open chat', async () => {
    const user = userEvent.setup();
    answers['chat:close'] = { conversation: { ...claimed, status: 'CLOSED' } };
    await renderPage();
    await claimChat(user);
    await user.click(screen.getByRole('button', { name: 'End chat' }));

    expect(sent.at(-1)).toEqual(['chat:close', { conversationId: 4 }]);
    expect(await screen.findByText('This chat has ended.')).toBeInTheDocument();
    expect(screen.getByText('Ended')).toHaveClass('status-cancelled');
    expect(screen.queryByRole('textbox', { name: 'Reply' })).not.toBeInTheDocument();
  });

  it('shows that the customer ended the chat', async () => {
    const user = userEvent.setup();
    await renderPage();
    await claimChat(user);
    socket.serverSends('chat:close', { conversation: { ...claimed, status: 'CLOSED' } });

    expect(screen.getByText('This chat has ended.')).toBeInTheDocument();
    expect(screen.getByText('Ended')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Reply' })).not.toBeInTheDocument();
  });

  it('explains missing history only for chats that were not claimed on this page', async () => {
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole('button', { name: 'Open chat #5' }));
    expect(screen.getByText(NOTE)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Claim chat #4' }));
    expect(await screen.findByText('Hello')).toBeInTheDocument();
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });
});
