const TYPE_META = {
  ACCESS_S11: {
    label: 'Section 11 — Right to Access',
    shortLabel: '§11 Access',
    subjectPrefix: 'DPDP Act §11 Request: Summary & Information of Personal Data',
  },
  CORRECTION_ERASURE_S12: {
    label: 'Section 12 — Correction & Erasure',
    shortLabel: '§12 Erasure / Correction',
    subjectPrefix: 'DPDP Act §12 Request: Erasure / Correction of Personal Data',
  },
  GRIEVANCE_S13: {
    label: 'Section 13 — Grievance Redressal',
    shortLabel: '§13 Grievance',
    subjectPrefix: 'DPDP Act §13 Grievance Redressal Escalation',
  },
};

export function getRequestTypeMeta(type) {
  return TYPE_META[type] || TYPE_META.ACCESS_S11;
}

export function buildClientDraft({
  requestType,
  companyName,
  grievanceEmail,
  principalName,
  identifierHint,
  specificDetails,
}) {
  const meta = getRequestTypeMeta(requestType);
  const safeName = principalName?.trim() || '[Your Name]';
  const safeId = identifierHint?.trim() || '[Registered Phone / Account Reference]';
  const safeCompany = companyName?.trim() || '[Data Fiduciary Name]';
  const dateStr = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  let actionParagraph = '';
  if (requestType === 'ACCESS_S11') {
    actionParagraph =
      'Pursuant to Section 11 of the Digital Personal Data Protection Act, 2023 (DPDP Act), I request a summary of the personal data processed by your organization relating to me, the processing activities undertaken, and the identities of all Data Processors and third parties with whom such personal data has been shared.';
  } else if (requestType === 'CORRECTION_ERASURE_S12') {
    actionParagraph =
      'Pursuant to Section 12 of the Digital Personal Data Protection Act, 2023 (DPDP Act), I request the correction, completion, updating, or erasure of my personal data held by your organization (except where retention is strictly required by law), and confirmation that downstream Data Processors have been instructed accordingly.';
  } else {
    actionParagraph =
      'Pursuant to Section 13 of the Digital Personal Data Protection Act, 2023 (DPDP Act), I am raising a formal grievance regarding the handling of my personal data and/or an earlier data principal request. Please provide a prompt acknowledgment and substantive resolution.';
  }

  const extraBlock = specificDetails?.trim()
    ? `\nAdditional Context:\n${specificDetails.trim()}\n`
    : '';

  const body = [
    `Date: ${dateStr}`,
    `To: Grievance Officer / Data Protection Officer (${grievanceEmail || 'dpo'})`,
    `Organization: ${safeCompany}`,
    '',
    `Subject: ${meta.subjectPrefix}`,
    '',
    `Dear Grievance Officer,`,
    '',
    actionParagraph,
    '',
    `Data Principal Name: ${safeName}`,
    `Account / Contact Reference: ${safeId}`,
    extraBlock.trimEnd(),
    '',
    `Please acknowledge receipt of this request and respond within the statutory timelines under the DPDP Act and applicable rules.`,
    '',
    `Regards,`,
    safeName,
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  const mailtoUrl = `mailto:${encodeURIComponent(grievanceEmail || '')}?subject=${encodeURIComponent(
    meta.subjectPrefix
  )}&body=${encodeURIComponent(body)}`;

  return { subject: meta.subjectPrefix, body, mailtoUrl };
}