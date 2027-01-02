"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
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
.qc { --ink: #1e293b; --box: #ffffff; --live: #0f766e; }
.qc .border.shadow-sm.rounded { border-top: 3px solid #475569; border-radius: 2px; }
.qc[data-theme=dark] { --ink: #e2e8f0; --box: #131c2e; --live: #2dd4bf; color-scheme: dark; background-color: #0a0f1a; color: #e2e8f0; }
.qc[data-theme=dark] .bg-white { background-color: #131c2e; }
.qc[data-theme=dark] .bg-slate-50, .qc[data-theme=dark] .hover\\:bg-slate-50:hover, .qc[data-theme=dark] .hover\\:bg-slate-100:hover { background-color: #0f1726; }
.qc[data-theme=dark] .bg-slate-200 { background-color: #334155; }
.qc[data-theme=dark] .text-slate-800, .qc[data-theme=dark] .text-slate-700, .qc[data-theme=dark] .hover\\:text-slate-700:hover { color: #e2e8f0; }
.qc[data-theme=dark] .text-slate-500, .qc[data-theme=dark] .text-slate-400 { color: #94a3b8; }
.qc[data-theme=dark] .text-teal-700, .qc[data-theme=dark] .text-teal-600 { color: #2dd4bf; }
.qc[data-theme=dark] .border-slate-100, .qc[data-theme=dark] .border-slate-200, .qc[data-theme=dark] .border-slate-300, .qc[data-theme=dark] .divide-slate-100 > * { border-color: #27344d; }
.qc[data-theme=dark] .bg-teal-50 { background-color: #0d2f2c; }
.qc[data-theme=dark] .bg-amber-50 { background-color: #33270d; }
.qc[data-theme=dark] .text-amber-700 { color: #fcd34d; }
.qc[data-theme=dark] .border-amber-200 { border-color: #6b5316; }
.qc[data-theme=dark] .bg-emerald-50 { background-color: #0f3326; }
.qc[data-theme=dark] .text-emerald-700 { color: #6ee7b7; }
.qc[data-theme=dark] .border-emerald-300 { border-color: #1f6b4d; }
.qc[data-theme=dark] .bg-rose-50 { background-color: #3b121c; }
.qc[data-theme=dark] .text-rose-700 { color: #fda4af; }
.qc[data-theme=dark] .border-rose-200 { border-color: #7f1d1d; }
`;

type StationStatus = "OK" | "ANDON" | "STOP";

type InspectionLog = {
  id: string;
  time: string;
  vin: string;
  line: string;
  checkItem: string;
  measured: string;
  spec: string;
  result: StationStatus;
};

type DefectCategory = {
  code: string;
  name: string;
  count: number;
  color: string;
};

type YieldPoint = {
  hour: string;
  fpy: number;
  target: number;
};

const INITIAL_DEFECTS: DefectCategory[] = [
  { code: "GAP", name: "Panel Gap & Flush", count: 14, color: "#0d9488" },
  { code: "TRQ", name: "Bolt Torque Spec", count: 9, color: "#0284c7" },
  { code: "PNT", name: "Paint Orange Peel", count: 7, color: "#f59e0b" },
  { code: "WLD", name: "Spot Weld Spatter", count: 5, color: "#6366f1" },
  { code: "ELC", name: "Harness Connector", count: 3, color: "#ec4899" },
];

const INITIAL_YIELD: YieldPoint[] = [
  { hour: "07:00", fpy: 98.2, target: 98.0 },
  { hour: "08:00", fpy: 98.6, target: 98.0 },
  { hour: "09:00", fpy: 97.9, target: 98.0 },
  { hour: "10:00", fpy: 98.4, target: 98.0 },
  { hour: "11:00", fpy: 98.8, target: 98.0 },
  { hour: "12:00", fpy: 98.5, target: 98.0 },
  { hour: "13:00", fpy: 98.1, target: 98.0 },
  { hour: "14:00", fpy: 98.7, target: 98.0 },
];

const INITIAL_LOGS: InspectionLog[] = [
  {
    id: "QC-9041",
    time: "14:22:10",
    vin: "MHF-01-2027-04812",
    line: "Body Weld · Gate 1",
    checkItem: "Spot Weld Pitch",
    measured: "42.1 mm",
    spec: "40–45 mm",
    result: "OK",
  },
  {
    id: "QC-9040",
    time: "14:21:44",
    vin: "MHF-01-2027-04811",
    line: "Paint Shop · Booth B",
    checkItem: "Film Thickness (Clear)",
    measured: "44.2 µm",
    spec: "40–55 µm",
    result: "OK",
  },
  {
    id: "QC-9039",
    time: "14:20:58",
    vin: "MHF-01-2027-04810",
    line: "Chassis · Stn 07",
    checkItem: "Front Hub Nut Torque",
    measured: "212 Nm",
    spec: "215 ± 5 Nm",
    result: "ANDON",
  },
  {
    id: "QC-9038",
    time: "14:19:31",
    vin: "MHF-01-2027-04809",
    line: "Trim · Door LH",
    checkItem: "Panel Gap & Flush",
    measured: "4.6 mm",
    spec: "3.0–4.0 mm",
    result: "STOP",
  },
  {
    id: "QC-9037",
    time: "14:18:15",
    vin: "MHF-01-2027-04808",
    line: "Final Assy · EOL",
    checkItem: "ADAS Camera Calibration",
    measured: "0.08°",
    spec: "≤ 0.15°",
    result: "OK",
  },
];

const STATUS_BADGE: Record<StationStatus, string> = {
  OK: "bg-emerald-50 border-emerald-300 text-emerald-700",
  ANDON: "bg-amber-50 border-amber-200 text-amber-700",
  STOP: "bg-rose-50 border-rose-200 text-rose-700",
};

export default function QualityControlPage() {
  const [dark, setDark] = useState(false);
  const [running, setRunning] = useState(true);
  const [filter, setFilter] = useState<"ALL" | StationStatus>("ALL");

  const [inspected, setInspected] = useState(1248);
  const [ngCount, setNgCount] = useState(18);
  const [reworkCount, setReworkCount] = useState(20);
  const [defects, setDefects] = useState<DefectCategory[]>(INITIAL_DEFECTS);
  const [yieldTrend, setYieldTrend] = useState<YieldPoint[]>(INITIAL_YIELD);
  const [logs, setLogs] = useState<InspectionLog[]>(INITIAL_LOGS);
  const [updatedAt, setUpdatedAt] = useState("14:22:10");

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

    const addInsp = Math.floor(Math.random() * 3) + 1;
    const isDefect = Math.random() < 0.25;

    setInspected((p) => p + addInsp);
    if (isDefect) {
      setNgCount((p) => p + 1);
      setDefects((prev) => {
        const idx = Math.floor(Math.random() * prev.length);
        return prev.map((d, i) => (i === idx ? { ...d, count: d.count + 1 } : d));
      });
    } else if (Math.random() < 0.15) {
      setReworkCount((p) => p + 1);
    }

    setYieldTrend((prev) =>
      prev.map((pt, i) =>
        i === prev.length - 1
          ? { ...pt, fpy: Number(clamp(pt.fpy + (Math.random() - 0.48) * 0.25, 96.8, 99.6).toFixed(2)) }
          : pt
      )
    );

    const lines = [
      { line: "Body Weld · Gate 1", item: "Spot Weld Pitch", spec: "40–45 mm", val: `${(40 + Math.random() * 5).toFixed(1)} mm` },
      { line: "Paint Shop · Booth B", item: "Film Thickness", spec: "40–55 µm", val: `${(42 + Math.random() * 11).toFixed(1)} µm` },
      { line: "Chassis · Stn 07", item: "Wheel Nut Torque", spec: "103 ± 5 Nm", val: `${(99 + Math.random() * 8).toFixed(0)} Nm` },
      { line: "Final Assy · EOL", item: "Headlamp Aim", spec: "≤ 0.20°", val: `${(0.04 + Math.random() * 0.15).toFixed(2)}°` },
    ];
    const pick = lines[Math.floor(Math.random() * lines.length)];
    const rRoll = Math.random();
    const result: StationStatus = rRoll > 0.92 ? "STOP" : rRoll > 0.8 ? "ANDON" : "OK";

    setLogs((prev) => [
      {
        id: `QC-${9042 + Math.floor(Math.random() * 900)}`,
        time: nowStr,
        vin: `MHF-01-2027-0${4813 + Math.floor(Math.random() * 80)}`,
        line: pick.line,
        checkItem: pick.item,
        measured: pick.val,
        spec: pick.spec,
        result,
      },
      ...prev.slice(0, 7),
    ]);
  }, []);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(tick, 3500);
    return () => clearInterval(id);
  }, [running, tick]);

  const okUnits = inspected - ngCount;
  const fpyPct = inspected > 0 ? ((okUnits / inspected) * 100).toFixed(2) : "100.00";
  const ppm = inspected > 0 ? Math.round((ngCount / inspected) * 1_000_000) : 0;

  const filteredLogs = useMemo(
    () => (filter === "ALL" ? logs : logs.filter((l) => l.result === filter)),
    [logs, filter]
  );

  return (
    <div
      data-theme={dark ? "dark" : "light"}
      className="qc min-h-screen bg-slate-50 text-slate-900 font-sans antialiased p-4 md:p-6 flex flex-col gap-6"
    >
      <style dangerouslySetInnerHTML={{ __html: CSS }} />

      {/* HEADER */}
      <header className="bg-white border border-slate-200 rounded shadow-sm overflow-hidden">
        <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold tracking-wider text-slate-800 uppercase">
              Quality Control <span className="text-teal-700">Line A · Automotive</span>
            </h1>
            <p className="text-xs font-mono text-slate-500 mt-0.5">
              Plant 1 (Karawang) · Shift 1 · Standar Jidoka & Andon · Update: {updatedAt}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
          { label: "First Pass Yield (FPY)", val: `${fpyPct}%`, unit: "Target ≥ 98.0%", tone: "text-teal-700" },
          { label: "Defect Rate", val: ppm.toLocaleString("id-ID"), unit: "PPM", tone: ppm > 15000 ? "text-amber-600" : "text-slate-800" },
          { label: "Total Inspected", val: inspected.toLocaleString("id-ID"), unit: "Unit", tone: "text-slate-800" },
          { label: "OK (Direct Pass)", val: okUnits.toLocaleString("id-ID"), unit: "Unit", tone: "text-emerald-700" },
          { label: "NG / Rework", val: `${ngCount} / ${reworkCount}`, unit: "Unit", tone: ngCount > 20 ? "text-rose-600" : "text-slate-800" },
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
        {/* FPY Trend */}
        <div className="bg-white border border-slate-200 p-5 rounded shadow-sm">
          <div className="flex justify-between items-center border-b border-slate-100 pb-2 mb-4">
            <h2 className="text-xs font-bold text-teal-700 uppercase tracking-wider font-mono">
              Trend First Pass Yield (%) — Per Jam
            </h2>
            <span className="text-[10px] font-mono text-slate-500">Target: 98.0%</span>
          </div>
          <div className="w-full h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={yieldTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="qcFpyGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={dark ? "#22d3ee" : "#0d9488"} stopOpacity={0.35} />
                    <stop offset="95%" stopColor={dark ? "#22d3ee" : "#0d9488"} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={dark ? "#1f2e45" : "#e2e8f0"} />
                <XAxis dataKey="hour" stroke={dark ? "#94a3b8" : "#64748b"} fontSize={10} fontFamily="monospace" />
                <YAxis domain={[96, 100]} stroke={dark ? "#94a3b8" : "#64748b"} fontSize={10} fontFamily="monospace" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: dark ? "#07111f" : "#ffffff",
                    borderColor: dark ? "#155e75" : "#cbd5e1",
                    color: dark ? "#e2e8f0" : "#0f172a",
                    borderRadius: "4px",
                    fontSize: "11px",
                    fontFamily: "monospace",
                  }}
                  formatter={(v) => [`${v ?? 0}%`, "FPY"]}

                />
                <Area
                  type="monotone"
                  dataKey="fpy"
                  stroke={dark ? "#22d3ee" : "#0d9488"}
                  strokeWidth={2}
                  fill="url(#qcFpyGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Defect Pareto */}
        <div className="bg-white border border-slate-200 p-5 rounded shadow-sm">
          <div className="flex justify-between items-center border-b border-slate-100 pb-2 mb-4">
            <h2 className="text-xs font-bold text-teal-700 uppercase tracking-wider font-mono">
              Distribusi Defect per Kategori (Pareto)
            </h2>
            <span className="text-[10px] font-mono text-slate-500">Shift 1</span>
          </div>
          <div className="w-full h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={defects} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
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
  `${v ?? 0} kasus`,
  (p?.payload as DefectCategory | undefined)?.name ?? "Defect",
]}

                />
                <Bar dataKey="count" radius={[2, 2, 0, 0]} maxBarSize={44} isAnimationActive={false}>
                  {defects.map((entry) => (
                    <Cell key={entry.code} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* INSPECTION LOG TABLE */}
      <div className="bg-white border border-slate-200 p-5 rounded shadow-sm">
        <div className="flex flex-wrap justify-between items-center gap-3 border-b border-slate-100 pb-3 mb-3">
          <h2 className="text-xs font-bold text-teal-700 uppercase tracking-wider font-mono">
            Log Inspeksi Lini Produksi (Terbaru)
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {(["ALL", "OK", "ANDON", "STOP"] as const).map((s) => (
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
                <th className="py-2 pr-3">Waktu</th>
                <th className="py-2 pr-3">No. VIN / Body</th>
                <th className="py-2 pr-3">Pos Inspeksi</th>
                <th className="py-2 pr-3">Item Cek</th>
                <th className="py-2 pr-3 text-right">Ukur</th>
                <th className="py-2 pr-3 text-right">Standar</th>
                <th className="py-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.map((row) => (
                <tr key={`${row.id}-${row.time}`} className="hover:bg-slate-50 transition-colors">
                  <td className="py-2.5 pr-3 text-slate-500 whitespace-nowrap">{row.time}</td>
                  <td className="py-2.5 pr-3 font-bold text-slate-800 whitespace-nowrap">{row.vin}</td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">{row.line}</td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">{row.checkItem}</td>
                  <td className="py-2.5 pr-3 text-right font-bold tabular-nums whitespace-nowrap">{row.measured}</td>
                  <td className="py-2.5 pr-3 text-right text-slate-500 tabular-nums whitespace-nowrap">{row.spec}</td>
                  <td className="py-2.5 text-right whitespace-nowrap">
                    <span className={`inline-block px-2 py-0.5 text-[10px] font-bold border rounded ${STATUS_BADGE[row.result]}`}>
                      {row.result}
                    </span>
                  </td>
                </tr>
              ))}
              {filteredLogs.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    Tidak ada log dengan status {filter}.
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
