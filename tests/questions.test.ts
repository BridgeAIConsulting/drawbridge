import { beforeEach, describe, expect, it } from "vitest";
import { createBooking, freeSlots } from "@/lib/bookings";
import type { Db } from "@/lib/db";
import { bookings, type Question } from "@/lib/db/schema";
import { questionList, readAnswers } from "@/lib/questions";
import { cleanSource, withSource } from "@/lib/source";
import { bookingRequest, parse } from "@/lib/validate";
import type { FakeState } from "./fake-calendars.mjs";
import { addHost, addType, request, setup } from "./helpers";

const q = (id: string, values: Partial<Question> = {}): Question => ({ id, label: `Question ${id}`, kind: "short", options: [], required: false, ...values });
const size = q("size", { label: "Company size", kind: "choice", options: ["1-10", "11+"], required: true });

describe("questions an admin writes", () => {
  it("tidies them", () => {
    expect(parse(questionList, [{ ...size, options: [" 1-10 ", "", "11+", "11+"] }, { ...q("a"), label: " School? ", options: ["left over"] }])).toEqual([
      size, { ...q("a"), label: "School?" },
    ]);
  });
  it.each([
    ["an empty question", [q("a", { label: " " })]],
    ["too few choices", [{ ...size, options: ["Only one", ""] }]],
    ["too many questions", Array.from({ length: 6 }, (_, i) => q(`q${i}`))],
    ["repeated ids", [q("a"), q("a")]],
    ["something that isn't a list", { a: 1 }],
  ])("refuses %s", (_, list) => expect(() => parse(questionList, list)).toThrow());
});

describe("answers", () => {
  it("keeps the wording, skips blanks and ignores questions that weren't asked", () => {
    expect(readAnswers([size, q("a"), q("b", { kind: "long" })], { size: "11+", a: "  ", b: "One\nTwo ", other: "x" })).toEqual([
      { question: "Company size", answer: "11+" }, { question: "Question b", answer: "One\nTwo" },
    ]);
  });
  it("refuses missing, made-up and overlong answers", () => {
    expect(() => readAnswers([size], {})).toThrow('Please answer "Company size"');
    expect(() => readAnswers([size], { size: "a million" })).toThrow("choose one");
    expect(() => readAnswers([q("a")], { a: "x".repeat(201) })).toThrow("too long");
    expect(() => readAnswers([q("constructor", { required: true })], {})).toThrow("Please answer");
  });
});

describe("sources", () => {
  it.each([["LinkedIn", "linkedin"], [" Email Signature ", "email-signature"], [["a", "b"], "a"], ["<script>", "script"], ["??", null], ["", null], [undefined, null], [5, null], ["x".repeat(500), "x".repeat(50)]])(
    "tidies %j", (from, to) => expect(cleanSource(from)).toBe(to),
  );
  it("adds one to a link only when there is one", () => {
    expect(withSource("/ann+bo", "linkedin")).toBe("/ann+bo?source=linkedin");
    expect(withSource("/ann", null)).toBe("/ann");
  });
  it("never stops a booking because of a strange source", () => {
    const body = { host: "a", type: "b", start: new Date().toISOString(), name: "Ada", email: "a@guest.example", timeZone: "UTC", location: "online" };
    expect(parse(bookingRequest, { ...body, source: { odd: 1 } })).toMatchObject({ source: null, answers: {} });
    expect(parse(bookingRequest, body).source).toBeNull();
  });
});

describe.each(["microsoft", "google"] as const)("booking with a %s host", (provider) => {
  let db: Db, state: FakeState;
  beforeEach(async () => void ({ db, state } = await setup()));

  it("puts answers in the invitation, safely, and keeps the source to staff", async () => {
    const host = await addHost(db, provider, { mailEnabled: true });
    const type = await addType(db, { questions: [size, q("a", { label: "Which <school>?" })] });
    const [start] = await freeSlots(host, type);
    const booking = await createBooking(host, type, request(start, { answers: { size: "11+", a: "<b>MIT</b>" }, source: "linkedin" }));
    expect(booking).toMatchObject({ source: "linkedin", answers: [{ question: "Company size", answer: "11+" }, { question: "Which <school>?", answer: "<b>MIT</b>" }] });
    const invite = JSON.stringify(state.events.get(booking.externalId!)!.body);
    expect(invite).toContain("Company size: 11+");
    expect(invite).toContain("Which &lt;school&gt;?: &lt;b&gt;MIT&lt;/b&gt;");
    expect(invite).not.toContain("linkedin");
    expect(state.mail).toHaveLength(1);
    expect(state.mail[0].subject).toBe("New booking: Ada Guest");
    expect(state.mail[0].body.content).toContain("<b>Source:</b> linkedin");
    expect(state.mail[0].body.content).toContain("<b>Which &lt;school&gt;?:</b> &lt;b&gt;MIT&lt;/b&gt;");
  });

  it("doesn't book without a required answer", async () => {
    const host = await addHost(db, provider);
    const type = await addType(db, { questions: [size] });
    const [start] = await freeSlots(host, type);
    await expect(createBooking(host, type, request(start))).rejects.toThrow("Company size");
    expect(await db.select().from(bookings)).toHaveLength(0);
    expect(state.events.size).toBe(0);
  });
});
