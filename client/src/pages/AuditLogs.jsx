import './WorkspaceTables.css';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, ScrollText, Search, X } from 'lucide-react';
import api from '../api/client.js';
import Pagination from '../components/Pagination.jsx';
import { EmptyState, ErrorState, SkeletonRows } from '../components/States.jsx';
import { formatDateTime } from '../lib/format.js';

const ACTION_TONES = {
  INVOICE_APPROVED: 'badge-success text-white',
  INVOICE_REJECTED: 'badge-error text-white',
  INVOICE_DELETED: 'badge-error text-white',
  INVOICE_EXTRACTION_FAILED: 'badge-error badge-outline',
  DUPLICATE_DETECTED: 'badge-warning text-white',
  INVOICE_UPLOADED: 'badge-primary',
  CORRECTION_REQUESTED: 'badge-info text-white',
};

const AuditLogs = () => {
  const [filters, setFilters] = useState({
    action: 'all',
    actor: '',
    search: '',
    dateFrom: '',
    dateTo: '',
    page: 1,
    limit: 20,
  });
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState(null);
  const [actions, setActions] = useState([]);
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const query = useMemo(
    () => ({
      action: filters.action,
      actor: filters.actor || undefined,
      search: filters.search || undefined,
      dateFrom: filters.dateFrom || undefined,
      dateTo: filters.dateTo || undefined,
      page: filters.page,
      limit: filters.limit,
    }),
    [filters]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/audit-logs', { params: query });
      setItems(res.data.data);
      setMeta(res.data.meta);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const timer = window.setTimeout(load, 280);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    api.get('/audit-logs/actions').then((res) => setActions(res.data.data)).catch(() => {});
    api.get('/audit-logs/users').then((res) => setUsers(res.data.data)).catch(() => {});
    api.get('/audit-logs/stats').then((res) => setStats(res.data.data)).catch(() => {});
  }, []);

  const update = (patch) => setFilters((current) => ({ ...current, page: 1, ...patch }));

  return (
    <div className="workspace-data min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Audit logs</h2>
          <p className="text-sm text-slate-600">
            Every upload, extraction, verification, correction and decision with actor and timestamp.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="app-card p-4 sm:p-5">
          <p className="stat-label">Total entries</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{stats?.total ?? '—'}</p>
        </div>
        {(stats?.byAction || []).slice(0, 3).map((entry) => (
          <div key={entry.action} className="app-card p-4 sm:p-5">
            <p className="stat-label truncate">{entry.action.replace(/_/g, ' ').toLowerCase()}</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{entry.count}</p>
          </div>
        ))}
      </div>

      <div className="app-card p-4 sm:p-5">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className="field-input pl-9"
              placeholder="Search description or invoice"
              value={filters.search}
              onChange={(event) => update({ search: event.target.value })}
              aria-label="Search audit logs"
            />
          </div>
          <select
            className="field-input"
            value={filters.action}
            onChange={(event) => update({ action: event.target.value })}
            aria-label="Filter by action"
          >
            <option value="all">All actions</option>
            {actions.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>
          <select
            className="field-input"
            value={filters.actor}
            onChange={(event) => update({ actor: event.target.value })}
            aria-label="Filter by user"
          >
            <option value="">All users</option>
            {users.map((user) => (
              <option key={user._id} value={user._id}>
                {user.name} ({user.role})
              </option>
            ))}
          </select>
          <input
            type="date"
            className="field-input"
            value={filters.dateFrom}
            onChange={(event) => update({ dateFrom: event.target.value })}
            aria-label="From date"
          />
          <input
            type="date"
            className="field-input"
            value={filters.dateTo}
            onChange={(event) => update({ dateTo: event.target.value })}
            aria-label="To date"
          />
        </div>
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() =>
              setFilters({
                action: 'all',
                actor: '',
                search: '',
                dateFrom: '',
                dateTo: '',
                page: 1,
                limit: 20,
              })
            }
          >
            <X className="h-4 w-4" /> Clear filters
          </button>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={load} />}

      <div className="app-card overflow-hidden">
        {loading && <SkeletonRows rows={8} />}

        {!loading && !error && items.length === 0 && (
          <div className="p-4">
            <EmptyState
              icon={ScrollText}
              title="No audit entries match"
              description="Try clearing the filters or widening the date range."
            />
          </div>
        )}

        {!loading && items.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="workspace-table table w-full min-w-[1120px] text-sm">
                <thead>
                  <tr className="border-b border-base-300 bg-base-200/50">
                    <th className="table-cell-head">When</th>
                    <th className="table-cell-head">Action</th>
                    <th className="table-cell-head">Description</th>
                    <th className="table-cell-head">Actor</th>
                    <th className="table-cell-head">Invoice</th>
                    <th className="table-cell-head">IP</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((log) => (
                    <tr key={log._id} className="hover:bg-base-200/60">
                      <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="px-4 py-4">
                        <span className={`badge h-auto min-h-7 max-w-[220px] whitespace-normal rounded-md px-2.5 py-1 text-xs font-semibold capitalize leading-5 ${ACTION_TONES[log.action] || 'badge-ghost'}`}>
                          {log.action.replace(/_/g, ' ').toLowerCase()}
                        </span>
                      </td>
                      <td className="min-w-[280px] max-w-[28rem] px-4 py-4 text-sm text-slate-700">
                        <span className="line-clamp-3">{log.description}</span>
                      </td>
                      <td className="px-4 py-4 text-sm text-slate-700">
                        <p className="font-semibold text-slate-800">{log.actorName}</p>
                        <p className="mt-1 text-xs capitalize text-slate-500">{log.actorRole || '—'}</p>
                      </td>
                      <td className="px-4 py-4 text-xs">
                        {log.action === 'INVOICE_DELETED' ? (
                          <span>{log.invoiceNumber || 'Deleted invoice'}</span>
                        ) : log.invoice ? (
                          <Link
                            to={`/invoices/${log.invoice}/review`}
                            className="font-medium text-navy-700 hover:underline"
                          >
                            {log.invoiceNumber || 'Open invoice'}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-4 font-mono text-xs text-slate-500">{log.ip || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              total={meta.total}
              limit={meta.limit}
              onPageChange={(page) => setFilters((current) => ({ ...current, page }))}
              onLimitChange={(limit) => setFilters((current) => ({ ...current, limit, page: 1 }))}
            />
          </>
        )}
      </div>
    </div>
  );
};

export default AuditLogs;
