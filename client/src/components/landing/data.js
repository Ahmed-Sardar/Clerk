// Illustrative demo data for the landing page only.
// Nothing here is read from the API and no real invoice is processed.

export const NAV_LINKS = [
  { id: 'product', label: 'Product' },
  { id: 'features', label: 'Features' },
  { id: 'how-it-works', label: 'How It Works' },
  { id: 'security', label: 'Security' },
  { id: 'about', label: 'About' },
];

export const DEMO_INVOICE = {
  vendor: 'Northwind Traders BV',
  subtitle: 'Illustrative sample document',
  number: 'INV-2024-4001',
  date: '28 May 2024',
  due: '27 Jun 2024',
  currency: 'INR',
  items: [
    { description: 'Office chair, ergonomic', qty: 5, unit: 100, total: 500 },
    { description: 'Monitor stand, aluminium', qty: 2, unit: 50, total: 100 },
  ],
  subtotal: 600,
  tax: 120,
  total: 720,
};

export const FEATURES = [
  {
    id: 'extraction',
    title: 'AI-powered extraction',
    body: 'Pull vendor details, invoice numbers, dates, line items, taxes and totals out of PDFs and scans — with a confidence value for every field.',
    accent: 'violet',
    icon: 'scan',
    wide: true,
  },
  {
    id: 'verification',
    title: 'Intelligent verification',
    body: 'A deterministic engine re-checks line arithmetic, tax sums and the grand total, and flags missing information as critical or advisory.',
    accent: 'cyan',
    icon: 'calculator',
    wide: true,
  },
  {
    id: 'duplicates',
    title: 'Duplicate detection',
    body: 'Every invoice is compared against approved and pending records on vendor, normalised number and amount before anyone can pay it twice.',
    accent: 'magenta',
    icon: 'copy',
  },
  {
    id: 'review',
    title: 'Human-in-the-loop review',
    body: 'Finance teams inspect, correct and approve extracted values. Approval is blocked while critical checks or a duplicate conflict remain.',
    accent: 'emerald',
    icon: 'userCheck',
  },
  {
    id: 'confidence',
    title: 'Confidence indicators',
    body: 'See exactly which fields the extraction layer is sure about and which ones deserve a second look before you approve.',
    accent: 'amber',
    icon: 'gauge',
  },
  {
    id: 'audit',
    title: 'Complete audit trail',
    body: 'Uploads, extractions, corrections and decisions are recorded with the actor and timestamp, and the register is searchable by an admin.',
    accent: 'blue',
    icon: 'history',
    full: true,
  },
];

export const WORKFLOW_STEPS = [
  {
    title: 'Upload',
    body: 'Drop in PDF, JPG or PNG invoices — single files or a batch.',
    icon: 'upload',
  },
  {
    title: 'Extract',
    body: 'The AI layer reads the document and structures every field it can find.',
    icon: 'sparkles',
  },
  {
    title: 'Verify',
    body: 'Calculations, required fields and totals are checked by fixed rules.',
    icon: 'shieldCheck',
  },
  {
    title: 'Review',
    body: 'Clerks inspect flagged data, fix what is wrong and request corrections.',
    icon: 'eye',
  },
  {
    title: 'Approve',
    body: 'Authorised users decide, and every step is written to the audit trail.',
    icon: 'checkCircle',
  },
];

export const SHOWCASE_STEPS = [
  { key: 'upload', label: 'Upload' },
  { key: 'extract', label: 'Extract' },
  { key: 'verify', label: 'Verify' },
  { key: 'duplicate', label: 'Duplicates' },
  { key: 'review', label: 'Decision' },
];

export const TRUST_CONTROLS = [
  {
    title: 'Human approval',
    body: 'No invoice leaves the queue without a person pressing approve — the model never decides.',
    icon: 'userCheck',
  },
  {
    title: 'Role-based access',
    body: 'Clerks review and correct; admins additionally see audit logs and manage users.',
    icon: 'users',
  },
  {
    title: 'Secure sessions',
    body: 'JWT sessions live in an httpOnly cookie, passwords are bcrypt-hashed and login is rate limited.',
    icon: 'key',
  },
  {
    title: 'Server-side credentials',
    body: 'The AI key and storage paths never reach the browser; document streams require a session.',
    icon: 'lock',
  },
  {
    title: 'Audit history',
    body: 'Every upload, correction and decision is attributed to a user with a timestamp.',
    icon: 'scroll',
  },
  {
    title: 'Validation before approval',
    body: 'Critical verification failures and blocking duplicates disable the approve action.',
    icon: 'shieldCheck',
  },
];
