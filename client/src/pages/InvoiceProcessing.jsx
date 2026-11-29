import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Clock, RefreshCw, RotateCcw, UploadCloud } from 'lucide-react';
import api from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { DuplicateBadge, StatusBadge } from '../components/StatusBadge.jsx';
import { EmptyState, ErrorState, SkeletonRows, Spinner } from '../components/States.jsx';
import { formatMoney, timeAgo } from '../lib/format.js';

const InvoiceProcessing = () => {
  const toast = useToast();
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retrying, setRetrying] = useState({});
  const timer = useRef(null);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/invoices', { params: { limit: 30, sort: 'createdAt', order: 'desc' } });
      setInvoices(res.data.data);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const processing = invoices.filter((invoice) => invoice.status === 'processing');
  const failed = invoices.filter((invoice) => invoice.status === 'failed');
  const completed = invoices
    .filter((invoice) => !['processing', 'failed'].includes(invoice.status))
    .slice(0, 8);

  useEffect(() => {
    if (!processing.length) {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = null;
      return undefined;
    }
    timer.current = window.setTimeout(() => load({ silent: true }), 2500);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [processing.length, invoices, load]);

  const reprocess = async (id) => {
    setRetrying((current) => ({ ...current, [id]: true }));
    try {
      await api.post(`/invoices/${id}/reprocess`);
      toast.info('Re-extraction started.');
      await load({ silent: true });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRetrying((current) => ({ ...current, [id]: false }));
    }
  };

  return (
    <div className="min-w-0 space-y-6 [&_.badge]:h-auto [&_.badge]:min-h-6 [&_.badge]:px-2.5 [&_.badge]:py-1 [&_.badge]:leading-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Processing queue</h2>
          <p className="text-sm text-slate-600">
            Extraction and verification run in the background. This page refreshes automatically
            while work is in progress.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => load()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <Link to="/upload" className="btn btn-primary btn-sm">
            <UploadCloud className="h-4 w-4" /> Upload
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="app-card p-4">
          <p className="stat-label">Processing</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{processing.length}</p>
        </div>
        <div className="app-card p-4">
          <p className="stat-label">Needs review</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">
            {invoices.filter((invoice) => invoice.status === 'needs_review').length}
          </p>
        </div>
        <div className="app-card p-4">
          <p className="stat-label">Failed</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{failed.length}</p>
        </div>
        <div className="app-card p-4">
          <p className="stat-label">Completed (recent)</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{completed.length}</p>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={() => load()} />}

      {loading && invoices.length === 0 && (
        <div className="app-card">
          <SkeletonRows rows={5} />
        </div>
      )}

      {!loading && invoices.length === 0 && !error && (
        <EmptyState
          icon={UploadCloud}
          title="Nothing is in the queue"
          description="Upload an invoice and its extraction status will appear here."
          action={
            <Link to="/upload" className="btn btn-primary btn-sm">
              Upload an invoice
            </Link>
          }
        />
      )}

      {processing.length > 0 && (
        <div className="app-card">
          <div className="flex flex-wrap items-center gap-3 border-b border-base-300 px-4 py-4">
            <Spinner className="h-4 w-4 text-navy-700" />
            <h3 className="font-semibold text-slate-900">In progress</h3>
          </div>
          <ul className="divide-y divide-base-200">
            {processing.map((invoice) => (
              <li key={invoice._id} className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {invoice.document?.originalName}
                  </p>
                  <p className="text-xs text-slate-500">Uploaded {timeAgo(invoice.createdAt)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs text-slate-500">Extracting & verifying…</span>
                  <StatusBadge status={invoice.status} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {failed.length > 0 && (
        <div className="app-card">
          <div className="flex flex-wrap items-center gap-3 border-b border-base-300 px-4 py-4">
            <AlertTriangle className="h-4 w-4 text-error" />
            <h3 className="font-semibold text-slate-900">Failed processing</h3>
          </div>
          <ul className="divide-y divide-base-200">
            {failed.map((invoice) => (
              <li key={invoice._id} className="px-4 py-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {invoice.document?.originalName}
                    </p>
                    <p className="text-xs text-slate-500">Uploaded {timeAgo(invoice.createdAt)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <StatusBadge status={invoice.status} />
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => reprocess(invoice._id)}
                      disabled={retrying[invoice._id]}
                    >
                      {retrying[invoice._id] ? (
                        <Spinner className="h-3 w-3" />
                      ) : (
                        <RotateCcw className="h-3 w-3" />
                      )}
                      Re-run extraction
                    </button>
                  </div>
                </div>
                <p className="mt-2 rounded bg-error/5 px-2 py-1 text-xs text-error">
                  {invoice.status === 'failed'
                    ? 'Processing failed. Open the invoice to see the stored error, or re-run extraction.'
                    : 'Processing failed.'}
                </p>
                <Link
                  to={`/invoices/${invoice._id}/review`}
                  className="mt-1 inline-block text-xs font-medium text-navy-700 hover:underline"
                >
                  Open invoice
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {completed.length > 0 && (
        <div className="app-card">
          <div className="flex items-center justify-between border-b border-base-300 px-4 py-4">
            <h3 className="flex flex-wrap items-center gap-3 font-semibold text-slate-900">
              <Clock className="h-4 w-4 text-slate-400" /> Recently completed
            </h3>
            <Link to="/invoices/history" className="text-sm font-medium text-navy-700 hover:underline">
              Full history
            </Link>
          </div>
          <div className="overflow-x-auto pb-2">
            <table className="table w-full min-w-[960px] text-sm [&_td]:align-middle [&_th]:whitespace-nowrap">
              <thead>
                <tr className="border-b border-base-300">
                  <th className="table-cell-head">Invoice</th>
                  <th className="table-cell-head">Vendor</th>
                  <th className="table-cell-head">Amount</th>
                  <th className="table-cell-head">Status</th>
                  <th className="table-cell-head">Duplicate</th>
                  <th className="table-cell-head" />
                </tr>
              </thead>
              <tbody>
                {completed.map((invoice) => (
                  <tr key={invoice._id} className="hover:bg-base-200/60">
                    <td className="whitespace-nowrap px-4 py-4 text-sm font-medium text-slate-900">
                      {invoice.invoiceNumber || '(no number)'}
                    </td>
                    <td className="min-w-[240px] max-w-[340px] px-4 py-4 text-sm leading-6 text-slate-700">{invoice.vendor?.name || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-4 text-sm">{formatMoney(invoice.grandTotal, invoice.currency)}</td>
                    <td className="px-4 py-4">
                      <StatusBadge status={invoice.status} />
                    </td>
                    <td className="px-4 py-4">
                      <DuplicateBadge classification={invoice.duplicate?.classification} />
                    </td>
                    <td className="px-4 py-4 text-right">
                      <Link to={`/invoices/${invoice._id}/review`} className="btn btn-ghost btn-sm whitespace-nowrap">
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default InvoiceProcessing;
