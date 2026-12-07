/**
 * UK spending periods: rendering and state management.
 *
 * Each line holds raw UI values ({anchor, year, quarter, amount, currency}).
 * From its start, a line's annual amount replaces the spending figure until
 * the next line starts. Before the first line the NL spending figure applies.
 */

import { buildLineStart, buildMoney, buildDelete } from './listControls.js';
import { formatMoney } from './utils.js';
import { resolveLineStart } from './plan.js';

export const SPENDING_ANCHORS = Object.freeze(['ukMove', 'ukPurchase', 'custom']);

/** Lines a new form starts with: renting after the move, then owning after the purchase. */
export function defaultSpendingLines() {
  return [
    { anchor: 'ukMove', year: '', quarter: '0', amount: '40,000', currency: 'GBP' },
    { anchor: 'ukPurchase', year: '', quarter: '0', amount: '40,000', currency: 'GBP' },
  ];
}

export function spendingControlId(index, part) {
  return `spending-${part}-${index}`;
}

/**
 * @param {HTMLElement} listEl
 * @param {Array} lines - Mutable raw spending lines
 * @param {{onChanged:Function, getDates:Function}} handlers
 */
export function renderSpending(listEl, lines, { onChanged, getDates }) {
  listEl.replaceChildren();
  lines.forEach((line, i) => {
    const n = i + 1;
    const row = document.createElement('div');
    row.className = 'spending-row';
    const start = buildLineStart(line, {
      ids: {
        anchor: spendingControlId(i, 'anchor'),
        year: spendingControlId(i, 'year'),
        quarter: spendingControlId(i, 'quarter'),
      },
      label: `UK spending period ${n}`,
      anchors: SPENDING_ANCHORS,
      getDates,
    });
    const amount = buildMoney({
      id: spendingControlId(i, 'amount'),
      label: `UK spending period ${n} amount per year`,
      value: String(line.amount).replace(/,/g, ''),
      currency: line.currency,
      nonNegative: true,
      onAmount: value => { line.amount = Number.isFinite(value) ? formatMoney(value) : ''; },
      onCurrency: cur => { line.currency = cur; },
    });
    const del = buildDelete(`Delete UK spending period ${n}`, () => {
      lines.splice(i, 1);
      onChanged();
    });
    row.append(start, amount, del);
    listEl.appendChild(row);
  });
}

/** Append a dated line a year after the latest start, copying its amount. */
export function addSpending(lines, onChanged, dates) {
  const dated = lines
    .map(line => ({ line, fy: resolveLineStart(line, dates) }))
    .filter(entry => Number.isFinite(entry.fy));
  if (dated.length === 0) {
    lines.push(defaultSpendingLines()[0]);
  } else {
    const latest = dated.reduce((a, b) => (b.fy > a.fy ? b : a));
    const year = Math.floor(latest.fy);
    lines.push({
      anchor: 'custom',
      year: String(year + 1),
      quarter: String(Math.round((latest.fy - year) * 4) / 4),
      amount: latest.line.amount,
      currency: latest.line.currency,
    });
  }
  onChanged();
}
