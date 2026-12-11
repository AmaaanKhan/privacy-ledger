import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { DataRequest } from '../models/DataRequest.js';
import { Company } from '../models/Company.js';
import { requireAuth } from '../middleware/auth.js';
import { evaluateDeadlines } from '../services/deadlineEngine.js';

const router = express.Router();
router.use(requireAuth);

const createRequestSchema = z.object({
  companyId: z.string().optional().nullable(),
  customCompanyName: z.string().trim().max(120).optional(),
  customGrievanceEmail: z.string().trim().email().optional().or(z.literal('')),
  requestType: z.enum(['ACCESS_S11', 'CORRECTION_ERASURE_S12', 'GRIEVANCE_S13']),
  markSentNow: z.boolean().optional(),
});

const statusUpdateSchema = z.object({
  status: z.enum(['DRAFTED', 'SENT', 'ACKNOWLEDGED', 'RESOLVED', 'ESCALATED_DPB']),
  note: z.string().trim().max(300).optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const docs = await DataRequest.find({ userId: req.user.id })
      .populate('companyId', 'name slug category grievanceEmail privacyPolicyUrl isCurated')
      .sort({ updatedAt: -1 });

    const enriched = docs.map((d) => evaluateDeadlines(d));
    return res.json({ requests: enriched });
  } catch (err) {
    return next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = createRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { companyId, customCompanyName, customGrievanceEmail, requestType, markSentNow } = parsed.data;
    let resolvedCompanyId = null;

    if (companyId) {
      if (!mongoose.isValidObjectId(companyId)) {
        return res.status(400).json({ error: 'Invalid companyId' });
      }
      const company = await Company.findById(companyId);
      if (!company) {
        return res.status(404).json({ error: 'Company not found' });
      }
      resolvedCompanyId = company._id;
    } else if (!customCompanyName || !customGrievanceEmail) {
      return res.status(400).json({
        error: 'Provide either a directory companyId or customCompanyName + customGrievanceEmail',
      });
    }

    const now = new Date();
    const initialStatus = markSentNow ? 'SENT' : 'DRAFTED';
    const history = [{ status: 'DRAFTED', timestamp: now, note: 'Draft prepared client-side' }];
    if (markSentNow) {
      history.push({ status: 'SENT', timestamp: now, note: 'Marked sent upon dispatch' });
    }

    const created = await DataRequest.create({
      userId: req.user.id,
      companyId: resolvedCompanyId,
      customCompanyName: resolvedCompanyId ? '' : customCompanyName,
      customGrievanceEmail: resolvedCompanyId ? '' : customGrievanceEmail,
      requestType,
      status: initialStatus,
      sentAt: markSentNow ? now : null,
      statusHistory: history,
    });

    await created.populate('companyId', 'name slug category grievanceEmail privacyPolicyUrl isCurated');
    return res.status(201).json({ request: evaluateDeadlines(created) });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/status', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid request ID' });
    }
    const parsed = statusUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const doc = await DataRequest.findOne({ _id: req.params.id, userId: req.user.id });
    if (!doc) {
      return res.status(404).json({ error: 'Request not found' });
    }

    const { status, note } = parsed.data;
    const now = new Date();

    if (status === 'SENT' && !doc.sentAt) {
      doc.sentAt = now;
    }
    if (status === 'ACKNOWLEDGED' && !doc.acknowledgedAt) {
      doc.acknowledgedAt = now;
    }
    if (status === 'RESOLVED' && !doc.resolvedAt) {
      doc.resolvedAt = now;
    }

    doc.status = status;
    doc.statusHistory.push({ status, timestamp: now, note: note || '' });
    await doc.save();

    await doc.populate('companyId', 'name slug category grievanceEmail privacyPolicyUrl isCurated');
    return res.json({ request: evaluateDeadlines(doc) });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid request ID' });
    }
    const deleted = await DataRequest.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
    if (!deleted) {
      return res.status(404).json({ error: 'Request not found' });
    }
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

export default router;