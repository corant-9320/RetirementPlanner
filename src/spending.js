/**
 * UK spending periods: rendering and state management.
 *
 * Lines are grouped into Pre-Pension, One Pension and Both Pensions. Each line
 * holds raw UI values ({period, anchor, year, quarter, amount, currency}).
 * From its start, a line's annual amount replaces the spending figure until
 * the next line starts. Before the first line the NL spending figure applies.
 */

import { buildLineStart, buildMoney, buildDelete } from './listControls.js';
import { formatMoney } from './utils.js';
import { resolveLineStart, spendingPeriodForStart, SPENDING_PERIODS } from './plan.js';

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

/**
 * Lines a new form starts with: renting after the move, then owning after the
 * purchase. With plan dates, each line is placed in its pension phase.
 */
export function defaultSpendingLines(dates) {
  const lines = [
    { period: 'pre', anchor: 'ukMove', year: '', quarter: '0', amount: '40,000', currency: 'GBP' },
    { period: 'pre', anchor: 'ukPurchase', year: '', quarter: '0', amount: '40,000', currency: 'GBP' },
  ];
  if (!dates) return lines;
  return lines.map(line => ({
    ...line,
    period: spendingPeriodForStart(resolveLineStart(line, dates), dates),
  }));
}

export function spendingControlId(index, part) {
  return `spending-${part}-${index}`;
}

function firstAnchorFor(period) {
  return SPENDING_PERIOD_ANCHORS[period]?.[0] || 'custom';
}

function newLineFor(period, lines) {
  const previous = lines[lines.length - 1];
  return {
    period,
    anchor: firstAnchorFor(period),
    year: '',
    quarter: '0',
    amount: previous?.amount ?? '40,000',
    currency: previous?.currency ?? 'GBP',
  };
}

function hasStartAt(lines, dates, fy) {
  const key = Math.round(fy * 4);
  return lines.some(line => {
    const start = resolveLineStart(line, dates);
    return Number.isFinite(start) && Math.round(start * 4) === key;
  });
}

/** First free quarter at/after start within the period, or start when full. */
function nextFreeStart(lines, dates, start, period) {
  const end = period === 'pre' ? dates?.onePension : period === 'one' ? dates?.bothPensions : NaN;
  const limit = Number.isFinite(end) ? end : Infinity;
  let candidate = start;
  while (candidate < limit - 1e-9 && hasStartAt(lines, dates, candidate)) candidate += 0.25;
  return candidate;
}

/**
 * @param {HTMLElement} listEl
 * @param {Array} lines - Mutable raw spending lines (all periods)
 * @param {{period:string, onChanged:Function, getDates:Function}} handlers
 */
export function renderSpending(listEl, lines, { period, onChanged, getDates }) {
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
    row.append(start, amount, del);
    listEl.appendChild(row);
  });
}

/**
 * Append a line to one period: a year after the latest start in that period,
 * copying its amount. An empty period starts at its life-plan anchor.
 */
export function addSpending(lines, onChanged, dates, period = 'pre') {
  const dated = lines
    .map((line, index) => ({ line, index }))
    .filter(entry => (entry.line.period || 'pre') === period)
    .map(entry => ({ ...entry, fy: resolveLineStart(entry.line, dates) }))
    .filter(entry => Number.isFinite(entry.fy));
  if (dated.length === 0) {
    const line = newLineFor(period, lines);
    const start = resolveLineStart(line, dates);
    if (Number.isFinite(start)) {
      const free = nextFreeStart(lines, dates, start, period);
      if (Math.abs(free - start) > 1e-9) {
        const year = Math.floor(free);
        line.anchor = 'custom';
        line.year = String(year);
        line.quarter = String(Math.round((free - year) * 4) / 4);
      }
    }
    lines.push(line);
  } else {
    const latest = dated.reduce((a, b) => (b.fy > a.fy ? b : a));
    const year = Math.floor(latest.fy);
    lines.push({
      period,
      anchor: 'custom',
      year: String(year + 1),
      quarter: String(Math.round((latest.fy - year) * 4) / 4),
      amount: latest.line.amount,
      currency: latest.line.currency,
    });
  }
  onChanged();
}