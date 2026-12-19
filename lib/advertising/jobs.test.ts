import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test, { before, beforeEach, mock } from "node:test";

const contract = {
  id: "contract-1", number: 12, state: "approved", stopped: false, total: 5500, paid: 5500, kind: "banner",
  start_month: "2028-02-01", months: 1, payment_due: "2028-01-25", creative_due: "2028-01-25",
  reviewed_at: "2028-01-20T00:00:00Z", approved_at: "2028-01-20T00:00:00Z",
  public_since: "2028-01-31T15:00:00Z", started_at: "2028-01-31T15:00:00Z", ends_at: "2028-02-29T15:00:00Z",
  plan_id: "banner", advertiser: { email: "fixture@example.invalid", name: "Local fixture" },
};
const pricing = { plans: [{ id: "banner", amounts: { 1: 5500 }, follower_half_yen: null, first_web_amount: null }], follower: null };
type Report = { contract: string; type_: string; period_: string; data_: { days: number; renewal?: boolean }; mail: { subject: string; html: string } };
type Mail = { kind: string; job_key: string; html: string; recipient: string };
const reports = new Map<string, Report>();
const emails = new Map<string, Mail>();
const jobs = new Set<string>();
let live = true;
let currentDay = "2028-02-01";
let pendingPayment = false;
let invoiceIssuer: Record<string, unknown> | null = null;
const bank = { confirmed: true, bank: "サンプル銀行", branch: "本店", accountType: "普通", account: "0001234", accountName: "サンプルメイギ" };
const settings = { enabled: true, mail_enabled: true, media_enabled: false, payment_reminder_day: 22,
  creative_reminder_day: 23, daily_mail_limit: 90, monthly_mail_limit: 2700 };

function from(table: string) {
  const filter = new Map<string, string>();
  let write = false;
  function data() {
    if (write) return { data: null, error: null };
    switch (table) {
      case "advertising_settings": return { data: settings };
      case "advertising_contracts": return { data: [{ ...contract, state: pendingPayment ? "agreed" : currentDay.startsWith("2028-03") ? "cancelled" : "approved", paid: pendingPayment ? 1500 : contract.paid }] };
      case "advertising_documents": return { data: invoiceIssuer ? [{ snapshot: { issuer: invoiceIssuer } }] : [] };
      case "advertising_creatives": return { data: [{ contract_id: contract.id }] };
      case "advertising_reports": {
        const report = reports.get([contract.id, filter.get("kind"), filter.get("period")].join(":"));
        return { data: report ? [{ id: report.type_, data: report.data_ }] : [] };
      }
      case "advertising_delivery_days": return { data: [{ day: "2028-02-01", placement_id: "home-latest" }] };
      case "advertising_daily_stats": return { data: [{ day: "2028-02-01", impressions: 100, clicks: 3, placement_id: "home-latest" }] };
      default: return { data: [] };
    }
  }
  const chain = {
    select: () => chain, single: () => chain, gt: () => chain, gte: () => chain, lte: () => chain, in: () => chain, neq: () => chain, not: () => chain,
    limit: () => chain, range: () => chain, order: () => chain,
    eq: (key: string, value: string) => { filter.set(key, value); return chain; },
    upsert: (job: Mail) => { emails.set(job.job_key, job); write = true; return chain; },
    update: () => { write = true; return chain; },
    then: (resolve: (result: ReturnType<typeof data>) => unknown) => Promise.resolve(resolve(data())),
  };
  return chain;
}
const client = {
  from,
  rpc: async (key: string, value: Report & { key_: string }) => {
    if (key === "advertising_save_report") reports.set([value.contract, value.type_, value.period_].join(":"), value);
    if (key === "advertising_live") return { data: live ? [{ ad: { id: "x" } }] : [] };
    if (key === "advertising_claim_job") {
      if (jobs.has(value.key_)) return { data: false };
      jobs.add(value.key_);
    }
    return { data: true };
  },
};
mock.module("server-only", { defaultExport: {} });
const file = (name: string) => pathToFileURL(resolve(__dirname, name));
mock.module(file("repository.ts"), { namedExports: { adDb: () => client, checked: (response: { data: unknown }) => response.data, readPricing: async () => pricing } });
mock.module(file("mail.ts"), { namedExports: { mailEnvelope: () => ({ owner: "owner@example.invalid", reply: "owner@example.invalid" }),
  processMail: async () => 0, mailHtml: (_title: string, fields: unknown) => JSON.stringify(fields) } });
mock.module(file("media.ts"), { namedExports: { collectMedia: async () => undefined, collectProject: async () => undefined } });
let run: typeof import("./jobs").runAdvertisingCron;
before(async () => {
  Object.assign(process.env, { RESEND_API_KEY: "test", AD_CONTACT_EMAIL: "owner@example.invalid", AD_FROM_EMAIL: "owner@example.invalid" });
  run = (await import("./jobs")).runAdvertisingCron;
});
beforeEach(() => { reports.clear(); jobs.clear(); emails.clear(); live = true; pendingPayment = false; invoiceIssuer = null; });

test("runs first, renewal mid-month, and final reports for the previous month exactly once", async () => {
  const attempts = [
    ["2028-02-01", "2028-02-01T00:00:00Z"],
    ["2028-02-08", "2028-02-08T00:00:00Z"],
    ["2028-02-15", "2028-02-15T00:00:00Z"],
    ["2028-03-01", "2028-03-01T00:00:00Z"],
  ];
  for (const [day, timestamp] of attempts) {
    currentDay = day;
    live = day !== "2028-03-01";
    assert.equal(await run(new Date(timestamp)), true);
    assert.equal(await run(new Date(timestamp)), false);
  }
  assert.equal([...emails.values()].filter((mail) => mail.kind === "started").length, 1);
  assert.deepEqual([...reports.values()].map((report) => report.type_), ["first", "mid", "final"]);
  const mid = reports.get("contract-1:mid:2028-02-01");
  assert.equal(mid?.data_.renewal, true);
  assert.ok(mid?.mail.html.includes("5,500円"));
  assert.ok(mid?.mail.html.includes("2028-02-20"));
  assert.equal(reports.get("contract-1:final:2028-02-01")?.data_.days, 1);
});
test("does not send publication notices for ads with no eligible placement", async () => {
  live = false; currentDay = "2028-02-01";
  await run(new Date("2028-02-01T00:00:00Z"));
  assert.equal(emails.size, 0);
});

test("payment reminder uses the invoice bank details and outstanding amount", async () => {
  pendingPayment = true; invoiceIssuer = bank; currentDay = "2028-01-22"; live = false;
  await run(new Date("2028-01-22T00:00:00Z"));
  const reminder = [...emails.values()].find(mail => mail.kind === "payment-reminder");
  assert.ok(reminder);
  assert.match(reminder.html, /4,000円/);
  assert.match(reminder.html, /0001234/);
  assert.match(reminder.html, /サンプル銀行/);
  assert.match(reminder.html, /振込手数料/);
});

test("alerts the operator instead of sending an incomplete payment notice", async () => {
  pendingPayment = true; currentDay = "2028-01-22"; live = false;
  await run(new Date("2028-01-22T00:00:00Z"));
  assert.equal([...emails.values()].some(mail => mail.kind === "payment-reminder"), false);
  assert.equal([...emails.values()].find(mail => mail.kind === "payment-review")?.recipient, "owner@example.invalid");
});
