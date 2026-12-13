import test from 'node:test';
import assert from 'node:assert/strict';
import {
  simulate, eventsForQuarter, statePensionForQuarter, taxYearForQuarter,
  drawdownSchedule, drawdownRateAt, spendingSchedule, spendingAt, movingCostsForQuarter,
} from '../src/simulation.js';
import { aggregateAnnual } from '../src/annual.js';

function params(overrides = {}) {
  return {
    eurGbp: 0.8, salary: 0, monthsWork: 0, savings: 0, savingsRate: 0,
    pension: 0, pensionRate: 0, drawdowns: [], spUser: 0, spUserFY: 2100, spUser2: 0,
    spUser2FY: 2100, spSpouse: 0, spSpouseFY: 2100,
    houseValue: 0, houseGrowth: 0, mortgageRem: 0, mortgagePay: 0,
    mortgageCapital: 0, houseSaleFY: 2100, rentMonthly: 0,
    housePurchaseFY: 2100, housePurchasePrice: 0, targetSpend: 0,
    taxPayers: 1, pensionTaxFree: 0,
    taxBands: { personalAllowance: 12570, basicLimit: 50270, higherLimit: 125140,
      basicRate: 0.2, higherRate: 0.4, additionalRate: 0.45, savingsStartBand: 5000 },
    events: [], endFY: 2026.75, ...overrides,
  };
}

function close(actual, expected, epsilon = 1e-8) {
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
}

test('explicit horizon is inclusive and a past horizon is guarded', () => {
  assert.deepEqual(simulate(params({ endFY: 2025.75 }), 2026), []);
  const results = simulate(params({ endFY: 2026.5 }), 2026);
  assert.deepEqual(results.map(result => result.fq), [2026, 2026.25, 2026.5]);
  const defaults = params();
  delete defaults.endFY;
  assert.equal(simulate(defaults, 2060.5).at(-1).fq, 2060.75);
});

test('cash-flow and balance invariants reconcile every quarter', () => {
  const results = simulate(params({ savings: 1000, salary: 40000, monthsWork: 6,
    targetSpend: 12000, savingsRate: 0.04 }), 2026);
  let opening = 1000;
  for (const result of results) {
    close(result.totalIncome, result.salaryIncome + result.pensionDrawn
      + result.statePensionIncome + result.savingsInterest + result.oneOff + result.houseSale);
    close(result.totalOutgoings, result.targetSpend + result.mortgage + result.rent
      + result.housePurchase + result.tax);
    close(result.savingsEnd, opening + result.totalIncome - result.totalOutgoings);
    opening = result.savingsEnd;
  }
  assert.equal(results[0].salaryIncome, 10000);
  assert.equal(results[1].salaryIncome, 10000);
  assert.equal(results[2].salaryIncome, 0);
});

test('events occur once at exact quarter timing with EUR conversion', () => {
  const events = [
    { fractYear: 2026.25, amount: 100, description: 'Gift', currency: 'GBP' },
    { fractYear: 2026.25, amount: -50, description: 'Bill', currency: 'EUR' },
    { fractYear: 2027, amount: 999, description: 'Beyond horizon', currency: 'GBP' },
  ];
  const snapshot = structuredClone(events);
  const results = simulate(params({ events }), 2026);
  assert.deepEqual(results.map(result => result.oneOff), [0, 60, 0, 0]);
  assert.deepEqual(events, snapshot);
  assert.equal(eventsForQuarter(events, 2026.25, 0.8), 60);
});

test('mortgage payments reduce capital and do not overpay the final quarter', () => {
  const results = simulate(params({ mortgageRem: 150, mortgagePay: 400,
    mortgageCapital: 400 }), 2026);
  assert.equal(results[0].mortgage, 100);
  assert.equal(results[0].mortgageLeft, 50);
  assert.equal(results[1].mortgage, 50);
  assert.equal(results[1].mortgageLeft, 0);
  assert.equal(results[2].mortgage, 0);
});

test('property growth, sale equity, rent, and replacement purchase have correct timing', () => {
  const results = simulate(params({ houseValue: 100000, houseGrowth: 0.04,
    houseSaleFY: 2026.25, rentMonthly: 1000, housePurchaseFY: 2026.5,
    housePurchasePrice: 50000 }), 2026);
  const valueAtSale = 100000 * (1.04 ** 0.25);
  close(results[0].houseVal, valueAtSale);
  close(results[1].houseSale, valueAtSale);
  assert.equal(results[1].rent, 3000);
  assert.equal(results[1].houseVal, 0);
  assert.equal(results[2].housePurchase, 50000);
  assert.equal(results[2].rent, 0);
  assert.equal(results[2].houseVal, 50000);
});

