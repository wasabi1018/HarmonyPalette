import { isDailyVisitorToken } from "./daily-visitor";

export const VISITOR_STORAGE_KEY = "harmony-palette:visitor:v2";
const LIFETIME_MS = 365 * 24 * 60 * 60 * 1000;
export type VisitorState = { version: 2; token: string; expiresAt: number; recordedDate: string };
type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function getOrCreateVisitorState(storage: StorageLike, now: number, createToken: () => string): VisitorState {
  try {
    const value = JSON.parse(storage.getItem(VISITOR_STORAGE_KEY) ?? "null") as Partial<VisitorState> | null;
    if (value?.version === 2 && isDailyVisitorToken(value.token) && typeof value.expiresAt === "number"
      && value.expiresAt > now && value.expiresAt <= now + LIFETIME_MS && typeof value.recordedDate === "string") {
      return value as VisitorState;
    }
  } catch { /* Replace damaged or expired identifiers. */ }
  const token = createToken();
  if (!isDailyVisitorToken(token)) throw new Error("Visitor token generation failed");
  const state: VisitorState = { version: 2, token, expiresAt: now + LIFETIME_MS, recordedDate: "" };
  storage.setItem(VISITOR_STORAGE_KEY, JSON.stringify(state));
  return state;
}

export function markVisitorRecorded(storage: StorageLike, expected: VisitorState, date: string) {
  const value = JSON.parse(storage.getItem(VISITOR_STORAGE_KEY) ?? "null") as VisitorState | null;
  if (value?.version !== 2 || value.token !== expected.token) return;
  storage.setItem(VISITOR_STORAGE_KEY, JSON.stringify({ ...value, recordedDate: date }));
}
