/**
 * Pension drawdown lines: rendering and state management.
 *
 * Lines are grouped into the same pension phases as UK spending (Pre-Pension,
 * One Pension, Both Pensions) and each holds raw UI strings
 * ({period, anchor, year, quarter, rate}). A line starts at a plan date
 * (UK move, state pension, ...) or at its own date ('custom'). Its rate
 * applies from that quarter until the next line starts, whichever group that
 * line is in. There is no drawdown before the earliest line, and lines may not
 * start before the UK move (validated), so nothing is drawn while in NL.
 */
import { buildLineStart, buildAdd, buildEmptyAdd, buildDelete } from './listControls.js';
import { resolveLineStart, SPENDING_PERIODS } from './plan.js';
import { SPENDING_PERIOD_LABELS, phaseEnd, freeStart } from './spending.js';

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
  const period = lines[index]?.period || 'pre';
  const n = lines.slice(0, index + 1).filter(line => (line.period || 'pre') === period).length;
  return `${SPENDING_PERIOD_LABELS[period]} drawdown line ${n}`;
}

/**
 * Render one group's drawdown lines into the given container element.
 * @param {HTMLElement} listEl - The container to render into
 * @param {Array} lines - Mutable array of raw lines (all groups)
 * @param {object} handlers
 * @param {string} handlers.period - The group to render
 * @param {Function} handlers.onChanged - Called after a line is added or removed
 * @param {Function} handlers.onOptimise - Called with a line index for "Find lowest"
 * @param {Function} handlers.getDates - Returns the current plan dates
 *
 * Every row ends with a "+" that adds a line below it; an empty group shows a
 * single add button instead.
 */
export function renderDrawdowns(listEl, lines, { period, onChanged, onOptimise, getDates }) {
  listEl.replaceChildren();
  const offered = DRAWDOWN_PERIOD_ANCHORS[period] || ['custom'];
  let shown = 0;
  lines.forEach((line, i) => {
    if ((line.period || 'pre') !== period) return;
    shown += 1;
    const name = drawdownLineName(lines, i);
    const row = document.createElement('div');
    row.className = 'drawdown-row';
    const start = buildLineStart(line, {
      ids: {
        anchor: drawdownControlId(i, 'anchor'),
        year: drawdownControlId(i, 'year'),
        quarter: drawdownControlId(i, 'quarter'),
      },
      label: name,
      anchors: offered.includes(line.anchor) ? offered : [line.anchor, ...offered],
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
    rateInp.setAttribute('aria-label', `${name} annual rate %`);
    rateInp.addEventListener('change', () => { line.rate = rateInp.value; });
    const opt = document.createElement('button');
    opt.type = 'button';
    opt.className = 'btn-sm';
    opt.textContent = 'Find lowest';
    opt.title = 'Set the lowest % for this line that keeps savings from going negative';
    opt.setAttribute('aria-label', `Find lowest rate for ${name}`);
    opt.addEventListener('click', () => onOptimise(i));
    rateWrap.append(rateInp, opt);
    const del = buildDelete(`Delete ${name}`, () => {
      lines.splice(i, 1);
      onChanged();
    });
    const add = buildAdd(`Add a drawdown line after ${name}`, () => addDrawdown(lines, onChanged, getDates(), period, i));
    row.append(start, rateWrap, del, add);
    listEl.appendChild(row);
  });
  if (shown === 0) {
    const label = SPENDING_PERIOD_LABELS[period] || 'UK';
    listEl.appendChild(buildEmptyAdd({
      id: `btn-add-drawdown-${period}`,
      text: 'Add drawdown line',
      label: `Add ${label} drawdown line`,
      onClick: () => addDrawdown(lines, onChanged, getDates(), period),
    }));
  }
}

function datedLine(period, fy, rate) {
  const year = Math.floor(fy);
  return {
    period,
    anchor: 'custom',
    year: String(year),
    quarter: String(Math.round((fy - year) * 4) / 4),
    rate,
  };
}

/**
 * Add a line to one group. After a given row it starts a year after that row
 * (or the next free quarter when a year would leave the group), copying its
 * rate, and is inserted directly below it. With no row to follow, it follows
 * the group's latest line, or starts at the group's own start when the group
 * is empty. Quarters already taken by another drawdown line are skipped.
 * @param {string} [period] - Group the line is added to
 * @param {number} [afterIndex] - Index in `lines` of the row whose "+" was used
 */
export function addDrawdown(lines, onChanged, dates, period = 'pre', afterIndex = -1) {
  const limit = phaseEnd(period, dates);
  const inGroup = line => (line.period || 'pre') === period;
  const follows = afterIndex >= 0 && lines[afterIndex] && inGroup(lines[afterIndex]);
  let template = null;
  let base = NaN;
  let insertAt = lines.length;
  if (follows) {
    template = lines[afterIndex];
    base = resolveLineStart(template, dates);
    insertAt = afterIndex + 1;
  } else {
    const dated = lines
      .filter(inGroup)
      .map(line => ({ line, fy: resolveLineStart(line, dates) }))
      .filter(entry => Number.isFinite(entry.fy));
    if (dated.length > 0) {
      const latest = dated.reduce((a, b) => (b.fy > a.fy ? b : a));
      template = latest.line;
      base = latest.fy;
    }
  }
  let line;
  if (template && Number.isFinite(base)) {
    const next = base + 1 >= limit - 1e-9 ? base + 0.25 : base + 1;
    line = datedLine(period, freeStart(lines, dates, next, limit), template.rate);
  } else {
    // Nothing to follow: start where the group starts, keeping the rate of
    // the row it follows (or the last row) so the plan's drawdown is unchanged.
    const source = template || lines[lines.length - 1];
    line = {
      period,
      anchor: DRAWDOWN_PERIOD_ANCHORS[period]?.[0] || 'custom',
      year: '',
      quarter: '0',
      rate: source?.rate ?? DEFAULT_RATES[period] ?? '3.0',
    };
    const start = resolveLineStart(line, dates);
    if (Number.isFinite(start)) {
      const free = freeStart(lines, dates, start, limit);
      if (Math.abs(free - start) > 1e-9) line = datedLine(period, free, line.rate);
    }
  }
  lines.splice(insertAt, 0, line);
  onChanged();
}
