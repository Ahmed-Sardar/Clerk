import { useEffect } from 'react';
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

const LandingPage = () => {
  useEffect(() => {
    const previousTitle = document.title;
    document.title =
      'InvoiceGuard AI — AI invoice extraction, verification and duplicate detection';
    return () => {
      document.title = previousTitle;
    };
  }, []);

  return (
    <div className="ig-landing">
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
