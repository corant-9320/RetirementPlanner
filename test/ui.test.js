/**
 * Page-level smoke test: loads index.html and src/main.js in jsdom with an
 * in-memory localStorage, then drives the panel the way a user would.
 * Use this (not an ad hoc script) to check UI wiring after panel changes.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { PENSION_ACCOUNT_IDS } from '../src/pensionAccounts.js';
import { STORAGE_KEY, STORAGE_SCHEMA_VERSION } from '../src/storage.js';
import { FOLD_STORAGE_KEY, initFolding } from '../src/folding.js';

const html = (await readFile(new URL('../index.html', import.meta.url), 'utf8'))
  .replace(/<script[^>]*src="\/src\/main\.js"[^>]*><\/script>/, '');
const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true });
const { window } = dom;
const doc = window.document;

// A schema-v6 "Default" scenario (drawdown lines have no phase yet), so
// startup exercises the migration as well as the rendering.
const accounts = Object.fromEntries(PENSION_ACCOUNT_IDS.map((id, i) => [id, i === 0 ? '200,000' : '0']));
const v6Default = {
  fieldCurrency: {},
  rawValues: { spUser: '11,500', spUser2: '0', spSpouse: '11,500', ...accounts },
  plainValues: { houseSaleYear: '2040', rentMonths: '12', spUserYear: '2041', spUser2Year: '2041', spSpouseYear: '2043' },
  selectValues: { houseSaleQ: '0', spUserQ: '0', spUser2Q: '0', spSpouseQ: '0' },
  events: [],
  repeatingCosts: [],
  drawdowns: [
    { anchor: 'ukMove', year: '', quarter: '0', rate: '5.0' },
    { anchor: 'statePension', year: '', quarter: '0', rate: '3.0' },
    { anchor: 'custom', year: '2045', quarter: '0', rate: '2.0' },
  ],
  ukSpending: [{ period: 'pre', anchor: 'ukMove', year: '', quarter: '0', amount: '40,000', currency: 'GBP' }],
  ukMoveCosts: [],
  purchaseMoveCosts: [],
};
const store = new Map([[STORAGE_KEY, JSON.stringify({ version: 6, scenarios: { Default: v6Default } })]]);
const localStorage = {
  getItem: key => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => { store.set(key, String(value)); },
  removeItem: key => { store.delete(key); },
};

Object.defineProperty(window, 'localStorage', { value: localStorage });
Object.assign(globalThis, { window, document: doc, localStorage, HTMLElement: window.HTMLElement, Node: window.Node });
globalThis.confirm = () => true;
globalThis.requestAnimationFrame = callback => setTimeout(callback, 0);
window.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => ({ width: 0 }) });
// Status messages clear themselves on a timer; don't let those keep the test process alive.
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...args) => {
  const timer = realSetTimeout(fn, ms, ...args);
  timer.unref?.();
  return timer;
};

await import('../src/main.js');

const section = phase => doc.querySelector(`[data-phase="${phase}"]`);
const drawdownRows = phase => [...section(phase).querySelectorAll('.drawdown-row')].map(row => ({
  anchor: row.querySelector('.line-start').dataset.anchor || 'custom',
  year: row.querySelector('[id^="drawdown-year-"]').value,
  rate: row.querySelector('[id^="drawdown-rate-"]').value,
}));
const status = () => doc.getElementById('save-status').textContent;

test('sections are numbered in life-plan order with no tax section', () => {
  const titles = [...doc.querySelectorAll('.section-title')].map(el => el.textContent.trim());
  const numbered = titles.filter(title => /^\d/.test(title));
  assert.deepEqual(numbered.slice(2), ['3 Pre-Pension', '4 UK: renting', '5 UK: house purchase', '6 One Pension', '7 Both Pensions']);
  assert.ok(!titles.includes('Tax'));
  assert.equal(doc.querySelectorAll('[id^="tax"]').length, 0);
});

test('startup loads and runs the saved Default scenario, placing drawdown lines in their phase', () => {
  assert.equal(status(), 'Loaded "Default"');
  assert.equal(doc.getElementById('form-errors').hidden, true);
  assert.ok(doc.querySelectorAll('#results tr').length > 0);
  assert.deepEqual(drawdownRows('pre'), [{ anchor: 'ukMove', year: '2040', rate: '5.0' }]);
  // The first line of each phase is pinned to the phase start.
  assert.deepEqual(drawdownRows('one'), [{ anchor: 'onePension', year: '2041', rate: '3.0' }]);
  assert.deepEqual(drawdownRows('both'), [{ anchor: 'bothPensions', year: '2043', rate: '2.0' }]);
  // Each phase also has its spending list (empty phases got a starter row on load).
  for (const phase of ['pre', 'one', 'both']) {
    assert.equal(section(phase).querySelectorAll(`#spending-${phase}-list .spending-row`).length, 1, phase);
  }
});

test('"+", delete and the empty-phase add button work within one phase', () => {
  section('both').querySelector('.drawdown-row .btn-add').click();
  assert.deepEqual(drawdownRows('both').map(row => row.anchor), ['bothPensions', 'custom']);
  assert.deepEqual(drawdownRows('both').map(row => row.year), ['2043', '2044']);

  section('one').querySelector('.drawdown-row .btn-del').click();
  assert.deepEqual(drawdownRows('one'), []);
  const add = doc.getElementById('btn-add-drawdown-one');
  assert.ok(add, 'empty phase shows an add button');
  add.click();
  assert.deepEqual(drawdownRows('one').map(row => row.anchor), ['onePension']);
});

test('saving writes the current schema with a phase on every drawdown line and no tax fields', () => {
  doc.getElementById('btn-save').click();
  const saved = JSON.parse(store.get(STORAGE_KEY));
  assert.equal(saved.version, STORAGE_SCHEMA_VERSION);
  // Lines added to an empty phase go to the end of the list; order across phases doesn't matter.
  assert.deepEqual(saved.scenarios.Default.drawdowns.map(line => line.period).sort(), ['both', 'both', 'one', 'pre']);
  assert.deepEqual(Object.keys(saved.scenarios.Default.plainValues).filter(key => key.startsWith('tax')), []);
});

test('private pension inputs sit at the bottom of section 2', () => {
  const moveSection = doc.querySelector('[data-fold="uk-move"]');
  assert.ok(moveSection.querySelector('#pension'));
  assert.ok(moveSection.querySelector('#pensionRate'));
  assert.ok(moveSection.querySelector('.pension-accounts'));
  // Pot, return rate and the accounts toggle share the last row.
  const lastRow = moveSection.lastElementChild;
  assert.ok(lastRow.contains(doc.getElementById('pension')));
  assert.ok(lastRow.contains(doc.getElementById('pensionRate')));
  assert.equal(lastRow.lastElementChild.className, 'pension-accounts');
});

test('labels sit beside their controls, with no column heads above rows', () => {
  assert.equal(doc.querySelectorAll('.sp-head, .line-head, .repeat-head, .pension-account-heading').length, 0);
  doc.getElementById('btn-add-repeating-cost').click();
  assert.equal(doc.querySelectorAll('#repeating-costs-list .repeat-row').length, 1);
  assert.equal(doc.querySelectorAll('#repeating-costs-list .line-head').length, 0);
  doc.querySelector('#repeating-costs-list .btn-del').click();
  // Percent fields carry a % suffix like money fields carry a currency.
  for (const id of ['savingsRate', 'houseGrowth', 'pensionRate']) {
    assert.equal(doc.getElementById(id).closest('.unit-wrap').querySelector('.unit').textContent, '%', id);
  }
  const rate = section('pre').querySelector('[id^="drawdown-rate-"]');
  assert.equal(rate.closest('.unit-wrap').querySelector('.unit').textContent, '%');
});

test('the Refresh button sits next to Auto-refresh and runs the simulation', () => {
  const run = doc.getElementById('btn-run');
  assert.equal(run.textContent.trim(), 'Refresh');
  assert.equal(run.previousElementSibling, doc.getElementById('auto-refresh').closest('label'));
  doc.getElementById('results').replaceChildren();
  run.click();
  assert.ok(doc.querySelectorAll('#results tr').length > 0);
  assert.equal(doc.querySelectorAll('.btn-optimise').length, 0);
});

test('phase lists sit side by side, labelled Expenditure and Drawdown, with no anchor dropdowns', () => {
  const labels = [...section('pre').querySelectorAll('.phase-lists .list-label .line-title')].map(el => el.textContent);
  assert.deepEqual(labels, ['Expenditure / yr', 'Drawdown / yr']);
  assert.equal(doc.querySelectorAll('.anchor-select').length, 0);
  // First row read-only, later rows editable.
  const years = [...section('both').querySelectorAll('[id^="drawdown-year-"]')];
  assert.deepEqual(years.map(el => el.disabled), [true, false]);
});

test('numbered sections fold and the state is remembered', () => {
  const nl = doc.querySelector('[data-fold="nl"]');
  const toggle = nl.querySelector('.fold-toggle');
  assert.equal(doc.querySelectorAll('.fold-toggle').length, 7);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  nl.querySelector('.section-title').click();
  assert.ok(nl.classList.contains('folded'));
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.deepEqual(JSON.parse(store.get(FOLD_STORAGE_KEY)), ['nl']);

  // A new page load restores the folded state.
  const fresh = doc.createElement('div');
  fresh.innerHTML = '<div class="section" data-fold="nl"><div class="section-title">1 NL</div><div class="row"></div></div>';
  initFolding(fresh);
  assert.ok(fresh.querySelector('[data-fold="nl"]').classList.contains('folded'));

  toggle.click();
  assert.ok(!nl.classList.contains('folded'));
  assert.deepEqual(JSON.parse(store.get(FOLD_STORAGE_KEY)), []);
});
test('current savings and section 1 money are shown in EUR, every other amount in GBP, with no currency toggles', () => {
  assert.equal(doc.querySelectorAll('.cur-toggle').length, 0);
  const symbol = el => el.closest('.money-wrap').querySelector('.currency-static').textContent;
  const nl = doc.querySelector('[data-fold="nl"]');
  const eurInputs = [...nl.querySelectorAll('.money-wrap input'), doc.getElementById('savings')];
  assert.ok(eurInputs.length > 0);
  assert.ok(eurInputs.every(input => symbol(input) === '€'));
  const others = [...doc.querySelectorAll('.money-wrap input')]
    .filter(input => !nl.contains(input) && input.id !== 'savings');
  assert.ok(others.some(input => input.closest('.spending-row')), 'list amounts are included');
  assert.ok(others.every(input => symbol(input) === '£'));
  assert.equal(doc.getElementById('spIncrease'), null);
  assert.equal(doc.getElementById('borrowRate'), null);
});