import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Ban,
  CircleCheck,
  Info,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  UserRoundCheck,
} from 'lucide-react';
import { DEMO_INVOICE, SHOWCASE_STEPS } from './data.js';
import { formatMoney } from '../../lib/format.js';
import { Reveal, SectionHeading } from './ui.jsx';

const HIGHLIGHTS = {
  0: [{ top: '6%', left: '4%', width: '92%', height: '88%' }],
  1: [
    { top: '9%', left: '5%', width: '56%', height: '11%' },
    { top: '9%', right: '4%', width: '30%', height: '11%' },
  ],
  2: [{ bottom: '6%', left: '4%', width: '92%', height: '27%' }],
  3: [{ top: '9%', right: '4%', width: '30%', height: '11%' }],
  4: [{ bottom: '6%', left: '4%', width: '92%', height: '27%' }],
};

const STATUS = {
  0: { label: 'Queued for extraction', tone: 'cyan' },
  1: { label: 'Extraction complete', tone: 'violet' },
  2: { label: 'Verification passed', tone: 'emerald' },
  3: { label: 'Duplicate check complete', tone: 'cyan' },
};

const ShowcasePanel = ({ scenario, step }) => {
  const duplicate = scenario === 'duplicate';

  if (step === 0) {
    return (
      <>
        <Row label="File" value="northwind-invoice.pdf" />
        <Row label="Type" value="PDF · 1 page · text layer" />
        <Row label="Received" value="just now" />
        <Row label="Queued as" value="processing" />
        <Foot tone="cyan">Waiting for the extraction worker</Foot>
      </>
    );
  }

  if (step === 1) {
    return (
      <>
        <Row label="Vendor" value={DEMO_INVOICE.vendor} />
        <Row label="Invoice number" value={DEMO_INVOICE.number} />
        <Row label="Invoice date" value={DEMO_INVOICE.date} />
        <Row label="Line items" value={`${DEMO_INVOICE.items.length} detected`} />
        <Row label="Grand total" value={formatMoney(DEMO_INVOICE.total, DEMO_INVOICE.currency)} />
        <Foot tone="violet">Average field confidence 96%</Foot>
      </>
    );
  }

  if (step === 2) {
    return (
      <>
        <Row label="Subtotal + tax" value="600.00 + 120.00" />
        <Row label="Computed total" value="720.00" />
        <Row label="Printed total" value="720.00" />
        <Row label="Checks" value="21 passed · 0 failed" />
        <Row label="Score" value="100 / 100" />
        <Foot tone="emerald">All deterministic checks passed</Foot>
      </>
    );
  }

  if (step === 3) {
    return (
      <>
        <Row label="Compared on" value="vendor · number · amount" />
        <Row label="Candidate matches" value={duplicate ? '1 exact match' : 'none'} />
        <Row
          label="Conflict"
          value={duplicate ? `${DEMO_INVOICE.number} already approved` : 'no approved duplicate'}
        />
        <Row label="Blocking" value={duplicate ? 'yes' : 'no'} />
        <Foot tone={duplicate ? 'rose' : 'emerald'}>
          {duplicate
            ? 'Approval would be refused with HTTP 409'
            : 'No approved or paid invoice shares this key'}
        </Foot>
      </>
    );
  }

  return (
    <>
      <Row label="Recommendation" value={duplicate ? 'Blocked' : 'Ready for review'} />
      <Row label="Reason" value={duplicate ? 'Exact duplicate of an approved invoice' : 'Clean verification'} />
      <Row label="Next action" value={duplicate ? 'Reject or escalate' : 'A clerk approves'} />
      <Row label="Recorded in" value="audit trail" />
      <Foot tone={duplicate ? 'rose' : 'emerald'}>
        {duplicate ? (
          <>
            <Ban size={12} /> Approve disabled while the conflict stands
          </>
        ) : (
          <>
            <UserRoundCheck size={12} /> Awaiting a human decision
          </>
        )}
      </Foot>
    </>
  );
};

const Row = ({ label, value }) => (
  <div className="ig-data__row">
    <span>{label}</span>
    <b>{value}</b>
  </div>
);

const Foot = ({ tone = 'emerald', children }) => (
  <div className="ig-data__foot">
    <span className={`ig-chip ig-chip--${tone}`}>{children}</span>
  </div>
);

