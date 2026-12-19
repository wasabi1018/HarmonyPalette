import "server-only";
import PDFDocument from "pdfkit";
import { join } from "node:path";
import { AdvertisingInputError, email, input, string } from "./input";
import { addDays, addMonths, jstDay, planDetails, type PlanId, yen } from "./model";
import { adDb, checked } from "./repository";
import { mailEnvelope } from "./mail";
import { customerMail } from "./mail-template";

export const documentNames = { quote: "見積書", invoice: "請求書", receipt: "領収書" } as const;
export class AdvertisingDocumentNotFound extends AdvertisingInputError {}
type DocumentKind = keyof typeof documentNames;
const issuerFields = { business: "事業者名", issuer: "発行者名", address: "住所", email: "メールアドレス", phone: "電話番号",
  bank: "銀行", branch: "支店", accountType: "口座種別", account: "口座番号", accountName: "口座名義" } as const;
const optionalIssuerFields = new Set(["issuer", "address", "phone"]);
export type Issuer = Record<keyof typeof issuerFields, string> & { confirmed: boolean; registered: boolean; registration: string; taxMode: string };

export function parseIssuer(value: unknown): Issuer {
  const data = input(value);
  const confirmed = data.confirmed === true;
  const registered = data.registered === true;
  const fields = Object.fromEntries(Object.keys(issuerFields).map((key) => [
    key, string(data[key], key === "address" ? 150 : 90, confirmed && !optionalIssuerFields.has(key)),
  ])) as Record<keyof typeof issuerFields, string>;
  if (fields.email) email(fields.email);
  const registration = string(data.registration, 14, registered);
  if (registered && !/^T[0-9]{13}$/.test(registration)) throw new AdvertisingInputError("登録番号を確認してください。");
  const taxMode = string(data.taxMode, 12, confirmed);
  if (taxMode && !["round", "floor", "ceil"].includes(taxMode)) throw new AdvertisingInputError("税額の端数処理を選択してください。");
  return { ...fields, registered, confirmed, registration: registered ? registration : "", taxMode };
}

type Snapshot = {
  issuer: Issuer; advertiser: { name: string; email: string; address?: string }; plan: string;
  terms: Record<string, unknown>; startMonth: string; endDay: string; months: number; total: number;
  tax: number; paid: number; due: string; expires: string; received?: string; discount: number;
  web: number; instagram: number; article: number; webContract: boolean;
  layout?: "standard-v1";
  quoteLayout?: "standard-v1";
};
type DocumentRow = { id: string; number: number; kind: DocumentKind; snapshot: Snapshot; issued_at: string; correction: string | null; replaces: string | null; contract_id: string };

export async function issueDocument({ contract, kind, replaces, correction, requestId }: {
  contract: string; kind: string; replaces?: string; correction?: string; requestId: string;
}) {
  if (!Object.hasOwn(documentNames, kind)) throw new AdvertisingInputError("書類種別を確認してください。");
  const db = adDb();
  const [setting, contractResponse] = await Promise.all([
    db.from("advertising_settings").select("issuer").eq("id", 1).single(),
    db.from("advertising_contracts").select("*, advertiser:advertisers(name,email,address)").eq("id", contract).single(),
  ]);
  const issuer = parseIssuer(checked(setting).issuer);
  if (!issuer.confirmed) throw new AdvertisingInputError("発行者情報・税額の設定を確認してください。");
  const c = checked(contractResponse);
  if (c.state === "cancelled" && !replaces || kind === "invoice" && !["agreed", "approved"].includes(c.state) && !replaces) throw new AdvertisingInputError("請求書は合意済みの契約から発行できます。");
  let received: string | undefined;
  if (kind === "receipt") {
    if (c.paid !== c.total || c.total === 0) throw new AdvertisingInputError("全額入金を確認してから領収書を発行してください。");
    received = checked(await db.from("advertising_payments").select("received_on").eq("contract_id", contract).order("received_on", { ascending: false }).limit(1).single()).received_on;
  }
  const round = issuer.taxMode === "ceil" ? Math.ceil : issuer.taxMode === "floor" ? Math.floor : Math.round;
  let snapshot: Snapshot = {
    issuer, advertiser: c.advertiser, plan: planDetails[c.plan_id as PlanId][0], terms: c.terms_snapshot,
    startMonth: c.start_month, endDay: addDays(addMonths(c.start_month, c.months), -1), months: c.months, total: c.total,
    tax: round(c.total * 10 / 110), paid: c.paid, due: c.payment_due, expires: addDays(jstDay(), 14), discount: c.terms_snapshot.discount ?? 0, received,
    web: c.web_amount, instagram: c.instagram_amount, article: c.article_amount, webContract: Boolean(c.kind),
    layout: "standard-v1",
  };
  if (replaces) {
    const original = checked(await db.from("advertising_documents").select("snapshot,kind").eq("id", replaces).eq("contract_id", contract).single());
    if (kind !== original.kind) throw new AdvertisingInputError("原本と同じ書類種別を指定してください。");
    if (!correction) snapshot = original.snapshot as Snapshot;
  }
  const result = await db.from("advertising_documents").upsert({
    id: requestId, contract_id: contract, kind, replaces: replaces ?? null, correction: correction ?? null, snapshot,
  }, { onConflict: "id", ignoreDuplicates: true }).select("id");
  if (result.error) throw new Error(result.error.message);
  return requestId;
}

