/** Scenario persistence with a versioned, JSON-only localStorage schema. */

import { PENSION_ACCOUNT_IDS } from './pensionAccounts.js';
import {
  pensionPhaseDates,
  resolveLineStart,
  spendingPeriodForStart,
  strictNumber,
} from './plan.js';
import { REPEAT_FREQUENCY_KEYS } from './repeating.js';

export const STORAGE_KEY = 'retirementPlanner_saves';
/**
 * Schema upgrade steps, oldest first. To add schema version N+1:
 * 1. write `validateFormSnapshotVN` for the old shape (rename the current
 *    validator's body) and update validateFormSnapshot/cloneFormSnapshot;
 * 2. write a pure `migrateSnapshotVN` (validate old shape, return new shape);
 * 3. append `{ from: N, to: N + 1, migrate: migrateSnapshotVN }` here.
 * STORAGE_SCHEMA_VERSION follows from the last step.
 * (migrateSnapshotV1 also applies the v2 step, so it goes straight to v3.)
 */
const UPGRADES = Object.freeze([
  { from: 1, to: 3, migrate: migrateSnapshotV1 },
  { from: 2, to: 3, migrate: migrateSnapshotV2 },
  { from: 3, to: 4, migrate: migrateSnapshotV3 },
  { from: 4, to: 5, migrate: migrateSnapshotV4 },
  { from: 5, to: 6, migrate: migrateSnapshotV5 },
  { from: 6, to: 7, migrate: migrateSnapshotV6 },
]);
export const STORAGE_SCHEMA_VERSION = UPGRADES[UPGRADES.length - 1].to;

/**
 * Values shown by the original single drawdown fields in index.html. Used when
 * a v1 snapshot predates one of those fields, matching what restore displayed.
 */
const V1_DRAWDOWN_DEFAULTS = Object.freeze({ year: '2045', quarter: '0', rate: '5.0' });

export function isRecord(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  } catch {
    return false;
  }
}

function isStringRecord(value) {
  return isRecord(value) && Object.values(value).every(item => typeof item === 'string');
}

function isCurrencyRecord(value) {
  return isRecord(value) && Object.values(value).every(item => item === 'GBP' || item === 'EUR');
}

function isEvent(value) {
  return isRecord(value) &&
    typeof value.fractYear === 'number' && Number.isFinite(value.fractYear) &&
    typeof value.amount === 'number' && Number.isFinite(value.amount) &&
    typeof value.description === 'string' &&
    (value.currency === 'GBP' || value.currency === 'EUR');
}

function isDrawdownLine(value) {
  return isRecord(value) &&
    typeof value.year === 'string' &&
    typeof value.quarter === 'string' &&
    typeof value.rate === 'string';
}

/** Schema-v1 snapshot: no drawdown list; one drawdown held in plain/select values. */
function validateFormSnapshotV1(value) {
  try {
    return isRecord(value) &&
      isCurrencyRecord(value.fieldCurrency) &&
      isStringRecord(value.rawValues) &&
      isStringRecord(value.plainValues) &&
      isStringRecord(value.selectValues) &&
      Array.isArray(value.events) && value.events.every(isEvent);
  } catch {
    return false;
  }
}

/** Schema-v2 snapshot: current drawdown list, before pension account balances. */
function validateFormSnapshotV2(value) {
  try {
    return validateFormSnapshotV1(value) &&
      Array.isArray(value.drawdowns) && value.drawdowns.every(isDrawdownLine);
  } catch {
    return false;
  }
}

function hasPensionAccounts(value) {
  return PENSION_ACCOUNT_IDS.every(id => typeof value.rawValues?.[id] === 'string');
}

/** Schema-v3 snapshot: pension accounts, before the life-plan lists. */
function validateFormSnapshotV3(value) {
  try {
    return validateFormSnapshotV2(value) && hasPensionAccounts(value);
  } catch {
    return false;
  }
}

