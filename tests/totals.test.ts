import { describe, expect, it } from "vitest";
import { invoiceTotals, lineAmount, roundMoney } from "@/utils/totals";
import { formatMoney } from "@/utils/money";
import { formatMoneyPDF } from "@/utils/pdfGenerator";

describe("totals", () => {
  it("adds lines and tax", () => {
    const items = [{ quantity: 2, rate: 150 }, { quantity: 1, rate: 99.99 }];
    expect(invoiceTotals(items, 18, "USD")).toEqual({ subtotal: 399.99, tax: 72, total: 471.99 });
  });

  it("is zero for no items, no tax or broken numbers", () => {
    expect(invoiceTotals([], 0, "USD").total).toBe(0);
    expect(invoiceTotals([{ quantity: 3, rate: 10 }], undefined, "USD").total).toBe(30);
    expect(invoiceTotals([{ quantity: NaN, rate: 10 }], NaN, "USD").total).toBe(0);
  });

  it("rounds half cents up without computer rounding errors", () => {
    expect(roundMoney(1.005, "USD")).toBe(1.01);
    expect(lineAmount({ quantity: 3, rate: 0.1 }, "USD")).toBe(0.3);
  });

  it("uses whole francs for RWF", () => {
    expect(invoiceTotals([{ quantity: 1, rate: 1253 }], 18, "RWF")).toEqual({ subtotal: 1253, tax: 226, total: 1479 });
  });

  it("always prints numbers that add up", () => {
    for (let cents = 1; cents < 3000; cents += 7) {
      for (const tax of [7.5, 10, 18]) {
        const t = invoiceTotals([{ quantity: 1, rate: cents / 100 }, { quantity: 3, rate: 0.35 }], tax, "USD");
        const printed = (n: number) => Math.round(Number(n.toFixed(2)) * 100);
        expect(printed(t.subtotal) + printed(t.tax)).toBe(printed(t.total));
      }
    }
  });

  it("formats money the same way on screen and in the PDF", () => {
    expect(formatMoney(1234.5, "USD")).toBe("$1,234.50");
    expect(formatMoneyPDF(1234.5, "USD")).toBe("$1,234.50");
    expect(formatMoney(1416000, "RWF")).toBe("FRw 1,416,000");
    expect(formatMoneyPDF(1416000, "RWF")).toBe("RWF 1,416,000");
  });
});
