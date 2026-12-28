import { headers } from "next/headers";
import { getServerSession } from "next-auth/next";
import { encode, decode } from "next-auth/jwt";
import { authOptions } from "@/lib/auth";
import { isTokenCurrent, passwordVersion } from "@/lib/sessionVersion";

// Sign-in tokens for the SwiftBill mobile app.
// The app cannot use the website's cookies, so it sends
// "Authorization: Bearer <token>" instead. Tokens are encrypted
// with NEXTAUTH_SECRET, the same secret as the website's sessions.

const MOBILE_TOKEN_MAX_AGE = 60 * 60 * 24 * 60; // 60 days

export async function createMobileToken(user: {
  id: string;
  email: string;
  name?: string | null;
  password: string | null;
}) {
  return encode({
    token: { sub: user.id, email: user.email, name: user.name ?? null, mobile: true, pv: passwordVersion(user.password) },
    secret: process.env.NEXTAUTH_SECRET as string,
    maxAge: MOBILE_TOKEN_MAX_AGE,
  });
}

// Use in API routes instead of getServerSession(authOptions).
// Works for the website (cookie) and the mobile app (Bearer token).
export async function getApiSession(): Promise<{ user: { email: string } } | null> {
  const session = await getServerSession(authOptions);
  if (session?.user?.email) return { user: { email: session.user.email } };

  const auth = (await headers()).get("authorization") || "";
  if (!auth.toLowerCase().startsWith("bearer ")) return null;

  // decode fails on a bad or expired token
  const token = await decode({
    token: auth.slice(7).trim(),
    secret: process.env.NEXTAUTH_SECRET as string,
  }).catch(() => null);
  if (!token?.mobile || typeof token.email !== "string") return null;
  if (!(await isTokenCurrent(token.sub, token.pv))) return null;
  return { user: { email: token.email } };
}

// Only send tokens back to the SwiftBill app.
// exp:// opens any Expo Go project, so a bad link could send a token to a stranger.
// It is only allowed in development, or when ALLOW_EXPO_GO is set to "true".
export function isAllowedAppRedirect(url: string | null): url is string {
  if (!url) return false;
  if (url.startsWith("swiftbillmobile://")) return true;
  const expoGo = process.env.NODE_ENV !== "production" || process.env.ALLOW_EXPO_GO === "true";
  return expoGo && url.startsWith("exp://");
}
