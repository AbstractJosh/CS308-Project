import { Link } from 'react-router-dom';
import BackgroundVideo from './BackgroundVideo.jsx';
import './Footer.css';

const COLUMNS = [
  { title: 'Shop', links: [['Shop all', '/shop']] },
  {
    title: 'Help',
    links: [
      ['Delivery', '/help'],
      ['Returns', '/help/returns'],
      ['Payment', '/help/payment'],
    ],
  },
  {
    title: 'Company',
    links: [
      ['About us', '/about'],
      ['Terms', '/terms'],
      ['Privacy', '/privacy'],
    ],
  },
];

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="site-footer-columns">
          {COLUMNS.map((column) => (
            <div key={column.title}>
              <h4 className="site-footer-title">{column.title}</h4>
              {column.links.map(([label, to]) => (
                <Link key={to} to={to} className="site-footer-link">
                  {label}
                </Link>
              ))}
            </div>
          ))}
        </div>
        <div className="site-footer-base">
          <span>CS308 Software Engineering · Team 10 · Sabancı University</span>
          <span>Türkiye (₺), English</span>
        </div>
      </div>
      <div className="site-footer-band" data-dark>
        <BackgroundVideo name="home-bottom-beans" label="footer video" />
        <span className="site-footer-wordmark">Crema &amp; Co.</span>
      </div>
    </footer>
  );
}
