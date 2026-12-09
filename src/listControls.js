/**
 * DOM building blocks shared by the list editors (drawdown lines, UK spending
 * lines, moving costs, ad hoc entries).
 */

import { formatMoney } from './utils.js';
import { attachMoneyFormatting } from './form.js';

export const QUARTERS = [['Q1', '0'], ['Q2', '0.25'], ['Q3', '0.5'], ['Q4', '0.75']];

export const ANCHOR_LABELS = Object.freeze({
  ukMove: 'UK move',
  ukPurchase: 'UK purchase',
  statePension: 'State pension',
  onePension: 'One pension',
  bothPensions: 'Both pensions',
  custom: 'Date',
});

function quarterSelect(id, label, value) {
  const select = document.createElement('select');
  if (id) select.id = id;
  select.setAttribute('aria-label', label);
  QUARTERS.forEach(([text, val]) => {
    const option = document.createElement('option');
    option.value = val;
    option.textContent = text;
    if (val === value) option.selected = true;
    select.appendChild(option);
  });
  return select;
}

/**
 * Start control for a schedule line: an anchor select ("UK move", "State
 * pension", ..., "Date") followed by year + quarter. When anchored, the year
 * and quarter are read-only and show the derived plan date; switching to
 * "Date" keeps the date that was shown so it can be edited from there.
 * @param {object} line - Mutable raw line ({anchor, year, quarter, ...})
 * @param {{ids:{anchor:string,year:string,quarter:string}, label:string, anchors:string[], getDates:Function}} options
 */
export function buildLineStart(line, { ids, label, anchors, getDates }) {
  const wrap = document.createElement('div');
  wrap.className = 'line-start';

  const anchorSel = document.createElement('select');
  anchorSel.id = ids.anchor;
  anchorSel.className = 'anchor-select';
  anchorSel.setAttribute('aria-label', `${label} starts at`);
  anchors.forEach(anchor => {
    const option = document.createElement('option');
    option.value = anchor;
    option.textContent = ANCHOR_LABELS[anchor];
    if (anchor === line.anchor) option.selected = true;
    anchorSel.appendChild(option);
  });

  const yq = document.createElement('div');
  yq.className = 'yq-wrap';
  const yearInp = document.createElement('input');
  yearInp.className = 'plain';
  yearInp.type = 'number';
  yearInp.id = ids.year;
  yearInp.placeholder = 'Year';
  yearInp.setAttribute('aria-label', `${label} start year`);
  const qSel = quarterSelect(ids.quarter, `${label} start quarter`, line.quarter);
  yq.append(yearInp, qSel);

  const sync = () => {
    const custom = anchorSel.value === 'custom';
    yearInp.disabled = !custom;
    qSel.disabled = !custom;
    if (custom) {
      yearInp.value = line.year;
      qSel.value = line.quarter;
    } else {
      showDate(yearInp, qSel, getDates()[anchorSel.value]);
    }
  };

  anchorSel.addEventListener('change', () => {
    if (anchorSel.value === 'custom' && line.anchor !== 'custom') {
      // Start editing from the date that was on screen.
      line.year = yearInp.value;
      line.quarter = qSel.value;
    }
    line.anchor = anchorSel.value;
    sync();
  });
  yearInp.addEventListener('change', () => { line.year = yearInp.value; });
  qSel.addEventListener('change', () => { line.quarter = qSel.value; });

  wrap.append(anchorSel, yq);
  sync();
  return wrap;
}

function showDate(yearInp, qSel, fy) {
  if (Number.isFinite(fy)) {
    const year = Math.floor(fy);
    yearInp.value = String(year);
    qSel.value = String(Math.round((fy - year) * 4) / 4);
  } else {
    yearInp.value = '';
  }
}

/** Update the read-only dates of every anchored line under root. */
export function refreshAnchoredDates(root, dates) {
  root.querySelectorAll('.line-start').forEach(wrap => {
    const anchorSel = wrap.querySelector('.anchor-select');
    if (!anchorSel || anchorSel.value === 'custom') return;
    showDate(wrap.querySelector('input'), wrap.querySelector('.yq-wrap select'), dates[anchorSel.value]);
  });
}

