---
inclusion: auto
---

# Where to Edit

- Parameter/result/snapshot contracts: `src/contracts.js`.
- Input rules and user-facing domain constraints: `src/validation.js`; DOM error mapping: `src/main.js`.
- Financial timing, balances, property transitions and quarterly tax coordination: `src/simulation.js`. Keep it pure.
- Tax bands, savings relief, attribution and annual→quarterly rates: `src/utils.js`.
- Calendar-year sums and endpoint balances: `src/annual.js`; table interaction: `src/render.js`; column formatting/order: `src/columns.js`.
- Form markup/defaults: `index.html`; field registry, reading, currency and snapshots: `src/form.js`.
- Run/save/load/delete/history workflows: `src/main.js`; generic undo behavior: `src/history.js`.
- Scenario schema/migration: `src/storage.js`; restore: `src/form.js`; load workflow: `src/main.js`.
- Events: `src/events.js`; chart: `src/chart.js`; layout/accessibility styling: `src/styles.css`.
- Pension-phase sections (Pre-Pension / One Pension / Both Pensions): markup is the `[data-phase]` sections in `index.html` (title, state-pension inputs). `mountPhaseLists()` in `src/phasedList.js` appends the spending and drawdown lists (ids `spending-<phase>-list`, `drawdowns-<phase>-list`) side by side, each with its label on the left.
- Panel layout (`src/styles.css`): labels sit to the left of controls (`--label-w`), rows are three equal columns, no column heads above list rows. Units are suffixes (`.money-wrap`/`.currency-static` for €/£, `.unit-wrap`/`.unit` for %, months). Read-only values (derived totals/dates, pinned phase starts) share one grey style. To add another per-phase list, add an entry to `PHASE_LISTS` there.
- Shared per-phase list behaviour (grouping, numbering, "+" placement, free quarters, empty-phase button, first line pinned to the phase start via `pinPhaseStart`): `src/phasedList.js`.
- Section fold arrows and their remembered state: `src/folding.js` (sections marked `data-fold` in `index.html`). `src/spending.js` and `src/drawdowns.js` only supply value fields, anchors, ids, wording and the value control.
- Fixed tax settings (2 taxpayers, 12,570 allowance, bands, 25% tax-free drawdown): `src/constants.js`. The form has no tax inputs.
- Scenario schema upgrades: the `UPGRADES` table at the top of `src/storage.js` (see `persistence.md`).
- Page-level UI test: `test/ui.test.js` (jsdom).
- Product assumptions: `REQUIREMENTS.md`; release/rollback: `DEPLOYMENT.md`.

## Coordinated-change checklist

1. Trace a field through `index.html` → `FIELD_SCHEMA`/`readParams` → validation → simulation → annual aggregation → columns.
2. Keep `SimulationParams`, `FormSnapshot`, and `StoredScenario` separate.
3. Preserve cash reconciliation, exact annual compounding, one-shot transitions, tax-year boundaries, annual sum/endpoint semantics and determinism.
4. Add focused tests under `test/`; storage changes need malformed and legacy cases, history changes need undo/redo/limit cases.
5. Run `npm run check`. Do not report completion when tests or build fail.
