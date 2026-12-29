import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encode } from "next-auth/jwt";
import { authOptions } from "@/lib/auth";
import { sendMail } from "@/lib/mailer";
import { createMobileToken, getApiSession, isAllowedAppRedirect } from "@/lib/mobileAuth";
import { POST as register } from "@/app/api/auth/register/route";
import { POST as confirm } from "@/app/api/auth/confirm-email/route";
import { POST as forgot } from "@/app/api/auth/forgot-password/route";
import { POST as reset } from "@/app/api/auth/reset-password/route";
import { POST as mobileLogin } from "@/app/api/mobile/login/route";
import { PUT as saveProfile } from "@/app/api/user/profile/route";
import { db, fakePrisma, resetDb } from "./fakeDb";
import { addUser, jsonRequest } from "./helpers";

const web = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => web.headers, cookies: async () => ({ getAll: () => [], get: () => undefined }) }));
vi.mock("next-auth/next", () => ({ getServerSession: vi.fn(async () => null) }));

const authorize = (email: string, password: string) =>
  (authOptions.providers.find((p) => p.id === "credentials") as any).options.authorize({ email, password });
const phone = (email: string, password: string) => mobileLogin(jsonRequest("/api/mobile/login", "POST", { email, password }));
const jwt = (args: object) => (authOptions.callbacks!.jwt as any)(args);
const mails = vi.mocked(sendMail);
const tokenFromMail = () => mails.mock.calls.at(-1)![0].text.match(/token=([a-f0-9]{64})/)![1];
const forgotFor = (email: string) => forgot(jsonRequest("/api/auth/forgot-password", "POST", { email }));
const resetWith = (body: object) => reset(jsonRequest("/api/auth/reset-password", "POST", body));
const signUp = (body: unknown) => register(jsonRequest("/api/auth/register", "POST", body));
const confirmWith = (email: string, token: string) => confirm(jsonRequest("/api/auth/confirm-email", "POST", { email, token }));
const from = (ip: string) => (web.headers = new Headers({ "x-forwarded-for": ip }));
const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);

// The clock only moves when a test moves it, so the time limits are always counted the same way
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T10:00:00Z") });
  resetDb();
  mails.mockReset();
  mails.mockResolvedValue(undefined);
  web.headers = new Headers();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => vi.useRealTimers());

describe("sign up", () => {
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
    const good = await phone("ANA@example.com", "password1");
    const { token } = await good.json();
    web.headers = new Headers({ authorization: `Bearer ${token}` });
    expect(await getApiSession()).toEqual({ user: { email: "ana@example.com" } });
    expect((await phone("ana@example.com", "nope")).status).toBe(401);
  });

  it("does not show database errors to the visitor", async () => {
    vi.spyOn(fakePrisma.user, "findUnique").mockRejectedValueOnce(new Error("secret-host refused"));
    await expect(authorize("ana@example.com", "password1")).rejects.toThrow("Something went wrong. Please try again.");
  });
});

