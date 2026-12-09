import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_KEY,
  STORAGE_SCHEMA_VERSION,
  isRecord,
  validateFormSnapshot,
  cloneFormSnapshot,
  migrateStorage,
  migrateSnapshotV1,
  migrateSnapshotV3,
  migrateSnapshotV4,
  migrateSnapshotV5,
  migrateSnapshotV6,
  validateStorage,
  allSaves,
  persistSaves,
  saveScenario,
  loadScenario,
  deleteScenario,
} from '../src/storage.js';

class MemoryStorage {
  constructor(initial = {}) { this.values = new Map(Object.entries(initial)); }
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { this.values.set(key, String(value)); }
}

function accountValues(raw = {}) {
  return {
    pensionAviva10285779: raw.pensionAviva10285779 ?? '0',
    pensionAviva1737236: raw.pensionAviva1737236 ?? '0',
    pensionAviva1737246: raw.pensionAviva1737246 ?? '0',
    pensionAviva1737221: raw.pensionAviva1737221 ?? '0',
    pensionStandardLifeD2025994000: raw.pensionStandardLifeD2025994000 ?? '0',
  };
}

/** Current (schema-v7) snapshot: drawdown lines carry a pension phase. */
function snapshot() {
  return {
    ...v6Snapshot(),
    drawdowns: [
      { period: 'pre', anchor: 'ukMove', year: '', quarter: '0', rate: '3.5' },
      { period: 'both', anchor: 'custom', year: '2050', quarter: '0', rate: '6.0' },
    ],
  };
}

/** Schema-v6 snapshot: repeating costs, drawdown lines without a phase. */
function v6Snapshot() {
  return {
    ...v5Snapshot(),
    repeatingCosts: [
      { startFY: 2031, endFY: 2035.5, frequency: 'yearly', amount: 1200, description: 'Insurance', currency: 'GBP' },
    ],
  };
}

/** v5Snapshot() after every migration: drawdowns fall in 'pre' (no state-pension dates). */
const migratedV5ToCurrent = () => ({
  ...v5Snapshot(),
  repeatingCosts: [],
  drawdowns: v5Snapshot().drawdowns.map(line => ({ ...line, period: 'pre' })),
});

/** Schema-v5 snapshot: no repeating costs. */
function v5Snapshot() {
  return {
    fieldCurrency: { salary: 'GBP', targetSpend: 'EUR' },
    rawValues: { salary: '1000', targetSpend: '30,000', ...accountValues({ pensionAviva10285779: '1000' }) },
    plainValues: { monthsWork: '12', houseSaleYear: '2040', rentMonths: '12' },
    selectValues: { spUserQ: '0.5', houseSaleQ: '0' },
    events: [{ fractYear: 2030.25, amount: 500, description: 'Gift', currency: 'GBP', kind: 'receipt' }],
    drawdowns: [
      { anchor: 'ukMove', year: '', quarter: '0', rate: '3.5' },
      { anchor: 'custom', year: '2050', quarter: '0', rate: '6.0' },
    ],
    ukSpending: [
      { period: 'pre', anchor: 'ukMove', year: '', quarter: '0', amount: '40,000', currency: 'GBP' },
      { period: 'both', anchor: 'custom', year: '2060', quarter: '0.5', amount: '30,000', currency: 'GBP' },
    ],
    ukMoveCosts: [{ description: 'Removals', amount: 8000, currency: 'EUR' }],
    purchaseMoveCosts: [],
  };
}

/** Schema-v4 snapshot: spending lines have no pension-phase field. */
function v4Snapshot() {
  return {
    fieldCurrency: { salary: 'GBP', targetSpend: 'EUR' },
    rawValues: { salary: '1000', targetSpend: '30,000', ...accountValues({ pensionAviva10285779: '1000' }) },
    plainValues: {
      monthsWork: '12', houseSaleYear: '2030', rentMonths: '12',
      spUserYear: '2033', spUser2Year: '2033', spSpouseYear: '2039',
    },
    selectValues: { houseSaleQ: '0.5', spUserQ: '0.5', spUser2Q: '0.5', spSpouseQ: '0.5' },
    events: [{ fractYear: 2030.25, amount: 500, description: 'Gift', currency: 'GBP', kind: 'receipt' }],
    drawdowns: [
      { anchor: 'ukMove', year: '', quarter: '0', rate: '3.5' },
      { anchor: 'custom', year: '2050', quarter: '0', rate: '6.0' },
    ],
    ukSpending: [
      { anchor: 'ukMove', year: '', quarter: '0', amount: '40,000', currency: 'GBP' },
      { anchor: 'ukPurchase', year: '', quarter: '0', amount: '38,000', currency: 'GBP' },
      { anchor: 'custom', year: '2035', quarter: '0', amount: '30,000', currency: 'GBP' },
      { anchor: 'custom', year: '2040', quarter: '0', amount: '25,000', currency: 'GBP' },
    ],
    ukMoveCosts: [{ description: 'Removals', amount: 8000, currency: 'EUR' }],
    purchaseMoveCosts: [],
  };
}

