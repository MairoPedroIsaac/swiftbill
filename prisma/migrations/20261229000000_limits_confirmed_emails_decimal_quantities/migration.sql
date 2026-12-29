-- Everything the December 2026 version needs. No rows are deleted.
-- Prisma runs this file as one step: if any line fails, nothing is changed.

-- 1. Quantities such as 1.5. Whole numbers keep their value.
--    DECIMAL and not DOUBLE PRECISION: the version of the app from before this change would save
--    wrong quantities into a DOUBLE PRECISION column, but it keeps working with DECIMAL.
ALTER TABLE "InvoiceLineItem" ALTER COLUMN "quantity" SET DEFAULT 1,
ALTER COLUMN "quantity" SET DATA TYPE DECIMAL(14,3);

-- 2. Counts recent sign-in, sign-up and password reset tries.
CREATE TABLE "RateLimit" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "resetAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "RateLimit_resetAt_idx" ON "RateLimit"("resetAt");

-- 3. New accounts must confirm their email address. Everyone who already has an account
--    counts as confirmed, so nobody is locked out.
UPDATE "User" SET "emailVerified" = CURRENT_TIMESTAMP WHERE "emailVerified" IS NULL;

-- 4. Row Level Security on, with no rules, keeps Supabase's public API out of these tables.
--    SwiftBill itself is not affected, because it connects as the owner of the tables.
--    Where it is already on, these lines change nothing.
ALTER TABLE "Account" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "VerificationToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BusinessProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Customer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Invoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InvoiceLineItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RateLimit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "_prisma_migrations" ENABLE ROW LEVEL SECURITY;
