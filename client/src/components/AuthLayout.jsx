import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import './AuthLayout.css';
import { useAppearance } from '../context/AppearanceContext.jsx';

const FEATURES = [
  'Gemini-powered structured extraction with per-field confidence',
  'Deterministic verification of every line item, tax and total',
  'Duplicate detection that blocks a second approval at the database level',
  'Full audit trail of uploads, corrections and decisions',
];

const AuthLayout = ({ children, title, subtitle, footer }) => {
  const { vars } = useAppearance();
  return (
  <div className="auth-screen user-colour-theme grid min-h-screen lg:grid-cols-2" style={vars}>
    <div className="auth-brand hidden flex-col justify-between bg-navy-900 p-10 text-white lg:flex">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-white/10 p-2.5">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <div>
          <p className="text-lg font-semibold">InvoiceGuard AI</p>
          <p className="text-xs text-navy-200">SmartDocs accounts payable control</p>
        </div>
      </div>

      <div className="auth-intro max-w-md">
        <h1 className="text-3xl font-semibold leading-tight">
          Extract, verify and de-duplicate invoices before they are paid.
        </h1>
        <p className="mt-4 text-sm text-navy-200">
          Every invoice is read by an AI extraction layer, checked against deterministic
          accounting rules and compared with everything already approved.
        </p>
        <ul className="mt-8 space-y-3">
          {FEATURES.map((feature) => (
            <li key={feature} className="flex items-start gap-3 text-sm text-navy-100">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
              {feature}
            </li>
          ))}
        </ul>
      </div>

      <p className="text-xs text-navy-300">
        Hiring assessment build · MERN · Gemini · MongoDB Atlas
      </p>
    </div>

    <div className="auth-form-panel flex items-center justify-center bg-base-200 px-4 py-10">
      <div className="auth-form-content w-full max-w-md">
        <Link
          to="/"
          className="auth-home-link mb-6 inline-flex min-h-10 items-center gap-2 rounded-md px-1 text-sm font-medium text-navy-800 transition-colors hover:text-navy-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500 focus-visible:ring-offset-2"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to home
        </Link>
        <div className="mb-6 flex items-center gap-2 lg:hidden">
          <div className="rounded-lg bg-navy-900 p-2">
            <ShieldCheck className="h-5 w-5 text-white" />
          </div>
          <span className="font-semibold text-slate-900">InvoiceGuard AI</span>
        </div>
        <div className="auth-card app-card p-6 sm:p-8">
          <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <div className="mt-4 text-center text-sm text-slate-600">{footer}</div>}
      </div>
    </div>
  </div>
  );
};

export default AuthLayout;
