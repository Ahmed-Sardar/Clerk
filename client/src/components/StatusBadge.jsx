import { statusLabel } from '../lib/format.js';

const STATUS_STYLES = {
  approved: 'badge-success text-white',
  needs_review: 'badge-warning text-white',
  rejected: 'badge-error text-white',
  correction_requested: 'badge-info text-white',
  processing: 'badge-ghost text-slate-700',
  failed: 'badge-error badge-outline',
};

export const StatusBadge = ({ status }) => (
  <span className={`badge badge-sm whitespace-nowrap font-medium ${STATUS_STYLES[status] || 'badge-ghost'}`}>
    {status === 'processing' && <span className="mr-1 h-2 w-2 animate-pulse rounded-full bg-slate-500" />}
    {statusLabel(status)}
  </span>
);

const DUPLICATE_STYLES = {
  exact: 'badge-error text-white',
  possible: 'badge-warning text-white',
  none: 'badge-ghost',
};

export const DuplicateBadge = ({ classification }) => {
  if (!classification || classification === 'none') {
    return <span className="badge badge-ghost badge-sm whitespace-nowrap">No duplicate</span>;
  }
  return (
    <span className={`badge badge-sm whitespace-nowrap font-medium ${DUPLICATE_STYLES[classification]}`}>
      {classification === 'exact' ? 'Exact duplicate' : 'Possible duplicate'}
    </span>
  );
};

export const ConfidenceBadge = ({ value }) => {
  if (typeof value !== 'number') return <span className="badge badge-ghost badge-sm">Unknown</span>;
  const pct = Math.round(value * 100);
  const className =
    pct >= 80 ? 'badge-success text-white' : pct >= 60 ? 'badge-warning text-white' : 'badge-error text-white';
  return <span className={`badge badge-sm ${className}`}>{pct}% confidence</span>;
};

export const RoleBadge = ({ role }) => (
  <span className={`badge badge-sm ${role === 'admin' ? 'badge-primary' : 'badge-ghost'}`}>
    {role === 'admin' ? 'Administrator' : 'Clerk'}
  </span>
);