const ProductShowcase = () => {
  const [scenario, setScenario] = useState('clean');
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reduce = useReducedMotion();
  const timer = useRef(null);

  useEffect(() => {
    if (!playing) return undefined;
    if (step >= SHOWCASE_STEPS.length - 1) {
      setPlaying(false);
      return undefined;
    }
    timer.current = window.setTimeout(() => setStep((current) => current + 1), 1500);
    return () => window.clearTimeout(timer.current);
  }, [playing, step]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const reset = (nextScenario = scenario) => {
    setPlaying(false);
    setScenario(nextScenario);
    setStep(0);
  };

  const run = () => {
    if (step >= SHOWCASE_STEPS.length - 1) setStep(0);
    setPlaying(true);
  };

  const duplicate = scenario === 'duplicate';
  const status = STATUS[step];
  const highlights = useMemo(() => HIGHLIGHTS[step] || [], [step]);
  const progress = (step + 1) / SHOWCASE_STEPS.length;

  return (
    <section className="ig-section" id="product" aria-labelledby="ig-product-title">
      <div className="ig-shell">
        <Reveal>
          <SectionHeading
            eyebrow="Interactive demo"
            title={
              <span id="ig-product-title">
                Watch a document become a <span className="ig-gradient-text">decision.</span>
              </span>
            }
            lead="Step through the same five stages the application runs. The invoice below is illustrative sample data, not a processed customer document."
          />
        </Reveal>

        <Reveal delay={0.05}>
          <div className="ig-showcase">
            <div className="ig-showcase__top">
              <span className="ig-showcase__label">
                Product demonstration · <b>illustrative sample data</b>
              </span>
              <div className="ig-scenario" role="group" aria-label="Demo scenario">
                <button
                  type="button"
                  aria-pressed={!duplicate}
                  onClick={() => reset('clean')}
                >
                  Clean invoice
                </button>
                <button
                  type="button"
                  aria-pressed={duplicate}
                  onClick={() => reset('duplicate')}
                >
                  Duplicate invoice
                </button>
              </div>
            </div>

            <div className="ig-showcase__grid">
              <div className="ig-doc" aria-hidden="true">
                <div className="ig-doc__head">
                  <div>
                    <p className="ig-doc__vendor">{DEMO_INVOICE.vendor}</p>
                    <p className="ig-doc__small">{DEMO_INVOICE.subtitle}</p>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <p className="ig-doc__small">Invoice number</p>
                    <p style={{ fontSize: 12, fontWeight: 700 }}>{DEMO_INVOICE.number}</p>
                  </div>
                </div>

                <dl className="ig-doc__meta">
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

                <div className="ig-doc__items">
                  <div className="ig-doc__item ig-doc__item--head">
                    <span>Item</span>
                    <span>Qty</span>
                    <span>Amount</span>
                  </div>
                  {DEMO_INVOICE.items.map((item) => (
                    <div className="ig-doc__item" key={item.description}>
                      <span>{item.description}</span>
                      <span>{item.qty}</span>
                      <span>{item.total.toFixed(2)}</span>
                    </div>
                  ))}
                </div>

                <div className="ig-doc__totals">
                  <div className="ig-doc__total">
                    <span>Subtotal</span>
                    <span>{formatMoney(DEMO_INVOICE.subtotal, DEMO_INVOICE.currency)}</span>
                  </div>
                  <div className="ig-doc__total">
                    <span>VAT 20%</span>
                    <span>{formatMoney(DEMO_INVOICE.tax, DEMO_INVOICE.currency)}</span>
                  </div>
                  <div className="ig-doc__total ig-doc__total--grand">
                    <span>Total due</span>
                    <span>{formatMoney(DEMO_INVOICE.total, DEMO_INVOICE.currency)}</span>
                  </div>
                </div>

                <AnimatePresence>
                  {highlights.map((style, index) => (
                    <motion.span
                      key={`${step}-${index}`}
                      className="ig-doc__highlight"
                      style={style}
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: reduce ? 0.1 : 0.4, ease: [0.22, 1, 0.36, 1] }}
                    />
                  ))}
                </AnimatePresence>

                {duplicate && step === 4 && (
                  <motion.div
                    initial={{ opacity: 0, rotate: -8, scale: 0.8 }}
                    animate={{ opacity: 1, rotate: -7, scale: 1 }}
                    style={{
                      position: 'absolute',
                      left: '8%',
                      bottom: '12%',
                      padding: '6px 12px',
                      borderRadius: 8,
                      border: '1.5px solid #e11d48',
                      color: '#be123c',
                      fontFamily: "'Space Grotesk', sans-serif",
                      fontSize: 12,
                      fontWeight: 700,
                      letterSpacing: '0.08em',
                      background: 'rgba(255, 228, 236, 0.75)',
                    }}
                  >
                    DUPLICATE
                  </motion.div>
                )}
              </div>

              <div className="ig-flowpanel">
                <div className="ig-steps" role="group" aria-label="Simulated processing steps">
                  {SHOWCASE_STEPS.map((item, index) => (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={index === step}
                      aria-current={index === step ? 'step' : undefined}
                      data-done={index < step}
                      className="ig-step"
                      onClick={() => {
                        setPlaying(false);
                        setStep(index);
                      }}
                    >
                      <span className="ig-step__num">
                        {index < step ? <CircleCheck size={10} /> : index + 1}
                      </span>
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="ig-progress" aria-hidden="true">
                  <i style={{ transform: `scaleX(${progress})` }} />
                </div>

                <div className="ig-data">
                  <div className="ig-data__head">
                    <span className="ig-data__title">
                      {SHOWCASE_STEPS[step].label} · step {step + 1} of {SHOWCASE_STEPS.length}
                    </span>
                    <span className={`ig-chip ig-chip--${status?.tone || (duplicate ? 'rose' : 'emerald')}`}>
                      {playing ? <Loader2 size={11} className="ig-spin" /> : <Sparkles size={11} />}
                      {step === SHOWCASE_STEPS.length - 1
                        ? duplicate
                          ? 'blocked'
                          : 'ready'
                        : status?.label}
                    </span>
                  </div>

                  <div className="ig-data__rows" aria-live="polite">
                    <ShowcasePanel scenario={scenario} step={step} />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button type="button" className="ig-btn ig-btn--primary ig-btn--sm" onClick={run}>
                    {playing ? <Loader2 className="ig-spin" /> : <Play />}
                    {playing ? 'Running…' : 'Run demo'}
                  </button>
                  <button type="button" className="ig-btn ig-btn--ghost ig-btn--sm" onClick={() => reset()}>
                    <RotateCcw />
                    Reset
                  </button>
                </div>
              </div>
            </div>

            <p className="ig-showcase__note">
              <Info size={13} />
              Illustrative sample values. No invoice is uploaded or sent to an AI model on this
              page — sign in to run the real pipeline.
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
};

export default ProductShowcase;
