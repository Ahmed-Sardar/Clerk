import { useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Calculator,
  CopyCheck,
  Gauge,
  History,
  ScanText,
  UserRoundCheck,
} from 'lucide-react';
import { FEATURES } from './data.js';
import { Reveal, SectionHeading } from './ui.jsx';

const ICONS = {
  scan: ScanText,
  calculator: Calculator,
  copy: CopyCheck,
  userCheck: UserRoundCheck,
  gauge: Gauge,
  history: History,
};

const FeatureCard = ({ feature, index }) => {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const Icon = ICONS[feature.icon];

  const handleMove = (event) => {
    const element = ref.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    element.style.setProperty('--spot-x', `${px * 100}%`);
    element.style.setProperty('--spot-y', `${py * 100}%`);
    if (!reduce) {
      element.style.transform = `perspective(900px) rotateX(${(0.5 - py) * 3.4}deg) rotateY(${
        (px - 0.5) * 4.2
      }deg) translateY(-4px)`;
    }
  };

  const handleLeave = () => {
    const element = ref.current;
    if (!element) return;
    element.style.transform = '';
    element.style.setProperty('--spot-x', '50%');
    element.style.setProperty('--spot-y', '0%');
  };

  return (
    <motion.article
      ref={ref}
      className={`ig-feature ig-feature--${feature.accent} ${
        feature.full ? 'ig-feature--full' : feature.wide ? 'ig-feature--wide' : ''
      }`}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 26 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.25 }}
      transition={{ duration: reduce ? 0.3 : 0.7, delay: (index % 3) * 0.06, ease: [0.22, 1, 0.36, 1] }}
    >
      <span className="ig-feature__icon" aria-hidden="true">
        <Icon />
      </span>
      <h3 className="ig-feature__title">{feature.title}</h3>
      <p className="ig-feature__body">{feature.body}</p>
    </motion.article>
  );
};

const FeaturesSection = () => (
  <section className="ig-section" id="features" aria-labelledby="ig-features-title">
    <div className="ig-shell">
      <Reveal>
        <SectionHeading
          eyebrow="The toolkit"
          title={
            <span id="ig-features-title">
              Everything Your Finance Team Needs.{' '}
              <span className="ig-gradient-text">Nothing Slips Through.</span>
            </span>
          }
          lead="Six capabilities that work as one loop — extraction feeds verification, verification feeds review, and every action lands in the record."
        />
      </Reveal>

      <div className="ig-features">
        {FEATURES.map((feature, index) => (
          <FeatureCard key={feature.id} feature={feature} index={index} />
        ))}
      </div>
    </div>
  </section>
);

export default FeaturesSection;
