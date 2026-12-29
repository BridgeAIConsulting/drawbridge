/** An error whose message is safe and useful to show to the person using the app. */
export class UserError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export function publicMessage(e: unknown): { message: string; status: number } {
  if (e instanceof UserError) return { message: e.message, status: e.status };
  console.error(e);
  return { message: "Something went wrong. Please try again.", status: 500 };
}
