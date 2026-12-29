import { prisma } from "@/lib/prisma";
import bcrypt from "bcrypt";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { sendConfirmEmail } from "@/lib/confirmEmail";
import { tooManyEmails } from "@/lib/rateLimit";
import { findUserByEmail } from "@/lib/users";

const emailSchema = z.string().trim().toLowerCase().email();

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const password = body?.password;

    if (!body?.email || !password || typeof password !== "string") {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    // Email validation
    const parsedEmail = emailSchema.safeParse(body.email);
    if (!parsedEmail.success) {
      return NextResponse.json(
        { error: "Invalid email format" },
        { status: 400 }
      );
    }

    const email = parsedEmail.data;

    // Password length validation
    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long" },
        { status: 400 }
      );
    }

    if (password.length > 200) {
      return NextResponse.json(
        { error: "Password must be at most 200 characters long" },
        { status: 400 }
      );
    }

    if (await tooManyEmails(email)) {
      return NextResponse.json(
        { error: "Too many sign-ups. Please wait an hour and try again." },
        { status: 429 }
      );
    }

    // Check for duplicate email, in any letter case
    const existingUser = await findUserByEmail(email);

    if (existingUser) {
      return NextResponse.json(
        {
          error: existingUser.password && !existingUser.emailVerified
            ? "You already signed up with this email, but it isn't confirmed yet. Sign in and we'll send you a new link."
            : "An account with this email already exists",
        },
        { status: 409 }
      );
    }

    // Hash the password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create the user and initialize an empty BusinessProfile
    const user = await prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        businessProfile: {
          create: {
            name: "My Business",
          },
        },
      },
    });

    try {
      await sendConfirmEmail(email);
    } catch (error) {
      // Nobody could use the account without the email, so undo it and let the person try again
      console.error("Confirmation email error:", error);
      await prisma.user.deleteMany({ where: { id: user.id, emailVerified: null } });
      return NextResponse.json(
        { error: "We couldn't send the confirmation email. Please check the address and try again." },
        { status: 502 }
      );
    }

    return NextResponse.json(
      { message: "Check your email to confirm your account", userId: user.id },
      { status: 201 }
    );
  } catch (error) {
    // Two sign-ups with the same email at the same moment
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json(
        { error: "An account with this email already exists" },
        { status: 409 }
      );
    }
    console.error("Registration error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred during registration. Please try again." },
      { status: 500 }
    );
  }
}
