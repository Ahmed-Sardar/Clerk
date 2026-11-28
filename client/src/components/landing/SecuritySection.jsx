import { KeyRound, Lock, ScrollText, ShieldCheck, Users, UserRoundCheck } from 'lucide-react';
import { TRUST_CONTROLS } from './data.js';
import { Reveal, SectionHeading } from './ui.jsx';

const ICONS = {
  userCheck: UserRoundCheck,
  users: Users,
  key: KeyRound,
  lock: Lock,
  scroll: ScrollText,
  shieldCheck: ShieldCheck,
};

const SecuritySection = () => (
  <section className="ig-section" id="security" aria-labelledby="ig-security-title">
    <div className="ig-shell">
      <Reveal>
        <SectionHeading
          eyebrow="Control"
          title={
            <span id="ig-security-title">
              AI Can Extract. <span className="ig-gradient-text">Your Team Stays in Control.</span>
            </span>
          }
          lead="Automation narrows the decision; it never takes it. These are the controls implemented in this build."
        />
      </Reveal>

      <Reveal delay={0.05}>
        <div className="ig-security">
          <div className="ig-security__grid">
            <div>
              <div className="ig-security__shield" aria-hidden="true">
                <span className="ig-security__halo" />
                <span className="ig-security__orbit ig-security__orbit--1">
                  <i />
                </span>
                <span className="ig-security__orbit ig-security__orbit--2">
                  <i />
                </span>
                <span className="ig-security__core">
                  <ShieldCheck />
                </span>
              </div>
              <p className="ig-security__caption">
                No certifications or compliance badges are implied. The list beside this shield
                describes what the application actually enforces today.
              </p>
            </div>

            <div className="ig-security__list">
              {TRUST_CONTROLS.map((control) => {
                const Icon = ICONS[control.icon];
                return (
                  <div className="ig-control" key={control.title}>
                    <span className="ig-control__icon" aria-hidden="true">
                      <Icon />
                    </span>
                    <div>
                      <p className="ig-control__title">{control.title}</p>
                      <p className="ig-control__body">{control.body}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </Reveal>
    </div>
  </section>
);

export default SecuritySection;
