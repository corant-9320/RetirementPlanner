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

/** Strict numeric parse: blank or non-numeric text is NaN. */
export function strictNumber(value) {
  const text = String(value ?? '').trim();
  if (!text) return NaN;
  const number = Number(text);
  return Number.isFinite(number) ? number : NaN;
}

/**
 * @param {{houseSaleFY:number, rentMonths:number, spUserFY:number}} inputs
 * @returns {{ukMove:number, ukPurchase:number, statePension:number}}
 */
export function planDates({ houseSaleFY, rentMonths, spUserFY }) {
  return {
    ukMove: houseSaleFY,
    ukPurchase: houseSaleFY + rentMonths / 12,
    statePension: spUserFY,
  };
}

/** Start of a raw schedule line ({anchor, year, quarter}) as a fractional year, or NaN. */
export function resolveLineStart(line, dates) {
  const anchor = line?.anchor || 'custom';
  if (anchor === 'custom') return strictNumber(line.year) + strictNumber(line.quarter);
  const value = dates?.[anchor];
  return typeof value === 'number' ? value : NaN;
}
