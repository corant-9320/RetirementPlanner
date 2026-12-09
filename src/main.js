/**
 * Application entry point.
 * Wires together form, simulation, rendering, storage, and events modules.
 */

import { currentFractYear, fmtYQ, gbp } from './utils.js';
import { validateParams } from './validation.js';
import { simulate } from './simulation.js';
import { findMinimumDrawdown } from './optimise.js';
import { drawChart } from './chart.js';
import { loadColOrder } from './columns.js';
import {
  readParams,
  attachMoneyFormatting,
  initCurrencyToggles,
  initFormAccessibility,
  initPensionAccounts,
  updatePensionTotal,
  restoreForm,
  snapshotForm,
  readPlanDates,
  readEurGbp,
} from './form.js';
import { renderEvents, addEvent, eventControlId } from './events.js';
import { renderDrawdowns, addDrawdown, defaultDrawdownLines, drawdownControlId } from './drawdowns.js';
import { renderSpending, addSpending, defaultSpendingLines, spendingControlId, SPENDING_PERIODS } from './spending.js';
import { renderMoveCosts, addMoveCost, moveCostsTotal, moveCostControlId } from './moveCosts.js';
import { refreshAnchoredDates } from './listControls.js';
import { renderResults } from './render.js';
import { createHistory } from './history.js';
import {
  refreshSaveSelect,
  saveScenario,
  loadScenario,
  deleteScenario,
} from './storage.js';

// ── Application state ───────────────────────────
const state = {
  events: [],
  drawdowns: defaultDrawdownLines(),
  ukSpending: defaultSpendingLines(readPlanDates()),
  ukMoveCosts: [],
  purchaseMoveCosts: [],
  expandedYears: new Set(),
  lastResults: null,
  lastParams: null,
  colOrder: loadColOrder(),
};

// ── DOM references ──────────────────────────────
const costsListEl = document.getElementById('costs-list');
const receiptsListEl = document.getElementById('receipts-list');
const drawdownsListEl = document.getElementById('drawdowns-list');
const spendingListEls = {
  pre: document.getElementById('spending-list'),
  one: document.getElementById('spending-one-list'),
  both: document.getElementById('spending-both-list'),
};
const ukMoveCostsListEl = document.getElementById('uk-move-costs-list');
const purchaseMoveCostsListEl = document.getElementById('purchase-move-costs-list');
const formGridEl = document.getElementById('form-grid');

/** The list state held outside the registered form fields. */
const lists = () => ({
  events: state.events,
  drawdowns: state.drawdowns,
  ukSpending: state.ukSpending,
  ukMoveCosts: state.ukMoveCosts,
  purchaseMoveCosts: state.purchaseMoveCosts,
});
const saveSelectEl = document.getElementById('save-select');
const saveNameEl = document.getElementById('save-name');
const saveStatusEl = document.getElementById('save-status');
const autoRefreshEl = document.getElementById('auto-refresh');
const formErrorsEl = document.getElementById('form-errors');
const undoBtnEl = document.getElementById('btn-undo');
const redoBtnEl = document.getElementById('btn-redo');

// ── Status flash ────────────────────────────────
let statusTimer;
let autoRefreshTimer;
function setStatus(msg, isError, durationMs = 3000) {
  saveStatusEl.textContent = msg;
  saveStatusEl.classList.toggle('status-error', Boolean(isError));
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { saveStatusEl.textContent = ''; }, durationMs);
}

const VALIDATION_FIELD_IDS = {
  spUserFY: 'spUserYear',
  spUser2FY: 'spUser2Year',
  spSpouseFY: 'spSpouseYear',
  houseSaleFY: 'houseSaleYear',
  housePurchaseFY: 'rentMonths',
  'taxBands.personalAllowance': 'taxAllowance',
  'taxBands.basicLimit': 'taxBasicLimit',
  'taxBands.higherLimit': 'taxHigherLimit',
  'taxBands.basicRate': 'taxBasicRate',
  'taxBands.higherRate': 'taxHigherRate',
  'taxBands.additionalRate': 'taxAddRate',
  'taxBands.savingsStartBand': 'taxSavingsStartBand',
};

