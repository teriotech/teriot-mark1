"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

const BTN =
  "px-3 py-1.5 text-xs font-bold font-mono uppercase border border-slate-300 rounded bg-white text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const CSS = `
.rj { --ink: #1e293b; --box: #ffffff; --live: #0f766e; }
.rj .border.shadow-sm.rounded { border-top: 3px solid #475569; border-radius: 2px; }
.rj[data-theme=dark] { --ink: #e2e8f0; --box: #131c2e; --live: #2dd4bf; color-scheme: dark; background-color: #0a0f1a; color: #e2e8f0; }
.rj[data-theme=dark] .bg-white { background-color: #131c2e; }
.rj[data-theme=dark] .bg-slate-50, .rj[data-theme=dark] .hover\\:bg-slate-50:hover, .rj[data-theme=dark] .hover\\:bg-slate-100:hover { background-color: #0f1726; }
.rj[data-theme=dark] .bg-slate-200 { background-color: #334155; }
.rj[data-theme=dark] .text-slate-800, .rj[data-theme=dark] .text-slate-700, .rj[data-theme=dark] .hover\\:text-slate-700:hover { color: #e2e8f0; }
.rj[data-theme=dark] .text-slate-500, .rj[data-theme=dark] .text-slate-400 { color: #94a3b8; }
.rj[data-theme=dark] .text-teal-700, .rj[data-theme=dark] .text-teal-600 { color: #2dd4bf; }
.rj[data-theme=dark] .border-slate-100, .rj[data-theme=dark] .border-slate-200, .rj[data-theme=dark] .border-slate-300, .rj[data-theme=dark] .divide-slate-100 > * { border-color: #27344d; }
.rj[data-theme=dark] .bg-teal-50 { background-color: #0d2f2c; }
.rj[data-theme=dark] .bg-amber-50 { background-color: #33270d; }
.rj[data-theme=dark] .text-amber-700 { color: #fcd34d; }
.rj[data-theme=dark] .border-amber-200 { border-color: #6b5316; }
.rj[data-theme=dark] .bg-emerald-50 { background-color: #0f3326; }
.rj[data-theme=dark] .text-emerald-700 { color: #6ee7b7; }
.rj[data-theme=dark] .border-emerald-300 { border-color: #1f6b4d; }
.rj[data-theme=dark] .bg-rose-50 { background-color: #3b121c; }
.rj[data-theme=dark] .text-rose-700 { color: #fda4af; }
.rj[data-theme=dark] .border-rose-200 { border-color: #7f1d1d; }
`;

/* ------------------------------ Types & Seed Data ------------------------------ */
type Disposition = "SCRAP" | "REWORK" | "HOLD";

type RejectLog = {
  id: string;
  time: string;
  lotNo: string;
  partName: string;
  station: string;
  reason: string;
  qty: number;
  disposition: Disposition;
};

type RejectCause = {
  code: string;
  name: string;
  count: number;
  color: string;
};

type RatePoint = {
  hour: string;
  rate: number;
};

const INITIAL_CAUSES: RejectCause[] = [
  { code: "DIM", name: "Dimension Out of Spec", count: 16, color: "#0d9488" },
  { code: "SRF", name: "Surface Scratch / Dent", count: 11, color: "#f59e0b" },
  { code: "TRQ", name: "Torque / Thread Issue", count: 8, color: "#0284c7" },
  { code: "PNT", name: "Coating / Paint Defect", count: 6, color: "#6366f1" },
  { code: "MAT", name: "Material Porosity / Crack", count: 4, color: "#ec4899" },
];

const INITIAL_TREND: RatePoint[] = [
  { hour: "07:00", rate: 1.4 },
  { hour: "08:00", rate: 1.2 },
  { hour: "09:00", rate: 1.9 },
  { hour: "10:00", rate: 1.5 },
  { hour: "11:00", rate: 1.1 },
  { hour: "12:00", rate: 1.3 },
  { hour: "13:00", rate: 1.7 },
  { hour: "14:00", rate: 1.4 },
];

const INITIAL_LOGS: RejectLog[] = [
  {
    id: "RS-4105",
    time: "14:24:12",
    lotNo: "LOT-2701-A09",
    partName: "Door Outer Panel LH",
    station: "Press · Line 2",
    reason: "Surface Scratch / Dent",
    qty: 3,
    disposition: "REWORK",
  },
  {
    id: "RS-4104",
    time: "14:22:08",
    lotNo: "LOT-2701-A08",
    partName: "Front Hub Knuckle",
    station: "CNC · Stn 04",
    reason: "Dimension Out of Spec",
    qty: 2,
    disposition: "SCRAP",
  },
  {
    id: "RS-4103",
    time: "14:19:41",
    lotNo: "LOT-2701-A08",
    partName: "Suspension Arm FR",
    station: "Weld · Gate 3",
    reason: "Material Porosity / Crack",
    qty: 1,
    disposition: "HOLD",
  },
  {
    id: "RS-4102",
    time: "14:16:29",
    lotNo: "LOT-2701-A07",
    partName: "Brake Caliper Bracket",
    station: "Chassis · Stn 07",
    reason: "Torque / Thread Issue",
    qty: 4,
    disposition: "REWORK",
  },
  {
    id: "RS-4101",
    time: "14:12:55",
    lotNo: "LOT-2701-A06",
    partName: "Side Mirror Cover RH",
    station: "Paint · Booth B",
    reason: "Coating / Paint Defect",
    qty: 2,
    disposition: "SCRAP",
  },
];

const DISP_BADGE: Record<Disposition, string> = {
  SCRAP: "bg-rose-50 border-rose-200 text-rose-700",
  REWORK: "bg-amber-50 border-amber-200 text-amber-700",
  HOLD: "bg-teal-50 border-teal-200 text-teal-700",
};

/* ------------------------------ Semantic AI Markdown ------------------------------ */
const getSemanticTone = (text: string, dark: boolean): string => {
  const lower = text.toLowerCase();
  const isBad = /🔴|\bscrap\b|\bkritis\b|\bcrit\b|\balarm\b|\berror\b|\bgagal\b|\breject tinggi\b|\bmelebihi\b/.test(lower);
  const isWarn = /🟠|\brework\b|\bhold\b|\bwarn\b|\bwarning\b|\bperlu perhatian\b|\bwaspada\b|\brisiko\b/.test(lower);
  const isGood = /🟢|\bnormal\b|\boptimal\b|\bstabil\b|\baman\b|\bok\b|\bbaik\b|\bterkendali\b/.test(lower);

  if (isBad) return dark ? "text-rose-400" : "text-rose-600";
  if (isWarn) return dark ? "text-amber-300" : "text-amber-600";
  if (isGood) return dark ? "text-emerald-400" : "text-emerald-700";
  return "";
};

const aiInline = (text: string, dark: boolean) =>
  text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      const inner = part.slice(2, -2);
      return <strong key={i} className={`font-bold ${getSemanticTone(inner, dark)}`}>{inner}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return <code key={i} className="px-1 py-0.5 rounded bg-slate-500/20 text-[10px]">{part.slice(1, -1)}</code>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });

const renderAiMarkdown = (src: string, dark: boolean) => {
  const lines = src.split("\n");
  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) { i++; continue; }
    if (line.startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const cells = lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      out.push(
        <div key={out.length} className="overflow-x-auto rounded border border-cyan-500/25">
          <table className="w-full text-[11px] border-collapse">
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className={ri === 0 ? "bg-cyan-500/10" : "border-t border-cyan-500/20"}>
                  {r.map((c, ci) =>
                    ri === 0
                      ? <th key={ci} className="text-left font-bold px-2.5 py-1.5">{aiInline(c, dark)}</th>
                      : <td key={ci} className={`px-2.5 py-1.5 ${getSemanticTone(c, dark)}`}>{aiInline(c, dark)}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }
    if (/^[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i++;
      }
      out.push(
        <ul key={out.length} className="space-y-1 list-disc pl-4">
          {items.map((t, k) => <li key={k} className={getSemanticTone(t, dark)}>{aiInline(t, dark)}</li>)}
        </ul>
      );
      continue;
    }
    if (/^#{1,4}\s+/.test(line)) {
      const h = line.replace(/^#{1,4}\s+/, "");
      out.push(<p key={out.length} className={`font-bold uppercase tracking-wider text-[11px] pt-1 ${getSemanticTone(h, dark)}`}>{aiInline(h, dark)}</p>);
      i++;
      continue;
    }
    out.push(<p key={out.length} className={getSemanticTone(line, dark)}>{aiInline(line, dark)}</p>);
    i++;
  }
  return out;
};

/* ------------------------------ Main Page Component ------------------------------ */
export default function RejectSamplePage() {
  const [dark, setDark] = useState(false);
  const [running, setRunning] = useState(true);
  const [mounted, setMounted] = useState(false);
  const [filter, setFilter] = useState<"ALL" | Disposition>("ALL");

  const [sampled, setSampled] = useState(3120);
  const [rejected, setRejected] = useState(45);
  const [scrapQty, setScrapQty] = useState(14);
  const [holdQty, setHoldQty] = useState(9);
  const [causes, setCauses] = useState<RejectCause[]>(INITIAL_CAUSES);
  const [trend, setTrend] = useState<RatePoint[]>(INITIAL_TREND);
  const [logs, setLogs] = useState<RejectLog[]>(INITIAL_LOGS);
  const [updatedAt, setUpdatedAt] = useState("14:24:12");

  // AI Summary state
  const [aiOpen, setAiOpen] = useState(false);
  const [aiExpanded, setAiExpanded] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiReply, setAiReply] = useState("");
  const [aiError, setAiError] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    try {
      const saved = localStorage.getItem("theme") ?? localStorage.getItem("hmi-theme");
      setDark(saved ? saved === "dark" : document.documentElement.classList.contains("dark"));
    } catch {}
    const onThemeEvent = (e: Event) => {
      const next = (e as CustomEvent<{ theme?: "light" | "dark" }>).detail?.theme;
      if (next === "dark" || next === "light") setDark(next === "dark");
    };
    const onStorage = (e: StorageEvent) => {
      if ((e.key === "theme" || e.key === "hmi-theme") && (e.newValue === "dark" || e.newValue === "light")) setDark(e.newValue === "dark");
    };
    window.addEventListener("themechange", onThemeEvent);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("themechange", onThemeEvent);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  useEffect(() => () => abortRef.current?.abort(), []);

  const toggleTheme = () => {
    const next = !dark;
    const mode = next ? "dark" : "light";
    setDark(next);
    try {
      localStorage.setItem("hmi-theme", mode);
      localStorage.setItem("theme", mode);
    } catch {}
    window.dispatchEvent(new CustomEvent("themechange", { detail: { theme: mode } }));
  };

  const tick = useCallback(() => {
    const nowStr = new Date().toLocaleTimeString("id-ID");
    setUpdatedAt(nowStr);
    setSampled((p) => p + Math.floor(Math.random() * 8) + 2);

    if (Math.random() < 0.45) {
      const qty = Math.floor(Math.random() * 2) + 1;
      const idx = Math.floor(Math.random() * INITIAL_CAUSES.length);
      const cause = INITIAL_CAUSES[idx];
      const roll = Math.random();
      const disp: Disposition = roll > 0.72 ? "SCRAP" : roll > 0.45 ? "HOLD" : "REWORK";

      setRejected((p) => p + qty);
      if (disp === "SCRAP") setScrapQty((p) => p + qty);
      if (disp === "HOLD") setHoldQty((p) => p + qty);

      setCauses((prev) => prev.map((c, i) => (i === idx ? { ...c, count: c.count + qty } : c)));

      const parts = [
        { name: "Door Outer Panel LH", stn: "Press · Line 2" },
        { name: "Front Hub Knuckle", stn: "CNC · Stn 04" },
        { name: "Suspension Arm FR", stn: "Weld · Gate 3" },
        { name: "Brake Caliper Bracket", stn: "Chassis · Stn 07" },
      ];
      const part = parts[Math.floor(Math.random() * parts.length)];
      setLogs((prev) => [
        {
          id: `RS-${4106 + Math.floor(Math.random() * 800)}`,
          time: nowStr,
          lotNo: `LOT-2701-A0${Math.floor(Math.random() * 9) + 1}`,
          partName: part.name,
          station: part.stn,
          reason: cause.name,
          qty,
          disposition: disp,
        },
        ...prev.slice(0, 7),
      ]);
    }

    setTrend((prev) =>
      prev.map((pt, i) =>
        i === prev.length - 1
          ? { ...pt, rate: Number(clamp(pt.rate + (Math.random() - 0.48) * 0.2, 0.8, 2.4).toFixed(2)) }
          : pt
      )
    );
  }, []);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(tick, 3500);
    return () => clearInterval(id);
  }, [running, tick]);

  const rejectRate = sampled > 0 ? ((rejected / sampled) * 100).toFixed(2) : "0.00";
  const reworkQty = Math.max(0, rejected - scrapQty - holdQty);
  const estScrapCost = scrapQty * 420_000;

  const filteredLogs = useMemo(
    () => (filter === "ALL" ? logs : logs.filter((l) => l.disposition === filter)),
    [logs, filter]
  );

  const runAiSummary = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setAiLoading(true);
    setAiError("");
    setAiReply("");
    try {
      const snapshot = [
        `Halaman: Reject Sample Analysis (Automotive Line A)`,
        `Total Sampled: ${sampled} unit | Rejected: ${rejected} unit (${rejectRate}%)`,
        `Disposisi: SCRAP ${scrapQty} | REWORK ${reworkQty} | HOLD ${holdQty}`,
        `Estimasi Biaya Scrap: Rp ${estScrapCost.toLocaleString("id-ID")}`,
        `Penyebab Utama: ${causes.map((c) => `${c.code} (${c.name}): ${c.count}`).join(", ")}`,
        `Sampel Terbaru: ${logs.slice(0, 4).map((l) => `${l.id} ${l.partName} [${l.disposition}] - ${l.reason}`).join("; ")}`,
      ].join("\n");

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "appverse",
          mode: "summary",
          pageContext: {
            url: window.location.pathname,
            title: "Reject Sample Analysis",
            content: snapshot,
            headings: ["Reject Rate Trend", "Reject Cause Pareto", "Log Sampel Reject"],
            components: ["KPI Cards", "AreaChart", "BarChart", "Inspection Log Table"],
            data: {
              sampled,
              rejected,
              rejectRate: Number(rejectRate),
              scrapQty,
              reworkQty,
              holdQty,
              estScrapCostIdr: estScrapCost,
              causes,
            },
          },
        }),
        signal: controller.signal,
      });
      const raw = await res.text();
      let json: { reply?: string; error?: string } = {};
      try {
        json = JSON.parse(raw);
      } catch {
        throw new Error(`HTTP ${res.status}: respons server bukan JSON.`);
      }
      if (!res.ok || !json.reply) {
        throw new Error(json.error || `HTTP ${res.status}: gagal membuat ringkasan.`);
      }
      setAiReply(json.reply);
    } catch (e) {
      if (controller.signal.aborted) return;
      setAiError(e instanceof Error ? e.message : "Gagal membuat ringkasan.");
    } finally {
      if (abortRef.current === controller) setAiLoading(false);
    }
  }, [sampled, rejected, rejectRate, scrapQty, reworkQty, holdQty, estScrapCost, causes, logs]);

  const openAiSummary = () => {
    setAiOpen(true);
    runAiSummary();
  };

  const closeAiSummary = () => {
    abortRef.current?.abort();
    setAiLoading(false);
    setAiOpen(false);
    setAiExpanded(false);
  };

  const aiPortal =
    mounted && aiOpen
      ? createPortal(
          <>
            <div
              className="fixed inset-0 z-[9990] bg-slate-950/50 backdrop-blur-[2px]"
              onClick={closeAiSummary}
              aria-hidden="true"
            />
            <div
              className={`fixed z-[9995] ${
                aiExpanded
                  ? "inset-3 sm:inset-6"
                  : "top-16 right-3 left-3 sm:left-auto sm:w-[460px] max-h-[82vh]"
              } flex flex-col border rounded-lg shadow-2xl ${
                dark
                  ? "bg-[#07111f]/98 border-cyan-400/50 text-cyan-50 shadow-[0_0_40px_rgba(34,211,238,0.2)]"
                  : "bg-white border-slate-200 text-slate-800"
              }`}
            >
              <div className={`flex items-center justify-between gap-2 px-5 py-3 border-b ${dark ? "border-cyan-400/25" : "border-slate-200"}`}>
                <div>
                  <h3 className={`text-xs sm:text-sm font-bold uppercase tracking-wider font-mono ${dark ? "text-cyan-300" : "text-teal-700"}`}>
                    AI Summary · Reject Sample {aiExpanded ? "(Full Wide)" : ""}
                  </h3>
                  <p className="text-[10px] font-mono opacity-70">
                    Reject Rate {rejectRate}% · Scrap {scrapQty} · Hold {holdQty} · Update {updatedAt}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAiExpanded((p) => !p)}
                    className={`${BTN} !px-2.5 !py-1`}
                  >
                    {aiExpanded ? "⤡ Compact" : "⤢ Full Wide"}
                  </button>
                  <button
                    type="button"
                    onClick={runAiSummary}
                    disabled={aiLoading}
                    className={`${BTN} !px-2.5 !py-1`}
                    title="Muat ulang"
                  >
                    ↻
                  </button>
                  <button
                    type="button"
                    onClick={closeAiSummary}
                    className={`${BTN} !px-2.5 !py-1`}
                    title="Tutup"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="p-5 overflow-y-auto flex-1 font-mono text-xs leading-relaxed">
                <div className={aiExpanded ? "grid grid-cols-1 lg:grid-cols-12 gap-5" : "space-y-4"}>
                  <div className={aiExpanded ? "lg:col-span-5 space-y-4" : "space-y-3"}>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className={`rounded border px-2 py-1.5 ${dark ? "bg-slate-950/60 border-cyan-400/25" : "bg-slate-50 border-slate-200"}`}>
                        <p className="text-[9px] opacity-70">RATE</p>
                        <p className="font-bold text-sm tabular-nums">{rejectRate}%</p>
                      </div>
                      <div className={`rounded border px-2 py-1.5 ${dark ? "bg-slate-950/60 border-cyan-400/25" : "bg-slate-50 border-slate-200"}`}>
                        <p className="text-[9px] opacity-70">SCRAP</p>
                        <p className={`font-bold text-sm tabular-nums ${dark ? "text-rose-400" : "text-rose-600"}`}>{scrapQty}</p>
                      </div>
                      <div className={`rounded border px-2 py-1.5 ${dark ? "bg-slate-950/60 border-cyan-400/25" : "bg-slate-50 border-slate-200"}`}>
                        <p className="text-[9px] opacity-70">HOLD</p>
                        <p className={`font-bold text-sm tabular-nums ${dark ? "text-teal-300" : "text-teal-700"}`}>{holdQty}</p>
                      </div>
                    </div>

                    <div className={`rounded border p-2.5 ${dark ? "bg-slate-950/60 border-cyan-400/20" : "bg-slate-50 border-slate-200"}`}>
                      <p className={`text-[10px] font-bold uppercase tracking-wider mb-1.5 ${dark ? "text-cyan-300" : "text-teal-700"}`}>
                        Pareto Penyebab Reject
                      </p>
                      <div className={aiExpanded ? "w-full h-[180px]" : "w-full h-[110px]"}>
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={causes} margin={{ top: 4, right: 6, left: -24, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke={dark ? "#164e63" : "#cbd5e1"} vertical={false} />
                            <XAxis dataKey="code" stroke={dark ? "#67e8f9" : "#0f766e"} fontSize={10} fontFamily="monospace" />
                            <YAxis stroke={dark ? "#67e8f9" : "#0f766e"} fontSize={10} fontFamily="monospace" />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: dark ? "#050c18" : "#ffffff",
                                borderColor: dark ? "#155e75" : "#cbd5e1",
                                color: dark ? "#cffafe" : "#0f172a",
                                borderRadius: "4px",
                                fontSize: "10px",
                                fontFamily: "monospace",
                              }}
                              formatter={(v, _n, p) => [
                                `${v ?? 0} unit`,
                                (p?.payload as RejectCause | undefined)?.name ?? "Penyebab",
                              ]}
                            />
                            <Bar dataKey="count" radius={[2, 2, 0, 0]} maxBarSize={42} isAnimationActive={false}>
                              {causes.map((entry) => (
                                <Cell key={entry.code} fill={entry.color} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>

                  <div className={aiExpanded ? `lg:col-span-7 border-t lg:border-t-0 lg:border-l pt-3 lg:pt-0 lg:pl-5 space-y-2.5 ${dark ? "border-cyan-400/25" : "border-slate-200"}` : `border-t pt-3 space-y-2 ${dark ? "border-cyan-400/25" : "border-slate-200"}`}>
                    <p className={`text-[10px] font-bold uppercase tracking-wider ${dark ? "text-cyan-300" : "text-teal-700"}`}>
                      Analisis & Rekomendasi Tindakan
                    </p>
                    {aiLoading && (
                      <div className="space-y-2 animate-pulse" aria-live="polite">
                        <div className={`h-3 rounded w-3/4 ${dark ? "bg-cyan-400/20" : "bg-teal-600/20"}`} />
                        <div className={`h-3 rounded w-full ${dark ? "bg-cyan-400/20" : "bg-teal-600/20"}`} />
                        <div className={`h-3 rounded w-4/5 ${dark ? "bg-cyan-400/20" : "bg-teal-600/20"}`} />
                        <p className="text-[10px] opacity-70">Menganalisis tren sampel reject...</p>
                      </div>
                    )}
                    {!aiLoading && aiError && (
                      <div className="space-y-2">
                        <p className={dark ? "text-rose-400 font-bold" : "text-rose-600 font-bold"}>{aiError}</p>
                        <button
                          type="button"
                          onClick={runAiSummary}
                          className={`border rounded px-2.5 py-1 text-[10px] font-bold ${
                            dark ? "border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/15" : "border-teal-600/40 text-teal-800 hover:bg-teal-600/10"
                          }`}
                        >
                          Coba lagi
                        </button>
                      </div>
                    )}
                    {!aiLoading && !aiError && aiReply && renderAiMarkdown(aiReply, dark)}
                  </div>
                </div>
              </div>
            </div>
          </>,
          document.body
        )
      : null;

  return (
    <div
      data-theme={dark ? "dark" : "light"}
      className="rj min-h-screen bg-slate-50 text-slate-900 font-sans antialiased p-4 md:p-6 flex flex-col gap-6"
    >
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {aiPortal}

      {/* HEADER */}
      <header className="bg-white border border-slate-200 rounded shadow-sm overflow-hidden">
        <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold tracking-wider text-slate-800 uppercase">
              Reject Sample <span className="text-teal-700">Analysis · Line A</span>
            </h1>
            <p className="text-xs font-mono text-slate-500 mt-0.5">
              Sampling QA & Disposisi (Scrap / Rework / Hold) · Update: {updatedAt}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAiSummary}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold font-mono uppercase rounded border transition-colors ${
                aiOpen
                  ? dark
                    ? "bg-cyan-400/25 border-cyan-300 text-cyan-100"
                    : "bg-teal-600 border-teal-700 text-white"
                  : dark
                    ? "bg-cyan-400/15 border-cyan-400/50 text-cyan-200 hover:bg-cyan-400/25"
                    : "bg-teal-50 border-teal-300 text-teal-800 hover:bg-teal-100"
              }`}
            >
              AI Summary
            </button>
            <button
              type="button"
              onClick={() => setRunning(!running)}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold font-mono uppercase rounded border ${
                running ? "bg-emerald-50 border-emerald-300 text-emerald-700" : BTN
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${running ? "bg-emerald-500 animate-pulse" : "bg-slate-400"}`} />
              {running ? "Live" : "Paused"}
            </button>
            <button type="button" onClick={tick} className={BTN}>
              Refresh
            </button>
            <button type="button" onClick={toggleTheme} className={BTN}>
              {dark ? "Tema terang" : "Tema gelap"}
            </button>
          </div>
        </div>
      </header>

      {/* KPI GRID */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: "Reject Rate", val: `${rejectRate}%`, unit: "Target ≤ 1.50%", tone: Number(rejectRate) > 1.5 ? "text-amber-600" : "text-teal-700" },
          { label: "Total Sampled", val: sampled.toLocaleString("id-ID"), unit: "Unit", tone: "text-slate-800" },
          { label: "Total Rejected", val: rejected.toLocaleString("id-ID"), unit: "Unit", tone: "text-rose-600" },
          { label: "Hold / Quarantine", val: holdQty.toLocaleString("id-ID"), unit: "Unit", tone: "text-teal-700" },
          { label: "Est. Scrap Cost", val: `Rp ${(estScrapCost / 1_000_000).toFixed(2)} jt`, unit: `${scrapQty} scrap`, tone: "text-slate-800" },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-slate-200 p-4 rounded shadow-sm">
            <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">
              {k.label}
            </h3>
            <div className="flex items-baseline gap-2">
              <span className={`text-2xl font-bold font-mono tabular-nums ${k.tone}`}>{k.val}</span>
              <span className="text-[10px] text-slate-500 font-mono">{k.unit}</span>
            </div>
          </div>
        ))}
      </div>

      {/* CHARTS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 p-5 rounded shadow-sm">
          <div className="flex justify-between items-center border-b border-slate-100 pb-2 mb-4">
            <h2 className="text-xs font-bold text-teal-700 uppercase tracking-wider font-mono">
              Trend Reject Rate (%) — Per Jam
            </h2>
            <span className="text-[10px] font-mono text-slate-500">Batas: 1.50%</span>
          </div>
          <div className="w-full h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="rjRateGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={dark ? "#22d3ee" : "#0d9488"} stopOpacity={0.35} />
                    <stop offset="95%" stopColor={dark ? "#22d3ee" : "#0d9488"} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={dark ? "#1f2e45" : "#e2e8f0"} />
                <XAxis dataKey="hour" stroke={dark ? "#94a3b8" : "#64748b"} fontSize={10} fontFamily="monospace" />
                <YAxis domain={[0, 3]} stroke={dark ? "#94a3b8" : "#64748b"} fontSize={10} fontFamily="monospace" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: dark ? "#07111f" : "#ffffff",
                    borderColor: dark ? "#155e75" : "#cbd5e1",
                    color: dark ? "#e2e8f0" : "#0f172a",
                    borderRadius: "4px",
                    fontSize: "11px",
                    fontFamily: "monospace",
                  }}
                  formatter={(v) => [`${v ?? 0}%`, "Reject Rate"]}
                />
                <Area
                  type="monotone"
                  dataKey="rate"
                  stroke={dark ? "#22d3ee" : "#0d9488"}
                  strokeWidth={2}
                  fill="url(#rjRateGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-5 rounded shadow-sm">
          <div className="flex justify-between items-center border-b border-slate-100 pb-2 mb-4">
            <h2 className="text-xs font-bold text-teal-700 uppercase tracking-wider font-mono">
              Penyebab Reject Terbanyak (Pareto)
            </h2>
            <span className="text-[10px] font-mono text-slate-500">Shift 1</span>
          </div>
          <div className="w-full h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={causes} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={dark ? "#1f2e45" : "#e2e8f0"} vertical={false} />
                <XAxis dataKey="code" stroke={dark ? "#94a3b8" : "#64748b"} fontSize={10} fontFamily="monospace" />
                <YAxis stroke={dark ? "#94a3b8" : "#64748b"} fontSize={10} fontFamily="monospace" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: dark ? "#07111f" : "#ffffff",
                    borderColor: dark ? "#155e75" : "#cbd5e1",
                    color: dark ? "#e2e8f0" : "#0f172a",
                    borderRadius: "4px",
                    fontSize: "11px",
                    fontFamily: "monospace",
                  }}
                  formatter={(v, _n, p) => [
                    `${v ?? 0} unit`,
                    (p?.payload as RejectCause | undefined)?.name ?? "Penyebab",
                  ]}
                />
                <Bar dataKey="count" radius={[2, 2, 0, 0]} maxBarSize={44} isAnimationActive={false}>
                  {causes.map((entry) => (
                    <Cell key={entry.code} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* REJECT LOG TABLE */}
      <div className="bg-white border border-slate-200 p-5 rounded shadow-sm">
        <div className="flex flex-wrap justify-between items-center gap-3 border-b border-slate-100 pb-3 mb-3">
          <h2 className="text-xs font-bold text-teal-700 uppercase tracking-wider font-mono">
            Log Sampel Reject & Disposisi
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {(["ALL", "SCRAP", "REWORK", "HOLD"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setFilter(s)}
                className={
                  filter === s
                    ? "px-2.5 py-1 text-[10px] font-bold font-mono uppercase rounded bg-teal-700 text-white"
                    : `${BTN} !px-2.5 !py-1 !text-[10px]`
                }
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono border-collapse">
            <thead>
              <tr className="text-slate-500 border-b border-slate-200 text-left">
                <th className="py-2 pr-3">ID / Waktu</th>
                <th className="py-2 pr-3">No. Lot</th>
                <th className="py-2 pr-3">Part / Komponen</th>
                <th className="py-2 pr-3">Pos</th>
                <th className="py-2 pr-3">Alasan Reject</th>
                <th className="py-2 pr-3 text-right">Qty</th>
                <th className="py-2 text-right">Disposisi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.map((row) => (
                <tr key={`${row.id}-${row.time}`} className="hover:bg-slate-50 transition-colors">
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    <span className="font-bold text-slate-800">{row.id}</span>
                    <span className="block text-[10px] text-slate-500">{row.time}</span>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-500 whitespace-nowrap">{row.lotNo}</td>
                  <td className="py-2.5 pr-3 font-bold text-slate-800 whitespace-nowrap">{row.partName}</td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">{row.station}</td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">{row.reason}</td>
                  <td className="py-2.5 pr-3 text-right font-bold tabular-nums whitespace-nowrap">{row.qty}</td>
                  <td className="py-2.5 text-right whitespace-nowrap">
                    <span className={`inline-block px-2 py-0.5 text-[10px] font-bold border rounded ${DISP_BADGE[row.disposition]}`}>
                      {row.disposition}
                    </span>
                  </td>
                </tr>
              ))}
              {filteredLogs.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    Tidak ada sampel dengan disposisi {filter}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
