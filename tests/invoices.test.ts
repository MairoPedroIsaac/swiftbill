import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, PATCH, POST, PUT } from "@/app/api/invoices/route";
import { PUT as saveProfile } from "@/app/api/user/profile/route";
import { db, resetDb } from "./fakeDb";
import { addUser, jsonRequest, profileOf } from "./helpers";

const session = vi.hoisted(() => ({ email: null as string | null }));
vi.mock("@/lib/mobileAuth", () => ({
  getApiSession: async () => (session.email ? { user: { email: session.email } } : null),
}));

const body = { clientName: "Akagera Tours", currency: "USD", taxRate: 18, date: "2026-12-28", items: [{ description: "Design", quantity: 2, rate: 100 }] };
const create = async (extra: object = {}) => (await POST(jsonRequest("/api/invoices", "POST", { ...body, ...extra }))).json();
const edit = (data: object) => PUT(jsonRequest("/api/invoices", "PUT", { ...body, ...data }));
const setStatus = (invoiceId: string, status: string) => PATCH(jsonRequest("/api/invoices", "PATCH", { invoiceId, status }));
const list = async (query = "") => (await GET(jsonRequest(`/api/invoices${query}`, "GET"))).json();

let userId: string;
beforeEach(async () => {
  resetDb();
  userId = (await addUser("ana@example.com", null)).id;
  session.email = "ana@example.com";
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("invoices", () => {
  it("needs a sign-in for everything", async () => {
    session.email = null;
    for (const res of [await GET(jsonRequest("/api/invoices", "GET")), await POST(jsonRequest("/api/invoices", "POST", body)), await edit({ id: "x" }), await setStatus("x", "PAID")]) {
      expect(res.status).toBe(401);
    }
  });

  it("creates invoices with numbers that count up", async () => {
    expect((await create()).invoice).toMatchObject({ invoiceNumber: "INV-001", status: "DRAFT", customer: { name: "Akagera Tours" } });
    expect((await create()).invoice.invoiceNumber).toBe("INV-002");
    expect(db.customer).toHaveLength(1);
  });

  it("explains bad input in plain words", async () => {
    const bad: [object, RegExp][] = [
      [{ items: [{ quantity: 0, rate: 1 }] }, /greater than 0/],
      [{ items: [{ quantity: 1.5, rate: 1 }] }, /integer/],
      [{ items: [{ quantity: 1, rate: -5 }] }, /negative/],
      [{ taxRate: -10 }, /negative/],
      [{ taxRate: "Infinity" }, /./],
    ];
    for (const [extra, message] of bad) {
      const res = await POST(jsonRequest("/api/invoices", "POST", { ...body, ...extra }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(message);
    }
    expect(db.invoice).toHaveLength(0);
  });

  it("updates an invoice in place", async () => {
    const { invoice } = await create();
    const res = await edit({ id: invoice.id, items: [{ description: "Logo", quantity: 1, rate: 50 }], template: "modern" });
    expect((await res.json()).invoice).toMatchObject({ invoiceNumber: "INV-001", template: "modern", lineItems: [{ description: "Logo" }] });
    expect(db.invoice).toHaveLength(1);
  });

  it("locks paid invoices until the status is changed back", async () => {
    const { invoice } = await create();
    await setStatus(invoice.id, "PAID");
    const res = await edit({ id: invoice.id, items: [{ description: "Changed", quantity: 1, rate: 1 }] });
    expect(res.status).toBe(409);
    expect(db.invoiceLineItem.map((l) => l.description)).toEqual(["Design"]);
    await setStatus(invoice.id, "DRAFT");
    expect((await edit({ id: invoice.id })).status).toBe(200);
  });

  it("never shows or changes another person's invoice", async () => {
    const { invoice } = await create();
    await addUser("other@example.com");
    session.email = "other@example.com";
    expect((await list()).invoices).toEqual([]);
    expect((await edit({ id: invoice.id })).status).toBe(404);
    expect((await setStatus(invoice.id, "PAID")).status).toBe(404);
    const stolen = await POST(jsonRequest("/api/invoices", "POST", { ...body, customerId: db.customer[0].id }));
    expect(stolen.status).toBe(400);
  });

  it("does not mix up names that contain % or _", async () => {
    await create({ clientName: "AxB", items: [{ description: "50 day deposit", quantity: 1, rate: 10 }] });
    const { invoice } = await create({ clientName: "A_B", items: [{ description: "50% deposit", quantity: 1, rate: 99 }] });
    expect(invoice.customer.name).toBe("A_B");
    expect(db.item.map((i) => [i.name, i.defaultRate])).toEqual([["50 day deposit", 10], ["50% deposit", 99]]);
  });

  it("adds up the dashboard numbers", async () => {
    const paid = await create();
    await create();
    await setStatus(paid.invoice.id, "PAID");
    expect((await list()).stats).toEqual({ totalInvoices: 2, paidAmount: 236, pendingDrafts: 1, totalDraftAmount: 236 });
  });

  it("copes with odd page numbers", async () => {
    await create();
    expect((await list("?page=0&limit=-5")).pagination).toMatchObject({ page: 1, limit: 10 });
    expect((await list("?page=abc&limit=999999")).pagination).toMatchObject({ page: 1, limit: 100 });
  });
});

describe("settings", () => {
  const save = (data: object) => saveProfile(jsonRequest("/api/user/profile", "PUT", data));

  it("changes only what was sent", async () => {
    await save({ businessName: "Studio", businessAddress: "Kigali", defaultCurrency: "RWF", businessLogo: "data:image/png;base64,AAAA" });
    await save({ businessPhone: "0780000000" });
    expect(profileOf(userId)).toMatchObject({ name: "Studio", address: "Kigali", defaultCurrency: "RWF", phone: "0780000000", logoUrl: "data:image/png;base64,AAAA" });
  });

  it("only accepts real picture types as a profile photo", async () => {
    expect((await save({ image: "data:text/html;base64,PGgxPg==" })).status).toBe(400);
    expect((await save({ image: "data:image/svg+xml;base64,PGgxPg==" })).status).toBe(400);
    expect((await save({ image: "https://example.com/tracker.gif" })).status).toBe(200);
    expect(db.user[0].image).toBeUndefined();
    expect((await save({ image: "data:image/png;base64,AAAA" })).status).toBe(200);
  });
});