/** Anchored lines point errors about their start at the anchor select. */
function startPart(line) {
  return line && line.anchor && line.anchor !== 'custom' ? 'anchor' : 'year';
}

function controlIdFor(field) {
  const text = field || '';
  const line = /^drawdowns\[(\d+)\]\.(startFY|rate)$/.exec(text);
  if (line) {
    const i = Number(line[1]);
    return drawdownControlId(i, line[2] === 'rate' ? 'rate' : startPart(state.drawdowns[i]));
  }
  if (field === 'drawdowns') return 'btn-add-drawdown';
  const spend = /^ukSpending\[(\d+)\]\.(startFY|amount)$/.exec(text);
  if (spend) {
    const i = Number(spend[1]);
    return spendingControlId(i, spend[2] === 'amount' ? 'amount' : startPart(state.ukSpending[i]));
  }
  const move = /^movingCosts\[(\d+)\]/.exec(text);
  if (move) {
    const i = Number(move[1]);
    const nUk = state.ukMoveCosts.length;
    if (/\.fractYear$/.test(text)) return i < nUk ? 'houseSaleYear' : 'rentMonths';
    return i < nUk
      ? moveCostControlId('uk-move-cost', i, 'amount')
      : moveCostControlId('purchase-move-cost', i - nUk, 'amount');
  }
  const event = /^events\[(\d+)\]\.(fractYear|amount)$/.exec(text);
  if (event) return eventControlId(Number(event[1]), event[2]);
  return VALIDATION_FIELD_IDS[field] || field;
}

function scheduleAutoRefresh() {
  if (!autoRefreshEl.checked) return;
  clearTimeout(autoRefreshTimer);
  autoRefreshTimer = setTimeout(() => {
    autoRefreshTimer = null;
    runSimulation();
  }, 250);
}

function showValidationErrors(errors) {
  document.querySelectorAll('[aria-invalid="true"]').forEach(el => el.removeAttribute('aria-invalid'));
  formErrorsEl.replaceChildren();
  formErrorsEl.hidden = errors.length === 0;
  if (!errors.length) return;

  const heading = document.createElement('strong');
  heading.textContent = 'Please correct the following:';
  const list = document.createElement('ul');
  errors.forEach(error => {
    const item = document.createElement('li');
    const control = document.getElementById(controlIdFor(error.field));
    const label = control?.labels?.[0]?.textContent.trim()
      || control?.getAttribute('aria-label')
      || error.field || 'Simulation';
    item.textContent = `${label}: ${error.message}`;
    list.appendChild(item);
    if (control) control.setAttribute('aria-invalid', 'true');
  });
  formErrorsEl.append(heading, list);
}

function validatedParams() {
  const startFY = currentFractYear();
  const params = readParams(lists());
  const errors = validateParams(params, { startFY });
  showValidationErrors(errors);
  return errors.length ? null : { params, startFY };
}

// ── Init money formatting on existing inputs ────
document.querySelectorAll('.money-wrap input[type=text]').forEach(attachMoneyFormatting);

// ── Init labels and currency toggles ─────────────
initFormAccessibility();
initCurrencyToggles();
initPensionAccounts();

// ── Derived plan values ─────────────────────────
function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

const fmtDate = fy => (Number.isFinite(fy) ? fmtYQ(fy) : '?');
const fmtPhaseStart = (label, fy) => {
  if (!Number.isFinite(fy)) return label;
  const year = Math.floor(fy);
  const quarter = Math.round((fy - year) * 4) + 1;
  return `${label} (starts Q${quarter} ${year})`;
};

