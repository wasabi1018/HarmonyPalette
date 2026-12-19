"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { SponsorSlot } from "./sponsor-slots";
import { shopDescriptionMaxLength, type Creative } from "@/lib/advertising/model";
import { creativeImageTypes, prepareCreativeImage } from "@/lib/advertising/creative-image";

export const adminField = "mt-1 min-h-10 w-full min-w-0 rounded-lg border border-ink/20 bg-white px-2.5 py-2 text-sm text-ink";
export function AdminAdForm({ action, children, label = "保存する", className = "", uploadImage }: {
  action: string; children: ReactNode; label?: string; className?: string; uploadImage?: File | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);
  const key = useRef<string | null>(null);
  const running = useRef(false);
  const upload = action === "creative-upload";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current || (upload && !uploadImage)) return;
    running.current = true;
    setBusy(true); setStatus(null);
    const form = event.currentTarget;
    const fields = new FormData(form);
    key.current ??= crypto.randomUUID();
    fields.set("request_id", key.current);
    if (uploadImage) fields.set("image", uploadImage);
    const data: Record<string, unknown> = Object.fromEntries(fields);
    for (const checkbox of form.querySelectorAll<HTMLInputElement>("input[type=checkbox][name]")) data[checkbox.name] = checkbox.checked;
    try {
      const response = await fetch(upload ? "/api/admin/advertising/creative" : "/api/admin/advertising", upload ?
        { method: "POST", body: fields } :
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, data }) });
      const result = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok || !result) {
        throw new Error(result?.error || (response.status === 413 ? "画像は3MB以下にしてください。" : "処理を確認できませんでした。時間をおいて再度お試しください。"));
      }
      setStatus({ error: false, text: "処理しました。" });
      key.current = null;
      router.refresh();
    } catch (error) {
      const message = error instanceof TypeError
        ? "通信が完了しませんでした。接続を確認し、もう一度お試しください。"
        : error instanceof Error ? error.message : "処理できませんでした。";
      setStatus({ error: true, text: message });
    }
    finally { setBusy(false); running.current = false; }
  }
  return <form onSubmit={submit} className={"grid gap-3 " + className}>
    {children}
    <div className="sm:col-span-full">
      <button type="submit" disabled={busy || (upload && !uploadImage)} className="min-h-11 rounded-full bg-[#a43a63] px-4 text-sm font-bold text-white disabled:opacity-50">{busy ? "処理中…" : label}</button>
      {status && <span role={status.error ? "alert" : "status"} className={"ml-3 text-sm " + (status.error ? "text-red-800" : "text-ink")}>{status.text}</span>}
    </div>
  </form>;
}

