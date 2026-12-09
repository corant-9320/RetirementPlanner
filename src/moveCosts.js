/**
 * Moving-cost lists. Entries are positive amounts with no date of their own:
 * each list is dated by its move (the UK move, or the UK house purchase).
 */

import { buildMoney, buildAdd, buildEmptyAdd, buildDelete } from './listControls.js';

export function moveCostControlId(list, index, part) {
  return `${list}-${part}-${index}`;
}

/**
 * @param {HTMLElement} listEl
 * @param {Array} costs - Mutable {description, amount, currency} entries
 * @param {{list:string, label:string, onChanged:Function, emptyId?:string}} options
 *   Every row ends with a "+" that adds a cost below it; an empty list shows
 *   a single add button (with id emptyId) instead.
 */
export function renderMoveCosts(listEl, costs, { list, label, onChanged, emptyId }) {
  listEl.replaceChildren();
  costs.forEach((cost, i) => {
    const n = i + 1;
    const row = document.createElement('div');
    row.className = 'cost-row';
    const desc = document.createElement('input');
    desc.className = 'plain';
    desc.type = 'text';
    desc.id = moveCostControlId(list, i, 'description');
    desc.value = cost.description;
    desc.placeholder = 'Description';
    desc.setAttribute('aria-label', `${label} ${n} description`);
    desc.addEventListener('change', () => { cost.description = desc.value; });
    const amount = buildMoney({
      id: moveCostControlId(list, i, 'amount'),
      label: `${label} ${n} amount`,
      value: cost.amount,
      currency: cost.currency,
      nonNegative: true,
      onAmount: value => { cost.amount = value; },
      onCurrency: cur => { cost.currency = cur; },
    });
    const del = buildDelete(`Delete ${label.toLowerCase()} ${n}`, () => {
      costs.splice(i, 1);
      onChanged();
    });
    const add = buildAdd(`Add a ${label.toLowerCase()} after ${label.toLowerCase()} ${n}`, () => addMoveCost(costs, onChanged, i));
    row.append(desc, amount, del, add);
    listEl.appendChild(row);
  });
  if (costs.length === 0) {
    listEl.appendChild(buildEmptyAdd({
      id: emptyId,
      text: 'Add moving cost',
      label: `Add ${label.toLowerCase()}`,
      onClick: () => addMoveCost(costs, onChanged),
    }));
  }
}

/** Add a blank cost, directly after afterIndex when given, else at the end. */
export function addMoveCost(costs, onChanged, afterIndex = -1) {
  const entry = { description: '', amount: 0, currency: 'GBP' };
  if (afterIndex >= 0 && afterIndex < costs.length) costs.splice(afterIndex + 1, 0, entry);
  else costs.push(entry);
  onChanged();
}

/** Total of a list in GBP, ignoring entries that are not yet numbers. */
export function moveCostsTotal(costs, eurGbp) {
  return costs.reduce((sum, cost) => {
    if (!Number.isFinite(cost.amount)) return sum;
    return sum + (cost.currency === 'EUR' ? cost.amount * eurGbp : cost.amount);
  }, 0);
}
