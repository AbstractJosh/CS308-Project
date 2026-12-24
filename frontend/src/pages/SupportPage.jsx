import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { tokenStore } from '../api/client.js';
import { CHAT_SOCKET_PATH } from '../components/SupportChat.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import './SupportPage.css';

const ANSWER_TIMEOUT_MS = 10000;
const SERVER_DOWN = 'Cannot reach the server right now. Please try again in a moment.';

function timeOf(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

async function ask(socket, event, payload) {
  try {
    return await socket.timeout(ANSWER_TIMEOUT_MS).emitWithAck(event, payload);
  } catch {
    return { error: SERVER_DOWN, status: 0 };
  }
}

function withMessage(messagesById, chatId, message) {
  const list = messagesById[chatId] ?? [];
  if (list.some((item) => item.id === message.id)) return messagesById;
  return { ...messagesById, [chatId]: [...list, message] };
}

export default function SupportPage() {
  const { user } = useAuth();
  const [connected, setConnected] = useState(false);
  const [connectError, setConnectError] = useState('');
  const [conversations, setConversations] = useState([]);
  const [openChat, setOpenChat] = useState(null);
  const [messagesById, setMessagesById] = useState({});
  const [historyIds, setHistoryIds] = useState([]);
  const [unreadIds, setUnreadIds] = useState([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const socketRef = useRef(null);
  const openIdRef = useRef(null);
  const listRef = useRef(null);
  openIdRef.current = openChat ? openChat.id : null;

  const waiting = conversations.filter((item) => item.status === 'WAITING');
  const mine = conversations.filter((item) => item.status === 'ACTIVE' && item.agentId === user.id);
  const messages = openChat ? (messagesById[openChat.id] ?? []) : [];
  const hasHistory = openChat ? historyIds.includes(openChat.id) : false;

  useEffect(() => {
    const socket = io({ path: CHAT_SOCKET_PATH, auth: { token: tokenStore.get() } });
    socketRef.current = socket;

    function updateOpenChat(data) {
      if (data.conversation.id === openIdRef.current) setOpenChat(data.conversation);
    }

    socket.on('connect', async () => {
      setConnected(true);
      setConnectError('');
      const answer = await ask(socket, 'queue:update', {});
      if (!answer.error) setConversations(answer.conversations);
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', (err) => {
      setConnected(false);
      setConnectError(err.message);
    });
    socket.on('queue:update', (data) => setConversations(data.conversations));
    socket.on('message:send', (data) => {
      const chatId = data.conversation.id;
      setMessagesById((current) => withMessage(current, chatId, data.message));
      updateOpenChat(data);
      if (data.message.senderType === 'CUSTOMER' && chatId !== openIdRef.current) {
        setUnreadIds((ids) => (ids.includes(chatId) ? ids : [...ids, chatId]));
      }
    });
    socket.on('chat:claim', updateOpenChat);
    socket.on('chat:close', updateOpenChat);

    return () => {
      socket.disconnect();
    };
  }, [user.id]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length, openChat?.id]);

  async function claim(conversation) {
    setError('');
    const answer = await ask(socketRef.current, 'chat:claim', { conversationId: conversation.id });
    if (answer.error) {
      setError(answer.error);
      return;
    }
    setMessagesById((current) => ({ ...current, [conversation.id]: answer.messages }));
    setHistoryIds((ids) => [...ids, conversation.id]);
    setDraft('');
    setOpenChat(answer.conversation);
  }

  function openMine(conversation) {
    setOpenChat(conversation);
    setUnreadIds((ids) => ids.filter((id) => id !== conversation.id));
    setError('');
    setDraft('');
  }

  async function send(event) {
    event.preventDefault();
    const body = draft.trim();
    const chatId = openChat.id;
    if (!body || sending || !connected) return;
    setSending(true);
    setError('');
    const answer = await ask(socketRef.current, 'message:send', { conversationId: chatId, body });
    setSending(false);
    if (!answer.error) setMessagesById((current) => withMessage(current, chatId, answer.message));
    if (openIdRef.current !== chatId) return;
    if (answer.error) setError(answer.error);
    else setDraft('');
  }

  async function endChat() {
    const chatId = openChat.id;
    setError('');
    const answer = await ask(socketRef.current, 'chat:close', { conversationId: chatId });
    if (openIdRef.current !== chatId) return;
    if (answer.error) setError(answer.error);
    else setOpenChat(answer.conversation);
  }

  let statusText = 'Connecting to the chat server…';
  if (connected) statusText = 'Connected. New chats show up here by themselves.';
  else if (connectError) statusText = connectError;

  const errorText = error && (
    <p className="field-error" role="alert">
      {error}
    </p>
  );

  return (
    <section className="section">
      <div className="container">
        <p className="eyebrow">Support</p>
        <h1>
          Chat <em>queue</em>
        </h1>
        <p className="muted" role="status">
          {statusText}
        </p>
        {!openChat && errorText}

        <div className="support-page-layout">
          <aside className="support-page-lists">
            <section aria-labelledby="support-waiting-title">
              <h2 id="support-waiting-title">Waiting ({waiting.length})</h2>
              {waiting.length === 0 ? (
                <p className="muted">No one is waiting.</p>
              ) : (
                <ul>
                  {waiting.map((item) => (
                    <li key={item.id} className="card support-page-row">
                      <div className="support-page-who">
                        <span>{item.customerName}</span>
                        <span className="muted">
                          Chat #{item.id} · since {timeOf(item.createdAt)}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary"
                        aria-label={`Claim chat #${item.id}`}
                        disabled={!connected}
                        onClick={() => claim(item)}
                      >
                        Claim
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="support-mine-title">
              <h2 id="support-mine-title">Your chats ({mine.length})</h2>
              {mine.length === 0 ? (
                <p className="muted">You have no open chats.</p>
              ) : (
                <ul>
                  {mine.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="card support-page-row support-page-open"
                        aria-label={`Open chat #${item.id}`}
                        aria-current={openChat?.id === item.id ? 'true' : undefined}
                        aria-describedby={unreadIds.includes(item.id) ? `support-new-${item.id}` : undefined}
                        onClick={() => openMine(item)}
                      >
                        <span className="support-page-who">
                          <span>{item.customerName}</span>
                          <span className="muted">Chat #{item.id}</span>
                        </span>
                        {unreadIds.includes(item.id) && (
                          <span id={`support-new-${item.id}`} className="support-page-new">
                            New message
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>

          <section className="card support-page-chat" aria-label="Open chat">
            {!openChat ? (
              <div className="empty-state">
                <h3>No chat open</h3>
                <p className="muted">Claim a waiting chat or pick one of your chats.</p>
              </div>
            ) : (
              <>
                <header className="support-page-chat-head">
                  <div className="support-page-who">
                    <h2>{openChat.customerName}</h2>
                    <span className="muted">Chat #{openChat.id}</span>
                  </div>
                  {openChat.status === 'ACTIVE' && <span className="status-pill status-delivered">Active</span>}
                  {openChat.status === 'CLOSED' && <span className="status-pill status-cancelled">Ended</span>}
                  {openChat.status === 'ACTIVE' && (
                    <button type="button" className="btn btn-secondary" onClick={endChat}>
                      End chat
                    </button>
                  )}
                </header>

                {!hasHistory && (
                  <p className="muted support-page-note">
                    Messages from before this page was loaded are not shown. New messages appear here.
                  </p>
                )}

                <div className="support-page-messages" ref={listRef} aria-live="polite">
                  {messages.length === 0 && hasHistory && <p className="muted">No messages yet.</p>}
                  {messages.map((message) => {
                    const fromAgent = message.senderType === 'AGENT';
                    return (
                      <div
                        key={message.id}
                        className={`support-page-bubble ${fromAgent ? 'support-page-bubble-agent' : 'support-page-bubble-customer'}`}
                      >
                        <span className="support-page-sr">{fromAgent ? 'You: ' : 'Customer: '}</span>
                        <p>{message.body}</p>
                        <time dateTime={message.createdAt}>{timeOf(message.createdAt)}</time>
                      </div>
                    );
                  })}
                </div>

                {errorText}

                {openChat.status === 'ACTIVE' && (
                  <form className="support-page-form" onSubmit={send}>
                    <input
                      className="input"
                      aria-label="Reply"
                      placeholder="Write a reply…"
                      maxLength={2000}
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                    />
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={!draft.trim() || sending || !connected}
                    >
                      Send
                    </button>
                  </form>
                )}
                {openChat.status === 'CLOSED' && <p className="muted">This chat has ended.</p>}
              </>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}
