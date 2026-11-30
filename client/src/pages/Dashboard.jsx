import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  CopyCheck,
  FileText,
  Inbox,
  RefreshCw,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { DuplicateBadge, StatusBadge } from '../components/StatusBadge.jsx';
import { EmptyState, ErrorState, SkeletonCards, SkeletonRows } from '../components/States.jsx';
import { formatDateTime, formatMoney, timeAgo } from '../lib/format.js';

const RANGES = [
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
  { value: 'all', label: 'All time' },
];

const ACTION_LABELS = {
  INVOICE_UPLOADED: 'Invoice uploaded',
  INVOICE_DELETED: 'Invoice deleted',
  INVOICE_EXTRACTED: 'AI extraction completed',
  INVOICE_EXTRACTION_FAILED: 'Extraction failed',
  INVOICE_VERIFIED: 'Verification completed',
  INVOICE_CORRECTED: 'Corrections saved',
  INVOICE_APPROVED: 'Invoice approved',
  INVOICE_REJECTED: 'Invoice rejected',
  CORRECTION_REQUESTED: 'Correction requested',
  DUPLICATE_DETECTED: 'Duplicate check',
  USER_LOGIN: 'Sign in',
  USER_REGISTERED: 'Account created',
  USER_LOGOUT: 'Sign out',
  USER_UPDATED: 'User updated',
  PROFILE_UPDATED: 'Profile updated',
  PASSWORD_CHANGED: 'Password changed',
};

const StatCard = ({ label, value, hint, icon: Icon, tone = 'navy', to }) => {
  const tones = {
    navy: 'bg-navy-50 text-navy-800',
    green: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    red: 'bg-red-50 text-red-700',
    slate: 'bg-slate-100 text-slate-700',
  };
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="stat-label">{label}</p>
        <span className={`rounded-lg p-1.5 ${tones[tone]}`}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-2 text-2xl font-semibold text-slate-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </>
  );

  if (to) {
    return (
      <Link to={to} className="app-card block p-4 transition hover:border-navy-300 hover:shadow-md">
        {body}
      </Link>
    );
  }
  return <div className="app-card p-4">{body}</div>;
};

