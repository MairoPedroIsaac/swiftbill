import type { Account, Profile } from "next-auth";
import type { GoogleProfile } from "next-auth/providers/google";
import { prisma } from "@/lib/prisma";
import { appUrl, emailHtml } from "@/lib/emailTemplate";
import { sendMail } from "@/lib/mailer";
import { hashToken, newToken } from "@/lib/passwordReset";
import { sameText } from "@/lib/users";

/** Links to confirm a new account last one day. */
const CONFIRM_TTL_MS = 24 * 60 * 60 * 1000;

/** Tokens are stored in the VerificationToken table under this prefix. */
export const confirmIdentifier = (email: string) => `confirm-email:${email.toLowerCase()}`;

/** Emails a link that proves the person owns the address. Links sent earlier keep working. */
export async function sendConfirmEmail(email: string) {
  const identifier = confirmIdentifier(email);

  // At most one email a minute per address.
  const recent = await prisma.verificationToken.findFirst({
    where: { identifier, expires: { gt: new Date(Date.now() + CONFIRM_TTL_MS - 60_000) } },
  });
  if (recent) return;

  const token = newToken();
  await prisma.verificationToken.create({
    data: { identifier, token: hashToken(token), expires: new Date(Date.now() + CONFIRM_TTL_MS) },
  });

  const link = `${appUrl()}/auth/confirm-email?token=${token}&email=${encodeURIComponent(email)}`;
  try {
    await sendMail({
      to: email,
      subject: "Confirm your email for SwiftBill",
      text: `Welcome to SwiftBill.\n\nConfirm your email address here, then sign in (the link works for 24 hours):\n${link}\n\nIf you didn't sign up for SwiftBill, you can ignore this email.`,
      html: emailHtml(
        "Confirm your email",
        "Welcome to SwiftBill. Confirm that this is your email address, then sign in. The button below works for 24 hours. If you didn't sign up for SwiftBill, ignore this email.",
        link,
        "Confirm my email"
      ),
    });
  } catch (error) {
    // Forget the link, so the person can ask for another one straight away
    await prisma.verificationToken.deleteMany({ where: { token: hashToken(token) } });
    throw error;
  }
}

/**
 * For a Google sign-in with an email that somebody used to sign up with a password, but never
 * confirmed. Google has checked who owns the address, so the account becomes theirs and the
 * unconfirmed password stops working. Confirmed accounts are never changed here.
 */
export async function claimUnconfirmedAccount(account: Account, profile?: Profile) {
  const google = profile as Partial<GoogleProfile> | undefined;
  if (!google?.email || !google.email_verified) return;

  const user = await prisma.user.findFirst({
    where: { email: sameText(google.email), emailVerified: null, password: { not: null } },
    include: { accounts: true },
  });
  if (!user || user.accounts.length > 0) return;

  await prisma.user.update({
    where: { id: user.id },
    data: {
      password: null,
      emailVerified: new Date(),
      name: user.name ?? google.name,
      image: user.image ?? google.picture,
      accounts: {
        create: { type: account.type, provider: account.provider, providerAccountId: account.providerAccountId },
      },
    },
  });
}
