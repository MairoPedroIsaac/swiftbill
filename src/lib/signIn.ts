import bcrypt from "bcrypt";
import { sendConfirmEmail } from "@/lib/confirmEmail";
import { clearSignIns, tooManyEmails, tooManySignIns } from "@/lib/rateLimit";
import { findUserByEmail } from "@/lib/users";

/** Words for the problems that are the same on the website and in the mobile app. */
export const SIGN_IN_PROBLEMS = {
  limited: "Too many tries. Please wait 15 minutes, or reset your password.",
  unconfirmed: "Please confirm your email first. We've sent you a link, so check your inbox and your spam folder.",
  unsent: "Please confirm your email first. We couldn't send the link right now, so please try again in a few minutes.",
};

/** The one check for an email and password. The website and the mobile app both use it. */
export async function checkPassword(email: string, password: string) {
  if (await tooManySignIns(email)) return { problem: "limited" } as const;

  const user = await findUserByEmail(email);
  if (!user?.email) return { problem: "wrong" } as const;
  if (!user.password) return { problem: "google" } as const;
  if (!(await bcrypt.compare(password, user.password))) return { problem: "wrong" } as const;
  await clearSignIns(email);

  if (!user.emailVerified) {
    // The first link may be lost or too old, so signing in sends a new one
    try {
      if (!(await tooManyEmails(user.email))) await sendConfirmEmail(user.email);
    } catch (error) {
      console.error("Confirmation email error:", error);
      return { problem: "unsent" } as const;
    }
    return { problem: "unconfirmed" } as const;
  }

  return { user: { ...user, email: user.email } };
}
