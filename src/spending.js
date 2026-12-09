/**
 * UK spending lines: defaults, rendering and loading starter rows.
 *
 * Lines are grouped into Pre-Pension, One Pension and Both Pensions (see
 * phasedList.js for the shared grouping, numbering and add behaviour). Each
 * line holds raw UI values ({period, anchor, year, quarter, amount, currency}).
 * From its start, a line's annual amount replaces the spending figure until
 * the next line starts. Before the first line the NL spending figure applies.
 */
import { buildMoney } from './listControls.js';
import { formatMoney } from './utils.js';
import { resolveLineStart, SPENDING_PERIODS } from './plan.js';
import { PHASE_LABELS, phaseOf, hasStartAt, addPhasedLine, renderPhasedLines } from './phasedList.js';

export { SPENDING_PERIODS };
export const SPENDING_PERIOD_LABELS = PHASE_LABELS;

/** Anchors offered in each group; an existing line's anchor is always kept. */
export const SPENDING_PERIOD_ANCHORS = Object.freeze({
  pre: Object.freeze(['ukMove', 'ukPurchase', 'custom']),
  one: Object.freeze(['onePension', 'custom']),
  both: Object.freeze(['bothPensions', 'custom']),
});

/** Lines a new form starts with: one per group, starting when that group does. */
export function defaultSpendingLines() {
  return SPENDING_PERIODS.map(period => ({
    period,
    anchor: SPENDING_PERIOD_ANCHORS[period][0],
    year: '',
    quarter: '0',
    amount: '40,000',
    currency: 'GBP',
  }));
}

export function spendingControlId(index, part) {
  return `spending-${part}-${index}`;
}

/**
 * @param {HTMLElement} listEl
 * @param {Array} lines - Mutable raw spending lines (all periods)
 * @param {{period:string, onChanged:Function, onAdd:Function, getDates:Function}} handlers
 *   onAdd(period, index) adds a row after the line at index (-1 for an empty group)
 */
export function renderSpending(listEl, lines, { period, onChanged, onAdd, getDates }) {
  renderPhasedLines(listEl, lines, {
    period,
    noun: 'expense period',
    rowClass: 'spending-row',
    anchors: SPENDING_PERIOD_ANCHORS,
    idFor: spendingControlId,
    getDates,
    onChanged,
    onAdd,
    buildValue: (line, i, name) => buildMoney({
      id: spendingControlId(i, 'amount'),
      label: `${name} amount per year`,
      value: String(line.amount).replace(/,/g, ''),
      currency: line.currency,
      nonNegative: true,
      onAmount: value => { line.amount = Number.isFinite(value) ? formatMoney(value) : ''; },
      onCurrency: cur => { line.currency = cur; },
    }),
  });
}

/**
 * Give every empty group a starter row when a saved scenario is loaded, so
 * each group has a row to add from. A starter row starts when its group does
 * and copies the amount already in force then (the latest earlier row, else
 * the NL figure), so the simulated spending does not change. A group is left
 * empty when its start is before the UK move (a UK row may not start then),
 * is unknown, or shares a quarter with an existing row.
 * @param {{amount:string, currency:string}} [nl] - NL spending as entered
 * @returns {number} Number of rows added
 */
export function ensureSpendingStages(lines, dates, nl) {
  const moveFY = dates?.ukMove;
  const starts = { pre: dates?.ukMove, one: dates?.onePension, both: dates?.bothPensions };
  let added = 0;
  for (const period of SPENDING_PERIODS) {
    if (lines.some(line => phaseOf(line) === period)) continue;
    const start = starts[period];
    if (!Number.isFinite(start) || !Number.isFinite(moveFY) || start < moveFY - 1e-9) continue;
    if (hasStartAt(lines, dates, start)) continue;
    let source = null;
    let best = -Infinity;
    for (const line of lines) {
      const fy = resolveLineStart(line, dates);
      if (Number.isFinite(fy) && fy <= start + 1e-9 && fy >= best) { best = fy; source = line; }
    }
    const inForce = source || nl;
    if (!inForce || String(inForce.amount ?? '').trim() === '') continue;
    lines.push({
      period,
      anchor: SPENDING_PERIOD_ANCHORS[period][0],
      year: '',
      quarter: '0',
      amount: String(inForce.amount),
      currency: inForce.currency === 'EUR' ? 'EUR' : 'GBP',
    });
    added += 1;
  }
  return added;
}

/**
 * Add a line to one group (see addPhasedLine), copying the amount and
 * currency of the row it follows.
 * @param {number} [afterIndex] - Index in `lines` of the row whose "+" was used
 */
export function addSpending(lines, onChanged, dates, period = 'pre', afterIndex = -1) {
  addPhasedLine(lines, {
    period,
    afterIndex,
    dates,
    anchors: SPENDING_PERIOD_ANCHORS,
    copyValues: source => ({ amount: source?.amount ?? '40,000', currency: source?.currency ?? 'GBP' }),
  });
  onChanged();
}
