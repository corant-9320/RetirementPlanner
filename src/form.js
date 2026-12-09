/**
 * Form interaction layer: money formatting, currency toggles, reading params from DOM.
 */

import { formatMoney, currentFractYear } from './utils.js';
import { PENSION_ACCOUNT_IDS } from './pensionAccounts.js';
import { strictNumber, planDates, resolveLineStart, SPENDING_PERIODS } from './plan.js';
import { REPEAT_FREQUENCY_KEYS, DEFAULT_REPEAT_FREQUENCY, everyQuartersFor } from './repeating.js';

// ── Currency state ──────────────────────────────
const fieldCurrency = {};

/** Get the current field→currency map (for save/restore). */
export function getFieldCurrency() {
  return Object.assign({}, fieldCurrency);
}

/** Set a field's currency (for restore). */
export function setFieldCurrency(id, cur) {
  fieldCurrency[id] = cur;
}

// ── Money input formatting ──────────────────────
export function attachMoneyFormatting(input) {
  input.addEventListener('focus', () => {
    const raw = strictMoney(input.value);
    if (Number.isFinite(raw)) input.value = String(raw);
  });
  input.addEventListener('blur', () => {
    if (input.value.trim() === '') return;
    const raw = strictMoney(input.value);
    if (Number.isFinite(raw)) input.value = formatMoney(raw);
  });
  input.addEventListener('input', () => {
    input.value = input.value.replace(/[^\d\-]/g, '');
  });
}

function toggleLabel(toggle, currency) {
  const input = document.getElementById(toggle.dataset.id);
  const fieldLabel = input?.closest('.field')?.querySelector('label')?.textContent.trim() || toggle.dataset.id || 'amount';
  return `Use ${currency} for ${fieldLabel}`;
}

function updateToggleState(toggle, selectedCurrency) {
  toggle.querySelectorAll('button').forEach(btn => {
    const selected = btn.dataset.cur === selectedCurrency;
    btn.classList.toggle('active', selected);
    btn.setAttribute('aria-pressed', String(selected));
  });
}

// ── Initialise labels and currency toggles ──────
export function initFormAccessibility() {
  let generatedId = 0;
  document.querySelectorAll('.field > label').forEach(label => {
    const field = label.parentElement;
    const control = field.querySelector('input, select, textarea');
    if (!control) return;
    if (!control.id) control.id = `form-control-${++generatedId}`;
    label.htmlFor = control.id;

    const quarter = field.querySelector('.yq-wrap select');
    if (quarter && !quarter.getAttribute('aria-label')) {
      quarter.setAttribute('aria-label', `${label.textContent.trim()}, quarter`);
    }
  });
}

export function initCurrencyToggles() {
  document.querySelectorAll('.cur-toggle').forEach(toggle => {
    const id = toggle.dataset.id;
    const active = toggle.querySelector('button.active');
    fieldCurrency[id] = active ? active.dataset.cur : 'GBP';
    toggle.setAttribute('role', 'group');
    toggle.querySelectorAll('button').forEach(btn => {
      btn.type = 'button';
      btn.setAttribute('aria-label', toggleLabel(toggle, btn.dataset.cur));
      btn.addEventListener('click', () => {
        fieldCurrency[id] = btn.dataset.cur;
        updateToggleState(toggle, btn.dataset.cur);
      });
    });
    updateToggleState(toggle, fieldCurrency[id]);
  });
}

// ── DOM readers ─────────────────────────────────

function strictMoney(value) {
  return strictNumber(String(value).replace(/,/g, ''));
}

function eurGbpRate() {
  return strictNumber(document.getElementById('eurGbp')?.value);
}

function readMoney(id) {
  const raw = strictMoney(document.getElementById(id)?.value ?? '');
  return fieldCurrency[id] === 'EUR' ? raw * eurGbpRate() : raw;
}

function readMoneyOrZero(id) {
  const value = readMoney(id);
  return Number.isFinite(value) ? value : 0;
}

/** Keep the read-only Current pot total in step with account balances. */
export function updatePensionTotal() {
  const total = PENSION_ACCOUNT_IDS.reduce((sum, id) => sum + readMoneyOrZero(id), 0);
  const totalEl = document.getElementById('pension');
  if (totalEl) totalEl.value = formatMoney(total);
  return total;
}