function formatNumber(doc: DocumentRow) { return "HP-" + doc.kind.toUpperCase() + "-" + String(doc.number).padStart(6, "0"); }
async function readDocument(id: string) {
  const result = await adDb().from("advertising_documents").select("*").eq("id", id).maybeSingle();
  if (result.error) throw new Error("advertising_document_read_failed");
  if (!result.data) throw new AdvertisingDocumentNotFound("書類が見つかりませんでした。");
  return result.data as DocumentRow;
}

function pricingLines(data: Snapshot) {
  const monthlyRate = Number(data.terms.unitWeb);
  const originalWebTotal = data.web + data.discount;
  const showWebRate = data.webContract && !data.terms.override && Number.isSafeInteger(monthlyRate) && monthlyRate > 0 && monthlyRate * data.months === originalWebTotal;
  const lines: { item: string; quantity: string; unit?: number; amount: number }[] = [];

  if (data.web || showWebRate) {
    const item = data.instagram || data.article ? "Web広告掲載" : data.plan;
    lines.push(showWebRate
      ? { item, quantity: `${data.months}か月`, unit: monthlyRate, amount: originalWebTotal }
      : { item: `${item}（${data.months}か月）`, quantity: "1式", unit: data.web, amount: data.web });
  }
  if (data.instagram) lines.push({ item: "Instagram PR", quantity: "1件", unit: data.instagram, amount: data.instagram });
  if (data.article) lines.push({ item: "Web PR記事制作・掲載", quantity: "1件", unit: data.article, amount: data.article });
  if (!lines.length) lines.push({ item: data.plan, quantity: "1式", unit: data.total, amount: data.total });
  if (showWebRate && data.discount) lines.push({ item: "値引き", quantity: "—", amount: -data.discount });

  return { lines, includedDiscount: showWebRate ? 0 : data.discount };
}

const documentColors = { ink: "#202A37", muted: "#536171", rule: "#CCD4DD" };