const isCurrency = value => value === 'GBP' || value === 'EUR';
const isAnchor = (value, allowed) => typeof value === 'string' && allowed.includes(value);
const DRAWDOWN_ANCHORS_V6 = ['custom', 'ukMove', 'statePension'];
const DRAWDOWN_ANCHORS = ['custom', 'ukMove', 'ukPurchase', 'statePension', 'onePension', 'bothPensions'];
const SPENDING_ANCHORS_V4 = ['custom', 'ukMove', 'ukPurchase'];
const SPENDING_ANCHORS = ['custom', 'ukMove', 'ukPurchase', 'onePension', 'bothPensions'];
const SPENDING_PERIODS = ['pre', 'one', 'both'];

function hasSpendingLineShape(value, anchors) {
  return isRecord(value) &&
    isAnchor(value.anchor, anchors) &&
    typeof value.year === 'string' &&
    typeof value.quarter === 'string' &&
    typeof value.amount === 'string' &&
    isCurrency(value.currency);
}

function isSpendingLineV4(value) {
  return hasSpendingLineShape(value, SPENDING_ANCHORS_V4);
}

function isSpendingLine(value) {
  return hasSpendingLineShape(value, SPENDING_ANCHORS) &&
    isAnchor(value.period, SPENDING_PERIODS);
}

/** Drawdown lines before schema v7: no pension phase. */
function isDrawdownLineV6(line) {
  return isAnchor(line.anchor, DRAWDOWN_ANCHORS_V6);
}

/** Schema-v7 drawdown line: grouped into a pension phase. */
function isPhasedDrawdownLine(line) {
  return isAnchor(line.anchor, DRAWDOWN_ANCHORS) && isAnchor(line.period, SPENDING_PERIODS);
}

function isMoveCost(value) {
  return isRecord(value) &&
    typeof value.description === 'string' &&
    typeof value.amount === 'number' && Number.isFinite(value.amount) &&
    isCurrency(value.currency);
}

function validateLifePlanShape(value, spendingLineValid, drawdownLineValid = isDrawdownLineV6) {
  return validateFormSnapshotV3(value) &&
    value.events.every(event => event.kind === 'cost' || event.kind === 'receipt') &&
    value.drawdowns.every(drawdownLineValid) &&
    Array.isArray(value.ukSpending) && value.ukSpending.every(spendingLineValid) &&
    Array.isArray(value.ukMoveCosts) && value.ukMoveCosts.every(isMoveCost) &&
    Array.isArray(value.purchaseMoveCosts) && value.purchaseMoveCosts.every(isMoveCost);
}

/** Schema-v4 snapshot: life-plan lists, before spending periods gained a phase. */
function validateFormSnapshotV4(value) {
  try {
    return validateLifePlanShape(value, isSpendingLineV4);
  } catch {
    return false;
  }
}

/** Schema-v5 snapshot: pension-phase spending lines, before repeating costs. */
function validateFormSnapshotV5(value) {
  try {
    return validateLifePlanShape(value, isSpendingLine);
  } catch {
    return false;
  }
}

function isRepeatingCost(value) {
  return isRecord(value) &&
    typeof value.startFY === 'number' && Number.isFinite(value.startFY) &&
    typeof value.endFY === 'number' && Number.isFinite(value.endFY) &&
    REPEAT_FREQUENCY_KEYS.includes(value.frequency) &&
    typeof value.amount === 'number' && Number.isFinite(value.amount) &&
    typeof value.description === 'string' &&
    isCurrency(value.currency);
}

/** Schema-v6 snapshot: repeating costs, before drawdown lines gained a phase. */
function validateFormSnapshotV6(value) {
  try {
    return validateFormSnapshotV5(value) &&
      Array.isArray(value.repeatingCosts) && value.repeatingCosts.every(isRepeatingCost);
  } catch {
    return false;
  }
}

/** Validate the serialisable shape returned by the current snapshot (schema v7). */
export function validateFormSnapshot(value) {
  try {
    return validateLifePlanShape(value, isSpendingLine, isPhasedDrawdownLine) &&
      Array.isArray(value.repeatingCosts) && value.repeatingCosts.every(isRepeatingCost);
  } catch {
    return false;
  }
}

export const isValidFormSnapshot = validateFormSnapshot;