/** Attach formatting and total updates to the pension account inputs. */
export function initPensionAccounts() {
  PENSION_ACCOUNT_IDS.forEach(id => {
    const input = document.getElementById(id);
    if (!input) return;
    attachMoneyFormatting(input);
    input.addEventListener('input', updatePensionTotal);
    input.addEventListener('change', updatePensionTotal);
  });
  updatePensionTotal();
}

function readPlain(id) {
  return strictNumber(document.getElementById(id)?.value ?? '');
}

function readYQ(yearId, qId) {
  return readPlain(yearId) + strictNumber(document.getElementById(qId)?.value ?? '');
}


/** Exchange rate as entered (NaN when blank). */
export function readEurGbp() {
  return eurGbpRate();
}

/** Plan milestones from the form: UK move, UK purchase, state pension (You 1). */
export function readPlanDates() {
  return planDates({
    houseSaleFY: readYQ('houseSaleYear', 'houseSaleQ'),
    rentMonths: readPlain('rentMonths'),
    spUserFY: readYQ('spUserYear', 'spUserQ'),
    spUser2FY: readYQ('spUser2Year', 'spUser2Q'),
    spSpouseFY: readYQ('spSpouseYear', 'spSpouseQ'),
    spUser: strictMoney(document.getElementById('spUser')?.value ?? ''),
    spUser2: strictMoney(document.getElementById('spUser2')?.value ?? ''),
    spSpouse: strictMoney(document.getElementById('spSpouse')?.value ?? ''),
  });
}

// ── Declarative form field registry ─────────────
// Add every persisted form control here so snapshots and restore stay aligned.
export const FIELD_SCHEMA = Object.freeze([
  ...[
    'salary', 'savings', 'pension', ...PENSION_ACCOUNT_IDS, 'spUser', 'spUser2', 'spSpouse',
    'mortgageRem', 'mortgagePay', 'mortgageCapital', 'houseValue',
    'rentMonthly', 'housePurchasePrice', 'targetSpend',
  ].map(id => ({ id, kind: 'money' })),
  ...[
    'eurGbp', 'monthsWork', 'savingsRate', 'borrowRate', 'pensionRate',
    'spIncrease', 'houseGrowth', 'spUserYear', 'spUser2Year', 'spSpouseYear',
    'houseSaleYear', 'rentMonths',
    'taxPayers', 'taxAllowance', 'taxBasicLimit', 'taxHigherLimit',
    'taxBasicRate', 'taxHigherRate', 'taxAddRate', 'pensionTaxFree',
    'taxSavingsStartBand',
  ].map(id => ({ id, kind: 'plain' })),
  ...[
    'spUserQ', 'spUser2Q', 'spSpouseQ', 'houseSaleQ',
  ].map(id => ({ id, kind: 'select' })),
]);

// ── List snapshots (raw UI values) ──────────────
/** Detached copy of raw drawdown-line UI values. */
export function cloneDrawdownLines(lines) {
  return (lines || []).map(line => ({
    anchor: String(line.anchor ?? 'custom'),
    year: String(line.year ?? ''),
    quarter: String(line.quarter ?? '0'),
    rate: String(line.rate ?? ''),
  }));
}

/** Detached copy of raw UK spending-line UI values. */
export function cloneSpendingLines(lines) {
  return (lines || []).map(line => ({
    period: SPENDING_PERIODS.includes(line.period) ? line.period : 'pre',
    anchor: String(line.anchor ?? 'custom'),
    year: String(line.year ?? ''),
    quarter: String(line.quarter ?? '0'),
    amount: String(line.amount ?? ''),
    currency: line.currency === 'EUR' ? 'EUR' : 'GBP',
  }));
}

/** Detached copy of a moving-cost list. */
export function cloneMoveCosts(costs) {
  return (costs || []).map(cost => ({
    description: String(cost.description ?? ''),
    amount: cost.amount,
    currency: cost.currency === 'EUR' ? 'EUR' : 'GBP',
  }));
}

/** Detached copy of ad hoc entries. */
export function cloneEvents(events) {
  return (events || []).map(event => ({
    fractYear: event.fractYear,
    amount: event.amount,
    description: String(event.description ?? ''),
    currency: event.currency === 'EUR' ? 'EUR' : 'GBP',
    kind: event.kind === 'receipt' ? 'receipt' : 'cost',
  }));
}

