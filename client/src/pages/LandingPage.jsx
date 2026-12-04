import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import '../styles/landing.css';
import Navbar from '../components/landing/Navbar.jsx';
import HeroSection from '../components/landing/HeroSection.jsx';
import StorytellingSection from '../components/landing/StorytellingSection.jsx';
import FeaturesSection from '../components/landing/FeaturesSection.jsx';
import ProductShowcase from '../components/landing/ProductShowcase.jsx';
import HowItWorks from '../components/landing/HowItWorks.jsx';
import SecuritySection from '../components/landing/SecuritySection.jsx';
import CTASection from '../components/landing/CTASection.jsx';
import Footer from '../components/landing/Footer.jsx';

// Keep both the preference and CSS local to the public landing page.
const landingThemeStyles = `
  .ig-landing .ig-theme-toggle {
    position: fixed;
    right: max(18px, env(safe-area-inset-right));
    bottom: max(18px, env(safe-area-inset-bottom));
    z-index: 70;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 10px 16px;
    border: 1px solid var(--ig-line);
    border-radius: 999px;
    background: var(--ig-ink-2);
    color: var(--ig-text);
    box-shadow: 0 8px 28px rgba(15, 23, 42, 0.16);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }
  .ig-landing .ig-theme-toggle:hover { border-color: var(--ig-violet); }
  .ig-landing[data-landing-theme='light'] {
    --ig-ink: #f8faff;
    --ig-ink-2: #ffffff;
    --ig-ink-3: #eef2ff;
    --ig-text: #17213e;
    --ig-muted: #4e5b78;
    --ig-faint: #5e6b86;
    --ig-line: rgba(45, 62, 105, 0.16);
    --ig-glass: rgba(255, 255, 255, 0.8);
    --ig-lavender: #6542c1;
    --ig-aqua: #0e7490;
    color-scheme: light;
  }
  .ig-landing[data-landing-theme='light'] ::selection {
    background: #ddd6fe;
    color: #24134f;
  }
  .ig-landing[data-landing-theme='light'] :where(a, button, [tabindex]):focus-visible {
    outline-color: #6d28d9;
  }
  .ig-landing[data-landing-theme='light'] .ig-orb { opacity: 0.22; }
  .ig-landing[data-landing-theme='light'] .ig-grid {
    background-image:
      linear-gradient(to right, rgba(67, 56, 140, 0.07) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(67, 56, 140, 0.07) 1px, transparent 1px);
  }
  .ig-landing[data-landing-theme='light'] .ig-nav--scrolled {
    background: rgba(248, 250, 255, 0.9);
    border-color: var(--ig-line);
    box-shadow: 0 12px 32px -24px rgba(45, 62, 105, 0.25);
  }
  .ig-landing[data-landing-theme='light'] .ig-mobile-menu {
    background: rgba(248, 250, 255, 0.98);
    border-color: var(--ig-line);
    box-shadow: 0 24px 40px -30px rgba(45, 62, 105, 0.25);
  }
  .ig-landing[data-landing-theme='light'] :is(
    .ig-logo, .ig-nav__link:hover, .ig-mobile-menu__link:hover,
    .ig-extract__value, .ig-verify-mini__score, .ig-verified__row b,
    .ig-data__row b, .ig-control__title, .ig-footer__links a:hover,
    .ig-footer__links button:hover
  ) { color: var(--ig-text); }
  .ig-landing[data-landing-theme='light'] :is(
    .ig-nav__link, .ig-mobile-menu__link, .ig-hero__meta,
    .ig-extract__title, .ig-extract__label, .ig-verify-mini__check,
    .ig-stage__list li, .ig-verified__row, .ig-showcase__label,
    .ig-scenario button, .ig-step, .ig-data__title, .ig-data__row span,
    .ig-showcase__note, .ig-wstep__tag, .ig-control__body,
    .ig-security__caption, .ig-footer__title, .ig-footer__links a,
    .ig-footer__links button, .ig-footer__bottom
  ) { color: var(--ig-muted); }
  .ig-landing[data-landing-theme='light'] :is(.ig-eyebrow, .ig-link-btn, .ig-scanner__chip) {
    color: #6542c1;
  }
  .ig-landing[data-landing-theme='light'] .ig-link-btn:hover { color: #4c1d95; }
  .ig-landing[data-landing-theme='light'] .ig-gradient-text {
    background-image: linear-gradient(96deg, #6d28d9, #4f46e5 40%, #0369a1 75%, #0e7490);
  }
  .ig-landing[data-landing-theme='light'] .ig-gradient-text--warm {
    background-image: linear-gradient(96deg, #b45309, #be185d 45%, #6d28d9 90%);
  }
  .ig-landing[data-landing-theme='light'] :is(
    .ig-glass, .ig-stage, .ig-about, .ig-feature, .ig-showcase, .ig-security
  ) {
    background: linear-gradient(145deg, rgba(255, 255, 255, 0.94), rgba(237, 242, 255, 0.8));
    border-color: var(--ig-line);
    box-shadow: 0 24px 60px -38px rgba(54, 65, 120, 0.24);
  }
  .ig-landing[data-landing-theme='light'] :is(
    .ig-extract, .ig-verify-mini, .ig-verified, .ig-data, .ig-float-badge,
    .ig-scanner__chip, .ig-wstep__node
  ) {
    background: linear-gradient(150deg, #ffffff, #edf2ff);
    border-color: var(--ig-line);
    box-shadow: 0 18px 40px -26px rgba(54, 65, 120, 0.32);
  }
  .ig-landing[data-landing-theme='light'] :is(
    .ig-btn--ghost, .ig-nav__burger, .ig-chip, .ig-control, .ig-scenario, .ig-step
  ) {
    background: rgba(74, 70, 150, 0.05);
    border-color: var(--ig-line);
    color: var(--ig-muted);
  }
  .ig-landing[data-landing-theme='light'] :is(.ig-btn--ghost:hover, .ig-control:hover, .ig-step:hover) {
    background: #e9e8ff;
    color: var(--ig-text);
  }
  .ig-landing[data-landing-theme='light'] :is(.ig-chip--violet, .ig-float-badge--violet, .ig-wstep__node) { color: #6542c1; }
  .ig-landing[data-landing-theme='light'] :is(
    .ig-chip--emerald, .ig-float-badge--emerald, .ig-verify-mini__head,
    .ig-verify-mini__check b, .ig-control__icon, .ig-hero__meta svg,
    .ig-step[data-done='true']
  ) { color: #047857; }
  .ig-landing[data-landing-theme='light'] :is(.ig-chip--cyan, .ig-float-badge--cyan) { color: #0e7490; }
  .ig-landing[data-landing-theme='light'] :is(.ig-chip--amber, .ig-float-badge--amber, .ig-showcase__label b) { color: #92400e; }
  .ig-landing[data-landing-theme='light'] .ig-chip--rose { color: #be185d; }
  .ig-landing[data-landing-theme='light'] .ig-stage--problem { --stage-accent: #c2410c; }
  .ig-landing[data-landing-theme='light'] .ig-stage--intel { --stage-accent: #6d28d9; }
  .ig-landing[data-landing-theme='light'] .ig-stage--trust { --stage-accent: #047857; }
  .ig-landing[data-landing-theme='light'] .ig-stage__index b { color: #fff; }
  .ig-landing[data-landing-theme='light'] .ig-feature__icon {
    color: color-mix(in srgb, var(--accent, #7c5cff) 50%, #17213e);
  }
  .ig-landing[data-landing-theme='light'] .ig-verified__head p:first-child { color: var(--ig-text) !important; }
  .ig-landing[data-landing-theme='light'] .ig-verified__head p:last-child { color: var(--ig-muted) !important; }
  .ig-landing[data-landing-theme='light'] :is(
    .ig-stage__ring, .ig-mobile-menu__link, .ig-verified__head, .ig-data__row,
    .ig-footer, .ig-footer__bottom, .ig-security__orbit
  ) { border-color: var(--ig-line); }
  .ig-landing[data-landing-theme='light'] :is(.ig-confidence, .ig-progress, .ig-workflow__line, .ig-story__rail) {
    background: var(--ig-line);
  }
  .ig-landing[data-landing-theme='light'] .ig-rule {
    background: linear-gradient(90deg, transparent, var(--ig-line), transparent);
  }
  .ig-landing[data-landing-theme='light'] :is(.ig-step[aria-current='step'], .ig-scenario button[aria-pressed='true']) {
    background: #ddd6fe;
    color: #3b2371;
  }
  .ig-landing[data-landing-theme='light'] .ig-cta {
    background: radial-gradient(ellipse at top left, #f5d9f3, transparent 65%),
      linear-gradient(135deg, #ede7ff, #def5fb);
    border-color: var(--ig-line);
    box-shadow: 0 32px 80px -50px rgba(109, 40, 217, 0.35);
  }
  .ig-landing[data-landing-theme='light'] .ig-cta::after { background: rgba(255, 255, 255, 0.25); }
  .ig-landing[data-landing-theme='light'] .ig-cta__copy { color: var(--ig-muted); }
`;

