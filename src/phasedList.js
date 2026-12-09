/**
 * Shared behaviour for schedule lines grouped by pension phase (UK spending
 * and pension drawdown). Each line is a mutable raw-UI object with
 * {period, anchor, year, quarter, ...value fields}. A list module describes
 * only what differs: its value fields, anchors, ids, wording and value control.
 *
 * Phase sections are marked in index.html with `data-phase`; mountPhaseLists()
 * adds every phased list (with its column heads) to each section.
 */
import { buildLineStart, buildAdd, buildEmptyAdd, buildDelete } from './listControls.js';
import { resolveLineStart, SPENDING_PERIODS } from './plan.js';

export { SPENDING_PERIODS as PHASES };

export const PHASE_LABELS = Object.freeze({
  pre: 'Pre-Pension',
  one: 'One Pension',
  both: 'Both Pensions',
});

/** The phase a raw line is shown in (older lines without one are Pre-Pension). */
export const phaseOf = line => (SPENDING_PERIODS.includes(line?.period) ? line.period : 'pre');

/** Start of the phase after this one, or Infinity for the last phase. */
export function phaseEnd(period, dates) {
  const end = period === 'pre' ? dates?.onePension : period === 'one' ? dates?.bothPensions : NaN;
  return Number.isFinite(end) ? end : Infinity;
}

/** Whether any line in `lines` starts in the quarter `fy`. */
export function hasStartAt(lines, dates, fy) {
  const key = Math.round(fy * 4);
  return lines.some(line => {
    const start = resolveLineStart(line, dates);
    return Number.isFinite(start) && Math.round(start * 4) === key;
  });
}

/** First quarter at or after `from` that no line starts in, stopping at `limit`. */
export function freeStart(lines, dates, from, limit) {
  let candidate = from;
  while (candidate < limit - 1e-9 && hasStartAt(lines, dates, candidate)) candidate += 0.25;
  return candidate;
}

function datedLine(period, fy, values) {
  const year = Math.floor(fy);
  return {
    period,
    anchor: 'custom',
    year: String(year),
    quarter: String(Math.round((fy - year) * 4) / 4),
    ...values,
  };
}

/**
 * Insert a line into one phase and return it. After a given row it starts a
 * year after that row (or the next free quarter when a year would leave the
 * phase), copying its values, and goes directly below it. With no row to
 * follow it follows the phase's latest line, or, for an empty phase, starts at
 * the phase's own start with values copied from the last line in the list.
 * Quarters already taken by another line in `lines` are skipped.
 * @param {Array} lines - Mutable raw lines (all phases)
 * @param {{period:string, afterIndex?:number, dates:object, anchors:object,
 *   copyValues:(source:object|undefined, period:string) => object}} options
 *   anchors[period][0] is the phase's own start; copyValues returns the value
 *   fields of a new line (source is undefined when the list is empty).
 */
export function addPhasedLine(lines, { period, afterIndex = -1, dates, anchors, copyValues }) {
  const limit = phaseEnd(period, dates);
  const inPhase = line => phaseOf(line) === period;
  const follows = afterIndex >= 0 && lines[afterIndex] && inPhase(lines[afterIndex]);
  let template = null;
  let base = NaN;
  let insertAt = lines.length;
  if (follows) {
    template = lines[afterIndex];
    base = resolveLineStart(template, dates);
    insertAt = afterIndex + 1;
  } else {
    const dated = lines
      .filter(inPhase)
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
    line = datedLine(period, freeStart(lines, dates, next, limit), copyValues(template, period));
  } else {
    const values = copyValues(template || lines[lines.length - 1], period);
    line = { period, anchor: anchors[period]?.[0] || 'custom', year: '', quarter: '0', ...values };
    const start = resolveLineStart(line, dates);
    if (Number.isFinite(start)) {
      const free = freeStart(lines, dates, start, limit);
      if (Math.abs(free - start) > 1e-9) line = datedLine(period, free, values);
    }
  }
  lines.splice(insertAt, 0, line);
  return line;
}

/**
 * Make the first line of a phase start with the phase (read-only, anchored to
 * `phaseAnchor`) and every later line in it hold its own date. A later line
 * that was anchored keeps the date it resolved to. Mutates `lines`.
 * @returns {boolean} Whether any line changed
 */
