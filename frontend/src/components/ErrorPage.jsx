import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { homeFor } from '../utils/roleHome.js';
import './ErrorPage.css';

// SCRUM-165: the one layout of the 404, 403 and 500 pages. Owner: Ulukan.
// children: extra buttons, shown before the link back. Staff have no shop, so their link goes
// to the first page of their role.
export default function ErrorPage({ code, title, text, children }) {
  const { user } = useAuth();
  const isStaff = Boolean(user) && user.role !== 'CUSTOMER';

  return (
    <section className="container section error-page">
      {/* Empty on purpose: Neslihan puts the ASCII portafilter here in the design step. */}
      <div className="card error-page-art" aria-hidden="true" />
      <div>
        <p className="error-page-code">{code}</p>
        <h2>{title}</h2>
        <p className="muted">{text}</p>
        <div className="error-page-actions">
          {children}
          <Link to={isStaff ? homeFor(user.role) : '/shop'} className="btn btn-secondary">
            {isStaff ? 'Go to your start page' : 'Back to the shop'}
          </Link>
        </div>
      </div>
    </section>
  );
}
