import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { addMonths, jstMonth } from "../lib/advertising/model";

test("advertising schema enforces capacity, approval, retention and idempotency", async () => {
  const db = new PGlite();
  const query = (sql: string, args?: unknown[]) => db.query<Record<string, unknown>>(sql, args);
  const now = jstMonth();
  const future = addMonths(now, 1);
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]); create table public.articles(id uuid primary key);");
    await db.exec(await readFile("supabase/migrations/20261213065012_advertising.sql", "utf8"));
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await assert.rejects(query("select * from advertisers"), /permission denied/);
      await assert.rejects(query("select * from advertising_documents"), /permission denied/);
      await assert.rejects(query("select advertising_record('[]')"), /permission denied/);
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    const advertiser = (await query("insert into advertisers(name,contact,email) values('fixture','fixture','fixture@example.invalid') returning id")).rows[0].id;
    const contract = async (plan: string, month: string, amount = 3300, months = 3) => (
      await query("insert into advertising_contracts(advertiser_id,plan_id,start_month,months,web_amount,instagram_amount,article_amount,terms_snapshot,payment_due,creative_due) values($1,$2,$3,$4,$5,0,0,'{\"follower\":1000}',current_date,current_date) returning id", [advertiser, plan, month, months, amount])
    ).rows[0].id;
    const switchTo = (id: unknown, state: string) => query("update advertising_contracts set state=$2 where id=$1", [id, state]);
    const active = await contract("shop", now);
    await assert.rejects(switchTo(active, "approved"), /invalid_contract_transition/);
    await switchTo(active, "agreed");
    await assert.rejects(query("update advertising_contracts set state='approved',reviewed_at=now() where id=$1", [active]), /approval_requirements/);
    await query("insert into advertising_payments(contract_id,received_on,amount) values($1,current_date,3300)", [active]);
    await assert.rejects(query("update advertising_contracts set state='approved',reviewed_at=now() where id=$1", [active]), /creative_required/);
    const image = (await query("insert into advertising_creatives(contract_id,mode,image_path,name,alt,link_url,licensed) values($1,'shop','shop/image.webp','fixture','fixture','https://www.google.com/',true) returning id", [active])).rows[0].id;
    await query("select advertising_approve_creative($1)", [image]);
    await query("update advertising_contracts set state='approved',reviewed_at=now() where id=$1", [active]);
    assert.equal((await query("select count(*)::int n from advertising_live(array['home-schedule']) where ad is not null")).rows[0].n, 1);
    assert.equal((await query("select total from advertising_contracts where id=$1", [active])).rows[0].total, 3300);
    await db.exec(await readFile("supabase/migrations/20261220130000_advertising_long_term_prices.sql", "utf8"));
    assert.deepEqual((await query("select id, amounts from advertising_plans where id in ('shop','banner') order by id")).rows, [
      { id: "banner", amounts: { 1: 5500, 3: 15700, 6: 29700, 12: 55000 } },
      { id: "shop", amounts: { 1: 3300, 3: 9400, 6: 17800, 12: 33000 } },
    ]);
    assert.equal((await query("select total from advertising_contracts where id=$1", [active])).rows[0].total, 3300);
    await query("update advertising_plans set amounts='{\"1\":4400}' where id='shop'");
    await assert.rejects(query("update advertising_contracts set web_amount=4400 where id=$1", [active]), /snapshot_immutable/);
    await query("select advertising_observe_live()");
    assert.equal((await query("select count(*)::int n from advertising_delivery_days")).rows[0].n, 1);
    const events = JSON.stringify([
      ...[1, 2].map(() => ({ event_type: "impression", event_id: "impression", placement: "home-schedule", creative_id: image })),
      { event_type: "click", event_id: "click", placement: "home-schedule", creative_id: image },
      { event_type: "impression", event_id: "wrong-position", placement: "home-latest", creative_id: image },
    ]);
    await query("select advertising_record($1)", [events]);
    await query("select advertising_record($1)", [events]);
    assert.deepEqual((await query("select impressions::int, clicks::int from advertising_daily_stats")).rows, [{ impressions: 1, clicks: 1 }]);
    await query("update advertising_settings set shop_enabled=false where id=1");
    assert.equal((await query("select ad from advertising_live(array['home-schedule'])")).rows[0].ad, null);
    await query("update advertising_settings set shop_enabled=true where id=1");
    for (let index = 0; index < 5; index++) await switchTo(await contract(index === 0 ? "set-light" : "shop", future), "agreed");
    assert.equal((await query("select shop from advertising_availability($1,1)", [future])).rows[0].shop, 0);
    const overflow = await contract("shop", future);
    await assert.rejects(switchTo(overflow, "agreed"), /advertising_capacity/);
    await query("update advertising_contracts set stopped=true where id=$1", [active]);
    assert.equal((await query("select ad from advertising_live(array['home-schedule'])")).rows[0].ad, null);
    // Paused contracts retain the reserved inventory; cancellation releases it.
    await assert.rejects(switchTo(overflow, "agreed"), /advertising_capacity/);
    await switchTo(active, "cancelled");
    await query("update advertising_contracts set state='held',hold_until=now()+interval '1 hour' where id=$1", [overflow]);
    const other = await contract("shop", future);
    await assert.rejects(switchTo(other, "agreed"), /advertising_capacity/);
    await db.exec("begin");
    await query("update advertising_contracts set state='draft',hold_until=null where id=$1", [overflow]);
    await db.exec("commit");
    await switchTo(other, "agreed");

    const jst = await contract("banner", "2028-02-01", 5500, 1);
    assert.deepEqual((await query("select started_at::text start,ends_at::text finish from advertising_contracts where id=$1", [jst])).rows, [{ start: "2028-01-31 15:00:00+00", finish: "2028-02-29 15:00:00+00" }]);

    const inquiry = { id: randomUUID(), name: "Fixture", contact: "Test", email: "fixture@example.invalid", industry: "Other", plan_id: "shop", message: "test", estimate: { total: 3300 } };
    const jobs = [
      { kind: "owner", recipient: "owner@example.invalid", reply_to: inquiry.email, subject: "Test", html: "[[HP_INQUIRY_NUMBER]]" },
      { kind: "client", recipient: inquiry.email, reply_to: "owner@example.invalid", subject: "Test", html: "[[HP_INQUIRY_NUMBER]]" },
    ];
    for (let index = 0; index < 2; index++) await query("select advertising_submit($1,$2)", [JSON.stringify(inquiry), JSON.stringify(jobs)]);
    assert.equal((await query("select count(*)::int n from advertising_inquiries")).rows[0].n, 1);
    assert.equal((await query("select count(*)::int n from advertising_email_jobs")).rows[0].n, 2);
    await query("update advertising_settings set daily_mail_limit=1 where id=1");
    const claimed = (await query("select * from advertising_claim_email($1)", [inquiry.id])).rows;
    assert.equal(claimed.length, 1);
    assert.equal((await query("select * from advertising_claim_email($1)", [inquiry.id])).rows.length, 0);
    await query("select advertising_finish_email($1,1,'pending','resend_http_503',null)", [claimed[0].id]);
    await query("update advertising_email_jobs set due_at=now()-interval '1 min' where id=$1", [claimed[0].id]);
    const retry = (await query("select * from advertising_claim_email($1)", [inquiry.id])).rows;
    assert.equal(retry[0].id, claimed[0].id);
    assert.equal(retry[0].attempts, 2);
    await query("select advertising_finish_email($1,2,'sent',null,'test-message')", [retry[0].id]);
    assert.equal((await query("select count(*)::int n from advertising_email_logs")).rows[0].n, 2);
    for (let index = 0; index < 2; index++) await query("select advertising_save_report($1,'final',$2,'{}',$3)", [active, now, JSON.stringify(jobs[1])]);
    assert.equal((await query("select count(*)::int n from advertising_reports where contract_id=$1", [active])).rows[0].n, 1);
    await query("select advertising_cleanup()");
  } finally { await db.close(); }
});
