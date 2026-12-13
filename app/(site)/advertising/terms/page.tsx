import type { Metadata } from "next";
import Link from "next/link";
import { InformationPage } from "@/components/information-page";
import { adDb } from "@/lib/advertising/repository";
import { jstDay } from "@/lib/advertising/model";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "広告掲載規約", alternates: { canonical: "/advertising/terms" }, robots: { index: false, follow: true } };

export default async function AdvertisingTermsPage() {
  let terms: { terms_body: string | null; terms_approved_at: string | null } | null = null;
  try {
    const { data } = await adDb().from("advertising_settings").select("terms_body,terms_approved_at").eq("id", 1).abortSignal(AbortSignal.timeout(1500)).single();
    terms = data;
  } catch { /* The contract conditions remain available through the inquiry page. */ }
  const text = terms?.terms_approved_at ? terms.terms_body : null;
  return <InformationPage title="広告掲載規約" description="Harmony Paletteのスポンサー広告およびPRの掲載条件に関するご案内です。" eyebrow="ADVERTISING" updatedAt={text && terms?.terms_approved_at ? jstDay(new Date(terms.terms_approved_at)) : "公開準備中"}>
    {text ? <div className="whitespace-pre-wrap">{text}</div> : <p>掲載条件は運営者が正式見積もり時にご案内します。</p>}
    <Link href="/advertising">広告掲載のご案内へ戻る</Link>
  </InformationPage>;
}
