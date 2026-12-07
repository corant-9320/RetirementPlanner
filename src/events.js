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
import { buildDate, buildMoney, buildDelete } from './listControls.js';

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
 */
export function renderEvents(listEl, events, kind, onChanged) {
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

    row.append(date, desc, amount, del);
    listEl.appendChild(row);
  });
}

/** Add a new blank entry of the given kind dated this quarter and trigger re-render. */
export function addEvent(events, kind, onChanged) {
  events.push({ fractYear: currentFractYear(), amount: 0, description: '', currency: 'GBP', kind });
  onChanged();
}
