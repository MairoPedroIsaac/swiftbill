import { vi } from "vitest";

// Tests never reach the real database or send real email.
// The database is replaced below, and these settings point nowhere just in case.
process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:1/none";
process.env.DIRECT_URL = process.env.DATABASE_URL;
process.env.NEXTAUTH_SECRET = "test-secret-only-for-tests";
process.env.NEXTAUTH_URL = "http://localhost:3000";
process.env.SMTP_HOST = "";
process.env.NEXT_PUBLIC_SUPABASE_URL = "";
process.env.SUPABASE_SERVICE_ROLE_KEY = "";

vi.mock("@/lib/prisma", async () => ({ prisma: (await import("./fakeDb")).fakePrisma }));
vi.mock("@/lib/mailer", () => ({ sendMail: vi.fn(async () => {}), mailerConfigured: () => true }));