/** Schema-v3 snapshot: explicit purchase date, one spend figure, signed events. */
function v3Snapshot() {
  return {
    fieldCurrency: { salary: 'GBP', targetSpend: 'EUR' },
    rawValues: { salary: '1000', targetSpend: '30,000', ...accountValues({ pensionAviva10285779: '1000' }) },
    plainValues: { monthsWork: '12', houseSaleYear: '2040', housePurchaseYear: '2041' },
    selectValues: { spUserQ: '0.5', houseSaleQ: '0.25', housePurchaseQ: '0.75' },
    events: [
      { fractYear: 2030.25, amount: 500, description: 'Gift', currency: 'GBP' },
      { fractYear: 2031, amount: -2500, description: 'Car', currency: 'EUR' },
    ],
    drawdowns: [
      { year: '2044', quarter: '0.25', rate: '3.5' },
      { year: '2050', quarter: '0', rate: '6.0' },
    ],
  };
}

const migratedV3 = () => ({
  fieldCurrency: { salary: 'GBP', targetSpend: 'EUR' },
  rawValues: v3Snapshot().rawValues,
  plainValues: { monthsWork: '12', houseSaleYear: '2040', rentMonths: '18' },
  selectValues: { spUserQ: '0.5', houseSaleQ: '0.25' },
  events: [
    { fractYear: 2030.25, amount: 500, description: 'Gift', currency: 'GBP', kind: 'receipt' },
    { fractYear: 2031, amount: 2500, description: 'Car', currency: 'EUR', kind: 'cost' },
  ],
  drawdowns: [
    { anchor: 'custom', year: '2044', quarter: '0.25', rate: '3.5' },
    { anchor: 'custom', year: '2050', quarter: '0', rate: '6.0' },
  ],
  ukSpending: [{ anchor: 'ukMove', year: '', quarter: '0', amount: '30,000', currency: 'EUR' }],
  ukMoveCosts: [],
  purchaseMoveCosts: [],
});

/** Schema-v1 snapshot: a single drawdown held in plain/select values. */
function v1Snapshot() {
  return {
    fieldCurrency: { salary: 'GBP' },
    rawValues: { salary: '1000', pension: '1000' },
    plainValues: { monthsWork: '12', drawdownYear: '2044', drawdown: '3.5' },
    selectValues: { spUserQ: '0.5', drawdownQ: '0.25' },
    events: [{ fractYear: 2030.25, amount: 500, description: 'Gift', currency: 'GBP' }],
  };
}

/** migrateSnapshotV1 output (schema-v3 shape). */
const migratedV1 = () => ({
  ...v1Snapshot(),
  rawValues: { ...v1Snapshot().rawValues, ...accountValues({ pensionAviva10285779: '1000' }) },
  plainValues: { monthsWork: '12' },
  selectValues: { spUserQ: '0.5' },
  drawdowns: [{ year: '2044', quarter: '0.25', rate: '3.5' }],
});

/** A v1 snapshot after the v1→v3 migration (schema-v4 shape). */
const migratedV1ToV4 = () => ({
  fieldCurrency: { salary: 'GBP', targetSpend: 'GBP' },
  rawValues: migratedV1().rawValues,
  plainValues: { monthsWork: '12', rentMonths: '12' },
  selectValues: { spUserQ: '0.5' },
  events: [{ fractYear: 2030.25, amount: 500, description: 'Gift', currency: 'GBP', kind: 'receipt' }],
  drawdowns: [{ anchor: 'custom', year: '2044', quarter: '0.25', rate: '3.5' }],
  ukSpending: [{ anchor: 'ukMove', year: '', quarter: '0', amount: '0', currency: 'GBP' }],
  ukMoveCosts: [],
  purchaseMoveCosts: [],
});

