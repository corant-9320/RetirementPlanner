/**
 * Pension drawdown lines: defaults and rendering.
 *
 * Lines are grouped into the same pension phases as UK spending (see
 * phasedList.js for the shared grouping, numbering and add behaviour). Each
 * holds raw UI strings ({period, anchor, year, quarter, rate}). A line's rate
 * applies from its start until the next line starts, whichever phase that
 * line is in. There is no drawdown before the earliest line, and lines may not
 * start before the UK move (validated), so nothing is drawn while in NL.
 */
import { SPENDING_PERIODS } from './plan.js';
import { PHASE_LABELS, lineNumberInPhase, phaseOf, addPhasedLine, renderPhasedLines } from './phasedList.js';

/** Anchors offered in each group; an existing line's anchor is always kept. */
export const DRAWDOWN_PERIOD_ANCHORS = Object.freeze({
  pre: Object.freeze(['ukMove', 'ukPurchase', 'custom']),
  one: Object.freeze(['onePension', 'statePension', 'custom']),
  both: Object.freeze(['bothPensions', 'custom']),
});
/** Every anchor a drawdown line may use. */
export const DRAWDOWN_ANCHORS = Object.freeze(
  [...new Set(SPENDING_PERIODS.flatMap(period => DRAWDOWN_PERIOD_ANCHORS[period]))],
);

const DEFAULT_RATES = Object.freeze({ pre: '5.0', one: '3.0', both: '3.0' });
const NOUN = 'drawdown line';

/** Lines a new form starts with: one per group, starting when that group does. */
export function defaultDrawdownLines() {
  return SPENDING_PERIODS.map(period => ({
    period,
    anchor: DRAWDOWN_PERIOD_ANCHORS[period][0],
    year: '',
    quarter: '0',
    rate: DEFAULT_RATES[period],
  }));
}

/** Element ids for a line's controls, used to point validation errors at them. */
export function drawdownControlId(index, part) {
  return `drawdown-${part}-${index}`;
}

/** Name of the line at `index` as shown to the user, e.g. "One Pension drawdown line 2". */
export function drawdownLineName(lines, index) {
  return `${PHASE_LABELS[phaseOf(lines[index])]} ${NOUN} ${lineNumberInPhase(lines, index)}`;
}

function buildRate(line, i, name, onOptimise) {
  const wrap = document.createElement('div');
  wrap.className = 'input-action';
  const input = document.createElement('input');
  input.className = 'plain';
  input.type = 'number';
  input.step = '0.1';
  input.id = drawdownControlId(i, 'rate');
  input.value = line.rate;
  input.placeholder = '%';
  input.setAttribute('aria-label', `${name} annual rate %`);
  input.addEventListener('change', () => { line.rate = input.value; });
  const opt = document.createElement('button');
  opt.type = 'button';
  opt.className = 'btn-sm btn-optimise';
  opt.textContent = 'Find lowest';
  opt.title = 'Set the lowest % for this line that keeps savings from going negative';
  opt.setAttribute('aria-label', `Find lowest rate for ${name}`);
  opt.addEventListener('click', () => onOptimise(i));
  wrap.append(input, opt);
  return wrap;
}

/**
 * Render one group's drawdown lines into the given container element.
 * @param {HTMLElement} listEl
 * @param {Array} lines - Mutable raw lines (all groups)
 * @param {{period:string, onChanged:Function, onOptimise:Function, getDates:Function}} handlers
 *   onOptimise(index) runs "Find lowest" for the line at index
 */
export function renderDrawdowns(listEl, lines, { period, onChanged, onOptimise, getDates }) {
  renderPhasedLines(listEl, lines, {
    period,
    noun: NOUN,
    rowClass: 'drawdown-row',
    anchors: DRAWDOWN_PERIOD_ANCHORS,
    idFor: drawdownControlId,
    getDates,
    onChanged,
    onAdd: (group, index) => addDrawdown(lines, onChanged, getDates(), group, index),
    emptyId: `btn-add-drawdown-${period}`,
    buildValue: (line, i, name) => buildRate(line, i, name, onOptimise),
  });
}

/**
 * Add a line to one group (see addPhasedLine), copying the rate of the row it
 * follows.
 * @param {string} [period] - Group the line is added to
 * @param {number} [afterIndex] - Index in `lines` of the row whose "+" was used
 */
export function addDrawdown(lines, onChanged, dates, period = 'pre', afterIndex = -1) {
  addPhasedLine(lines, {
    period,
    afterIndex,
    dates,
    anchors: DRAWDOWN_PERIOD_ANCHORS,
    copyValues: (source, group) => ({ rate: source?.rate ?? DEFAULT_RATES[group] }),
  });
  onChanged();
}
