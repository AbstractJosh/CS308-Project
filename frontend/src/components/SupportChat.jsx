// SCRUM-128: the live support chat in the bottom-right corner of every page, for guests and
// customers (req 13). Collapsed by default; it stays open across pages because App renders it
// once. Talks to Ulukan's Socket.IO chat (SCRUM-123 to 125, docs/API.md "Chat").
// Staff never see it: support agents answer at /support.
import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { MessageCircle, Minus, Paperclip, SendHorizontal, X } from 'lucide-react';
import { tokenStore } from '../api/client.js';
import { chatApi } from '../api/endpoints.js';
import { useAuth } from '../context/AuthContext.jsx';
import ChatFile from './ChatFile.jsx';
import './SupportChat.css';

// A guest's chat survives a reload: the guest token from chat:start (it is sent only once).
export const GUEST_CHAT_KEY = 'crema_chat_guest';
export const CHAT_SOCKET_PATH = '/api/socket.io';
// SCRUM-164: any page can open the chat: window.dispatchEvent(new Event(OPEN_CHAT_EVENT)).
export const OPEN_CHAT_EVENT = 'crema:open-chat';
const ICON_PROPS = { size: 20, strokeWidth: 1.5 };
const ANSWER_TIMEOUT_MS = 10000;
const SERVER_DOWN = 'Cannot reach the server right now. Please try again in a moment.';

// SCRUM-169: the files the server takes (docs/API.md). It checks the content again.
const FILE_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'video/mp4',
  'video/x-m4v',
  'video/quicktime',
  'video/webm',
];
const FILE_MAX_MB = 20;
function fileProblem(file) {
  // An empty type means that the browser does not know it; the server decides then.
  if (file.type && !FILE_TYPES.includes(file.type)) return 'Only PDF files, images and videos can be sent';
  if (file.size > FILE_MAX_MB * 1024 * 1024) return `The file is too big. The limit is ${FILE_MAX_MB} MB.`;
  return '';
}

const STATUS_TEXT = {
  OFFLINE: 'Connecting to support…',
  NEW: 'We usually answer within a few minutes',
  WAITING: 'Waiting for a support agent',
  ACTIVE: 'A support agent is with you',
  CLOSED: 'This chat has ended',
};

const timeOf = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// emitWithAck with a time limit; the server answers data or { error, status }.
async function ask(socket, event, payload) {
  try {
    return await socket.timeout(ANSWER_TIMEOUT_MS).emitWithAck(event, payload);
  } catch {
    return { error: SERVER_DOWN, status: 0 };
  }
}