/** A v1 snapshot after every migration (schema v5). Old saves had no purchase
 * date or spend currency, so the rental period and currency use defaults. */
const migratedV1ToCurrent = () => ({
  ...migratedV1ToV4(),
  repeatingCosts: [],
  drawdowns: [{ period: 'pre', anchor: 'custom', year: '2044', quarter: '0.25', rate: '3.5' }],
  ukSpending: [{ period: 'pre', anchor: 'ukMove', year: '', quarter: '0', amount: '0', currency: 'GBP' }],
});

/** A v3 snapshot after every migration (schema v5). */
const migratedV3ToCurrent = () => ({
  ...migratedV3(),
  repeatingCosts: [],
  drawdowns: migratedV3().drawdowns.map(line => ({ ...line, period: 'pre' })),
  ukSpending: [{ period: 'pre', anchor: 'ukMove', year: '', quarter: '0', amount: '30,000', currency: 'EUR' }],
});

test('record and snapshot guards reject malformed values', () => {
  assert.equal(isRecord({}), true);
  assert.equal(isRecord([]), false);
  assert.equal(isRecord(null), false);
  assert.equal(validateFormSnapshot(snapshot()), true);
  assert.equal(validateFormSnapshot({ ...snapshot(), rawValues: [] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), events: [new Date()] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), events: [{ amount: Infinity }] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), events: [{ foo: 'bar' }] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), fieldCurrency: { salary: 'USD' } }), false);
  assert.equal(validateFormSnapshot(v1Snapshot()), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), drawdowns: {} }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), drawdowns: [{ anchor: 'custom', year: 2044, quarter: '0', rate: '3' }] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), drawdowns: [] }), true);
  // Schema-v4 lists and fields.
  assert.equal(validateFormSnapshot(v3Snapshot()), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), drawdowns: [{ anchor: 'ukPurchase', year: '', quarter: '0', rate: '3' }] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), drawdowns: [{ year: '2044', quarter: '0', rate: '3' }] }), false);
  // Schema-v7 drawdown phases and anchors.
  const dd = { anchor: 'onePension', year: '', quarter: '0', rate: '3' };
  assert.equal(validateFormSnapshot({ ...snapshot(), drawdowns: [{ ...dd, period: 'one' }] }), true);
  assert.equal(validateFormSnapshot({ ...snapshot(), drawdowns: [{ ...dd, anchor: 'ukPurchase', period: 'pre' }] }), true);
  assert.equal(validateFormSnapshot({ ...snapshot(), drawdowns: [dd] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), drawdowns: [{ ...dd, period: 'later' }] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), drawdowns: [{ ...dd, anchor: 'nowhere', period: 'one' }] }), false);
  assert.equal(validateFormSnapshot(v6Snapshot()), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), events: [{ ...snapshot().events[0], kind: 'gift' }] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), ukSpending: undefined }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), ukSpending: [{ anchor: 'statePension', year: '', quarter: '0', amount: '1', currency: 'GBP' }] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), ukSpending: [{ anchor: 'ukMove', year: '', quarter: '0', amount: 1, currency: 'GBP' }] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), ukMoveCosts: [{ description: 'x', amount: '1', currency: 'GBP' }] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), purchaseMoveCosts: [{ description: 'x', amount: Infinity, currency: 'GBP' }] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), purchaseMoveCosts: null }), false);
  // Schema-v6 repeating costs.
  const repeat = snapshot().repeatingCosts[0];
  assert.equal(validateFormSnapshot(v5Snapshot()), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), repeatingCosts: [] }), true);
  assert.equal(validateFormSnapshot({ ...snapshot(), repeatingCosts: null }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), repeatingCosts: [{ ...repeat, frequency: 'monthly' }] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), repeatingCosts: [{ ...repeat, endFY: null }] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), repeatingCosts: [{ ...repeat, amount: '1200' }] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), repeatingCosts: [{ ...repeat, currency: 'USD' }] }), false);
  assert.equal(validateFormSnapshot({ ...snapshot(), repeatingCosts: [{ ...repeat, description: 1 }] }), false);
});

