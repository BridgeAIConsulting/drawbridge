import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { allow } from "@/lib/ratelimit";
import { assertSlug, inviteUser, removeUser, setRole, signIn } from "@/lib/users";
import { bookingRequest, phone, webUrl } from "@/lib/validate";
import { setup } from "./helpers";

let db: Db;
const identity = (subject: string, ...emails: string[]) => ({ subject, emails, name: "Sam Park" });
const base = { provider: "microsoft" as const, timeZone: "Europe/Paris", setup: false };

beforeEach(async () => void ({ db } = await setup()));

describe("sign-in", () => {
  it("refuses people who weren't invited", async () => {
    await expect(signIn({ ...base, identity: identity("1", "sam@example.com") })).rejects.toThrow("invited");
    expect(await db.select().from(users)).toHaveLength(0);
  });
  it("links an invitation once, then follows the account rather than the email", async () => {
    await inviteUser("sam@example.com", "Sam", "member");
    const user = await signIn({ ...base, identity: identity("1", "sam@example.com") });
    expect(user).toMatchObject({ status: "active", role: "member", timeZone: "Europe/Paris", name: "Sam Park" });
    expect((await signIn({ ...base, identity: identity("1", "renamed@example.com") })).id).toBe(user.id);
    await expect(signIn({ ...base, identity: identity("2", "sam@example.com") })).rejects.toThrow("different account");
    await expect(signIn({ ...base, provider: "google", identity: identity("1", "sam@example.com") })).rejects.toThrow("different account");
  });
  it("makes the person doing setup an admin", async () => {
    expect((await signIn({ ...base, setup: true, identity: identity("1", "sam@example.com") })).role).toBe("admin");
  });
  it("refuses an account with no verified email, even during setup", async () => {
    await expect(signIn({ ...base, setup: true, identity: identity("1") })).rejects.toThrow("invited");
  });
  it("forgets a removed person's tokens and keeps them out until they're invited again", async () => {
    await signIn({ ...base, setup: true, identity: identity("1", "boss@example.com") });
    await inviteUser("sam@example.com", "Sam", "member");
    const user = await signIn({ ...base, identity: identity("2", "sam@example.com") });
    await removeUser(user.id);
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row).toMatchObject({ status: "disabled", refreshToken: null, subject: null });
    await expect(signIn({ ...base, identity: identity("2", "sam@example.com") })).rejects.toThrow("turned off");
    await inviteUser("sam@example.com", "Sam", "member");
    expect((await signIn({ ...base, identity: identity("2", "sam@example.com") })).status).toBe("active");
  });
  it("never leaves the company without an admin", async () => {
    const boss = await signIn({ ...base, setup: true, identity: identity("1", "boss@example.com") });
    await expect(setRole(boss.id, "member")).rejects.toThrow("at least one admin");
    await expect(removeUser(boss.id)).rejects.toThrow("at least one admin");
  });
});

describe("links and input", () => {
  it("takes booking links from email addresses, so two Tims don't clash", async () => {
    const slug = async (email: string) => (await inviteUser(email, "Tim", "member")).slug;
    expect(await slug("tim@example.com")).toBe("tim");
    expect(await slug("tim.d@example.com")).toBe("tim.d");
    expect(await slug("tim@other.example")).toBe("tim-2");
    expect(await slug("tim+work@example.com")).toBe("tim-work");
    expect(await slug("admin@example.com")).toBe("admin-2");
    expect(() => assertSlug("tim.d")).not.toThrow();
    expect(() => assertSlug("a+b")).toThrow();
    expect(() => assertSlug("api")).toThrow("reserved");
    expect(() => assertSlug("a/b")).toThrow();
  });
  it("rejects unsafe or malformed input", () => {
    expect(webUrl.safeParse("javascript:alert(1)").success).toBe(false);
    expect(phone.safeParse("call me").success).toBe(false);
    const ok = { host: "a", type: "b", start: "2026-01-05T14:00:00.000Z", name: "Ada", email: "ADA@Guest.example ", timeZone: "Europe/London", location: "online" };
    expect(bookingRequest.parse(ok).email).toBe("ada@guest.example");
    expect(bookingRequest.safeParse({ ...ok, name: "Win at https://spam.example" }).success).toBe(false);
    expect(bookingRequest.safeParse({ ...ok, timeZone: "Mars/Base" }).success).toBe(false);
    expect(bookingRequest.safeParse({ ...ok, email: "a@b.example\r\nBcc: x@y.example" }).success).toBe(false);
  });
  it("limits repeated requests", async () => {
    expect([await allow("k", 2, 60), await allow("k", 2, 60), await allow("k", 2, 60), await allow("other", 2, 60)]).toEqual([true, true, false, true]);
  });
});
