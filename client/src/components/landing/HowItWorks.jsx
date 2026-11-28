import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from 'framer-motion';
import { BadgeCheck, Eye, ShieldCheck, Sparkles, UploadCloud } from 'lucide-react';
import { WORKFLOW_STEPS } from './data.js';
import { Reveal, SectionHeading } from './ui.jsx';

const ICONS = {
  upload: UploadCloud,
  sparkles: Sparkles,
  shieldCheck: ShieldCheck,
  eye: Eye,
  checkCircle: BadgeCheck,
};

const HowItWorks = () => {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 85%', 'start 30%'] });
  const raw = useTransform(scrollYProgress, [0, 1], [0, 1]);
  const scaleX = useSpring(raw, { stiffness: 80, damping: 24 });

  return (
    <section className="ig-section" id="how-it-works" aria-labelledby="ig-how-title">
      <div className="ig-shell">
        <Reveal>
          <SectionHeading
            eyebrow="The workflow"
            title={
              <span id="ig-how-title">
                From Document to Decision <span className="ig-gradient-text">in Minutes.</span>
              </span>
            }
            lead="Five stages, each with one job. Nothing is approved before the checks finish and a person signs off."
          />
        </Reveal>

        <div className="ig-workflow" ref={ref}>
          <div className="ig-workflow__line" aria-hidden="true">
            <motion.i style={reduce ? { transform: 'scaleX(1)' } : { scaleX }} />
          </div>

          {WORKFLOW_STEPS.map((step, index) => {
            const Icon = ICONS[step.icon];
            return (
              <motion.div
                className="ig-wstep"
                key={step.title}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ duration: reduce ? 0.25 : 0.6, delay: index * 0.08, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="ig-wstep__node">
                  <Icon />
                </div>
                <span className="ig-wstep__tag">STEP {index + 1}</span>
                <h3 className="ig-wstep__title">{step.title}</h3>
                <p className="ig-wstep__body">{step.body}</p>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default HowItWorks;
