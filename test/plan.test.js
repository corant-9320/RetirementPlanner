import test from 'node:test';
import assert from 'node:assert/strict';
import { planDates, resolveLineStart, strictNumber, pensionPhaseDates, spendingPeriodForStart } from '../src/plan.js';
import {
  drawdownParams, spendingParams, movingCostParams, eventParams, cloneLists, toFixedCurrencies,
} from '../src/form.js';
import { addSpending, ensureSpendingStages, defaultSpendingLines } from '../src/spending.js';
import { addDrawdown, defaultDrawdownLines } from '../src/drawdowns.js';
import { pinPhaseStart } from '../src/phasedList.js';
import { FIELD_SCHEMA } from '../src/form.js';
import { TAX_PAYERS, TAX_BANDS, PENSION_TAX_FREE } from '../src/constants.js';
import { addEvent } from '../src/events.js';
import { addMoveCost } from '../src/moveCosts.js';
import { spendingSchedule, spendingAt } from '../src/simulation.js';

const dates = planDates({
  houseSaleFY: 2040.25, rentMonths: 12, spUserFY: 2043.5, spUser2FY: 2043.5, spSpouseFY: 2046,
});

test('plan dates derive the purchase from the move plus the rental period', () => {
  assert.deepEqual(dates, {
    ukMove: 2040.25, ukPurchase: 2041.25, statePension: 2043.5, onePension: 2043.5, bothPensions: 2046,
  });
  assert.equal(planDates({ houseSaleFY: 2040, rentMonths: 0, spUserFY: 2050 }).ukPurchase, 2040);
  assert.equal(planDates({ houseSaleFY: 2040, rentMonths: 18, spUserFY: 2050 }).ukPurchase, 2041.5);
  assert.ok(Number.isNaN(planDates({ houseSaleFY: NaN, rentMonths: 12, spUserFY: 2050 }).ukPurchase));
});

test('pension phases start at the first partner pension and the second partner pension', () => {
  assert.deepEqual(
    pensionPhaseDates({ spUserFY: 2033.5, spUser2FY: 2033.5, spSpouseFY: 2039.5 }),
    { onePension: 2033.5, bothPensions: 2039.5 },
  );
  // The owner's second stream does not delay the both-pensions phase.
  assert.deepEqual(
    pensionPhaseDates({ spUserFY: 2033.5, spUser2FY: 2045, spSpouseFY: 2039.5 }),
    { onePension: 2033.5, bothPensions: 2039.5 },
  );
  // A spouse who starts first still gives the one-pension phase.
  assert.deepEqual(
    pensionPhaseDates({ spUserFY: 2041, spUser2FY: 2041, spSpouseFY: 2033.5 }),
    { onePension: 2033.5, bothPensions: 2041 },
  );
  assert.deepEqual(
    pensionPhaseDates({ spUserFY: 2033.5, spUser2FY: NaN, spSpouseFY: NaN }),
    { onePension: 2033.5, bothPensions: 2033.5 },
  );
  // Zero-amount streams are not in payment and do not start a phase.
  assert.deepEqual(
    pensionPhaseDates({
      spUserFY: 2045, spUser2FY: 2041, spSpouseFY: 2039.5,
      spUser: 10000, spUser2: 0, spSpouse: 9000,
    }),
    { onePension: 2039.5, bothPensions: 2045 },
  );
  assert.deepEqual(
    pensionPhaseDates({
      spUserFY: 2045, spUser2FY: 2041, spSpouseFY: 2039.5,
      spUser: 10000, spUser2: 0, spSpouse: 0,
    }),
    { onePension: 2045, bothPensions: 2045 },
  );
  assert.ok(Number.isNaN(pensionPhaseDates({}).onePension));
});

