import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { Magnetic, Reveal, scrollToId } from './ui.jsx';

const SPARKS = [
  { top: '18%', left: '12%', delay: '0s' },
  { top: '72%', left: '22%', delay: '1.4s' },
  { top: '30%', left: '78%', delay: '0.7s' },
  { top: '66%', left: '86%', delay: '2.1s' },
  { top: '12%', left: '54%', delay: '1.1s' },
  { top: '82%', left: '62%', delay: '2.6s' },
];

const CTASection = () => (
  <section className="ig-section" aria-labelledby="ig-cta-title">
    <div className="ig-shell">
      <Reveal>
        <div className="ig-cta">
          {SPARKS.map((spark) => (
            <span
              key={`${spark.top}-${spark.left}`}
              className="ig-cta__spark"
              style={{ top: spark.top, left: spark.left, animationDelay: spark.delay }}
              aria-hidden="true"
            />
          ))}

          <h2 className="ig-cta__title" id="ig-cta-title">
            Stop Rechecking Invoices.{' '}
            <span className="ig-gradient-text--warm ig-gradient-text">Start Trusting Your Process.</span>
          </h2>
          <p className="ig-cta__copy">
            Bring intelligent extraction and practical verification into your invoice workflow.
          </p>
          <div className="ig-cta__actions">
            <Magnetic strength={7}>
              <Link to="/register" className="ig-btn ig-btn--primary">
                Get Started
                <ArrowRight />
              </Link>
            </Magnetic>
            <button type="button" className="ig-btn ig-btn--ghost" onClick={() => scrollToId('product')}>
              Explore the Platform
              <ArrowUpRight />
            </button>
          </div>
        </div>
      </Reveal>
    </div>
  </section>
);

export default CTASection;
