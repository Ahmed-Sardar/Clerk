import mongoose from 'mongoose';
const schema = new mongoose.Schema({ _id: String, revision: { type: Number, default: 0 } });
export const InvoiceIdentityLock = mongoose.models.InvoiceIdentityLock || mongoose.model('InvoiceIdentityLock', schema);
