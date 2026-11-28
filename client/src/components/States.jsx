import { AlertTriangle, Inbox, Loader2, RefreshCw } from 'lucide-react';

export const Spinner = ({ className = 'h-5 w-5' }) => (
  <Loader2 className={`animate-spin ${className}`} aria-hidden="true" />
);

export const PageLoader = ({ label = 'Loading…' }) => (
  <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-slate-500">
    <Spinner className="h-8 w-8 text-navy-700" />
    <p className="text-sm">{label}</p>
  </div>
);

export const ErrorState = ({ message = 'Something went wrong.', onRetry, compact = false }) => (
  <div
    className={`flex flex-col items-center justify-center gap-3 rounded-xl border border-error/30 bg-error/5 px-6 text-center ${
      compact ? 'py-6' : 'py-14'
    }`}
    role="alert"
  >
    <AlertTriangle className="h-8 w-8 text-error" />
    <div>
      <p className="font-semibold text-slate-800">We couldn&apos;t load this</p>
      <p className="mt-1 max-w-md text-sm text-slate-600">{message}</p>
    </div>
    {onRetry && (
      <button type="button" className="btn btn-sm btn-outline" onClick={onRetry}>
        <RefreshCw className="h-4 w-4" /> Try again
      </button>
    )}
  </div>
);

export const EmptyState = ({ title = 'Nothing here yet', description, icon: Icon = Inbox, action }) => (
  <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-base-300 bg-base-100/60 px-6 py-14 text-center">
    <div className="rounded-full bg-navy-50 p-3 text-navy-700">
      <Icon className="h-6 w-6" />
    </div>
    <div>
      <p className="font-semibold text-slate-800">{title}</p>
      {description && <p className="mt-1 max-w-md text-sm text-slate-600">{description}</p>}
    </div>
    {action}
  </div>
);

export const SkeletonRows = ({ rows = 5 }) => (
  <div className="space-y-2 p-4">
    {Array.from({ length: rows }).map((_, index) => (
      <div key={index} className="h-10 animate-pulse rounded-lg bg-base-200" />
    ))}
  </div>
);

export const SkeletonCards = ({ cards = 6 }) => (
  <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
    {Array.from({ length: cards }).map((_, index) => (
      <div key={index} className="h-24 animate-pulse rounded-xl bg-base-200" />
    ))}
  </div>
);
