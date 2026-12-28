import { beforeEach, describe, expect, it, vi } from "vitest";
import { encode } from "next-auth/jwt";
import { authOptions } from "@/lib/auth";
import { sendMail } from "@/lib/mailer";
import { createMobileToken, getApiSession, isAllowedAppRedirect } from "@/lib/mobileAuth";
import { POST as register } from "@/app/api/auth/register/route";
import { POST as forgot } from "@/app/api/auth/forgot-password/route";
import { POST as reset } from "@/app/api/auth/reset-password/route";
import { POST as mobileLogin } from "@/app/api/mobile/login/route";
import { db, fakePrisma, resetDb } from "./fakeDb";
import { addUser, jsonRequest } from "./helpers";

const web = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => web.headers, cookies: async () => ({ getAll: () => [], get: () => undefined }) }));
vi.mock("next-auth/next", () => ({ getServerSession: vi.fn(async () => null) }));

const authorize = (email: string, password: string) =>
  (authOptions.providers.find((p) => p.id === "credentials") as any).options.authorize({ email, password });
const jwt = (args: object) => (authOptions.callbacks!.jwt as any)(args);
const mails = vi.mocked(sendMail);
const tokenFromMail = () => mails.mock.calls.at(-1)![0].text.match(/token=([a-f0-9]{64})/)![1];
const forgotFor = (email: string) => forgot(jsonRequest("/api/auth/forgot-password", "POST", { email }));
const resetWith = (body: object) => reset(jsonRequest("/api/auth/reset-password", "POST", body));