function drawDocumentHeader(doc: PDFKit.PDFDocument, source: DocumentRow) {
  const data = source.snapshot;
  const issuer = data.issuer;
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const { ink, muted } = documentColors;
  const issueDate = jstDay(new Date(source.issued_at));
  const labels = {
    quote: { title: "御見積書", number: "見積番号", dateLabel: "見積有効期限", date: data.expires },
    invoice: { title: "請求書", number: "請求番号", dateLabel: "お支払い期限", date: data.due },
    receipt: { title: "領収書", number: "領収書番号", dateLabel: "入金日", date: data.received },
  }[source.kind];

  doc.fillColor(ink).fontSize(25).text(labels.title, left, 58, { width, align: "center" });
  const contactTop = 111;
  const issuerColumn = 196;
  const issuerLeft = left + width - issuerColumn;
  const addresseeColumn = issuerLeft - left - 23;
  doc.fontSize(15).text(`${data.advertiser.name} 御中`, left, contactTop, { width: addresseeColumn, lineGap: 3 });
  if (data.advertiser.address) doc.fontSize(10).text(data.advertiser.address, left, doc.y + 4, { width: addresseeColumn });
  const addresseeBottom = doc.y;

  doc.fillColor(muted).fontSize(10).text(`${labels.number}  ${formatNumber(source)}`, issuerLeft, contactTop, { width: issuerColumn, align: "right" });
  doc.text(`発行日  ${issueDate}`, { width: issuerColumn, align: "right" });
  if (labels.date) doc.text(`${labels.dateLabel}  ${labels.date}`, { width: issuerColumn, align: "right" });
  doc.fillColor(ink).fontSize(12).text([issuer.business, issuer.issuer].filter(Boolean).join(" "), issuerLeft, doc.y + 10, { width: issuerColumn, align: "right" });
  if (issuer.address) doc.fontSize(9).text(issuer.address, { width: issuerColumn, align: "right" });
  doc.fontSize(9).text(issuer.email, { width: issuerColumn, align: "right" });
  if (issuer.phone) doc.text(issuer.phone, { width: issuerColumn, align: "right" });
  if (issuer.registered) doc.text(`登録番号  ${issuer.registration}`, { width: issuerColumn, align: "right" });

  return Math.max(addresseeBottom, doc.y) + 20;
}

function drawDocumentAmount(doc: PDFKit.PDFDocument, y: number, label: string, amount: number) {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const right = left + width;
  doc.rect(left, y, width, 44).fill("#EFF3F6");
  doc.fillColor(documentColors.ink).fontSize(12).text(label, left + 12, y + 14, { width: width - 185, lineBreak: false });
  doc.fontSize(20).text(yen(amount), right - 164, y + 9, { width: 151, align: "right" });
}

function drawStandardPricingDocument(doc: PDFKit.PDFDocument, source: DocumentRow) {
  const data = source.snapshot;
  const issuer = data.issuer;
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const right = left + width;
  const { ink, muted, rule } = documentColors;
  const { lines, includedDiscount } = pricingLines(data);
  const invoice = source.kind === "invoice";
  let y = drawDocumentHeader(doc, source);
  doc.fillColor(ink).fontSize(12).text(`件名　${data.plan}`, left, y, { width });
  doc.fontSize(10).text(invoice ? "下記のとおりご請求申し上げます。" : "下記のとおりお見積り申し上げます。", left, doc.y + 5, { width });
  y = doc.y + 13;
  drawDocumentAmount(doc, y, invoice ? "ご請求金額（税込）" : "御見積金額（税込）", data.total);

  y += 63;
  const columns = [width - 226, 62, 82, 82];
  const headings = ["品目・内容", "数量", "単価（税込）", "金額（税込）"];
  const cellX = (index: number) => left + columns.slice(0, index).reduce((total, columnWidth) => total + columnWidth, 0);
  doc.rect(left, y, width, 28).fill("#394656");
  doc.fillColor("#FFFFFF").fontSize(10);
  headings.forEach((heading, index) => doc.text(heading, cellX(index) + 9, y + 7, { width: columns[index] - 18, align: index === 0 ? "left" : "right", lineBreak: false }));
  y += 28;

  doc.fillColor(ink).fontSize(10);
  for (const line of lines) {
    const rowHeight = Math.max(29, doc.heightOfString(line.item, { width: columns[0] - 18 }) + 14);
    const cells = [line.item, line.quantity, line.unit === undefined ? "—" : yen(line.unit), yen(line.amount)];
    cells.forEach((cell, index) => doc.text(cell, cellX(index) + 9, y + 7, { width: columns[index] - 18, align: index === 0 ? "left" : "right" }));
    y += rowHeight;
    doc.moveTo(left, y).lineTo(right, y).lineWidth(0.6).stroke(rule);
  }
  doc.fontSize(11).text(`合計（税込）  ${yen(data.total)}`, left, y + 10, { width: width - 9, align: "right" });
  if (issuer.registered) doc.fillColor(muted).fontSize(9).text(`うち消費税（10%）  ${yen(data.tax)}`, { width: width - 9, align: "right" });

  doc.fillColor(ink).fontSize(11).text("お取引条件", left, doc.y + 20, { width });
  doc.fillColor(muted).fontSize(10).text(data.webContract
    ? `掲載期間  ${data.startMonth} 〜 ${data.endDay}（${data.months}か月）`
    : `実施予定月  ${data.startMonth.slice(0, 7)}`, left, doc.y + 4, { width });
  if (includedDiscount) doc.text(`適用割引  ${yen(includedDiscount)}（明細金額に反映済み）`, { width });
  if (data.terms.follower != null) doc.text(`算定基準フォロワー数  ${Number(data.terms.follower).toLocaleString("ja-JP")}人`, { width });
  if (source.replaces && (invoice || !source.correction)) {
    doc.text(source.correction ? `訂正理由  ${source.correction}` : "再発行", { width });
  }
  doc.text("お支払い方法  銀行振込", { width });
  if (invoice) {
    doc.fillColor(ink).fontSize(11).text("お振込先", left, doc.y + 13, { width });
    doc.fillColor(muted).fontSize(10).text(`金融機関  ${issuer.bank} ${issuer.branch}`, left, doc.y + 4, { width });
    doc.text(`口座種別・番号  ${issuer.accountType} ${issuer.account}`, { width });
  } else {
    doc.text(`振込先  ${issuer.bank} ${issuer.branch} ${issuer.accountType} ${issuer.account}`, { width });
  }
  doc.text(`口座名義  ${issuer.accountName}`, { width });
}

