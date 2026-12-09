# Retirement Planner — Current Requirements

## Purpose and scope

The application is a client-side retirement cash-flow planner. It produces one deterministic projection from the current calendar quarter through 2060 Q4; it does not currently produce probabilities, stochastic ranges, financial advice, or guarantees. Inputs and outputs are expressed in today's-money terms, so entered growth and return rates are expected to be real (net of inflation).

The browser is the only runtime dependency. There is no backend, login, account sync, IP allowlist, database, or supported scenario export/import workflow.

## Inputs

The planner accepts an EUR→GBP exchange rate; net annual salary and remaining work months; savings and a real savings rate; private pension balance, real return, and a list of drawdown lines (each a start quarter and annual rate); up to three state-pension streams (flat in real terms: no increase rate); property value/growth, mortgage balance/payment/capital repayment. There are no tax inputs (see Tax assumptions). The input panel follows the life plan: NL working years with a mortgage and NL spending; the UK move (NL house sale) with its moving costs; a UK rental period (months, whole quarters, default 12) and rent; a UK house purchase whose date is derived as move + rental period, with its own moving costs; three numbered top-level pension-phase sections, Pre-Pension, One Pension and Both Pensions, each with its state-pension inputs, an Expenditure list and a Drawdown list; then ad hoc one-off costs, repeating costs and one-off receipts. The private pension pot, return rate and account balances sit at the bottom of the UK move section (2). Each numbered section has a fold arrow; clicking its title folds it, and folded sections are remembered in the browser's localStorage (a validation error unfolds its section). The Refresh button and the Auto-refresh checkbox sit beside the title. The derived purchase date is shown inline; moving-cost lists show no total row.

There are no currency toggles. Current savings and the section 1 (NL) money fields are entered in EUR; every other money field and list amount is GBP. EUR values are converted to GBP when parameters are read. A saved scenario holding a value in the other currency (from when toggles existed) is converted at its own EUR→GBP rate when loaded. The simulation then operates entirely in GBP.

## Deterministic model and timing

- `simulate(params, startFY)` is pure: identical parameters and fractional-year start produce identical quarterly results.
- Annual rates use equivalent quarterly compounding, not annual-rate ÷ 4. Pension drawdown and target spend use annual amount/rate ÷ 4.
- Drawdown lines are applied in date order: each rate applies from its start quarter until the next line starts. There is no drawdown before the earliest line, a 0% line pauses drawdown, and two lines may not start in the same quarter. Each quarter's pension growth and drawdown are both based on the opening pot, so `closing pot = opening pot + growth − withdrawals`.
- Salary is already net of tax, is paid quarterly, and is prorated in the final working quarter.
- Savings interest is based on the opening balance. Negative savings accrue no interest (borrowing is fixed at 0%).
- State-pension input amounts are uprated from the projection start to their start dates and thereafter; payments begin in the selected quarter.
- Spending: the NL figure applies until the first UK spending line starts; each UK line's annual amount then applies until the next line starts. UK spending lines may not start before the UK move.
- Drawdown and UK spending lines both sit in the Pre-Pension, One Pension or Both Pensions group. The first line of each group always starts when the group does (UK move, one-pension start, both-pensions start), shows that date read-only and follows it when it changes; every later line has its own editable year and quarter. There is no start-type dropdown. A later line saved with a plan-date start keeps the date it resolved to, and when the first line is deleted the next one becomes the group's first line. A drawdown rate still applies until the next drawdown line starts, whichever group that line is in. No drawdown line may start before the UK move. New forms default to one drawdown row per group (5% from the UK move, 3% from the one-pension start, 3% from the both-pensions start) and one spending row per group starting when the group does (UK move, one-pension start, both-pensions start). Each spending or drawdown row ends with a "+" that adds a row to the same group directly below it, a year later (or the next free quarter when that would leave the group), copying its amount or rate; a group with no rows shows a single add button. The group headings carry no dates. When a saved scenario is loaded, any empty group whose start is on or after the UK move (and not already used by another row) gets a starter row at that start, copying the spending already in force, so the projection is unchanged; groups that start before the move stay empty because UK spending may not start earlier.
- Moving costs are lists of positive amounts dated at their move (UK move = sale quarter, UK purchase quarter) and are outgoings in that quarter.
- Ad hoc one-off costs and receipts are entered in separate sections as positive amounts; the section sets the sign. One-off events occur only in their exact selected quarter. Ad hoc repeating costs have a start and end quarter (both inclusive) and a frequency (quarterly, half-yearly, yearly by default, or every 2 years); each occurrence is a cost of the entered amount in its quarter, exactly as if entered as a one-off cost, and occurrences after the projection end are ignored. Property sale and purchase are one-shot events in the first simulated quarter at or after their dates.
- A sale occurs at the start of its quarter, transfers house value less remaining mortgage (including negative equity) to savings, and skips that quarter's house growth. A purchase is paid from savings and added to property value. Rent runs after sale until purchase, or indefinitely when no purchase is planned.
- Mortgage outflow is capital repayment plus the implied interest portion of the configured payment; there is no separate mortgage-rate/amortisation model.
- Quarterly cash reconciliation is `ending savings = opening savings + total income − total outgoings`. House-sale equity is income; living spend, mortgage, rent, purchase, moving costs, and tax are outgoings.

