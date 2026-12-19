import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test, { mock } from "node:test";

mock.module("server-only", { defaultExport: {} });
let inquiryReads = 0;
let savedPayload: Record<string, unknown> | null = null;
const job = { id: "fixture-mail", recipient: "customer@example.invalid", reply_to: null, subject: "受付番号 [[HP_INQUIRY_NUMBER]]",
  html: "<p>受付番号 17</p>", inquiry_id: "fixture-inquiry", attempts: 1, document_id: null, payload: null };
const db = {
  rpc: async (name: string) => ({ data: name === "advertising_claim_email" ? [{ ...job, payload: savedPayload }] : true, error: null }),
  from(table: string) {
    const chain = {
      select: () => chain, eq: () => chain,
      update: (value: { payload: Record<string, unknown> }) => { savedPayload = value.payload; return chain; },
      single: async () => {
        if (table === "advertising_inquiries") inquiryReads++;
        return { data: table === "advertising_inquiries" ? { number: 17 } : { id: job.id }, error: null };
      },
    };
    return chain;
  },
};
mock.module(pathToFileURL(resolve(__dirname, "repository.ts")), { namedExports: {
  adDb: () => db, checked: (result: { data: unknown }) => result.data,
} });

test("resolves inquiry number before sending and preserves the exact retry payload", async () => {
  Object.assign(process.env, { RESEND_API_KEY: "fixture", AD_FROM_EMAIL: "sender@example.invalid", AD_CONTACT_EMAIL: "owner@example.invalid" });
  const { processMail } = await import("./mail");
  const bodies: unknown[] = [];
  const send: typeof fetch = async (_url, options) => {
    bodies.push(JSON.parse(String(options?.body)));
    return new Response(JSON.stringify({ id: "fixture-message" }), { status: 200 });
  };
  await processMail(undefined, send);
  await processMail(undefined, send);
  assert.equal(inquiryReads, 1);
  assert.equal((bodies[0] as { subject: string }).subject, "受付番号 17");
  assert.deepEqual(bodies[0], bodies[1]);
});
