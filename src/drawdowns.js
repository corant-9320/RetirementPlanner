/**
 * Drawdown lines list: rendering and state management.
 *
 * Each line holds raw UI strings ({anchor, year, quarter, rate}). A line starts
 * at the UK move, at the owner's state pension date, or at its own date
 * ('custom'). Its rate applies from that quarter until the next line starts.
 * There is no drawdown before the earliest line, and lines may not start
 * before the UK move (validated), so nothing is drawn while in NL.
 */

import { buildLineStart, buildDelete } from './listControls.js';
import { resolveLineStart } from './plan.js';

export const DRAWDOWN_ANCHORS = Object.freeze(['ukMove', 'statePension', 'custom']);

/** Lines a new form starts with: one from the UK move, one from state pension age. */
export function defaultDrawdownLines() {
  return [
    { anchor: 'ukMove', year: '', quarter: '0', rate: '5.0' },
    { anchor: 'statePension', year: '', quarter: '0', rate: '3.0' },
  ];
}

/** Element ids for a line's controls, used to point validation errors at them. */
export function drawdownControlId(index, part) {
  return `drawdown-${part}-${index}`;
}

/**
 * Render the drawdown lines into the given container element.
 * @param {HTMLElement} listEl - The container to render into
 * @param {Array} lines - Mutable array of raw lines
 * @param {object} handlers
 * @param {Function} handlers.onChanged - Called after a line is added or removed
 * @param {Function} handlers.onOptimise - Called with a line index for "Find lowest"
 * @param {Function} handlers.getDates - Returns the current plan dates
 */
export function renderDrawdowns(listEl, lines, { onChanged, onOptimise, getDates }) {
  listEl.replaceChildren();

  lines.forEach((line, i) => {
    const n = i + 1;
    const row = document.createElement('div');
    row.className = 'drawdown-row';

    const start = buildLineStart(line, {
      ids: {
        anchor: drawdownControlId(i, 'anchor'),
        year: drawdownControlId(i, 'year'),
        quarter: drawdownControlId(i, 'quarter'),
      },
      label: `Drawdown line ${n}`,
      anchors: DRAWDOWN_ANCHORS,
      getDates,
    });

    // Annual rate + optimiser
    const rateWrap = document.createElement('div');
    rateWrap.className = 'input-action';
    const rateInp = document.createElement('input');
    rateInp.className = 'plain';
    rateInp.type = 'number';
    rateInp.step = '0.1';
    rateInp.id = drawdownControlId(i, 'rate');
    rateInp.value = line.rate;
    rateInp.placeholder = '%';
    rateInp.setAttribute('aria-label', `Drawdown line ${n} annual rate %`);
    rateInp.addEventListener('change', () => { line.rate = rateInp.value; });

    const opt = document.createElement('button');
    opt.type = 'button';
    opt.className = 'btn-sm';
    opt.textContent = 'Find lowest';
    opt.title = 'Set the lowest % for this line that keeps savings from going negative';
    opt.setAttribute('aria-label', `Find lowest rate for drawdown line ${n}`);
    opt.addEventListener('click', () => onOptimise(i));
    rateWrap.append(rateInp, opt);

    const del = buildDelete(`Delete drawdown line ${n}`, () => {
      lines.splice(i, 1);
      onChanged();
    });

    row.append(start, rateWrap, del);
    listEl.appendChild(row);
  });
}

/**
 * Append a dated line a year after the latest existing start (same quarter
 * and rate), or the default UK-move line when the list is empty.
 */
export function addDrawdown(lines, onChanged, dates) {
  const dated = lines
    .map(line => ({ line, fy: resolveLineStart(line, dates) }))
    .filter(entry => Number.isFinite(entry.fy));
  if (dated.length === 0) {
    lines.push(defaultDrawdownLines()[0]);
  } else {
    const latest = dated.reduce((a, b) => (b.fy > a.fy ? b : a));
    const year = Math.floor(latest.fy);
    lines.push({
      anchor: 'custom',
      year: String(year + 1),
      quarter: String(Math.round((latest.fy - year) * 4) / 4),
      rate: latest.line.rate,
    });
  }
  onChanged();
}