/** Return a detached snapshot, or null for an invalid value. */
export function cloneFormSnapshot(value) {
  if (!validateFormSnapshot(value)) return null;
  return {
    fieldCurrency: { ...value.fieldCurrency },
    rawValues: { ...value.rawValues },
    plainValues: { ...value.plainValues },
    selectValues: { ...value.selectValues },
    events: value.events.map(event => ({ ...event })),
    repeatingCosts: value.repeatingCosts.map(cost => ({
      startFY: cost.startFY,
      endFY: cost.endFY,
      frequency: cost.frequency,
      amount: cost.amount,
      description: cost.description,
      currency: cost.currency,
    })),
    drawdowns: value.drawdowns.map(line => ({
      period: line.period, anchor: line.anchor, year: line.year, quarter: line.quarter, rate: line.rate,
    })),
    ukSpending: value.ukSpending.map(line => ({
      period: line.period,
      anchor: line.anchor,
      year: line.year,
      quarter: line.quarter,
      amount: line.amount,
      currency: line.currency,
    })),
    ukMoveCosts: value.ukMoveCosts.map(cost => ({ ...cost })),
    purchaseMoveCosts: value.purchaseMoveCosts.map(cost => ({ ...cost })),
  };
}

/**
 * Convert a schema-v1 snapshot (single drawdownYear/drawdownQ/drawdown fields)
 * into the current shape with a one-line drawdown list. Pure; returns a
 * detached value, or null when the input is not a valid v1 snapshot. Any
 * savedAt is carried over unchanged.
 */
export function migrateSnapshotV1(value) {
  if (!validateFormSnapshotV1(value)) return null;
  const { drawdownYear, drawdown, ...plainValues } = value.plainValues;
  const { drawdownQ, ...selectValues } = value.selectValues;
  const migrated = {
    fieldCurrency: { ...value.fieldCurrency },
    rawValues: { ...value.rawValues },
    plainValues,
    selectValues,
    events: value.events.map(event => ({ ...event })),
    drawdowns: [{
      year: drawdownYear ?? V1_DRAWDOWN_DEFAULTS.year,
      quarter: drawdownQ ?? V1_DRAWDOWN_DEFAULTS.quarter,
      rate: drawdown ?? V1_DRAWDOWN_DEFAULTS.rate,
    }],
  };
  if (Object.hasOwn(value, 'savedAt')) migrated.savedAt = value.savedAt;
  return migrateSnapshotV2(migrated);
}

/** Add the account fields introduced in schema v3. Legacy pot value is placed
 * in the first Aviva account so existing scenarios retain their total. */
export function migrateSnapshotV2(value) {
  if (!validateFormSnapshotV2(value)) return null;
  const rawValues = { ...value.rawValues };
  PENSION_ACCOUNT_IDS.forEach((id, index) => {
    if (!Object.hasOwn(rawValues, id)) rawValues[id] = index === 0 ? (rawValues.pension ?? '0') : '0';
  });
  return {
    fieldCurrency: { ...value.fieldCurrency },
    rawValues,
    plainValues: { ...value.plainValues },
    selectValues: { ...value.selectValues },
    events: value.events.map(event => ({ ...event })),
    drawdowns: value.drawdowns.map(line => ({ ...line })),
    ...(Object.hasOwn(value, 'savedAt') ? { savedAt: value.savedAt } : {}),
  };
}

/**
 * Convert a schema-v3 snapshot to the life-plan shape (schema v4). Pure; null
 * for invalid input. The result simulates as before:
 * - the explicit purchase date becomes a rental period after the sale (12
 *   months when the old purchase date is blank or before the sale);
 * - the single spend figure becomes NL spending plus one UK spending line from
 *   the move with the same amount and currency;
 * - drawdown lines keep their own dates (anchor 'custom');
 * - signed one-off events become a cost or receipt with a positive amount;
 * - moving-cost lists start empty.
 */