test('cloning produces detached current-schema data', () => {
  const original = snapshot();
  const cloned = cloneFormSnapshot(original);
  original.rawValues.salary = 'changed';
  original.events[0].amount = 999;
  original.drawdowns[0].rate = '99';
  original.ukSpending[0].amount = '1';
  original.ukMoveCosts[0].amount = 1;
  original.repeatingCosts[0].amount = 1;
  assert.equal(cloned.rawValues.salary, '1000');
  assert.equal(cloned.events[0].amount, 500);
  assert.equal(cloned.drawdowns[0].rate, '3.5');
  assert.equal(cloned.ukSpending[0].amount, '40,000');
  assert.equal(cloned.ukMoveCosts[0].amount, 8000);
  assert.equal(cloned.repeatingCosts[0].amount, 1200);
  assert.deepEqual(cloned, snapshot());
  assert.equal(STORAGE_SCHEMA_VERSION, 7);
});

test('v3 snapshots migrate to the life-plan shape without changing the plan', () => {
  const original = v3Snapshot();
  const migrated = migrateSnapshotV3(original);
  assert.deepEqual(migrated, migratedV3());
  assert.equal(validateFormSnapshot(migrated), false); // schema-v4 shape
  assert.deepEqual(original, v3Snapshot());
  migrated.events[0].amount = 1;
  assert.equal(original.events[0].amount, 500);

  // A purchase date before the sale, or a blank one, falls back to 12 months.
  const before = v3Snapshot();
  before.plainValues.housePurchaseYear = '2039';
  assert.equal(migrateSnapshotV3(before).plainValues.rentMonths, '12');
  const blank = v3Snapshot();
  blank.plainValues.housePurchaseYear = '';
  assert.equal(migrateSnapshotV3(blank).plainValues.rentMonths, '12');
  const same = v3Snapshot();
  same.plainValues.housePurchaseYear = '2040';
  same.selectValues.housePurchaseQ = '0.25';
  assert.equal(migrateSnapshotV3(same).plainValues.rentMonths, '0');

  // savedAt is carried over; invalid input is rejected.
  assert.equal(migrateSnapshotV3({ ...v3Snapshot(), savedAt: 'x' }).savedAt, 'x');
  assert.equal(migrateSnapshotV3({ events: [] }), null);
  assert.equal(migrateSnapshotV3(snapshot()).drawdowns[0].anchor, 'custom');
});

test('v1 snapshots migrate their single drawdown into a one-line list', () => {
  const original = v1Snapshot();
  const migrated = migrateSnapshotV1(original);
  assert.deepEqual(migrated, migratedV1());
  assert.equal(validateFormSnapshot(migrated), false); // schema-v3 shape
  assert.deepEqual(migrateSnapshotV3(migrated), migratedV1ToV4());
  migrated.events[0].amount = 1;
  assert.equal(original.events[0].amount, 500);
  assert.deepEqual(original, v1Snapshot());

  // Fields missing from very old saves fall back to the former form defaults.
  const sparse = { ...v1Snapshot(), plainValues: {}, selectValues: {} };
  assert.deepEqual(migrateSnapshotV1(sparse).drawdowns, [{ year: '2045', quarter: '0', rate: '5.0' }]);
  assert.equal(migrateSnapshotV1({ events: [] }), null);
});

