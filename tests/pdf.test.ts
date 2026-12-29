import { describe, expect, it } from "vitest";
import { buildInvoicePDF, type TemplateId } from "@/utils/pdfGenerator";
import type { InvoiceState } from "@/types/invoice";

const invoice: InvoiceState = {
  senderName: "Kigali Studio", senderAddress: "KG 1 Ave", clientName: "Akagera Tours", clientAddress: "Kigali",
  invoiceNumber: "INV-042", date: "2026-12-28", dueDate: "2027-01-11", currency: "USD", taxRate: 18,
  notes: "Thank you", terms: "Pay in 14 days",
  items: [
    { id: "1", description: "Website design", quantity: 2, rate: 600 },
    { id: "2", description: "Hosting", quantity: 1, rate: 99.99 },
  ],
};

// jsPDF writes text without compression, so the file can be searched for what it shows
const build = async (state: InvoiceState, template: TemplateId = "minimal") => {
  const doc = await buildInvoicePDF(state, template);
  return { doc, text: doc.output() };
};

describe("PDF export", () => {
  it.each(["minimal", "modern", "classic"] as const)("%s shows the number, client, items and total", async (template) => {
    const { doc, text } = await build(invoice, template);
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(doc.getNumberOfPages()).toBe(1);
    for (const part of ["INV-042", "Akagera Tours", "Website design", "Hosting", "$1,200.00", "$1,299.99", "$234.00", "$1,533.99", "28 Dec 2026"]) {
      expect(text).toContain(part);
    }
  });

  it.each(["minimal", "modern", "classic"] as const)("%s shows part quantities and the right amounts", async (template) => {
    const items = [{ id: "1", description: "Consulting hours", quantity: 1.5, rate: 99.99 }, { id: "2", description: "Fabric", quantity: 12.125, rate: 8 }];
    const { text } = await build({ ...invoice, items }, template);
    // 149.99 + 97.00 = 246.99, 18% tax is 44.46
    for (const part of ["(1.5)", "(12.125)", "$149.99", "$97.00", "$246.99", "$44.46", "$291.45"]) expect(text).toContain(part);
  });

  it("prints francs without cents", async () => {
    const { text } = await build({ ...invoice, currency: "RWF", taxRate: 0, items: [{ id: "1", description: "Work", quantity: 3, rate: 472000 }] });
    expect(text).toContain("RWF 1,416,000");
    expect(text).not.toContain("1,416,000.00");
  });

  it("carries on over more pages for many items", async () => {
    const items = Array.from({ length: 60 }, (_, i) => ({ id: `${i}`, description: `Line number ${i + 1}.`, quantity: 1, rate: 10 }));
    const { doc, text } = await build({ ...invoice, taxRate: 0, items });
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
    expect(text).toContain("Line number 60.");
    expect(text).toContain("$600.00");
  });

  it.each(["minimal", "modern", "classic"] as const)("%s never cuts off very long notes", async (template) => {
    const notes = Array.from({ length: 150 }, (_, i) => `Note ${i + 1}.`).join("\n");
    const { doc } = await build({ ...invoice, notes }, template);
    expect(doc.getNumberOfPages()).toBeGreaterThan(2);
    // Every note must sit above the footer, not below the edge of the page
    const pages = (doc.internal as unknown as { pages: string[][] }).pages.slice(1).map((p) => p.join("\n"));
    const seen = new Set<string>();
    for (const page of pages) {
      for (const m of page.matchAll(/([\d.]+) ([\d.-]+) Td\s*\((Note \d+\.)\) Tj/g)) {
        expect(Number(m[2])).toBeGreaterThan((297 - 273 - 1) * (72 / 25.4));
        seen.add(m[3]);
      }
    }
    expect(seen.size).toBe(150);
  });

  it("still works when everything is empty", async () => {
    const { text } = await build({ ...invoice, senderName: "", senderAddress: "", clientName: "", clientAddress: "", dueDate: "", notes: "", terms: "", items: [] });
    expect(text).toContain("Your business");
  });
});
