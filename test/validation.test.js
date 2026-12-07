import test from 'node:test';
import assert from 'node:assert/strict';
import { validateParams } from '../src/validation.js';

function validParams() {
  return {
    eurGbp: 0.85, salary: 40000, monthsWork: 12, savings: 10000,
    savingsRate: 0.03, borrowRate: 0.08, pension: 200000,
    pensionRate: 0.04,
    drawdowns: [{ startFY: 2040, rate: 0.04 }, { startFY: 2040.5, rate: 0.06 }],
    spUser: 10000, spUserFY: 2035, spUser2: 0, spUser2FY: 2035.25,
    spSpouse: 9000, spSpouseFY: 2036, spIncrease: 0.025,
    houseValue: 300000, houseGrowth: 0.02, mortgageRem: 50000,
    mortgagePay: 12000, mortgageCapital: 10000, houseSaleFY: 2040,
    rentMonthly: 1500, housePurchaseFY: 2041, housePurchasePrice: 200000,
    targetSpend: 30000, taxPayers: 2, pensionTaxFree: 0.25, rentMonths: 12,
    ukSpending: [{ startFY: 2040, amount: 35000 }, { startFY: 2041, amount: 32000 }],
    movingCosts: [{ fractYear: 2040, amount: 8000, description: 'Removals' }],
    taxBands: { personalAllowance: 12570, basicLimit: 50270, higherLimit: 125140,
      basicRate: 0.2, higherRate: 0.4, additionalRate: 0.45, savingsStartBand: 5000 },
    events: [{ fractYear: 2032.5, amount: -5000, description: 'Car', currency: 'GBP' }],
    endFY: 2050.75,
  };
}

const fields = errors => errors.map(error => error.field);

test('valid complete parameters have no errors', () => {
  assert.deepEqual(validateParams(validParams(), { startFY: 2026 }), []);
  assert.ok(fields(validateParams(validParams(), { startFY: 2026.1 })).includes('startFY'));
});

test('finite values, taxpayer count, rates, money, and mortgage are checked', () => {
  const params = validParams();
  Object.assign(params, { salary: NaN, savings: -100, pension: -1, taxPayers: 3,
    savingsRate: -1.01, mortgageCapital: 13000 });
  params.drawdowns[1].rate = 1.01;
  const result = fields(validateParams(params, { startFY: 2026 }));
  assert.ok(result.includes('salary'));
  assert.ok(!result.includes('savings'));
  for (const field of ['pension', 'taxPayers', 'savingsRate', 'drawdowns[1].rate', 'mortgageCapital']) {
    assert.ok(result.includes(field), field);
  }
});

test('tax bands, quarter dates, and horizon ordering are checked', () => {
  const params = validParams();
  params.drawdowns[0].startFY = 2030.1;
  params.endFY = 2025.75;
  params.taxBands.personalAllowance = 60000;
  params.taxBands.higherLimit = 40000;
  params.taxBands.basicRate = 1.2;
  const result = fields(validateParams(params, { startFY: 2026 }));
  for (const field of ['drawdowns[0].startFY', 'endFY', 'taxBands.basicLimit',
    'taxBands.higherLimit', 'taxBands.basicRate']) assert.ok(result.includes(field), field);

  const singleQuarter = validParams();
  singleQuarter.endFY = 2026;
  assert.equal(fields(validateParams(singleQuarter, { startFY: 2026 })).includes('endFY'), false);
});

test('events must have a quarter date, finite signed amount, description, and currency', () => {
  const params = validParams();
  params.events = [
    { fractYear: 2030.1, amount: -20, description: 'signed values are valid', currency: 'USD' },
    { fractYear: 2031, amount: Infinity, description: 12, currency: 'EUR' },
  ];
  const result = fields(validateParams(params));
  assert.ok(result.includes('events[0].fractYear'));
  assert.ok(!result.includes('events[0].amount'));
  assert.ok(result.includes('events[0].currency'));
  assert.ok(result.includes('events[1].amount'));
  assert.ok(result.includes('events[1].description'));
});

