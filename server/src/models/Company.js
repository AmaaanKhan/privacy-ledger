import mongoose from 'mongoose';

const companySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    category: {
      type: String,
      enum: ['Fintech', 'E-Commerce', 'Food & Quick Commerce', 'Telecom', 'EdTech', 'Other'],
      default: 'Other',
    },
    grievanceEmail: { type: String, required: true, trim: true, lowercase: true },
    privacyPolicyUrl: { type: String, trim: true, default: null },
    isCurated: { type: Boolean, default: false },
    lastCheckedAt: { type: Date, default: null },
    lastFetchStatus: {
      type: String,
      enum: ['PENDING', 'OK', 'FAILED'],
      default: 'PENDING',
    },
    lastFetchError: { type: String, default: null },
  },
  { timestamps: true }
);

export const Company = mongoose.model('Company', companySchema);