test('spending periods are assigned by start date at pension-phase boundaries', () => {
  const phases = { onePension: 2033.5, bothPensions: 2039.5 };
  assert.equal(spendingPeriodForStart(2033.25, phases), 'pre');
  assert.equal(spendingPeriodForStart(2033.5, phases), 'one');
  assert.equal(spendingPeriodForStart(2039.25, phases), 'one');
  assert.equal(spendingPeriodForStart(2039.5, phases), 'both');
  assert.equal(spendingPeriodForStart(NaN, phases), 'pre');
  assert.equal(spendingPeriodForStart(2030, {}), 'pre');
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

const spendDates = { ukMove: 2040, ukPurchase: 2041, onePension: 2043, bothPensions: 2046 };
const spendLine = (period, anchor, extra = {}) => ({
  period, anchor, year: '', quarter: '0', amount: '40,000', currency: 'GBP', ...extra,
});

test('a new form has one spending row per pension phase, starting when the phase starts', () => {
  const lines = defaultSpendingLines();
  assert.deepEqual(lines.map(line => [line.period, line.anchor]), [
    ['pre', 'ukMove'], ['one', 'onePension'], ['both', 'bothPensions'],
  ]);
  assert.deepEqual(
    spendingParams(lines, planDates({
      houseSaleFY: 2040, rentMonths: 12, spUserFY: 2043, spUser2FY: 2043, spSpouseFY: 2046,
    }), 1).map(line => line.startFY),
    [2040, 2043, 2046],
  );
});

test('a row\'s + adds a row below it, a year later, with the same amount', () => {
  const lines = [
    spendLine('both', 'bothPensions', { amount: '30,000' }),
    spendLine('both', 'custom', { year: '2060', amount: '20,000' }),
  ];
  let changes = 0;
  addSpending(lines, () => { changes += 1; }, spendDates, 'both', 0);
  assert.equal(changes, 1);
  assert.equal(lines.length, 3);
  assert.deepEqual(lines[1], {
    period: 'both', anchor: 'custom', year: '2047', quarter: '0', amount: '30,000', currency: 'GBP',
  });
  assert.equal(lines[2].year, '2060');
});

test('a row\'s + stays inside its phase and avoids quarters already in use', () => {
  // The pre-pension phase ends at 2043, so a year after 2042.5 would leave it.
  const lines = [spendLine('pre', 'custom', { year: '2042', quarter: '0.5' })];
  addSpending(lines, () => {}, spendDates, 'pre', 0);
  assert.equal(lines[1].year, '2042');
  assert.equal(lines[1].quarter, '0.75');

  // A year later is taken, so the next free quarter is used.
  const taken = [spendLine('both', 'bothPensions'), spendLine('both', 'custom', { year: '2047' })];
  addSpending(taken, () => {}, spendDates, 'both', 0);
  assert.deepEqual([taken[1].year, taken[1].quarter], ['2047', '0.25']);
});

test('a loaded scenario gets a starter row in each empty phase without changing spending', () => {
  const nl = { amount: '30,000', currency: 'GBP' };
  const lines = [
    spendLine('pre', 'ukMove', { amount: '40,000' }),
    spendLine('both', 'custom', { year: '2050', amount: '25,000' }),
  ];
  const spendingByQuarter = rows => {
    const schedule = spendingSchedule(spendingParams(rows, spendDates, 1));
    const out = [];
    for (let fq = 2030; fq < 2062; fq += 0.25) out.push(spendingAt(schedule, fq, 30000));
    return out;
  };
  const before = spendingByQuarter(lines);

  assert.equal(ensureSpendingStages(lines, spendDates, nl), 1);
  assert.deepEqual(lines[2], {
    period: 'one', anchor: 'onePension', year: '', quarter: '0', amount: '40,000', currency: 'GBP',
  });
  assert.deepEqual(spendingByQuarter(lines), before);
  // Nothing more to add once every phase has a row.
  assert.equal(ensureSpendingStages(lines, spendDates, nl), 0);
});

test('starter rows use NL spending when nothing earlier is in force, and skip unusable phases', () => {
  const nl = { amount: '30,000', currency: 'EUR' };
  const none = [];
  assert.equal(ensureSpendingStages(none, spendDates, nl), 3);
  assert.deepEqual(none.map(line => [line.period, line.anchor, line.amount, line.currency]), [
    ['pre', 'ukMove', '30,000', 'EUR'],
    ['one', 'onePension', '30,000', 'EUR'],
    ['both', 'bothPensions', '30,000', 'EUR'],
  ]);

  // Phases that start before the UK move cannot hold a UK row.
  const early = { ukMove: 2040, ukPurchase: 2041, onePension: 2033.5, bothPensions: 2039.5 };
  const kept = [spendLine('both', 'ukMove')];
  assert.equal(ensureSpendingStages(kept, early, nl), 0);
  assert.equal(kept.length, 1);

  // A row already starting in that quarter, or no usable amount, is left alone.
  const taken = [spendLine('pre', 'custom', { year: '2043' })];
  assert.equal(ensureSpendingStages(taken, spendDates, nl), 1);
  assert.ok(!taken.some(line => line.period === 'one'));
  assert.equal(taken.find(line => line.period === 'both').amount, '40,000');
  assert.equal(ensureSpendingStages([], spendDates, { amount: '', currency: 'GBP' }), 0);
  assert.equal(ensureSpendingStages([], spendDates, undefined), 0);
});

test('adding to an empty phase starts where the phase starts', () => {
  const lines = [spendLine('pre', 'ukMove', { amount: '35,000' })];
  addSpending(lines, () => {}, spendDates, 'one', -1);
  assert.deepEqual(lines[1], {
    period: 'one', anchor: 'onePension', year: '', quarter: '0', amount: '35,000', currency: 'GBP',
  });

  // That quarter is already used by another row: take the next free one.
  const used = [spendLine('pre', 'custom', { year: '2043' })];
  addSpending(used, () => {}, spendDates, 'one', -1);
  assert.deepEqual([used[1].anchor, used[1].year, used[1].quarter], ['custom', '2043', '0.25']);

  const empty = [];
  addSpending(empty, () => {}, spendDates, 'both', -1);
  assert.deepEqual(empty, [spendLine('both', 'bothPensions')]);
});

test('list snapshots are detached and complete', () => {
  const source = {
    events: [{ fractYear: 2030, amount: 1, description: 'a', currency: 'GBP', kind: 'receipt' }],
    repeatingCosts: [{ startFY: 2031, endFY: 2035, frequency: 'two-yearly', amount: 3, description: 'r', currency: 'EUR' }],
    drawdowns: [{ period: 'pre', anchor: 'ukMove', year: '', quarter: '0', rate: '5' }],
    ukSpending: [{ period: 'pre', anchor: 'ukPurchase', year: '', quarter: '0', amount: '1', currency: 'EUR' }],
    ukMoveCosts: [{ description: 'x', amount: 2, currency: 'GBP' }],
  };
  const lists = cloneLists(source);
  assert.deepEqual(lists, { ...source, purchaseMoveCosts: [] });
  source.ukMoveCosts[0].amount = 99;
  source.drawdowns[0].rate = '9';
  source.repeatingCosts[0].amount = 99;
  assert.equal(lists.repeatingCosts[0].amount, 3);
  assert.equal(lists.ukMoveCosts[0].amount, 2);
  assert.equal(lists.drawdowns[0].rate, '5');
});
test('a row "+" inserts the new row directly below that row', () => {
  const lines = [
    { period: 'pre', anchor: 'ukMove', year: '', quarter: '0', rate: '5.0' },
    { period: 'one', anchor: 'onePension', year: '', quarter: '0', rate: '3.0' },
  ];
  let changes = 0;
  addDrawdown(lines, () => { changes += 1; }, dates, 'pre', 0);
  assert.equal(changes, 1);
  assert.equal(lines.length, 3);
  assert.deepEqual(lines[1], { period: 'pre', anchor: 'custom', year: '2041', quarter: '0.25', rate: '5.0' });
  assert.equal(lines[2].anchor, 'onePension');
  // A year on is already taken, so the next free quarter is used.
  addDrawdown(lines, () => {}, dates, 'pre', 0);
  assert.deepEqual(lines[1], { period: 'pre', anchor: 'custom', year: '2041', quarter: '0.5', rate: '5.0' });

  const events = [{ kind: 'cost', description: 'a' }, { kind: 'receipt', description: 'b' }];
  addEvent(events, 'cost', () => {}, 0);
  assert.deepEqual(events.map(ev => ev.kind), ['cost', 'cost', 'receipt']);
  assert.equal(events[1].description, '');

  const costs = [{ description: 'a' }, { description: 'b' }];
  addMoveCost(costs, () => {}, 0);
  assert.deepEqual(costs.map(cost => cost.description), ['a', '', 'b']);
  addMoveCost(costs, () => {});
  assert.equal(costs.length, 4);
});

test('drawdown lines are grouped by pension phase, like spending lines', () => {
  assert.deepEqual(defaultDrawdownLines().map(line => [line.period, line.anchor, line.rate]), [
    ['pre', 'ukMove', '5.0'], ['one', 'onePension', '3.0'], ['both', 'bothPensions', '3.0'],
  ]);
  // Defaults start at distinct quarters, so a new form validates.
  const starts = drawdownParams(defaultDrawdownLines(), dates).map(line => line.startFY);
  assert.deepEqual(starts, [2040.25, 2043.5, 2046]);

  // An empty group gets a line anchored to its own start, copying the last rate.
  const lines = [{ period: 'pre', anchor: 'ukMove', year: '', quarter: '0', rate: '4.0' }];
  addDrawdown(lines, () => {}, dates, 'both');
  assert.deepEqual(lines[1], { period: 'both', anchor: 'bothPensions', year: '', quarter: '0', rate: '4.0' });

  // A "+" that would leave the group steps a quarter instead of a year.
  const tight = [{ period: 'one', anchor: 'custom', year: '2045', quarter: '0.5', rate: '2.0' }];
  addDrawdown(tight, () => {}, dates, 'one', 0);
  assert.deepEqual(tight[1], { period: 'one', anchor: 'custom', year: '2045', quarter: '0.75', rate: '2.0' });

});

test('the first line of a phase starts with the phase; later lines hold their own dates', () => {
  const dates = { ukMove: 2040, ukPurchase: 2041, statePension: 2041.5, onePension: 2041.5, bothPensions: 2043 };
  const lines = [
    { period: 'pre', anchor: 'ukMove', year: '', quarter: '0', rate: '5.0' },
    { period: 'one', anchor: 'custom', year: '2042', quarter: '0.25', rate: '3.0' },
    { period: 'pre', anchor: 'ukPurchase', year: '', quarter: '0', rate: '4.0' },
    { period: 'one', anchor: 'statePension', year: '', quarter: '0', rate: '2.0' },
  ];
  assert.equal(pinPhaseStart(lines, 'pre', 'ukMove', dates), true);
  assert.deepEqual(lines[0], { period: 'pre', anchor: 'ukMove', year: '', quarter: '0', rate: '5.0' });
  assert.deepEqual(lines[2], { period: 'pre', anchor: 'custom', year: '2041', quarter: '0', rate: '4.0' });
  pinPhaseStart(lines, 'one', 'onePension', dates);
  assert.deepEqual(lines[1], { period: 'one', anchor: 'onePension', year: '', quarter: '0', rate: '3.0' });
  assert.deepEqual(lines[3], { period: 'one', anchor: 'custom', year: '2041', quarter: '0.5', rate: '2.0' });
  assert.equal(pinPhaseStart(lines, 'one', 'onePension', dates), false);
});

test('tax settings are fixed: two taxpayers with a 12,570 personal allowance, no form inputs', () => {
  assert.equal(TAX_PAYERS, 2);
  assert.equal(TAX_BANDS.personalAllowance, 12570);
  assert.equal(PENSION_TAX_FREE, 0.25);
  const ids = FIELD_SCHEMA.map(field => field.id);
  for (const id of ['taxPayers', 'taxAllowance', 'taxBasicLimit', 'taxHigherLimit', 'taxBasicRate',
    'taxHigherRate', 'taxAddRate', 'pensionTaxFree', 'taxSavingsStartBand']) {
    assert.ok(!ids.includes(id), id);
  }
});
test('restoring converts values saved in the other currency to the fixed one', () => {
  const fixed = toFixedCurrencies({
    fieldCurrency: { salary: 'GBP', houseValue: 'GBP', savings: 'GBP', spUser: 'GBP' },
    rawValues: { salary: '80,000', houseValue: '400,000', savings: '8,000', spUser: '11,500', targetSpend: '40,000' },
    plainValues: { eurGbp: '0.8' },
    events: [{ fractYear: 2030, amount: 1000, description: 'Gift', currency: 'EUR', kind: 'receipt' }],
    repeatingCosts: [{ startFY: 2031, endFY: 2032, frequency: 'yearly', amount: 500, description: 'r', currency: 'EUR' }],
    ukSpending: [
      { period: 'pre', anchor: 'ukMove', year: '', quarter: '0', amount: '30,000', currency: 'EUR' },
      { period: 'one', anchor: 'onePension', year: '', quarter: '0', amount: '20,000', currency: 'GBP' },
    ],
    ukMoveCosts: [{ description: 'Van', amount: 2000, currency: 'EUR' }],
    purchaseMoveCosts: [{ description: 'x', amount: 300, currency: 'GBP' }],
  });
  // Current savings and section 1 are EUR: GBP-entered values are divided by the rate.
  assert.equal(fixed.rawValues.savings, '10,000');
  assert.equal(fixed.rawValues.salary, '100,000');
  assert.equal(fixed.rawValues.houseValue, '500,000');
  // targetSpend has no saved currency; the old toggle default was EUR, so it is unchanged.
  assert.equal(fixed.rawValues.targetSpend, '40,000');
  // Everything else is GBP.
  assert.equal(fixed.rawValues.spUser, '11,500');
  assert.equal(fixed.fieldCurrency.salary, 'EUR');
  assert.equal(fixed.fieldCurrency.savings, 'EUR');
  assert.deepEqual([fixed.events[0].amount, fixed.events[0].currency], [800, 'GBP']);
  assert.equal(fixed.repeatingCosts[0].amount, 400);
  assert.deepEqual(fixed.ukSpending.map(line => [line.amount, line.currency]), [['24,000', 'GBP'], ['20,000', 'GBP']]);
  assert.deepEqual([fixed.ukMoveCosts[0].amount, fixed.purchaseMoveCosts[0].amount], [1600, 300]);
});