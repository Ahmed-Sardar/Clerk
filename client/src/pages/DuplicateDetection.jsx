import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CopyCheck, RefreshCw, ShieldAlert } from 'lucide-react';
import api from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import Pagination from '../components/Pagination.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { EmptyState, ErrorState, SkeletonRows, Spinner } from '../components/States.jsx';
import { formatDate, formatMoney, timeAgo } from '../lib/format.js';

const DuplicateDetection = () => {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState(null);
  const [summary, setSummary] = useState(null);
  const [classification, setClassification] = useState('all');
  const [blockingOnly, setBlockingOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rechecking, setRechecking] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/duplicates', {
        params: { page, limit, classification, blockingOnly: blockingOnly ? 'true' : 'false' },
      });
      setItems(res.data.data);
      setMeta(res.data.meta);
      setSummary(res.data.meta.summary);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, limit, classification, blockingOnly]);

  useEffect(() => {
    load();
  }, [load]);

  const recheck = async (id) => {
    setRechecking(id);
    try {
      const res = await api.post(`/invoices/${id}/check-duplicates`);
      toast.success(
        `Duplicate check finished: ${res.data.data.classification} (${res.data.data.matches.length} match${res.data.data.matches.length === 1 ? '' : 'es'}).`
      );
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRechecking('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Duplicate detection</h2>
          <p className="text-sm text-slate-600">
            Invoices flagged by vendor + normalized number + amount + date comparison.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="app-card p-4">
          <p className="stat-label">Flagged</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{summary?.total ?? '—'}</p>
        </div>
        <div className="app-card p-4">
          <p className="stat-label">Exact matches</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{summary?.exact ?? '—'}</p>
        </div>
        <div className="app-card p-4">
          <p className="stat-label">Possible matches</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{summary?.possible ?? '—'}</p>
        </div>
        <div className="app-card p-4">
          <p className="stat-label">Blocking approvals</p>
          <p className="mt-1 text-2xl font-semibold text-red-700">{summary?.blocking ?? '—'}</p>
        </div>
      </div>

      <div className="app-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            Classification
            <select
              className="select select-bordered select-sm"
              value={classification}
              onChange={(event) => {
                setClassification(event.target.value);
                setPage(1);
              }}
            >
              <option value="all">All</option>
              <option value="exact">Exact</option>
              <option value="possible">Possible</option>
            </select>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={blockingOnly}
              onChange={(event) => {
                setBlockingOnly(event.target.checked);
                setPage(1);
              }}
            />
            Blocking only
          </label>
        </div>
        <p className="mt-2 flex items-start gap-2 text-xs text-slate-500">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
          An exact match against an approved or paid invoice blocks approval. Conflicting approvals
          are also prevented by a unique database constraint, so concurrent requests cannot create
          two approvals for the same vendor, invoice number and amount.
        </p>
      </div>

      {error && <ErrorState message={error} onRetry={load} />}

      <div className="app-card overflow-hidden">
        {loading && <SkeletonRows rows={5} />}

        {!loading && !error && items.length === 0 && (
          <div className="p-4">
            <EmptyState
              icon={CopyCheck}
              title="No duplicates detected"
              description="When a new invoice matches an existing one, it will appear here with the matching evidence."
            />
          </div>
        )}

        {!loading && items.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="table table-sm">
                <thead>
                  <tr className="border-b border-base-300 bg-base-200/50">
                    <th className="table-cell-head">Invoice</th>
                    <th className="table-cell-head">Vendor</th>
                    <th className="table-cell-head">Amount</th>
                    <th className="table-cell-head">Date</th>
                    <th className="table-cell-head">Classification</th>
                    <th className="table-cell-head">Matches</th>
                    <th className="table-cell-head">Status</th>
                    <th className="table-cell-head" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((invoice) => {
                    const topMatch = invoice.duplicate?.matches?.[0];
                    return (
                      <tr key={invoice._id} className="hover:bg-base-200/60">
                        <td className="px-4 py-2">
                          <p className="text-sm font-medium text-slate-900">
                            {invoice.invoiceNumber || '(no number)'}
                          </p>
                          <p className="max-w-[12rem] truncate text-[11px] text-slate-500">
                            {invoice.document?.originalName}
                          </p>
                          <p className="text-[11px] text-slate-400">{timeAgo(invoice.createdAt)}</p>
                        </td>
                        <td className="max-w-[11rem] px-4 py-2 text-sm text-slate-700">
                          <span className="line-clamp-2">{invoice.vendor?.name || '—'}</span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-sm font-medium text-slate-900">
                          {formatMoney(invoice.grandTotal, invoice.currency)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-sm text-slate-600">
                          {formatDate(invoice.invoiceDate)}
                        </td>
                        <td className="px-4 py-2">
                          <span
                            className={`badge badge-sm font-medium ${
                              invoice.duplicate?.classification === 'exact'
                                ? 'badge-error text-white'
                                : 'badge-warning text-white'
                            }`}
                          >
                            {invoice.duplicate?.classification}
                          </span>
                          {invoice.duplicate?.blocking && (
                            <span className="ml-1 badge badge-error badge-xs text-white">blocking</span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-xs text-slate-600">
                          {topMatch ? (
                            <div>
                              <p className="font-medium text-slate-800">
                                {topMatch.invoiceNumber || '(no number)'}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                score {topMatch.score} · {topMatch.status}
                              </p>
                              <p className="mt-0.5 flex flex-wrap gap-1">
                                {(topMatch.reasons || []).slice(0, 2).map((reason) => (
                                  <span key={reason} className="badge badge-ghost badge-xs">
                                    {reason}
                                  </span>
                                ))}
                              </p>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-4 py-2">
                          <StatusBadge status={invoice.status} />
                        </td>
                        <td className="px-4 py-2">
                          <div className="flex flex-col gap-1">
                            <Link to={`/invoices/${invoice._id}/review`} className="btn btn-ghost btn-xs">
                              Review
                            </Link>
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() => recheck(invoice._id)}
                              disabled={rechecking === invoice._id}
                            >
                              {rechecking === invoice._id ? (
                                <Spinner className="h-3 w-3" />
                              ) : (
                                <RefreshCw className="h-3 w-3" />
                              )}
                              Re-check
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              total={meta.total}
              limit={meta.limit}
              onPageChange={setPage}
              onLimitChange={(value) => {
                setLimit(value);
                setPage(1);
              }}
            />
          </>
        )}
      </div>
    </div>
  );
};

export default DuplicateDetection;
