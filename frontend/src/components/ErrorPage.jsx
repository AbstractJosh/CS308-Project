import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { homeFor } from '../utils/roleHome.js';
import AsciiPortafilter from './AsciiPortafilter.jsx';
import GlassBar from './GlassBar.jsx';
import './ErrorPage.css';

// SCRUM-165: the one layout of the 404, 403 and 500 pages. Owner: Ulukan.
// The look follows the 404 of the design lab (Neslihan), with the site's own glass.
// children: extra buttons, shown before the link back. Staff have no shop, so their link goes
// to the first page of their role.
export default function ErrorPage({ code, title, text, children }) {
  const { user } = useAuth();
  const isStaff = Boolean(user) && user.role !== 'CUSTOMER';

  return (
    <section className="error-page">
      {/* Decoration only (from the design lab): drag it to spin it. */}
      <div className="error-page-art" aria-hidden="true">
        <AsciiPortafilter tiltDegrees={60} />
      </div>
      <div className="error-page-copy">
        {/* The bottom of the big number sits behind the glass, which bends it at the edges. */}
        <p className="error-page-code">{code}</p>
        <GlassBar className="glass-rim error-page-card" radius={32} strength={36} bezel={24}>
          <h1 className="error-page-title">{title}</h1>
          <p className="error-page-note">{text}</p>
          <div className="error-page-actions">
            {children}
            <Link
              to={isStaff ? homeFor(user.role) : '/shop'}
              className={`btn ${children ? 'btn-secondary' : 'btn-primary'}`}
            >
              {isStaff ? 'Go to your start page' : 'Back to the shop'}
            </Link>
          </div>
        </GlassBar>
      </div>
    </section>
  );
}