## Tax assumptions

Tax is an estimate using fixed UK settings in `src/constants.js`, not an automatically updated tax-law service: two taxpayers, a £12,570 personal allowance each, basic rate 20% to £50,270, higher rate 40% to £125,140, additional rate 45%, a £5,000 savings starting-rate band, and 25% of each private pension drawdown tax-free. The form has no tax inputs. It is recalculated cumulatively over simulated quarters of each April–March tax year; each quarter records the change in cumulative liability and can therefore contain a refund. Calendar-year table rows can span two tax years and need not equal a standalone annual tax calculation.

Net salary, one-off events, property proceeds, and savings principal are not taxed. The taxable private-pension fraction and the owner's state pensions belong to person 1; the spouse state pension belongs to person 2; positive savings interest is split equally. Savings starting-rate relief and the Personal Savings Allowance are modelled. National Insurance, dividends, capital gains, personal-allowance taper above £100,000, and other reliefs are not modelled.

## Outputs and interaction

The result is a quarterly series rendered as calendar-year summaries expandable to quarters, a reorderable table, negative-savings warnings, and a stacked savings/pension/housing-equity chart. Annual income/outgoing/tax figures are sums of displayed quarters; annual opening/closing balances come from the first/last available quarter.

The private pension inputs have a collapsible list of five account balances. Current pot is a read-only total of those balances. Pension drawdown remains part of the Pension Income, tax, and pension-balance calculations, but no longer has a separate display column. The One-offs / Other column shows one-off events and house-sale equity less rent, house purchase and moving costs, with each item (receipts positive, costs negative) in its tooltip. It is a display net only: Total Income still includes the events and sale, and Total Outgoings still includes rent and purchase. A column order saved under an earlier column set keeps its layout: it gains the pension columns after the pension pot, and the retired Rent, House Purchase and Other columns are dropped.

There is no drawdown optimiser: the former "Find lowest" button and its search were removed.

Named scenarios and column order persist only in the current browser's `localStorage`. Choosing a saved scenario in the dropdown loads and runs it (there is no Load button), and loading is one undoable step. Undo and Redo sit beside the title above the inputs. Saving does not sync or transmit data. Scenario storage is schema v7; v1 documents and the unversioned legacy map are migrated on read, turning the single drawdown start/rate into a one-line drawdown list, v2 documents also gain the pension account balances, v3 documents gain the life-plan lists (the explicit purchase date becomes a rental period, the spend figure becomes NL spending plus one UK spending line from the move, drawdown lines keep their own dates, signed events become cost/receipt entries, and moving-cost lists start empty), v4 documents gain a pension phase on each UK spending line based on its start date, v5 documents gain an empty repeating-cost list, and v6 documents gain a pension phase on each drawdown line by the same rule. Tax values saved by older versions are ignored. Documents are rewritten as v7 on the next save. Undo/redo is in-memory, snapshot-based, capped at 100 steps, and resets on reload.

## Acceptance expectations

- Re-running unchanged inputs at the same supplied start quarter yields deeply equal quarterly results through 2060 Q4.
- Every quarter satisfies cash reconciliation within floating-point tolerance; annual flow fields equal their quarter sums and annual endpoint balances equal the appropriate quarter endpoints.
- Real annual rates compound to the entered annual rate over four quarters; salary retirement-quarter proration and one-shot events/property transitions occur once at documented boundaries.
- Tax tests cover April–March rollover, partial tax years, one/two-person attribution, savings relief, tax-free pension drawdown, and possible cumulative refunds.
- Persistence tests cover malformed storage, complete round trips, legacy-shape migration, and unchanged scenario semantics; history tests cover coalescing, redo invalidation, limits, and restore without recursive recording.
- A production candidate must pass `npm run check`, which executes the complete Node test suite and production build, followed by a browser smoke check.

## Deferred capabilities

Stochastic trials/percentile outcomes and automatic optimisation of sustainable spend remain future work. Preserve deterministic mode as the mechanics baseline when adding either capability.