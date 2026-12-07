/**
 * Ad hoc one-off entries: rendering and state management.
 *
 * Each entry is {fractYear, amount, description, currency, kind}. The amount is
 * entered as a positive number and `kind` ('cost' | 'receipt') gives its
 * direction, so the sign cannot be got wrong. readParams() turns it into the
 * signed domain event.
 */

import { currentFractYear } from './utils.js';
import { buildDate, buildMoney, buildDelete } from './listControls.js';

export function eventControlId(index, part) {
  return `event-${part}-${index}`;
}

/**
 * Render the events list into the given container element.
 * @param {HTMLElement} listEl - The container to render into
 * @param {Array} events - Mutable events array
 * @param {Function} onChanged - Called after events are added or removed
 */
export function renderEvents(listEl, events, onChanged) {
  listEl.replaceChildren();

  events.forEach((ev, i) => {
    const n = i + 1;
    const row = document.createElement('div');
    row.className = 'event-row';

    const date = buildDate(ev.fractYear, {
      ids: { year: eventControlId(i, 'fractYear'), quarter: eventControlId(i, 'quarter') },
      label: `Entry ${n}`,
      onChange: value => { ev.fractYear = value; },
    });

    const kind = document.createElement('select');
    kind.id = eventControlId(i, 'kind');
    kind.className = 'kind-select';
    kind.setAttribute('aria-label', `Entry ${n} type`);
    [['cost', 'Cost'], ['receipt', 'Receipt']].forEach(([value, text]) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = text;
      if (value === ev.kind) option.selected = true;
      kind.appendChild(option);
    });
    kind.addEventListener('change', () => { ev.kind = kind.value; });

    const desc = document.createElement('input');
    desc.className = 'plain';
    desc.type = 'text';
    desc.id = eventControlId(i, 'description');
    desc.value = ev.description;
    desc.placeholder = 'Description';
    desc.setAttribute('aria-label', `Entry ${n} description`);
    desc.addEventListener('change', () => { ev.description = desc.value; });

    const amount = buildMoney({
      id: eventControlId(i, 'amount'),
      label: `Entry ${n} amount`,
      value: ev.amount,
      currency: ev.currency,
      nonNegative: true,
      onAmount: value => { ev.amount = value; },
      onCurrency: cur => { ev.currency = cur; },
    });

    const del = buildDelete(`Delete entry ${n}${ev.description ? `: ${ev.description}` : ''}`, () => {
      events.splice(i, 1);
      onChanged();
    });

    row.append(date, kind, desc, amount, del);
    listEl.appendChild(row);
  });
}

/** Add a new blank cost dated this quarter and trigger re-render. */
export function addEvent(events, onChanged) {
  events.push({ fractYear: currentFractYear(), amount: 0, description: '', currency: 'GBP', kind: 'cost' });
  onChanged();
}