/** Refresh every value derived from the plan inputs (dates, totals). */
function refreshDerived() {
  const dates = readPlanDates();
  refreshAnchoredDates(formGridEl, dates);

  setText('derived-purchase-date', fmtDate(dates.ukPurchase));
  setText('derived-one-pension-start', fmtPhaseStart('One Pension', dates.onePension));
  setText('derived-both-pensions-start', fmtPhaseStart('Both Pensions', dates.bothPensions));

  const eurGbp = readEurGbp();
  const total = (costs, label) => (costs.length
    ? `Total ${gbp(moveCostsTotal(costs, Number.isFinite(eurGbp) ? eurGbp : 0))} in ${label}`
    : '');
  setText('derived-uk-move-total', total(state.ukMoveCosts, fmtDate(dates.ukMove)));
  setText('derived-purchase-move-total', total(state.purchaseMoveCosts, fmtDate(dates.ukPurchase)));
}


// ── List editors ────────────────────────────────
/** A list was added to or removed from: re-render, record an undo step. */
function onListMutated() {
  renderLists();
  paramHistory.record();
  scheduleAutoRefresh();
}

function renderLists() {
  renderEvents(costsListEl, state.events, 'cost', onListMutated);
  renderEvents(receiptsListEl, state.events, 'receipt', onListMutated);
  renderDrawdowns(drawdownsListEl, state.drawdowns, {
    onChanged: onListMutated,
    onOptimise: optimiseDrawdownLine,
    getDates: readPlanDates,
  });
  SPENDING_PERIODS.forEach(period => {
    renderSpending(spendingListEls[period], state.ukSpending, {
      period,
      onChanged: onListMutated,
      getDates: readPlanDates,
    });
  });
  renderMoveCosts(ukMoveCostsListEl, state.ukMoveCosts, {
    list: 'uk-move-cost', label: 'UK move cost', onChanged: onListMutated,
  });
  renderMoveCosts(purchaseMoveCostsListEl, state.purchaseMoveCosts, {
    list: 'purchase-move-cost', label: 'Purchase move cost', onChanged: onListMutated,
  });
  refreshDerived();
}

/** Apply restored list state (from history or a loaded scenario). */
function applyRestoredLists(restored) {
  Object.assign(state, restored);
  renderLists();
  updatePensionTotal();
}

renderLists();

// ── Undo / redo history ─────────────────────────
const paramHistory = createHistory({
  capture: () => snapshotForm(lists()),
  apply: snap => {
    restoreForm(snap, applyRestoredLists);
    // Keep displayed results in sync once a simulation has been run
    if (state.lastResults) runSimulation();
  },
  onChange: () => {
    undoBtnEl.disabled = !paramHistory.canUndo();
    redoBtnEl.disabled = !paramHistory.canRedo();
  },
});

undoBtnEl.disabled = true;
redoBtnEl.disabled = true;

undoBtnEl.addEventListener('click', () => {
  if (!paramHistory.undo()) setStatus('Nothing to undo.', true);
});
redoBtnEl.addEventListener('click', () => {
  if (!paramHistory.redo()) setStatus('Nothing to redo.', true);
});

// Any committed field change, quarter selection, or currency toggle is a step.
// (#drawdowns-list sits inside #form-grid.)
document.addEventListener('change', e => {
  if (e.target.closest('#form-grid')) {
    refreshDerived();
    paramHistory.record();
    scheduleAutoRefresh();
  }
});
// Keep derived dates and totals current while typing.
formGridEl.addEventListener('input', refreshDerived);
formGridEl.addEventListener('focusout', refreshDerived);
document.addEventListener('click', e => {
  if (e.target.closest('.cur-toggle button')) {
    refreshDerived();
    paramHistory.record();
    scheduleAutoRefresh();
  }
});

autoRefreshEl.addEventListener('change', () => {
  if (autoRefreshEl.checked) runSimulation();
});

