/** Tidies the ?source= tag on a link: "Email Signature" becomes "email-signature". A bad tag is dropped, never an error. */
export function cleanSource(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string") return null;
  return raw.toLowerCase().slice(0, 200).replace(/[^a-z0-9._-]+/g, "-").slice(0, 50).replace(/^-+|-+$/g, "") || null;
}

export const withSource = (url: string, source: string | null) => (source ? `${url}?source=${source}` : url);
