import { ZERO_DECIMAL_CURRENCIES } from '@/utils/money';

/** Rounds to the currency's smallest unit: cents for USD, whole francs for RWF. */
export function roundMoney(amount: number, currency?: string | null): number {
  if (!Number.isFinite(amount)) return 0;
  const factor = ZERO_DECIMAL_CURRENCIES.has((currency || 'USD').toUpperCase()) ? 1 : 100;
  // toPrecision removes tiny computer errors first, so 1.005 becomes 1.01 and not 1.00
  return Math.round(Number((amount * factor).toPrecision(15))) / factor;
}

/** Quantity times rate for one line, rounded the way it is printed. */
export function lineAmount(item: { quantity: number; rate: number }, currency?: string | null): number {
  return roundMoney((Number(item.quantity) || 0) * (Number(item.rate) || 0), currency);
}

/**
 * The one place invoice totals are worked out. The builder, the PDF, the dashboard and the API
 * all use it, so they always show the same numbers and subtotal + tax always equals the total.
 */
export function invoiceTotals(
  items: { quantity: number; rate: number }[],
  taxRate?: number | null,
  currency?: string | null
) {
  const subtotal = roundMoney(items.reduce((sum, item) => sum + lineAmount(item, currency), 0), currency);
  const tax = roundMoney(subtotal * ((Number(taxRate) || 0) / 100), currency);
  return { subtotal, tax, total: roundMoney(subtotal + tax, currency) };
}
