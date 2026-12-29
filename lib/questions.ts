import { z } from "zod";
import type { Answer, Question } from "./db/schema";
import { UserError } from "./errors";

export const questionList = z
  .array(
    z
      .object({
        id: z.string().regex(/^[a-z0-9]{1,40}$/),
        label: z.string().trim().min(1, "Please write each question, or remove the empty one.").max(200, "Questions can be up to 200 characters."),
        kind: z.enum(["short", "long", "choice"]),
        options: z.array(z.string().trim().max(100, "Choices can be up to 100 characters.")).transform((o) => [...new Set(o.filter(Boolean))]),
        required: z.boolean(),
      })
      .transform((q) => (q.kind === "choice" ? q : { ...q, options: [] }))
      .refine((q) => q.kind !== "choice" || (q.options.length >= 2 && q.options.length <= 20), "A pick-one question needs between 2 and 20 choices."),
  )
  .max(5, "You can ask up to 5 questions.")
  .refine((list) => new Set(list.map((q) => q.id)).size === list.length, "Please remove the repeated question.");

/** Check a guest's answers. The question's wording is kept with each one, so later edits don't change old bookings. */
export function readAnswers(questions: Question[], given: Record<string, string>): Answer[] {
  return questions.flatMap((q) => {
    let answer = (Object.hasOwn(given, q.id) ? given[q.id] : "").trim();
    if (q.kind !== "long") answer = answer.replace(/\s+/g, " ");
    // The form may have been open since before the question was added or changed.
    if (!answer && q.required) throw new UserError(`Please answer "${q.label}". If you can't see that question, reload the page.`);
    if (!answer) return [];
    if (q.kind === "choice" && !q.options.includes(answer)) throw new UserError(`Please choose one of the answers for "${q.label}", or reload the page.`);
    if (answer.length > (q.kind === "long" ? 2000 : 200)) throw new UserError(`Your answer to "${q.label}" is too long.`);
    return [{ question: q.label, answer }];
  });
}
