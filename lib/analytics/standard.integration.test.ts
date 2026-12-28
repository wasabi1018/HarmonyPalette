import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { after, before, beforeEach, mock, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { hashVisitorToken } from "./unique-visitor";

const db = new PGlite();
const originalEnv = { node: process.env.NODE_ENV, vercel: process.env.VERCEL_ENV };
const ARTICLE = "00000000-0000-4000-8000-000000000001";
const TOKEN = "f4ef6df6-0615-4f4c-9f9b-3ef5ed6ba5dc";
mock.module("server-only", { defaultExport: {} });
mock.module(pathToFileURL(resolve("lib/supabase/server.ts")), { namedExports: {
  getSupabaseAdminClient: () => ({ async rpc(name: string, args: Record<string, unknown>) {
    const queries: Record<string, [string, unknown[]]> = {
      increment_site_analytics_event: ["select public.increment_site_analytics_event($1) as result", [args.site_event_name]],
      increment_article_view: ["select public.increment_article_view($1) as result", [args.article_slug]],
      increment_article_page_view: ["select public.increment_article_page_view($1) as result", [args.article_slug]],
      record_daily_unique_visitor: ["select public.record_daily_unique_visitor($1,$2) as result", [args.visitor_date_arg,args.visitor_hash_arg]],
      record_site_visitor: ["select public.record_site_visitor($1,$2) as result", [args.visit_date_arg,args.visitor_hash_arg]],
      get_site_unique_visitors: ["select public.get_site_unique_visitors($1,$2) as result", [args.from_date,args.to_date]],
    };
    assert.ok(queries[name], name);
    const [query, params] = queries[name];
    const { rows } = await db.query<{ result: unknown }>(query, params);
    return { data: rows[0].result, error: null };
  } }),
} });
let eventRoute: typeof import("@/app/api/analytics/event/route");
let visitorRoute: typeof import("@/app/api/analytics/visitor/route");
let articleRoute: typeof import("@/app/api/articles/[slug]/view/route");

before(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
    grant usage on schema public to anon,authenticated,service_role;
    create table articles(id uuid primary key,slug text,status text,deleted_at timestamptz,published_at timestamptz);
    grant select on articles to service_role;
    insert into articles values('${ARTICLE}','example','published',null,now()-interval '1 day'),
    ('00000000-0000-4000-8000-000000000002','draft','draft',null,now()),
    ('00000000-0000-4000-8000-000000000003','future','published',null,now()+interval '1 day'),
    ('00000000-0000-4000-8000-000000000004','deleted','published',now(),now()-interval '1 day');`);
  for (const file of ["202607280004_article_analytics.sql","202608030001_site_analytics.sql","202608030002_site_analytics_plan_exports.sql","20260929061751_daily_unique_visitors.sql","20261019005948_site_analytics_crowd_forecast.sql","20261130044219_site_page_views.sql","20261130114504_standard_site_analytics.sql","20261228120000_advertising_page_views.sql"]) {
    await db.exec(await readFile(resolve("supabase/migrations",file),"utf8"));
  }
  await db.exec("update public.site_analytics_settings set started_at='2026-10-01T00:00:00Z'");
  eventRoute = await import("@/app/api/analytics/event/route");
  visitorRoute = await import("@/app/api/analytics/visitor/route");
  articleRoute = await import("@/app/api/articles/[slug]/view/route");
});
beforeEach(async () => {
  Object.assign(process.env, { NODE_ENV: "production", VERCEL_ENV: "production" });
  await db.exec(`reset role;truncate site_visitor_days,site_daily_unique_visitors,site_daily_events,article_daily_views;
    insert into site_daily_events(event_name,event_date,event_count) values('home_view','2026-01-01',42),('unique_visitor','2026-01-01',7);
    insert into article_daily_views(article_id,view_date,view_count) values('${ARTICLE}',timezone('Asia/Tokyo',now())::date,10);
    set role service_role;`);
});
after(async () => {
  await db.close();
  if (originalEnv.node === undefined) Reflect.deleteProperty(process.env, "NODE_ENV"); else Object.assign(process.env,{NODE_ENV:originalEnv.node});
  if (originalEnv.vercel === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV=originalEnv.vercel;
});
function request(path: string, body: unknown, origin = "https://local.test") {
  return new Request(`https://local.test${path}`,{method:"POST",headers:{origin,"sec-fetch-site":"same-origin","content-type":"application/json"},body:JSON.stringify(body)});
}

test("new page counters count every occurrence and leave legacy data intact", async () => {
  for (const eventName of ["home_page_view","crowd_forecast_page_view"]) {
    for (let i=0;i<3;i++) assert.equal((await eventRoute.POST(request("/api/analytics/event",{eventName}))).status,204);
    assert.equal((await db.query<{ count:number }>("select event_count::int as count from site_daily_events where event_name=$1",[eventName])).rows[0].count,3);
  }
  for (let i=0;i<3;i++) assert.equal((await articleRoute.POST(request("/api/articles/example/view?counting=2",{}),{params:Promise.resolve({slug:"example"})})).status,204);
  assert.deepEqual((await db.query("select view_count::int,page_view_count::int from article_daily_views")).rows,[{view_count:10,page_view_count:3}]);
  assert.equal((await db.query<{ count:number }>("select event_count::int as count from site_daily_events where event_name='home_view'")).rows[0].count,42);
});

test("advertising display adds one landing page PV and one site-wide PV", async () => {
  assert.equal((await eventRoute.POST(request("/api/analytics/event", { eventName: "advertising_page_view" }))).status, 204);
  const { rows } = await db.query("select event_name, event_count::int as count from site_daily_events where event_name in ('advertising_page_view','page_view') order by event_name");
  assert.deepEqual(rows, [{ event_name: "advertising_page_view", count: 1 }, { event_name: "page_view", count: 1 }]);
});

test("period UU counts a returning browser once across days and keeps daily counts separate", async () => {
  await db.query("insert into site_visitor_days values('2026-10-01',$1),('2026-10-02',$1),('2026-10-02',$2)",["a".repeat(64),"b".repeat(64)]);
  const { rows } = await db.query<{ stats: { period_unique_visitors:number;cumulative_unique_visitors:number;daily:{date:string;count:number}[] } }>("select get_site_unique_visitors('2026-10-01','2026-10-31') as stats");
  assert.equal(rows[0].stats.period_unique_visitors,2);
  assert.equal(rows[0].stats.cumulative_unique_visitors,2);
  assert.deepEqual(rows[0].stats.daily,[{date:"2026-10-01",count:1},{date:"2026-10-02",count:2}]);
  assert.equal((await db.query<{ count:number }>("select (get_site_unique_visitors('2026-09-01','2026-09-30')->>'period_unique_visitors')::int as count")).rows[0].count,0);
});

test("visitor API v2 is idempotent per day and legacy daily IDs stay separate", async () => {
  for (let i=0;i<3;i++) assert.equal((await visitorRoute.POST(request("/api/analytics/visitor",{visitorToken:TOKEN,identityVersion:2}))).status,204);
  const { rows }=await db.query<{hash:string;today:boolean}>("select visitor_hash as hash,visit_date=timezone('Asia/Tokyo',now())::date as today from site_visitor_days");
  assert.deepEqual(rows,[{hash:hashVisitorToken(TOKEN),today:true}]);
  assert.equal((await visitorRoute.POST(request("/api/analytics/visitor",{visitorToken:TOKEN}))).status,204);
  assert.equal((await db.query<{ count:number }>("select count(*)::int as count from site_visitor_days")).rows[0].count,1);
  assert.equal((await visitorRoute.POST(request("/api/analytics/visitor",{visitorToken:TOKEN,identityVersion:2},"https://other.test"))).status,403);
  assert.equal((await visitorRoute.POST(request("/api/analytics/visitor",{visitorToken:"bad",identityVersion:2}))).status,400);
  assert.equal((await db.query<{ result:boolean }>("select record_site_visitor(current_date-2,$1) as result",["c".repeat(64)])).rows[0].result,false);
});

test("draft, scheduled and deleted articles cannot enter the standard page counts", async () => {
  for(const slug of ["draft","future","deleted","missing"]) assert.equal((await articleRoute.POST(request(`/api/articles/${slug}/view?counting=2`,{}),{params:Promise.resolve({slug})})).status,404);
  assert.equal((await articleRoute.POST(request("/api/articles/example/view?counting=2",{},"https://other.test"),{params:Promise.resolve({slug:"example"})})).status,403);
});

test("development and preview tracking do not change production-style counters", async () => {
  for(const env of [{NODE_ENV:"development",VERCEL_ENV:"production"},{NODE_ENV:"production",VERCEL_ENV:"preview"}]) {
    Object.assign(process.env,env);
    assert.equal((await eventRoute.POST(request("/api/analytics/event",{eventName:"home_page_view"}))).status,204);
    assert.equal((await articleRoute.POST(request("/api/articles/example/view?counting=2",{}),{params:Promise.resolve({slug:"example"})})).status,204);
    assert.equal((await visitorRoute.POST(request("/api/analytics/visitor",{visitorToken:TOKEN,identityVersion:2}))).status,204);
  }
  assert.equal((await db.query<{ count:number }>("select count(*)::int as count from site_visitor_days")).rows[0].count,0);
  assert.equal((await db.query<{ count:number }>("select count(*)::int as count from site_daily_events where event_name='home_page_view'")).rows[0].count,0);
  assert.equal((await db.query<{ count:number }>("select sum(page_view_count)::int as count from article_daily_views")).rows[0].count,0);
});

test("visitor hashes, configuration and new counting RPCs are server-role only", async () => {
  const functions=["record_site_visitor(date,text)","get_site_unique_visitors(date,date)","increment_article_page_view(text)"];
  for(const name of functions) {
    const {rows}=await db.query<{prosecdef:boolean;proconfig:string[]}>("select prosecdef,proconfig from pg_proc where oid=$1::regprocedure",[name]);
    assert.equal(rows[0].prosecdef,false);assert.deepEqual(rows[0].proconfig,['search_path=""']);
  }
  try {
    for(const role of ["anon","authenticated"]) {
      await db.exec(`reset role;set role ${role}`);
      await assert.rejects(db.query("select * from site_visitor_days"),/permission denied/);
      await assert.rejects(db.query("select * from site_analytics_settings"),/permission denied/);
      await assert.rejects(db.query("select get_site_unique_visitors(current_date,current_date)"),/permission denied/);
      await assert.rejects(db.query("select increment_article_page_view('example')"),/permission denied/);
      await assert.rejects(db.query("select record_site_visitor(current_date,$1)",["d".repeat(64)]),/permission denied/);
    }
  } finally { await db.exec("reset role;set role service_role"); }
});
