import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test, { before, mock } from "node:test";
import PDFDocument from "pdfkit";

const issuer = {
  business: "ハーモニーパレット", issuer: "運営 太郎", address: "大分県速見郡",
  email: "owner@example.invalid", phone: "0000", bank: "テスト銀行", branch: "本店", accountType: "普通", account: "000001",
  accountName: "ハーモニーパレット", registered: false, registration: "", confirmed: true, taxMode: "round",
};
const document = {
  id: "test-document", number: 17, kind: "quote", issued_at: "2026-12-12T15:00:00Z",
  snapshot: { issuer, advertiser: { name: "株式会社日向", email: "test@example.invalid" }, plan: "店舗紹介スポンサー", terms: { unitWeb: 3300 },
    startMonth: "2027-01-01", endDay: "2027-01-31", months: 1, total: 3300, tax: 300, paid: 0, due: "2026-12-25", expires: "2026-12-27", discount: 0, web: 3300, instagram: 0, article: 0, webContract: true },
};
const brandOnlyIssuer = {
  ...issuer, business: "Harmony Palette", issuer: "", address: "", phone: "", accountName: "テスト口座名義",
};
const brandOnlyDocument = {
  ...document, id: "brand-only-document", number: 18, kind: "invoice",
  snapshot: { ...document.snapshot, issuer: brandOnlyIssuer },
};
const fixtures = new Map([[document.id, document], [brandOnlyDocument.id, brandOnlyDocument]]);
const query = { select: () => query, eq: (_column: string, id: string) => ({ maybeSingle: async () => ({ data: fixtures.get(id) ?? null, error: null }) }) };
mock.module("server-only", { defaultExport: {} });
mock.module(pathToFileURL(resolve(__dirname, "repository.ts")), { namedExports: { adDb: () => ({ from: () => query }), checked: (result: { data: unknown }) => result.data } });
let documents: typeof import("./documents");

before(async () => { documents = await import("./documents"); });

async function readPdfText(buffer: Buffer) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(buffer), useSystemFonts: false });
  const parsed = await task.promise;
  try {
    const page = await parsed.getPage(1);
    return (await page.getTextContent()).items.flatMap((entry) => "str" in entry ? [entry.str] : []).join(" ");
  } finally { await task.destroy(); }
}

test("renders selectable Japanese characters and excludes registration marker for an unregistered issuer", async () => {
  const pdf = await documents.loadDocumentPdf(document.id);
  assert.equal(pdf.filename, "HP-QUOTE-000017.pdf");
  assert.equal(pdf.buffer.subarray(0, 4).toString(), "%PDF");
  const text = await readPdfText(pdf.buffer);
  assert.match(text, /見積書/);
  assert.match(text, /株式会社日向/);
  assert.match(text, /3,300円/);
  assert.match(text, /見積もり有効期限 2026-12-27/);
  assert.match(text, /運営 太郎/);
  assert.match(text, /大分県速見郡/);
  assert.doesNotMatch(text, /登録番号/);
});

test("renders the brand-only PDF without loading a server-default font", async (context) => {
  assert.deepEqual(documents.parseIssuer(brandOnlyIssuer), brandOnlyIssuer);
  assert.throws(() => documents.parseIssuer({ ...brandOnlyIssuer, email: "" }));
  assert.throws(() => documents.parseIssuer({ ...brandOnlyIssuer, accountName: "" }));

  const setFont = context.mock.method(PDFDocument.prototype, "font");
  const pdf = await documents.loadDocumentPdf(brandOnlyDocument.id);
  const fonts = setFont.mock.calls.map((call) => call.arguments[0]);
  assert.equal(fonts.length, 1);
  assert.match(String(fonts[0]), /ZenKakuGothicNew-Regular\.ttf$/);
  const text = await readPdfText(pdf.buffer);
  assert.match(text, /Harmony Palette/);
  assert.match(text, /owner@example\.invalid/);
  assert.match(text, /テスト口座名義/);
  assert.doesNotMatch(text, /運営 太郎|大分県速見郡|登録番号|うち消費税/);
});

test("distinguishes a missing document from a PDF generation failure", async () => {
  await assert.rejects(documents.loadDocumentPdf("missing-document"), documents.AdvertisingDocumentNotFound);
});