test('missing objects and numeric values produce errors rather than throwing', () => {
  const params = validParams();
  delete params.salary;
  params.taxBands = null;
  params.events = 'not events';
  const result = fields(validateParams(params));
  assert.ok(result.includes('salary'));
  assert.ok(result.includes('taxBands'));
  assert.ok(result.includes('events'));
  assert.deepEqual(validateParams(null), [{ field: 'params', message: 'must be an object' }]);
});

test('drawdown lines need finite quarter dates, distinct starts, and rates in 0–1', () => {
  const empty = validParams();
  empty.drawdowns = [];
  assert.deepEqual(validateParams(empty, { startFY: 2026 }), []);

  const params = validParams();
  params.drawdowns = [
    { startFY: 2040, rate: 0.04 },
    { startFY: NaN, rate: -0.01 },
    { startFY: 2040, rate: NaN },
    null,
  ];
  const result = fields(validateParams(params, { startFY: 2026 }));
  for (const field of ['drawdowns[1].startFY', 'drawdowns[1].rate', 'drawdowns[2].startFY',
    'drawdowns[2].rate', 'drawdowns[3]']) assert.ok(result.includes(field), field);
  assert.ok(!result.includes('drawdowns[0].startFY'));

  const missing = validParams();
  delete missing.drawdowns;
  assert.ok(fields(validateParams(missing)).includes('drawdowns'));
});

test('the default horizon includes 2060 Q4 when no end date is supplied', () => {
  const params = validParams();
  delete params.endFY;
  assert.deepEqual(validateParams(params, { startFY: 2060.5 }), []);
  assert.ok(fields(validateParams(params, { startFY: 2061 })).includes('endFY'));
});

test('no drawdown and no UK spending line may start before the UK move', () => {
  const params = validParams();
  params.drawdowns = [{ startFY: 2039.75, rate: 0.04 }, { startFY: 2040, rate: 0.05 }];
  params.ukSpending = [{ startFY: 2039.75, amount: 1 }, { startFY: 2040, amount: 1 }];
  const result = validateParams(params, { startFY: 2026 });
  assert.deepEqual(fields(result), ['drawdowns[0].startFY', 'ukSpending[0].startFY']);
  assert.match(result[0].message, /UK move/);
});

test('UK spending lines need finite, distinct, quarter-aligned starts and nonnegative amounts', () => {
  const params = validParams();
  params.ukSpending = [
    { startFY: 2041, amount: 1 },
    { startFY: 2041, amount: -1 },
    { startFY: 2041.1, amount: NaN },
    { startFY: NaN, amount: 0 },
    null,
  ];
  const result = fields(validateParams(params, { startFY: 2026 }));
  for (const field of ['ukSpending[1].startFY', 'ukSpending[1].amount', 'ukSpending[2].startFY',
    'ukSpending[2].amount', 'ukSpending[3].startFY', 'ukSpending[4]']) assert.ok(result.includes(field), field);
  assert.ok(!result.includes('ukSpending[0].startFY'));
  assert.ok(fields(validateParams({ ...validParams(), ukSpending: {} })).includes('ukSpending'));
  // Older parameter objects without the life-plan fields remain valid.
  const legacy = validParams();
  delete legacy.ukSpending;
  delete legacy.movingCosts;
  delete legacy.rentMonths;
  assert.deepEqual(validateParams(legacy, { startFY: 2026 }), []);
});

test('rental period must be whole quarters and moving costs nonnegative', () => {
  for (const [months, ok] of [[0, true], [3, true], [12, true], [4, false], [-3, false], [NaN, false]]) {
    const result = fields(validateParams({ ...validParams(), rentMonths: months }, { startFY: 2026 }));
    assert.equal(result.includes('rentMonths'), !ok, String(months));
  }
  const params = validParams();
  params.movingCosts = [
    { fractYear: 2040, amount: 0, description: '' },
    { fractYear: 2040, amount: -5, description: '' },
    { fractYear: 2040.1, amount: NaN, description: '' },
  ];
  const result = fields(validateParams(params, { startFY: 2026 }));
  assert.deepEqual(result, ['movingCosts[1].amount', 'movingCosts[2].fractYear', 'movingCosts[2].amount']);
});