export default function SupportChat() {
  const { user, loading } = useAuth();
  const isStaff = Boolean(user) && user.role !== 'CUSTOMER';
  const [open, setOpen] = useState(false);
  const [connected, setConnected] = useState(false);
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [file, setFile] = useState(null); // chosen, not sent yet
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [unread, setUnread] = useState(false);
  const socketRef = useRef(null);
  const openRef = useRef(open);
  openRef.current = open;
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const userId = user?.id;

  const addMessage = useCallback(
    (message) => setMessages((list) => (list.some((m) => m.id === message.id) ? list : [...list, message])),
    [],
  );

  // One socket per visitor: again after login or logout. On every (re)connect, chat:start {}
  // brings the current chat back, because the server does not replay live events.
  useEffect(() => {
    if (loading || isStaff) return undefined;
    setConversation(null);
    setMessages([]);
    setFile(null);
    setError('');
    const auth = userId ? { token: tokenStore.get() } : { guestToken: localStorage.getItem(GUEST_CHAT_KEY) || undefined };
    const socket = io({ path: CHAT_SOCKET_PATH, auth });
    socketRef.current = socket;

    socket.on('connect', async () => {
      setConnected(true);
      const answer = await ask(socket, 'chat:start', {});
      if (answer.error) return;
      // A guest token that no longer opens a chat is of no use.
      if (!userId && !answer.conversation) localStorage.removeItem(GUEST_CHAT_KEY);
      setConversation(answer.conversation);
      setMessages(answer.messages);
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));
    socket.on('message:send', (data) => {
      setConversation(data.conversation);
      addMessage(data.message);
      if (data.message.senderType === 'AGENT' && !openRef.current) setUnread(true);
    });
    socket.on('chat:claim', (data) => setConversation(data.conversation));
    socket.on('chat:close', (data) => setConversation(data.conversation));

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [userId, loading, isStaff, addMessage]);

  useEffect(() => {
    const openChat = () => setOpen(true);
    window.addEventListener(OPEN_CHAT_EVENT, openChat);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, openChat);
  }, []);

  useEffect(() => {
    if (!open) return;
    setUnread(false);
    inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [open, messages]);

  if (loading || isStaff) return null;

  const status = conversation?.status ?? 'NEW';
  const isOpenChat = status === 'WAITING' || status === 'ACTIVE';

  const guestToken = () => (userId ? undefined : localStorage.getItem(GUEST_CHAT_KEY) || undefined);

  function chooseFile(event) {
    const [chosen] = event.target.files;
    event.target.value = ''; // so the same file can be chosen again
    if (!chosen) return;
    const problem = fileProblem(chosen);
    setError(problem);
    setFile(problem ? null : chosen);
  }

  async function send(event) {
    event.preventDefault();
    const body = draft.trim();
    const socket = socketRef.current;
    if ((!body && !file) || sending || !socket) return;
    setSending(true);
    setError('');
    if (file) await sendFile(socket, body);
    else await sendText(socket, body);
    setSending(false);
  }

  // The file goes over HTTP into an open chat, with the text next to it. Without a chat, the text
  // (or the file's name) starts one first.
  async function sendFile(socket, body) {
    let chatId = conversation?.id;
    let text = body;
    if (!isOpenChat) {
      chatId = await sendText(socket, body || file.name);
      if (!chatId) return;
      text = '';
    }
    try {
      const { message } = await chatApi.sendFile(chatId, file, text, guestToken());
      addMessage(message);
      setFile(null);
      setDraft('');
    } catch (err) {
      setError(err.message);
    }
  }

  // Answers the chat's id, or undefined when it failed.
  async function sendText(socket, body) {
    // No chat yet, or the last one ended: this message starts a new one.
    const answer = isOpenChat
      ? await ask(socket, 'message:send', { conversationId: conversation.id, body })
      : await ask(socket, 'chat:start', { body });
    if (answer.error) {
      setError(answer.error);
      return undefined;
    }
    if (answer.message) addMessage(answer.message);
    else {
      if (answer.guestToken) {
        localStorage.setItem(GUEST_CHAT_KEY, answer.guestToken);
        socket.auth = { guestToken: answer.guestToken }; // used again on reconnect
      }
      setConversation(answer.conversation);
      setMessages(answer.messages);
    }
    setDraft('');
    return (answer.conversation ?? conversation).id;
  }

  async function endChat() {
    setError('');
    const answer = await ask(socketRef.current, 'chat:close', { conversationId: conversation.id });
    if (answer.error) setError(answer.error);
    else setConversation(answer.conversation);
  }

  const statusKey = connected ? status : 'OFFLINE';

  return (
    <div className="support-chat">
      {open && (
        <section
          id="support-chat-panel"
          className="support-chat-panel"
          aria-label="Support chat"
          onKeyDown={(event) => event.key === 'Escape' && setOpen(false)}
        >
          <header className="support-chat-header">
            <div>
              <p className="eyebrow support-chat-eyebrow">Live support</p>
              <h2 className="support-chat-title">
                How can we <em>help?</em>
              </h2>
            </div>
            <button
              type="button"
              className="support-chat-icon-button"
              aria-label="Minimise support chat"
              onClick={() => setOpen(false)}
            >
              <Minus {...ICON_PROPS} />
            </button>
          </header>

          <div className="support-chat-status">
            <span className={`support-chat-dot support-chat-dot-${statusKey.toLowerCase()}`} aria-hidden="true" />
            <span>{STATUS_TEXT[statusKey]}</span>
            {connected && isOpenChat && (
              <button type="button" className="support-chat-end" onClick={endChat}>
                End chat
              </button>
            )}
          </div>

          <div className="support-chat-messages" ref={listRef} aria-live="polite">
            {messages.length === 0 ? (
              <p className="support-chat-empty">
                Questions about a machine, your order or a refund? Write to us and a support agent will reply
                right here.
              </p>
            ) : (
              messages.map((message) => {
                const fromAgent = message.senderType === 'AGENT';
                return (
                  <div
                    key={message.id}
                    className={`support-chat-bubble ${fromAgent ? 'support-chat-bubble-agent' : 'support-chat-bubble-me'}`}
                  >
                    <span className="support-chat-sr">{fromAgent ? 'Support: ' : 'You: '}</span>
                    {message.body && <p>{message.body}</p>}
                    {message.attachment && <ChatFile file={message.attachment} guestToken={guestToken()} />}
                    <time dateTime={message.createdAt}>{timeOf(message.createdAt)}</time>
                  </div>
                );
              })
            )}
          </div>

          {error && (
            <p className="field-error support-chat-error" role="alert">
              {error}
            </p>
          )}

          {file && (
            <div className="support-chat-file">
              <Paperclip size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>{file.name}</span>
              <button type="button" aria-label={`Remove ${file.name}`} disabled={sending} onClick={() => setFile(null)}>
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>
          )}

          <form className="support-chat-form" onSubmit={send}>
            <input
              ref={fileInputRef}
              type="file"
              hidden
              aria-label="File to send"
              accept={FILE_TYPES.join(',')}
              onChange={chooseFile}
            />
            <button
              type="button"
              className="support-chat-attach"
              aria-label="Attach a file"
              title={`PDF, image or video, up to ${FILE_MAX_MB} MB`}
              disabled={sending}
              onClick={() => fileInputRef.current.click()}
            >
              <Paperclip {...ICON_PROPS} />
            </button>
            <input
              ref={inputRef}
              className="input support-chat-input"
              aria-label="Message"
              placeholder={status === 'CLOSED' ? 'Start a new chat…' : 'Write a message…'}
              maxLength={2000}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <button
              type="submit"
              className="support-chat-send"
              aria-label="Send message"
              disabled={(!draft.trim() && !file) || sending}
            >
              <SendHorizontal {...ICON_PROPS} />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="support-chat-toggle"
        aria-expanded={open}
        aria-controls="support-chat-panel"
        aria-label={open ? 'Minimise support chat' : unread ? 'Open support chat, new reply' : 'Open support chat'}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? <X {...ICON_PROPS} size={22} /> : <MessageCircle {...ICON_PROPS} size={22} />}
        {unread && !open && <span className="support-chat-unread" title="New reply" />}
      </button>
    </div>
  );
}