test('legacy maps and v1-v6 documents migrate to detached schema-v7 data', () => {
  const savedAt = '2024-01-01T00:00:00.000Z';
  const legacy = { Plan: { ...v1Snapshot(), savedAt } };
  const migrated = migrateStorage(legacy);
  assert.equal(migrated.version, STORAGE_SCHEMA_VERSION);
  assert.equal(validateStorage(migrated), true);
  assert.equal(validateStorage(legacy), false);
  assert.deepEqual(migrated.scenarios.Plan, { ...migratedV1ToCurrent(), savedAt });
  legacy.Plan.events[0].amount = 1;
  assert.equal(migrated.scenarios.Plan.events[0].amount, 500);

  const v1Doc = { version: 1, scenarios: { Plan: { ...v1Snapshot(), savedAt } } };
  assert.equal(validateStorage(v1Doc), false);
  const fromV1Doc = migrateStorage(v1Doc);
  assert.equal(fromV1Doc.version, STORAGE_SCHEMA_VERSION);
  assert.deepEqual(fromV1Doc.scenarios.Plan, { ...migratedV1ToCurrent(), savedAt });

  const v3Doc = { version: 3, scenarios: { Plan: { ...v3Snapshot(), savedAt } } };
  assert.equal(validateStorage(v3Doc), false);
  const fromV3Doc = migrateStorage(v3Doc);
  assert.equal(fromV3Doc.version, STORAGE_SCHEMA_VERSION);
  assert.deepEqual(fromV3Doc.scenarios.Plan, { ...migratedV3ToCurrent(), savedAt });

  const v4Doc = { version: 4, scenarios: { Plan: { ...v4Snapshot(), savedAt } } };
  assert.equal(validateStorage(v4Doc), false);
  const fromV4Doc = migrateStorage(v4Doc);
  assert.equal(fromV4Doc.version, STORAGE_SCHEMA_VERSION);
  assert.deepEqual(fromV4Doc.scenarios.Plan.ukSpending.map(line => line.period), ['pre', 'pre', 'one', 'both']);
  assert.deepEqual(fromV4Doc.scenarios.Plan.ukSpending.map(line => line.amount), ['40,000', '38,000', '30,000', '25,000']);
  assert.deepEqual(fromV4Doc.scenarios.Plan.ukSpending.map(line => line.anchor), ['ukMove', 'ukPurchase', 'custom', 'custom']);

  assert.deepEqual(fromV4Doc.scenarios.Plan.repeatingCosts, []);

  const v5Doc = { version: 5, scenarios: { Plan: { ...v5Snapshot(), savedAt } } };
  assert.equal(validateStorage(v5Doc), false);
  const fromV5Doc = migrateStorage(v5Doc);
  assert.equal(fromV5Doc.version, STORAGE_SCHEMA_VERSION);
  assert.deepEqual(fromV5Doc.scenarios.Plan, { ...migratedV5ToCurrent(), savedAt });
  // Migrating a v5 document always starts the repeating-cost list empty.
  assert.deepEqual(migrateStorage({ version: 5, scenarios: { Plan: v6Snapshot() } }).scenarios.Plan.repeatingCosts, []);

  const v6Doc = { version: 6, scenarios: { Plan: { ...v6Snapshot(), savedAt } } };
  assert.equal(validateStorage(v6Doc), false);
  const fromV6Doc = migrateStorage(v6Doc);
  assert.equal(fromV6Doc.version, STORAGE_SCHEMA_VERSION);
  assert.deepEqual(fromV6Doc.scenarios.Plan, {
    ...v6Snapshot(), drawdowns: migratedV5ToCurrent().drawdowns, savedAt,
  });

  const v7Doc = { version: STORAGE_SCHEMA_VERSION, scenarios: { Plan: { ...snapshot(), savedAt } } };
  assert.equal(validateStorage(v7Doc), true);
  assert.deepEqual(migrateStorage(v7Doc).scenarios.Plan, v7Doc.scenarios.Plan);
  // A v6-shaped scenario inside a v7 document is malformed.
  assert.equal(migrateStorage({ version: STORAGE_SCHEMA_VERSION, scenarios: { Plan: v6Snapshot() } }), null);
  // A v5-shaped scenario inside a v6 document is malformed.
  assert.equal(migrateStorage({ version: 6, scenarios: { Plan: v5Snapshot() } }), null);
  // A v4-shaped scenario inside a v5 document is malformed.
  assert.equal(migrateStorage({ version: 5, scenarios: { Plan: v4Snapshot() } }), null);
  // A v3-shaped scenario inside a v4 document is malformed.
  assert.equal(migrateStorage({ version: 4, scenarios: { Plan: v3Snapshot() } }), null);

  // A v1-shaped scenario inside a v2 document is malformed, and vice versa.
  assert.equal(migrateStorage({ version: 2, scenarios: { Plan: v1Snapshot() } }), null);
  assert.equal(migrateStorage({ version: 99, scenarios: {} }), null);
  assert.equal(migrateStorage({ version: 0, scenarios: {} }), null);
  assert.equal(migrateStorage({ version: 1.5, scenarios: {} }), null);
  assert.equal(migrateStorage({ version: '7', scenarios: {} }), null);
  assert.equal(migrateStorage({ Plan: { events: [] } }), null);
});

