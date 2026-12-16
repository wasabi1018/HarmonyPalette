import type { Metadata } from "next";
import { CrowdForecastSettings } from "@/components/admin/crowd-forecast-settings";
export const metadata: Metadata = { title: "混雑予想の設定" };
export default function CrowdForecastSettingsPage() {
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8">
      <p className="mb-2 text-xs font-bold text-pink">混雑予想</p>
      <h1 className="text-2xl font-black text-ink">混雑予想の設定</h1>
      <p className="mb-6 mt-2 text-sm leading-7 text-ink/60">
        設定を下書きに保存し、対象月の予想を確認してから公開できます。
      </p>
      <CrowdForecastSettings />
    </div>
  );
}
