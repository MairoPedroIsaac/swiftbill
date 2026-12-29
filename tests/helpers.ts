import bcrypt from "bcrypt";
import { NextRequest } from "next/server";
import { db, fakePrisma } from "./fakeDb";

export const jsonRequest = (path: string, method: string, body?: unknown) =>
  new NextRequest(`http://localhost:3000${path}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** Adds a user with a business and a confirmed email. Low bcrypt cost keeps the tests fast. */
export async function addUser(email: string, password: string | null = null, extra: object = {}) {
  return fakePrisma.user.create({
    data: {
      email,
      name: email.split("@")[0],
      emailVerified: new Date("2026-01-01"),
      password: password ? await bcrypt.hash(password, 4) : null,
      businessProfile: { create: { name: "Test Business" } },
      ...extra,
    },
  });
}

export const profileOf = (userId: string) => db.businessProfile.find((p) => p.userId === userId)!;
