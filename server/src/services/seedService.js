import { Company } from '../models/Company.js';
import { DataRequest } from '../models/DataRequest.js';
import { PolicySnapshot } from '../models/PolicySnapshot.js';
import { sha256 } from './policyMonitor.js';

const CURATED_COMPANIES = [
  {
    name: 'Razorpay',
    slug: 'razorpay',
    category: 'Fintech',
    grievanceEmail: 'dpo@razorpay.com',
    privacyPolicyUrl: 'https://razorpay.com/privacy/',
    isCurated: true,
  },
  {
    name: 'Swiggy',
    slug: 'swiggy',
    category: 'Food & Quick Commerce',
    grievanceEmail: 'grievance@swiggy.in',
    privacyPolicyUrl: 'https://www.swiggy.com/privacy-policy',
    isCurated: true,
  },
  {
    name: 'Flipkart',
    slug: 'flipkart',
    category: 'E-Commerce',
    grievanceEmail: 'grievance.officer@flipkart.com',
    privacyPolicyUrl: 'https://www.flipkart.com/pages/privacypolicy',
    isCurated: true,
  },
  {
    name: 'Airtel',
    slug: 'airtel',
    category: 'Telecom',
    grievanceEmail: 'nodal.officer@airtel.com',
    privacyPolicyUrl: 'https://www.airtel.in/privacy-policy',
    isCurated: true,
  },
];

async function ensureSamplePolicyDiff(swiggyDoc) {
  if (!swiggyDoc) return;
  const count = await PolicySnapshot.countDocuments({ companyId: swiggyDoc._id });
  if (count > 0) return;

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;

  const olderText = [
    '1. Information We Collect',
    'We collect name, delivery address, phone number, and order history to fulfill food and grocery orders.',
    '2. Data Sharing & Third Parties',
    'We share delivery coordinates with restaurant partners and delivery executives strictly for order fulfillment.',
    '3. Data Retention',
    'Order records are retained for 3 years for tax and accounting compliance.',
    '4. Grievance Redressal',
    'Contact grievance@swiggy.in for access or erasure inquiries.',
  ].join('\n');

  const newerText = [
    '1. Information We Collect',
    'We collect name, delivery address, phone number, device identifiers, and order history to fulfill food and quick-commerce orders.',
    '2. Data Sharing & Third Parties',
    'We share delivery coordinates with restaurant partners and delivery executives strictly for order fulfillment.',
    'We may share aggregated analytics with lending and co-branded credit partners upon explicit consent.',
    '3. Data Retention',
    'Order and financial transaction records are retained for up to 5 years under applicable Indian statutory mandates.',
    '4. Grievance Redressal (DPDP Act 2023)',
    'Data Principals may submit Section 11 access or Section 12 erasure requests to grievance@swiggy.in.',
  ].join('\n');

  await PolicySnapshot.insertMany([
    {
      companyId: swiggyDoc._id,
      contentHash: sha256(olderText),
      cleanText: olderText,
      fetchedAt: new Date(now - 14 * day),
    },
    {
      companyId: swiggyDoc._id,
      contentHash: sha256(newerText),
      cleanText: newerText,
      fetchedAt: new Date(now - 2 * day),
    },
  ]);

  swiggyDoc.lastCheckedAt = new Date(now - 2 * day);
  swiggyDoc.lastFetchStatus = 'OK';
  await swiggyDoc.save();
}

export async function ensureCuratedCompanies() {
  for (const item of CURATED_COMPANIES) {
    await Company.updateOne(
      { slug: item.slug },
      { $setOnInsert: item },
      { upsert: true }
    );
  }
  const companies = await Company.find({ isCurated: true }).sort({ name: 1 });
  const swiggy = companies.find((c) => c.slug === 'swiggy');
  await ensureSamplePolicyDiff(swiggy);
  return companies;
}

export async function seedDemoRequestsForUser(userId) {
  await DataRequest.deleteMany({ userId });

  const companies = await ensureCuratedCompanies();
  const bySlug = Object.fromEntries(companies.map((c) => [c.slug, c]));
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;

  const sampleRequests = [
    {
      userId,
      companyId: bySlug.swiggy?._id || null,
      requestType: 'CORRECTION_ERASURE_S12',
      status: 'SENT',
      sentAt: new Date(now - 5 * day),
      statusHistory: [
        { status: 'DRAFTED', timestamp: new Date(now - 5 * day - 3600000), note: 'Draft generated client-side' },
        { status: 'SENT', timestamp: new Date(now - 5 * day), note: 'Sent via user email client' },
      ],
    },
    {
      userId,
      companyId: bySlug.flipkart?._id || null,
      requestType: 'ACCESS_S11',
      status: 'SENT',
      sentAt: new Date(now - 92 * day),
      statusHistory: [
        { status: 'DRAFTED', timestamp: new Date(now - 92 * day - 1800000), note: 'Draft generated client-side' },
        { status: 'SENT', timestamp: new Date(now - 92 * day), note: 'No response within statutory windows' },
      ],
    },
    {
      userId,
      companyId: bySlug.razorpay?._id || null,
      requestType: 'GRIEVANCE_S13',
      status: 'ACKNOWLEDGED',
      sentAt: new Date(now - 2 * day),
      acknowledgedAt: new Date(now - 1 * day),
      statusHistory: [
        { status: 'DRAFTED', timestamp: new Date(now - 2 * day - 900000), note: 'Draft generated client-side' },
        { status: 'SENT', timestamp: new Date(now - 2 * day), note: 'Dispatched to DPO' },
        { status: 'ACKNOWLEDGED', timestamp: new Date(now - 1 * day), note: 'Ticket ID logged by user' },
      ],
    },
  ];

  await DataRequest.insertMany(sampleRequests);
}