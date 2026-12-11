import crypto from 'crypto';
import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User.js';
import { DataRequest } from '../models/DataRequest.js';
import { clearAuthCookie, requireAuth, signAuthCookie } from '../middleware/auth.js';
import { seedDemoRequestsForUser } from '../services/seedService.js';

const router = express.Router();

const credsSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(32)
    .regex(/^[a-z0-9_]+$/, 'Use lowercase letters, numbers, or underscores'),
  password: z.string().min(8).max(128),
});

router.post('/register', async (req, res, next) => {
  try {
    const parsed = credsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }
    const { username, password } = parsed.data;

    const existing = await User.findOne({ username });
    if (existing) {
      return res.status(409).json({ error: 'Username already taken' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ username, passwordHash, isDemo: false });

    signAuthCookie(res, { userId: user._id.toString(), username: user.username, isDemo: false });
    return res.status(201).json({
      user: { id: user._id, username: user.username, isDemo: false },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const parsed = credsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid username or password format' });
    }
    const { username, password } = parsed.data;

    const user = await User.findOne({ username });
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    signAuthCookie(res, { userId: user._id.toString(), username: user.username, isDemo: user.isDemo });
    return res.json({
      user: { id: user._id, username: user.username, isDemo: user.isDemo },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/demo', async (req, res, next) => {
  try {
    const suffix = crypto.randomBytes(3).toString('hex');
    const username = `demo_${suffix}`;
    const randomPass = crypto.randomBytes(16).toString('hex');
    const passwordHash = await bcrypt.hash(randomPass, 10);

    const demoUser = await User.create({ username, passwordHash, isDemo: true });
    await seedDemoRequestsForUser(demoUser._id);

    signAuthCookie(res, {
      userId: demoUser._id.toString(),
      username: demoUser.username,
      isDemo: true,
    });

    return res.status(201).json({
      user: { id: demoUser._id, username: demoUser.username, isDemo: true },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', (req, res) => {
  clearAuthCookie(res);
  return res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

router.get('/export', requireAuth, async (req, res, next) => {
  try {
    const [user, requests] = await Promise.all([
      User.findById(req.user.id).select('username isDemo createdAt').lean(),
      DataRequest.find({ userId: req.user.id }).lean(),
    ]);
    return res.json({
      exportedAt: new Date().toISOString(),
      account: user,
      requests,
    });
  } catch (err) {
    return next(err);
  }
});

router.delete('/account', requireAuth, async (req, res, next) => {
  try {
    await Promise.all([
      DataRequest.deleteMany({ userId: req.user.id }),
      User.findByIdAndDelete(req.user.id),
    ]);
    clearAuthCookie(res);
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

export default router;