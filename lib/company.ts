import { and, eq } from "drizzle-orm";
import { db } from "./db";
import { company, providers, users, type Company, type Provider } from "./db/schema";

export async function getCompany(): Promise<Company> {
  const [row] = await db().select().from(company).where(eq(company.id, 1));
  if (row) return row;
  await db().insert(company).values({ id: 1 }).onConflictDoNothing();
  return (await db().select().from(company).where(eq(company.id, 1)))[0];
}

export const getProviders = (): Promise<Provider[]> => db().select().from(providers).orderBy(providers.id);

export async function hasAdmin(): Promise<boolean> {
  const [admin] = await db().select({ id: users.id }).from(users).where(and(eq(users.role, "admin"), eq(users.status, "active"))).limit(1);
  return Boolean(admin);
}

/** Black or white, whichever is easier to read on the accent color. */
export function textOn(hex: string): string {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#111111" : "#ffffff";
}
