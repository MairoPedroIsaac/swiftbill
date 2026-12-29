import { ZERO_DECIMAL_CURRENCIES } from '@/utils/money';

/** Quantities are numbers in the form and Decimals when they come from the database. */
type Line = { quantity: number | { toNumber(): number }; rate: number };

/** Rounds to the currency's smallest unit: cents for USD, whole francs for RWF. */
export function roundMoney(amount: number, currency?: string | null): number {
  if (!Number.isFinite(amount)) return 0;
  const factor = ZERO_DECIMAL_CURRENCIES.has((currency || 'USD').toUpperCase()) ? 1 : 100;
  // toPrecision removes tiny computer errors first, so 1.005 becomes 1.01 and not 1.00
  return Math.round(Number((amount * factor).toPrecision(15))) / factor;
}

/** Quantity times rate for one line, rounded the way it is printed. */
export function lineAmount(item: Line, currency?: string | null): number {
  return roundMoney((Number(item.quantity) || 0) * (Number(item.rate) || 0), currency);
}

/**
 * The one place invoice totals are worked out. The builder, the PDF, the dashboard and the API
 * all use it, so they always show the same numbers and subtotal + tax always equals the total.
 */
export function invoiceTotals(
  items: Line[],
  taxRate?: number | null,
  currency?: string | null
) {
  const subtotal = roundMoney(items.reduce((sum, item) => sum + lineAmount(item, currency), 0), currency);
  const tax = roundMoney(subtotal * ((Number(taxRate) || 0) / 100), currency);
  return { subtotal, tax, total: roundMoney(subtotal + tax, currency) };
}

/** An amount in one currency. */
export interface CurrencyTotal {
  currency: string;
  amount: number;
}

/**
 * The numbers on the dashboard. Every currency gets its own total, because dollars and francs
 * cannot be added together.
 */
export function dashboardStats(
  invoices: { status: string; currency: string; taxRate: number; lineItems: Line[] }[],
  defaultCurrency?: string | null
) {
  const main = defaultCurrency || 'USD';

  const totalsFor = (status: string): CurrencyTotal[] => {
    const totals = new Map<string, number>();
    for (const { currency, taxRate, lineItems } of invoices.filter((inv) => inv.status === status)) {
      const { total } = invoiceTotals(lineItems, taxRate, currency);
      totals.set(currency, roundMoney((totals.get(currency) || 0) + total, currency));
    }
    // The user's own currency first, then A to Z
    return [...totals]
      .map(([currency, amount]) => ({ currency, amount }))
      .sort((a, b) => Number(b.currency === main) - Number(a.currency === main) || a.currency.localeCompare(b.currency));
  };
  const inMain = (totals: CurrencyTotal[]) => totals.find((t) => t.currency === main)?.amount || 0;

  const paidTotals = totalsFor('PAID');
  const draftTotals = totalsFor('DRAFT');
  return {
    totalInvoices: invoices.length,
    pendingDrafts: invoices.filter((inv) => inv.status === 'DRAFT').length,
    paidTotals,
    draftTotals,
    // The mobile app shows one amount, in the user's own currency
    paidAmount: inMain(paidTotals),
    totalDraftAmount: inMain(draftTotals),
  };
}