test('v4 spending lines keep their dates and amounts and gain a pension phase', () => {
  const original = v4Snapshot();
  const migrated = migrateSnapshotV4(original);
  assert.deepEqual(migrated.ukSpending, [
    { period: 'pre', anchor: 'ukMove', year: '', quarter: '0', amount: '40,000', currency: 'GBP' },
    { period: 'pre', anchor: 'ukPurchase', year: '', quarter: '0', amount: '38,000', currency: 'GBP' },
    { period: 'one', anchor: 'custom', year: '2035', quarter: '0', amount: '30,000', currency: 'GBP' },
    { period: 'both', anchor: 'custom', year: '2040', quarter: '0', amount: '25,000', currency: 'GBP' },
  ]);
  assert.equal(validateFormSnapshot(migrated), false); // schema-v5 shape
  assert.equal(validateFormSnapshot(migrateSnapshotV6(migrateSnapshotV5(migrated))), true);
  assert.deepEqual(original, v4Snapshot());
  migrated.ukSpending[0].amount = '1';
  assert.equal(original.ukSpending[0].amount, '40,000');
  assert.equal(migrateSnapshotV4({ events: [] }), null);
  assert.equal(migrateSnapshotV4({ ...v4Snapshot(), savedAt: 'x' }).savedAt, 'x');
});

test('v5 snapshots gain an empty repeating-cost list and nothing else changes', () => {
  const original = v5Snapshot();
  const migrated = migrateSnapshotV5(original);
  assert.deepEqual(migrated, { ...v5Snapshot(), repeatingCosts: [] });
  assert.equal(validateFormSnapshot(migrated), false); // schema-v6 shape
  assert.equal(validateFormSnapshot(migrateSnapshotV6(migrated)), true);
  migrated.events[0].amount = 1;
  assert.equal(original.events[0].amount, 500);
  assert.deepEqual(original, v5Snapshot());
  assert.equal(migrateSnapshotV5({ ...v5Snapshot(), savedAt: 'x' }).savedAt, 'x');
  assert.equal(migrateSnapshotV5(v4Snapshot()), null);
  assert.equal(migrateSnapshotV5({ events: [] }), null);
});

test('v6 drawdown lines keep their dates and rates and gain the pension phase they start in', () => {
  // Move 2030 Q3, rental 12 months, owner pension 2033 Q3, spouse 2039 Q3.
  const original = {
    ...v6Snapshot(),
    plainValues: v4Snapshot().plainValues,
    selectValues: v4Snapshot().selectValues,
    drawdowns: [
      { anchor: 'ukMove', year: '', quarter: '0', rate: '5.0' },
      { anchor: 'statePension', year: '', quarter: '0', rate: '3.0' },
      { anchor: 'custom', year: '2039', quarter: '0.5', rate: '2.0' },
      { anchor: 'custom', year: '', quarter: '0', rate: '1.0' },
    ],
  };
  const before = JSON.parse(JSON.stringify(original));
  const migrated = migrateSnapshotV6(original);
  assert.deepEqual(migrated.drawdowns, [
    { period: 'pre', anchor: 'ukMove', year: '', quarter: '0', rate: '5.0' },
    { period: 'one', anchor: 'statePension', year: '', quarter: '0', rate: '3.0' },
    { period: 'both', anchor: 'custom', year: '2039', quarter: '0.5', rate: '2.0' },
    // An undated line lands in the first group, where validation flags it.
    { period: 'pre', anchor: 'custom', year: '', quarter: '0', rate: '1.0' },
  ]);
  assert.equal(validateFormSnapshot(migrated), true);
  assert.deepEqual(original, before);
  migrated.drawdowns[0].rate = '9';
  assert.equal(original.drawdowns[0].rate, '5.0');
  assert.equal(migrateSnapshotV6({ ...v6Snapshot(), savedAt: 'x' }).savedAt, 'x');
  assert.equal(migrateSnapshotV6(v5Snapshot()), null);
  assert.equal(migrateSnapshotV6({ events: [] }), null);
});

