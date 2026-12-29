import crypto from "crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";

// How many tries are allowed, and in how many minutes.
const LIMITS = {
  // Passwords for one account, from one place
  signInHere: { max: 10, minutes: 15 },
  // Passwords for any account, from one place
  signInPlace: { max: 50, minutes: 15 },
  // Passwords for one account, from anywhere
  signInAccount: { max: 50, minutes: 60 },
  // Sign-up and password reset emails, to one address and from one place
  emailAddress: { max: 5, minutes: 60 },
  emailPlace: { max: 20, minutes: 60 },
  // Setting a new password with a link from an email
  resetPlace: { max: 20, minutes: 15 },
} as const;

type Limit = keyof typeof LIMITS;

const clean = (email: string) => email.trim().toLowerCase();

/** The visitor's address. Vercel sets this header itself, so visitors cannot fake it there. */
async function visitor() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}

// Emails and addresses are scrambled with the app's secret, so the table never shows who tried.
function counter(limit: Limit, who: string) {
  const ms = LIMITS[limit].minutes * 60_000;
  const period = Math.floor(Date.now() / ms);
  const key = crypto
    .createHmac("sha256", process.env.NEXTAUTH_SECRET || "")
    .update(`${limit}|${period}|${who}`)
    .digest("hex");
  return { key, resetAt: new Date((period + 1) * ms) };
}

/**
 * Counts one try and says whether that is too many. The count is in the database, because on
 * Vercel every request can run on another server. The database adds up tries that arrive together.
 */
async function tooMany(limit: Limit, who: string) {
  try {
    const { key, resetAt } = counter(limit, who);
    const { count } = await prisma.rateLimit.upsert({
      where: { key },
      create: { key, resetAt },
      update: { count: { increment: 1 } },
    });
    // A new counter is a good moment to clear out the old ones
    if (count === 1) await prisma.rateLimit.deleteMany({ where: { resetAt: { lt: new Date() } } });
    return count > LIMITS[limit].max;
  } catch (error) {
    // A problem with the counters must never keep people out of their accounts
    console.error("Rate limit error:", error);
    return false;
  }
}

/** Call before checking a password. */
export async function tooManySignIns(email: string) {
  const place = await visitor();
  // In this order, so one person cannot use up the account's own limit and lock the owner out
  return (
    (await tooMany("signInPlace", place)) ||
    (await tooMany("signInHere", `${clean(email)}|${place}`)) ||
    (await tooMany("signInAccount", clean(email)))
  );
}

/** Call after the right password (this place starts again) or a password reset (everywhere does). */
export async function clearSignIns(email: string, everywhere = false) {
  const keys = [counter("signInHere", `${clean(email)}|${await visitor()}`).key];
  if (everywhere) keys.push(counter("signInAccount", clean(email)).key);
  await prisma.rateLimit
    .deleteMany({ where: { key: { in: keys } } })
    .catch((error: unknown) => console.error("Rate limit error:", error));
}

/** Call before sending a sign-up or password reset email. */
export async function tooManyEmails(email: string) {
  return (await tooMany("emailPlace", await visitor())) || (await tooMany("emailAddress", clean(email)));
}

/** Call before trying a password reset link. */
export async function tooManyResets() {
  return tooMany("resetPlace", await visitor());
}
