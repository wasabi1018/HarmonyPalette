import { getAdminAccess } from "@/lib/supabase/auth-server";
import { loadDocumentPdf } from "@/lib/advertising/documents";
import { uuidPattern } from "@/lib/advertising/input";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getAdminAccess()).ok) return new Response(null, { status: 401 });
  const { id } = await params;
  if (!uuidPattern.test(id)) return new Response(null, { status: 404 });
  try {
    const pdf = await loadDocumentPdf(id);
    return new Response(new Uint8Array(pdf.buffer), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="' + pdf.filename + '"', "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
