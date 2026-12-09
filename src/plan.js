/**
 * Life-plan dates derived from the form: the UK move, the end of the UK rental
 * period (house purchase), and the start of the owner's state pension. Pure.
 *
 * Schedule lines (drawdown and UK spending) can be anchored to one of these
 * dates instead of holding their own year and quarter, so moving the plan's
 * milestones moves the lines with them.
 */

/** Anchors a schedule line can use; 'custom' means the line's own year + quarter. */
export const ANCHORS = Object.freeze(['custom', 'ukMove', 'ukPurchase', 'statePension']);

/** UK spending groups, in life-plan order. */
export const SPENDING_PERIODS = Object.freeze(['pre', 'one', 'both']);

/** Strict numeric parse: blank or non-numeric text is NaN. */
export function strictNumber(value) {
  const text = String(value ?? '').trim();
  if (!text) return NaN;
  const number = Number(text);
  return Number.isFinite(number) ? number : NaN;
}

/**
 * Starts of the one-pension and both-pensions phases. The owner may have two
 * state-pension streams; the first one in payment counts as their pension.
 * Streams with a zero amount are not in payment. Missing amounts (older
 * snapshots) count as active so dates still define the phases.
 */
export function pensionPhaseDates({
  spUserFY, spUser2FY, spSpouseFY, spUser, spUser2, spSpouse,
}) {
  const active = (fy, amount) => Number.isFinite(fy) && (!Number.isFinite(amount) || amount > 0);
  const ownerStarts = [
    [spUserFY, spUser],
    [spUser2FY, spUser2],
  ].filter(([fy, amount]) => active(fy, amount)).map(([fy]) => fy);
  const ownerStart = ownerStarts.length ? Math.min(...ownerStarts) : NaN;
  const spouseStart = active(spSpouseFY, spSpouse) ? spSpouseFY : NaN;
  const partnerStarts = [ownerStart, spouseStart].filter(Number.isFinite);
  const onePension = partnerStarts.length ? Math.min(...partnerStarts) : NaN;
  const bothPensions = partnerStarts.length > 1 ? Math.max(...partnerStarts) : onePension;
  return { onePension, bothPensions };
}

/**
 * @param {{houseSaleFY:number, rentMonths:number, spUserFY:number, spUser2FY:number, spSpouseFY:number, spUser?:number, spUser2?:number, spSpouse?:number}} inputs
 * @returns {{ukMove:number, ukPurchase:number, statePension:number, onePension:number, bothPensions:number}}
 */
export function planDates({
  houseSaleFY, rentMonths, spUserFY, spUser2FY, spSpouseFY, spUser, spUser2, spSpouse,
}) {
  return {
    ukMove: houseSaleFY,
    ukPurchase: houseSaleFY + rentMonths / 12,
    statePension: spUserFY,
    ...pensionPhaseDates({ spUserFY, spUser2FY, spSpouseFY, spUser, spUser2, spSpouse }),
  };
}

/** Start of a raw schedule line ({anchor, year, quarter}) as a fractional year, or NaN. */
export function resolveLineStart(line, dates) {
  const anchor = line?.anchor || 'custom';
  if (anchor === 'custom') return strictNumber(line.year) + strictNumber(line.quarter);
  const value = dates?.[anchor];
  return typeof value === 'number' ? value : NaN;
}

/** Which UK spending group a line belongs in by its resolved start date. */
export function spendingPeriodForStart(startFY, dates) {
  const one = dates?.onePension;
  const both = dates?.bothPensions;
  if (Number.isFinite(startFY) && Number.isFinite(both) && startFY >= both - 1e-9) return 'both';
  if (Number.isFinite(startFY) && Number.isFinite(one) && startFY >= one - 1e-9) return 'one';
  return 'pre';
}
