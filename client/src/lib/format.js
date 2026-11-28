const SYMBOLS = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  PKR: '₨',
  INR: '₹',
  AED: 'د.إ',
  SAR: '﷼',
  CAD: 'CA$',
  AUD: 'A$',
  JPY: '¥',
  CNY: 'CN¥',
  SGD: 'S$',
  CHF: 'CHF',
  ZAR: 'R',
};

export const formatMoney = (value, currency) => {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const symbol = currency ? SYMBOLS[String(currency).toUpperCase()] : '';
  const amount = Number(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (symbol) return `${symbol}${amount}`;
  return currency ? `${amount} ${currency}` : amount;
};

export const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const formatDateInput = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
};

export const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const timeAgo = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return formatDate(value);
};

export const percent = (value) =>
  typeof value === 'number' ? `${Math.round(value * 100)}%` : '—';

export const truncate = (text, length = 40) => {
  if (!text) return '—';
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
};

export const statusLabel = (status) =>
  ({
    processing: 'Processing',
    needs_review: 'Pending review',
    approved: 'Approved',
    rejected: 'Rejected',
    correction_requested: 'Correction requested',
    failed: 'Failed',
  })[status] || status;