/** Detached copy of ad hoc repeating costs (positive amounts). */
export function cloneRepeatingCosts(costs) {
  return (costs || []).map(cost => ({
    startFY: cost.startFY,
    endFY: cost.endFY,
    frequency: REPEAT_FREQUENCY_KEYS.includes(cost.frequency) ? cost.frequency : DEFAULT_REPEAT_FREQUENCY,
    amount: cost.amount,
    description: String(cost.description ?? ''),
    currency: cost.currency === 'EUR' ? 'EUR' : 'GBP',
  }));
}

/** Detached copies of every list held outside the registered fields. */
export function cloneLists(lists) {
  return {
    events: cloneEvents(lists?.events),
    repeatingCosts: cloneRepeatingCosts(lists?.repeatingCosts),
    drawdowns: cloneDrawdownLines(lists?.drawdowns),
    ukSpending: cloneSpendingLines(lists?.ukSpending),
    ukMoveCosts: cloneMoveCosts(lists?.ukMoveCosts),
    purchaseMoveCosts: cloneMoveCosts(lists?.purchaseMoveCosts),
  };
}

// ── Raw lists → domain values ───────────────────
const toGbp = (amount, currency, eurGbp) => (currency === 'EUR' ? amount * eurGbp : amount);

/** Convert raw drawdown lines to domain lines ({startFY, rate}). */
export function drawdownParams(lines, dates) {
  return cloneDrawdownLines(lines).map(line => ({
    startFY: resolveLineStart(line, dates),
    rate: strictNumber(line.rate) / 100,
  }));
}

/** Convert raw UK spending lines to domain lines ({startFY, amount} in GBP). */
export function spendingParams(lines, dates, eurGbp) {
  return cloneSpendingLines(lines).map(line => ({
    startFY: resolveLineStart(line, dates),
    amount: toGbp(strictNumber(line.amount.replace(/,/g, '')), line.currency, eurGbp),
  }));
}

/** Date both moving-cost lists by their move and convert them to GBP. */
export function movingCostParams(ukMoveCosts, purchaseMoveCosts, dates, eurGbp) {
  const dated = (costs, fractYear, fallback) => cloneMoveCosts(costs).map(cost => ({
    fractYear,
    amount: toGbp(Number.isFinite(cost.amount) ? cost.amount : NaN, cost.currency, eurGbp),
    description: cost.description || fallback,
  }));
  return [
    ...dated(ukMoveCosts, dates.ukMove, 'Move to UK'),
    ...dated(purchaseMoveCosts, dates.ukPurchase, 'Move into UK house'),
  ];
}

/** Signed domain events: costs negative, receipts positive. */
export function eventParams(events) {
  return cloneEvents(events).map(event => ({
    fractYear: event.fractYear,
    amount: event.kind === 'cost' ? -Math.abs(event.amount) : Math.abs(event.amount),
    description: event.description,
    currency: event.currency,
  }));
}

/** Domain repeating costs: frequency as a step in quarters, positive amount. */
export function repeatingCostParams(costs) {
  return cloneRepeatingCosts(costs).map(cost => ({
    startFY: cost.startFY,
    endFY: cost.endFY,
    everyQuarters: everyQuartersFor(cost.frequency),
    amount: Number.isFinite(cost.amount) ? Math.abs(cost.amount) : NaN,
    description: cost.description,
    currency: cost.currency,
  }));
}

const fieldsOfKind = kind => FIELD_SCHEMA.filter(field => field.kind === kind).map(field => field.id);
const MONEY_FIELDS = fieldsOfKind('money');
const PLAIN_FIELDS = fieldsOfKind('plain');
const SELECT_FIELDS = fieldsOfKind('select');

function fieldValues(ids) {
  return Object.fromEntries(
    ids.map(id => {
      const el = document.getElementById(id);
      return [id, el ? el.value : ''];
    })
  );
}

/**
 * Capture the full form state as a plain, JSON-serialisable snapshot.
 * Uses the same shape as saved scenarios, so restoreForm() can apply it directly.
 * @param {{events:Array, repeatingCosts:Array, drawdowns:Array, ukSpending:Array, ukMoveCosts:Array, purchaseMoveCosts:Array}} lists
 */
export function snapshotForm(lists) {
  return {
    fieldCurrency: Object.assign({}, fieldCurrency),
    rawValues: fieldValues(MONEY_FIELDS),
    plainValues: fieldValues(PLAIN_FIELDS),
    selectValues: fieldValues(SELECT_FIELDS),
    ...cloneLists(lists),
  };
}

