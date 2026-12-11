import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Company } from '../models/Company.js';
import { PolicySnapshot } from '../models/PolicySnapshot.js';
import { requireAuth } from '../middleware/auth.js';
import { buildLineDiff, runCuratedPolicyRefresh } from '../services/policyMonitor.js';

const router = express.Router();

const addCompanySchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z
    .enum(['Fintech', 'E-Commerce', 'Food & Quick Commerce', 'Telecom', 'EdTech', 'Other'])
    .optional(),
  grievanceEmail: z.string().trim().email(),
  privacyPolicyUrl: z.string().trim().url().optional().or(z.literal('')),
});

function toSlug(name) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base || 'company'}-${suffix}`;
}

router.get('/companies', requireAuth, async (req, res, next) => {
  try {
    const companies = await Company.find({}).sort({ isCurated: -1, name: 1 }).lean();
    const companyIds = companies.map((c) => c._id);

    const latestSnapshots = await PolicySnapshot.aggregate([
      { $match: { companyId: { $in: companyIds } } },
      { $sort: { fetchedAt: -1 } },
      {
        $group: {
          _id: '$companyId',
          latestSnapshotId: { $first: '$_id' },
          contentHash: { $first: '$contentHash' },
          fetchedAt: { $first: '$fetchedAt' },
          snapshotCount: { $sum: 1 },
        },
      },
    ]);

    const snapMap = Object.fromEntries(latestSnapshots.map((s) => [s._id.toString(), s]));

    const enriched = companies.map((c) => {
      const snap = snapMap[c._id.toString()];
      return {
        ...c,
        policyMeta: snap
          ? {
              latestSnapshotId: snap.latestSnapshotId,
              contentHash: snap.contentHash,
              fetchedAt: snap.fetchedAt,
              snapshotCount: snap.snapshotCount,
            }
          : null,
      };
    });

    return res.json({ companies: enriched });
  } catch (err) {
    return next(err);
  }
});

router.post('/companies', requireAuth, async (req, res, next) => {
  try {
    const parsed = addCompanySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { name, category, grievanceEmail, privacyPolicyUrl } = parsed.data;
    const company = await Company.create({
      name,
      slug: toSlug(name),
      category: category || 'Other',
      grievanceEmail,
      privacyPolicyUrl: privacyPolicyUrl || null,
      isCurated: false,
    });

    return res.status(201).json({ company });
  } catch (err) {
    return next(err);
  }
});

router.get('/:companyId/history', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.companyId)) {
      return res.status(400).json({ error: 'Invalid company ID' });
    }

    const company = await Company.findById(req.params.companyId).lean();
    if (!company) {
      return res.status(404).json({ error: 'Company not found' });
    }

    const snapshots = await PolicySnapshot.find({ companyId: company._id })
      .sort({ fetchedAt: -1 })
      .limit(10)
      .lean();

    const diffs = [];
    for (let i = 0; i < snapshots.length - 1; i += 1) {
      const newer = snapshots[i];
      const older = snapshots[i + 1];
      diffs.push({
        fromSnapshotId: older._id,
        toSnapshotId: newer._id,
        fromDate: older.fetchedAt,
        toDate: newer.fetchedAt,
        fromHash: older.contentHash,
        toHash: newer.contentHash,
        changes: buildLineDiff(older.cleanText, newer.cleanText),
      });
    }

    return res.json({
      company,
      snapshots,
      diffs,
    });
  } catch (err) {
    return next(err);
  }
});

// Secret-protected endpoint for GitHub Actions scheduled refresh
router.post('/refresh', async (req, res, next) => {
  try {
    const secret = req.get('x-cron-secret');
    if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
      return res.status(401).json({ error: 'Unauthorized cron trigger' });
    }

    const results = await runCuratedPolicyRefresh();
    return res.json({
      refreshedAt: new Date().toISOString(),
      results,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;