// Keyboard: Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl+Y redo.
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const key = e.key.toLowerCase();
  const isUndo = key === 'z' && !e.shiftKey;
  const isRedo = key === 'y' || (key === 'z' && e.shiftKey);
  if (!isUndo && !isRedo) return;

  e.preventDefault();
  // Commit whatever is being edited so it becomes its own history step
  const active = document.activeElement;
  if (active && active !== document.body && typeof active.blur === 'function') active.blur();
  paramHistory.flush();

  if (isUndo && !paramHistory.undo()) setStatus('Nothing to undo.', true);
  if (isRedo && !paramHistory.redo()) setStatus('Nothing to redo.', true);
});

// ── Add event button ────────────────────────────
document.getElementById('btn-add-cost').addEventListener('click', () => {
  addEvent(state.events, 'cost', onListMutated);
});
document.getElementById('btn-add-receipt').addEventListener('click', () => {
  addEvent(state.events, 'receipt', onListMutated);
});

document.getElementById('btn-add-spending').addEventListener('click', () => {
  addSpending(state.ukSpending, onListMutated, readPlanDates(), 'pre');
});
document.getElementById('btn-add-spending-one').addEventListener('click', () => {
  addSpending(state.ukSpending, onListMutated, readPlanDates(), 'one');
});
document.getElementById('btn-add-spending-both').addEventListener('click', () => {
  addSpending(state.ukSpending, onListMutated, readPlanDates(), 'both');
});
document.getElementById('btn-add-uk-move-cost').addEventListener('click', () => {
  addMoveCost(state.ukMoveCosts, onListMutated);
});
document.getElementById('btn-add-purchase-move-cost').addEventListener('click', () => {
  addMoveCost(state.purchaseMoveCosts, onListMutated);
});

// ── Add drawdown line button ────────────────────
document.getElementById('btn-add-drawdown').addEventListener('click', () => {
  addDrawdown(state.drawdowns, onListMutated, readPlanDates());
});

// ── Run simulation ──────────────────────────────
function runSimulation() {
  const validated = validatedParams();
  if (!validated) {
    setStatus('Simulation not run: check the highlighted inputs.', true);
    formErrorsEl.focus();
    return false;
  }

  try {
    const results = simulate(validated.params, validated.startFY);
    renderResults(state, results, validated.params);
    return true;
  } catch (error) {
    showValidationErrors([{ field: '', message: error?.message || 'The simulation could not be run.' }]);
    setStatus('Simulation failed.', true);
    return false;
  }
}

document.getElementById('btn-run').addEventListener('click', runSimulation);

// ── Find the lowest drawdown that keeps savings positive ──
const OPTIMISE_STATUS_MS = 8000;

function drawdownFailureMessage(result, n) {
  const when = fmtYQ(result.shortfallFQ);
  switch (result.reason) {
    case 'before-drawdown':
      return `Savings go negative in ${when}, before drawdown line ${n} starts, so no rate on that line can prevent it.`;
    case 'no-effect':
      return `Savings go negative in ${when} and there is no pension pot to draw from.`;
    default:
      return `No rate up to 100% on drawdown line ${n} keeps savings above zero. The best (${result.bestPercent.toFixed(1)}%) still runs out in ${when}.`;
  }
}

/** "Find lowest" for one line: other lines and every other input stay fixed. */
function optimiseDrawdownLine(index) {
  const n = index + 1;
  // Commit any in-progress edit so the run uses what is on screen.
  paramHistory.flush();
  const validated = validatedParams();
  if (!validated) {
    setStatus('Drawdown not optimised: check the highlighted inputs.', true);
    formErrorsEl.focus();
    return;
  }

  const result = findMinimumDrawdown(validated.params, validated.startFY, index);
  if (!result.ok) {
    setStatus(drawdownFailureMessage(result, n), true, OPTIMISE_STATUS_MS);
    return;
  }

  state.drawdowns[index].rate = result.percent.toFixed(1);
  renderLists();
  paramHistory.flush(); // one undoable step
  runSimulation();
  setStatus(
    result.percent === 0
      ? `Savings stay above zero with no drawdown on line ${n}, so it is set to 0.0%.`
      : `Drawdown line ${n} set to ${result.percent.toFixed(1)}%, the lowest rate that keeps savings above zero.`,
    false,
    OPTIMISE_STATUS_MS,
  );
}

