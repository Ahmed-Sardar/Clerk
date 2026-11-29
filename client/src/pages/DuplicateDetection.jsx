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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Duplicate detection</h2>
          <p className="text-sm text-slate-600">
            Invoices flagged by vendor, invoice number, currency and amount comparison.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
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

      <div className="app-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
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
        <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-slate-500">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
          An exact match against an approved or paid invoice blocks approval. Open the review page
          to compare the invoices and resolve the duplicate before approving.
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
            <div className="overflow-x-auto" role="region" aria-label="Duplicate invoices" tabIndex={0}>
              <table className="table w-full min-w-[1040px] table-fixed text-sm [&_td]:align-top [&_th]:px-3">
                <colgroup>
                  {[14, 12, 8, 10, 11, 20, 13, 12].map((width, index) => (
                    <col key={index} style={{ width: `${width}%` }} />
                  ))}
                </colgroup>
                <thead>
                  <tr className="border-b border-base-300 bg-base-200/50">
                    <th className="table-cell-head">Invoice</th>
                    <th className="table-cell-head">Vendor</th>
                    <th className="table-cell-head">Amount</th>
                    <th className="table-cell-head">Date</th>
                    <th className="table-cell-head">Classification</th>
                    <th className="table-cell-head">Matches</th>
                    <th className="table-cell-head">Status</th>
                    <th className="table-cell-head text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((invoice) => {
                    const topMatch = invoice.duplicate?.matches?.[0];
                    return (
                      <tr key={invoice._id} className="hover:bg-base-200/60">
                        <td className="px-3 py-5">
                          <p className="break-words text-sm font-medium leading-5 text-slate-900">
                            {invoice.invoiceNumber || '(no number)'}
                          </p>
                          <p className="mt-1 max-w-[12rem] truncate text-xs text-slate-500">
                            {invoice.document?.originalName}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">{timeAgo(invoice.createdAt)}</p>
                        </td>
                        <td className="px-3 py-5 text-sm leading-5 text-slate-700">
                          <span className="line-clamp-2">{invoice.vendor?.name || '—'}</span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-5 text-sm font-medium text-slate-900">
                          {formatMoney(invoice.grandTotal, invoice.currency)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-5 text-sm text-slate-600">
                          {formatDate(invoice.invoiceDate)}
                        </td>
                        <td className="px-3 py-5">
                          <div className="flex flex-col items-start gap-2">
                            <span
                              className={`badge h-auto min-h-6 whitespace-nowrap px-2.5 py-1 text-xs font-medium leading-4 ${
                                invoice.duplicate?.classification === 'exact'
                                  ? 'badge-error text-white'
                                  : 'badge-warning text-white'
                              }`}
                            >
                              {invoice.duplicate?.classification}
                            </span>
                            {invoice.duplicate?.blocking && (
                              <span className="badge badge-error h-auto min-h-6 whitespace-nowrap px-2.5 py-1 text-xs leading-4 text-white">blocking</span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-5 text-xs leading-5 text-slate-600">
                          {topMatch ? (
                            <div className="space-y-1.5">
                              <p className="break-words font-medium text-slate-800">
                                {topMatch.invoiceNumber || '(no number)'}
                              </p>
                              <p className="text-xs text-slate-500">
                                score {topMatch.score} · {topMatch.status}
                              </p>
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {(topMatch.reasons || []).slice(0, 2).map((reason) => (
                                  <span key={reason} className="inline-flex max-w-full rounded-md bg-slate-100 px-2 py-1 text-xs leading-4 text-slate-600 [overflow-wrap:anywhere]">
                                    {reason}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-5 [&_.badge]:h-auto [&_.badge]:min-h-6 [&_.badge]:px-2.5 [&_.badge]:py-1 [&_.badge]:leading-4">
                          <StatusBadge status={invoice.status} />
                        </td>
                        <td className="px-3 py-5">
                          <div className="flex min-w-[96px] flex-col items-stretch gap-2">
                            <Link to={`/invoices/${invoice._id}/review`} className="btn btn-outline btn-sm whitespace-nowrap">
                              Review
                            </Link>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm flex-nowrap whitespace-nowrap"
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
