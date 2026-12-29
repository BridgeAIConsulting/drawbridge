import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/components/ActionForm";
import { publicMessage } from "./errors";

/** Run a server action and turn the outcome into something the form can show. */
export async function act(message: string, run: () => Promise<void>): Promise<ActionResult> {
  try {
    await run();
  } catch (e) {
    return { ok: false, message: publicMessage(e).message };
  }
  revalidatePath("/", "layout");
  return { ok: true, message };
}

export const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
