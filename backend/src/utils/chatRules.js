// Sprint 4 (Ulukan, SCRUM-123): who may do what in a live chat (req 13). Pure functions, so
// the rules are tested without a database or a socket (SCRUM-126).
// viewer = { user?: { id, role }, guestToken?: string }: a logged-in user from the login token,
// or a guest holding the random token they got from chat:start.
// conversation = a chat_conversations row: { status, customerId, agentId, guestToken }, where
// guestToken is the stored SHA-256 of the guest's token, never the token itself.
import { createHash, randomBytes } from 'node:crypto';

export const newGuestToken = () => randomBytes(24).toString('hex');
export const hashGuestToken = (token) => createHash('sha256').update(String(token)).digest('hex');

export const isAgent = (viewer) => viewer.user?.role === 'SUPPORT_AGENT';

// Customers and guests chat with support; staff never start a chat.
export const canStart = (viewer) => !viewer.user || viewer.user.role === 'CUSTOMER';

// The customer the chat belongs to, or the guest with its token.
export function isOwner(conversation, viewer) {
  if (viewer.user) return viewer.user.role === 'CUSTOMER' && conversation.customerId === viewer.user.id;
  return (
    Boolean(viewer.guestToken) &&
    Boolean(conversation.guestToken) &&
    conversation.guestToken === hashGuestToken(viewer.guestToken)
  );
}

// Every support agent can read every chat (to pick one from the queue).
export const canRead = (conversation, viewer) => isAgent(viewer) || isOwner(conversation, viewer);

// Nobody writes in a closed chat. The owner writes while it waits or is active; an agent only
// in the chat they claimed.
export function canSend(conversation, viewer) {
  if (conversation.status === 'CLOSED') return false;
  if (isAgent(viewer)) return conversation.status === 'ACTIVE' && conversation.agentId === viewer.user.id;
  return isOwner(conversation, viewer);
}

// Any agent may claim a chat that is still waiting.
export const canClaim = (conversation, viewer) => isAgent(viewer) && conversation.status === 'WAITING';

// The people in the chat: the owner and the agent who claimed it, also after it ended. Only
// they open its files (SCRUM-169) and close it.
export const isInChat = (conversation, viewer) =>
  isOwner(conversation, viewer) || (isAgent(viewer) && conversation.agentId === viewer.user.id);
export const canClose = isInChat;
