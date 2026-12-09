/**
 * Shared domain contracts. This module intentionally has no runtime exports;
 * import its typedefs with `@typedef {import('./contracts.js').Name} Name`.
 */

/** @typedef {'GBP'|'EUR'} Currency */
/** @typedef {{fractYear:number, amount:number, description:string, currency:Currency}} Event */
/** @typedef {{startFY:number, rate:number}} DrawdownLine - Domain drawdown line: quarter-aligned start and annual decimal rate. */
/** @typedef {'custom'|'ukMove'|'ukPurchase'|'statePension'|'onePension'|'bothPensions'} LineAnchor - Plan date a schedule line starts at; 'custom' uses its own year + quarter. */
/** @typedef {'pre'|'one'|'both'} SpendingPeriod - UK spending phase: before either state pension, one partner's pension, or both partners' pensions. */
/** @typedef {{period:SpendingPeriod, anchor:LineAnchor, year:string, quarter:string, rate:string}} DrawdownSnapshot - Raw UI values of one drawdown line, shown in its pension phase. */
/** @typedef {{period:SpendingPeriod, anchor:LineAnchor, year:string, quarter:string, amount:string, currency:Currency}} SpendingSnapshot - Raw UI values of one UK spending line (annual amount). */
/** @typedef {{description:string, amount:number, currency:Currency}} MoveCostSnapshot - One moving-cost entry (positive amount), dated by its move. */
/** @typedef {Event & {kind:'cost'|'receipt'}} EventSnapshot - Ad hoc entry as entered: positive amount plus its kind. */
/** @typedef {'quarterly'|'half-yearly'|'yearly'|'two-yearly'} RepeatFrequency */
/** @typedef {{startFY:number, endFY:number, frequency:RepeatFrequency, amount:number, description:string, currency:Currency}} RepeatingCostSnapshot - Ad hoc repeating cost as entered: positive amount, inclusive start and end. */
/** @typedef {{startFY:number, endFY:number, everyQuarters:number, amount:number, description:string, currency:Currency}} RepeatingCost - Domain repeating cost: positive amount paid at startFY and every everyQuarters quarters up to endFY inclusive. */
/** @typedef {{startFY:number, amount:number}} SpendingLine - Domain UK spending line: start and annual GBP amount. */
/** @typedef {{fractYear:number, amount:number, description:string}} MovingCost - Domain moving cost: quarter and positive GBP amount. */
/** @typedef {{personalAllowance:number, basicLimit:number, higherLimit:number, basicRate:number, higherRate:number, additionalRate:number, savingsStartBand?:number, psaBasic?:number, psaHigher?:number}} TaxBands */
/** @typedef {{tax:number, taxable:number, psaUsed:number, bands:{basic:number,higher:number,additional:number}}} TaxPersonResult */
/** @typedef {{taxable:number,tax:number,psaUsed:number,basic:number,higher:number,additional:number}} TaxPersonDelta */
/**
 * Inputs to the quarterly retirement model. Rates are decimal annual rates and
 * all monetary values are GBP unless an Event explicitly identifies EUR.
 * @typedef {Object} SimulationParams
 * @property {number} eurGbp
 * @property {number} salary
 * @property {number} monthsWork
 * @property {number} savings
 * @property {number} savingsRate
 * @property {number} [borrowRate]
 * @property {number} pension
 * @property {number} pensionRate
 * @property {DrawdownLine[]} drawdowns - Rate schedule; each line applies from its start until the next line starts. No drawdown before the earliest line.
 * @property {number} spUser
 * @property {number} spUserFY
 * @property {number} spUser2
 * @property {number} spUser2FY
 * @property {number} spSpouse
 * @property {number} spSpouseFY
 * @property {number} spIncrease
 * @property {number} houseValue
 * @property {number} houseGrowth
 * @property {number} mortgageRem
 * @property {number} mortgagePay
 * @property {number} mortgageCapital
 * @property {number} houseSaleFY
 * @property {number} rentMonthly
 * @property {number} housePurchaseFY - Derived: UK move + rental period.
 * @property {number} [rentMonths] - UK rental period in months (whole quarters).
 * @property {number} housePurchasePrice
 * @property {number} targetSpend - NL annual spending, before the first UK spending line.
 * @property {SpendingLine[]} [ukSpending] - From each start, replaces the spending figure until the next line.
 * @property {MovingCost[]} [movingCosts] - Outgoings dated at the UK move and the UK purchase.
 * @property {1|2} taxPayers
 * @property {number} pensionTaxFree
 * @property {TaxBands} taxBands
 * @property {Event[]} events
 * @property {RepeatingCost[]} [repeatingCosts] - Expanded by the simulation into one cost per occurrence.
 * @property {number} [endFY]
 */
/** @typedef {{fq:number,year:number,quarter:number,salaryIncome:number,pensionGrowth:number,pensionDrawn:number,statePensionIncome:number,spOwnerIncome:number,spSpouseIncome:number,savingsInterest:number,oneOff:number,houseSale:number,totalIncome:number,mortgage:number,rent:number,housePurchase:number,moving:number,targetSpend:number,taxableIncome:number,tax:number,taxPensionIncome:number,taxSavingsInterest:number,taxPsaUsed:number,taxBasic:number,taxHigher:number,taxAdditional:number,taxP1:TaxPersonDelta,taxP2:TaxPersonDelta|null,totalOutgoings:number,pensionStart:number,pensionEnd:number,savingsEnd:number,houseVal:number,mortgageLeft:number}} QuarterResult */
/** @typedef {{year:number,quarters:QuarterResult[],salaryIncome:number,pensionGrowth:number,pensionDrawn:number,statePensionIncome:number,savingsInterest:number,oneOff:number,houseSale:number,totalIncome:number,mortgage:number,rent:number,housePurchase:number,moving:number,targetSpend:number,taxableIncome:number,tax:number,taxPensionIncome:number,taxSavingsInterest:number,taxPsaUsed:number,taxBasic:number,taxHigher:number,taxAdditional:number,taxP1:TaxPersonDelta|null,taxP2:TaxPersonDelta|null,totalOutgoings:number,pensionStart:number,pensionEnd:number,savingsEnd:number}} AnnualResult */
/** @typedef {{fieldCurrency:Record<string,Currency>,rawValues:Record<string,string>,plainValues:Record<string,string>,selectValues:Record<string,string>,events:EventSnapshot[],drawdowns:DrawdownSnapshot[],ukSpending:SpendingSnapshot[],ukMoveCosts:MoveCostSnapshot[],purchaseMoveCosts:MoveCostSnapshot[]}} FormSnapshot */
/** @typedef {FormSnapshot & {savedAt:string}} StoredScenario */

export {};
