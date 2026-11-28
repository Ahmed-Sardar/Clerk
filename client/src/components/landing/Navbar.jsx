import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Menu, X } from 'lucide-react';
import { NAV_LINKS } from './data.js';
import { Logo, scrollToId } from './ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

const Navbar = () => {
  const { user, loading } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 14);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const go = (id) => {
    setOpen(false);
    // let the mobile sheet close before measuring the target
    window.setTimeout(() => scrollToId(id), 10);
  };

  return (
    <>
      <header className={`ig-nav ${scrolled ? 'ig-nav--scrolled' : ''}`}>
        <div className="ig-shell ig-nav__inner">
          <Link to="/" aria-label="InvoiceGuard AI home">
            <Logo />
          </Link>

          <nav className="ig-nav__links" aria-label="Landing page sections">
            {NAV_LINKS.map((link) => (
              <a
                key={link.id}
                href={`#${link.id}`}
                className="ig-nav__link"
                onClick={(event) => {
                  event.preventDefault();
                  go(link.id);
                }}
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="ig-nav__actions">
            {!loading && !user && <Link to="/login" className="ig-btn ig-btn--ghost ig-btn--sm">
              Login
            </Link>}
            <Link to={user ? '/dashboard' : '/register'} className="ig-btn ig-btn--primary ig-btn--sm">
              {user ? 'Dashboard' : 'Get Started'}
              <ArrowRight />
            </Link>
            <button
              type="button"
              className="ig-nav__burger"
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
              aria-controls="ig-mobile-menu"
              onClick={() => setOpen((current) => !current)}
            >
              {open ? <X size={19} /> : <Menu size={19} />}
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {open && (
          <motion.div
            id="ig-mobile-menu"
            className="ig-mobile-menu"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -10 }}
            transition={{ duration: reduce ? 0.15 : 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <nav aria-label="Mobile landing navigation">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.id}
                  href={`#${link.id}`}
                  className="ig-mobile-menu__link"
                  onClick={(event) => {
                    event.preventDefault();
                    go(link.id);
                  }}
                >
                  {link.label}
                  <ArrowRight size={15} />
                </a>
              ))}
              <Link to={user ? '/dashboard' : '/login'} className="ig-mobile-menu__link" onClick={() => setOpen(false)}>
                {user ? 'Dashboard' : 'Login'}
                <ArrowRight size={15} />
              </Link>
            </nav>
            <div className="ig-mobile-menu__cta">
              <Link
                to={user ? '/dashboard' : '/register'}
                className="ig-btn ig-btn--primary"
                onClick={() => setOpen(false)}
              >
                {user ? 'Dashboard' : 'Get Started'}
                <ArrowRight />
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default Navbar;
