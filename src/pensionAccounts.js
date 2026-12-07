/** Fixed pension accounts shown in the Private Pension fold. */
export const PENSION_ACCOUNTS = Object.freeze([
  { id: 'pensionAviva10285779', provider: 'Aviva', reference: '10285779' },
  { id: 'pensionAviva1737236', provider: 'Aviva', reference: '1737236' },
  { id: 'pensionAviva1737246', provider: 'Aviva', reference: '1737246' },
  { id: 'pensionAviva1737221', provider: 'Aviva', reference: '1737221' },
  { id: 'pensionStandardLifeD2025994000', provider: 'Standard Life', reference: 'D2025994000' },
]);

export const PENSION_ACCOUNT_IDS = Object.freeze(PENSION_ACCOUNTS.map(account => account.id));
