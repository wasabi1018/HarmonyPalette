import assert from "node:assert/strict";
import test from "node:test";
import { getOrCreateVisitorState, markVisitorRecorded, VISITOR_STORAGE_KEY } from "./visitor";
import { hashVisitorToken } from "./unique-visitor";

const TOKEN = "f4ef6df6-0615-4f4c-9f9b-3ef5ed6ba5dc";
function storage() {
  let value: string | null = null;
  return { getItem: () => value, setItem: (key: string, next: string) => { assert.equal(key, VISITOR_STORAGE_KEY); value = next; } };
}

test("anonymous browser ID persists across days while daily recording state changes", () => {
  const store = storage(), now = Date.parse("2026-11-30T00:00:00Z");
  const first = getOrCreateVisitorState(store, now, () => TOKEN);
  markVisitorRecorded(store, first, "2026-11-30");
  const next = getOrCreateVisitorState(store, now + 86400000, () => { throw new Error("Must reuse browser ID"); });
  assert.equal(next.token, TOKEN);
  assert.equal(next.recordedDate, "2026-11-30");
  assert.equal(hashVisitorToken(next.token), hashVisitorToken(first.token));
  markVisitorRecorded(store, next, "2026-12-01");
  assert.equal(getOrCreateVisitorState(store, now + 86400000, () => TOKEN).recordedDate, "2026-12-01");
});

test("ID expires after a year and stale requests cannot overwrite a replacement", () => {
  const store = storage(), now = Date.parse("2026-11-30T00:00:00Z");
  const first = getOrCreateVisitorState(store, now, () => TOKEN);
  const replacement = "a4ef6df6-0615-4f4c-9f9b-3ef5ed6ba5dc";
  const next = getOrCreateVisitorState(store, first.expiresAt, () => replacement);
  markVisitorRecorded(store, first, "2027-11-30");
  assert.equal(next.token, replacement);
  assert.equal(getOrCreateVisitorState(store, first.expiresAt, () => TOKEN).recordedDate, "");
  assert.notEqual(hashVisitorToken(TOKEN), hashVisitorToken(replacement));
});

test("broken storage recovers without deriving an identifier from browser details", () => {
  const store = storage();store.setItem(VISITOR_STORAGE_KEY, "{bad");
  assert.equal(getOrCreateVisitorState(store, 1, () => TOKEN).token, TOKEN);
  assert.throws(() => getOrCreateVisitorState(storage(), 1, () => "invalid"));
});
