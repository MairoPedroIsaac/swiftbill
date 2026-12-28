// A tiny in-memory stand-in for the database, with only the calls the app makes.
// Case-insensitive matching treats "_" and "%" as wildcards, the way Postgres does.
import { Prisma } from "@prisma/client";

type Row = Record<string, any>;
export const db: Record<string, Row[]> = {};
let nextId = 1;

export function resetDb() {
  for (const t of ["user", "businessProfile", "customer", "item", "invoice", "invoiceLineItem", "verificationToken", "session"]) db[t] = [];
  nextId = 1;
}
resetDb();

function ilike(value: string, pattern: string) {
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\") re += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    else if (c === "%") re += ".*";
    else if (c === "_") re += ".";
    else re += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, "is").test(value);
}

function matches(row: Row, where: Row = {}) {
  return Object.entries(where).every(([key, want]) => {
    const have = row[key];
    if (want === undefined) return true;
    if (want === null || typeof want !== "object") return have === want;
    if (want.mode === "insensitive") return have != null && ilike(have, want.equals);
    if ("not" in want) return have !== want.not;
    if ("gt" in want) return have > want.gt;
    throw new Error(`fakeDb does not know this filter: ${key} ${JSON.stringify(want)}`);
  });
}

function withRelations(table: string, row: Row | undefined): Row | null {
  if (!row) return null;
  if (table === "user") {
    const p = db.businessProfile.find((b) => b.userId === row.id);
    return {
      ...row,
      businessProfile: p
        ? {
            ...p,
            customers: db.customer.filter((c) => c.businessProfileId === p.id),
            items: db.item.filter((i) => i.businessProfileId === p.id),
          }
        : null,
    };
  }
  if (table === "invoice") {
    return {
      ...row,
      lineItems: db.invoiceLineItem.filter((l) => l.invoiceId === row.id),
      customer: db.customer.find((c) => c.id === row.customerId),
    };
  }
  return { ...row };
}

const missing = () => new Prisma.PrismaClientKnownRequestError("No record", { code: "P2025", clientVersion: "test" });

function insert(table: string, data: Row): Row {
  const { businessProfile, lineItems, ...own } = data;
  if (table === "user" && db.user.some((u) => u.email === own.email)) {
    throw new Prisma.PrismaClientKnownRequestError("Duplicate", { code: "P2002", clientVersion: "test" });
  }
  const row: Row = { id: `${table}-${nextId++}`, ...own };
  db[table].push(row);
  if (businessProfile) insert("businessProfile", { userId: row.id, lastInvoiceNumber: 0, invoicePrefix: "INV-", defaultCurrency: "USD", ...businessProfile.create });
  for (const l of lineItems?.create ?? []) insert("invoiceLineItem", { ...l, invoiceId: row.id });
  return row;
}

function change(row: Row, data: Row) {
  const { lineItems, ...own } = data;
  for (const [k, v] of Object.entries(own)) {
    if (v !== undefined) row[k] = v && typeof v === "object" && "increment" in v ? row[k] + v.increment : v;
  }
  for (const l of lineItems?.create ?? []) insert("invoiceLineItem", { ...l, invoiceId: row.id });
}

function table(name: string) {
  const first = async ({ where }: Row) => withRelations(name, db[name].find((r) => matches(r, where)));
  return {
    findUnique: first,
    findFirst: first,
    findMany: async ({ where, skip = 0, take }: Row) =>
      db[name].filter((r) => matches(r, where)).slice(skip, take ? skip + take : undefined).map((r) => withRelations(name, r)),
    count: async ({ where }: Row) => db[name].filter((r) => matches(r, where)).length,
    create: async ({ data }: Row) => withRelations(name, insert(name, data)),
    update: async ({ where, data }: Row) => {
      const row = db[name].find((r) => matches(r, where));
      if (!row) throw missing();
      change(row, data);
      return withRelations(name, row);
    },
    upsert: async ({ where, update, create }: Row) => {
      const row = db[name].find((r) => matches(r, where));
      if (row) change(row, update);
      return withRelations(name, row ?? insert(name, create));
    },
    deleteMany: async ({ where }: Row) => {
      const before = db[name].length;
      db[name] = db[name].filter((r) => !matches(r, where));
      return { count: before - db[name].length };
    },
  };
}

export const fakePrisma: Row = Object.fromEntries(Object.keys(db).map((t) => [t, table(t)]));

// Like a real transaction: if anything fails, everything goes back to how it was.
fakePrisma.$transaction = async (work: any) => {
  if (Array.isArray(work)) return Promise.all(work);
  const before = structuredClone(db);
  try {
    return await work(fakePrisma);
  } catch (error) {
    Object.assign(db, before);
    throw error;
  }
};
