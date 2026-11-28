import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';

const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(SERVER_ROOT, 'tests', 'fixtures');

const SYMBOLS = { GBP: '£', USD: '$', EUR: '€', PKR: '₨', INR: '₹' };

const amount = (value, symbol) =>
  `${symbol}${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const INVOICES = [
  {
    key: 'clean',
    fileName: 'clean-invoice-acme.pdf',
    kind: 'pdf',
    description: 'Clean digital PDF, correct arithmetic, GBP',
    vendor: {
      name: 'ACME Industrial Supplies Ltd',
      address: '45 Harbour Road, Manchester, M1 4AB, United Kingdom',
      email: 'billing@acme-industrial.example',
      taxId: 'GB123456789',
    },
    invoiceNumber: 'INV-2024-1042',
    invoiceDate: '12 Mar 2024',
    dueDate: '11 Apr 2024',
    purchaseOrderNumber: 'PO-7781',
    currency: 'GBP',
    paymentLabel: 'VAT',
    items: [
      { description: 'Steel bolts M8 x 40', quantity: 120, unitPrice: 2.5, taxRate: 20, taxAmount: 60, total: 300 },
      { description: 'Galvanized washers 12mm', quantity: 300, unitPrice: 0.4, taxRate: 20, taxAmount: 24, total: 120 },
      { description: 'Hex nuts M8 zinc plated', quantity: 500, unitPrice: 0.3, taxRate: 20, taxAmount: 30, total: 150 },
    ],
    totals: { subtotal: 570, taxTotal: 114, discount: 0, grandTotal: 684, amountDue: 684 },
    expected: {
      vendorName: 'ACME Industrial Supplies Ltd',
      invoiceNumber: 'INV-2024-1042',
      invoiceDate: '2024-03-12',
      dueDate: '2024-04-11',
      currency: 'GBP',
      lineItemCount: 3,
      subtotal: 570,
      taxTotal: 114,
      grandTotal: 684,
      verification: 'pass',
      duplicate: 'none',
    },
  },
  {
    key: 'scanned',
    fileName: 'scanned-invoice-sunrise.jpg',
    kind: 'jpg',
    description: 'Low-quality scanned JPG (OCR path), USD',
    vendor: {
      name: 'Sunrise Office Supplies',
      address: '18 Market Street, Austin, TX 78701, United States',
      email: 'accounts@sunrise-office.example',
      taxId: 'US-TX-884512',
    },
    invoiceNumber: 'INV-2024-2087',
    invoiceDate: '03 Apr 2024',
    dueDate: '03 May 2024',
    currency: 'USD',
    paymentLabel: 'Sales Tax',
    items: [
      { description: 'A4 copy paper reams', quantity: 10, unitPrice: 4.5, taxAmount: 2.25, total: 45 },
      { description: 'Laser toner cartridge', quantity: 2, unitPrice: 65, taxAmount: 6.5, total: 130 },
    ],
    totals: { subtotal: 175, taxTotal: 8.75, discount: 0, grandTotal: 183.75, amountDue: 183.75 },
    expected: {
      vendorName: 'Sunrise Office Supplies',
      invoiceNumber: 'INV-2024-2087',
      currency: 'USD',
      lineItemCount: 2,
      subtotal: 175,
      taxTotal: 8.75,
      grandTotal: 183.75,
      verification: 'pass',
      duplicate: 'none',
      notes: 'Requires OCR; extraction accuracy depends on scan quality.',
    },
  },
  {
    key: 'missing',
    fileName: 'missing-fields-cobalt.png',
    kind: 'png',
    description: 'PNG with missing invoice date, due date and currency',
    vendor: {
      name: 'Cobalt Freight Services',
      address: '7 Industrial Estate, Rotterdam, Netherlands',
      email: 'invoices@cobalt-freight.example',
      taxId: null,
    },
    invoiceNumber: 'INV-2024-3310',
    invoiceDate: null,
    dueDate: null,
    currency: null,
    paymentLabel: 'Tax',
    items: [
      { description: 'Freight container 40ft', quantity: 3, unitPrice: 750, taxAmount: 0, total: 2250 },
    ],
    totals: { subtotal: 2250, taxTotal: 0, discount: 0, grandTotal: 2250, amountDue: 2250 },
    expected: {
      vendorName: 'Cobalt Freight Services',
      invoiceNumber: 'INV-2024-3310',
      invoiceDate: null,
      currency: null,
      lineItemCount: 1,
      subtotal: 2250,
      taxTotal: 0,
      grandTotal: 2250,
      verification: 'fail (missing invoice date, missing currency)',
      duplicate: 'none',
    },
  },
  {
    key: 'wrong-math',
    fileName: 'wrong-math-northwind.pdf',
    kind: 'pdf',
    description: 'PDF with correct line items but wrong subtotal and grand total, EUR',
    vendor: {
      name: 'Northwind Traders BV',
      address: '22 Damrak, Amsterdam, 1012 LG, Netherlands',
      email: 'finance@northwind-traders.example',
      taxId: 'NL998877665B01',
    },
    invoiceNumber: 'INV-2024-4001',
    invoiceDate: '28 May 2024',
    dueDate: '27 Jun 2024',
    currency: 'EUR',
    paymentLabel: 'VAT',
    items: [
      { description: 'Office chair ergonomic', quantity: 5, unitPrice: 100, taxRate: 20, taxAmount: 100, total: 500 },
      { description: 'Monitor stand aluminium', quantity: 2, unitPrice: 50, taxRate: 20, taxAmount: 20, total: 100 },
    ],
    // Deliberately wrong: line items sum to 600, tax 120 -> grand total 720.
    totals: { subtotal: 550, taxTotal: 110, discount: 0, grandTotal: 700, amountDue: 700 },
    expected: {
      vendorName: 'Northwind Traders BV',
      invoiceNumber: 'INV-2024-4001',
      currency: 'EUR',
      lineItemCount: 2,
      subtotal: 550,
      taxTotal: 110,
      grandTotal: 700,
      verification: 'fail (subtotal and grand total do not match line items)',
      duplicate: 'none',
    },
  },
  {
    key: 'duplicate',
    fileName: 'duplicate-copy-acme.pdf',
    kind: 'pdf',
    description: 'Second copy of the clean ACME invoice with a different file name',
    duplicateOf: 'clean',
  },
];

const escapeXml = (text) =>
  String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const writePdf = (invoice, filePath) =>
  new Promise((resolve, reject) => {
    const symbol = SYMBOLS[invoice.currency] || '';
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const stream = doc.pipe(createWriteStream(filePath));

    stream.on('finish', resolve);
    stream.on('error', reject);

    doc.font('Helvetica-Bold').fontSize(18).fillColor('#0b2545').text(invoice.vendor.name, 50, 45, {
      width: 330,
    });
    doc.font('Helvetica').fontSize(9).fillColor('#374151');
    doc.text(invoice.vendor.address, 50, 72, { width: 330 });
    doc.text(invoice.vendor.email, 50, 96, { width: 330 });
    if (invoice.vendor.taxId) doc.text(`${invoice.paymentLabel} Reg No: ${invoice.vendor.taxId}`, 50, 108);

    doc.font('Helvetica-Bold').fontSize(24).fillColor('#0b2545').text('INVOICE', 380, 45, {
      width: 165,
      align: 'right',
    });

    let infoY = 90;
    doc.font('Helvetica').fontSize(9).fillColor('#111827');
    const infoLines = [];
    if (invoice.invoiceNumber) infoLines.push(`Invoice Number: ${invoice.invoiceNumber}`);
    if (invoice.invoiceDate) infoLines.push(`Invoice Date: ${invoice.invoiceDate}`);
    if (invoice.dueDate) infoLines.push(`Due Date: ${invoice.dueDate}`);
    if (invoice.purchaseOrderNumber) infoLines.push(`PO Number: ${invoice.purchaseOrderNumber}`);
    if (invoice.currency) infoLines.push(`Currency: ${invoice.currency}`);
    for (const line of infoLines) {
      doc.text(line, 330, infoY, { width: 215, align: 'right' });
      infoY += 13;
    }

    doc.moveTo(50, 135).lineTo(545, 135).lineWidth(1).strokeColor('#0b2545').stroke();

    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0b2545').text('Bill To', 50, 145);
    doc.font('Helvetica').fontSize(9).fillColor('#111827').text('Northwind Logistics Ltd', 50, 160);
    doc.text('Unit 12, Dockside Park, Liverpool, L3 4AA', 50, 172);

    // Table
    let y = 200;
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0b2545');
    doc.text('Description', 50, y, { width: 240 });
    doc.text('Qty', 295, y, { width: 40, align: 'right' });
    doc.text('Unit Price', 340, y, { width: 60, align: 'right' });
    doc.text('Tax %', 405, y, { width: 40, align: 'right' });
    doc.text('Tax Amount', 450, y, { width: 50, align: 'right' });
    doc.text('Total', 505, y, { width: 40, align: 'right' });
    y += 14;
    doc.moveTo(50, y).lineTo(545, y).lineWidth(0.6).strokeColor('#9ca3af').stroke();
    y += 8;

    doc.font('Helvetica').fontSize(9).fillColor('#111827');
    for (const item of invoice.items) {
      doc.text(item.description, 50, y, { width: 240 });
      doc.text(String(item.quantity), 295, y, { width: 40, align: 'right' });
      doc.text(amount(item.unitPrice, symbol), 340, y, { width: 60, align: 'right' });
      if (typeof item.taxRate === 'number') {
        doc.text(item.taxRate.toFixed(2), 405, y, { width: 40, align: 'right' });
      }
      doc.text(amount(item.taxAmount, symbol), 450, y, { width: 50, align: 'right' });
      doc.text(amount(item.total, symbol), 505, y, { width: 40, align: 'right' });
      y += 18;
    }

    doc.moveTo(50, y + 4).lineTo(545, y + 4).lineWidth(0.6).strokeColor('#9ca3af').stroke();

    y += 20;
    const totals = [
      ['Subtotal:', invoice.totals.subtotal],
      [`${invoice.paymentLabel} (20%):`, invoice.totals.taxTotal],
      ['Discount:', invoice.totals.discount],
      ['Grand Total:', invoice.totals.grandTotal],
      ['Amount Due:', invoice.totals.amountDue],
    ];
    doc.fontSize(9);
    for (const [label, value] of totals) {
      if (label.startsWith(invoice.paymentLabel) && typeof value === 'number') {
        // tax label already includes a percentage; keep as printed
      }
      doc.font('Helvetica').fillColor('#374151').text(label, 350, y, { width: 130, align: 'right' });
      doc
        .font(label === 'Grand Total:' ? 'Helvetica-Bold' : 'Helvetica')
        .fillColor('#111827')
        .text(amount(value, symbol), 485, y, { width: 60, align: 'right' });
      y += 15;
    }

    doc.font('Helvetica').fontSize(8).fillColor('#6b7280');
    doc.text('Payment due within 30 days. Bank transfer preferred.', 50, 760);
    doc.text('Thank you for your business.', 50, 772);

    doc.end();
  });

const svgDocument = (invoice) => {
  const symbol = SYMBOLS[invoice.currency] || '';
  const lines = [];
  let y = 90;
  const push = (text, { size = 22, bold = false, x = 90 } = {}) => {
    lines.push(
      `<text x="${x}" y="${y}" font-family="Courier New, monospace" font-size="${size}" ${
        bold ? 'font-weight="bold"' : ''
      } fill="#111111">${escapeXml(text)}</text>`
    );
    y += size + 12;
  };

  push(invoice.vendor.name, { size: 34, bold: true });
  push(invoice.vendor.address);
  push(invoice.vendor.email, { size: 20 });
  if (invoice.vendor.taxId) push(`VAT No: ${invoice.vendor.taxId}`, { size: 20 });
  y += 20;
  push('INVOICE', { size: 40, bold: true });
  if (invoice.invoiceNumber) push(`Invoice Number: ${invoice.invoiceNumber}`, { bold: true });
  if (invoice.invoiceDate) push(`Invoice Date: ${invoice.invoiceDate}`);
  if (invoice.dueDate) push(`Due Date: ${invoice.dueDate}`);
  if (invoice.currency) push(`Currency: ${invoice.currency}`);
  y += 20;
  push('Bill To: Northwind Logistics Ltd', { size: 20 });
  y += 10;
  push('Description            Qty     Unit Price     Tax Amount      Total', { size: 18, bold: true });
  for (const item of invoice.items) {
    const description = item.description.padEnd(22, ' ').slice(0, 22);
    const qty = String(item.quantity).padStart(4, ' ');
    const unit = amount(item.unitPrice, symbol).padStart(12, ' ');
    const tax = amount(item.taxAmount, symbol).padStart(12, ' ');
    const total = amount(item.total, symbol).padStart(12, ' ');
    push(`${description} ${qty} ${unit} ${tax} ${total}`, { size: 20 });
  }
  y += 20;
  push(`Subtotal: ${amount(invoice.totals.subtotal, symbol)}`, { size: 22 });
  push(`${invoice.paymentLabel}: ${amount(invoice.totals.taxTotal, symbol)}`, { size: 22 });
  push(`Discount: ${amount(invoice.totals.discount, symbol)}`, { size: 22 });
  push(`Grand Total: ${amount(invoice.totals.grandTotal, symbol)}`, { size: 24, bold: true });
  push(`Amount Due: ${amount(invoice.totals.amountDue, symbol)}`, { size: 24, bold: true });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754">
  <rect width="1240" height="1754" fill="#ffffff"/>
  <rect x="40" y="40" width="1160" height="1674" fill="none" stroke="#d1d5db" stroke-width="2"/>
  ${lines.join('\n  ')}
</svg>`;
};

