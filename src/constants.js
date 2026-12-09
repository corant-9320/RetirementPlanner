/** Default inclusive projection horizon: 2060 Q4. */
export const DEFAULT_END_FY = 2060.75;

/**
 * UK income tax settings. These are fixed for now (there are no tax inputs on
 * the form): two taxpayers, each with the standard personal allowance.
 */
export const TAX_PAYERS = 2;
/** Tax-free share of each private pension drawdown (uncrystallised pot). */
export const PENSION_TAX_FREE = 0.25;
export const TAX_BANDS = Object.freeze({
  personalAllowance: 12570,
  basicLimit: 50270,
  higherLimit: 125140,
  basicRate: 0.20,
  higherRate: 0.40,
  additionalRate: 0.45,
  savingsStartBand: 5000,
});
