import { NavLink } from 'react-router-dom';
import { OPEN_CHAT_EVENT } from '../components/SupportChat.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import './InfoPage.css';

// SCRUM-164: /help, /help/returns and /help/payment, one page with chips to switch. Owner: Ulukan.
// The texts repeat rules the shop really follows (handbook 7.4 to 7.6), so change both together.
const TOPICS = {
  delivery: {
    path: '/help',
    title: 'Delivery',
    paragraphs: [
      'We deliver to the address you give at checkout. Your home address is filled in for you, and you can change it for each order.',
      'Follow your order in Orders. It starts as Processing, becomes In transit when it leaves us, and ends as Delivered.',
      'You can cancel an order yourself while it is still Processing. After that, wait for the delivery and ask for a refund.',
    ],
  },
  returns: {
    path: '/help/returns',
    title: 'Returns and refunds',
    paragraphs: [
      'You can return a delivered product and ask for a refund within 30 days of the purchase.',
      'Open the order in Orders and choose the product you want to return. You do not have to return the whole order.',
      'Our sales manager checks every request. When it is approved you get back the price you paid, also when the product was on sale, and we email you the amount.',
    ],
  },
  payment: {
    path: '/help/payment',
    title: 'Payment and invoices',
    paragraphs: [
      'You pay by card at checkout. If the bank rejects the card, no order is placed and your cart stays as it was.',
      'We never save your full card number or CVV, only the last 4 digits so you can recognise the card.',
      'You see the invoice on the screen right after paying, and we email it to you as a PDF.',
    ],
  },
};

export default function HelpPage({ topic }) {
  const { user, loading } = useAuth();
  const { title, paragraphs } = TOPICS[topic];
  // Staff have no chat window (SupportChat hides it), so they get no button for it.
  const canChat = !loading && (!user || user.role === 'CUSTOMER');

  return (
    <section className="info-page">
      <div className="container">
        <h1>{title}</h1>
        <nav className="info-chips" aria-label="Help topics">
          {Object.values(TOPICS).map((item) => (
            <NavLink key={item.path} to={item.path} end className={({ isActive }) => `chip${isActive ? ' chip-active' : ''}`}>
              {item.title}
            </NavLink>
          ))}
        </nav>
        {paragraphs.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        {canChat && (
          <div className="card info-chat">
            <h3>Still have a question?</h3>
            <p className="muted">Write to us and a support agent will reply in the chat.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.dispatchEvent(new Event(OPEN_CHAT_EVENT))}
            >
              Chat with support
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