export function pinPhaseStart(lines, period, phaseAnchor, dates) {
  let changed = false;
  let first = true;
  for (const line of lines) {
    if (phaseOf(line) !== period) continue;
    if (first) {
      first = false;
      if (line.anchor !== phaseAnchor) {
        line.anchor = phaseAnchor;
        line.year = '';
        line.quarter = '0';
        changed = true;
      }
    } else if (line.anchor && line.anchor !== 'custom') {
      const fy = resolveLineStart(line, dates);
      const year = Math.floor(fy);
      line.anchor = 'custom';
      line.year = Number.isFinite(fy) ? String(year) : '';
      line.quarter = Number.isFinite(fy) ? String(Math.round((fy - year) * 4) / 4) : '0';
      changed = true;
    }
  }
  return changed;
}
/**
 * Render one phase's lines: start control, value control, delete, "+".
 * The first line starts with the phase (see pinPhaseStart).
 * A phase with no lines shows a single add button.
 * @param {HTMLElement} listEl
 * @param {Array} lines - Mutable raw lines (all phases)
 * @param {object} options
 * @param {string} options.period
 * @param {string} options.noun - e.g. 'drawdown line'; rows are "<Phase> <noun> <n>"
 * @param {string} options.rowClass
 * @param {object} options.anchors - anchors[period][0] is the anchor the phase starts at
 * @param {(index:number, part:string) => string} options.idFor - Control ids
 * @param {(line:object, index:number, name:string) => HTMLElement} options.buildValue
 * @param {Function} options.getDates
 * @param {Function} options.onChanged - After a delete
 * @param {(period:string, index:number) => void} options.onAdd - index -1 for an empty phase
 * @param {string} [options.emptyId] - Id of the empty-phase add button
 */
export function renderPhasedLines(listEl, lines, {
  period, noun, rowClass, anchors, idFor, buildValue, getDates, onChanged, onAdd, emptyId,
}) {
  listEl.replaceChildren();
  const label = PHASE_LABELS[period] || 'UK';
  pinPhaseStart(lines, period, anchors[period]?.[0] || 'custom', getDates());
  let shown = 0;
  lines.forEach((line, i) => {
    if (phaseOf(line) !== period) return;
    shown += 1;
    const name = `${label} ${noun} ${shown}`;
    const row = document.createElement('div');
    row.className = rowClass;
    const start = buildLineStart(line, {
      ids: { year: idFor(i, 'year'), quarter: idFor(i, 'quarter') },
      label: name,
      getDates,
    });
    const del = buildDelete(`Delete ${name}`, () => {
      lines.splice(i, 1);
      onChanged();
    });
    const add = buildAdd(`Add another ${noun} after ${name}`, () => onAdd(period, i));
    row.append(start, buildValue(line, i, name), del, add);
    listEl.appendChild(row);
  });
  if (shown === 0) {
    listEl.appendChild(buildEmptyAdd({
      id: emptyId,
      text: `Add ${noun}`,
      label: `Add ${label} ${noun}`,
      onClick: () => onAdd(period, -1),
    }));
  }
}

/** Lists placed in every phase section, in display order. */
const PHASE_LISTS = Object.freeze([
  { key: 'spending', title: 'Expenditure', heads: ['Starts at', 'Spending / yr', 'excl. rent'], headClass: 'line-head spending-line-head' },
  { key: 'drawdowns', title: 'Drawdown', heads: ['Starts at', 'Pension drawdown % / yr'], headClass: 'line-head' },
]);

/** Element id of a phase list container, e.g. phaseListId('drawdowns', 'one'). */
export const phaseListId = (key, period) => `${key}-${period}-list`;

function columnHead({ title, heads: [start, value, note], headClass }) {
  const head = document.createElement('div');
  head.className = headClass;
  head.setAttribute('aria-hidden', 'true');
  const startEl = document.createElement('span');
  const titleEl = document.createElement('span');
  titleEl.className = 'line-title';
  titleEl.textContent = title;
  startEl.append(titleEl, start);
  const valueEl = document.createElement('span');
  valueEl.textContent = value;
  if (note) {
    const small = document.createElement('small');
    small.className = 'label-note';
    small.textContent = note;
    valueEl.append(' ', small);
  }
  head.append(startEl, valueEl, document.createElement('span'), document.createElement('span'));
  return head;
}

/**
 * Append the spending and drawdown lists (with column heads) to every
 * `[data-phase]` section under root.
 * @returns {{spending:Record<string,HTMLElement>, drawdowns:Record<string,HTMLElement>}}
 */
export function mountPhaseLists(root) {
  const mounted = Object.fromEntries(PHASE_LISTS.map(list => [list.key, {}]));
  root.querySelectorAll('[data-phase]').forEach(section => {
    const period = section.dataset.phase;
    PHASE_LISTS.forEach(list => {
      const listEl = document.createElement('div');
      listEl.id = phaseListId(list.key, period);
      section.append(columnHead(list), listEl);
      mounted[list.key][period] = listEl;
    });
  });
  return mounted;
}
