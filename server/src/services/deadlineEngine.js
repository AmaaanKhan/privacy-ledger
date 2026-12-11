const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function addWorkingDays(startDate, workingDays) {
  const result = new Date(startDate);
  let added = 0;
  while (added < workingDays) {
    result.setUTCDate(result.getUTCDate() + 1);
    const day = result.getUTCDay(); // 0 = Sun, 6 = Sat
    if (day !== 0 && day !== 6) {
      added += 1;
    }
  }
  return result;
}

export function evaluateDeadlines(requestDoc, now = new Date()) {
  const req = requestDoc.toObject ? requestDoc.toObject() : requestDoc;

  if (!req.sentAt || req.status === 'DRAFTED') {
    return {
      ...req,
      deadlines: {
        ackDueAt: null,
        resolutionDueAt: null,
        dpbEscalationAt: null,
        flags: {
          ackOverdue: false,
          resolutionOverdue: false,
          dpbEscalationReady: false,
        },
      },
    };
  }

  const sentDate = new Date(req.sentAt);
  const ackDueAt = new Date(sentDate.getTime() + 72 * HOUR_MS);
  const resolutionDueAt = addWorkingDays(sentDate, 7);
  const dpbEscalationAt = new Date(sentDate.getTime() + 90 * DAY_MS);

  const isClosed = req.status === 'RESOLVED' || req.status === 'ESCALATED_DPB';
  const effectiveTime = isClosed && req.resolvedAt ? new Date(req.resolvedAt) : now;

  const ackOverdue = !req.acknowledgedAt && effectiveTime > ackDueAt;
  const resolutionOverdue = req.status !== 'RESOLVED' && effectiveTime > resolutionDueAt;
  const dpbEscalationReady = req.status !== 'RESOLVED' && effectiveTime >= dpbEscalationAt;

  return {
    ...req,
    deadlines: {
      ackDueAt,
      resolutionDueAt,
      dpbEscalationAt,
      flags: {
        ackOverdue,
        resolutionOverdue,
        dpbEscalationReady,
      },
    },
  };
}