export function CreativeUpload({ contract, shop, categories }: { contract: string; shop: boolean; categories: { id: string; name: string }[] }) {
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [readingImage, setReadingImage] = useState(false);
  const [imageError, setImageError] = useState("");
  const selection = useRef(0);
  const [mode, setMode] = useState<Creative["mode"]>(shop ? "shop" : "image");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [subcopy, setSubcopy] = useState("");
  const [offer, setOffer] = useState("");
  const [color, setColor] = useState("#fff0f5");
  const [category, setCategory] = useState(categories[0]?.id ?? "");
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);
  async function selectImage(file: File | undefined) {
    const selected = ++selection.current;
    setImage(null);
    setImageError("");
    setReadingImage(Boolean(file));
    if (!file) return;
    try {
      const prepared = await prepareCreativeImage(file);
      if (selected === selection.current) setImage({ file: prepared, url: URL.createObjectURL(prepared) });
    } catch (error) {
      if (selected === selection.current) setImageError(error instanceof Error ? error.message : "画像を読み込めませんでした。");
    } finally {
      if (selected === selection.current) setReadingImage(false);
    }
  }
  const preview: Creative = { id: "upload", mode, name: name || "店舗名", description, subcopy, offer, category: categories.find((item) => item.id === category)?.name ?? null,
    image: image?.url ?? "", alt: "", credit: "", href: "", color };
  return <AdminAdForm action="creative-upload" uploadImage={image?.file ?? null} label="素材を下書きとして登録" className="sm:grid-cols-2">
    <input type="hidden" name="contract" value={contract} />
    <label className="text-sm font-bold">素材形式<select name="mode" value={mode} onChange={(e) => setMode(e.target.value as Creative["mode"])} className={adminField}>
      {shop ? <option value="shop">店舗カード</option> : <><option value="image">完成画像</option><option value="template">テンプレート</option></>}
    </select></label>
    <label className="text-sm font-bold">店舗名<input required name="name" value={name} maxLength={shop ? 20 : 40} onChange={(e) => setName(e.target.value)} className={adminField} /></label>
    {shop && <label className="text-sm font-bold">カテゴリ<select name="category" required value={category} onChange={(e) => setCategory(e.target.value)} className={adminField}>
      {categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
    {mode !== "image" && <label className="text-sm font-bold">{shop ? "紹介文（最大27文字・3行）" : "キャッチコピー"}<input required name="description" maxLength={shop ? shopDescriptionMaxLength : 40} value={description} onChange={(e) => setDescription(e.target.value)} className={adminField} />{shop && <span className="mt-1 block text-xs font-normal text-ink/70">{description.length} / {shopDescriptionMaxLength}文字</span>}</label>}
    {mode === "template" && <><label className="text-sm font-bold">サブコピー<input name="subcopy" maxLength={50} value={subcopy} onChange={(e) => setSubcopy(e.target.value)} className={adminField} /></label>
      <label className="text-sm font-bold">背景色<input type="color" name="color" value={color} onChange={(e) => setColor(e.target.value)} className={adminField} /></label></>}
    {shop && <label className="text-sm font-bold">特典（任意）<input name="offer" maxLength={40} value={offer} onChange={(e) => setOffer(e.target.value)} className={adminField} /></label>}
    <div>
      <label className="text-sm font-bold">画像（{mode === "image" ? "1200×400" : "800×600"}推奨、3MB以下）<input required type="file" accept={creativeImageTypes.join(",")} aria-invalid={Boolean(imageError)} onChange={(e) => void selectImage(e.target.files?.[0])} className={adminField} /></label>
      {readingImage && <p role="status" className="mt-1 text-sm">画像を読み込んでいます…</p>}
      {imageError && <p role="alert" className="mt-1 text-sm text-red-800">{imageError}</p>}
    </div>
    <label className="text-sm font-bold">リンク先URL<input required name="link" type="url" className={adminField} /></label>
    <label className="text-sm font-bold">代替テキスト<input required name="alt" maxLength={100} className={adminField} /></label>
    <label className="text-sm font-bold">画像提供元<input name="credit" maxLength={100} className={adminField} /></label>
    <label className="text-sm font-bold">素材適用開始（任意、ISO 8601）<input name="starts" placeholder="2027-01-01T00:00:00+09:00" className={adminField} /></label>
    <label className="text-sm font-bold">素材適用終了（任意、ISO 8601）<input name="ends" placeholder="2027-02-01T00:00:00+09:00" className={adminField} /></label>
    <label className="flex min-h-11 items-center gap-2 text-sm font-bold sm:col-span-full"><input type="checkbox" name="licensed" />掲載に必要な素材の利用許諾を確認した</label>
    {image && <details className="rounded-xl border border-ink/15 p-2 sm:col-span-full"><summary className="cursor-pointer font-bold">スマートフォン・PCでプレビュー</summary>
      <div className="max-w-[360px]"><SponsorSlot placement={shop ? "home-schedule" : "home-latest"} ads={[preview]} preview /></div>
      <SponsorSlot placement={shop ? "home-schedule" : "home-latest"} ads={[preview]} preview />
    </details>}
  </AdminAdForm>;
}
