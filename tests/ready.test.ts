import { expect, it } from "vitest";
import { missingSettings } from "@/lib/ready";

it("knows what a new project still needs", () => {
  const APP_SECRET = "x".repeat(32);
  expect(missingSettings({})).toEqual(["database", "secret"]);
  expect(missingSettings({ APP_SECRET })).toEqual(["database"]);
  expect(missingSettings({ APP_SECRET: "short", POSTGRES_URL: "postgres://x" })).toEqual(["secret"]);
  expect(missingSettings({ APP_SECRET, DATABASE_URL: "postgres://x" })).toEqual([]);
});
