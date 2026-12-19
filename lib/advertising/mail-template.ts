import { escapeHtml } from "./input";

export type MailField = [string, unknown];
type MailSection = { title: string; fields?: MailField[]; text?: string; link?: { label: string; href: string } };

const paragraph = (value: unknown) => '<p style="margin:0 0 16px;white-space:pre-wrap;line-height:1.8">' + escapeHtml(value) + '</p>';

function fieldTable(fields: MailField[]) {
  if (!fields.length) return "";
  return '<table role="presentation" style="border-collapse:collapse;width:100%;margin:0 0 20px">' +
    fields.map(([label, value]) => '<tr><th scope="row" style="width:34%;padding:9px 10px;background:#fff4f8;border-bottom:1px solid #f3dce6;text-align:left;vertical-align:top;font-size:13px;line-height:1.6">' +
      escapeHtml(label) + '</th><td style="padding:9px 10px;border-bottom:1px solid #f3dce6;white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px;line-height:1.6">' +
      escapeHtml(value) + '</td></tr>').join("") + '</table>';
}

function frame(title: string, body: string) {
  return '<div lang="ja" style="background:#fff8fb;padding:18px 8px;color:#3e3540;font-family:Arial,Meiryo,sans-serif;font-size:14px;line-height:1.7">' +
    '<div style="max-width:640px;margin:auto;background:white;border:1px solid #f3dce6;border-radius:12px;padding:20px">' +
    '<p style="margin:0 0 12px;color:#a43a63;font-size:15px;font-weight:bold">Harmony Palette</p>' +
    '<h1 style="margin:0 0 20px;font-size:21px;line-height:1.5">' + escapeHtml(title) + '</h1>' + body + '</div></div>';
}

export function operatorMail(title: string, fields: MailField[], note = "") {
  return frame(title, fieldTable(fields) + note);
}

export function customerMail(title: string, recipient: string, intro: string, fields: MailField[], options: {
  metrics?: MailField[]; sections?: MailSection[]; closing?: string;
} = {}) {
  const metrics = options.metrics?.length ? '<table role="presentation" style="border-collapse:separate;border-spacing:4px;width:100%;table-layout:fixed;margin:0 0 20px"><tr>' +
    options.metrics.map(([label, value]) => '<td style="background:#fff0f5;padding:10px 4px;text-align:center;vertical-align:top;overflow-wrap:anywhere"><span style="font-size:12px">' +
      escapeHtml(label) + '</span><br><strong style="font-size:20px;color:#923550">' + escapeHtml(value) + '</strong></td>').join("") + '</tr></table>' : "";
  const sections = (options.sections ?? []).map(section =>
    '<h2 style="font-size:16px;margin:20px 0 9px;color:#923550">' + escapeHtml(section.title) + '</h2>' +
    (section.fields ? fieldTable(section.fields) : "") + (section.text ? paragraph(section.text) : "") +
    (section.link ? '<p style="margin:0 0 16px"><a style="color:#a43a63;font-weight:bold" href="' + escapeHtml(section.link.href) + '">' + escapeHtml(section.link.label) + '</a></p>' : "")
  ).join("");
  return frame(title, paragraph(recipient) + paragraph(intro) + metrics + fieldTable(fields) + sections +
    paragraph(options.closing ?? "ご不明点がございましたら、このメールにご返信ください。\nどうぞよろしくお願いいたします。") + paragraph("Harmony Palette 運営"));
}

export function confirmedBankFields(value: unknown): MailField[] | null {
  if (!value || typeof value !== "object") return null;
  const issuer = value as Record<string, unknown>;
  if (issuer.confirmed !== true) return null;
  const names = [["銀行名", "bank"], ["支店名", "branch"], ["口座種別", "accountType"], ["口座番号", "account"], ["口座名義", "accountName"]];
  if (!names.every(([, key]) => typeof issuer[key] === "string" && (issuer[key] as string).trim())) return null;
  return names.map(([label, key]): MailField => [label, issuer[key]]);
}