test('loading from v1 storage returns migrated data without rewriting storage', () => {
  const text = JSON.stringify({ version: 1, scenarios: { Plan: v1Snapshot() } });
  const storage = new MemoryStorage({ [STORAGE_KEY]: text });
  assert.deepEqual(loadScenario('Plan', storage), migratedV1ToCurrent());
  assert.equal(storage.getItem(STORAGE_KEY), text);

  // The next save upgrades the whole document, keeping the other scenario.
  saveScenario('New', snapshot(), { storage });
  const stored = JSON.parse(storage.getItem(STORAGE_KEY));
  assert.equal(stored.version, STORAGE_SCHEMA_VERSION);
  assert.deepEqual(stored.scenarios.Plan, migratedV1ToCurrent());
  assert.deepEqual(stored.scenarios.New.drawdowns, snapshot().drawdowns);
});

test('save writes schema v7, reports overwrites, and honors overwrite=false', () => {
  const storage = new MemoryStorage();
  const input = snapshot();
  assert.deepEqual(saveScenario('Plan', input, { storage }), { ok: true, overwritten: false });
  input.events[0].amount = 999;

  const stored = JSON.parse(storage.getItem(STORAGE_KEY));
  assert.equal(stored.version, STORAGE_SCHEMA_VERSION);
  assert.equal(stored.scenarios.Plan.events[0].amount, 500);
  assert.equal(typeof stored.scenarios.Plan.savedAt, 'string');

  assert.deepEqual(saveScenario('Plan', snapshot(), { storage, overwrite: false }), {
    ok: false, error: 'already-exists', overwritten: false,
  });
  assert.deepEqual(saveScenario('Plan', snapshot(), { storage }), { ok: true, overwritten: true });
});

test('load migrates legacy data and always returns a detached value', () => {
  const legacy = { Legacy: v1Snapshot() };
  const storage = new MemoryStorage({ [STORAGE_KEY]: JSON.stringify(legacy) });
  const first = loadScenario('Legacy', storage);
  assert.deepEqual(first, migratedV1ToCurrent());
  first.events[0].amount = 42;
  assert.equal(loadScenario('Legacy', storage).events[0].amount, 500);
  assert.equal(loadScenario('Missing', storage), null);
});

test('missing and malformed storage are safe and malformed data is not overwritten', () => {
  const missing = new MemoryStorage();
  assert.equal(loadScenario('Plan', missing), null);
  assert.deepEqual(allSaves(missing), {});

  const malformed = new MemoryStorage({ [STORAGE_KEY]: '{bad json' });
  assert.equal(loadScenario('Plan', malformed), null);
  assert.deepEqual(allSaves(malformed), {});
  assert.deepEqual(saveScenario('Plan', snapshot(), { storage: malformed }), {
    ok: false, error: 'malformed-storage',
  });
  assert.equal(malformed.getItem(STORAGE_KEY), '{bad json');
});

test('read and write failures return meaningful results without throwing', () => {
  const readFailure = { getItem() { throw new Error('blocked'); }, setItem() {} };
  assert.equal(loadScenario('Plan', readFailure), null);
  assert.deepEqual(saveScenario('Plan', snapshot(), { storage: readFailure }), {
    ok: false, error: 'read-failed',
  });

  const writeFailure = { getItem() { return null; }, setItem() { throw new Error('quota'); } };
  assert.deepEqual(saveScenario('Plan', snapshot(), { storage: writeFailure }), {
    ok: false, error: 'write-failed', overwritten: false,
  });
  assert.deepEqual(deleteScenario('Plan', writeFailure), { ok: true, deleted: false });
  assert.deepEqual(persistSaves({ Plan: snapshot() }, writeFailure), {
    ok: false, error: 'write-failed',
  });
});

test('delete reports whether a scenario existed and persists schema v7', () => {
  const storage = new MemoryStorage();
  saveScenario('Plan', snapshot(), { storage });
  assert.deepEqual(deleteScenario('Plan', storage), { ok: true, deleted: true });
  assert.deepEqual(deleteScenario('Plan', storage), { ok: true, deleted: false });
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)), { version: STORAGE_SCHEMA_VERSION, scenarios: {} });
});

test('invalid mutation inputs are rejected without writing', () => {
  const storage = new MemoryStorage();
  assert.deepEqual(saveScenario('', snapshot(), { storage }), { ok: false, error: 'invalid-name' });
  assert.deepEqual(saveScenario('Plan', {}, { storage }), { ok: false, error: 'invalid-snapshot' });
  assert.deepEqual(persistSaves({ Plan: {} }, storage), { ok: false, error: 'invalid-data' });
  assert.equal(storage.getItem(STORAGE_KEY), null);
});