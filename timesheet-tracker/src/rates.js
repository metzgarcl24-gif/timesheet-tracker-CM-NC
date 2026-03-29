/*
  MDI OT Rules:
  ─────────────
  Standard week = 40 hours
  OT compensation = 50% of billable rate per OT hour
  Example: $115/hr billable → $57.50/hr for every hour over 40
*/

const STANDARD_HOURS = 40;
const OT_MULTIPLIER = 0.5;

// Calculate OT for a week given project hours and rates
export function calculateWeeklyOT(projectHours, ratesMap) {
  // projectHours: { 'P8784-01': 45.25, '--': 0.75 }
  // ratesMap:     { 'P8784-01': 115 }

  const totalHours = Object.values(projectHours).reduce((s, h) => s + h, 0);
  const otHours = Math.max(0, totalHours - STANDARD_HOURS);

  const projects = Object.entries(projectHours).map(([pn, hrs]) => {
    const rate = ratesMap[pn] || 0;
    const otRate = rate * OT_MULTIPLIER;
    // Distribute OT proportionally
    const pctOfTotal = totalHours > 0 ? hrs / totalHours : 0;
    const projOTHours = round2(otHours * pctOfTotal);
    return {
      projectNum: pn,
      hours: hrs,
      otHours: projOTHours,
      billableRate: rate,
      otRate,
      otPay: round2(projOTHours * otRate),
    };
  });

  return {
    totalHours,
    standardHours: Math.min(totalHours, STANDARD_HOURS),
    otHours,
    projects,
    totalOTPay: round2(projects.reduce((s, p) => s + p.otPay, 0)),
  };
}

export function fmt$(n) {
  return '$' + n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
