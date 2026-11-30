import './WorkspaceTables.css';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Eye, Filter, Search, UploadCloud, X } from 'lucide-react';
import api from '../api/client.js';
import Pagination from '../components/Pagination.jsx';
import DeleteInvoiceButton from '../components/DeleteInvoiceButton.jsx';
import { DuplicateBadge, StatusBadge } from '../components/StatusBadge.jsx';
import { EmptyState, ErrorState, SkeletonRows } from '../components/States.jsx';
import { formatDate, formatMoney, timeAgo } from '../lib/format.js';

const STATUS_OPTIONS = [
  ['all', 'All statuses'],
  ['processing', 'Processing'],
  ['needs_review', 'Pending review'],
  ['correction_requested', 'Correction requested'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
  ['failed', 'Failed'],
];

const SORT_OPTIONS = [
  ['createdAt', 'Uploaded time'],
  ['invoiceDate', 'Invoice date'],
  ['grandTotal', 'Amount'],
  ['vendor.name', 'Vendor'],
  ['invoiceNumber', 'Invoice number'],
  ['status', 'Status'],
];

const InvoiceHistory = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({
    status: searchParams.get('status') || 'all',
    vendor: '',
    currency: '',
    dateFrom: '',
    dateTo: '',
    paymentStatus: 'all',
    duplicatesOnly: false,
    sort: 'createdAt',
    order: 'desc',
    page: 1,
    limit: 10,
  });
  const [data, setData] = useState({ items: [], meta: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const query = useMemo(
    () => ({
      ...filters,
      search: searchInput,
      duplicatesOnly: filters.duplicatesOnly ? 'true' : 'false',
    }),
    [filters, searchInput]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/invoices', { params: query });
      setData({ items: res.data.data, meta: res.data.meta });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const timer = window.setTimeout(load, 300);
    return () => window.clearTimeout(timer);
  }, [load]);

  const update = (patch) => setFilters((current) => ({ ...current, page: 1, ...patch }));

  const resetFilters = () => {
    setSearchInput('');
    setFilters({
      status: 'all',
      vendor: '',
      currency: '',
      dateFrom: '',
      dateTo: '',
      paymentStatus: 'all',
      duplicatesOnly: false,
      sort: 'createdAt',
      order: 'desc',
      page: 1,
      limit: 10,
    });
    setSearchParams({});
  };

  const activeFilterCount = [
    filters.status !== 'all',
    Boolean(filters.vendor),
    Boolean(filters.currency),
    Boolean(filters.dateFrom),
    Boolean(filters.dateTo),
    filters.paymentStatus !== 'all',
    filters.duplicatesOnly,
  ].filter(Boolean).length;

  return (
    <div className="workspace-data min-w-0 space-y-6 [&_.badge]:h-auto [&_.badge]:min-h-6 [&_.badge]:px-2.5 [&_.badge]:py-1 [&_.badge]:leading-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Invoice history</h2>
          <p className="text-sm text-slate-600">
            Search, filter and sort every invoice stored in MongoDB.
          </p>
        </div>
        <Link to="/upload" className="btn btn-primary btn-sm">
          <UploadCloud className="h-4 w-4" /> Upload invoice
        </Link>
      </div>

      <div className="app-card p-4 sm:p-5">
        <div className="grid items-end gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className="field-input pl-9"
              placeholder="Search number, vendor, PO or filename"
              value={searchInput}
              onChange={(event) => {
                setSearchInput(event.target.value);
                setFilters((current) => ({ ...current, page: 1 }));
              }}
              aria-label="Search invoices"
            />
          </div>
          <select
            className="field-input"
            value={filters.status}
            onChange={(event) => update({ status: event.target.value })}
            aria-label="Filter by status"
          >
            {STATUS_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <input
            className="field-input"
            placeholder="Vendor name"
            value={filters.vendor}
            onChange={(event) => update({ vendor: event.target.value })}
            aria-label="Filter by vendor"
          />
          <input
            className="field-input uppercase"
            placeholder="Currency (e.g. GBP)"
            maxLength={3}
            value={filters.currency}
            onChange={(event) => update({ currency: event.target.value.toUpperCase() })}
            aria-label="Filter by currency"
          />
          <div>
            <label className="field-label" htmlFor="date-from">
              Invoice date from
            </label>
            <input
              id="date-from"
              type="date"
              className="field-input"
              value={filters.dateFrom}
              onChange={(event) => update({ dateFrom: event.target.value })}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="date-to">
              Invoice date to
            </label>
            <input
              id="date-to"
              type="date"
              className="field-input"
              value={filters.dateTo}
              onChange={(event) => update({ dateTo: event.target.value })}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="sort">
              Sort by
            </label>
            <div className="flex items-center gap-2">
              <select
                id="sort"
                className="field-input"
                value={filters.sort}
                onChange={(event) => update({ sort: event.target.value })}
              >
                {SORT_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => update({ order: filters.order === 'asc' ? 'desc' : 'asc' })}
                title="Toggle sort direction"
              >
                {filters.order === 'asc' ? 'Asc' : 'Desc'}
              </button>
            </div>
          </div>
          <div>
            <label className="field-label" htmlFor="payment-status">
              Payment
            </label>
            <select
              id="payment-status"
              className="field-input"
              value={filters.paymentStatus}
              onChange={(event) => update({ paymentStatus: event.target.value })}
            >
              <option value="all">All</option>
              <option value="unpaid">Unpaid</option>
              <option value="paid">Paid</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="checkbox checkbox-sm"
                checked={filters.duplicatesOnly}
                onChange={(event) => update({ duplicatesOnly: event.target.checked })}
              />
              Duplicates only
            </label>
            <span className="flex items-center gap-1 text-xs text-slate-500">
              <Filter className="h-3 w-3" /> {activeFilterCount} active filter
              {activeFilterCount === 1 ? '' : 's'}
            </span>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
            <X className="h-4 w-4" /> Reset filters
          </button>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={load} />}

      <div className="app-card overflow-hidden">
        {loading && <SkeletonRows rows={6} />}

        {!loading && !error && data.items.length === 0 && (
          <div className="p-4">
            <EmptyState
              title="No invoices match these filters"
              description="Adjust the filters or upload a new invoice."
              action={
                <button type="button" className="btn btn-outline btn-sm" onClick={resetFilters}>
                  Clear filters
                </button>
              }
            />
          </div>
        )}

        {!loading && data.items.length > 0 && (
          <>
            <div className="overflow-x-auto pb-2">
              <table className="workspace-table table w-full min-w-[1440px] text-sm [&_td]:align-middle [&_th]:whitespace-nowrap">
                <thead>
                  <tr className="border-b border-base-300 bg-base-200/50">
                    <th className="table-cell-head">Invoice</th>
                    <th className="table-cell-head">Vendor</th>
                    <th className="table-cell-head">Invoice date</th>
                    <th className="table-cell-head">Amount</th>
                    <th className="table-cell-head">Status</th>
                    <th className="table-cell-head">Duplicate</th>
                    <th className="table-cell-head">Verification</th>
                    <th className="table-cell-head">Uploaded</th>
                    <th className="table-cell-head" />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((invoice) => (
                    <tr key={invoice._id} className="hover:bg-base-200/60">
                      <td className="px-4 py-4">
                        <p className="text-sm font-semibold text-slate-900">
                          {invoice.invoiceNumber || '(no number)'}
                        </p>
                        <p className="mt-1 max-w-[12rem] truncate text-xs leading-5 text-slate-500">
                          {invoice.document?.originalName}
                        </p>
                      </td>
                      <td className="max-w-[12rem] px-4 py-4">
                        <p className="truncate text-sm font-medium text-slate-700">{invoice.vendor?.name || '—'}</p>
                        <p className="mt-1 text-xs leading-5 text-slate-500">{invoice.currency || '—'}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-sm text-slate-600">
                        {formatDate(invoice.invoiceDate)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-sm font-semibold text-slate-900">
                        {formatMoney(invoice.grandTotal, invoice.currency)}
                      </td>
                      <td className="px-4 py-4">
                        <StatusBadge status={invoice.status} />
                      </td>
                      <td className="px-4 py-4">
                        <DuplicateBadge classification={invoice.duplicate?.classification} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-sm text-slate-600">
                        {invoice.verification?.score !== undefined ? (
                          <span
                            className={
                              invoice.verification?.passed ? 'text-emerald-700' : 'text-amber-700'
                            }
                          >
                            {invoice.verification.score}%{' '}
                            {invoice.verification?.criticalFailures > 0
                              ? `(${invoice.verification.criticalFailures} critical)`
                              : ''}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-500">
                        {timeAgo(invoice.createdAt)}
                      </td>
                      <td className="px-4 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                        <Link
                          to={`/invoices/${invoice._id}/review`}
                          className="btn btn-ghost btn-sm whitespace-nowrap"
                          aria-label={`Review invoice ${invoice.invoiceNumber || invoice._id}`}
                        >
                          <Eye className="h-3.5 w-3.5" /> Review
                        </Link>
                        <DeleteInvoiceButton invoice={invoice} onDeleted={async () => {
                          if (data.items.length === 1 && filters.page > 1) {
                            setFilters(current => ({ ...current, page: current.page - 1 }));
                          } else await load();
                        }} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={data.meta.page}
              totalPages={data.meta.totalPages}
              total={data.meta.total}
              limit={data.meta.limit}
              onPageChange={(page) => setFilters((current) => ({ ...current, page }))}
              onLimitChange={(limit) => setFilters((current) => ({ ...current, limit, page: 1 }))}
            />
          </>
        )}
      </div>
    </div>
  );
};

export default InvoiceHistory;