const Dashboard = () => {
  const { user } = useAuth();
  const [range, setRange] = useState('30d');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/dashboard/stats', { params: { range } });
      setData(res.data.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    load();
  }, [load]);

  const totals = data?.totals;

  return (
    <div className="min-w-0 space-y-6 [&_.badge]:h-auto [&_.badge]:min-h-6 [&_.badge]:px-2.5 [&_.badge]:py-1 [&_.badge]:leading-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Welcome back, {user?.name?.split(' ')[0]}
          </h2>
          <p className="text-sm text-slate-600">
            Live figures from MongoDB · generated {data ? formatDateTime(data.generatedAt) : '—'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="join">
            {RANGES.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`btn join-item btn-sm ${range === option.value ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setRange(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-sm btn-ghost" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="sr-only sm:not-sr-only">Refresh</span>
          </button>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={load} />}

      {loading && !data && (
        <>
          <SkeletonCards />
          <div className="app-card">
            <SkeletonRows rows={6} />
          </div>
        </>
      )}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
            <StatCard
              label="Total invoices"
              value={totals.totalInvoices}
              hint={data.rangeStats ? `${data.rangeStats.created} created in range` : 'All time'}
              icon={FileText}
              to="/invoices/history"
            />
            <StatCard
              label="Processed"
              value={totals.processedInvoices}
              hint={`${totals.failedInvoices} failed`}
              icon={ClipboardList}
              to="/invoices/history"
            />
            <StatCard
              label="Pending reviews"
              value={totals.pendingReviews}
              hint={`${totals.correctionRequested} awaiting correction`}
              icon={Clock}
              tone="amber"
              to="/invoices/history?status=needs_review"
            />
            <StatCard
              label="Approved"
              value={totals.approvedInvoices}
              hint={`${formatMoney(totals.approvedValue)} tracked value (mixed currency)`}
              icon={CheckCircle2}
              tone="green"
              to="/invoices/history?status=approved"
            />
            <StatCard
              label="Rejected"
              value={totals.rejectedInvoices}
              hint="Declined by a reviewer"
              icon={XCircle}
              tone="red"
              to="/invoices/history?status=rejected"
            />
            <StatCard
              label="Duplicates"
              value={totals.duplicateInvoices}
              hint={`${totals.blockingDuplicates} blocking`}
              icon={CopyCheck}
              tone="red"
              to="/duplicates"
            />
          </div>

          {totals.totalInvoices === 0 ? (
            <EmptyState
              icon={Inbox}
              title="No invoices yet"
              description="Upload your first PDF, JPG or PNG invoice to see live statistics here."
              action={
                <Link to="/upload" className="btn btn-primary btn-sm">
                  <UploadCloud className="h-4 w-4" /> Upload an invoice
                </Link>
              }
            />
          ) : (
            <div className="grid min-w-0 gap-6 2xl:grid-cols-3">
              <div className="app-card min-w-0 overflow-hidden 2xl:col-span-2">
                <div className="flex items-center justify-between border-b border-base-300 px-4 py-4">
                  <h3 className="font-semibold text-slate-900">Recent invoices</h3>
                  <Link to="/invoices/history" className="text-sm font-medium text-navy-700 hover:underline">
                    View all
                  </Link>
                </div>
                <div className="overflow-x-auto pb-2">
                  <table className="table w-full min-w-[820px] text-sm [&_td]:align-middle [&_th]:whitespace-nowrap">
                    <thead>
                      <tr className="border-b border-base-300">
                        <th className="table-cell-head">Invoice</th>
                        <th className="table-cell-head">Vendor</th>
                        <th className="table-cell-head">Amount</th>
                        <th className="table-cell-head">Status</th>
                        <th className="table-cell-head">Duplicate</th>
                        <th className="table-cell-head">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recentInvoices.map((invoice) => (
                        <tr key={invoice._id} className="hover:bg-base-200/60">
                          <td className="px-4 py-4">
                            <p className="whitespace-nowrap font-medium text-slate-900">
                              {invoice.invoiceNumber || '(no number)'}
                            </p>
                            <p className="mt-1 text-xs leading-5 text-slate-500">
                              {timeAgo(invoice.createdAt)}
                            </p>
                          </td>
                          <td className="min-w-[180px] max-w-[260px] px-4 py-4 text-sm leading-6 text-slate-700">
                            {invoice.vendor?.name || '—'}
                          </td>
                          <td className="whitespace-nowrap px-4 py-4 text-sm font-medium text-slate-900">
                            {formatMoney(invoice.grandTotal, invoice.currency)}
                          </td>
                          <td className="px-4 py-4">
                            <StatusBadge status={invoice.status} />
                          </td>
                          <td className="px-4 py-4">
                            <DuplicateBadge classification={invoice.duplicate?.classification} />
                          </td>
                          <td className="px-4 py-4">
                            <Link
                              to={`/invoices/${invoice._id}/review`}
                              className="btn btn-ghost btn-sm whitespace-nowrap"
                            >
                              Review
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="app-card min-w-0">
                <div className="flex items-center justify-between border-b border-base-300 px-4 py-4">
                  <h3 className="font-semibold text-slate-900">Recent activity</h3>
                  <Activity className="h-4 w-4 text-slate-400" />
                </div>
                <ul className="divide-y divide-base-200">
                  {data.recentActivity.length === 0 && (
                    <li className="px-4 py-6 text-center text-sm text-slate-500">No activity yet.</li>
                  )}
                  {data.recentActivity.map((log) => (
                    <li key={log._id} className="flex gap-4 px-4 py-4">
                      <div className="mt-0.5 shrink-0">
                        {log.action.includes('FAILED') || log.action.includes('REJECTED') ? (
                          <AlertTriangle className="h-4 w-4 text-error" />
                        ) : log.action.includes('APPROVED') ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <Activity className="h-4 w-4 text-navy-500" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-slate-800">
                          {ACTION_LABELS[log.action] || log.action}
                        </p>
                        <p className="mt-1 break-words text-xs leading-5 text-slate-500">{log.description}</p>
                        <p className="mt-1.5 text-xs leading-5 text-slate-400">
                          {log.actorName} · {timeAgo(log.createdAt)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {data.rangeStats && (
            <div className="app-card px-4 py-3 text-sm text-slate-600">
              Last {data.rangeStats.days} days: <strong>{data.rangeStats.created}</strong> uploaded,{' '}
              <strong>{data.rangeStats.approved}</strong> approved,{' '}
              <strong>{data.rangeStats.rejected}</strong> rejected,{' '}
              <strong>{data.rangeStats.flagged}</strong> flagged as duplicates.
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default Dashboard;
