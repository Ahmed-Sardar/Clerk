import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  CircleCheck,
  Clock,
  Layers,
  ScanLine,
  Sparkles,
  Upload,
} from 'lucide-react';
import { Reveal, SectionHeading } from './ui.jsx';

const STAGES = [
  {
    id: 'problem',
    tone: 'problem',
    index: '01',
    kicker: 'The problem',
    title: 'Invoices arrive faster than anyone can read them.',
    copy: 'A stack of PDFs and scans, a spreadsheet that has drifted, and numbers retyped by hand. Mismatched totals and repeated invoices hide in plain sight until finance closes the month.',
    points: [
      'Manual keying of vendor, date and line items',
      'Totals that do not reconcile with the lines',
      'The same invoice approved twice by two teams',
    ],
    icon: Layers,
  },
  {
    id: 'intelligence',
    tone: 'intel',
    index: '02',
    kicker: 'The intelligence',
    title: 'A machine reads first, so people can decide.',
    copy: 'The extraction layer reads the text layer or runs OCR on scans, then structures the vendor, invoice number, dates, line items and totals — with a confidence value attached to every field.',
    points: [
      'Structured extraction with per-field confidence',
      'Fixed arithmetic rules re-check every line',
      'Vendor, number and amount compared for duplicates',
    ],
    icon: ScanLine,
  },
  {
    id: 'confidence',
    tone: 'trust',
    index: '03',
    kicker: 'The confidence',
    title: 'Clean data, a clear status, and a human in charge.',
    copy: 'Failures are explained, not hidden. Corrections re-run the checks, duplicates block the approve action, and the decision is recorded against the person who made it.',
    points: [
      'Score, severity and reason for every check',
      'Approval blocked on critical or duplicate conflicts',
      'Decision and corrections written to the audit trail',
    ],
    icon: BadgeCheck,
  },
];

