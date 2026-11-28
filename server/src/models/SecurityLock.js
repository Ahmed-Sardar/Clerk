import mongoose from 'mongoose';
const schema = new mongoose.Schema({ _id: String, revision: { type: Number, default: 0 } });
export const SecurityLock = mongoose.models.SecurityLock || mongoose.model('SecurityLock', schema);
export const lockAdminChanges = async () => {
  try {
    await SecurityLock.updateOne({ _id: 'admin-governance' }, { $inc: { revision: 1 } }, { upsert: true });
  } catch (error) {
    if (error.code === 11000) error.retryTransaction = true;
    throw error;
  }
};