function drawStandardReceipt(doc: PDFKit.PDFDocument, source: DocumentRow) {
  const data = source.snapshot;
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const { ink, muted } = documentColors;
  const y = drawDocumentHeader(doc, source);

  drawDocumentAmount(doc, y, "領収金額（税込）", data.paid);
  doc.fillColor(ink).fontSize(12).text(`但し　${data.plan}の代金として`, left, y + 63, { width });
  doc.fontSize(11).text("上記金額を領収いたしました。", left, doc.y + 5, { width });
  doc.fillColor(muted).fontSize(10).text(data.webContract
    ? `掲載期間  ${data.startMonth} 〜 ${data.endDay}（${data.months}か月）`
    : `実施予定月  ${data.startMonth.slice(0, 7)}`, left, doc.y + 19, { width });
  if (data.issuer.registered) doc.text(`10%対象（税込）  ${yen(data.total)}  うち消費税  ${yen(data.tax)}`, { width });
  if (source.replaces) doc.text(source.correction ? `訂正理由  ${source.correction}` : "再発行", { width });
}

export async function loadDocumentPdf(id: string) {
  const source = await readDocument(id);
  const data = source.snapshot;
  const issuer = data.issuer;
  const label = documentNames[source.kind];
  const font = join(process.cwd(), "assets", "advertising", "ZenKakuGothicNew-Regular.ttf");
  // PDFKit loads a font in its constructor. Use the traced Japanese font from the start.
  const doc = new PDFDocument({ size: "A4", margin: 55, font, info: { Title: label + " " + formatNumber(source), Author: issuer.business } });
  const output = new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  if (data.layout !== "standard-v1" && !(source.kind === "quote" && data.quoteLayout === "standard-v1")) drawLegacyDocument(doc, source);
  else if (source.kind === "receipt") drawStandardReceipt(doc, source);
  else drawStandardPricingDocument(doc, source);
  doc.end();
  return { buffer: await output, filename: formatNumber(source) + ".pdf" };
}

