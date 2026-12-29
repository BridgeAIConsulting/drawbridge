export interface FakeCall { host: string; path: string; query: URLSearchParams; method: string; body: any; headers: Record<string, string> }
export interface FakeEvent { id: string; start: Date; end: Date; show: string; cancelled: boolean; video?: boolean; copy?: boolean; uid?: string; owner?: string; body?: any; attendees?: any[] }
export interface FakeState {
  events: Map<string, FakeEvent>;
  accounts: Record<string, string>;
  denyMail: boolean;
  calendarOff: boolean;
  mail: any[];
  calls: FakeCall[];
  intercept: null | ((call: FakeCall) => Response | undefined | Promise<Response | undefined>);
  profiles: { microsoft: any; google: any };
  addBusy(start: string | Date, end: string | Date, show?: string, owner?: string): string;
}
export function createFakes(): { state: FakeState; fetch: typeof fetch };
