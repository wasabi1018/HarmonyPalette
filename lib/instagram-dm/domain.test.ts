import assert from "node:assert/strict";
import test from "node:test";
import {
  FOLLOW_UP_WINDOW_MS, PRIVATE_REPLY_WINDOW_MS, INSTAGRAM_COMMENT_REPLY, isWithinSendWindow,
  matchAsset, parseInstagramEvents, parsePostbackPayload, rankingRequestPayload, statusAfterTextSent, type Asset,
} from "./domain";

const kuromi: Asset = {
  id: "kuromi", campaign_id: "one", character_name: "クロミ",
  keywords: ["クロミ", "くろみ"], image_path: "kuromi.png", dm_text: "クロミのランキング",
};
const kitty: Asset = {
  id: "kitty", campaign_id: "one", character_name: "ハローキティ",
  keywords: ["キティ", "ハローキティ"], image_path: "kitty.png", dm_text: "キティのランキング",
};

test("comment keywords select the matching character after NFKC normalization", () => {
  assert.equal(matchAsset("ク ロ ミ", [kuromi, kitty])?.id, "kuromi");
  assert.equal(matchAsset("ﾊﾛｰｷﾃｨ", [kuromi, kitty])?.id, "kitty");
  assert.equal(matchAsset("10月よろしく", [kuromi, kitty]), null);
});

test("ambiguous equal-length keywords are not sent automatically", () => {
  const other = { ...kitty, keywords: ["クロミ"] };
  assert.equal(matchAsset("クロミ", [kuromi, other]), null);
});

test("both messaging windows reject missing, invalid, future and expired timestamps", () => {
  const now = Date.parse("2026-12-15T12:00:00Z");
  for (const windowMs of [PRIVATE_REPLY_WINDOW_MS, FOLLOW_UP_WINDOW_MS]) {
    assert.equal(isWithinSendWindow(new Date(now - windowMs + 1).toISOString(), windowMs, now), true);
    assert.equal(isWithinSendWindow(new Date(now - windowMs).toISOString(), windowMs, now), false);
    assert.equal(isWithinSendWindow(new Date(now + 1).toISOString(), windowMs, now), false);
    assert.equal(isWithinSendWindow("invalid", windowMs, now), false);
    assert.equal(isWithinSendWindow(null, windowMs, now), false);
  }
});

test("public reply thanks the commenter and points to the initial DM", () => {
  assert.equal(INSTAGRAM_COMMENT_REPLY, "コメントありがとうございます🎀\nDMに案内を送りました♡");
});

test("new deliveries complete after the DM text without waiting for the independent comment reply", () => {
  assert.equal(statusAfterTextSent("pending"), "complete");
  assert.equal(statusAfterTextSent("sent"), "complete");
  assert.equal(statusAfterTextSent("failed"), "complete");
  assert.equal(statusAfterTextSent("needs_review"), "complete");
  assert.equal(statusAfterTextSent("not_ready"), "pending_reply");
});

test("comment and button events are parsed from a signed webhook body", () => {
  const deliveryId = "123e4567-e89b-12d3-a456-426614174000";
  const requestedAt = new Date(Date.now() - 1000).toISOString();
  const events = parseInstagramEvents({
    object: "instagram",
    entry: [{
      changes: [{ field: "comments", value: {
        id: "comment-1", from: { id: "user-1" }, media: { id: "reel-1" }, text: "クロミ",
      } }],
      messaging: [{ sender: { id: "user-1" }, timestamp: Date.parse(requestedAt), postback: {
        payload: rankingRequestPayload(deliveryId),
      } }],
    }],
  });
  assert.deepEqual(events, [
    { type: "comment", commentId: "comment-1", commenterId: "user-1", mediaId: "reel-1", text: "クロミ" },
    { type: "postback", senderId: "user-1", action: "OPEN", deliveryId, requestedAt },
  ]);
  assert.equal(parsePostbackPayload("HPDM:OPEN:invalid"), null);
});

test("own-account replies and events for another account are ignored", () => {
  const body = { object: "instagram", entry: [{
    id: "our-account",
    changes: [
      { field: "comments", value: { id: "reply", parent_id: "parent", from: { id: "fan" }, media: { id: "reel" }, text: "クロミ" } },
      { field: "comments", value: { id: "own", from: { id: "our-account" }, media: { id: "reel" }, text: "クロミ" } },
    ],
  }] };
  assert.deepEqual(parseInstagramEvents(body, "our-account"), []);
  assert.deepEqual(parseInstagramEvents(body, "different-account"), []);
});

test("a legacy confirmation is still recognized without guessing a missing response time", () => {
  const events = parseInstagramEvents({ object: "instagram", entry: [{
    id: "our-account",
    messaging: [{ sender: { id: "fan" }, message: {
      quick_reply: { payload: "HPDM:CHECK:123e4567-e89b-12d3-a456-426614174000" },
    } }],
  }] }, "our-account");
  assert.deepEqual(events, [{
    type: "postback", senderId: "fan", action: "CHECK", deliveryId: "123e4567-e89b-12d3-a456-426614174000", requestedAt: null,
  }]);
});