beforeEach(() => {
  resetDb();
  mails.mockReset();
  mails.mockResolvedValue(undefined);
  web.headers = new Headers();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("sign up", () => {
  const signUp = (body: unknown) => register(jsonRequest("/api/auth/register", "POST", body));

  it("creates an account, stores a hash and lowercases the email", async () => {
    expect((await signUp({ email: " Ana@Example.com ", password: "password1" })).status).toBe(201);
    expect(db.user[0].email).toBe("ana@example.com");
    expect(db.user[0].password).not.toContain("password1");
  });

  it("refuses the same email in other letter case", async () => {
    await addUser("Ana@Example.com", "password1");
    expect((await signUp({ email: "ana@example.com", password: "password1" })).status).toBe(409);
  });

  it("refuses bad input", async () => {
    for (const body of [null, {}, { email: "nope", password: "password1" }, { email: "a@b.com", password: "short" }, { email: "a@b.com", password: ["1", "2", "3", "4", "5", "6", "7", "8"] }]) {
      expect((await signUp(body)).status).toBe(400);
    }
  });

  it("does not leak internal error details", async () => {
    vi.spyOn(fakePrisma.user, "create").mockRejectedValueOnce(new Error("secret-host refused"));
    const res = await signUp({ email: "a@b.com", password: "password1" });
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret-host");
  });
});

describe("sign in", () => {
  it("accepts the right password, in any email letter case", async () => {
    await addUser("Ana@Example.com", "password1");
    expect((await authorize("ana@example.com", "password1")).email).toBe("Ana@Example.com");
  });

  it("refuses a wrong password, an unknown email and a Google-only account", async () => {
    await addUser("ana@example.com", "password1");
    await addUser("google@example.com");
    await expect(authorize("ana@example.com", "wrong")).rejects.toThrow("Invalid email or password");
    await expect(authorize("who@example.com", "password1")).rejects.toThrow("Invalid email or password");
    await expect(authorize("google@example.com", "password1")).rejects.toThrow("Invalid email or password");
  });

  it("never treats _ in an email as a wildcard", async () => {
    await addUser("john@example.com", "password1");
    await expect(authorize("jo_n@example.com", "password1")).rejects.toThrow("Invalid email or password");
  });

  it("signs in to the mobile app", async () => {
    await addUser("ana@example.com", "password1");
    const good = await mobileLogin(jsonRequest("/api/mobile/login", "POST", { email: "ANA@example.com", password: "password1" }));
    const { token } = await good.json();
    web.headers = new Headers({ authorization: `Bearer ${token}` });
    expect(await getApiSession()).toEqual({ user: { email: "ana@example.com" } });
    expect((await mobileLogin(jsonRequest("/api/mobile/login", "POST", { email: "ana@example.com", password: "nope" }))).status).toBe(401);
  });
});

describe("password reset", () => {
  it("works once, and only with the emailed link", async () => {
    await addUser("ana@example.com", "password1");
    await forgotFor("ana@example.com");
    const token = tokenFromMail();
    expect((await resetWith({ email: "ana@example.com", token: "0".repeat(64), password: "password2" })).status).toBe(400);
    expect((await resetWith({ email: "ana@example.com", token, password: "password2" })).status).toBe(200);
    expect((await resetWith({ email: "ana@example.com", token, password: "password3" })).status).toBe(400);
    await expect(authorize("ana@example.com", "password2")).resolves.toBeTruthy();
  });

  it("refuses an expired link", async () => {
    await addUser("ana@example.com", "password1");
    await forgotFor("ana@example.com");
    db.verificationToken[0].expires = new Date(Date.now() - 1000);
    expect((await resetWith({ email: "ana@example.com", token: tokenFromMail(), password: "password2" })).status).toBe(400);
  });

  it("cannot be used to take over a similar looking email", async () => {
    await addUser("john@example.com", "victim-password");
    await addUser("jo_n@example.com", "password1");
    await forgotFor("jo_n@example.com");
    expect(mails.mock.calls[0][0].to).toBe("jo_n@example.com");
    await resetWith({ email: "jo_n@example.com", token: tokenFromMail(), password: "attacker-pass" });
    await expect(authorize("john@example.com", "victim-password")).resolves.toBeTruthy();
    await expect(authorize("john@example.com", "attacker-pass")).rejects.toThrow();
  });

  it("sends at most one email a minute, for Google accounts too", async () => {
    await addUser("ana@example.com", "password1");
    await addUser("google@example.com");
    for (const email of ["ana@example.com", "ana@example.com", "google@example.com", "google@example.com"]) await forgotFor(email);
    expect(mails).toHaveBeenCalledTimes(2);
  });

  it("lets the person try again straight away if the email failed", async () => {
    await addUser("ana@example.com", "password1");
    mails.mockRejectedValueOnce(new Error("smtp down"));
    expect((await forgotFor("ana@example.com")).status).toBe(500);
    expect((await forgotFor("ana@example.com")).status).toBe(200);
    expect(mails).toHaveBeenCalledTimes(2);
  });

  it("gives the same answer for an unknown email", async () => {
    await addUser("ana@example.com", "password1");
    const known = await (await forgotFor("ana@example.com")).json();
    expect(await (await forgotFor("nobody@example.com")).json()).toEqual(known);
  });
});

describe("sessions", () => {
  it("ends website and app sessions when the password changes", async () => {
    const user = await addUser("ana@example.com", "password1");
    const token = await jwt({ token: {}, user });
    await expect(jwt({ token })).resolves.toBeTruthy();
    web.headers = new Headers({ authorization: `Bearer ${await createMobileToken(user)}` });
    expect(await getApiSession()).not.toBeNull();

    await forgotFor("ana@example.com");
    await resetWith({ email: "ana@example.com", token: tokenFromMail(), password: "password2" });
    await expect(jwt({ token })).rejects.toThrow("Session ended");
    expect(await getApiSession()).toBeNull();
  });

  it("keeps people signed in if the database has a hiccup", async () => {
    const token = await jwt({ token: {}, user: await addUser("google@example.com") });
    vi.spyOn(fakePrisma.user, "findUnique").mockRejectedValueOnce(new Error("timeout"));
    await expect(jwt({ token })).resolves.toBe(token);
  });

  it("refuses forged, old-style and missing app tokens", async () => {
    const user = await addUser("ana@example.com", "password1");
    const old = await encode({ token: { sub: user.id, email: user.email, mobile: true }, secret: process.env.NEXTAUTH_SECRET! });
    const forged = await encode({ token: { sub: user.id, email: user.email, mobile: true }, secret: "another-secret" });
    for (const value of ["", "Bearer nonsense", `Bearer ${old}`, `Bearer ${forged}`]) {
      web.headers = new Headers({ authorization: value });
      expect(await getApiSession()).toBeNull();
    }
  });

  it("only hands app tokens to the SwiftBill app in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(isAllowedAppRedirect("swiftbillmobile://auth")).toBe(true);
    expect(isAllowedAppRedirect("exp://evil.example.com")).toBe(false);
    expect(isAllowedAppRedirect("https://evil.example.com")).toBe(false);
    vi.unstubAllEnvs();
  });
});
