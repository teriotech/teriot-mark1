"use client";

import { useRef, useState } from "react";
import { Building2, CalendarDays, Check, FolderPlus, Loader2, Package, RotateCcw, X } from "lucide-react";
import BomEditor from "./bom_editor";

type Stage = { id: string; label: string };
export type PlanRow = { id: string; start: string; end: string };

// Durasi default (hari kalender). Ubah di sini jika SOP berbeda.
const DEFAULT_DAYS: Record<string, number> = {
  opportunity_crm: 7, presales: 7, inspection: 5, bom_design: 7, quotation_po: 14,
  project_planning: 7, project_running: 30, commissioning: 7, invoicing: 7, payment: 30,
};
const COLORS = ["#2563eb", "#7c3aed", "#db2777", "#ea580c", "#ca8a04", "#16a34a", "#0d9488", "#0891b2", "#4f46e5", "#dc2626"];

const toDate = (v: string) => new Date(`${v}T00:00:00Z`);
const addDays = (v: string, n: number) => new Date(toDate(v).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const daysOf = (r: { start: string; end: string }) => Math.round((toDate(r.end).getTime() - toDate(r.start).getTime()) / 86_400_000) + 1;
export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

/** Timeline berurutan; tanggal yang sudah tersimpan di `saved` dipertahankan. */
export const buildTimeline = (stages: Stage[], from: string, saved: Record<string, any> = {}) => {
  let cursor = from;
  return stages.map(({ id }): PlanRow => {
    const start = saved[id]?.plan_start_date?.slice(0, 10) || cursor;
    const stored = saved[id]?.plan_end_date?.slice(0, 10);
    const end = stored && stored >= start ? stored : addDays(start, (DEFAULT_DAYS[id] ?? 7) - 1);
    cursor = addDays(end, 1);
    return { id, start, end };
  });
};

const field = "w-full rounded-lg border-2 border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-600";

export function TimelineEditor({ stages, rows, onChange }: { stages: Stage[]; rows: PlanRow[]; onChange: (rows: PlanRow[]) => void }) {
  const [shift, setShift] = useState(true);
  const first = rows.map((r) => r.start).sort()[0];
  const last = rows.map((r) => r.end).sort().reverse()[0];
  const total = daysOf({ start: first, end: last });

  const update = (index: number, start: string, end: string) => {
    const next = rows.map((r, i) => (i === index ? { ...r, start, end } : r));
    if (shift) {
      for (let i = index + 1; i < next.length; i++) {
        const length = daysOf(next[i]);
        const from = addDays(next[i - 1].end, 1);
        next[i] = { ...next[i], start: from, end: addDays(from, length - 1) };
      }
    }
    onChange(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-violet-600 px-4 py-3 text-white">
        <p className="text-sm font-black">Total {total} hari, selesai {toDate(last).toLocaleDateString("id-ID", { dateStyle: "medium", timeZone: "UTC" })}</p>
        <div className="flex items-center gap-3 text-xs font-bold">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={shift} onChange={(e) => setShift(e.target.checked)} /> Geser stage berikutnya
          </label>
          <button type="button" onClick={() => onChange(buildTimeline(stages, first))} className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-violet-700">
            <RotateCcw className="h-3.5 w-3.5" /> Default
          </button>
        </div>
      </div>
      {rows.map((row, i) => (
        <div key={row.id} className="rounded-xl border border-slate-200 bg-white p-3" style={{ borderLeft: `6px solid ${COLORS[i % 10]}` }}>
          <div className="grid grid-cols-2 items-center gap-2 md:grid-cols-[1fr_90px_150px_150px]">
            <p className="text-sm font-extrabold" style={{ color: COLORS[i % 10] }}>{i + 1}. {stages[i].label}</p>
            <label className="flex items-center gap-1 text-xs font-bold text-slate-500">
              <input type="number" min={1} max={730} aria-label={`Durasi ${stages[i].label} (hari)`} value={daysOf(row)} className={field}
                onChange={(e) => update(i, row.start, addDays(row.start, Math.min(730, Math.max(1, Number(e.target.value) || 1)) - 1))} />
              hari
            </label>
            <input type="date" aria-label={`Mulai ${stages[i].label}`} value={row.start} className={field}
              onChange={(e) => e.target.value && update(i, e.target.value, addDays(e.target.value, daysOf(row) - 1))} />
            <input type="date" aria-label={`Selesai ${stages[i].label}`} value={row.end} min={row.start} className={field}
              onChange={(e) => e.target.value >= row.start && update(i, row.start, e.target.value)} />
          </div>
          <div className="relative mt-2 h-2 rounded-full bg-slate-100">
            <span className="absolute h-2 rounded-full" style={{ background: COLORS[i % 10], left: `${((daysOf({ start: first, end: row.start }) - 1) / total) * 100}%`, width: `${(daysOf(row) / total) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

const STEPS = [
  { label: "Data project", hint: "Nama dan customer", icon: Building2, bg: "bg-blue-600" },
  { label: "Timeline", hint: "Jadwal tiap stage", icon: CalendarDays, bg: "bg-violet-600" },
  { label: "BOM", hint: "Boleh diisi nanti", icon: Package, bg: "bg-emerald-600" },
];

export default function ProjectWizard({ stages, existingNames, clients, onCreate, onClose, onDone }: {
  stages: Stage[];
  existingNames: string[];
  clients: string[];
  onCreate: (data: { name: string; client: string; rows: PlanRow[]; withBom: boolean }) => Promise<void>;
  onClose: () => void;
  onDone: (name: string) => void;
}) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [client, setClient] = useState("");
  const [rows, setRows] = useState(() => buildTimeline(stages, today()));
  const [withBom, setWithBom] = useState(true);
  const [bomOpen, setBomOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const created = useRef(false);
  const duplicate = existingNames.some((n) => n.trim().toLowerCase() === name.trim().toLowerCase());
  const valid = !!name.trim() && !!client.trim() && !duplicate;

  // Project hanya dibuat sekali, walaupun penyimpanan BOM perlu diulang.
  const ensureProject = async () => {
    if (created.current) return;
    await onCreate({ name: name.trim(), client: client.trim(), rows, withBom });
    created.current = true;
  };

  const close = () => {
    if (busy) return;
    if (created.current) return onDone(name.trim());
    if ((name || client) && !window.confirm("Tutup registrasi? Data belum disimpan.")) return;
    onClose();
  };

  const next = async () => {
    setError("");
    if (step < 2) return setStep(step + 1);
    if (withBom) return setBomOpen(true);
    setBusy(true);
    try {
      await ensureProject();
      onDone(name.trim());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal membuat project");
      setBusy(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm">
        <div role="dialog" aria-modal="true" aria-label="Registrasi project" className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl md:flex-row">
          <nav className="flex shrink-0 gap-2 bg-slate-900 p-3 md:w-60 md:flex-col md:p-4">
            <p className="mb-3 hidden items-center gap-2 text-base font-black text-white md:flex">
              <FolderPlus className="h-5 w-5" /> Project baru
            </p>
            {STEPS.map((s, i) => (
              <button key={s.label} type="button" disabled={i > 0 && !valid} onClick={() => setStep(i)} aria-current={step === i ? "step" : undefined}
                className={`flex flex-1 items-center gap-3 rounded-xl p-2.5 text-left text-white disabled:opacity-40 md:flex-none ${step === i ? s.bg : "hover:bg-white/10"}`}>
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${step === i ? "bg-white/20" : s.bg}`}>
                  {i < step ? <Check className="h-5 w-5" /> : <s.icon className="h-5 w-5" />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-black">{s.label}</span>
                  <span className="hidden text-[11px] text-white/70 md:block">{s.hint}</span>
                </span>
              </button>
            ))}
          </nav>

          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div className="min-w-0">
                <h2 className="text-lg font-black text-slate-950">{STEPS[step].label}</h2>
                <p className="truncate text-xs text-slate-500">{valid ? `${name} untuk ${client}` : "Isi nama project dan customer untuk melanjutkan."}</p>
              </div>
              <button type="button" onClick={close} aria-label="Tutup" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto bg-slate-50 p-5">
              {step === 0 && (
                <div className="space-y-4 rounded-xl border-t-4 border-blue-600 bg-white p-5 shadow-sm">
                  <label className="block text-sm font-bold text-slate-700">
                    Nama project
                    <input autoFocus value={name} disabled={created.current} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Upgrade SCADA Line 2" className={`${field} mt-1`} />
                  </label>
                  {duplicate && <p role="alert" className="text-xs font-bold text-rose-600">Nama ini sudah dipakai. Gunakan nama lain.</p>}
                  <label className="block text-sm font-bold text-slate-700">
                    Customer
                    <input list="wizard-clients" value={client} disabled={created.current} onChange={(e) => setClient(e.target.value)} placeholder="Contoh: PT. Astra Honda Motor" className={`${field} mt-1`} />
                    <datalist id="wizard-clients">{clients.map((c) => <option key={c} value={c} />)}</datalist>
                  </label>
                  <label className="block text-sm font-bold text-slate-700">
                    Tanggal mulai
                    <input type="date" value={rows[0].start} onChange={(e) => e.target.value && setRows(buildTimeline(stages, e.target.value))} className={`${field} mt-1`} />
                    <span className="mt-1 block text-xs font-normal text-slate-500">Mengubah tanggal mulai menyusun ulang timeline ke durasi default.</span>
                  </label>
                </div>
              )}
              {step === 1 && <TimelineEditor stages={stages} rows={rows} onChange={setRows} />}
              {step === 2 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { value: true, title: "Isi BOM sekarang", text: "Editor BOM terbuka. Project dan BOM disimpan bersamaan.", on: "border-emerald-600 bg-emerald-50" },
                    { value: false, title: "Lewati, buat nanti", text: "Project dibuat dulu. BOM bisa ditambah lewat Dokumen, lalu Buat BOM.", on: "border-amber-500 bg-amber-50" },
                  ].map((o) => (
                    <button key={o.title} type="button" aria-pressed={withBom === o.value} onClick={() => setWithBom(o.value)}
                      className={`rounded-2xl border-4 p-5 text-left ${withBom === o.value ? o.on : "border-slate-200 bg-white"}`}>
                      <span className="flex items-center justify-between text-base font-black text-slate-900">{o.title}{withBom === o.value && <Check className="h-5 w-5" />}</span>
                      <span className="mt-1 block text-sm text-slate-600">{o.text}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {error && <p role="alert" className="bg-rose-600 px-5 py-2 text-sm font-bold text-white">{error}</p>}
            <div className="flex justify-between gap-2 border-t border-slate-200 px-5 py-4">
              <button type="button" onClick={step ? () => setStep(step - 1) : close} disabled={busy} className="rounded-lg border-2 border-slate-300 px-4 py-2 text-sm font-bold text-slate-700">
                {step ? "Kembali" : "Batal"}
              </button>
              <button type="button" onClick={next} disabled={!valid || busy} className={`inline-flex items-center gap-2 rounded-lg px-5 py-2 text-sm font-black text-white disabled:opacity-40 ${STEPS[step].bg}`}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {step === 0 ? "Atur timeline" : step === 1 ? "Lanjut ke BOM" : withBom ? "Isi BOM" : "Buat Project"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {bomOpen && (
        <BomEditor projectName={name.trim()} customer={client.trim()} beforeSave={ensureProject}
          onClose={() => setBomOpen(false)} onSaved={() => onDone(name.trim())} />
      )}
    </>
  );
}