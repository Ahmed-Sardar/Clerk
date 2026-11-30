export const USER_ROLES = ['admin', 'clerk'];

export const INVOICE_STATUS = {
  PROCESSING: 'processing',
  NEEDS_REVIEW: 'needs_review',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CORRECTION_REQUESTED: 'correction_requested',
  FAILED: 'failed',
};

export const INVOICE_STATUSES = Object.values(INVOICE_STATUS);

export const INVOICE_STATUS_LABELS = {
  processing: 'Processing',
  needs_review: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
  correction_requested: 'Correction requested',
  failed: 'Failed',
};

export const DUPLICATE_CLASSIFICATION = {
  NONE: 'none',
  POSSIBLE: 'possible',
  EXACT: 'exact',
};

export const AUDIT_ACTIONS = {
  REGISTER: 'USER_REGISTERED',
  LOGIN: 'USER_LOGIN',
  LOGOUT: 'USER_LOGOUT',
  UPLOAD: 'INVOICE_UPLOADED',
  DELETION: 'INVOICE_DELETED',
  EXTRACTION: 'INVOICE_EXTRACTED',
  EXTRACTION_FAILED: 'INVOICE_EXTRACTION_FAILED',
  VERIFICATION: 'INVOICE_VERIFIED',
  CORRECTION: 'INVOICE_CORRECTED',
  APPROVAL: 'INVOICE_APPROVED',
  REJECTION: 'INVOICE_REJECTED',
  CORRECTION_REQUESTED: 'CORRECTION_REQUESTED',
  DUPLICATE_DETECTED: 'DUPLICATE_DETECTED',
  USER_UPDATED: 'USER_UPDATED',
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  PROFILE_UPDATED: 'PROFILE_UPDATED',
};

export const SUPPORTED_MIME_TYPES = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
};
export const INVOICE_AUDIT_ACTIONS = [
  AUDIT_ACTIONS.UPLOAD, AUDIT_ACTIONS.EXTRACTION, AUDIT_ACTIONS.EXTRACTION_FAILED,
  AUDIT_ACTIONS.VERIFICATION, AUDIT_ACTIONS.CORRECTION, AUDIT_ACTIONS.APPROVAL,
  AUDIT_ACTIONS.REJECTION, AUDIT_ACTIONS.CORRECTION_REQUESTED, AUDIT_ACTIONS.DUPLICATE_DETECTED,
];

export const SUPPORTED_CURRENCIES = [
  'USD', 'EUR', 'GBP', 'PKR', 'INR', 'AED', 'SAR', 'CAD', 'AUD', 'JPY',
  'CNY', 'SGD', 'CHF', 'SEK', 'NOK', 'DKK', 'ZAR', 'NZD', 'HKD', 'MYR',
  'TRY', 'BRL', 'MXN', 'QAR', 'KWD', 'BHD', 'OMR', 'EGP', 'BDT', 'LKR',
];

export const CURRENCY_SYMBOLS = {
  $: 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '₨': 'PKR',
  'Rs': 'PKR',
  '₹': 'INR',
  'د.إ': 'AED',
  '﷼': 'SAR',
  '¥': 'JPY',
};

export const PAYMENT_STATUSES = ['unknown', 'unpaid', 'paid'];