test('pension drawdown is taxed cumulatively in its starting quarter', () => {
  const taxBands = { personalAllowance: 0, basicLimit: 100000,
    higherLimit: 200000, basicRate: 0.2, higherRate: 0.4,
    additionalRate: 0.45, savingsStartBand: 0 };
  const [result] = simulate(params({ pension: 40000,
    drawdowns: [{ startFY: 2026, rate: 1 }], taxBands, endFY: 2026 }), 2026);
  assert.equal(result.pensionDrawn, 10000);
  assert.equal(result.taxPensionIncome, 10000);
  assert.equal(result.tax, 2000);
  assert.equal(result.taxP1.tax, 2000);
  assert.equal(result.taxP2, null);
});

test('state pension and UK tax-year helpers respect quarter boundaries', () => {
  assert.equal(statePensionForQuarter(12000, 2026.25, 2026), 0);
  assert.equal(statePensionForQuarter(12000, 2026.25, 2026.25), 3000);
  assert.equal(statePensionForQuarter(12000, 2026.25, 2040.25), 3000);
  assert.equal(taxYearForQuarter(2026), 2025);
  assert.equal(taxYearForQuarter(2026.25), 2026);
  assert.equal(taxYearForQuarter(2026.75), 2026);
});

test('a negative savings balance accrues no interest (0% borrowing)', () => {
  const results = simulate(params({ savings: -10000, savingsRate: 0.05 }), 2026);
  assert.ok(results.every(result => result.savingsInterest === 0));
  close(results.at(-1).savingsEnd, -10000);
});

test('state pensions stay flat in real terms', () => {
  const results = simulate(params({ spUser: 12000, spUserFY: 2026, endFY: 2030.75 }), 2026);
  assert.ok(results.every(result => result.statePensionIncome === 3000));
});

test('drawdown lines apply from their start until the next line, in date order', () => {
  const lines = [
    { startFY: 2027, rate: 0 },
    { startFY: 2026.25, rate: 0.08 },
    { startFY: 2027.5, rate: 0.04 },
  ];
  const snapshot = structuredClone(lines);
  const schedule = drawdownSchedule(lines);
  assert.deepEqual(schedule.map(line => line.startFY), [2026.25, 2027, 2027.5]);
  assert.equal(drawdownRateAt(schedule, 2026), 0);
  assert.equal(drawdownRateAt(schedule, 2026.25), 0.08);
  assert.equal(drawdownRateAt(schedule, 2026.75), 0.08);
  assert.equal(drawdownRateAt(schedule, 2027.25), 0);
  assert.equal(drawdownRateAt(schedule, 2027.5), 0.04);
  assert.equal(drawdownRateAt(schedule, 2040), 0.04);
  assert.equal(drawdownRateAt([], 2030), 0);

  const results = simulate(params({ pension: 100000, drawdowns: lines, endFY: 2027.75 }), 2026);
  assert.deepEqual(lines, snapshot);
  for (const result of results) {
    close(result.pensionDrawn, result.pensionStart * drawdownRateAt(schedule, result.fq) / 4);
  }
  assert.equal(results[0].pensionDrawn, 0);
  assert.equal(results[4].pensionDrawn, 0);
  assert.ok(results[1].pensionDrawn > 0 && results[6].pensionDrawn > 0);
});

test('pension growth and withdrawals explain every change in the pot', () => {
  const results = simulate(params({ pension: 200000, pensionRate: 0.05,
    drawdowns: [{ startFY: 2026.5, rate: 0.06 }], endFY: 2028.75 }), 2026);
  for (const result of results) {
    close(result.pensionGrowth, result.pensionStart * (1.05 ** 0.25 - 1), 1e-6);
    close(result.pensionEnd, result.pensionStart + result.pensionGrowth - result.pensionDrawn, 1e-6);
  }
  const annual = aggregateAnnual(results);
  for (let i = 0; i < annual.length; i++) {
    const year = annual[i];
    close(year.pensionGrowth, year.quarters.reduce((sum, q) => sum + q.pensionGrowth, 0));
    close(year.pensionEnd, year.pensionStart + year.pensionGrowth - year.pensionDrawn, 1e-6);
    if (i > 0) close(year.pensionStart, annual[i - 1].pensionEnd);
  }
});

