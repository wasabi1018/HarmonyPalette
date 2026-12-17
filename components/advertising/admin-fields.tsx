import type { ReactNode } from "react";
const adminField = "mt-1 min-h-10 w-full min-w-0 rounded-lg border border-ink/20 bg-white px-2.5 py-2 text-sm text-ink";

export function TextField({ name, label, value, type = "text", required, max, min, placeholder }: {
  name: string; label: string; value?: string | number | null; type?: string; required?: boolean; max?: number; min?: number; placeholder?: string;
}) {
  const numeric = type === "number";
  return <label className="min-w-0 text-sm font-bold">{label}<input name={name} type={type} defaultValue={value ?? ""} required={required}
    maxLength={numeric ? undefined : max} min={min} max={numeric ? max : undefined} placeholder={placeholder} className={adminField} /></label>;
}
export function LargeField({ name, label, value, max, rows = 3 }: { name: string; label: string; value?: string | null; max?: number; rows?: number }) {
  return <label className="min-w-0 text-sm font-bold sm:col-span-full">{label}<textarea name={name} defaultValue={value ?? ""} maxLength={max} rows={rows} className={adminField} /></label>;
}
export function Flag({ name, label, value }: { name: string; label: string; value?: boolean }) {
  return <label className="flex min-h-11 items-center gap-2 text-sm font-bold"><input name={name} type="checkbox" defaultChecked={value} />{label}</label>;
}
export function SelectField({ name, label, value, options, empty, required }: {
  name: string; label: string; value?: string | number | null; options: readonly (readonly [string | number, string])[]; empty?: string; required?: boolean;
}) {
  return <label className="min-w-0 text-sm font-bold">{label}<select name={name} defaultValue={value ?? ""} required={required} className={adminField}>
    {empty && <option value="">{empty}</option>}{options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
  </select></label>;
}
export function Panel({ title, children, open = false }: { title: string; children: ReactNode; open?: boolean }) {
  return <details open={open || undefined} className="min-w-0 rounded-2xl border border-pink/15 bg-white px-4 py-3">
    <summary className="cursor-pointer break-words py-1 text-sm font-black text-ink">{title}</summary><div className="mt-3 space-y-3">{children}</div>
  </details>;
}
