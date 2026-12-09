/**
 * UK spending periods: rendering and state management.
 *
 * Lines are grouped into Pre-Pension, One Pension and Both Pensions. Each line
 * holds raw UI values ({period, anchor, year, quarter, amount, currency}).
 * From its start, a line's annual amount replaces the spending figure until
 * the next line starts. Before the first line the NL spending figure applies.
 *
 * Every row ends with a "+" that adds another row to the same group, directly
 * below it. A group with no rows shows a single add button instead.
 */

import { buildLineStart, buildMoney, buildAdd, buildDelete } from './listControls.js';
import { formatMoney } from './utils.js';
import { resolveLineStart, SPENDING_PERIODS } from './plan.js';

export { SPENDING_PERIODS };

export const SPENDING_PERIOD_LABELS = Object.freeze({
  pre: 'Pre-Pension',
  one: 'One Pension',
  both: 'Both Pensions',
});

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
  listEl.replaceChildren();
  const label = SPENDING_PERIOD_LABELS[period] || 'UK spending';
  let n = 0;
  lines.forEach((line, i) => {
    if ((line.period || 'pre') !== period) return;
    n += 1;
    const row = document.createElement('div');
    row.className = 'spending-row';
    const offered = SPENDING_PERIOD_ANCHORS[period] || ['custom'];
    const anchors = offered.includes(line.anchor) ? offered : [line.anchor, ...offered];
    const start = buildLineStart(line, {
      ids: {
        anchor: spendingControlId(i, 'anchor'),
        year: spendingControlId(i, 'year'),
        quarter: spendingControlId(i, 'quarter'),
      },
      label: `${label} expense period ${n}`,
      anchors,
      getDates,
    });
    const amount = buildMoney({
      id: spendingControlId(i, 'amount'),
      label: `${label} expense period ${n} amount per year`,
      value: String(line.amount).replace(/,/g, ''),
      currency: line.currency,
      nonNegative: true,
      onAmount: value => { line.amount = Number.isFinite(value) ? formatMoney(value) : ''; },
      onCurrency: cur => { line.currency = cur; },
    });
    const del = buildDelete(`Delete ${label} expense period ${n}`, () => {
      lines.splice(i, 1);
      onChanged();
    });
    const add = buildAdd(`Add an expense period after ${label} expense period ${n}`, () => onAdd(period, i));
    row.append(start, amount, del, add);
    listEl.appendChild(row);
  });

  if (n === 0) {
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'btn-sm';
    add.textContent = '\uFF0B Add expense period';
    add.setAttribute('aria-label', `Add ${label} expense period`);
    add.addEventListener('click', () => onAdd(period, -1));
    listEl.appendChild(add);
  }
}

/** Start of the group after this one, or Infinity for the last group. */
function phaseEnd(period, dates) {
  const end = period === 'pre' ? dates?.onePension : period === 'one' ? dates?.bothPensions : NaN;
  return Number.isFinite(end) ? end : Infinity;
}

function hasStartAt(lines, dates, fy) {
  const key = Math.round(fy * 4);
  return lines.some(line => {
    const start = resolveLineStart(line, dates);
    return Number.isFinite(start) && Math.round(start * 4) === key;
  });
}

/** First quarter at or after `from` that no line starts in, stopping at `limit`. */
function freeStart(lines, dates, from, limit) {
  let candidate = from;
  while (candidate < limit - 1e-9 && hasStartAt(lines, dates, candidate)) candidate += 0.25;
  return candidate;
}

function datedLine(period, fy, template) {
  const year = Math.floor(fy);
  return {
    period,
    anchor: 'custom',
    year: String(year),
    quarter: String(Math.round((fy - year) * 4) / 4),
    amount: template.amount,
    currency: template.currency,
  };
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
    if (lines.some(line => (line.period || 'pre') === period)) continue;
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
 * Add a line to one group. After a given row it starts a year after that row
 * (or the next free quarter when a year would leave the group), copying its
 * amount, and is inserted directly below it. With no row to follow, it copies
 * the group's latest line, or starts at the group's own start when empty.
 * @param {number} [afterIndex] - Index in `lines` of the row whose "+" was used
 */
export function addSpending(lines, onChanged, dates, period = 'pre', afterIndex = -1) {
  const limit = phaseEnd(period, dates);
  const follows = afterIndex >= 0 && lines[afterIndex] && (lines[afterIndex].period || 'pre') === period;

  let template = null;
  let base = NaN;
  let insertAt = lines.length;
  if (follows) {
    template = lines[afterIndex];
    base = resolveLineStart(template, dates);
    insertAt = afterIndex + 1;
  } else {
    const dated = lines
      .filter(line => (line.period || 'pre') === period)
      .map(line => ({ line, fy: resolveLineStart(line, dates) }))
      .filter(entry => Number.isFinite(entry.fy));
    if (dated.length > 0) {
      const latest = dated.reduce((a, b) => (b.fy > a.fy ? b : a));
      template = latest.line;
      base = latest.fy;
    }
  }

  let line;
  if (template && Number.isFinite(base)) {
    const next = base + 1 >= limit - 1e-9 ? base + 0.25 : base + 1;
    line = datedLine(period, freeStart(lines, dates, next, limit), template);
  } else {
    // Nothing to follow: start where the group starts, and copy the amount of
    // the row it follows (or the last row) so the plan's spending is unchanged.
    const source = template || lines[lines.length - 1];
    line = {
      period,
      anchor: SPENDING_PERIOD_ANCHORS[period]?.[0] || 'custom',
      year: '',
      quarter: '0',
      amount: source?.amount ?? '40,000',
      currency: source?.currency ?? 'GBP',
    };
    const start = resolveLineStart(line, dates);
    if (Number.isFinite(start)) {
      const free = freeStart(lines, dates, start, limit);
      if (Math.abs(free - start) > 1e-9) line = datedLine(period, free, line);
    }
  }
  lines.splice(insertAt, 0, line);
  onChanged();
}
