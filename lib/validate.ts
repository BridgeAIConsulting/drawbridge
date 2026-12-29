import { z } from "zod";
import { UserError } from "./errors";
import { cleanSource } from "./source";

export const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return /^[A-Za-z]/.test(tz);
  } catch {
    return false;
  }
};

export const timeZone = z.string().max(64).refine(isTimeZone, "Please choose a time zone.");
export const email = z.string().trim().toLowerCase().max(200).pipe(z.email("Please enter a valid email address."));
/** Empty boxes become null. */
export const optional = (max: number) =>
  z.string().trim().max(max, "That's too long.").optional().transform((s) => s || null);
export const webUrl = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((s) => s || null)
  .refine((s) => !s || (/^https?:\/\//i.test(s) && URL.canParse(s)), "Links must start with https://");
export const phone = optional(40).refine((s) => {
  if (!s) return true;
  const digits = s.replace(/\D/g, "").length;
  return /^\+?[\d\s().x-]+$/i.test(s) && digits >= 7 && digits <= 18;
}, "Please enter a valid phone number.");

export const bookingRequest = z.object({
  host: z.string().max(400),
  type: z.string().max(60),
  start: z.iso.datetime().transform((s) => new Date(s)),
  // Links in a name are a sign of someone using invitations to send spam.
  name: z.string().trim().min(1, "Please enter your name.").max(100).refine((s) => !/https?:|www\.|[<>\r\n]/i.test(s), "Please enter just your name."),
  email,
  phone,
  notes: optional(2000),
  answers: z.record(z.string().max(40), z.string().max(3000, "That's too long.")).default({}),
  source: z.unknown().optional().transform(cleanSource),
  extraGuests: z.array(email).max(5, "You can add up to 5 other guests.").default([]),
  timeZone,
  location: z.enum(["online", "link", "phone", "in_person"]),
  /** Hidden from people, so only bots fill it in. */
  website: z.string().optional(),
});

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data);
  if (!result.success) throw new UserError(result.error.issues[0].message);
  return result.data;
}
