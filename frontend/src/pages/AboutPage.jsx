import { Link } from 'react-router-dom';
import './InfoPage.css';

// SCRUM-164: /about, the short story and From bean to cup. Owner: Ulukan.
export default function AboutPage() {
  return (
    <section className="info-page">
      <div className="container info-about">
        <div>
          <h1>About us</h1>
          <p>
            Crema &amp; Co. is a shop for people who care about their morning cup. We bring espresso machines, manual
            brewers, grinders, fresh coffee and the small things around them together in one place.
          </p>
          <p>
            Good coffee at home should not be complicated, so every product page says what it is, what it costs and how many
            are left, and a support agent is one message away.
          </p>

          <h2>From bean to cup</h2>
          <ol className="info-steps">
            <li>
              <strong>Choose the beans.</strong> Espresso, filter or Turkish coffee: start with the cup you like to drink.
            </li>
            <li>
              <strong>Grind them fresh.</strong> Fine for espresso, coarser for filter, and only as much as you need.
            </li>
            <li>
              <strong>Brew your way.</strong> With a machine at the press of a button, or slowly by hand.
            </li>
            <li>
              <strong>Enjoy the cup.</strong> Then clean the machine, so the next one tastes just as good.
            </li>
          </ol>
          <Link to="/shop" className="btn btn-primary">
            Start with the shop
          </Link>
        </div>
        <img className="info-photo" src="/images/home/cups.jpg" alt="" />
      </div>
    </section>
  );
}
