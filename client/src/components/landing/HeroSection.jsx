import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import {
  ArrowRight,
  BadgeCheck,
  Check,
  CircleCheck,
  CopyCheck,
  ScanText,
  ShieldCheck,
  Sparkles,
  UserRoundCheck,
} from 'lucide-react';
import { DEMO_INVOICE } from './data.js';
import { formatMoney } from '../../lib/format.js';
import { EASE, Magnetic, scrollToId } from './ui.jsx';

const lineMotion = (index, reduce) => ({
  initial: reduce ? { opacity: 0 } : { opacity: 0, y: 26, filter: 'blur(8px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
  transition: { duration: reduce ? 0.3 : 0.9, delay: 0.08 + index * 0.11, ease: EASE },
});

const BADGES = [
  { label: 'Invoice extracted', tone: 'violet', icon: Sparkles, delay: 0 },
  { label: 'Verification passed', tone: 'emerald', icon: ShieldCheck, delay: 0.6 },
  { label: 'Duplicate check complete', tone: 'cyan', icon: CopyCheck, delay: 1.2 },
  { label: 'Human review required', tone: 'amber', icon: UserRoundCheck, delay: 1.8 },
];

const FIELDS = [
  { label: 'Vendor', value: 'Northwind Traders BV', confidence: 98 },
  { label: 'Invoice number', value: 'INV-2024-4001', confidence: 96 },
  { label: 'Invoice date', value: '28 May 2024', confidence: 93 },
  { label: 'Grand total', value: formatMoney(DEMO_INVOICE.total, DEMO_INVOICE.currency), confidence: 97 },
];

const HeroSection = () => {
  const reduce = useReducedMotion();
  const stageRef = useRef(null);
  const rotateX = useMotionValue(0);
  const rotateY = useMotionValue(0);
  const springX = useSpring(rotateX, { stiffness: 90, damping: 16, mass: 0.6 });
  const springY = useSpring(rotateY, { stiffness: 90, damping: 16, mass: 0.6 });

  const handleMove = (event) => {
    if (reduce || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    rotateX.set(py * -7);
    rotateY.set(px * 9);
  };

  const resetTilt = () => {
    rotateX.set(0);
    rotateY.set(0);
  };

  return (
    <section className="ig-hero" aria-labelledby="ig-hero-title">
      <div className="ig-shell ig-hero__grid">
        <div className="ig-hero__copy">
          <motion.span
            className="ig-eyebrow ig-eyebrow--dot ig-hero__eyebrow"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: EASE }}
          >
            AI-powered invoice intelligence
          </motion.span>

          <h1 id="ig-hero-title" className="ig-display ig-h1 ig-hero__title">
            <motion.span {...lineMotion(0, reduce)}>Your Invoices.</motion.span>
            <motion.span className="ig-gradient-text" {...lineMotion(1, reduce)}>
              Understood.
              <br />
              Verified.
            </motion.span>
            <motion.span {...lineMotion(2, reduce)}>Protected.</motion.span>
          </h1>

          <motion.p
            className="ig-lead ig-hero__lead"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.42, ease: EASE }}
          >
            Turn complex invoices into trusted financial data. Extract information with AI, catch
            calculation errors and detect duplicate invoices before they become expensive mistakes.
          </motion.p>

          <motion.div
            className="ig-hero__actions"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.54, ease: EASE }}
          >
            <Magnetic strength={7}>
              <Link to="/register" className="ig-btn ig-btn--primary">
                Start Processing Invoices
                <ArrowRight />
              </Link>
            </Magnetic>
            <button
              type="button"
              className="ig-btn ig-btn--ghost"
              onClick={() => scrollToId('how-it-works')}
            >
              Explore How It Works
            </button>
          </motion.div>

          <motion.div
            className="ig-hero__meta"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.9, delay: 0.72 }}
          >
            <span>
              <Check /> Deterministic checks
            </span>
            <span>
              <Check /> Human approval
            </span>
            <span>
              <Check /> Full audit trail
            </span>
          </motion.div>
        </div>

        <motion.div
          className="ig-hero__visual"
          initial={{ opacity: 0, y: 34 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.25, ease: EASE }}
        >
          <div
            className="ig-hero__stage"
            ref={stageRef}
            onMouseMove={handleMove}
            onMouseLeave={resetTilt}
          >
            <div className="ig-stage__glow" aria-hidden="true" />
            <div className="ig-stage__ring" aria-hidden="true" />

            <motion.div
              className="ig-hero__tilt"
              style={reduce ? undefined : { rotateX: springX, rotateY: springY, transformStyle: 'preserve-3d' }}
              aria-hidden="true"
            >
              <svg className="ig-connectors" viewBox="0 0 560 528" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="ig-line-gradient" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#7c5cff" stopOpacity="0.9" />
                    <stop offset="55%" stopColor="#3b6dff" stopOpacity="0.7" />
                    <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.9" />
                  </linearGradient>
                </defs>
                <path d="M 320 196 C 372 176 392 138 452 132" />
                <path d="M 318 318 C 372 330 402 356 402 404" />
                <path d="M 286 402 C 320 424 336 430 360 436" />
                <circle cx="452" cy="132" r="3" />
                <circle cx="402" cy="404" r="3" />
                <circle cx="360" cy="436" r="3" />
              </svg>

              <div className="ig-invoice">
                <span className="ig-scanline" />
                <div className="ig-invoice__top">
                  <div className="ig-invoice__brand">
                    <span className="ig-invoice__brand-mark" />
                    <div>
                      <p className="ig-invoice__name">{DEMO_INVOICE.vendor}</p>
                      <p className="ig-invoice__sub">Invoice</p>
                    </div>
                  </div>
                  <div className="ig-invoice__no">
                    Number
                    <strong>{DEMO_INVOICE.number}</strong>
                  </div>
                </div>

                <dl className="ig-invoice__meta">
                  <div>
                    <dt>Issued</dt>
                    <dd>{DEMO_INVOICE.date}</dd>
                  </div>
                  <div>
                    <dt>Due</dt>
                    <dd>{DEMO_INVOICE.due}</dd>
                  </div>
                  <div>
                    <dt>Currency</dt>
                    <dd>{DEMO_INVOICE.currency}</dd>
                  </div>
                </dl>

                <div className="ig-invoice__items">
                  <div className="ig-invoice__row ig-invoice__row--head">
                    <span>Description</span>
                    <span>Qty</span>
                    <span>Total</span>
                  </div>
                  {DEMO_INVOICE.items.map((item) => (
                    <div className="ig-invoice__row" key={item.description}>
                      <span>{item.description}</span>
                      <span>{item.qty}</span>
                      <span>{item.total.toFixed(2)}</span>
                    </div>
                  ))}
                </div>

                <div className="ig-invoice__totals">
                  <div className="ig-invoice__total-row">
                    <span>Subtotal</span>
                    <span>{DEMO_INVOICE.subtotal.toFixed(2)}</span>
                  </div>
                  <div className="ig-invoice__total-row">
                    <span>VAT 20%</span>
                    <span>{DEMO_INVOICE.tax.toFixed(2)}</span>
                  </div>
                  <div className="ig-invoice__total-row ig-invoice__total-row--grand">
                    <span>Total due</span>
                    <span>{formatMoney(DEMO_INVOICE.total, DEMO_INVOICE.currency)}</span>
                  </div>
                </div>
              </div>

              <div className="ig-extract">
                <div className="ig-extract__head">
                  <span className="ig-extract__title">Extracted data</span>
                  <span className="ig-chip ig-chip--violet">
                    <span className="ig-dot" />
                    AI
                  </span>
                </div>
                {FIELDS.map((field, index) => (
                  <div className="ig-extract__field" key={field.label}>
                    <div className="ig-extract__label">
                      <span>{field.label}</span>
                      <span>{field.confidence}%</span>
                    </div>
                    <div className="ig-extract__value">{field.value}</div>
                    <div
                      className={`ig-confidence ${
                        field.confidence > 95
                          ? 'ig-confidence--high'
                          : field.confidence > 90
                            ? ''
                            : 'ig-confidence--medium'
                      }`}
                    >
                      <i
                        style={{
                          width: `${field.confidence}%`,
                          animationDelay: `${0.35 + index * 0.12}s`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="ig-verify-mini">
                <div className="ig-verify-mini__head">
                  <BadgeCheck size={15} />
                  Verification
                  <span className="ig-verify-mini__score">100</span>
                </div>
                <div className="ig-verify-mini__checks">
                  <div className="ig-verify-mini__check">
                    <span>Line items reconcile</span>
                    <b>
                      <CircleCheck size={11} /> pass
                    </b>
                  </div>
                  <div className="ig-verify-mini__check">
                    <span>Tax and total match</span>
                    <b>
                      <CircleCheck size={11} /> pass
                    </b>
                  </div>
                  <div className="ig-verify-mini__check">
                    <span>Duplicate match</span>
                    <b>
                      <CircleCheck size={11} /> none
                    </b>
                  </div>
                </div>
              </div>

              <div className="ig-status-stack">
                {BADGES.map((badge) => (
                  <motion.span
                    key={badge.label}
                    className={`ig-float-badge ig-float-badge--${badge.tone}`}
                    initial={{ opacity: 0, x: -14 }}
                    animate={
                      reduce
                        ? { opacity: 1, x: 0 }
                        : { opacity: 1, x: 0, y: [0, -5, 0] }
                    }
                    transition={{
                      opacity: { duration: 0.5, delay: 0.7 + badge.delay * 0.25 },
                      x: { duration: 0.6, delay: 0.7 + badge.delay * 0.25, ease: EASE },
                      y: {
                        duration: 6,
                        delay: 1 + badge.delay,
                        repeat: Infinity,
                        ease: 'easeInOut',
                      },
                    }}
                  >
                    <badge.icon />
                    {badge.label}
                  </motion.span>
                ))}
              </div>
            </motion.div>
          </div>
        </motion.div>
      </div>
    </section>
  );
};

export default HeroSection;
