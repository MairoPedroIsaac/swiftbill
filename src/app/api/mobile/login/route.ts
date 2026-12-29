import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createMobileToken } from "@/lib/mobileAuth";
import { checkPassword, SIGN_IN_PROBLEMS } from "@/lib/signIn";

const schema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

const PROBLEMS = {
  wrong: { status: 401, error: "Wrong email or password." },
  google: { status: 401, error: "This account uses Google. Tap Continue with Google." },
  limited: { status: 429, error: SIGN_IN_PROBLEMS.limited },
  unconfirmed: { status: 403, error: SIGN_IN_PROBLEMS.unconfirmed },
  unsent: { status: 403, error: SIGN_IN_PROBLEMS.unsent },
};

// Email and password sign in for the mobile app.
export async function POST(req: NextRequest) {
  try {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Enter your email and password." }, { status: 400 });
    }
    const { user, problem } = await checkPassword(parsed.data.email, parsed.data.password);
    if (problem) {
      const { status, error } = PROBLEMS[problem];
      return NextResponse.json({ error }, { status });
    }

    const token = await createMobileToken({ id: user.id, email: user.email, name: user.name, password: user.password });
    return NextResponse.json({
      token,
      user: { name: user.name, email: user.email, image: user.image },
    });
  } catch (error) {
    console.error("Mobile login error:", error);
    return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}
