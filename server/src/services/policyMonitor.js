import crypto from 'crypto';
import * as cheerio from 'cheerio';
import * as Diff from 'diff';
import { Company } from '../models/Company.js';
import { PolicySnapshot } from '../models/PolicySnapshot.js';

const NOISY_SELECTORS = [
  'script',
  'style',
  'noscript',
  'svg',
  'header',
  'footer',
  'nav',
  'aside',
  '[role="navigation"]',
  '[role="banner"]',
  '[role="contentinfo"]',
];

export function extractCleanPolicyText(html) {
  const $ = cheerio.load(html);
  for (const sel of NOISY_SELECTORS) {
    $(sel).remove();
  }
  const rawText = $('main, article, .policy, #policy, body').first().text() || $.root().text();
  return rawText
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

export function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

export async function checkCompanyPolicy(company, { fetchFn = fetch } = {}) {
  const now = new Date();
  if (!company.privacyPolicyUrl) {
    return { companyId: company._id, name: company.name, status: 'SKIPPED_NO_URL' };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    const res = await fetchFn(company.privacyPolicyUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'PrivacyLedgerBot/1.0 (+https://github.com/AmaaanKhan/privacy-ledger)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    clearTimeout(timeout);

    if (!res.ok) {
      company.lastCheckedAt = now;
      company.lastFetchStatus = 'FAILED';
      company.lastFetchError = `HTTP ${res.status}`;
      await company.save();
      return { companyId: company._id, name: company.name, status: 'FAILED', error: `HTTP ${res.status}` };
    }

    const html = await res.text();
    const cleanText = extractCleanPolicyText(html);

    if (!cleanText || cleanText.length < 100) {
      company.lastCheckedAt = now;
      company.lastFetchStatus = 'FAILED';
      company.lastFetchError = 'Extracted policy text too short or JS-rendered only';
      await company.save();
      return { companyId: company._id, name: company.name, status: 'FAILED', error: company.lastFetchError };
    }

    const contentHash = sha256(cleanText);
    const latest = await PolicySnapshot.findOne({ companyId: company._id })
      .sort({ fetchedAt: -1 })
      .lean();

    company.lastCheckedAt = now;
    company.lastFetchStatus = 'OK';
    company.lastFetchError = null;
    await company.save();

    if (latest && latest.contentHash === contentHash) {
      return {
        companyId: company._id,
        name: company.name,
        status: 'UNCHANGED',
        contentHash,
      };
    }

    const snapshot = await PolicySnapshot.create({
      companyId: company._id,
      contentHash,
      cleanText,
      fetchedAt: now,
    });

    return {
      companyId: company._id,
      name: company.name,
      status: latest ? 'UPDATED' : 'INITIAL_SNAPSHOT',
      snapshotId: snapshot._id,
      contentHash,
    };
  } catch (err) {
    company.lastCheckedAt = now;
    company.lastFetchStatus = 'FAILED';
    company.lastFetchError = err?.name === 'AbortError' ? 'Request timed out' : err.message || 'Fetch error';
    await company.save();
    return {
      companyId: company._id,
      name: company.name,
      status: 'FAILED',
      error: company.lastFetchError,
    };
  }
}

export async function runCuratedPolicyRefresh() {
  const curated = await Company.find({ isCurated: true, privacyPolicyUrl: { $ne: null } });
  const results = [];
  for (const company of curated) {
    results.push(await checkCompanyPolicy(company));
  }
  return results;
}

export function buildLineDiff(olderText, newerText) {
  const parts = Diff.diffLines(olderText || '', newerText || '');
  return parts.map((part) => ({
    added: Boolean(part.added),
    removed: Boolean(part.removed),
    value: part.value,
  }));
}