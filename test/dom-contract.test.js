import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { FIELD_SCHEMA } from '../src/form.js';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('every registered form field has exactly one matching HTML control', () => {
  const registered = new Set();
  for (const field of FIELD_SCHEMA) {
    assert.equal(registered.has(field.id), false, `duplicate registry field: ${field.id}`);
    registered.add(field.id);
    const matches = html.match(new RegExp(`<(?:input|select|textarea)\\b[^>]*\\bid=["']${field.id}["']`, 'g')) || [];
    assert.equal(matches.length, 1, `${field.id} must occur exactly once`);
  }
});

test('application shell contains required accessible output and workflow targets', () => {
  for (const id of [
    'costs-list', 'receipts-list', 'form-errors', 'nw-chart', 'chart-summary',
    'results', 'save-status', 'save-select', 'btn-run', 'btn-save', 'btn-delete',
    'btn-undo', 'btn-redo',
    'uk-move-costs-list',
    'purchase-move-costs-list',
    'derived-purchase-date',
  ]) {
    assert.match(html, new RegExp(`id=["']${id}["']`), `missing #${id}`);
  }
  // Negative savings show only as red table rows: no warnings area above the chart.
  assert.doesNotMatch(html, /id=["']warnings["']/);
  // Choosing a scenario in the dropdown loads it, so there is no Load button.
  assert.doesNotMatch(html, /id=["']btn-load["']/);
  // Undo/redo live with the editing controls, not in the save bar.
  const saveBar = html.match(/<div id="save-bar">[\s\S]*?<div id="left-inner">/)[0];
  assert.doesNotMatch(saveBar, /btn-undo|btn-redo/);
  assert.doesNotMatch(html, /Protected by IP lock/i);
  assert.match(html, /id=["']auto-refresh["']/);
  assert.match(html, /Auto-refresh/);
});

test('the panel follows the life plan: NL, move, renting, purchase, pension phases with their state pensions, spending and drawdown, ad hoc costs and receipts', () => {
  // The private pension inputs sit at the bottom of the move section (2).
  // Pre-Pension (3) starts at the UK move, so it comes straight after section 2.
  const order = ['id="salary"', 'id="houseSaleYear"', 'id="uk-move-costs-list"', 'id="pensionRate"',
    'data-phase="pre"', 'id="rentMonths"', 'id="housePurchasePrice"',
    'data-phase="one"', 'id="spUser"', 'id="spUser2"',
    'data-phase="both"', 'id="spSpouse"',
    'id="costs-list"', 'id="receipts-list"'];
  assert.doesNotMatch(html, /stage">8</);
  const positions = order.map(marker => html.indexOf(marker));
  positions.forEach((position, i) => assert.ok(position > 0, order[i]));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
  // The purchase date is derived, not entered.
  assert.doesNotMatch(html, /id=["']housePurchaseYear["']/);
  // Costs and receipts are separate lists, not one list with a type dropdown.
  assert.doesNotMatch(html, /id=["']events-list["']/);
  // The drawdown note has been removed; the spending periods are split into
  // pre-pension, one-pension and both-pensions groups.
  assert.doesNotMatch(html, /No drawdown while in NL/);
  // The three phases are numbered top-level sections; there is no
  // "UK spending periods" wrapper and no Tax section.
  assert.match(html, /<span class="stage">3<\/span> Pre-Pension</);
  assert.match(html, /<span class="stage">4<\/span> UK: renting</);
  assert.match(html, /<span class="stage">5<\/span> UK: house purchase</);
  assert.match(html, /<span class="stage">6<\/span> One Pension</);
  assert.match(html, /<span class="stage">7<\/span> Both Pensions</);
  assert.doesNotMatch(html, /UK spending periods/);
  assert.doesNotMatch(html, /section-title">Tax</);
  assert.doesNotMatch(html, /id=["']tax/);
  // Group titles carry no dates, there is no separate State pensions section,
  // and rows are added with a "+" on each row, not a button under each group.
  assert.doesNotMatch(html, /\(starts Q/);
  assert.doesNotMatch(html, />\s*State pensions\s*</);
  assert.doesNotMatch(html, /btn-add-spending/);
  // No list has a static "Add ..." button under it: each row carries its own "+".
  assert.doesNotMatch(html, /id=["']btn-add-/);
});

test('each state pension sits in the spending group it starts', () => {
  const group = id => {
    const at = html.indexOf(`id="${id}"`);
    const starts = ['Pre-Pension', 'One Pension', 'Both Pensions'].map(title => html.indexOf(`</span> ${title}<`));
    return starts.filter(start => start >= 0 && start < at).length - 1;
  };
  assert.equal(group('spUser'), 1);
  assert.equal(group('spUser2'), 1);
  // No state-pension increase or borrowing-rate inputs, and no currency toggles.
  assert.doesNotMatch(html, /id="(spIncrease|borrowRate)"/);
  assert.doesNotMatch(html, /cur-toggle/);
  assert.equal(group('spSpouse'), 2);
  // Spending and drawdown lists are added to each phase by mountPhaseLists()
  // (covered by test/ui.test.js), so the page has no static list containers.
  assert.doesNotMatch(html, /id=["'](spending|drawdowns)[-\w]*-list["']/);
});
