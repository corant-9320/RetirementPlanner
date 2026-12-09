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
