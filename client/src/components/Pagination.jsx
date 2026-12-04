import { ChevronLeft, ChevronRight } from 'lucide-react';

const Pagination = ({ page, totalPages, total, limit, onPageChange, onLimitChange }) => {
  if (!total) return null;
  const start = (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);
  const pages = [...new Set([1, page - 1, page, page + 1, totalPages])]
    .filter((value) => value >= 1 && value <= totalPages).sort((a, b) => a - b);

  return (
    <div className="workspace-pagination flex flex-col gap-3 border-t border-base-300 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
        <span>
          Showing <span className="font-semibold text-slate-700">{start}</span>–
          <span className="font-semibold text-slate-700">{end}</span> of{' '}
          <span className="font-semibold text-slate-700">{total}</span>
        </span>
        {onLimitChange && (
          <label className="flex items-center gap-1">
            <span className="sr-only">Rows per page</span>
            <select
              className="select select-bordered select-sm"
              value={limit}
              onChange={(event) => onLimitChange(Number(event.target.value))}
            >
              {[10, 20, 50].map((size) => (
                <option key={size} value={size}>
                  {size} / page
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn btn-sm btn-outline"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="h-4 w-4" /> Previous
        </button>
        <nav className="flex items-center gap-1" aria-label="Pagination">
          {pages.map((value, index) => (
            <span key={value} className="flex items-center gap-1">
              {index > 0 && value - pages[index - 1] > 1 && <span className="px-1 text-slate-400" aria-hidden="true">…</span>}
              <button type="button" aria-label={`Go to page ${value}`} aria-current={value === page ? 'page' : undefined}
                className={value === page ? 'workspace-pagination-current' : 'btn btn-ghost btn-sm'}
                onClick={() => onPageChange(value)}>{value}</button>
            </span>
          ))}
        </nav>
        <button
          type="button"
          className="btn btn-sm btn-outline"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};

export default Pagination;
