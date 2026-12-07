/**
 * Moving-cost lists. Entries are positive amounts with no date of their own:
 * each list is dated by its move (the UK move, or the UK house purchase).
 */

import { buildMoney, buildDelete } from './listControls.js';

export function moveCostControlId(list, index, part) {
  return `${list}-${part}-${index}`;
}

/**
 * @param {HTMLElement} listEl
 * @param {Array} costs - Mutable {description, amount, currency} entries
 * @param {{list:string, label:string, onChanged:Function}} options
 */
export function renderMoveCosts(listEl, costs, { list, label, onChanged }) {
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
    row.append(desc, amount, del);
    listEl.appendChild(row);
  });
}

export function addMoveCost(costs, onChanged) {
  costs.push({ description: '', amount: 0, currency: 'GBP' });
  onChanged();
}

/** Total of a list in GBP, ignoring entries that are not yet numbers. */
export function moveCostsTotal(costs, eurGbp) {
  return costs.reduce((sum, cost) => {
    if (!Number.isFinite(cost.amount)) return sum;
    return sum + (cost.currency === 'EUR' ? cost.amount * eurGbp : cost.amount);
  }, 0);
}