export function migrateSnapshotV3(value) {
  if (!validateFormSnapshotV3(value)) return null;
  const { housePurchaseYear, ...plainValues } = value.plainValues;
  const { housePurchaseQ, ...selectValues } = value.selectValues;
  const fieldCurrency = { ...value.fieldCurrency };
  if (!fieldCurrency.targetSpend) fieldCurrency.targetSpend = 'GBP';

  if (!Object.hasOwn(plainValues, 'rentMonths')) {
    const saleFY = Number(plainValues.houseSaleYear) + Number(selectValues.houseSaleQ ?? '0');
    const purchaseFY = Number(housePurchaseYear) + Number(housePurchaseQ ?? '0');
    const months = Math.round((purchaseFY - saleFY) * 12);
    const usable = String(housePurchaseYear ?? '').trim() !== ''
      && String(plainValues.houseSaleYear ?? '').trim() !== ''
      && Number.isFinite(months) && months >= 0;
    plainValues.rentMonths = usable ? String(months) : '12';
  }

  return {
    fieldCurrency,
    rawValues: { ...value.rawValues },
    plainValues,
    selectValues,
    events: value.events.map(event => ({
      fractYear: event.fractYear,
      amount: Math.abs(event.amount),
      description: event.description,
      currency: event.currency,
      kind: event.amount < 0 ? 'cost' : 'receipt',
    })),
    drawdowns: value.drawdowns.map(line => ({
      anchor: 'custom', year: line.year, quarter: line.quarter, rate: line.rate,
    })),
    ukSpending: [{
      anchor: 'ukMove', year: '', quarter: '0',
      amount: value.rawValues.targetSpend ?? '0', currency: fieldCurrency.targetSpend,
    }],
    ukMoveCosts: [],
    purchaseMoveCosts: [],
    ...(Object.hasOwn(value, 'savedAt') ? { savedAt: value.savedAt } : {}),
  };
}

/** Plan dates needed to place v4 spending lines into their pension phases. */
function snapshotPlanDates(value) {
  const plain = id => strictNumber(value.plainValues?.[id]);
  const quarter = id => strictNumber(value.selectValues?.[id] ?? '0');
  const money = id => {
    const raw = value.rawValues?.[id];
    return typeof raw === 'string' ? strictNumber(raw.replace(/,/g, '')) : undefined;
  };
  const spUserFY = plain('spUserYear') + quarter('spUserQ');
  const spUser2FY = plain('spUser2Year') + quarter('spUser2Q');
  const spSpouseFY = plain('spSpouseYear') + quarter('spSpouseQ');
  const houseSaleFY = plain('houseSaleYear') + quarter('houseSaleQ');
  const rentMonths = plain('rentMonths');
  return {
    ukMove: houseSaleFY,
    ukPurchase: houseSaleFY + rentMonths / 12,
    statePension: spUserFY,
    ...pensionPhaseDates({
      spUserFY,
      spUser2FY,
      spSpouseFY,
      spUser: money('spUser'),
      spUser2: money('spUser2'),
      spSpouse: money('spSpouse'),
    }),
  };
}

/**
 * Convert a schema-v4 snapshot to schema v5. The only shape change is the
 * `period` on each UK spending line; its start, amount and currency are
 * untouched, so the simulated plan is unchanged. Pure; null for invalid input.
 */
export function migrateSnapshotV4(value) {
  if (!validateFormSnapshotV4(value)) return null;
  const dates = snapshotPlanDates(value);
  return {
    fieldCurrency: { ...value.fieldCurrency },
    rawValues: { ...value.rawValues },
    plainValues: { ...value.plainValues },
    selectValues: { ...value.selectValues },
    events: value.events.map(event => ({ ...event })),
    drawdowns: value.drawdowns.map(line => ({ ...line })),
    ukSpending: value.ukSpending.map(line => ({
      ...line,
      period: spendingPeriodForStart(resolveLineStart(line, dates), dates),
    })),
    ukMoveCosts: value.ukMoveCosts.map(cost => ({ ...cost })),
    purchaseMoveCosts: value.purchaseMoveCosts.map(cost => ({ ...cost })),
    ...(Object.hasOwn(value, 'savedAt') ? { savedAt: value.savedAt } : {}),
  };
}