const main = async () => {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const manifest = [];

  for (const invoice of INVOICES) {
    const target = path.join(OUT_DIR, invoice.fileName);
    const source = invoice.duplicateOf
      ? INVOICES.find((item) => item.key === invoice.duplicateOf)
      : invoice;
    const record = { ...source, fileName: invoice.fileName, key: invoice.key, duplicateOf: invoice.duplicateOf || null };

    if (invoice.kind === 'pdf') {
      await writePdf(source, target);
    } else {
      const svg = svgDocument(source);
      const image = sharp(Buffer.from(svg));
      if (invoice.kind === 'jpg') {
        await image
          .rotate(0.6, { background: '#ffffff' })
          .blur(0.4)
          .jpeg({ quality: 55 })
          .toFile(target);
      } else {
        await image.png({ compressionLevel: 6 }).toFile(target);
      }
    }

    const stat = await fs.stat(target);
    manifest.push({
      key: invoice.key,
      fileName: invoice.fileName,
      mimeType: invoice.kind === 'pdf' ? 'application/pdf' : invoice.kind === 'jpg' ? 'image/jpeg' : 'image/png',
      kind: invoice.kind,
      bytes: stat.size,
      description: invoice.description,
      duplicateOf: invoice.duplicateOf || null,
      expected: source.expected,
      totals: source.totals,
      items: source.items,
    });
    console.log(`created ${invoice.fileName} (${stat.size} bytes)`);
  }

  // Negative fixtures for upload validation
  await fs.writeFile(
    path.join(OUT_DIR, 'corrupted.pdf'),
    Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('this is not a valid pdf body'.repeat(20))])
  );
  await fs.writeFile(path.join(OUT_DIR, 'empty.pdf'), Buffer.alloc(0));
  await fs.writeFile(path.join(OUT_DIR, 'unsupported.txt'), 'This is a plain text file, not an invoice.');
  const oversized = Buffer.alloc(11 * 1024 * 1024, 0x41);
  Buffer.from('%PDF-1.4\n').copy(oversized, 0);
  await fs.writeFile(path.join(OUT_DIR, 'oversized.pdf'), oversized);

  await fs.writeFile(
    path.join(OUT_DIR, 'manifest.json'),
    `${JSON.stringify({ generatedAt: new Date().toISOString(), invoices: manifest }, null, 2)}\n`
  );

  console.log(`\nManifest written to ${path.join(OUT_DIR, 'manifest.json')}`);
};

main().catch((error) => {
  console.error('Fixture generation failed:', error);
  process.exitCode = 1;
});