function drawLegacyDocument(doc: PDFKit.PDFDocument, source: DocumentRow) {
  const data = source.snapshot;
  const issuer = data.issuer;
  const label = documentNames[source.kind];
  doc.fillColor("#372637").fontSize(25).text(label, { align: "center" }).moveDown();
  doc.fontSize(11).text(formatNumber(source), { align: "right" }).text("発行日 " + jstDay(new Date(source.issued_at)), { align: "right" }).moveDown();
  doc.fontSize(16).text(data.advertiser.name + " 御中").fontSize(10);
  if (data.advertiser.address) doc.text(data.advertiser.address);
  doc.moveDown().fontSize(21).text("合計 " + yen(data.total) + "（税込）").moveDown().fontSize(11);
  doc.text(data.plan);
  doc.text(data.webContract ? "掲載期間 " + data.startMonth + " 〜 " + data.endDay + "（" + data.months + "か月）" : "実施予定月 " + data.startMonth.slice(0, 7));
  if (data.web) doc.text("Web広告 " + yen(data.web) + "（契約 " + data.months + "か月・月額基準 " + yen(Number(data.terms.unitWeb) || Math.floor(data.web / data.months)) + "）");
  if (data.instagram) doc.text("Instagram PR " + yen(data.instagram) + "（1案件）");
  if (data.article) doc.text("Web PR記事 " + yen(data.article) + "（1件）");
  if (data.discount) doc.text("適用割引 " + yen(data.discount));
  if (data.terms.follower != null) doc.text("算定基準フォロワー数 " + Number(data.terms.follower).toLocaleString("ja-JP") + "人");
  if (issuer.registered) doc.text("10%対象 " + yen(data.total) + " うち消費税 " + yen(data.tax));
  if (source.kind === "quote") doc.text("見積もり有効期限 " + data.expires);
  if (source.kind === "invoice") doc.text("お支払い期限 " + data.due);
  if (source.kind === "receipt") doc.text("入金確認日 " + data.received + " ／ 入金額 " + yen(data.paid));
  if (source.replaces && (source.kind !== "quote" || !source.correction)) {
    doc.text(source.correction ? "訂正理由 " + source.correction : "再発行");
  }
  doc.moveDown().text([issuer.business, issuer.issuer].filter(Boolean).join(" "));
  if (issuer.address) doc.text(issuer.address);
  doc.text([issuer.email, issuer.phone].filter(Boolean).join("  "));
  if (issuer.registered) doc.text("登録番号 " + issuer.registration);
  if (source.kind !== "receipt") doc.moveDown().text("お振込先").text(issuer.bank + " " + issuer.branch + " " + issuer.accountType + " " + issuer.account).text(issuer.accountName);
}

export async function queueDocument(docId: string, recipient: string) {
  const source = await readDocument(docId);
  const address = email(recipient);
  if (address !== email(source.snapshot.advertiser.email)) throw new AdvertisingInputError("書類発行時の広告主メールアドレスを入力してください。");
  const { reply } = mailEnvelope();
  const name = documentNames[source.kind];
  const message = {
    quote: { intro: "このたびは広告掲載をご検討いただき、ありがとうございます。ご相談いただいた内容のお見積書を添付いたします。", closing: "掲載内容・料金・有効期限をご確認いただき、ご希望やご不明点がございましたら、このメールにご返信ください。" },
    invoice: { intro: "このたびは広告掲載をご契約いただき、ありがとうございます。ご契約内容の請求書を添付いたします。", closing: "請求金額・お支払い期限・振込先をご確認のうえ、お手続きをお願いいたします。" },
    receipt: { intro: "広告掲載料金のご入金を確認いたしました。誠にありがとうございます。領収書を添付いたします。", closing: "ご確認のうえ保管をお願いいたします。" },
  }[source.kind];
  const result = await adDb().from("advertising_email_jobs").upsert({
    job_key: "document:" + source.id, kind: "document", contract_id: source.contract_id, document_id: source.id,
    recipient: address, reply_to: reply, subject: "【Harmony Palette】広告掲載の" + name + "をお送りします（" + formatNumber(source) + "）",
    html: customerMail(name, source.snapshot.advertiser.name + " 御中", message.intro, [["書類番号", formatNumber(source)]], { closing: message.closing }),
  }, { onConflict: "job_key", ignoreDuplicates: true });
  if (result.error) throw new Error(result.error.message);
}
