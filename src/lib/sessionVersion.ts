import crypto from "crypto";
import { prisma } from "@/lib/prisma";

/**
 * A short fingerprint of the user's stored password hash, kept inside every sign-in token.
 * When the password changes the fingerprint changes, so older tokens stop working
 * on all devices. Accounts without a password (Google) get a fixed value.
 */
export function passwordVersion(passwordHash?: string | null) {
  return crypto.createHash("sha256").update(passwordHash || "no-password").digest("hex").slice(0, 16);
}

/** True when the account still exists and its password has not changed since the token was made. */
export async function isTokenCurrent(userId: unknown, version: unknown) {
  if (typeof userId !== "string" || typeof version !== "string") return false;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { password: true } });
  return Boolean(user) && passwordVersion(user!.password) === version;
}