/**
 * Convert a schema-v5 snapshot to schema v6 by adding an empty list of ad hoc
 * repeating costs. Nothing else changes, so the plan simulates as before.
 * Pure; null for invalid input.
 */
export function migrateSnapshotV5(value) {
  if (!validateFormSnapshotV5(value)) return null;
  return {
    fieldCurrency: { ...value.fieldCurrency },
    rawValues: { ...value.rawValues },
    plainValues: { ...value.plainValues },
    selectValues: { ...value.selectValues },
    events: value.events.map(event => ({ ...event })),
    repeatingCosts: [],
    drawdowns: value.drawdowns.map(line => ({ ...line })),
    ukSpending: value.ukSpending.map(line => ({ ...line })),
    ukMoveCosts: value.ukMoveCosts.map(cost => ({ ...cost })),
    purchaseMoveCosts: value.purchaseMoveCosts.map(cost => ({ ...cost })),
    ...(Object.hasOwn(value, 'savedAt') ? { savedAt: value.savedAt } : {}),
  };
}

/**
 * Convert a schema-v6 snapshot to schema v7. Each drawdown line gains the
 * pension phase its start falls in (the rule used for spending lines in v5);
 * dates and rates are untouched, so the plan simulates as before. Pure; null
 * for invalid input.
 */
export function migrateSnapshotV6(value) {
  if (!validateFormSnapshotV6(value)) return null;
  const dates = snapshotPlanDates(value);
  const { savedAt, ...rest } = value;
  const migrated = cloneFormSnapshot({
    ...rest,
    drawdowns: value.drawdowns.map(line => ({
      ...line,
      period: spendingPeriodForStart(resolveLineStart(line, dates), dates),
    })),
  });
  if (migrated && Object.hasOwn(value, 'savedAt')) migrated.savedAt = savedAt;
  return migrated;
}

/**
 * Upgrade a snapshot stored under `version` to the current schema by running
 * every UPGRADES step from that version on. Null when any step rejects it.
 */
export function upgradeSnapshot(value, version) {
  let current = value;
  let at = version;
  while (current && at < STORAGE_SCHEMA_VERSION) {
    const step = UPGRADES.find(entry => entry.from === at);
    if (!step) return null;
    current = step.migrate(current);
    at = step.to;
  }
  return current || null;
}

function cloneScenario(value, sourceVersion = STORAGE_SCHEMA_VERSION) {
  const current = upgradeSnapshot(value, sourceVersion);
  if (!current) return null;
  const snapshot = cloneFormSnapshot(current);
  if (!snapshot) return null;
  if (Object.hasOwn(value, 'savedAt')) {
    if (typeof value.savedAt !== 'string') return null;
    snapshot.savedAt = value.savedAt;
  }
  return snapshot;
}

/**
 * Convert the legacy root scenario map (unversioned v1 snapshot shape) or any
 * versioned document from v1 to the current schema. This helper is pure and
 * returns null rather than throwing for malformed data.
 */
export function migrateStorage(value) {
  try {
    if (!isRecord(value)) return null;
    let source = null;
    let sourceVersion = null;
    if (!Object.hasOwn(value, 'version')) {
      source = value;
      sourceVersion = 1;
    } else if (Number.isInteger(value.version) && value.version >= 1 && value.version <= STORAGE_SCHEMA_VERSION) {
      source = value.scenarios;
      sourceVersion = value.version;
    }
    if (!isRecord(source)) return null;

    const scenarios = Object.create(null);
    for (const [name, scenario] of Object.entries(source)) {
      if (!name || !isRecord(scenario)) return null;
      const clone = cloneScenario(scenario, sourceVersion);
      if (!clone) return null;
      scenarios[name] = clone;
    }
    return { version: STORAGE_SCHEMA_VERSION, scenarios };
  } catch {
    return null;
  }
}

/** Validate an already-versioned v1 storage document without accessing the DOM. */
export function validateStorage(value) {
  try {
    return isRecord(value) && value.version === STORAGE_SCHEMA_VERSION && migrateStorage(value) !== null;
  } catch {
    return false;
  }
}