// ── Save / Load / Delete ────────────────────────
document.getElementById('btn-save').addEventListener('click', () => {
  const name = saveNameEl.value.trim();
  if (!name) { setStatus('Enter a scenario name first.', true); return; }
  if (!validatedParams()) {
    setStatus('Scenario not saved: check the highlighted inputs.', true);
    formErrorsEl.focus();
    return;
  }

  try {
    const snapshot = snapshotForm(lists());
    let result = saveScenario(name, snapshot, { overwrite: false });
    if (result?.exists || result?.error === 'already-exists') {
      if (!confirm(`A scenario named "${name}" already exists. Overwrite it?`)) {
        setStatus('Save cancelled.');
        return;
      }
      result = saveScenario(name, snapshot, { overwrite: true });
    }
    if (result && result.ok === false) {
      setStatus(result.error || 'Scenario could not be saved.', true);
      return;
    }
    refreshSaveSelect(saveSelectEl);
    saveSelectEl.value = name;
    setStatus(`Saved "${name}"`);
  } catch (error) {
    setStatus(error?.message || 'Scenario could not be saved.', true);
  }
});

/**
 * Restore a saved scenario into the form and run it. Returns false when the
 * scenario is missing or unreadable. With asBaseline, the loaded state becomes
 * the start of undo history instead of an undoable step (used at startup).
 */
function loadAndRun(name, { asBaseline = false } = {}) {
  const result = loadScenario(name);
  if (!result || result.ok === false) return false;
  const saved = result.snapshot ?? result.scenario ?? result.data ?? result.value ?? result;
  restoreForm(saved, applyRestoredLists);
  saveNameEl.value = name;
  saveSelectEl.value = name;
  const ran = runSimulation();
  if (asBaseline) paramHistory.reset();
  else paramHistory.flush(); // loading a scenario is a single undoable step
  setStatus(ran ? `Loaded "${name}"` : `Loaded "${name}"; correct the highlighted inputs.`, !ran);
  return true;
}

// Choosing a scenario in the dropdown loads it (there is no separate Load button).
saveSelectEl.addEventListener('change', () => {
  const name = saveSelectEl.value;
  if (!name) return; // the "— load —" placeholder
  try {
    if (!loadAndRun(name)) {
      refreshSaveSelect(saveSelectEl);
      setStatus('Scenario not found.', true);
    }
  } catch (error) {
    setStatus(error?.message || 'Scenario could not be loaded.', true);
  }
});

document.getElementById('btn-delete').addEventListener('click', () => {
  const name = saveSelectEl.value;
  if (!name) { setStatus('Choose a saved scenario in the dropdown to delete it.', true); return; }
  if (!confirm(`Delete scenario "${name}"?`)) return;
  try {
    const result = deleteScenario(name);
    if (result && result.ok === false) {
      setStatus(result.error || 'Scenario could not be deleted.', true);
      return;
    }
    refreshSaveSelect(saveSelectEl);
    setStatus(`Deleted "${name}"`);
  } catch (error) {
    setStatus(error?.message || 'Scenario could not be deleted.', true);
  }
});

// ── Startup ─────────────────────────────────────
try {
  refreshSaveSelect(saveSelectEl);
} catch (error) {
  setStatus(error?.message || 'Saved scenarios could not be listed.', true);
}

// Open on the saved "Default" scenario when there is one; otherwise simulate
// the built-in form values so results are shown straight away.
const STARTUP_SCENARIO = 'Default';
try {
  if (!loadAndRun(STARTUP_SCENARIO, { asBaseline: true })) runSimulation();
} catch (error) {
  setStatus(error?.message || `Scenario "${STARTUP_SCENARIO}" could not be loaded.`, true);
}

// Redraw chart on resize
window.addEventListener('resize', () => {
  if (state.lastResults && state.lastParams) {
    const canvas = document.getElementById('nw-chart');
    drawChart(canvas, state.lastResults);
  }
});
