import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import api from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { Spinner } from '../components/States.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { formatMoney } from '../lib/format.js';

const MAX_SIZE_MB = 10;
const MAX_FILES = 10;
const ACCEPTED = ['application/pdf', 'image/png', 'image/jpeg'];

const STEPS = [
  { title: 'Upload', copy: 'PDF, JPG or PNG up to 10 MB each.' },
  { title: 'Extract', copy: 'Text layer or OCR, then structured AI extraction.' },
  { title: 'Verify', copy: 'Deterministic arithmetic and required-field checks.' },
  { title: 'Review', copy: 'A human approves, rejects or requests corrections.' },
];

const UploadInvoice = () => {
  const toast = useToast();
  const inputRef = useRef(null);
  const [files, setFiles] = useState([]);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [uploaded, setUploaded] = useState([]);

  const addFiles = useCallback(
    (incoming) => {
      setError('');
      const next = [];
      for (const file of Array.from(incoming)) {
        if (!ACCEPTED.includes(file.type)) {
          setError(`${file.name}: only PDF, JPG and PNG files are accepted.`);
          continue;
        }
        if (file.size > MAX_SIZE_MB * 1024 * 1024) {
          setError(`${file.name}: the file is larger than ${MAX_SIZE_MB} MB.`);
          continue;
        }
        if (file.size === 0) {
          setError(`${file.name}: the file is empty.`);
          continue;
        }
        next.push({
          file,
          id: `${file.name}-${file.size}-${file.lastModified}`,
          previewUrl: URL.createObjectURL(file),
          isImage: file.type.startsWith('image/'),
        });
      }
      setFiles((current) => {
        const merged = [...current];
        for (const item of next) {
          if (!merged.some((entry) => entry.id === item.id)) merged.push(item);
        }
        if (merged.length > MAX_FILES) {
          setError(`You can upload up to ${MAX_FILES} invoices at a time.`);
          return merged.slice(0, MAX_FILES);
        }
        return merged;
      });
    },
    []
  );

  const removeFile = (id) => {
    setFiles((current) => {
      const target = current.find((entry) => entry.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return current.filter((entry) => entry.id !== id);
    });
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer?.files?.length) addFiles(event.dataTransfer.files);
  };

  const handleUpload = async () => {
    if (!files.length) {
      setError('Add at least one file before uploading.');
      return;
    }
    setUploading(true);
    setProgress(0);
    setError('');
    try {
      const form = new FormData();
      for (const entry of files) form.append('files', entry.file);

      const res = await api.post('/invoices', form, {
        onUploadProgress: (event) => {
          if (event.total) setProgress(Math.round((event.loaded / event.total) * 100));
        },
      });

      setUploaded(res.data.data);
      toast.success(res.data.message);
      files.forEach((entry) => URL.revokeObjectURL(entry.previewUrl));
      setFiles([]);
      setProgress(100);
    } catch (err) {
      setError(err.message);
      toast.error(err.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
      <div className="space-y-4">
        <div className="app-card p-5">
          <h2 className="text-base font-semibold text-slate-900">Upload invoices</h2>
          <p className="mt-1 text-sm text-slate-600">
            Drag and drop files or browse. Each file is validated, stored outside the web root and
            processed asynchronously.
          </p>

          <div
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click();
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`mt-4 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
              dragging
                ? 'border-navy-600 bg-navy-50'
                : 'border-base-300 bg-base-200/40 hover:border-navy-400 hover:bg-navy-50/50'
            }`}
          >
            <div className="rounded-full bg-white p-3 text-navy-700 shadow-sm">
              <UploadCloud className="h-6 w-6" />
            </div>
            <p className="text-sm font-medium text-slate-800">
              Drop invoices here, or click to browse
            </p>
            <p className="text-xs text-slate-500">PDF, JPG or PNG · max {MAX_SIZE_MB} MB · up to {MAX_FILES} files</p>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              className="hidden"
              onChange={(event) => {
                addFiles(event.target.files);
                event.target.value = '';
              }}
            />
          </div>

          {error && (
            <div className="alert alert-error mt-4 py-2 text-sm" role="alert">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {files.length > 0 && (
            <div className="mt-4 space-y-3">
              {files.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center gap-3 rounded-lg border border-base-300 bg-white p-3"
                >
                  <div className="h-16 w-12 shrink-0 overflow-hidden rounded border border-base-300 bg-base-200">
                    {entry.isImage ? (
                      <img
                        src={entry.previewUrl}
                        alt={`Preview of ${entry.file.name}`}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-navy-700">
                        <FileText className="h-5 w-5" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{entry.file.name}</p>
                    <p className="text-xs text-slate-500">
                      {(entry.file.size / 1024).toFixed(0)} KB · {entry.file.type}
                    </p>
                    <a
                      href={entry.previewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-medium text-navy-700 hover:underline"
                    >
                      Open preview
                    </a>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm text-error"
                    onClick={() => removeFile(entry.id)}
                    disabled={uploading}
                    aria-label={`Remove ${entry.file.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}

              {uploading && (
                <div>
                  <div className="mb-1 flex justify-between text-xs text-slate-600">
                    <span>Uploading…</span>
                    <span>{progress}%</span>
                  </div>
                  <progress className="progress progress-primary w-full" value={progress} max="100" />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleUpload}
                  disabled={uploading}
                >
                  {uploading ? <Spinner className="h-4 w-4" /> : <UploadCloud className="h-4 w-4" />}
                  {uploading ? 'Uploading…' : `Upload ${files.length} invoice${files.length === 1 ? '' : 's'}`}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    files.forEach((entry) => URL.revokeObjectURL(entry.previewUrl));
                    setFiles([]);
                    setError('');
                  }}
                  disabled={uploading}
                >
                  Clear
                </button>
              </div>
            </div>
          )}
        </div>

        {uploaded.length > 0 && (
          <div className="app-card p-5">
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
              <h3 className="font-semibold">
                {uploaded.length} invoice{uploaded.length === 1 ? '' : 's'} queued for extraction
              </h3>
            </div>
            <ul className="mt-3 divide-y divide-base-200">
              {uploaded.map((invoice) => (
                <li key={invoice._id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {invoice.document?.originalName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {invoice.grandTotal ? formatMoney(invoice.grandTotal, invoice.currency) : 'Extraction pending'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={invoice.status} />
                    <Link to={`/invoices/${invoice._id}/review`} className="btn btn-ghost btn-xs">
                      Open
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to="/invoices/processing" className="btn btn-primary btn-sm">
                View processing status
              </Link>
              <Link to="/invoices/history" className="btn btn-outline btn-sm">
                Invoice history
              </Link>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setUploaded([])}
              >
                Upload more
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-4">
        <div className="app-card p-5">
          <h3 className="font-semibold text-slate-900">How processing works</h3>
          <ol className="mt-3 space-y-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy-900 text-xs font-semibold text-white">
                  {index + 1}
                </span>
                <div>
                  <p className="text-sm font-medium text-slate-800">{step.title}</p>
                  <p className="text-xs text-slate-600">{step.copy}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="app-card p-5">
          <h3 className="flex items-center gap-2 font-semibold text-slate-900">
            <ImageIcon className="h-4 w-4 text-navy-600" /> Tips for a clean extraction
          </h3>
          <ul className="mt-2 space-y-2 text-sm text-slate-600">
            <li>· Prefer the original digital PDF over a screenshot.</li>
            <li>· Scanned documents must be legible at 150 DPI or higher.</li>
            <li>· Do not crop the invoice number, dates or totals.</li>
            <li>· One invoice per file keeps review simple.</li>
          </ul>
        </div>
      </div>
    </div>
  );
};

export default UploadInvoice;