const LandingPage = () => {
  const [theme, setTheme] = useState(() => {
    try {
      return window.localStorage.getItem('invoiceguard-landing-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('invoiceguard-landing-theme', theme);
    } catch {
      // The toggle still works when browser storage is unavailable.
    }
  }, [theme]);

  useEffect(() => {
    const previousTitle = document.title;
    document.title =
      'InvoiceGuard AI — AI invoice extraction, verification and duplicate detection';
    return () => {
      document.title = previousTitle;
    };
  }, []);

  return (
    <div className="ig-landing" data-landing-theme={theme}>
      <style>{landingThemeStyles}</style>
      <a href="#ig-main" className="ig-skip-link">
        Skip to content
      </a>

      <div className="ig-atmosphere" aria-hidden="true">
        <span className="ig-orb ig-orb--violet" />
        <span className="ig-orb ig-orb--cyan" />
        <span className="ig-orb ig-orb--magenta" />
        <span className="ig-grid" />
        <span className="ig-noise" />
      </div>

      <Navbar />

      <button
        type="button"
        className="ig-theme-toggle"
        onClick={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}
        aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        aria-pressed={theme === 'light'}
      >
        {theme === 'dark' ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
        {theme === 'dark' ? 'Light mode' : 'Dark mode'}
      </button>

      <main id="ig-main">
        <HeroSection />
        <StorytellingSection />
        <FeaturesSection />
        <ProductShowcase />
        <HowItWorks />
        <SecuritySection />
        <CTASection />
      </main>

      <Footer />
    </div>
  );
};

export default LandingPage;
