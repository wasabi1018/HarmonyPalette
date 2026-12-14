import "server-only";
import PDFDocument from "pdfkit";
import { join } from "node:path";
import { AdvertisingInputError, email, escapeHtml, input, string } from "./input";
import { addDays, addMonths, jstDay, planDetails, type PlanId, yen } from "./model";
import { adDb, checked } from "./repository";
import { mailEnvelope, mailHtml } from "./mail";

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
  if (source.replaces) doc.text(source.correction ? "訂正理由 " + source.correction : "再発行");
  doc.moveDown().text([issuer.business, issuer.issuer].filter(Boolean).join(" "));
  if (issuer.address) doc.text(issuer.address);
  doc.text([issuer.email, issuer.phone].filter(Boolean).join("  "));
  if (issuer.registered) doc.text("登録番号 " + issuer.registration);
  if (source.kind !== "receipt") doc.moveDown().text("お振込先").text(issuer.bank + " " + issuer.branch + " " + issuer.accountType + " " + issuer.account).text(issuer.accountName);
  doc.end();
  return { buffer: await output, filename: formatNumber(source) + ".pdf" };
}

export async function queueDocument(docId: string, recipient: string) {
  const source = await readDocument(docId);
  const address = email(recipient);
  if (address !== email(source.snapshot.advertiser.email)) throw new AdvertisingInputError("書類発行時の広告主メールアドレスを入力してください。");
  const { reply } = mailEnvelope();
  const name = documentNames[source.kind];
  const result = await adDb().from("advertising_email_jobs").upsert({
    job_key: "document:" + source.id, kind: "document", contract_id: source.contract_id, document_id: source.id,
    recipient: address, reply_to: reply, subject: "【Harmony Palette】" + name + " " + formatNumber(source),
    html: mailHtml(name, [["宛先", source.snapshot.advertiser.name], ["書類番号", formatNumber(source)]], "<p>" + escapeHtml(name) + "を添付します。ご確認をお願いいたします。</p>"),
  }, { onConflict: "job_key", ignoreDuplicates: true });
  if (result.error) throw new Error(result.error.message);
}
