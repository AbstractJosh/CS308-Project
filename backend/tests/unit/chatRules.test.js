// SCRUM-126 (Ulukan): the live chat rules of utils/chatRules.js (SCRUM-123): starting a
// chat, sending a message, an agent claiming it, guest access and the role checks.
// Pure functions, so no database is needed.
import { describe, it, expect } from 'vitest';
import {
  canClaim,
  canClose,
  canStart,
  canRead,
  canSend,
  hashGuestToken,
  isInChat,
  isOwner,
  newGuestToken,
} from '../../src/utils/chatRules.js';

const customer = { user: { id: 7, role: 'CUSTOMER' } };
const otherCustomer = { user: { id: 8, role: 'CUSTOMER' } };
const agent = { user: { id: 9, role: 'SUPPORT_AGENT' } };
const otherAgent = { user: { id: 10, role: 'SUPPORT_AGENT' } };
const productManager = { user: { id: 2, role: 'PRODUCT_MANAGER' } };
const salesManager = { user: { id: 3, role: 'SALES_MANAGER' } };

const customerChat = (status = 'WAITING', agentId = null) => ({ status, customerId: 7, agentId, guestToken: null });
const guestToken = 'a'.repeat(48);
const guestChat = (status = 'WAITING', agentId = null) => ({
  status,
  customerId: null,
  agentId,
  guestToken: hashGuestToken(guestToken),
});

describe('start a chat', () => {
  it('lets customers and guests start a chat', () => {
    expect(canStart(customer)).toBe(true);
    expect(canStart({})).toBe(true);
  });

  it('never lets staff start one', () => {
    [agent, productManager, salesManager].forEach((staff) => expect(canStart(staff)).toBe(false));
  });
});

describe('send message', () => {
  it('lets the owner write while the chat waits or is active', () => {
    expect(canSend(customerChat('WAITING'), customer)).toBe(true);
    expect(canSend(customerChat('ACTIVE', 9), customer)).toBe(true);
  });

  it('lets nobody write in a closed chat', () => {
    expect(canSend(customerChat('CLOSED', 9), customer)).toBe(false);
    expect(canSend(customerChat('CLOSED', 9), agent)).toBe(false);
  });

  it('lets an agent write only in the chat they claimed', () => {
    expect(canSend(customerChat('WAITING'), agent)).toBe(false);
    expect(canSend(customerChat('ACTIVE', 9), agent)).toBe(true);
    expect(canSend(customerChat('ACTIVE', 9), otherAgent)).toBe(false);
  });

  it('never lets another customer write', () => {
    expect(canSend(customerChat('ACTIVE', 9), otherCustomer)).toBe(false);
  });
});

describe('agent claims', () => {
  it('lets any agent claim a waiting chat', () => {
    expect(canClaim(customerChat('WAITING'), agent)).toBe(true);
    expect(canClaim(guestChat('WAITING'), otherAgent)).toBe(true);
  });

  it('refuses a chat that is already claimed or closed', () => {
    expect(canClaim(customerChat('ACTIVE', 9), otherAgent)).toBe(false);
    expect(canClaim(customerChat('CLOSED'), agent)).toBe(false);
  });

  it('lets only the agent who claimed it, or the owner, close it', () => {
    expect(canClose(customerChat('ACTIVE', 9), agent)).toBe(true);
    expect(canClose(customerChat('ACTIVE', 9), customer)).toBe(true);
    expect(canClose(customerChat('ACTIVE', 9), otherAgent)).toBe(false);
    expect(canClose(customerChat('ACTIVE', 9), otherCustomer)).toBe(false);
  });
});

describe('guest access', () => {
  it('gives every guest a new random token and keeps only its hash', () => {
    const token = newGuestToken();
    expect(token).toMatch(/^[0-9a-f]{48}$/);
    expect(newGuestToken()).not.toBe(token);
    expect(hashGuestToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashGuestToken(token)).not.toContain(token);
  });

  it('lets the guest with the right token read and write', () => {
    expect(isOwner(guestChat(), { guestToken })).toBe(true);
    expect(canRead(guestChat(), { guestToken })).toBe(true);
    expect(canSend(guestChat(), { guestToken })).toBe(true);
  });

  it('refuses a wrong, missing or borrowed token', () => {
    expect(canRead(guestChat(), { guestToken: 'b'.repeat(48) })).toBe(false);
    expect(canRead(guestChat(), {})).toBe(false);
    // A customer's chat has no guest token, so no guest token opens it.
    expect(canRead(customerChat(), { guestToken })).toBe(false);
  });

  it('does not let a logged-in customer into a guest chat', () => {
    expect(canRead(guestChat(), { ...customer, guestToken })).toBe(false);
  });
});

describe('role check', () => {
  it('lets every support agent read every chat', () => {
    expect(canRead(customerChat(), agent)).toBe(true);
    expect(canRead(guestChat('ACTIVE', 10), agent)).toBe(true);
  });

  it('lets a customer read only their own chat', () => {
    expect(canRead(customerChat(), customer)).toBe(true);
    expect(canRead(customerChat(), otherCustomer)).toBe(false);
  });

  it('keeps product and sales managers out', () => {
    [productManager, salesManager].forEach((staff) => {
      expect(canRead(customerChat(), staff)).toBe(false);
      expect(canSend(customerChat('ACTIVE', 9), staff)).toBe(false);
      expect(canClaim(customerChat(), staff)).toBe(false);
      expect(canClose(customerChat('ACTIVE', 9), staff)).toBe(false);
    });
  });
});

// SCRUM-169: files and the message history are only for the people in the chat.
describe('people in the chat', () => {
  it('are the owner and the agent who claimed it, also after it ended', () => {
    ['ACTIVE', 'CLOSED'].forEach((status) => {
      expect(isInChat(customerChat(status, 9), customer)).toBe(true);
      expect(isInChat(guestChat(status, 9), { guestToken })).toBe(true);
      expect(isInChat(customerChat(status, 9), agent)).toBe(true);
    });
  });

  it('are not the other agents, customers, guests or managers', () => {
    [otherAgent, otherCustomer, productManager, salesManager, { guestToken }, {}].forEach((viewer) =>
      expect(isInChat(customerChat('ACTIVE', 9), viewer)).toBe(false),
    );
    expect(isInChat(guestChat('ACTIVE', 9), { guestToken: 'b'.repeat(48) })).toBe(false);
  });

  it('do not include any agent before someone claims it', () => {
    expect(isInChat(customerChat('WAITING'), agent)).toBe(false);
  });
});
