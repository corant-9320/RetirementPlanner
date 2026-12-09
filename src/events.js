/**
 * Ad hoc one-off entries: rendering and state management.
 *
 * Each entry is {fractYear, amount, description, currency, kind}. Costs and
 * receipts are entered in separate lists as positive amounts; `kind`
 * ('cost' | 'receipt') records which list an entry belongs to, so the sign
 * cannot be got wrong. readParams() turns it into the signed domain event.
 * All entries share one array; control ids use the index in that array so
 * validation errors can point at the right control.
 */

import { currentFractYear } from './utils.js';
import { buildDate, buildMoney, buildAdd, buildEmptyAdd, buildDelete } from './listControls.js';
import { REPEAT_FREQUENCIES, DEFAULT_REPEAT_FREQUENCY } from './repeating.js';

export function eventControlId(index, part) {
  return `event-${part}-${index}`;
}

const KIND_LABEL = { cost: 'Cost', receipt: 'Receipt' };

/**
 * Render the entries of one kind into the given container element.
 * @param {HTMLElement} listEl - The container to render into
 * @param {Array} events - Mutable array holding entries of both kinds
 * @param {'cost'|'receipt'} kind - Which entries this list shows
 * @param {Function} onChanged - Called after entries are added or removed
 * @param {{emptyId?:string}} [options] - Id of the add button shown when the list is empty
 *
 * Every row ends with a "+" that adds an entry directly below it; an empty
 * list shows a single add button instead.
 */
export function renderEvents(listEl, events, kind, onChanged, { emptyId } = {}) {
  listEl.replaceChildren();
  let n = 0;

  events.forEach((ev, i) => {
    if ((ev.kind === 'receipt' ? 'receipt' : 'cost') !== kind) return;
    n += 1;
    const name = `${KIND_LABEL[kind]} ${n}`;
    const row = document.createElement('div');
    row.className = 'event-row';

    const date = buildDate(ev.fractYear, {
      ids: { year: eventControlId(i, 'fractYear'), quarter: eventControlId(i, 'quarter') },
      label: name,
      onChange: value => { ev.fractYear = value; },
    });

    const desc = document.createElement('input');
    desc.className = 'plain';
    desc.type = 'text';
    desc.id = eventControlId(i, 'description');
    desc.value = ev.description;
    desc.placeholder = 'Description';
    desc.setAttribute('aria-label', `Ad hoc ${name.toLowerCase()} description`);
    desc.addEventListener('change', () => { ev.description = desc.value; });

    const amount = buildMoney({
      id: eventControlId(i, 'amount'),
      label: `Ad hoc ${name.toLowerCase()} amount`,
      value: ev.amount,
      currency: ev.currency,
      nonNegative: true,
      onAmount: value => { ev.amount = value; },
      onCurrency: cur => { ev.currency = cur; },
    });

    const del = buildDelete(`Delete ad hoc ${name.toLowerCase()}${ev.description ? `: ${ev.description}` : ''}`, () => {
      events.splice(i, 1);
      onChanged();
    });

    const add = buildAdd(`Add an ad hoc ${kind} after ${name.toLowerCase()}`, () => addEvent(events, kind, onChanged, i));

    row.append(date, desc, amount, del, add);
    listEl.appendChild(row);
  });

  if (n === 0) {
    listEl.appendChild(buildEmptyAdd({
      id: emptyId,
      text: `Add ${kind}`,
      label: `Add ad hoc ${kind}`,
      onClick: () => addEvent(events, kind, onChanged),
    }));
  }
}

/**
 * Add a new blank entry of the given kind dated this quarter and trigger
 * re-render. With afterIndex it is inserted directly after that entry.
 */
export function addEvent(events, kind, onChanged, afterIndex = -1) {
  const entry = { fractYear: currentFractYear(), amount: 0, description: '', currency: 'GBP', kind };
  if (afterIndex >= 0 && afterIndex < events.length) events.splice(afterIndex + 1, 0, entry);
  else events.push(entry);
  onChanged();
}

// ── Ad hoc repeating costs ──────────────────────
// Each entry is {startFY, endFY, frequency, amount, description, currency}:
// a positive cost paid at the start date and then every period up to and
// including the end date.

export function repeatControlId(index, part) {
  return `repeat-${part}-${index}`;
}

