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
const standardQuote = {
  ...document, id: "standard-quote", number: 19,
  snapshot: { ...document.snapshot, quoteLayout: "standard-v1", issuer: brandOnlyIssuer,
    plan: "スタンダードPRセット", terms: { unitWeb: 5500, follower: 3000 }, months: 3, endDay: "2027-03-31",
    total: 23300, discount: 2200, web: 14300, instagram: 9000 },
};
const customQuote = {
  ...standardQuote, id: "custom-quote", number: 20,
  snapshot: { ...standardQuote.snapshot, plan: "個別のWeb掲載", terms: { unitWeb: 3300, override: true }, months: 6,
    endDay: "2027-06-30", total: 18700, discount: 1100, web: 18700, instagram: 0 },
};
const standardInvoice = {
  ...standardQuote, id: "standard-invoice", number: 21, kind: "invoice", replaces: "original-invoice", correction: "請求先の変更",
  snapshot: { ...standardQuote.snapshot, quoteLayout: undefined, layout: "standard-v1" },
};
const standardReceipt = {
  ...brandOnlyDocument, id: "standard-receipt", number: 22, kind: "receipt",
  snapshot: { ...brandOnlyDocument.snapshot, layout: "standard-v1", paid: 3300, received: "2026-12-10" },
};
const registeredReceipt = {
  ...standardReceipt, id: "registered-receipt", number: 23,
  snapshot: { ...standardReceipt.snapshot, issuer: { ...brandOnlyIssuer, registered: true, registration: "T1234567890123" } },
};
const correctedQuotes = [document, standardQuote, { ...standardQuote, snapshot: { ...standardQuote.snapshot, quoteLayout: undefined, layout: "standard-v1" } }]
  .map((original, index) => ({ ...original, id: `corrected-quote-${index}`, replaces: original.id, correction: "社内向けの訂正メモ" }));
const reissuedQuote = { ...standardQuote, id: "reissued-quote", replaces: standardQuote.id, correction: null };
const fixtures = new Map([document, brandOnlyDocument, standardQuote, customQuote, standardInvoice, standardReceipt, registeredReceipt, ...correctedQuotes, reissuedQuote].map((file) => [file.id, file]));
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
    assert.equal(parsed.numPages, 1);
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
  assert.doesNotMatch(text, /品目・内容/);
  assert.doesNotMatch(text, /登録番号/);
});

test("renders the brand-only PDF without loading a server-default font", async (context) => {
  assert.deepEqual(documents.parseIssuer(brandOnlyIssuer), brandOnlyIssuer);
  assert.throws(() => documents.parseIssuer({ ...brandOnlyIssuer, email: "" }));
  assert.throws(() => documents.parseIssuer({ ...brandOnlyIssuer, accountName: "" }));

  const setFont = context.mock.method(PDFDocument.prototype, "font");
  const pdf = await documents.loadDocumentPdf(brandOnlyDocument.id);
  const fonts = setFont.mock.calls.map((call: { arguments: unknown[] }) => call.arguments[0]);
  assert.equal(fonts.length, 1);
  assert.match(String(fonts[0]), /ZenKakuGothicNew-Regular\.ttf$/);
  const text = await readPdfText(pdf.buffer);
  assert.match(text, /Harmony Palette/);
  assert.match(text, /owner@example\.invalid/);
  assert.match(text, /テスト口座名義/);
  assert.doesNotMatch(text, /運営 太郎|大分県速見郡|登録番号|うち消費税|品目・内容/);
});

test("distinguishes a missing document from a PDF generation failure", async () => {
  await assert.rejects(documents.loadDocumentPdf("missing-document"), documents.AdvertisingDocumentNotFound);
});

