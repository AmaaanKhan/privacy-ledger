import mongoose from 'mongoose';

const policySnapshotSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    contentHash: { type: String, required: true, index: true },
    cleanText: { type: String, required: true },
    fetchedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

policySnapshotSchema.index({ companyId: 1, fetchedAt: -1 });

export const PolicySnapshot = mongoose.model('PolicySnapshot', policySnapshotSchema);