test('NL spending applies until the first UK spending line, then each line until the next', () => {
  const schedule = spendingSchedule([{ startFY: 2027, amount: 30000 }, { startFY: 2026.5, amount: 20000 }]);
  assert.deepEqual(schedule.map(line => line.startFY), [2026.5, 2027]);
  assert.equal(spendingAt(schedule, 2026.25, 40000), 40000);
  assert.equal(spendingAt(schedule, 2026.5, 40000), 20000);
  assert.equal(spendingAt(schedule, 2026.75, 40000), 20000);
  assert.equal(spendingAt(schedule, 2027, 40000), 30000);
  assert.equal(spendingAt([], 2030, 40000), 40000);

  const results = simulate(params({
    targetSpend: 40000, endFY: 2027.25,
    ukSpending: [{ startFY: 2026.5, amount: 20000 }, { startFY: 2027, amount: 30000 }],
  }), 2026);
  assert.deepEqual(results.map(r => r.targetSpend), [10000, 10000, 5000, 5000, 7500, 7500]);
  const annual = aggregateAnnual(results);
  assert.equal(annual[0].targetSpend, 30000);
});

test('moving costs are outgoings in their own quarter only and reconcile', () => {
  const costs = [
    { fractYear: 2026.5, amount: 8000, description: 'Removals' },
    { fractYear: 2026.5, amount: 2000, description: 'Flights' },
    { fractYear: 2027, amount: 1500, description: 'Van' },
  ];
  assert.equal(movingCostsForQuarter(costs, 2026.5), 10000);
  assert.equal(movingCostsForQuarter(costs, 2026.75), 0);
  assert.equal(movingCostsForQuarter(undefined, 2026.5), 0);

  const p = params({ savings: 50000, movingCosts: costs, endFY: 2027.25 });
  const results = simulate(p, 2026);
  assert.deepEqual(results.map(r => r.moving), [0, 0, 10000, 0, 1500, 0]);
  let opening = p.savings;
  for (const r of results) {
    close(r.savingsEnd, opening + r.totalIncome - r.totalOutgoings);
    close(r.totalOutgoings, r.targetSpend + r.mortgage + r.rent + r.housePurchase + r.moving + r.tax);
    opening = r.savingsEnd;
  }
  close(results.at(-1).savingsEnd, 50000 - 11500);
  assert.deepEqual(aggregateAnnual(results).map(a => a.moving), [10000, 1500]);
  // The caller's list is not modified.
  assert.equal(costs[0].amount, 8000);
});
test('the first quarter is pro-rated to the share still to come; later quarters are whole', () => {
  const share = 0.25;
  const results = simulate(params({
    savings: 100000, savingsRate: 0.04, pension: 200000, pensionRate: 0.05,
    drawdowns: [{ startFY: 2026, rate: 0.04 }], salary: 40000, monthsWork: 12,
    targetSpend: 20000, spUser: 8000, spUserFY: 2026, houseValue: 300000, houseGrowth: 0.02,
    mortgageRem: 50000, mortgagePay: 4000, mortgageCapital: 2000,
    events: [{ fractYear: 2026, amount: 500, description: 'Gift', currency: 'GBP' }],
    endFY: 2027.5,
  }), 2026, { firstQuarterShare: share });
  const [q1, q2] = results;
  close(q1.salaryIncome, 10000 * share);
  close(q1.targetSpend, 5000 * share);
  close(q1.statePensionIncome, 2000 * share);
  close(q1.pensionDrawn, 200000 * 0.01 * share);
  close(q1.mortgage, 1000 * share);
  close(q1.mortgageLeft, 50000 - 500 * share);
  // Growth compounds over the part quarter.
  close(q1.savingsInterest, 100000 * ((1.04 ** 0.25) ** share - 1));
  close(q1.pensionGrowth, 200000 * ((1.05 ** 0.25) ** share - 1));
  close(q1.houseVal, 300000 * (1.02 ** 0.25) ** share);
  // Dated one-offs are not scaled.
  assert.equal(q1.oneOff, 500);
  // Later quarters are whole: full spending, full salary.
  close(q2.targetSpend, 5000);
  close(q2.salaryIncome, 10000);
  // Months still working count from today (2026.1875), so 12 months end at
  // 2027.1875, three quarters of the way through 2027 Q1.
  const retire = 2026 + 0.1875 + 1;
  const last = results.find(r => r.fq === 2027);
  close(last.salaryIncome, 10000 * (retire - 2027) / 0.25);
  assert.equal(results.find(r => r.fq === 2027.25).salaryIncome, 0);
  // Cash still reconciles in the part quarter.
  close(q1.savingsEnd, 100000 + q1.totalIncome - q1.totalOutgoings);
});

test('a missing or invalid first-quarter share means a whole first quarter', () => {
  const p = params({ salary: 40000, monthsWork: 24, targetSpend: 8000 });
  const whole = simulate(p, 2026);
  for (const firstQuarterShare of [undefined, 0, -1, 2, NaN]) {
    assert.deepEqual(simulate(p, 2026, { firstQuarterShare }), whole, String(firstQuarterShare));
  }
  assert.equal(whole[0].salaryIncome, 10000);
});