/** Plain year + quarter for an entry with its own fractional-year date. */
export function buildDate(fractYear, { ids, label, onChange }) {
  const yq = document.createElement('div');
  yq.className = 'yq-wrap';
  const yearInp = document.createElement('input');
  yearInp.className = 'plain';
  yearInp.type = 'number';
  if (ids.year) yearInp.id = ids.year;
  yearInp.placeholder = 'Year';
  yearInp.setAttribute('aria-label', `${label} year`);
  const year = Math.floor(fractYear);
  yearInp.value = Number.isFinite(year) ? String(year) : '';
  const frac = Number.isFinite(fractYear) ? String(Math.round((fractYear - year) * 4) / 4) : '0';
  const qSel = quarterSelect(ids.quarter, `${label} quarter`, frac);
  const update = () => {
    const text = yearInp.value.trim();
    const y = text === '' ? NaN : Number(text);
    onChange(Number.isFinite(y) ? y + Number(qSel.value) : NaN);
  };
  yearInp.addEventListener('change', update);
  qSel.addEventListener('change', update);
  yq.append(yearInp, qSel);
  return yq;
}

/**
 * Money input with a £/€ toggle. The amount is reported on blur as a number
 * (NaN when blank). With nonNegative, a typed minus sign is dropped: the entry's
 * kind, not its sign, says whether it is a cost.
 */
export function buildMoney({ id, label, value, currency, nonNegative = false, onAmount, onCurrency }) {
  const wrap = document.createElement('div');
  wrap.className = 'money-wrap';
  const input = document.createElement('input');
  input.type = 'text';
  if (id) input.id = id;
  input.value = formatMoney(value);
  input.placeholder = 'Amount';
  input.setAttribute('aria-label', label);
  attachMoneyFormatting(input);
  if (nonNegative) {
    input.addEventListener('input', () => { input.value = input.value.replace(/-/g, ''); });
  }
  // Commit on change (fires before the document-level history listener) and
  // on blur, so the list state is current whenever a snapshot is taken.
  const commit = () => {
    const text = input.value.replace(/,/g, '').trim();
    onAmount(text === '' ? NaN : Number(text));
  };
  input.addEventListener('change', commit);
  input.addEventListener('blur', commit);

  const toggle = document.createElement('div');
  toggle.className = 'cur-toggle';
  toggle.setAttribute('role', 'group');
  toggle.setAttribute('aria-label', `Currency for ${label}`);
  let selected = currency;
  const updatePressed = () => {
    toggle.querySelectorAll('button').forEach(button => {
      const on = button.dataset.cur === selected;
      button.classList.toggle('active', on);
      button.setAttribute('aria-pressed', String(on));
    });
  };
  ['EUR', 'GBP'].forEach(cur => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = cur === 'GBP' ? '\u00A3' : '\u20AC';
    button.dataset.cur = cur;
    button.setAttribute('aria-label', `Use ${cur} for ${label}`);
    button.addEventListener('click', () => {
      selected = cur;
      onCurrency(cur);
      updatePressed();
    });
    toggle.appendChild(button);
  });
  updatePressed();
  wrap.append(input, toggle);
  return wrap;
}

/** Compact "+" button that adds a row after the one it sits on. */
export function buildAdd(label, onClick) {
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'btn-sm btn-add';
  add.textContent = '+';
  add.title = label;
  add.setAttribute('aria-label', label);
  add.addEventListener('click', onClick);
  return add;
}

/** Lone add button shown in place of the rows when a list is empty. */
export function buildEmptyAdd({ id, text, label, onClick }) {
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'btn-sm';
  if (id) add.id = id;
  add.textContent = `\uFF0B ${text}`;
  add.setAttribute('aria-label', label || text);
  add.addEventListener('click', onClick);
  return add;
}
export function buildDelete(label, onClick) {
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'btn-sm btn-del';
  del.textContent = '\u2715';
  del.setAttribute('aria-label', label);
  del.addEventListener('click', onClick);
  return del;
}
