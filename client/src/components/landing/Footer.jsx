import { Link } from 'react-router-dom';
import { NAV_LINKS } from './data.js';
import { Logo, scrollToId } from './ui.jsx';

const Footer = () => {
  const year = new Date().getFullYear();

  return (
    <footer className="ig-footer">
      <div className="ig-shell">
        <div className="ig-footer__grid">
          <div>
            <Link to="/" aria-label="InvoiceGuard AI home">
              <Logo />
            </Link>
            <p className="ig-footer__desc">
              An AI-assisted invoice control desk: extract structured data, verify it with fixed
              rules, catch duplicates and keep a human in the approval seat.
            </p>
          </div>

          <nav aria-label="Product">
            <p className="ig-footer__title">Product</p>
            <div className="ig-footer__links">
              {NAV_LINKS.filter((link) => ['product', 'features', 'how-it-works'].includes(link.id)).map(
                (link) => (
                  <a
                    key={link.id}
                    href={`#${link.id}`}
                    onClick={(event) => {
                      event.preventDefault();
                      scrollToId(link.id);
                    }}
                  >
                    {link.label}
                  </a>
                )
              )}
            </div>
          </nav>

          <nav aria-label="Platform">
            <p className="ig-footer__title">Platform</p>
            <div className="ig-footer__links">
              <a
                href="#security"
                onClick={(event) => {
                  event.preventDefault();
                  scrollToId('security');
                }}
              >
                Security
              </a>
              <a
                href="#about"
                onClick={(event) => {
                  event.preventDefault();
                  scrollToId('about');
                }}
              >
                About
              </a>
              <Link to="/login">Login</Link>
              <Link to="/register">Get Started</Link>
            </div>
          </nav>

          <nav aria-label="Account">
            <p className="ig-footer__title">Account</p>
            <div className="ig-footer__links">
              <Link to="/login">Sign in</Link>
              <Link to="/register">Create an account</Link>
              <Link to="/dashboard">Dashboard</Link>
            </div>
          </nav>
        </div>

        <div className="ig-footer__bottom">
          <span>© {year} InvoiceGuard AI. All rights reserved.</span>
          <span>Built with React, Express, MongoDB Atlas and Gemini.</span>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
