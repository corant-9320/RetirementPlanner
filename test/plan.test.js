import test from 'node:test';
import assert from 'node:assert/strict';
import { planDates, resolveLineStart, strictNumber } from '../src/plan.js';
import {
  drawdownParams, spendingParams, movingCostParams, eventParams, cloneLists,
} from '../src/form.js';

const dates = planDates({ houseSaleFY: 2040.25, rentMonths: 12, spUserFY: 2043.5 });

test('plan dates derive the purchase from the move plus the rental period', () => {
  assert.deepEqual(dates, { ukMove: 2040.25, ukPurchase: 2041.25, statePension: 2043.5 });
  assert.equal(planDates({ houseSaleFY: 2040, rentMonths: 0, spUserFY: 2050 }).ukPurchase, 2040);
  assert.equal(planDates({ houseSaleFY: 2040, rentMonths: 18, spUserFY: 2050 }).ukPurchase, 2041.5);
  assert.ok(Number.isNaN(planDates({ houseSaleFY: NaN, rentMonths: 12, spUserFY: 2050 }).ukPurchase));
});

test('anchored lines follow the plan dates; custom lines use their own date', () => {
  assert.equal(resolveLineStart({ anchor: 'ukMove', year: '1999', quarter: '0' }, dates), 2040.25);
  assert.equal(resolveLineStart({ anchor: 'ukPurchase' }, dates), 2041.25);
  assert.equal(resolveLineStart({ anchor: 'statePension' }, dates), 2043.5);
  assert.equal(resolveLineStart({ anchor: 'custom', year: '2050', quarter: '0.75' }, dates), 2050.75);
  assert.equal(resolveLineStart({ year: '2050', quarter: '0' }, dates), 2050);
  assert.ok(Number.isNaN(resolveLineStart({ anchor: 'custom', year: '', quarter: '0' }, dates)));
  assert.ok(Number.isNaN(resolveLineStart({ anchor: 'unknown' }, dates)));
  assert.ok(Number.isNaN(strictNumber(' ')));
});

test('raw lists convert to GBP domain inputs', () => {
  assert.deepEqual(drawdownParams([
    { anchor: 'ukMove', year: '', quarter: '0', rate: '5.0' },
    { anchor: 'statePension', year: '', quarter: '0', rate: '2.5' },
  ], dates), [{ startFY: 2040.25, rate: 0.05 }, { startFY: 2043.5, rate: 0.025 }]);

  assert.deepEqual(spendingParams([
    { anchor: 'ukMove', year: '', quarter: '0', amount: '40,000', currency: 'GBP' },
    { anchor: 'custom', year: '2060', quarter: '0', amount: '10,000', currency: 'EUR' },
  ], dates, 0.8), [{ startFY: 2040.25, amount: 40000 }, { startFY: 2060, amount: 8000 }]);
  assert.ok(Number.isNaN(spendingParams([{ anchor: 'ukMove', amount: '', currency: 'GBP' }], dates, 0.8)[0].amount));

  assert.deepEqual(movingCostParams(
    [{ description: 'Removals', amount: 10000, currency: 'EUR' }, { description: '', amount: 500, currency: 'GBP' }],
    [{ description: 'Van', amount: 300, currency: 'GBP' }],
    dates, 0.8,
  ), [
    { fractYear: 2040.25, amount: 8000, description: 'Removals' },
    { fractYear: 2040.25, amount: 500, description: 'Move to UK' },
    { fractYear: 2041.25, amount: 300, description: 'Van' },
  ]);
});

test('ad hoc entries take their sign from their kind, never from the typed amount', () => {
  assert.deepEqual(eventParams([
    { fractYear: 2030, amount: 5000, description: 'Car', currency: 'GBP', kind: 'cost' },
    { fractYear: 2031, amount: 2000, description: 'Gift', currency: 'EUR', kind: 'receipt' },
    { fractYear: 2032, amount: -100, description: 'Typo', currency: 'GBP', kind: 'receipt' },
    { fractYear: 2033, amount: 100, description: 'No kind', currency: 'GBP' },
  ]).map(event => event.amount), [-5000, 2000, 100, -100]);
});

test('list snapshots are detached and complete', () => {
  const source = {
    events: [{ fractYear: 2030, amount: 1, description: 'a', currency: 'GBP', kind: 'receipt' }],
    drawdowns: [{ anchor: 'ukMove', year: '', quarter: '0', rate: '5' }],
    ukSpending: [{ anchor: 'ukPurchase', year: '', quarter: '0', amount: '1', currency: 'EUR' }],
    ukMoveCosts: [{ description: 'x', amount: 2, currency: 'GBP' }],
  };
  const lists = cloneLists(source);
  assert.deepEqual(lists, { ...source, purchaseMoveCosts: [] });
  source.ukMoveCosts[0].amount = 99;
  source.drawdowns[0].rate = '9';
  assert.equal(lists.ukMoveCosts[0].amount, 2);
  assert.equal(lists.drawdowns[0].rate, '5');
});