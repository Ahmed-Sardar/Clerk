import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useFieldArray, useForm } from 'react-hook-form';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CopyCheck,
  Download,
  ExternalLink,
  FileText,
  Info,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import api, { documentDownloadUrl, fetchDocumentBlob } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { ConfidenceBadge, DuplicateBadge, StatusBadge } from '../components/StatusBadge.jsx';
import { ErrorState, PageLoader, Spinner } from '../components/States.jsx';
import DeleteInvoiceButton from '../components/DeleteInvoiceButton.jsx';
import {
  formatDateInput,
  formatDateTime,
  formatMoney,
  percent,
  timeAgo,
} from '../lib/format.js';

const TABS = [
  { id: 'data', label: 'Extracted data' },
  { id: 'verification', label: 'Verification' },
  { id: 'duplicates', label: 'Duplicates' },
  { id: 'history', label: 'History' },
];

const SEVERITY_STYLES = {
  critical: 'border-red-200 bg-red-50 text-red-800',
  high: 'border-amber-200 bg-amber-50 text-amber-900',
  medium: 'border-sky-200 bg-sky-50 text-sky-800',
  low: 'border-slate-200 bg-slate-100 text-slate-700',
  info: 'border-slate-200 bg-slate-100 text-slate-700',
};

const numberOrNull = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const sameNumber = (a, b) => {
  const left = a === '' || a === null || a === undefined ? null : Number(a);
  const right = b === '' || b === null || b === undefined ? null : Number(b);
  return left === right;
};

const buildFormValues = (invoice) => ({
  invoiceNumber: invoice.invoiceNumber || '',
  invoiceDate: formatDateInput(invoice.invoiceDate),
  dueDate: formatDateInput(invoice.dueDate),
  currency: invoice.currency || '',
  purchaseOrderNumber: invoice.purchaseOrderNumber || '',
  vendor: {
    name: invoice.vendor?.name || '',
    address: invoice.vendor?.address || '',
    email: invoice.vendor?.email || '',
    taxId: invoice.vendor?.taxId || '',
  },
  lineItems: (invoice.lineItems || []).map((item) => ({
    description: item.description || '',
    quantity: item.quantity ?? '',
    unitPrice: item.unitPrice ?? '',
    taxRate: item.taxRate ?? '',
    taxAmount: item.taxAmount ?? '',
    total: item.total ?? '',
  })),
  subtotal: invoice.subtotal ?? '',
  taxTotal: invoice.taxTotal ?? '',
  discount: invoice.discount ?? '',
  grandTotal: invoice.grandTotal ?? '',
  amountDue: invoice.amountDue ?? '',
  paymentStatus: invoice.paymentStatus || 'unknown',
});

const buildPatch = (values, invoice) => {
  const patch = {};

  if ((values.invoiceNumber || '') !== (invoice.invoiceNumber || '')) {
    patch.invoiceNumber = values.invoiceNumber || null;
  }
  if ((values.purchaseOrderNumber || '') !== (invoice.purchaseOrderNumber || '')) {
    patch.purchaseOrderNumber = values.purchaseOrderNumber || null;
  }
  if ((values.invoiceDate || '') !== formatDateInput(invoice.invoiceDate)) {
    patch.invoiceDate = values.invoiceDate || null;
  }
  if ((values.dueDate || '') !== formatDateInput(invoice.dueDate)) {
    patch.dueDate = values.dueDate || null;
  }
  if ((values.currency || '').toUpperCase() !== (invoice.currency || '')) {
    patch.currency = values.currency ? values.currency.toUpperCase() : null;
  }
  if (values.paymentStatus !== (invoice.paymentStatus || 'unknown')) {
    patch.paymentStatus = values.paymentStatus;
  }

  const vendorPatch = {};
  for (const key of ['name', 'address', 'email', 'taxId']) {
    const current = invoice.vendor?.[key] || '';
    const next = values.vendor?.[key] || '';
    if (current !== next) vendorPatch[key] = next || null;
  }
  if (Object.keys(vendorPatch).length) patch.vendor = vendorPatch;

  const currentItems = (invoice.lineItems || []).map((item) => ({
    description: item.description || '',
    quantity: item.quantity ?? null,
    unitPrice: item.unitPrice ?? null,
    taxRate: item.taxRate ?? null,
    taxAmount: item.taxAmount ?? null,
    total: item.total ?? null,
  }));
  const nextItems = (values.lineItems || []).map((item) => ({
    description: item.description || '',
    quantity: numberOrNull(item.quantity),
    unitPrice: numberOrNull(item.unitPrice),
    taxRate: numberOrNull(item.taxRate),
    taxAmount: numberOrNull(item.taxAmount),
    total: numberOrNull(item.total),
  }));
  if (JSON.stringify(currentItems) !== JSON.stringify(nextItems)) {
    patch.lineItems = nextItems;
  }

  for (const key of ['subtotal', 'taxTotal', 'discount', 'grandTotal', 'amountDue']) {
    if (!sameNumber(values[key], invoice[key])) patch[key] = numberOrNull(values[key]);
  }

  return patch;
};

