import test from 'node:test';
import assert from 'node:assert/strict';
import { expandRepeatingCosts, everyQuartersFor, DEFAULT_REPEAT_FREQUENCY } from '../src/repeating.js';
import { repeatingCostParams } from '../src/form.js';
import { simulate } from '../src/simulation.js';
import { validateParams } from '../src/validation.js';
import { colCell } from '../src/columns.js';

const line = (overrides = {}) => ({
  startFY: 2030.25, endFY: 2033.25, everyQuarters: 4, amount: 1200,
  description: 'Insurance', currency: 'GBP', ...overrides,
});

function params(overrides = {}) {
  return {
    eurGbp: 0.8, salary: 0, monthsWork: 0, savings: 0, savingsRate: 0,
    borrowRate: 0, pension: 0, pensionRate: 0, drawdowns: [], spUser: 0, spUserFY: 2100, spUser2: 0,
    spUser2FY: 2100, spSpouse: 0, spSpouseFY: 2100, spIncrease: 0,
    houseValue: 0, houseGrowth: 0, mortgageRem: 0, mortgagePay: 0,
    mortgageCapital: 0, houseSaleFY: 2100, rentMonthly: 0,
    housePurchaseFY: 2100, housePurchasePrice: 0, targetSpend: 0,
    taxPayers: 1, pensionTaxFree: 0,
    taxBands: { personalAllowance: 12570, basicLimit: 50270, higherLimit: 125140,
      basicRate: 0.2, higherRate: 0.4, additionalRate: 0.45, savingsStartBand: 5000 },
    events: [], endFY: 2034.75, ...overrides,
  };
}

test('yearly is the default frequency and keys map to quarter steps', () => {
  assert.equal(DEFAULT_REPEAT_FREQUENCY, 'yearly');
  assert.equal(everyQuartersFor('quarterly'), 1);
  assert.equal(everyQuartersFor('half-yearly'), 2);
  assert.equal(everyQuartersFor('yearly'), 4);
  assert.equal(everyQuartersFor('two-yearly'), 8);
  assert.ok(Number.isNaN(everyQuartersFor('monthly')));
});

test('expansion includes both the start and end quarters as negative costs', () => {
  const events = expandRepeatingCosts([line()]);
  assert.deepEqual(events.map(e => e.fractYear), [2030.25, 2031.25, 2032.25, 2033.25]);
  assert.ok(events.every(e => e.amount === -1200 && e.description === 'Insurance' && e.currency === 'GBP'));
});

test('an end between occurrences stops at the last occurrence before it', () => {
  assert.deepEqual(expandRepeatingCosts([line({ endFY: 2033 })]).map(e => e.fractYear), [2030.25, 2031.25, 2032.25]);
  assert.deepEqual(expandRepeatingCosts([line({ everyQuarters: 2, endFY: 2031.5 })]).map(e => e.fractYear),
    [2030.25, 2030.75, 2031.25]);
  assert.deepEqual(expandRepeatingCosts([line({ everyQuarters: 1, endFY: 2030.75 })]).map(e => e.fractYear),
    [2030.25, 2030.5, 2030.75]);
  assert.deepEqual(expandRepeatingCosts([line({ everyQuarters: 8 })]).map(e => e.fractYear), [2030.25, 2032.25]);
});

test('start equal to end is a single cost; end before start or bad input is none', () => {
  assert.equal(expandRepeatingCosts([line({ endFY: 2030.25 })]).length, 1);
  assert.equal(expandRepeatingCosts([line({ endFY: 2030 })]).length, 0);
  assert.equal(expandRepeatingCosts([line({ startFY: NaN })]).length, 0);
  assert.equal(expandRepeatingCosts([line({ everyQuarters: NaN })]).length, 0);
  assert.equal(expandRepeatingCosts([line({ everyQuarters: 0 })]).length, 0);
  assert.deepEqual(expandRepeatingCosts(undefined), []);
});

test('occurrences after the cap are dropped and a blank description is labelled', () => {
  assert.deepEqual(expandRepeatingCosts([line({ endFY: 2040 })], 2032.25).map(e => e.fractYear),
    [2030.25, 2031.25, 2032.25]);
  assert.equal(expandRepeatingCosts([line({ description: '' })])[0].description, 'Repeating cost');
});

test('form values become domain lines with a quarter step and positive amount', () => {
  const [domain] = repeatingCostParams([{ startFY: 2030, endFY: 2035, frequency: 'half-yearly',
    amount: 500, description: 'Car service', currency: 'EUR' }]);
  assert.deepEqual(domain, { startFY: 2030, endFY: 2035, everyQuarters: 2, amount: 500,
    description: 'Car service', currency: 'EUR' });
  // Unknown frequency falls back to yearly.
  assert.equal(repeatingCostParams([{ startFY: 2030, endFY: 2035, frequency: '?', amount: 1,
    description: '', currency: 'GBP' }])[0].everyQuarters, 4);
});

test('simulation charges a repeating cost exactly like the equivalent one-off costs', () => {
  const repeating = simulate(params({ savings: 10000, repeatingCosts: [line({ currency: 'EUR' })] }), 2030);
  const oneOffs = simulate(params({ savings: 10000, events: [2030.25, 2031.25, 2032.25, 2033.25]
    .map(fractYear => ({ fractYear, amount: -1200, description: 'Insurance', currency: 'EUR' })) }), 2030);
  assert.deepEqual(repeating, oneOffs);
  const charged = repeating.filter(r => r.oneOff !== 0);
  assert.deepEqual(charged.map(r => r.fq), [2030.25, 2031.25, 2032.25, 2033.25]);
  assert.ok(charged.every(r => Math.abs(r.oneOff + 960) < 1e-9));
  let opening = 10000;
  for (const r of repeating) {
    assert.ok(Math.abs(r.savingsEnd - (opening + r.totalIncome - r.totalOutgoings)) < 1e-6);
    opening = r.savingsEnd;
  }
});

test('the one-offs tooltip lists each repeating occurrence in its row', () => {
  const p = params({ repeatingCosts: [line()] });
  const html = colCell('oneOff', { year: 2031, oneOff: -1200, houseSale: 0, rent: 0, housePurchase: 0 }, p);
  assert.match(html, /title="Insurance: \u2212£1,200"/);
});

test('validation reports bad repeating-cost fields by index', () => {
  const fields = rc => validateParams(params({ repeatingCosts: [rc] }), { startFY: 2030 }).map(e => e.field);
  assert.deepEqual(fields(line()), []);
  assert.deepEqual(fields(line({ startFY: NaN })), ['repeatingCosts[0].startFY']);
  assert.deepEqual(fields(line({ endFY: 2030.1 })), ['repeatingCosts[0].endFY']);
  assert.deepEqual(fields(line({ endFY: 2030 })), ['repeatingCosts[0].endFY']);
  assert.deepEqual(fields(line({ everyQuarters: NaN })), ['repeatingCosts[0].everyQuarters']);
  assert.deepEqual(fields(line({ amount: NaN })), ['repeatingCosts[0].amount']);
  assert.deepEqual(fields(line({ amount: -1 })), ['repeatingCosts[0].amount']);
  assert.deepEqual(fields(line({ currency: 'USD' })), ['repeatingCosts[0].currency']);
  assert.deepEqual(validateParams(params({ repeatingCosts: {} }), { startFY: 2030 }).map(e => e.field), ['repeatingCosts']);
  assert.deepEqual(validateParams(params(), { startFY: 2030 }), []);
});