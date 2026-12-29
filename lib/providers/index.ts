import type { ProviderId } from "../db/schema";
import { google } from "./google";
import { microsoft } from "./microsoft";
import type { CalendarProvider } from "./types";

export const PROVIDERS: Record<ProviderId, CalendarProvider> = { microsoft, google };
export const isProviderId = (id: string): id is ProviderId => Object.hasOwn(PROVIDERS, id);
export * from "./types";