const FieldConfidence = ({ invoice, field }) => {
  const confidence = invoice.extraction?.fieldConfidence?.[field];
  if (typeof confidence !== 'number') return null;
  const pct = Math.round(confidence * 100);
  const color = pct >= 80 ? 'bg-emerald-500' : pct >= 60 ? 'bg-amber-500' : 'bg-red-500';
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500">
      <span className={`h-1.5 w-1.5 rounded-full ${color}`} /> {pct}%
    </span>
  );
};

const InvoiceReview = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [invoice, setInvoice] = useState(null);
  const [audit, setAudit] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('data');
  const [saving, setSaving] = useState(false);
  const [acting, setActing] = useState('');
  const [docUrl, setDocUrl] = useState('');
  const [docError, setDocError] = useState('');
  const [decision, setDecision] = useState(null);
  const [decisionText, setDecisionText] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [paymentChoice, setPaymentChoice] = useState('unknown');
  const docUrlRef = useRef('');

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    formState: { isDirty },
  } = useForm({ defaultValues: buildFormValues({}) });

  const { fields, append, remove } = useFieldArray({ control, name: 'lineItems' });
  const watchedItems = watch('lineItems');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [invoiceRes, auditRes] = await Promise.all([
        api.get(`/invoices/${id}`),
        api.get(`/invoices/${id}/audit`).catch(() => ({ data: { data: [] } })),
      ]);
      setInvoice(invoiceRes.data.data);
      setPaymentChoice(invoiceRes.data.data.paymentStatus || 'unknown');
      setAudit(auditRes.data.data || []);
      reset(buildFormValues(invoiceRes.data.data));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id, reset]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    setDocUrl('');
    setDocError('');
    fetchDocumentBlob(id)
      .then((blob) => {
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        if (docUrlRef.current) URL.revokeObjectURL(docUrlRef.current);
        docUrlRef.current = url;
        setDocUrl(url);
      })
      .catch((err) => {
        if (!cancelled) setDocError(err.message);
      });
    return () => {
      cancelled = true;
      if (docUrlRef.current) {
        URL.revokeObjectURL(docUrlRef.current);
        docUrlRef.current = '';
      }
    };
  }, [id]);

  const computedSubtotal = useMemo(
    () =>
      (watchedItems || []).reduce((sum, item) => {
        const total = numberOrNull(item?.total);
        if (total !== null) return sum + total;
        const qty = numberOrNull(item?.quantity);
        const unit = numberOrNull(item?.unitPrice);
        return qty !== null && unit !== null ? sum + qty * unit : sum;
      }, 0),
    [watchedItems]
  );

  const saveCorrections = async (values) => {
    if (!invoice) return;
    const patch = buildPatch(values, invoice);
    if (!Object.keys(patch).length) {
      toast.info('No changes to save.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.patch(`/invoices/${id}`, patch, { headers: { 'If-Match': String(invoice.__v) } });
      setInvoice(res.data.data.invoice);
      setPaymentChoice(res.data.data.invoice.paymentStatus || 'unknown');
      reset(buildFormValues(res.data.data.invoice));
      await api
        .get(`/invoices/${id}/audit`)
        .then((auditRes) => setAudit(auditRes.data.data || []))
        .catch(() => {});
      toast.success('Corrections saved and the invoice was re-verified.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const submitDecision = async () => {
    if (!decision) return;
    setDecisionError('');
    setActing(decision);
    try {
      const body =
        decision === 'reject'
          ? { action: 'reject', reason: decisionText }
          : decision === 'request_correction'
            ? { action: 'request_correction', notes: decisionText }
            : { action: 'approve', notes: decisionText || null };
      const res = await api.post(`/invoices/${id}/review`, body, { headers: { 'If-Match': String(invoice.__v) } });
      setInvoice(res.data.data.invoice);
      setPaymentChoice(res.data.data.invoice.paymentStatus || 'unknown');
      reset(buildFormValues(res.data.data.invoice));
      setDecision(null);
      setDecisionText('');
      toast.success(
        decision === 'approve'
          ? 'Invoice approved.'
          : decision === 'reject'
            ? 'Invoice rejected.'
            : 'Correction requested.'
      );
      api
        .get(`/invoices/${id}/audit`)
        .then((auditRes) => setAudit(auditRes.data.data || []))
        .catch(() => {});
    } catch (err) {
      const details = (err.details || []).map((detail) => detail.message).join(' ');
      setDecisionError(details ? `${err.message} ${details}` : err.message);
      toast.error(err.message);
    } finally {
      setActing('');
    }
  };

  const runAction = async (action, label) => {
    setActing(action);
    try {
      const res = await api.post(`/invoices/${id}/${action}`, undefined, { headers: { 'If-Match': String(invoice.__v) } });
      toast.success(label);
      if (res.data?.data?.invoice) {
        setInvoice(res.data.data.invoice);
        reset(buildFormValues(res.data.data.invoice));
      } else {
        await load();
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setActing('');
    }
  };

  if (loading) return <PageLoader label="Loading invoice…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!invoice) return <ErrorState message="Invoice not found." />;

  const readOnly = ['approved', 'rejected'].includes(invoice.status);
  const canDecide = ['needs_review', 'correction_requested'].includes(invoice.status);
  const criticalFailures = (invoice.verification?.checks || []).filter(
    (check) => !check.passed && check.severity === 'critical'
  );
  const blockingDuplicate = invoice.duplicate?.blocking;
  const approvalBlocked = criticalFailures.length > 0 || blockingDuplicate;
  const failedChecks = (invoice.verification?.checks || []).filter((check) => !check.passed);

  const actionModal = decision && (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="app-card w-full max-w-lg p-5">
        <h3 className="text-base font-semibold text-slate-900">
          {decision === 'approve'
            ? 'Approve invoice'
            : decision === 'reject'
              ? 'Reject invoice'
              : 'Request correction'}
        </h3>
        <p className="mt-1 text-sm text-slate-600">
          {decision === 'approve'
            ? 'The verification snapshot is re-checked at approval time and a database constraint guarantees no duplicate approval.'
            : decision === 'reject'
              ? 'The reason is stored against the invoice and in the audit log.'
              : 'Describe what needs fixing. The invoice moves to "correction requested".'}
        </p>
        {decision === 'approve' && (
          <div className="mt-3 rounded-lg bg-base-200 p-3 text-sm text-slate-700">
            <p>
              Verification score: <strong>{invoice.verification?.score ?? 0}%</strong> ·{' '}
              {invoice.verification?.warnings ?? 0} warning(s)
            </p>
            <p className="mt-1">
              Total: <strong>{formatMoney(invoice.grandTotal, invoice.currency)}</strong> ·{' '}
              {invoice.vendor?.name || 'Unknown vendor'}
            </p>
          </div>
        )}
        <textarea
          className="field-input mt-3 min-h-[90px]"
          placeholder={
            decision === 'approve' ? 'Optional review note' : decision === 'reject' ? 'Rejection reason (required)' : 'What must be corrected? (required)'
          }
          value={decisionText}
          onChange={(event) => setDecisionText(event.target.value)}
        />
        {decisionError && <p className="mt-2 text-xs text-error">{decisionError}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setDecision(null);
              setDecisionError('');
            }}
            disabled={Boolean(acting)}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`btn btn-sm ${decision === 'reject' ? 'btn-error' : 'btn-primary'}`}
            onClick={submitDecision}
            disabled={Boolean(acting) || (decision !== 'approve' && decisionText.trim().length < 4)}
          >
            {acting ? <Spinner className="h-4 w-4" /> : null}
            Confirm
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Link to="/invoices/history" className="btn btn-ghost btn-sm" aria-label="Back to history">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-slate-900">
                {invoice.invoiceNumber || 'Invoice without number'}
              </h2>
              <StatusBadge status={invoice.status} />
              <DuplicateBadge classification={invoice.duplicate?.classification} />
              <ConfidenceBadge value={invoice.extraction?.confidenceOverall} />
            </div>
            <p className="text-sm text-slate-600">
              {invoice.vendor?.name || 'Unknown vendor'} ·{' '}
              {formatMoney(invoice.grandTotal, invoice.currency)} · uploaded {timeAgo(invoice.createdAt)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            className="btn btn-outline btn-sm"
            href={documentDownloadUrl(id)}
            target="_blank"
            rel="noreferrer"
          >
            <Download className="h-4 w-4" /> Original
          </a>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => runAction('verify', 'Verification re-run.')}
            disabled={acting === 'verify'}
          >
            {acting === 'verify' ? <Spinner className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
            Re-verify
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => runAction('check-duplicates', 'Duplicate check re-run.')}
            disabled={acting === 'check-duplicates'}
          >
            {acting === 'check-duplicates' ? <Spinner className="h-4 w-4" /> : <CopyCheck className="h-4 w-4" />}
            Re-check duplicates
          </button>
          <DeleteInvoiceButton invoice={invoice} onDeleted={() => navigate('/invoices/history', { replace: true })} />
          {!readOnly && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => runAction('reprocess', 'Re-extraction started.')}
              disabled={acting === 'reprocess' || invoice.status === 'processing'}
            >
              {acting === 'reprocess' ? <Spinner className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}
              Re-extract
            </button>
          )}
        </div>
      </div>

      {invoice.status === 'processing' && (
        <div className="alert alert-info py-2 text-sm">
          <Spinner className="h-4 w-4" />
          <span>Extraction is still running. Refresh in a few seconds.</span>
          <button type="button" className="btn btn-ghost btn-xs" onClick={load}>
            <RefreshCw className="h-3 w-3" /> Refresh
          </button>
        </div>
      )}

      {invoice.status === 'failed' && (
        <div className="alert alert-error py-2 text-sm">
          <AlertTriangle className="h-4 w-4" />
          <span>{invoice.processingError || invoice.extraction?.error || 'Processing failed.'}</span>
        </div>
      )}

      {invoice.status === 'approved' && (
        <div className="alert alert-success py-2 text-sm">
          <CheckCircle2 className="h-4 w-4" />
          <span>
            Approved by {invoice.reviewedBy?.name || 'a reviewer'} on{' '}
            {formatDateTime(invoice.reviewedAt)}
            {invoice.reviewNotes ? ` · “${invoice.reviewNotes}”` : ''}
          </span>
        </div>
      )}

      {invoice.status === 'rejected' && (
        <div className="alert alert-error py-2 text-sm">
          <XCircle className="h-4 w-4" />
          <span>
            Rejected by {invoice.reviewedBy?.name || 'a reviewer'} on{' '}
            {formatDateTime(invoice.reviewedAt)} · {invoice.rejectionReason}
          </span>
        </div>
      )}

      {invoice.status === 'approved' && (
        <form className="app-card flex flex-wrap items-end gap-3 p-4" onSubmit={async (event) => {
          event.preventDefault();
          setActing('payment');
          try {
            await api.patch(`/invoices/${id}/payment-status`, { paymentStatus: paymentChoice },
              { headers: { 'If-Match': String(invoice.__v) } });
            toast.success('Payment status updated.');
            await load();
          } catch (err) { toast.error(err.message); }
          finally { setActing(''); }
        }}>
          <div>
            <label className="field-label" htmlFor="approved-payment-status">Payment status</label>
            <select id="approved-payment-status" className="field-input" value={paymentChoice}
              disabled={Boolean(acting)} onChange={(event) => setPaymentChoice(event.target.value)}>
              <option value="unknown">Unknown</option>
              <option value="unpaid">Unpaid</option>
              <option value="paid">Paid</option>
            </select>
          </div>
          <button type="submit" className="btn btn-primary btn-sm"
            disabled={Boolean(acting) || paymentChoice === invoice.paymentStatus}>
            Save payment status
          </button>
        </form>
      )}

      {invoice.status === 'correction_requested' && (
        <div className="alert alert-warning py-2 text-sm">
          <Info className="h-4 w-4" />
          <span>
            A correction was requested: {invoice.reviewNotes || 'see history'} — edit the fields below
            and save.
          </span>
        </div>
      )}

      {canDecide && approvalBlocked && (
        <div className="alert alert-error items-start py-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Approval is blocked</p>
            <ul className="mt-1 list-inside list-disc text-xs">
              {criticalFailures.map((check) => (
                <li key={check.code}>{check.message}</li>
              ))}
              {blockingDuplicate && (
                <li>
                  This invoice duplicates an already approved or paid invoice ({invoice.duplicate?.matches?.[0]?.invoiceNumber}).
                </li>
              )}
            </ul>
          </div>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="app-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-base-300 px-4 py-2.5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <FileText className="h-4 w-4 text-navy-600" /> Original document
            </h3>
            {docUrl && (
              <a
                href={docUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-navy-700 hover:underline"
              >
                Open in new tab <ExternalLink className="inline h-3 w-3" />
              </a>
            )}
          </div>
          <div className="h-[62vh] min-h-[420px] bg-base-200">
            {docError && (
              <div className="flex h-full items-center justify-center px-6 text-center text-sm text-error">
                {docError}
              </div>
            )}
            {!docError && !docUrl && (
              <div className="flex h-full items-center justify-center text-sm text-slate-500">
                <Spinner className="mr-2 h-4 w-4" /> Loading document…
              </div>
            )}
            {docUrl && invoice.document?.kind === 'pdf' && (
              <iframe title="Original invoice PDF" src={docUrl} className="h-full w-full" />
            )}
            {docUrl && invoice.document?.kind === 'image' && (
              <div className="flex h-full items-center justify-center overflow-auto p-2">
                <img
                  src={docUrl}
                  alt="Original invoice"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            )}
          </div>
          <div className="border-t border-base-300 px-4 py-2 text-xs text-slate-500">
            {invoice.document?.originalName} · {(invoice.document?.size / 1024).toFixed(0)} KB ·{' '}
            {invoice.document?.mimeType}
          </div>
        </div>

        <div className="app-card min-w-0">
          <div className="flex flex-wrap gap-1 border-b border-base-300 px-3 pt-3">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`rounded-t-lg px-3 py-2 text-sm font-medium transition ${
                  tab === item.id
                    ? 'border-b-2 border-navy-700 text-navy-900'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {item.label}
                {item.id === 'verification' && failedChecks.length > 0 && (
                  <span className="ml-1 rounded-full bg-error/10 px-1.5 text-[10px] font-semibold text-error">
                    {failedChecks.length}
                  </span>
                )}
                {item.id === 'duplicates' && invoice.duplicate?.isDuplicate && (
                  <span className="ml-1 rounded-full bg-error/10 px-1.5 text-[10px] font-semibold text-error">
                    {invoice.duplicate.matches?.length || 0}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="max-h-[74vh] overflow-y-auto p-4">
            {tab === 'data' && (
              <form onSubmit={handleSubmit(saveCorrections)} className="space-y-5">
                <div className="rounded-lg bg-base-200 px-3 py-2 text-xs text-slate-600">
                  Extracted with <strong>{invoice.extraction?.provider || 'unknown'}</strong>
                  {invoice.extraction?.model ? ` (${invoice.extraction.model})` : ''} · method{' '}
                  <strong>{invoice.extraction?.method || '—'}</strong>
                  {invoice.extraction?.ocrUsed ? ' · OCR used' : ''} ·{' '}
                  {invoice.extraction?.textLength || 0} characters ·{' '}
                  {invoice.extraction?.durationMs || 0} ms
                  {(invoice.extraction?.warnings || []).length > 0 && (
                    <ul className="mt-1 list-inside list-disc text-[11px] text-amber-700">
                      {invoice.extraction.warnings.slice(0, 4).map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <fieldset disabled={readOnly} className="min-w-0 space-y-5">
                  <div>
                    <h4 className="mb-2 text-sm font-semibold text-slate-900">Vendor</h4>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label className="field-label" htmlFor="vendor-name">
                          Vendor name <FieldConfidence invoice={invoice} field="vendor.name" />
                        </label>
                        <input id="vendor-name" className="field-input" {...register('vendor.name')} />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="field-label" htmlFor="vendor-address">
                          Address <FieldConfidence invoice={invoice} field="vendor.address" />
                        </label>
                        <input id="vendor-address" className="field-input" {...register('vendor.address')} />
                      </div>
                      <div>
                        <label className="field-label" htmlFor="vendor-email">
                          Email <FieldConfidence invoice={invoice} field="vendor.email" />
                        </label>
                        <input id="vendor-email" className="field-input" {...register('vendor.email')} />
                      </div>
                      <div>
                        <label className="field-label" htmlFor="vendor-tax">
                          Tax registration <FieldConfidence invoice={invoice} field="vendor.taxId" />
                        </label>
                        <input id="vendor-tax" className="field-input" {...register('vendor.taxId')} />
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="mb-2 text-sm font-semibold text-slate-900">Invoice details</h4>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="field-label" htmlFor="invoice-number">
                          Invoice number <FieldConfidence invoice={invoice} field="invoiceNumber" />
                        </label>
                        <input id="invoice-number" className="field-input" {...register('invoiceNumber')} />
                      </div>
                      <div>
                        <label className="field-label" htmlFor="po-number">
                          Purchase order <FieldConfidence invoice={invoice} field="purchaseOrderNumber" />
                        </label>
                        <input id="po-number" className="field-input" {...register('purchaseOrderNumber')} />
                      </div>
                      <div>
                        <label className="field-label" htmlFor="invoice-date">
                          Invoice date <FieldConfidence invoice={invoice} field="invoiceDate" />
                        </label>
                        <input id="invoice-date" type="date" className="field-input" {...register('invoiceDate')} />
                      </div>
                      <div>
                        <label className="field-label" htmlFor="due-date">
                          Due date <FieldConfidence invoice={invoice} field="dueDate" />
                        </label>
                        <input id="due-date" type="date" className="field-input" {...register('dueDate')} />
                      </div>
                      <div>
                        <label className="field-label" htmlFor="currency">
                          Currency (ISO) <FieldConfidence invoice={invoice} field="currency" />
                        </label>
                        <input
                          id="currency"
                          className="field-input uppercase"
                          maxLength={3}
                          placeholder="GBP"
                          {...register('currency')}
                        />
                      </div>
                      <div>
                        <label className="field-label" htmlFor="payment-status">
                          Payment status
                        </label>
                        <select id="payment-status" className="field-input" {...register('paymentStatus')}>
                          <option value="unknown">Unknown</option>
                          <option value="unpaid">Unpaid</option>
                          <option value="paid" disabled={invoice.status !== 'approved'}>Paid</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <h4 className="text-sm font-semibold text-slate-900">
                        Line items <FieldConfidence invoice={invoice} field="lineItems" />
                      </h4>
                      {!readOnly && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() =>
                            append({
                              description: '',
                              quantity: '',
                              unitPrice: '',
                              taxRate: '',
                              taxAmount: '',
                              total: '',
                            })
                          }
                        >
                          <Plus className="h-3 w-3" /> Add item
                        </button>
                      )}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="table table-xs min-w-[900px]">
                        <thead>
                          <tr>
                            <th className="min-w-[140px]">Description</th>
                            <th className="w-16">Qty</th>
                            <th className="w-20">Unit</th>
                            <th className="w-16">Tax %</th>
                            <th className="w-20">Tax</th>
                            <th className="w-20">Total</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {fields.map((field, index) => (
                            <tr key={field.id}>
                              <td>
                                <input
                                  className="field-input min-w-[220px] px-2 py-1 text-xs"
                                  {...register(`lineItems.${index}.description`)}
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  step="any"
                                  className="field-input min-w-[90px] px-2 py-1 text-xs"
                                  {...register(`lineItems.${index}.quantity`)}
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  step="any"
                                  className="field-input min-w-[90px] px-2 py-1 text-xs"
                                  {...register(`lineItems.${index}.unitPrice`)}
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  step="any"
                                  className="field-input min-w-[90px] px-2 py-1 text-xs"
                                  {...register(`lineItems.${index}.taxRate`)}
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  step="any"
                                  className="field-input min-w-[90px] px-2 py-1 text-xs"
                                  {...register(`lineItems.${index}.taxAmount`)}
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  step="any"
                                  className="field-input min-w-[90px] px-2 py-1 text-xs"
                                  {...register(`lineItems.${index}.total`)}
                                />
                              </td>
                              <td>
                                {!readOnly && (
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-xs text-error"
                                    onClick={() => remove(index)}
                                    aria-label="Remove line item"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                          {fields.length === 0 && (
                            <tr>
                              <td colSpan={7} className="py-4 text-center text-xs text-slate-500">
                                No line items were extracted.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Calculated from line items: <strong>{formatMoney(computedSubtotal, invoice.currency)}</strong>
                    </p>
                  </div>

                  <div>
                    <h4 className="mb-2 text-sm font-semibold text-slate-900">Totals</h4>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {[
                        ['subtotal', 'Subtotal'],
                        ['taxTotal', 'Tax total'],
                        ['discount', 'Discount'],
                        ['grandTotal', 'Grand total'],
                        ['amountDue', 'Amount due'],
                      ].map(([field, label]) => (
                        <div key={field}>
                          <label className="field-label" htmlFor={`total-${field}`}>
                            {label} <FieldConfidence invoice={invoice} field={field} />
                          </label>
                          <input
                            id={`total-${field}`}
                            type="number"
                            step="any"
                            className="field-input"
                            {...register(field)}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </fieldset>

                {!readOnly && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-base-300 pt-3">
                    <p className="text-xs text-slate-500">
                      {isDirty ? 'Unsaved changes' : 'No pending changes'}
                    </p>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={saving || !isDirty}>
                      {saving ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
                      Save corrections
                    </button>
                  </div>
                )}
              </form>
            )}

            {tab === 'verification' && (
              <div className="space-y-4">
                <div className="rounded-lg border border-base-300 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {invoice.verification?.passed ? 'All critical checks passed' : 'Critical checks failed'}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-slate-500">
                        Engine v{invoice.verification?.engineVersion || '1.0.0'} ·{' '}
                        {invoice.verification?.checks?.length || 0} checks ·{' '}
                        {invoice.verification?.verifiedAt ? formatDateTime(invoice.verification.verifiedAt) : 'not run'}
                      </p>
                    </div>
                    <span
                      className={`text-lg font-semibold ${
                        (invoice.verification?.score || 0) >= 80 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {invoice.verification?.score ?? 0}%
                    </span>
                  </div>
                  <progress
                    className="progress progress-primary mt-2 w-full"
                    value={invoice.verification?.score || 0}
                    max="100"
                  />
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    <span className="badge badge-ghost h-auto min-h-7 px-2.5 py-1 text-xs leading-4">
                      {invoice.verification?.criticalFailures || 0} critical
                    </span>
                    <span className="badge badge-ghost h-auto min-h-7 px-2.5 py-1 text-xs leading-4">
                      {invoice.verification?.highFailures || 0} high
                    </span>
                    <span className="badge badge-ghost h-auto min-h-7 px-2.5 py-1 text-xs leading-4">
                      {invoice.verification?.warnings || 0} total warnings
                    </span>
                    {invoice.verification?.lowConfidenceFields?.length > 0 && (
                      <span className="badge badge-warning h-auto min-h-7 px-2.5 py-1 text-xs leading-4 text-white">
                        {invoice.verification.lowConfidenceFields.length} low-confidence fields
                      </span>
                    )}
                  </div>
                </div>

                <ul className="space-y-3">
                  {(invoice.verification?.checks || []).map((check) => (
                    <li
                      key={check.code}
                      className={`rounded-lg border p-4 text-sm ${
                        check.passed ? 'border-base-300 bg-white' : 'border-error/30 bg-error/5'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        {check.passed ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        ) : (
                          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-error" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                            <p className="min-w-[8rem] flex-1 text-sm font-semibold leading-5 text-slate-800">{check.label}</p>
                            <span className={`badge h-auto min-h-7 shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold capitalize leading-4 ${SEVERITY_STYLES[check.severity] || 'badge-ghost'}`}>
                              {check.severity}
                            </span>
                            <code className="basis-full break-all text-[11px] leading-5 text-slate-500">{check.code}</code>
                          </div>
                          <p className="mt-2 text-sm leading-6 text-slate-600">{check.message}</p>
                          {(check.expected !== null || check.actual !== null) && !check.passed && (
                            <p className="mt-2 break-words text-xs leading-5 text-slate-500">
                              Expected: <strong>{String(check.expected ?? '—')}</strong> · Found:{' '}
                              <strong>{String(check.actual ?? '—')}</strong>
                            </p>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {tab === 'duplicates' && (
              <div className="space-y-3">
                <div
                  className={`rounded-lg border p-3 text-sm ${
                    invoice.duplicate?.blocking
                      ? 'border-error/40 bg-error/5'
                      : invoice.duplicate?.isDuplicate
                        ? 'border-warning/40 bg-warning/5'
                        : 'border-base-300 bg-white'
                  }`}
                >
                  <p className="font-semibold text-slate-900">
                    Classification: {invoice.duplicate?.classification || 'none'}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Compared on vendor identity, normalized invoice number, amount and date against
                    all non-rejected invoices.
                    {invoice.duplicate?.checkedAt
                      ? ` Last checked ${formatDateTime(invoice.duplicate.checkedAt)}.`
                      : ''}
                  </p>
                  {invoice.duplicate?.blocking && (
                    <p className="mt-2 text-xs font-medium text-error">
                      A matching invoice was already approved or paid, so approval is blocked.
                    </p>
                  )}
                </div>

                {(invoice.duplicate?.matches || []).length === 0 ? (
                  <p className="rounded-lg bg-base-200 p-3 text-sm text-slate-600">
                    No matching invoices were found.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {invoice.duplicate.matches.map((match) => (
                      <li key={String(match.invoiceId?._id || match.invoiceId)} className="rounded-lg border border-base-300 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium text-slate-900">
                              {match.invoiceNumber || '(no number)'} · {match.vendorName || '—'}
                            </p>
                            <p className="text-xs text-slate-500">
                              {formatMoney(match.grandTotal, invoice.currency)} ·{' '}
                              {match.invoiceDate ? formatDateTime(match.invoiceDate) : 'no date'} ·{' '}
                              score {match.score}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`badge badge-sm ${match.classification === 'exact' ? 'badge-error text-white' : 'badge-warning text-white'}`}
                            >
                              {match.classification}
                            </span>
                            <StatusBadge status={match.status} />
                            {match.invoiceId && (
                              <Link
                                to={`/invoices/${match.invoiceId?._id || match.invoiceId}/review`}
                                className="btn btn-ghost btn-xs"
                              >
                                Open
                              </Link>
                            )}
                          </div>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {(match.reasons || []).map((reason) => (
                            <span key={reason} className="badge badge-ghost badge-xs">
                              {reason}
                            </span>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {tab === 'history' && (
              <div className="space-y-5">
                <div>
                  <h4 className="mb-2 text-sm font-semibold text-slate-900">Status timeline</h4>
                  <ul className="space-y-2 border-l border-base-300 pl-4">
                    {(invoice.statusHistory || []).slice().reverse().map((entry, index) => (
                      <li key={`${entry.status}-${index}`} className="relative">
                        <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-navy-700" />
                        <p className="text-sm font-medium text-slate-800">
                          {entry.status.replace(/_/g, ' ')}
                        </p>
                        <p className="text-xs text-slate-500">
                          {entry.byName || 'System'} · {formatDateTime(entry.at)}
                          {entry.note ? ` · ${entry.note}` : ''}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="mb-2 text-sm font-semibold text-slate-900">Corrections</h4>
                  {(invoice.corrections || []).length === 0 ? (
                    <p className="text-xs text-slate-500">No corrections have been made.</p>
                  ) : (
                    <ul className="space-y-2">
                      {invoice.corrections.map((correction, index) => (
                        <li key={`${correction.field}-${index}`} className="rounded border border-base-300 p-2 text-xs">
                          <p className="font-medium text-slate-800">{correction.field}</p>
                          <p className="text-slate-500">
                            {JSON.stringify(correction.from)} → {JSON.stringify(correction.to)}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {correction.byName} · {formatDateTime(correction.at)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <h4 className="mb-2 text-sm font-semibold text-slate-900">Audit trail</h4>
                  <ul className="space-y-1.5">
                    {audit.map((log) => (
                      <li key={log._id} className="rounded bg-base-200 px-2 py-1.5 text-xs">
                        <p className="font-medium text-slate-800">{log.action}</p>
                        <p className="text-slate-600">{log.description}</p>
                        <p className="text-[11px] text-slate-400">
                          {log.actorName} · {formatDateTime(log.createdAt)}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {canDecide && (
        <div className="app-card flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="text-sm text-slate-600">
            <p className="font-medium text-slate-800">Review decision</p>
            <p className="text-xs">
              Approval is checked against the verification result and duplicate rules at the moment
              it is confirmed.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setDecision('request_correction');
                setDecisionText('');
              }}
            >
              Request correction
            </button>
            <button
              type="button"
              className="btn btn-error btn-sm"
              onClick={() => {
                setDecision('reject');
                setDecisionText('');
              }}
            >
              <XCircle className="h-4 w-4" /> Reject
            </button>
            <button
              type="button"
              className="btn btn-success btn-sm text-white"
              onClick={() => {
                setDecision('approve');
                setDecisionText('');
              }}
              disabled={approvalBlocked}
              title={
                approvalBlocked
                  ? 'Resolve the critical verification failures or duplicate conflict first'
                  : 'Approve this invoice'
              }
            >
              <CheckCircle2 className="h-4 w-4" /> Approve
            </button>
          </div>
        </div>
      )}

      {actionModal}
    </div>
  );
};

export default InvoiceReview;