const StorytellingSection = () => {
  const railRef = useRef(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: railRef,
    offset: ['start 75%', 'end 55%'],
  });
  const rawScale = useTransform(scrollYProgress, [0, 1], [0, 1]);
  const scaleY = useSpring(rawScale, { stiffness: 90, damping: 26 });

  return (
    <section className="ig-section ig-story" id="story" aria-labelledby="ig-story-title">
      <div className="ig-shell">
        <Reveal>
          <SectionHeading
            eyebrow="Why it exists"
            title={
              <span id="ig-story-title">
                Manual Invoice Processing <span className="ig-gradient-text">Should Be History.</span>
              </span>
            }
            lead="Three stages, one controlled pipeline: from a document nobody trusts to a decision somebody signed."
          />
        </Reveal>

        <div className="ig-stages">
          <div className="ig-story__rail" ref={railRef} aria-hidden="true">
            <motion.i style={reduce ? { transform: 'scaleY(1)' } : { scaleY }} />
          </div>
          {STAGES.map((stage, index) => (
            <Reveal key={stage.id} delay={index * 0.05}>
              <article className={`ig-stage ig-stage--${stage.tone} ${index % 2 === 1 ? 'ig-stage--flip' : ''}`}>
                <div>
                  <span className="ig-stage__index">
                    <b>{stage.index}</b>
                    {stage.kicker}
                  </span>
                  <h3 className="ig-stage__title">{stage.title}</h3>
                  <p className="ig-stage__copy">{stage.copy}</p>
                  <ul className="ig-stage__list">
                    {stage.points.map((point) => (
                      <li key={point}>
                        <stage.icon />
                        {point}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="ig-stage__visual" aria-hidden="true">
                  {stage.tone === 'problem' && (
                    <div className="ig-papers">
                      <div className="ig-paper">
                        <span className="ig-paper__tag">Mismatch</span>
                        <div className="ig-paper__line ig-paper__line--short" />
                        <div className="ig-paper__line" />
                        <div className="ig-paper__line" />
                        <div className="ig-paper__line ig-paper__line--accent" />
                      </div>
                      <div className="ig-paper">
                        <div className="ig-paper__line ig-paper__line--short" />
                        <div className="ig-paper__line" />
                        <div className="ig-paper__line ig-paper__line--accent" />
                      </div>
                      <div className="ig-paper">
                        <div className="ig-paper__line ig-paper__line--short" />
                        <div className="ig-paper__line" />
                        <div className="ig-paper__line" />
                        <div className="ig-paper__line ig-paper__line--short" />
                        <span className="ig-paper__stamp">DUPLICATE?</span>
                      </div>
                      <span className="ig-chip ig-chip--rose" style={{ position: 'absolute', top: 6, right: 0 }}>
                        <AlertTriangle size={12} /> Totals do not add up
                      </span>
                    </div>
                  )}

                  {stage.tone === 'intel' && (
                    <div className="ig-scanner">
                      <div className="ig-scanner__doc">
                        <span className="ig-scanner__beam" />
                        <div className="ig-paper__line" />
                        <div className="ig-paper__line ig-paper__line--short" />
                        <div className="ig-paper__line" />
                        <div className="ig-paper__line" />
                        <div className="ig-paper__line ig-paper__line--short" />
                        <div className="ig-paper__line" />
                      </div>
                      <span className="ig-scanner__chip ig-scanner__chip--1">
                        <Sparkles size={11} /> Vendor found
                      </span>
                      <span className="ig-scanner__chip ig-scanner__chip--2">Line items parsed</span>
                      <span className="ig-scanner__chip ig-scanner__chip--3">Totals matched</span>
                    </div>
                  )}

                  {stage.tone === 'trust' && (
                    <div className="ig-verified">
                      <div className="ig-verified__head">
                        <span className="ig-verified__ring">
                          <CircleCheck size={18} />
                        </span>
                        <div>
                          <p style={{ fontSize: 12, fontWeight: 700, color: '#eafff7' }}>
                            Verification passed
                          </p>
                          <p style={{ fontSize: 10, color: '#8fa3b5' }}>
                            INV-2024-4001 · Northwind Traders BV
                          </p>
                        </div>
                      </div>
                      <div className="ig-verified__rows">
                        <div className="ig-verified__row">
                          <span>Checks passed</span>
                          <b>21 / 21</b>
                        </div>
                        <div className="ig-verified__row">
                          <span>Duplicate match</span>
                          <b>none</b>
                        </div>
                        <div className="ig-verified__row">
                          <span>Reviewed by</span>
                          <b>finance clerk</b>
                        </div>
                      </div>
                      <div className="ig-verified__approve">
                        <BadgeCheck size={14} /> Approval ready
                      </div>
                    </div>
                  )}
                </div>
              </article>
            </Reveal>
          ))}
        </div>

        <Reveal delay={0.05}>
          <div className="ig-about" id="about">
            <div>
              <span className="ig-eyebrow">About InvoiceGuard AI</span>
              <h3 className="ig-h3" style={{ marginTop: 12, fontSize: '1.35rem' }}>
                Built as an accounts payable control desk, not a data-entry toy.
              </h3>
              <p className="ig-muted" style={{ marginTop: 10, fontSize: '0.9rem', lineHeight: 1.7 }}>
                InvoiceGuard AI pairs a language model with rules that never guess. Extraction
                proposes, verification tests, and a person decides. It was built as a working MERN
                application — React, Express, MongoDB Atlas and a Gemini extraction provider — for
                the SmartDocs invoice automation brief.
              </p>
            </div>
            <div>
              <div className="ig-about__chips">
                <span className="ig-chip ig-chip--violet">
                  <Upload size={12} /> PDF · JPG · PNG
                </span>
                <span className="ig-chip ig-chip--cyan">
                  <ScanLine size={12} /> Text layer + OCR
                </span>
                <span className="ig-chip ig-chip--emerald">
                  <CircleCheck size={12} /> Deterministic checks
                </span>
                <span className="ig-chip ig-chip--amber">
                  <Clock size={12} /> Full history
                </span>
              </div>
              <a
                className="ig-link-btn"
                style={{ marginTop: 18 }}
                href="#product"
                onClick={(event) => {
                  event.preventDefault();
                  document.getElementById('product')?.scrollIntoView({
                    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                      ? 'auto'
                      : 'smooth',
                    block: 'start',
                  });
                }}
              >
                See the product in action <ArrowRight size={14} />
              </a>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
};

export default StorytellingSection;
