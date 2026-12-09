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
  anchor: row.querySelector('.anchor-select').value,
  year: row.querySelector('[id^="drawdown-year-"]').value,
  rate: row.querySelector('[id^="drawdown-rate-"]').value,
}));
const status = () => doc.getElementById('save-status').textContent;

test('sections are numbered in life-plan order with no tax section', () => {
  const titles = [...doc.querySelectorAll('.section-title')].map(el => el.textContent.trim());
  const numbered = titles.filter(title => /^\d/.test(title));
  assert.deepEqual(numbered.slice(4), ['5 Pre-Pension', '6 One Pension', '7 Both Pensions', '8 Private pension']);
  assert.ok(!titles.includes('Tax'));
  assert.equal(doc.querySelectorAll('[id^="tax"]').length, 0);
});

test('startup loads and runs the saved Default scenario, placing drawdown lines in their phase', () => {
  assert.equal(status(), 'Loaded "Default"');
  assert.equal(doc.getElementById('form-errors').hidden, true);
  assert.ok(doc.querySelectorAll('#results tr').length > 0);
  assert.deepEqual(drawdownRows('pre'), [{ anchor: 'ukMove', year: '2040', rate: '5.0' }]);
  assert.deepEqual(drawdownRows('one'), [{ anchor: 'statePension', year: '2041', rate: '3.0' }]);
  assert.deepEqual(drawdownRows('both'), [{ anchor: 'custom', year: '2045', rate: '2.0' }]);
  // Each phase also has its spending list (empty phases got a starter row on load).
  for (const phase of ['pre', 'one', 'both']) {
    assert.equal(section(phase).querySelectorAll(`#spending-${phase}-list .spending-row`).length, 1, phase);
  }
});

test('"+", delete and the empty-phase add button work within one phase', () => {
  section('both').querySelector('.drawdown-row .btn-add').click();
  assert.deepEqual(drawdownRows('both').map(row => row.year), ['2045', '2046']);

  section('one').querySelector('.drawdown-row .btn-del').click();
  assert.deepEqual(drawdownRows('one'), []);
  const add = doc.getElementById('btn-add-drawdown-one');
  assert.ok(add, 'empty phase shows an add button');
  add.click();
  assert.deepEqual(drawdownRows('one').map(row => row.anchor), ['onePension']);
});

test('"Find lowest" names the line by its phase', () => {
  section('both').querySelector('.btn-optimise').click();
  assert.match(status(), /Both Pensions drawdown line 1/);
});

test('saving writes the current schema with a phase on every drawdown line and no tax fields', () => {
  doc.getElementById('btn-save').click();
  const saved = JSON.parse(store.get(STORAGE_KEY));
  assert.equal(saved.version, STORAGE_SCHEMA_VERSION);
  // Lines added to an empty phase go to the end of the list; order across phases doesn't matter.
  assert.deepEqual(saved.scenarios.Default.drawdowns.map(line => line.period).sort(), ['both', 'both', 'one', 'pre']);
  assert.deepEqual(Object.keys(saved.scenarios.Default.plainValues).filter(key => key.startsWith('tax')), []);
});
