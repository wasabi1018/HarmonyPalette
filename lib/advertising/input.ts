import { isIP } from "node:net";
import { requestOrigin } from "@/lib/analytics/request";

export class AdvertisingInputError extends Error {}
export type Input = Record<string, unknown>;
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function input(value: unknown): Input {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new AdvertisingInputError("入力形式を確認してください。");
  return value as Input;
}
export function string(value: unknown, max: number, required = true) {
  const result = typeof value === "string" ? value.trim() : "";
  if ((!result && required) || [...result].length > max || result.includes("\0")) throw new AdvertisingInputError("必須項目と入力文字数を確認してください。");
  return result;
}
export function id(value: unknown) {
  const val = string(value, 36);
  if (!uuidPattern.test(val)) throw new AdvertisingInputError("対象を選択してください。");
  return val;
}
export function number(value: unknown, min: number, max: number) {
  const val = value === "" || value == null ? NaN : Number(value);
  if (!Number.isSafeInteger(val) || val < min || val > max) throw new AdvertisingInputError("数値の範囲を確認してください。");
  return val;
}
export function date(value: unknown) {
  const val = string(value, 10);
  const parsed = new Date(val + "T00:00:00Z");
  if (!/^20\d\d-\d\d-\d\d$/.test(val) || !Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== val) throw new AdvertisingInputError("日付を確認してください。");
  return val;
}
export function instant(value: unknown) {
  const val = string(value, 32);
  if (!/^20\d\d-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(val) || !Number.isFinite(Date.parse(val))) throw new AdvertisingInputError("日時を確認してください。");
  date(val.slice(0,10));
  return new Date(val).toISOString();
}
export function month(value: unknown) {
  const val = string(value, 10);
  const day = date(val.length === 7 ? val + "-01" : val);
  if (!day.endsWith("-01")) throw new AdvertisingInputError("掲載開始月を確認してください。");
  return day;
}
export function email(value: unknown) {
  const val = string(value, 254).toLowerCase();
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/i.test(val)) throw new AdvertisingInputError("メールアドレスを確認してください。");
  return val;
}
export function externalUrl(value: unknown, instagram = false) {
  const val = string(value, 1000, false);
  if (!val) return null;
  let url: URL;
  try { url = new URL(val); } catch { throw new AdvertisingInputError("URLを確認してください。"); }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.port ||
      !host.includes(".") || isIP(host.replace(/^\[|\]$/g, "")) || /\.(local|internal|test|localhost|example)$/.test(host) ||
      (instagram && !["www.instagram.com", "instagram.com"].includes(host))) {
    throw new AdvertisingInputError("公開されているWebサイトのURLを指定してください。");
  }
  return url.toString();
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const context = request.headers.get("sec-fetch-site");
  return Boolean(origin && origin === requestOrigin(request) && (!context || context === "same-origin"));
}
export async function readJson(request: Request, max: number) {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new AdvertisingInputError("送信形式を確認してください。");
  const reader = request.body?.getReader();
  if (!reader) throw new AdvertisingInputError("入力内容を確認してください。");
  let size = 0;
  const decoder = new TextDecoder();
  let body = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel(); throw new AdvertisingInputError("入力サイズが大きすぎます。"); }
    body += decoder.decode(value, { stream: true });
  }
  try { return input(JSON.parse(body + decoder.decode())); } catch { throw new AdvertisingInputError("入力形式を確認してください。"); }
}
export function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
