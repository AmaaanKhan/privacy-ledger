import mongoose from 'mongoose';

const statusHistorySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ['DRAFTED', 'SENT', 'ACKNOWLEDGED', 'RESOLVED', 'ESCALATED_DPB'],
      required: true,
    },
    timestamp: { type: Date, default: Date.now },
    note: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { _id: false }
);

const dataRequestSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', default: null },
    customCompanyName: { type: String, trim: true, maxlength: 120, default: '' },
    customGrievanceEmail: { type: String, trim: true, lowercase: true, maxlength: 160, default: '' },
    requestType: {
      type: String,
      enum: ['ACCESS_S11', 'CORRECTION_ERASURE_S12', 'GRIEVANCE_S13'],
      required: true,
    },
    status: {
      type: String,
      enum: ['DRAFTED', 'SENT', 'ACKNOWLEDGED', 'RESOLVED', 'ESCALATED_DPB'],
      default: 'DRAFTED',
    },
    sentAt: { type: Date, default: null },
    acknowledgedAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    statusHistory: { type: [statusHistorySchema], default: [] },
  },
  { timestamps: true }
);

export const DataRequest = mongoose.model('DataRequest', dataRequestSchema);