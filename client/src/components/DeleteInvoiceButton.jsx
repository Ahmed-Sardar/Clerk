import { useId, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Spinner } from './States.jsx';

const DeleteInvoiceButton = ({ invoice, onDeleted }) => {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const dialog = useRef(null);
  const headingId = useId();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  if (!isAdmin) return null;

  const confirm = async () => {
    setDeleting(true); setError('');
    try {
      await api.delete(`/invoices/${invoice._id}`, { headers: { 'If-Match': String(invoice.__v) } });
    } catch (err) {
      setError(err.message); setDeleting(false); return;
    }
    dialog.current?.close();
    setDeleting(false);
    toast.success('Invoice deleted. Audit history has been retained.');
    await onDeleted?.();
  };

  return (
    <>
      <button
        type="button"
        className="btn btn-outline btn-sm gap-2 whitespace-nowrap border-red-200 text-red-700 hover:border-red-700 hover:bg-red-700 hover:text-white"
        aria-label={`Delete invoice ${invoice.invoiceNumber || invoice.document?.originalName || invoice._id}`}
        onClick={() => { setError(''); dialog.current.showModal(); }}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={headingId}
        className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-900/50"
        onCancel={(event) => { if (deleting) event.preventDefault(); }}
      >
        <h2 id={headingId} className="text-lg font-semibold">Delete invoice?</h2>
        <p className="mt-3 break-words text-sm leading-6 text-slate-600">
          Permanently delete <strong>{invoice.invoiceNumber || invoice.document?.originalName || 'this invoice'}</strong> and
          its original document? This cannot be undone. Audit history will be retained.
        </p>
        {invoice.status === 'approved' || invoice.paymentStatus === 'paid' ? (
          <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm leading-5 text-amber-900">
            This invoice is approved or paid. Deleting it removes it from financial totals and duplicate checks.
          </p>
        ) : null}
        {error && <p role="alert" className="mt-4 text-sm leading-5 text-red-700">{error}</p>}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button type="button" autoFocus className="btn btn-outline btn-sm" disabled={deleting} onClick={() => dialog.current.close()}>
            Cancel
          </button>
          <button type="button" className="btn btn-error btn-sm gap-2 text-white" disabled={deleting} onClick={confirm}>
            {deleting ? <Spinner className="h-4 w-4" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
            {deleting ? 'Deleting…' : 'Delete permanently'}
          </button>
        </div>
      </dialog>
    </>
  );
};

export default DeleteInvoiceButton;