/**
 * Read all form parameters into a plain object suitable for simulate().
 * @param {{events:Array, repeatingCosts:Array, drawdowns:Array, ukSpending:Array, ukMoveCosts:Array, purchaseMoveCosts:Array}} lists
 */
export function readParams(lists) {
  const eurGbp = eurGbpRate();
  const dates = readPlanDates();
  return {
    eurGbp,
    salary: readMoney('salary'),
    monthsWork: readPlain('monthsWork'),
    savings: readMoney('savings'),
    savingsRate: readPlain('savingsRate') / 100,
    borrowRate: readPlain('borrowRate') / 100,
    pension: PENSION_ACCOUNT_IDS.reduce((sum, id) => sum + readMoneyOrZero(id), 0),
    pensionRate: readPlain('pensionRate') / 100,
    drawdowns: drawdownParams(lists.drawdowns, dates),
    spUser: readMoney('spUser'),
    spUserFY: readYQ('spUserYear', 'spUserQ'),
    spUser2: readMoney('spUser2'),
    spUser2FY: readYQ('spUser2Year', 'spUser2Q'),
    spSpouse: readMoney('spSpouse'),
    spSpouseFY: readYQ('spSpouseYear', 'spSpouseQ'),
    spIncrease: readPlain('spIncrease') / 100,
    houseValue: readMoney('houseValue'),
    houseGrowth: readPlain('houseGrowth') / 100,
    mortgageRem: readMoney('mortgageRem'),
    mortgagePay: readMoney('mortgagePay'),
    mortgageCapital: readMoney('mortgageCapital'),
    houseSaleFY: dates.ukMove,
    rentMonths: readPlain('rentMonths'),
    rentMonthly: readMoney('rentMonthly'),
    housePurchaseFY: dates.ukPurchase,
    housePurchasePrice: readMoney('housePurchasePrice'),
    targetSpend: readMoney('targetSpend'),
    ukSpending: spendingParams(lists.ukSpending, dates, eurGbp),
    movingCosts: movingCostParams(lists.ukMoveCosts, lists.purchaseMoveCosts, dates, eurGbp),
    taxPayers: readPlain('taxPayers'),
    pensionTaxFree: readPlain('pensionTaxFree') / 100,
    taxBands: {
      personalAllowance: readPlain('taxAllowance'),
      basicLimit: readPlain('taxBasicLimit'),
      higherLimit: readPlain('taxHigherLimit'),
      basicRate: readPlain('taxBasicRate') / 100,
      higherRate: readPlain('taxHigherRate') / 100,
      additionalRate: readPlain('taxAddRate') / 100,
      savingsStartBand: readPlain('taxSavingsStartBand'),
    },
    events: eventParams(lists.events),
    repeatingCosts: repeatingCostParams(lists.repeatingCosts),
  };
}

/**
 * Restore form state from a saved scenario object.
 * @param {object} saved - The scenario data from storage
 * @param {Function} onListsRestored - Callback receiving detached lists
 *   ({events, repeatingCosts, drawdowns, ukSpending, ukMoveCosts, purchaseMoveCosts})
 */
export function restoreForm(saved, onListsRestored) {
  const snapshot = saved || {};

  // Plain inputs
  Object.entries(snapshot.plainValues || {}).forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (el) el.value = val;
  });

  // Selects (quarter dropdowns)
  Object.entries(snapshot.selectValues || {}).forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (el) {
      for (const o of el.options) {
        if (o.value === val) { o.selected = true; break; }
      }
    }
  });

  // Money values + currency toggles
  Object.entries(snapshot.rawValues || {}).forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (el) el.value = val;
  });
  Object.entries(snapshot.fieldCurrency || {}).forEach(([id, cur]) => {
    fieldCurrency[id] = cur;
    const toggle = document.querySelector(`.cur-toggle[data-id="${id}"]`);
    if (toggle) updateToggleState(toggle, cur);
  });

  const lists = cloneLists(snapshot);
  lists.events = lists.events.map(event => ({
    ...event,
    fractYear: event.fractYear ?? currentFractYear(),
    amount: event.amount ?? 0,
  }));
  lists.repeatingCosts = lists.repeatingCosts.map(cost => ({
    ...cost,
    startFY: cost.startFY ?? currentFractYear(),
    endFY: cost.endFY ?? currentFractYear(),
    amount: cost.amount ?? 0,
  }));
  onListsRestored(lists);
}
