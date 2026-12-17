import { getAdminAccess } from "@/lib/supabase/auth-server";
import { AdvertisingDocumentNotFound, loadDocumentPdf } from "@/lib/advertising/documents";
import { uuidPattern } from "@/lib/advertising/input";

function downloadError(message: string, status: number) {
  return new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getAdminAccess()).ok) return downloadError("管理画面にログインしてからPDFを開いてください。", 401);
  const { id } = await params;
  if (!uuidPattern.test(id)) return downloadError("書類が見つかりませんでした。", 404);
  try {
    const pdf = await loadDocumentPdf(id);
    return new Response(new Uint8Array(pdf.buffer), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="' + pdf.filename + '"', "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    if (error instanceof AdvertisingDocumentNotFound) return downloadError(error.message, 404);
    console.error("Advertising document PDF generation failed.");
    return downloadError("PDFを作成できませんでした。管理画面に戻り、時間をおいて再度お試しください。", 500);
  }
}