describe("confirming a new email", () => {
  const ana = { email: "ana@example.com", password: "password1" };

  it("lets a new account in only after the link was opened", async () => {
    expect((await signUp(ana)).status).toBe(201);
    expect(mails.mock.calls[0][0]).toMatchObject({ to: "ana@example.com", subject: "Confirm your email for SwiftBill" });
    await expect(authorize(ana.email, ana.password)).rejects.toThrow("confirm your email");
    const onPhone = await phone(ana.email, ana.password);
    expect([onPhone.status, (await onPhone.json()).error]).toEqual([403, expect.stringContaining("confirm your email")]);

    expect((await confirmWith(ana.email, tokenFromMail())).status).toBe(200);
    await expect(authorize(ana.email, ana.password)).resolves.toBeTruthy();
    expect((await phone(ana.email, ana.password)).status).toBe(200);
  });

  it("never asks people who already had an account", async () => {
    await addUser("old@example.com", "password1");
    await expect(authorize("old@example.com", "password1")).resolves.toBeTruthy();
    expect(mails).not.toHaveBeenCalled();
  });

  it("does not say an account is unconfirmed when the password is wrong", async () => {
    await signUp(ana);
    await expect(authorize(ana.email, "wrong-password")).rejects.toThrow("Invalid email or password");
  });

  it("refuses links that are wrong, too old, used, or for something else", async () => {
    await signUp(ana);
    await signUp({ email: "eve@example.com", password: "password1" });
    const eve = tokenFromMail();
    expect((await confirmWith(ana.email, eve)).status).toBe(400);
    expect((await confirmWith(ana.email, "0".repeat(64))).status).toBe(400);
    expect((await confirmWith(ana.email, "nonsense")).status).toBe(400);
    // A confirm link cannot set a password, and a reset link cannot confirm
    expect((await resetWith({ email: "eve@example.com", token: eve, password: "password2" })).status).toBe(400);
    await forgotFor("eve@example.com");
    expect((await confirmWith("eve@example.com", tokenFromMail())).status).toBe(400);

    expect((await confirmWith("eve@example.com", eve)).status).toBe(200);
    expect((await confirmWith("eve@example.com", eve)).status).toBe(400);
    const anaToken = mails.mock.calls[0][0].text.match(/token=([a-f0-9]{64})/)![1];
    later(24 * 60 + 1);
    expect((await confirmWith(ana.email, anaToken)).status).toBe(400);
  });

  it("sends a new link when signing in, at most one a minute, and the older link still works", async () => {
    await signUp(ana);
    const first = tokenFromMail();
    await expect(authorize(ana.email, ana.password)).rejects.toThrow("confirm your email");
    expect(mails).toHaveBeenCalledTimes(1);
    later(2);
    await expect(authorize(ana.email, ana.password)).rejects.toThrow("confirm your email");
    expect(mails).toHaveBeenCalledTimes(2);
    expect((await confirmWith(ana.email, first)).status).toBe(200);
  });

  it("leaves nothing behind when the email could not be sent", async () => {
    mails.mockRejectedValueOnce(new Error("smtp down"));
    expect((await signUp(ana)).status).toBe(502);
    expect(db.user).toHaveLength(0);
    expect((await signUp(ana)).status).toBe(201);
  });

  it("says so when a new link could not be sent", async () => {
    await signUp(ana);
    later(2);
    mails.mockRejectedValueOnce(new Error("smtp down"));
    await expect(authorize(ana.email, ana.password)).rejects.toThrow("couldn't send the link");
  });

  it("tells someone who signs up twice what to do", async () => {
    await signUp(ana);
    const again = await signUp(ana);
    expect([again.status, (await again.json()).error]).toEqual([409, expect.stringContaining("isn't confirmed yet")]);
  });

  it("also counts a password reset as proof", async () => {
    await signUp(ana);
    await forgotFor(ana.email);
    await resetWith({ email: ana.email, token: tokenFromMail(), password: "password2" });
    await expect(authorize(ana.email, "password2")).resolves.toBeTruthy();
  });
});

describe("Google", () => {
  const account = { type: "oauth", provider: "google", providerAccountId: "g-1", access_token: "not-stored" };
  const google = (email: string, email_verified = true) =>
    (authOptions.callbacks!.signIn as any)({ account, profile: { email, email_verified, name: "Ana", picture: "https://example.com/a.png" } });

  it("counts new Google accounts as confirmed", async () => {
    const user = await addUser("ana@gmail.com", null, { emailVerified: null });
    await authOptions.events!.linkAccount!({ user, account: account as any, profile: {} as any });
    expect(db.user[0].emailVerified).toBeInstanceOf(Date);
  });

  it("gives an unconfirmed account to the real owner of the email", async () => {
    // Somebody else signed up with Ana's email
    await signUp({ email: "ana@gmail.com", password: "attacker-pass" });
    expect(await google("Ana@gmail.com")).toBe(true);
    expect(db.account).toEqual([expect.objectContaining({ userId: db.user[0].id, provider: "google", providerAccountId: "g-1" })]);
    expect(db.user[0]).toMatchObject({ password: null, name: "Ana", emailVerified: expect.any(Date) });
    await expect(authorize("ana@gmail.com", "attacker-pass")).rejects.toThrow("Invalid email or password");
  });

  it("never changes a confirmed account, a linked account, or one Google has not checked", async () => {
    await addUser("confirmed@gmail.com", "password1");
    const linked = await addUser("linked@gmail.com", "password1", { emailVerified: null });
    db.account.push({ userId: linked.id, provider: "google", providerAccountId: "g-9" });
    await addUser("unchecked@gmail.com", "password1", { emailVerified: null });
    const before = structuredClone(db);
    for (const [email, checked] of [["confirmed@gmail.com", true], ["linked@gmail.com", true], ["unchecked@gmail.com", false], ["new@gmail.com", true]] as const) {
      expect(await google(email, checked)).toBe(true);
    }
    expect(db).toEqual(before);
  });

  it("still signs people in when the database has a hiccup here", async () => {
    vi.spyOn(fakePrisma.user, "findFirst").mockRejectedValueOnce(new Error("timeout"));
    expect(await google("ana@gmail.com")).toBe(true);
  });
});

