import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import { ShieldCheck } from 'lucide-react';

export const EASE = [0.22, 1, 0.36, 1];

export const scrollToId = (id) => {
  const element = document.getElementById(id);
  if (!element) return;
  const reduce =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const top = element.getBoundingClientRect().top + window.scrollY - 74;
  window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
};

export const Reveal = ({ children, delay = 0, y = 28, className = '', amount = 0.2 }) => {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y, filter: 'blur(10px)' }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      viewport={{ once: true, amount }}
      transition={{ duration: reduce ? 0.3 : 0.8, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
};

export const Magnetic = ({ children, className = '', strength = 8 }) => {
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const springX = useSpring(x, { stiffness: 260, damping: 18, mass: 0.4 });
  const springY = useSpring(y, { stiffness: 260, damping: 18, mass: 0.4 });

  const handleMove = (event) => {
    if (reduce) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const dy = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    x.set(dx * strength);
    y.set(dy * strength);
  };

  const reset = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <motion.span
      className={`inline-flex ${className}`}
      style={reduce ? undefined : { x: springX, y: springY }}
      onMouseMove={handleMove}
      onMouseLeave={reset}
    >
      {children}
    </motion.span>
  );
};

export const Logo = ({ small = false }) => (
  <span className={`ig-logo ${small ? 'text-sm' : ''}`}>
    <span className="ig-logo__mark" aria-hidden="true">
      <ShieldCheck size={18} strokeWidth={2.4} />
    </span>
    <span>
      InvoiceGuard <span className="ig-gradient-text">AI</span>
    </span>
  </span>
);

export const SectionHeading = ({ eyebrow, title, lead, center = false, id }) => (
  <div className={`ig-section__head ${center ? 'ig-section__head--center' : ''}`} id={id}>
    {eyebrow && <span className="ig-eyebrow">{eyebrow}</span>}
    <h2 className="ig-h2">{title}</h2>
    {lead && <p className="ig-lead">{lead}</p>}
  </div>
);
