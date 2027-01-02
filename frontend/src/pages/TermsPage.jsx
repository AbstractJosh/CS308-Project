import './InfoPage.css';

// SCRUM-164: /terms, a short placeholder. Owner: Ulukan.
export default function TermsPage() {
  return (
    <section className="info-page">
      <div className="container">
        <h1>Terms</h1>
        <p>
          Crema &amp; Co. is a student project for CS308 Software Engineering at Sabancı University. It is not a real shop:
          no money is taken and nothing is shipped.
        </p>
        <p>Please use only the test cards, never a real card number.</p>
      </div>
    </section>
  );
}
