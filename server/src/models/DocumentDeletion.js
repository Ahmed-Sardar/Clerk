import mongoose from 'mongoose';

// Created in the invoice deletion transaction. Retried until file cleanup succeeds.
const schema = new mongoose.Schema({
  storageKey: { type: String, required: true, select: false },
}, { timestamps: true });

export const DocumentDeletion = mongoose.models.DocumentDeletion || mongoose.model('DocumentDeletion', schema);