export const validateStorageDocument = validateStorage;
export const migrateStorageData = migrateStorage;

function getStorage(storage) {
  if (storage !== undefined) return storage;
  try { return globalThis.localStorage; } catch { return undefined; }
}

function readDocument(storage) {
  const target = getStorage(storage);
  if (!target || typeof target.getItem !== 'function') {
    return { ok: false, error: 'storage-unavailable' };
  }
  let text;
  try { text = target.getItem(STORAGE_KEY); }
  catch { return { ok: false, error: 'read-failed' }; }
  if (text === null) return { ok: true, missing: true, document: { version: STORAGE_SCHEMA_VERSION, scenarios: {} } };
  let parsed;
  try { parsed = JSON.parse(text); }
  catch { return { ok: false, error: 'malformed-storage' }; }
  const document = migrateStorage(parsed);
  return document
    ? { ok: true, missing: false, document }
    : { ok: false, error: 'malformed-storage' };
}

function writeDocument(document, storage) {
  const target = getStorage(storage);
  if (!target || typeof target.setItem !== 'function') {
    return { ok: false, error: 'storage-unavailable' };
  }
  try {
    target.setItem(STORAGE_KEY, JSON.stringify(document));
    return { ok: true };
  } catch {
    return { ok: false, error: 'write-failed' };
  }
}

/** Compatibility view of valid saves. Invalid or inaccessible storage is empty. */
export function allSaves(storage) {
  const read = readDocument(storage);
  if (!read.ok) return {};
  return Object.fromEntries(Object.entries(read.document.scenarios).map(
    ([name, scenario]) => [name, cloneScenario(scenario)]
  ));
}

/** Safely persist a scenario map or v1 document. */
export function persistSaves(saves, storage) {
  const document = migrateStorage(saves);
  if (!document) return { ok: false, error: 'invalid-data' };
  return writeDocument(document, storage);
}

export function refreshSaveSelect(selectEl, storage) {
  const current = selectEl.value;
  selectEl.innerHTML = '<option value="">\u2014 load \u2014</option>';
  const saves = allSaves(storage);
  Object.keys(saves).sort().forEach(name => {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = name;
    if (name === current) option.selected = true;
    selectEl.appendChild(option);
  });
}

/**
 * Save a FormSnapshot. Returns overwrite information and never throws.
 * Set options.overwrite=false to reject an existing name.
 */
export function saveScenario(name, snapshot, options = {}) {
  const value = cloneFormSnapshot(snapshot);
  const settings = isRecord(options) ? options : {};
  if (typeof name !== 'string' || !name.trim()) return { ok: false, error: 'invalid-name' };
  if (!value) return { ok: false, error: 'invalid-snapshot' };

  const read = readDocument(settings.storage);
  if (!read.ok) return { ok: false, error: read.error };
  const overwritten = Object.hasOwn(read.document.scenarios, name);
  if (overwritten && settings.overwrite === false) {
    return { ok: false, error: 'already-exists', overwritten: false };
  }
  read.document.scenarios[name] = { ...value, savedAt: new Date().toISOString() };
  const written = writeDocument(read.document, settings.storage);
  return written.ok ? { ok: true, overwritten } : { ...written, overwritten: false };
}

/** Load a detached scenario, or null when missing, malformed, or inaccessible. */
export function loadScenario(name, storage) {
  if (typeof name !== 'string' || !name) return null;
  const read = readDocument(storage);
  if (!read.ok) return null;
  return cloneScenario(read.document.scenarios[name]) || null;
}

/** Delete a scenario and return a non-throwing result. */
export function deleteScenario(name, storage) {
  if (typeof name !== 'string' || !name) return { ok: false, error: 'invalid-name' };
  const read = readDocument(storage);
  if (!read.ok) return { ok: false, error: read.error };
  const deleted = Object.hasOwn(read.document.scenarios, name);
  if (!deleted) return { ok: true, deleted: false };
  delete read.document.scenarios[name];
  const written = writeDocument(read.document, storage);
  return written.ok ? { ok: true, deleted: true } : { ...written, deleted: false };
}
