import { describe, expect, it } from "vitest";
import { dashboardStats, invoiceTotals, lineAmount, roundMoney } from "@/utils/totals";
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

  it("works with part quantities", () => {
    expect(lineAmount({ quantity: 1.5, rate: 99.99 }, "USD")).toBe(149.99); // 149.985
    expect(lineAmount({ quantity: 1.1, rate: 1.15 }, "USD")).toBe(1.27); // 1.265
    expect(lineAmount({ quantity: 2.675, rate: 1 }, "USD")).toBe(2.68);
    expect(lineAmount({ quantity: 1.5, rate: 333 }, "RWF")).toBe(500); // 499.5
    expect(invoiceTotals([{ quantity: 1.5, rate: 100 }, { quantity: 0.25, rate: 40 }], 18, "USD")).toEqual({ subtotal: 160, tax: 28.8, total: 188.8 });
  });

  it("is exact for every part quantity a person can type", () => {
    for (let thousandths = 1; thousandths <= 5000; thousandths += 3) {
      for (const cents of [1, 35, 1999, 9999, 123456]) {
        // The same sum in whole numbers, where computers make no rounding errors
        const exact = Math.floor((thousandths * cents + 500) / 1000) / 100;
        expect(lineAmount({ quantity: thousandths / 1000, rate: cents / 100 }, "USD")).toBe(exact);
      }
    }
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

describe("dashboard numbers", () => {
  const invoice = (status: string, currency: string, rate: number, quantity = 1) => ({ status, currency, taxRate: 0, lineItems: [{ quantity, rate }] });

  it("adds up each currency on its own, the user's own currency first", () => {
    const stats = dashboardStats(
      [invoice("PAID", "EUR", 0.1), invoice("PAID", "EUR", 0.2), invoice("PAID", "USD", 5), invoice("SENT", "USD", 999), invoice("DRAFT", "RWF", 1000, 1.5)],
      "USD"
    );
    expect(stats).toEqual({
      totalInvoices: 5,
      pendingDrafts: 1,
      paidTotals: [{ currency: "USD", amount: 5 }, { currency: "EUR", amount: 0.3 }],
      draftTotals: [{ currency: "RWF", amount: 1500 }],
      paidAmount: 5,
      totalDraftAmount: 0,
    });
  });

  it("is all zero without invoices", () => {
    expect(dashboardStats([])).toEqual({ totalInvoices: 0, pendingDrafts: 0, paidTotals: [], draftTotals: [], paidAmount: 0, totalDraftAmount: 0 });
  });
});
