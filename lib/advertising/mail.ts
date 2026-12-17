import "server-only";
import { email, escapeHtml } from "./input";
import { adDb, checked } from "./repository";

export function mailEnvelope() {
  const from = email(process.env.AD_FROM_EMAIL);
  const owner = email(process.env.AD_CONTACT_EMAIL);
  return { from, owner, reply: email(process.env.AD_REPLY_TO_EMAIL || owner) };
}
export function mailHtml(title: string, fields: [string, unknown][], note = "") {
  return '<div lang="ja"><h1>'+escapeHtml(title)+'</h1><dl>'+fields.map(([label, value]) =>
    '<dt style="font-weight:bold">'+escapeHtml(label)+'</dt><dd style="margin:0 0 12px;white-space:pre-wrap">'+escapeHtml(value)+'</dd>'
  ).join("")+'</dl>'+note+'</div>';
}

type MailJob = {
  id: string; job_key: string; recipient: string; reply_to: string | null; subject: string; html: string;
  attempts: number; document_id: string | null; payload: Record<string, unknown> | null;
};
export async function processMail(inquiry?: string, send = fetch) {
  if (!process.env.RESEND_API_KEY) return 0;
  const { from, reply } = mailEnvelope();
  const db = adDb();
  const jobs = checked(await db.rpc("advertising_claim_email", { only_inquiry: inquiry ?? null })) as MailJob[];
  for (const job of jobs) {
    let status = "pending";
    let error: string | null = null;
    let messageId: string | null = null;
    try {
      // Freeze the exact request before attempting delivery. Retries reuse the same body and key.
      let body = job.payload;
      if (!body) {
        body = { from, to: [email(job.recipient)], reply_to: email(job.reply_to || reply), subject: job.subject, html: job.html };
        if (job.document_id) {
          const { loadDocumentPdf } = await import("./documents");
          const pdf = await loadDocumentPdf(job.document_id);
          body.attachments = [{ filename: pdf.filename, content: pdf.buffer.toString("base64") }];
        }
        checked(await db.from("advertising_email_jobs").update({ payload: body }).eq("id", job.id).eq("attempts", job.attempts).select("id").single());
      }
      const response = await send("https://api.resend.com/emails", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(4000),
        headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json", "Idempotency-Key": "harmony-ad/" + job.id },
        body: JSON.stringify(body),
      });
      if (response.ok) {
        const result = await response.json() as { id?: string };
        if (!result.id) throw new Error("missing_message_id");
        status = "sent";
        messageId = result.id;
      } else {
        error = "resend_http_" + response.status;
        if (![408, 409, 429].includes(response.status) && response.status < 500) status = "failed";
      }
    } catch { error = "delivery_unconfirmed"; }
    if (status === "pending" && job.attempts >= 6) status = "uncertain";
    const recorded = await db.rpc("advertising_finish_email", {
      job: job.id, attempt: job.attempts, outcome: status, code: error, message: messageId,
    });
    if (recorded.error) throw new Error("email_log_write_failed");
  }
  return jobs.length;
}
