import './InfoPage.css';

// SCRUM-164: /privacy, a short placeholder. Owner: Ulukan.
export default function PrivacyPage() {
  return (
    <section className="info-page">
      <div className="container">
        <h1>Privacy</h1>
        <p>
          We use your name, email, tax ID and home address only for your account, your orders and your invoices. Your
          password is stored as a hash, so nobody can read it.
        </p>
        <p>We never save your full card number or CVV.</p>
        <p>
          When you chat with support while logged in, the agent can see your profile, orders, cart and wishlist to help
          you.
        </p>
      </div>
    </section>
  );
}