/** Years a new repeating cost runs for by default. */
const DEFAULT_REPEAT_YEARS = 10;

/**
 * Render the repeating costs into the given container element. Rows end with
 * a "+" that adds an entry below; an empty list shows a single add button.
 * @param {HTMLElement} listEl
 * @param {Array} costs - Mutable array of repeating costs
 * @param {Function} onChanged - Called after entries are added or removed
 * @param {{emptyId?:string}} [options]
 */
export function renderRepeatingCosts(listEl, costs, onChanged, { emptyId } = {}) {
  listEl.replaceChildren();

  if (costs.length === 0) {
    listEl.appendChild(buildEmptyAdd({
      id: emptyId,
      text: 'Add repeating cost',
      label: 'Add ad hoc repeating cost',
      onClick: () => addRepeatingCost(costs, onChanged),
    }));
    return;
  }

  const head = document.createElement('div');
  head.className = 'line-head repeat-head';
  head.setAttribute('aria-hidden', 'true');
  ['From', 'To (incl.)', 'Every', '', ''].forEach(text => {
    const span = document.createElement('span');
    span.textContent = text;
    head.appendChild(span);
  });
  listEl.appendChild(head);

  costs.forEach((cost, i) => {
    const name = `Repeating cost ${i + 1}`;
    const lower = name.toLowerCase();
    const row = document.createElement('div');
    row.className = 'repeat-row';

    const start = buildDate(cost.startFY, {
      ids: { year: repeatControlId(i, 'startFY'), quarter: repeatControlId(i, 'startQ') },
      label: `${name} from`,
      onChange: value => { cost.startFY = value; },
    });
    start.classList.add('repeat-start');

    const end = buildDate(cost.endFY, {
      ids: { year: repeatControlId(i, 'endFY'), quarter: repeatControlId(i, 'endQ') },
      label: `${name} to`,
      onChange: value => { cost.endFY = value; },
    });
    end.classList.add('repeat-end');

    const freq = document.createElement('select');
    freq.className = 'repeat-frequency';
    freq.id = repeatControlId(i, 'frequency');
    freq.setAttribute('aria-label', `${name} frequency`);
    REPEAT_FREQUENCIES.forEach(({ key, label }) => {
      const option = document.createElement('option');
      option.value = key;
      option.textContent = label;
      if (key === cost.frequency) option.selected = true;
      freq.appendChild(option);
    });
    freq.addEventListener('change', () => { cost.frequency = freq.value; });

    const desc = document.createElement('input');
    desc.className = 'plain repeat-description';
    desc.type = 'text';
    desc.id = repeatControlId(i, 'description');
    desc.value = cost.description;
    desc.placeholder = 'Description';
    desc.setAttribute('aria-label', `Ad hoc ${lower} description`);
    desc.addEventListener('change', () => { cost.description = desc.value; });

    const amount = buildMoney({
      id: repeatControlId(i, 'amount'),
      label: `Ad hoc ${lower} amount each time`,
      value: cost.amount,
      currency: cost.currency,
      nonNegative: true,
      onAmount: value => { cost.amount = value; },
      onCurrency: cur => { cost.currency = cur; },
    });
    amount.classList.add('repeat-amount');

    const del = buildDelete(`Delete ad hoc ${lower}${cost.description ? `: ${cost.description}` : ''}`, () => {
      costs.splice(i, 1);
      onChanged();
    });

    const add = buildAdd(`Add an ad hoc repeating cost after ${lower}`, () => addRepeatingCost(costs, onChanged, i));

    row.append(start, end, freq, del, add, desc, amount);
    listEl.appendChild(row);
  });
}

/**
 * Add a blank yearly repeating cost from this quarter for ten years and
 * trigger re-render. With afterIndex it is inserted directly after that entry.
 */
export function addRepeatingCost(costs, onChanged, afterIndex = -1) {
  const startFY = currentFractYear();
  const entry = {
    startFY,
    endFY: startFY + DEFAULT_REPEAT_YEARS,
    frequency: DEFAULT_REPEAT_FREQUENCY,
    amount: 0,
    description: '',
    currency: 'GBP',
  };
  if (afterIndex >= 0 && afterIndex < costs.length) costs.splice(afterIndex + 1, 0, entry);
  else costs.push(entry);
  onChanged();
}