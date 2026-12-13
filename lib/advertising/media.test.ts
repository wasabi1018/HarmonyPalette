import assert from "node:assert/strict";
import test, { before, mock } from "node:test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

mock.module("server-only", {});
mock.module(pathToFileURL(resolve(__dirname, "repository.ts")), { namedExports: { adDb: () => { throw new Error("No database in provider tests"); }, checked: () => undefined } });
let media: typeof import("./media");
before(async () => { media = await import("./media"); });

test("GA4 queries monthly active users once and suppresses restricted demographics", async () => {
  const requests: { dateRanges: unknown; dimensions: { name: string }[]; metrics: { name: string }[] }[] = [];
  const mockFetch: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    requests.push(body);
    if (!body.dimensions.length) return Response.json({ rows: [{ metricValues: [{ value: "1000" }, { value: "123" }, { value: "178" }] }] });
    if (body.dimensions[0].name === "userAgeBracket") return Response.json({ metadata: { subjectToThresholding: true }, rows: [{ dimensionValues: [{ value: "18-24" }], metricValues: [{ value: "25" }] }] });
    if (body.dimensions[0].name === "userGender") return new Response(null, { status: 403 });
    return Response.json({ metadata: {}, rows: [{ dimensionValues: [{ value: "Oita" }], metricValues: [{ value: "37" }] }] });
  };
  const result = await media.readGa("12345", "test", media.monthRange("2028-02-01"), mockFetch);
  assert.deepEqual(requests[0].dateRanges, [{ startDate: "2028-02-01", endDate: "2028-02-29" }]);
  assert.deepEqual(requests[0].metrics.map((metric) => metric.name), ["screenPageViews","activeUsers","sessions"]);
  assert.deepEqual(result, [{ metric: "ga_views", value: 1000 }, { metric: "ga_users", value: 123 }, { metric: "ga_sessions", value: 178 }, { metric: "ga_region", value: { Oita: 37 } }]);
});

test("Search Console uses finalized web totals and missing data is not zero", async () => {
  const range = media.monthRange("2028-02-01");
  const request: typeof fetch = async (url, init) => {
    assert.match(String(url), /sc-domain%3Aexample\.test/);
    const query = JSON.parse(String(init?.body));
    assert.equal(query.dataState, "final");
    assert.equal(query.endDate, "2028-02-29");
    return Response.json({ rows: [{ clicks: 5, impressions: 20, ctr: 0.25, position: 4.5 }] });
  };
  assert.deepEqual(await media.readSearch("sc-domain:example.test", "test", range, request), [
    { metric: "search_clicks", value: 5 }, { metric: "search_impressions", value: 20 }, { metric: "search_ctr", value: 25 }, { metric: "search_position", value: 4.5 },
  ]);
  await assert.rejects(media.readSearch("sc-domain:example.test", "test", range, async () => Response.json({})), /search_data_unavailable/);
});

test("Instagram retains only aggregate totals for the requested interval", async () => {
  const config = { account: "1234", version: "v26.0", token: "test", expires: null };
  const range = media.monthRange("2028-02-01");
  const mockFetch: typeof fetch = async (url) => {
    const request = new URL(String(url));
    const metric = request.searchParams.get("metric");
    if (metric === "reach" || metric === "views") {
      assert.equal(request.searchParams.get("metric_type"), "total_value");
      assert.equal(Number(request.searchParams.get("until")) - Number(request.searchParams.get("since")), 29 * 86400 - 1);
    }
    if (metric === "reach") return Response.json({ data: [{ name: "reach", values: [{ value: 42 }, { value: 43 }] }] });
    if (metric === "views") return Response.json({ data: [{ name: "views", total_value: { value: 127 } }] });
    return new Response(null, { status: 400 });
  };
  assert.deepEqual(await media.readInstagram(config, range, mockFetch), [{ metric: "ig_views", value: 127 }]);
  await assert.rejects(media.readInstagram(config, range, async () => new Response(null, { status: 429 })), /instagram_monthly_totals_unavailable/);
});
