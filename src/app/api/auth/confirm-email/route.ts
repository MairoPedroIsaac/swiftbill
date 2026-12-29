import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { confirmIdentifier } from "@/lib/confirmEmail";
import { hashToken } from "@/lib/passwordReset";
import { prisma } from "@/lib/prisma";
import { findUserByEmail } from "@/lib/users";

const schema = z.object({
  email: z.string().trim().toLowerCase().email(),
  token: z.string().regex(/^[a-f0-9]{64}$/),
});

const BAD_LINK = "This link has expired or was already used. Sign in, and we'll send you a new one if you still need it.";

export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: BAD_LINK }, { status: 400 });

  const { email, token } = parsed.data;
  const identifier = confirmIdentifier(email);

  try {
    const record = await prisma.verificationToken.findUnique({ where: { token: hashToken(token) } });
    if (!record || record.identifier !== identifier || record.expires < new Date()) {
      return NextResponse.json({ error: BAD_LINK }, { status: 400 });
    }

    const user = await findUserByEmail(email);
    if (!user) return NextResponse.json({ error: BAD_LINK }, { status: 400 });

    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { emailVerified: user.emailVerified ?? new Date() } }),
      prisma.verificationToken.deleteMany({ where: { identifier } }),
    ]);

    return NextResponse.json({ message: "Email confirmed. You can sign in now." });
  } catch (error) {
    console.error("Confirm email error:", error);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
