/**
 * Ad hoc repeating costs: frequencies and expansion into dated one-off costs.
 * Pure; shared by form reading, the simulation and the results tooltip.
 */

/** Frequency key → label and step in quarters. 'yearly' is the default. */
export const REPEAT_FREQUENCIES = Object.freeze([
  Object.freeze({ key: 'quarterly', label: 'Quarterly', everyQuarters: 1 }),
  Object.freeze({ key: 'half-yearly', label: 'Half-yearly', everyQuarters: 2 }),
  Object.freeze({ key: 'yearly', label: 'Yearly', everyQuarters: 4 }),
  Object.freeze({ key: 'two-yearly', label: 'Every 2 years', everyQuarters: 8 }),
]);

export const DEFAULT_REPEAT_FREQUENCY = 'yearly';

export const REPEAT_FREQUENCY_KEYS = Object.freeze(REPEAT_FREQUENCIES.map(f => f.key));

/** Step in quarters for a frequency key (NaN for an unknown key). */
export function everyQuartersFor(key) {
  const found = REPEAT_FREQUENCIES.find(f => f.key === key);
  return found ? found.everyQuarters : NaN;
}

/**
 * Expand domain repeating costs ({startFY, endFY, everyQuarters, amount,
 * description, currency}; positive amount) into signed one-off events. The
 * first occurrence is at the start and the last is the latest one on or
 * before the end, so both dates are inclusive. Occurrences after untilFY
 * are dropped. Lines with unusable dates or steps produce nothing; validation
 * reports them.
 */
export function expandRepeatingCosts(lines, untilFY = Infinity) {
  const events = [];
  (lines || []).forEach(line => {
    const { startFY, endFY, everyQuarters } = line || {};
    if (!Number.isFinite(startFY) || !Number.isFinite(endFY)) return;
    if (!Number.isInteger(everyQuarters) || everyQuarters < 1) return;
    const startQ = Math.round(startFY * 4);
    const lastQ = Math.min(Math.round(endFY * 4), Number.isFinite(untilFY) ? Math.floor(untilFY * 4 + 1e-9) : Infinity);
    for (let q = startQ; q <= lastQ; q += everyQuarters) {
      events.push({
        fractYear: q / 4,
        amount: -Math.abs(line.amount),
        description: line.description || 'Repeating cost',
        currency: line.currency === 'EUR' ? 'EUR' : 'GBP',
      });
    }
  });
  return events;
}