describe("limits on repeated tries", () => {
  const wrong = async (times: number, email = "ana@example.com") => {
    for (let i = 0; i < times; i++) await authorize(email, "wrong-password").catch(() => {});
  };
  const signIn = () => authorize("ana@example.com", "password1").then(() => "in", (e: Error) => e.message);

  beforeEach(async () => {
    await addUser("ana@example.com", "password1");
    from("1.1.1.1");
  });

  it("stops password guessing after 10 wrong tries, for 15 minutes", async () => {
    await wrong(10);
    expect(await signIn()).toMatch(/Too many tries/);
    expect((await phone("ana@example.com", "password1")).status).toBe(429);
    later(15);
    expect(await signIn()).toBe("in");
  });

  it("does not lock the owner out on another device", async () => {
    await wrong(200);
    from("2.2.2.2");
    expect(await signIn()).toBe("in");
  });

  it("starts again after the right password", async () => {
    for (let round = 0; round < 4; round++) {
      await wrong(9);
      expect(await signIn()).toBe("in");
    }
  });

  it("counts the same email in any spelling", async () => {
    await wrong(5, " ANA@example.com ");
    await wrong(5);
    expect(await signIn()).toMatch(/Too many tries/);
  });

  it("stops guessing one account from many places, and a password reset opens it again", async () => {
    for (let i = 0; i < 10; i++) {
      from(`3.3.3.${i}`);
      await wrong(5);
    }
    from("2.2.2.2");
    expect(await signIn()).toMatch(/Too many tries/);
    await forgotFor("ana@example.com");
    await resetWith({ email: "ana@example.com", token: tokenFromMail(), password: "password1" });
    expect(await signIn()).toBe("in");
  });

  it("stops one place trying many accounts", async () => {
    for (let i = 0; i < 50; i++) await wrong(1, `person${i}@example.com`);
    expect(await signIn()).toMatch(/Too many tries/);
  });

  it("cannot be tricked by sending many tries at the same moment", async () => {
    const compare = vi.spyOn(fakePrisma.user, "findUnique");
    await Promise.all(Array.from({ length: 60 }, () => wrong(1)));
    expect(compare).toHaveBeenCalledTimes(10);
  });

  it("limits reset emails for one address and from one place, without showing who has an account", async () => {
    for (const email of ["ana@example.com", "nobody@example.com"]) {
      from(`4.4.4.${email.length}`);
      const answers = [];
      for (let i = 0; i < 6; i++, later(2)) answers.push((await forgotFor(email)).status);
      expect(answers).toEqual([200, 200, 200, 200, 200, 429]);
    }
    from("5.5.5.5");
    for (let i = 0; i < 20; i++) expect((await forgotFor(`x${i}@example.com`)).status).toBe(200);
    expect((await forgotFor("x21@example.com")).status).toBe(429);
    expect((await signUp({ email: "x22@example.com", password: "password1" })).status).toBe(429);
  });

  it("limits tries with a reset link", async () => {
    const guess = () => resetWith({ email: "ana@example.com", token: "0".repeat(64), password: "password2" });
    for (let i = 0; i < 20; i++) expect((await guess()).status).toBe(400);
    expect((await guess()).status).toBe(429);
  });

  it("limits guessing the current password in the settings", async () => {
    const user = await fakePrisma.user.findUnique({ where: { email: "ana@example.com" } });
    web.headers.set("authorization", `Bearer ${await createMobileToken(user)}`);
    const change = (currentPassword: string) => saveProfile(jsonRequest("/api/user/profile", "PUT", { currentPassword, newPassword: "password2" }));
    for (let i = 0; i < 10; i++) expect((await change("wrong-password")).status).toBe(400);
    expect((await change("password1")).status).toBe(429);
    later(15);
    expect((await change("password1")).status).toBe(200);
  });

  it("keeps no emails or addresses, and clears out old counts", async () => {
    await wrong(3);
    expect(db.rateLimit).toHaveLength(3);
    expect(JSON.stringify(db.rateLimit)).not.toMatch(/ana|1\.1\.1\.1/);
    later(61);
    await wrong(1);
    expect(db.rateLimit).toHaveLength(3);
  });

  it("lets people in when the counters themselves are broken", async () => {
    vi.spyOn(fakePrisma.rateLimit, "upsert").mockRejectedValue(new Error("no such table"));
    vi.spyOn(fakePrisma.rateLimit, "deleteMany").mockRejectedValue(new Error("no such table"));
    expect(await signIn()).toBe("in");
    vi.restoreAllMocks();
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
    // A photo saved as text would make the cookie so big that no page loads
    const token = await jwt({ token: { picture: "data:image/png;base64,AAAA" }, user });
    expect(token.picture).toBeNull();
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