test("itemizes a standard quote by unit, quantity, saved discount, and total", async () => {
  const pdf = await documents.loadDocumentPdf(standardQuote.id);
  const text = await readPdfText(pdf.buffer);
  assert.equal(pdf.filename, "HP-QUOTE-000019.pdf");
  assert.match(text, /御見積書/);
  assert.match(text, /株式会社日向 御中/);
  assert.match(text, /見積番号\s+HP-QUOTE-000019/);
  assert.match(text, /見積有効期限\s+2026-12-27/);
  assert.match(text, /品目・内容\s+数量\s+単価（税込）\s+金額（税込）/);
  assert.match(text, /Web広告掲載\s+3か月\s+5,500円\s+16,500円/);
  assert.match(text, /Instagram PR\s+1件\s+9,000円\s+9,000円/);
  assert.match(text, /値引き\s+—\s+—\s+-2,200円/);
  assert.match(text, /合計（税込）\s+23,300円/);
  assert.match(text, /Harmony Palette/);
  assert.match(text, /掲載期間\s+2027-01-01\s+〜\s+2027-03-31/);
  assert.match(text, /口座名義\s+テスト口座名義/);
  assert.doesNotMatch(text, /大分県速見郡|登録番号|うち消費税/);
});

test("quotes a custom amount in one line without subtracting the discount twice", async () => {
  const { buffer } = await documents.loadDocumentPdf(customQuote.id);
  const text = await readPdfText(buffer);
  assert.match(text, /個別のWeb掲載（6か月）\s+1式\s+18,700円\s+18,700円/);
  assert.match(text, /合計（税込）\s+18,700円/);
  assert.match(text, /適用割引\s+1,100円（明細金額に反映済み）/);
});

test("keeps correction reasons out of all quote layouts and still labels reissues", async () => {
  for (const quote of correctedQuotes) {
    const pdf = await documents.loadDocumentPdf(quote.id);
    const text = await readPdfText(pdf.buffer);
    assert.match(text, /見積書/);
    assert.doesNotMatch(text, /訂正理由|社内向けの訂正メモ/);
  }
  const pdf = await documents.loadDocumentPdf(reissuedQuote.id);
  assert.match(await readPdfText(pdf.buffer), /再発行/);
});

test("lays out a standard invoice with its own number, payment deadline, and bank details", async () => {
  const pdf = await documents.loadDocumentPdf(standardInvoice.id);
  const text = await readPdfText(pdf.buffer);
  assert.equal(pdf.filename, "HP-INVOICE-000021.pdf");
  assert.match(text, /請求番号\s+HP-INVOICE-000021/);
  assert.match(text, /お支払い期限\s+2026-12-25/);
  assert.match(text, /ご請求金額（税込）\s+23,300円/);
  assert.match(text, /Web広告掲載\s+3か月\s+5,500円\s+16,500円/);
  assert.match(text, /値引き\s+—\s+—\s+-2,200円/);
  assert.match(text, /お振込先\s+金融機関\s+テスト銀行 本店\s+口座種別・番号\s+普通 000001/);
  assert.match(text, /口座名義\s+テスト口座名義/);
  assert.match(text, /訂正理由\s+請求先の変更/);
  assert.doesNotMatch(text, /見積有効期限|登録番号|うち消費税/);
});

test("shows the payment date and amount on the receipt with tax details only for registered issuers", async () => {
  const pdf = await documents.loadDocumentPdf(standardReceipt.id);
  const text = await readPdfText(pdf.buffer);
  assert.equal(pdf.filename, "HP-RECEIPT-000022.pdf");
  assert.match(text, /領収書番号\s+HP-RECEIPT-000022/);
  assert.match(text, /発行日\s+2026-12-13\s+入金日\s+2026-12-10/);
  assert.match(text, /領収金額（税込）\s+3,300円/);
  assert.match(text, /但し\s+店舗紹介スポンサーの代金として/);
  assert.match(text, /上記金額を領収いたしました。/);
  assert.match(text, /掲載期間\s+2027-01-01\s+〜\s+2027-01-31/);
  assert.doesNotMatch(text, /お支払い期限|テスト銀行|テスト口座名義|登録番号|うち消費税/);

  const registered = await documents.loadDocumentPdf(registeredReceipt.id);
  const registeredText = await readPdfText(registered.buffer);
  assert.match(registeredText, /登録番号\s+T1234567890123/);
  assert.match(registeredText, /10%対象（税込）\s+3,300円\s+うち消費税\s+300円/);
});
