"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

/* ============================================================================
 * TYPES
 * ========================================================================== */
type Status = "running" | "idle" | "down" | "maintenance";
type AlertType = "error" | "warning" | "success" | "info";

interface Machine {
  id: string;
  line: string;
  status: Status;
  uph: number; // ideal units / hour
  baseTemp: number;
  limit: number; // temperature alarm limit (°C)
  temp: number;
  basePressure: number;
  pressure: number;
  perf: number; // 0..1 speed / performance factor
  defect: number; // base defect rate
  kw: number; // rated power
  wear: number; // 0..100 (>= 80 → maintenance due)
  output: number;
  reject: number;
}

interface LineDef {
  code: string;
  name: string;
  count: number;
  uph: [number, number];
  temp: number;
  margin: number;
  pressure: number;
  kw: [number, number];
}

interface AlertItem {
  id: number;
  time: string;
  msg: string;
  type: AlertType;
}

interface Sim {
  machines: Machine[];
  history: number[]; // units produced per tick (≈ pcs / minute)
  alerts: AlertItem[];
  nextAlertId: number;
  tick: number;
}

interface LineStat {
  def: LineDef;
  total: number;
  running: number;
  output: number;
  reject: number;
  plan: number;
  avgTemp: number;
}

interface Metrics {
  total: number;
  running: number;
  idle: number;
  down: number;
  maint: number;
  output: number;
  reject: number;
  quality: number;
  plan: number;
  planPct: number;
  avgPerf: number;
  availability: number;
  oee: number;
  energy: number;
  pending: number;
  lines: LineStat[];
  anomalies: Machine[];
}

interface AiState {
  open: boolean;
  loading: boolean;
  text: string;
  source: "ai" | "fallback" | null;
  note: string;
  stamp: string;
  chips: { label: string; value: string }[];
}

/* ============================================================================
 * CONSTANTS
 * ========================================================================== */
const TICK_MS = 2000; // 1 tick = 1 menit produksi (disimulasikan)
const HISTORY_LEN = 40;
const PLAN_HOURS = 19.8; // jam produktif per hari (3 shift × efisiensi)
const QUALITY_TARGET = 95;
const AI_MODEL = "glm-5.3-flash"; // model yang dikirim ke /api/chat

const LINES: LineDef[] = [
  { code: "INJ-A", name: "Injection Molding A", count: 10, uph: [90, 140], temp: 205, margin: 30, pressure: 110, kw: [45, 70] },
  { code: "INJ-B", name: "Injection Molding B", count: 8, uph: [80, 130], temp: 200, margin: 30, pressure: 105, kw: [40, 65] },
  { code: "PRS", name: "Press Shop", count: 10, uph: [120, 220], temp: 52, margin: 18, pressure: 210, kw: [60, 110] },
  { code: "ASM", name: "Assembly Line", count: 10, uph: [60, 110], temp: 38, margin: 17, pressure: 6, kw: [8, 15] },
  { code: "PKG", name: "Packing & OQC", count: 7, uph: [150, 260], temp: 34, margin: 16, pressure: 6, kw: [6, 12] },
];
const LINE_MAP: Record<string, LineDef> = Object.fromEntries(LINES.map((l) => [l.code, l]));

const FAULTS = [
  "hydraulic pressure drop",
  "servo drive fault",
  "material feed jam",
  "mold clamp error",
  "sensor communication lost",
];

const THIS_WEEK_RATIO = [0.97, 1.02, 0.94, 1.01, 0.89, 0.96]; // 6 hari sebelum hari ini
const LAST_WEEK_RATIO = [0.93, 0.99, 1.03, 0.97, 0.91, 0.95, 0.98];

const STATUS_STYLE: Record<Status, string> = {
  running: "bg-teal-50 border-teal-300 text-teal-800 hover:border-teal-500",
  idle: "bg-slate-100 border-slate-300 text-slate-500 hover:border-slate-400",
  down: "bg-rose-50 border-rose-400 text-rose-700 hover:border-rose-600",
  maintenance: "bg-amber-50 border-amber-300 text-amber-700 hover:border-amber-500",
};
const STATUS_LABEL: Record<Status, string> = {
  running: "RUNNING",
  idle: "IDLE",
  down: "DOWN",
  maintenance: "MAINTENANCE",
};

/* ============================================================================
 * HELPERS
 * ========================================================================== */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
const randomRound = (x: number) => {
  const f = Math.floor(x);
  return f + (Math.random() < x - f ? 1 : 0);
};
const n0 = (n: number) => Math.round(n).toLocaleString("en-US");
const p1 = (ratio: number) => (ratio * 100).toFixed(1);
const timeStamp = () => new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });

const restTemp = (m: Pick<Machine, "status" | "baseTemp">) =>
  m.status === "idle" ? Math.max(30, m.baseTemp * 0.8) : m.status === "down" ? Math.max(30, m.baseTemp * 0.5) : 30;

const machineLabel = (m: Machine) => `${LINE_MAP[m.line].name} #${m.id.split("-").pop()}`;
const isHot = (m: Machine) => m.status === "running" && m.temp > m.limit;

/* ============================================================================
 * SIMULATION ENGINE (IoT telemetry)
 * ========================================================================== */
function createInitialSim(): Sim {
  const rnd = mulberry32(20261213);
  const between = (a: number, b: number) => a + rnd() * (b - a);

  const DOWN = new Set([14]);
  const MAINT = new Set([7, 33]);
  const IDLE = new Set([21, 27, 40]);
  const HIGH_WEAR = new Set([3, 19, 29, 36]);

  const machines: Machine[] = [];
  let idx = 0;
  for (const L of LINES) {
    for (let n = 1; n <= L.count; n++) {
      idx++;
      const status: Status = DOWN.has(idx) ? "down" : MAINT.has(idx) ? "maintenance" : IDLE.has(idx) ? "idle" : "running";
      const uph = Math.round(between(L.uph[0], L.uph[1]));
      const baseTemp = L.temp + between(-L.margin * 0.08, L.margin * 0.08);
      const m: Machine = {
        id: `${L.code}-${String(n).padStart(2, "0")}`,
        line: L.code,
        status,
        uph,
        baseTemp,
        limit: Math.round(L.temp + L.margin),
        temp: 0,
        basePressure: L.pressure * between(0.95, 1.05),
        pressure: 0,
        perf: between(0.9, 0.98),
        defect: between(0.008, 0.022),
        kw: Math.round(between(L.kw[0], L.kw[1])),
        wear: HIGH_WEAR.has(idx) ? between(82, 90) : between(8, 72),
        output: 0,
        reject: 0,
      };
      m.temp = status === "running" ? baseTemp + between(-1, 1) * L.margin * 0.03 : restTemp(m);
      m.pressure = status === "running" ? m.basePressure : status === "idle" ? m.basePressure * 0.2 : 0;
      const hours = status === "running" ? between(9.5, 11.5) : between(6, 9);
      m.output = Math.round(uph * hours * between(0.8, 0.95));
      m.reject = Math.round(m.output * m.defect * between(0.8, 1.2));
      machines.push(m);
    }
  }

  const nominal = machines.filter((m) => m.status === "running").reduce((s, m) => s + (m.uph * 0.95) / 60, 0);
  const history = Array.from({ length: HISTORY_LEN }, () => Math.round(nominal + between(-7, 7)));

  const alerts: AlertItem[] = [
    { id: 5, time: "10:24 AM", msg: "Injection Molding B #04 unplanned stop: hydraulic pressure drop", type: "error" },
    { id: 4, time: "09:15 AM", msg: "Maintenance completed on Press Shop #02", type: "success" },
    { id: 3, time: "08:00 AM", msg: "Shift 1 started successfully", type: "info" },
    { id: 2, time: "07:45 AM", msg: "OQC reject sample detected on Assembly Line", type: "warning" },
    { id: 1, time: "Yesterday", msg: "System backup completed", type: "info" },
  ];

  return { machines, history, alerts, nextAlertId: 6, tick: 0 };
}

/** Satu langkah simulasi (= 1 menit produksi). Murni terhadap `prev`, random hanya dari Math.random. */
function step(prev: Sim): Sim {
  const stamp = timeStamp();
  const fresh: AlertItem[] = [];
  let nextId = prev.nextAlertId;
  const notify = (type: AlertType, msg: string) => {
    fresh.push({ id: nextId++, time: stamp, msg, type });
  };
  let produced = 0;

  const machines = prev.machines.map((m) => {
    const n: Machine = { ...m };
    const label = machineLabel(m);
    const margin = m.limit - m.baseTemp;

    // 1) transisi status
    if (m.status === "running") {
      if (m.temp > m.limit + 8 && Math.random() < 0.18) {
        n.status = "down";
        notify("error", `${label} auto-stop: overheat protection (${Math.round(m.temp)}°C)`);
      } else if (Math.random() < 0.0012) {
        n.status = "down";
        notify("error", `${label} unplanned stop: ${pick(FAULTS)}`);
      } else if (m.wear >= 94) {
        n.status = "maintenance";
        notify("warning", `${label} entered scheduled maintenance (wear ${Math.round(m.wear)}%)`);
      } else if (Math.random() < 0.002) {
        n.status = "idle";
        notify("info", `${label} on standby: waiting for material`);
      }
    } else if (m.status === "down") {
      if (Math.random() < 0.03) {
        n.status = "running";
        notify("success", `${label} restarted after repair`);
      }
    } else if (m.status === "maintenance") {
      if (Math.random() < 0.025) {
        n.status = "running";
        n.wear = 4 + Math.random() * 6;
        notify("success", `Maintenance completed on ${label}`);
      }
    } else if (m.status === "idle") {
      if (Math.random() < 0.05) n.status = "running";
    }

    // 2) suhu
    const running = n.status === "running";
    const target = running ? m.baseTemp : restTemp(n);
    let temp = m.temp + (target - m.temp) * 0.1 + (Math.random() - 0.5) * margin * 0.05;
    if (running && Math.random() < 0.002) temp = m.limit + margin * (0.1 + Math.random() * 0.5);
    n.temp = temp;
    if (running && m.temp <= m.limit && temp > m.limit) {
      notify("error", `${label} temperature high (${Math.round(temp)}°C > ${m.limit}°C)`);
    }

    // 3) produksi & tekanan
    if (running) {
      const hot = temp > m.limit;
      n.perf = clamp(m.perf + ((hot ? 0.7 : 0.95) - m.perf) * 0.25 + (Math.random() - 0.5) * 0.03, 0.55, 1.02);
      const units = randomRound((m.uph / 60) * n.perf);
      const defectRate = m.defect * (hot ? 3 : 1) * (m.wear > 85 ? 1.4 : 1);
      const rej = Math.min(units, randomRound(units * defectRate));
      n.output = m.output + units;
      n.reject = m.reject + rej;
      produced += units;
      n.wear = Math.min(100, m.wear + 0.012 + (hot ? 0.2 : 0));
      n.pressure = m.basePressure * (1 + (Math.random() - 0.5) * 0.06) * (hot ? 0.92 : 1);
    } else {
      n.pressure = n.status === "idle" ? m.basePressure * 0.2 : 0;
    }
    return n;
  });

  // OQC reject sample acak
  if (Math.random() < 0.025) {
    const L = pick(LINES);
    const idxs = machines.map((m, i) => (m.line === L.code && m.status === "running" ? i : -1)).filter((i) => i >= 0);
    if (idxs.length) {
      const i = pick(idxs);
      const extra = 3 + Math.floor(Math.random() * 7);
      machines[i] = { ...machines[i], reject: machines[i].reject + extra };
      notify("warning", `OQC reject sample detected on ${L.name} (+${extra} NG)`);
    }
  }

  return {
    machines,
    history: [...prev.history.slice(-(HISTORY_LEN - 1)), produced],
    alerts: [...fresh.reverse(), ...prev.alerts].slice(0, 40),
    nextAlertId: nextId,
    tick: prev.tick + 1,
  };
}

function severity(m: Machine): number {
  if (m.status === "down") return 5;
  if (isHot(m)) return 4;
  if (m.status === "maintenance") return 3;
  if (m.status === "idle") return 2;
  if (m.status === "running" && m.wear >= 80) return 1;
  return 0;
}

function computeMetrics(machines: Machine[]): Metrics {
  const total = machines.length;
  const by = (s: Status) => machines.filter((m) => m.status === s);
  const running = by("running");
  const idle = by("idle").length;
  const down = by("down").length;
  const maint = by("maintenance").length;

  const output = machines.reduce((s, m) => s + m.output, 0);
  const reject = machines.reduce((s, m) => s + m.reject, 0);
  const quality = output > 0 ? 1 - reject / output : 1;
  const plan = machines.reduce((s, m) => s + m.uph * PLAN_HOURS, 0);
  const avgPerf = running.length ? running.reduce((s, m) => s + m.perf, 0) / running.length : 0;
  const availability = total - maint > 0 ? running.length / (total - maint) : 0;
  const oee = availability * avgPerf * quality;

  const energy = machines.reduce((s, m) => {
    if (m.status === "running") return s + m.kw * (0.7 + 0.3 * m.perf);
    if (m.status === "idle") return s + m.kw * 0.25;
    return s + m.kw * 0.03;
  }, 0);

  const pending = machines.filter((m) => m.wear >= 80 && m.status !== "maintenance").length;

  const lines: LineStat[] = LINES.map((def) => {
    const ms = machines.filter((m) => m.line === def.code);
    const run = ms.filter((m) => m.status === "running");
    return {
      def,
      total: ms.length,
      running: run.length,
      output: ms.reduce((s, m) => s + m.output, 0),
      reject: ms.reduce((s, m) => s + m.reject, 0),
      plan: ms.reduce((s, m) => s + m.uph * PLAN_HOURS, 0),
      avgTemp: run.length ? run.reduce((s, m) => s + m.temp, 0) / run.length : 0,
    };
  });

  const anomalies = machines
    .filter((m) => severity(m) > 0)
    .sort((a, b) => severity(b) - severity(a));

  return {
    total,
    running: running.length,
    idle,
    down,
    maint,
    output,
    reject,
    quality,
    plan,
    planPct: plan > 0 ? output / plan : 0,
    avgPerf,
    availability,
    oee,
    energy,
    pending,
    lines,
    anomalies,
  };
}

function describeAnomaly(m: Machine): string {
  const state = isHot(m) ? "OVERHEAT" : STATUS_LABEL[m.status];
  return `${m.id} (${machineLabel(m)}): ${state}, suhu ${Math.round(m.temp)}/${m.limit}°C, tekanan ${Math.round(m.pressure)} bar, wear ${Math.round(m.wear)}%`;
}

/** Snapshot teks ringkas (<4000 karakter) yang dikirim sebagai pageContext.content ke /api/chat */
function buildSnapshot(sim: Sim, mt: Metrics, stamp: string): string {
  const lastRate = sim.history[sim.history.length - 1] ?? 0;
  const nominal = sim.machines.reduce((s, m) => s + (m.uph * 0.9) / 60, 0);
  const lines = [
    `SNAPSHOT TELEMETRI IoT PABRIK (simulasi, ${stamp}, ${mt.total} mesin, ${LINES.length} line)`,
    `KPI: Output hari ini ${n0(mt.output)} pcs = ${p1(mt.planPct)}% dari plan harian ${n0(mt.plan)} pcs | Mesin RUN ${mt.running}/${mt.total} (idle ${mt.idle}, down ${mt.down}, maintenance ${mt.maint}) | Quality OQC ${p1(mt.quality)}% (target ${QUALITY_TARGET}%, NG ${n0(mt.reject)} pcs) | OEE ${p1(mt.oee)}% (Availability ${p1(mt.availability)}%, Performance ${p1(mt.avgPerf)}%, Quality ${p1(mt.quality)}%) | Energi ${n0(mt.energy)} kW | Pending maintenance ${mt.pending} mesin | Throughput ${n0(lastRate)} pcs/menit (target ${n0(nominal)})`,
    `LINE:`,
    ...mt.lines.map(
      (l) =>
        `- ${l.def.code} ${l.def.name}: run ${l.running}/${l.total}, output ${n0(l.output)}/${n0(l.plan)} (${p1(l.output / l.plan)}%), NG ${l.output ? p1(l.reject / l.output) : "0.0"}%, suhu rata-rata ${Math.round(l.avgTemp)}°C`
    ),
    `ANOMALI MESIN (${mt.anomalies.length}):`,
    ...(mt.anomalies.length ? mt.anomalies.slice(0, 12).map((m) => `- ${describeAnomaly(m)}`) : ["- tidak ada"]),
    `ALERT TERBARU:`,
    ...sim.alerts.slice(0, 8).map((a) => `- [${a.time}] ${a.type}: ${a.msg}`),
  ];
  return lines.join("\n").slice(0, 3900);
}

/** Key point lokal (format sama dengan output AI) bila /api/chat tidak tersedia */
function buildLocalSummary(mt: Metrics): string {
  const hot = mt.anomalies.filter(isHot);
  const downs = mt.anomalies.filter((m) => m.status === "down");
  const wearing = mt.anomalies.filter((m) => m.status === "running" && !isHot(m) && m.wear >= 80);
  const slowest = [...mt.lines].sort((a, b) => a.output / a.plan - b.output / b.plan)[0];

  const critical = mt.quality * 100 < QUALITY_TARGET || mt.down >= 3 || hot.length >= 2;
  const status = critical ? "KRITIS, ada indikator di bawah ambang aman" : mt.anomalies.length ? "TERKENDALI, ada anomali yang dipantau" : "NORMAL, semua line sesuai rencana";

  const problems = mt.anomalies
    .filter((m) => severity(m) >= 3)
    .slice(0, 4)
    .map((m) => `${m.id} (${isHot(m) ? `${Math.round(m.temp)}°C/${m.limit}°C` : STATUS_LABEL[m.status]})`);

  const out: string[] = [
    `• **Status:** ${status}`,
    `• **Output:** **${n0(mt.output)} pcs** = **${p1(mt.planPct)}%** dari plan ${n0(mt.plan)} pcs`,
    `• **OEE:** **${p1(mt.oee)}%** (A ${p1(mt.availability)}% · P ${p1(mt.avgPerf)}% · Q ${p1(mt.quality)}%)`,
    `• **Kualitas:** OQC **${p1(mt.quality)}%** vs target ${QUALITY_TARGET}% (NG ${n0(mt.reject)} pcs)`,
    `• **Mesin:** **${mt.running}/${mt.total}** RUN · ${mt.down} down · ${mt.maint} maintenance · ${mt.idle} idle`,
    `• **Line Terlemah:** **${slowest.def.name}** (${p1(slowest.output / slowest.plan)}% dari plan)`,
    `• **Mesin Bermasalah:** ${problems.length ? problems.join(", ") : "tidak ada"}`,
    `• **Aksi Prioritas:**`,
  ];
  const actions: string[] = [];
  if (downs.length) actions.push(`Perbaiki **${downs.map((m) => m.id).join(", ")}** untuk memulihkan kapasitas`);
  if (hot.length) actions.push(`Cek cooling/heater **${hot.map((m) => m.id).join(", ")}** sebelum auto-stop`);
  if (wearing.length || mt.pending) actions.push(`Jadwalkan maintenance preventif **${(wearing.length ? wearing : mt.anomalies).slice(0, 3).map((m) => m.id).join(", ")}**`);
  if (mt.quality * 100 < QUALITY_TARGET + 1) actions.push(`Perketat sampling OQC, quality mendekati target`);
  if (!actions.length) actions.push(`Pertahankan parameter saat ini dan lanjutkan monitoring`);
  actions.slice(0, 3).forEach((a, i) => out.push(`  - ${i + 1}. ${a}`));
  return out.join("\n");
}

/* ============================================================================
 * SMALL UI PIECES
 * ========================================================================== */
function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`bg-white border border-slate-200 p-5 rounded shadow-sm ${className}`}>{children}</div>;
}

function CardTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex justify-between items-center border-b border-slate-100 pb-2 mb-4 gap-2">
      <h3 className="text-xs font-bold text-teal-700 uppercase tracking-wider font-mono">{children}</h3>
      {right}
    </div>
  );
}

function SparkIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8L12 2zM19 14l.9 2.6L22.5 17.5l-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9L19 14zM5 15l.7 2 2 .7-2 .7L5 20.5l-.7-2-2-.7 2-.7L5 15z" />
    </svg>
  );
}

type Tone = "bad" | "good" | "warn" | "info" | "plain";

/* AI-RICH-START */
const TONE_CLS: Record<Tone, string> = {
  bad: "text-rose-700 bg-rose-50",
  good: "text-teal-700 bg-teal-50",
  warn: "text-amber-700 bg-amber-50",
  info: "text-blue-700 bg-blue-50",
  plain: "text-slate-900 bg-slate-100",
};

function toneOf(t: string): Tone {
  const s = t.toLowerCase();
  if (/(kritis|critical|breakdown|\bdown\b|overdue|terlambat|gagal|abnormal|bahaya|not approved|tidak disetujui|alarm|melewati|melebihi|tinggi)/.test(s)) return "bad";
  if (/(waspada|warning|perhatian|menunggu|pending|idle|maintenance|rendah|menurun|turun|menipis|standby)/.test(s)) return "warn";
  if (/(normal|aman|selesai|terkendali|baik|approved|disetujui|pulih|stabil|sehat|\brun\b|aktif)/.test(s)) return "good";
  if (/\d/.test(s)) return "info";
  return "plain";
}

const AUTO =
  /(\b[A-Z]{2,4}-\d{2}\b)|(\b\d+(?:[.,]\d+)?\s?(?:%|°C|mm\/s|jam\b|hours?\b|PM\b|[Tt]asks?\b|items?\b|[Pp]ermit\b|unit\b|mesin\b|kejadian\b|[Tt]ools?\b|pcs\b|kW\b)|\b\d+\/\d+\b)|(\b(?:KRITIS|BREAKDOWN|DOWN|OVERDUE|ABNORMAL|WASPADA|NORMAL|IDLE|MAINTENANCE|SELESAI)\b)/g;

function Auto({ text }: { text: string }) {
  const out: React.ReactNode[] = [];
  let last = 0;
  Array.from(text.matchAll(AUTO)).forEach((m, i) => {
    const idx = m.index ?? 0;
    if (idx > last) out.push(text.slice(last, idx));
    const tok = m[0];
    if (m[1]) {
      out.push(
        <code key={i} className="font-mono text-[11px] font-semibold px-1 py-px rounded border border-slate-200 bg-slate-100 text-slate-700">
          {tok}
        </code>
      );
    } else if (m[2]) {
      out.push(
        <span key={i} className="font-bold text-blue-700">
          {tok}
        </span>
      );
    } else {
      out.push(
        <span key={i} className={`font-bold px-1 py-px rounded ${TONE_CLS[toneOf(tok)]}`}>
          {tok}
        </span>
      );
    }
    last = idx + tok.length;
  });
  if (last < text.length) out.push(text.slice(last));
  return (
    <>
      {out.map((n, i) => (
        <React.Fragment key={i}>{n}</React.Fragment>
      ))}
    </>
  );
}

function RichInline({ text }: { text: string }) {
  const clean = text.replace(/\*\*\s*$/, "").replace(/`/g, "");
  const parts = clean.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return (
    <>
      {parts.map((p, i) =>
        p.length > 4 && p.startsWith("**") && p.endsWith("**") ? (
          <strong key={i} className={`font-bold px-1 py-px rounded ${TONE_CLS[toneOf(p.slice(2, -2))]}`}>
            {p.slice(2, -2)}
          </strong>
        ) : (
          <Auto key={i} text={p.replace(/\*\*/g, "")} />
        )
      )}
    </>
  );
}

interface AiBlock {
  kind: "p" | "bullet" | "sub" | "num";
  text: string;
  n?: number;
}
interface AiSect {
  title: string | null;
  blocks: AiBlock[];
}

function parseAi(text: string): AiSect[] {
  const sects: AiSect[] = [];
  let cur: AiSect | null = null;
  const ensure = (): AiSect => {
    if (!cur) {
      cur = { title: null, blocks: [] };
      sects.push(cur);
    }
    return cur;
  };
  text
    .replace(/\r/g, "")
    .split("\n")
    .forEach((raw) => {
      if (!raw.trim()) return;
      const h = raw.match(/^\s*#{1,4}\s+(.*)$/);
      if (h) {
        cur = { title: h[1].replace(/\*\*/g, "").replace(/:\s*$/, "").trim(), blocks: [] };
        sects.push(cur);
        return;
      }
      const num = raw.match(/^\s*(?:[•\-*]\s+)?(\d+)[.)]\s+(.*)$/);
      if (num) {
        ensure().blocks.push({ kind: "num", text: num[2], n: Number(num[1]) });
        return;
      }
      const b = raw.match(/^(\s*)[•\-*]\s+(.*)$/);
      if (b) {
        ensure().blocks.push({ kind: b[1].length >= 2 ? "sub" : "bullet", text: b[2] });
        return;
      }
      ensure().blocks.push({ kind: "p", text: raw.trim() });
    });
  return sects;
}

type ThemeKey = "summary" | "data" | "risk" | "action" | "plain";
const THEME: Record<ThemeKey, { border: string; bg: string; head: string; dot: string }> = {
  summary: { border: "border-teal-500", bg: "bg-teal-50/60", head: "text-teal-700", dot: "bg-teal-500" },
  data: { border: "border-blue-500", bg: "bg-white", head: "text-blue-700", dot: "bg-blue-500" },
  risk: { border: "border-rose-500", bg: "bg-rose-50/50", head: "text-rose-700", dot: "bg-rose-500" },
  action: { border: "border-amber-500", bg: "bg-amber-50/50", head: "text-amber-700", dot: "bg-amber-500" },
  plain: { border: "border-slate-300", bg: "bg-white", head: "text-slate-700", dot: "bg-slate-400" },
};

function themeOf(title: string | null): ThemeKey {
  const t = (title || "").toLowerCase();
  if (/ringkas|eksekutif|summary|status|kesimpulan/.test(t)) return "summary";
  if (/risiko|anomali|masalah|alert|bermasalah|peringatan/.test(t)) return "risk";
  if (/rekomendasi|aksi|tindakan|saran|langkah/.test(t)) return "action";
  if (/sorot|data|highlight|poin|produksi|key/.test(t)) return "data";
  return "plain";
}

function SectIcon({ k }: { k: ThemeKey }) {
  const common = { viewBox: "0 0 24 24", className: "w-4 h-4", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (k === "summary")
    return (
      <svg {...common}>
        <path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3" />
      </svg>
    );
  if (k === "data")
    return (
      <svg {...common}>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </svg>
    );
  if (k === "risk")
    return (
      <svg {...common}>
        <path d="M12 3l10 18H2L12 3zM12 10v5M12 18h.01" />
      </svg>
    );
  if (k === "action")
    return (
      <svg {...common}>
        <path d="M5 12l5 5L20 7" />
      </svg>
    );
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function AiRich({ text }: { text: string }) {
  const sects = parseAi(text);
  return (
    <div className="space-y-3">
      {sects.map((s, si) => {
        const key = themeOf(s.title);
        const th = THEME[key];
        return (
          <section key={si} className={`rounded border border-slate-200 border-l-4 ${th.border} ${th.bg} px-4 py-3`}>
            {s.title && (
              <h4 className={`flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider font-mono mb-2 ${th.head}`}>
                <SectIcon k={key} />
                {s.title}
              </h4>
            )}
            <div className="space-y-2 text-[13px] leading-relaxed text-slate-700">
              {s.blocks.map((b, bi) => {
                if (b.kind === "num") {
                  return (
                    <div key={bi} className="flex gap-3 items-start">
                      <span className={`shrink-0 w-5 h-5 mt-px rounded-full text-[10px] font-bold font-mono text-white flex items-center justify-center ${th.dot}`}>{b.n}</span>
                      <span className="flex-1">
                        <RichInline text={b.text} />
                      </span>
                    </div>
                  );
                }
                if (b.kind === "sub") {
                  return (
                    <div key={bi} className="flex gap-2 ml-5 text-[12px]">
                      <span className="text-slate-400 shrink-0">–</span>
                      <span>
                        <RichInline text={b.text} />
                      </span>
                    </div>
                  );
                }
                if (b.kind === "bullet") {
                  const lab = b.text.match(/^\*\*([^*]+?)\s*:\s*\*\*\s*(.*)$/) || b.text.match(/^\*\*([^*]+?)\*\*\s*:\s*(.*)$/);
                  if (lab && lab[2]) {
                    return (
                      <div key={bi} className="flex flex-col sm:flex-row sm:gap-3">
                        <span className={`sm:w-32 shrink-0 text-[10px] font-bold uppercase tracking-wider font-mono pt-0.5 ${th.head}`}>{lab[1]}</span>
                        <span className="flex-1">
                          <RichInline text={lab[2]} />
                        </span>
                      </div>
                    );
                  }
                  return (
                    <div key={bi} className="flex gap-2">
                      <span className={`shrink-0 mt-2 w-1.5 h-1.5 rounded-full ${th.dot}`} />
                      <span className="flex-1">
                        <RichInline text={b.text} />
                      </span>
                    </div>
                  );
                }
                return (
                  <p key={bi}>
                    <RichInline text={b.text} />
                  </p>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
/* AI-RICH-END */

function WeeklyChart({
  labels,
  values,
  plan,
  liveIndex,
}: {
  labels: string[];
  values: number[];
  plan: number;
  liveIndex: number;
}) {
  const W = 560;
  const H = 230;
  const padX = 8;
  const top = 24;
  const bottom = 30;
  const innerH = H - top - bottom;
  const max = Math.max(plan * 1.15, ...values);
  const slot = (W - padX * 2) / values.length;
  const barW = slot * 0.56;
  const y = (v: number) => top + innerH - (v / max) * innerH;
  const planY = y(plan);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Production output per day versus plan">
      {[0.25, 0.5, 0.75, 1].map((g) => (
        <line key={g} x1={padX} x2={W - padX} y1={top + innerH * (1 - g)} y2={top + innerH * (1 - g)} stroke="#e2e8f0" strokeWidth="1" />
      ))}
      <line x1={padX} x2={W - padX} y1={planY} y2={planY} stroke="#f59e0b" strokeWidth="1.2" strokeDasharray="5 4" />
      <text x={W - padX} y={planY - 4} textAnchor="end" fontSize="9" fill="#b45309" fontFamily="monospace">
        DAILY PLAN {(plan / 1000).toFixed(1)}k
      </text>
      {values.map((v, i) => {
        const x = padX + slot * i + (slot - barW) / 2;
        const live = i === liveIndex;
        return (
          <g key={i}>
            <rect x={x} y={y(v)} width={barW} height={top + innerH - y(v)} rx="2" fill={live ? "#2dd4bf" : "#0d9488"} className={live ? "animate-pulse" : ""} />
            <text x={x + barW / 2} y={y(v) - 5} textAnchor="middle" fontSize="9" fill="#334155" fontFamily="monospace" fontWeight="bold">
              {(v / 1000).toFixed(1)}k
            </text>
            <text x={x + barW / 2} y={H - 10} textAnchor="middle" fontSize="10" fill={live ? "#0f766e" : "#64748b"} fontFamily="monospace" fontWeight={live ? "bold" : "normal"}>
              {labels[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function ThroughputChart({ data, nominal }: { data: number[]; nominal: number }) {
  const W = 400;
  const H = 170;
  const padL = 6;
  const padR = 6;
  const top = 14;
  const bottom = 14;
  const innerH = H - top - bottom;
  const max = Math.max(nominal * 1.25, ...data);
  const min = 0;
  const x = (i: number) => padL + (i / (data.length - 1)) * (W - padL - padR);
  const y = (v: number) => top + innerH - ((v - min) / (max - min)) * innerH;
  const line = data.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${padL},${top + innerH} ${line} ${W - padR},${top + innerH}`;
  const last = data[data.length - 1] ?? 0;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Live throughput per minute">
      <defs>
        <linearGradient id="thrGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#14b8a6" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#14b8a6" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((g) => (
        <line key={g} x1={padL} x2={W - padR} y1={top + innerH * g} y2={top + innerH * g} stroke="#e2e8f0" />
      ))}
      <line x1={padL} x2={W - padR} y1={y(nominal)} y2={y(nominal)} stroke="#f59e0b" strokeDasharray="5 4" />
      <text x={padL + 2} y={y(nominal) - 4} fontSize="9" fill="#b45309" fontFamily="monospace">
        TARGET {Math.round(nominal)}
      </text>
      <polygon points={area} fill="url(#thrGrad)" />
      <polyline points={line} fill="none" stroke="#0d9488" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx={x(data.length - 1)} cy={y(last)} r="3.5" fill="#0d9488" />
      <text x={W - padR - 6} y={y(last) - 8} textAnchor="end" fontSize="10" fill="#0f766e" fontFamily="monospace" fontWeight="bold">
        {last} pcs/min
      </text>
    </svg>
  );
}

/* ============================================================================
 * PAGE
 * ========================================================================== */
const AI_INITIAL: AiState = { open: false, loading: false, text: "", source: null, note: "", stamp: "", chips: [] };

export default function DashboardPage() {
  const [sim, setSim] = useState<Sim>(createInitialSim);
  const simRef = useRef<Sim>(sim);
  const [live, setLive] = useState(true);
  const [now, setNow] = useState<Date | null>(null);
  const [range, setRange] = useState<"This Week" | "Last Week">("This Week");
  const [showAllAlerts, setShowAllAlerts] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ai, setAi] = useState<AiState>(AI_INITIAL);
  const [copied, setCopied] = useState(false);
  const reqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  /* ---- clock (client only → aman untuk hydration) ---- */
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  /* ---- IoT simulation loop ---- */
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => {
      const next = step(simRef.current);
      simRef.current = next;
      setSim(next);
    }, TICK_MS);
    return () => clearInterval(t);
  }, [live]);

  /* ---- cleanup request saat unmount ---- */
  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const metrics = useMemo(() => computeMetrics(sim.machines), [sim.machines]);

  const dayKey = now ? now.toDateString() : "";
  const dayLabels = useMemo(() => {
    const base = dayKey ? new Date(dayKey) : null;
    const mk = (offset: number) =>
      Array.from({ length: 7 }, (_, k) => {
        const i = 6 - k;
        if (!base) return `D-${i + offset}`;
        return new Date(base.getTime() - (i + offset) * 86400000).toLocaleDateString("en-US", { weekday: "short" });
      });
    const thisWeek = mk(0);
    thisWeek[6] = "Today";
    return { thisWeek, lastWeek: mk(7) };
  }, [dayKey]);

  const weeklyValues =
    range === "This Week"
      ? [...THIS_WEEK_RATIO.map((r) => r * metrics.plan), metrics.output]
      : LAST_WEEK_RATIO.map((r) => r * metrics.plan);

  const nominalRate = useMemo(() => sim.machines.reduce((s, m) => s + (m.uph * 0.9) / 60, 0), [sim.machines]);

  const shift = now ? (now.getHours() >= 7 && now.getHours() < 15 ? "Shift 1" : now.getHours() >= 15 && now.getHours() < 23 ? "Shift 2" : "Shift 3") : "Shift -";
  const selected = selectedId ? sim.machines.find((m) => m.id === selectedId) ?? null : null;
  const visibleAlerts = showAllAlerts ? sim.alerts.slice(0, 15) : sim.alerts.slice(0, 5);

  /* ---- actions ---- */
  const injectFault = () => {
    const cur = simRef.current;
    const cands = cur.machines.map((m, i) => (m.status === "running" && m.temp <= m.limit ? i : -1)).filter((i) => i >= 0);
    if (!cands.length) return;
    const i = cands[Math.floor(Math.random() * cands.length)];
    const m = cur.machines[i];
    const temp = m.limit + (m.limit - m.baseTemp) * 0.55;
    const machines = [...cur.machines];
    machines[i] = { ...m, temp };
    const alert: AlertItem = {
      id: cur.nextAlertId,
      time: timeStamp(),
      msg: `${machineLabel(m)} temperature high (${Math.round(temp)}°C > ${m.limit}°C)`,
      type: "error",
    };
    const next: Sim = { ...cur, machines, alerts: [alert, ...cur.alerts].slice(0, 40), nextAlertId: cur.nextAlertId + 1 };
    simRef.current = next;
    setSim(next);
    setSelectedId(m.id);
  };

  const closeAi = useCallback(() => {
    reqRef.current++;
    abortRef.current?.abort();
    setAi((p) => ({ ...p, open: false, loading: false }));
  }, []);

  useEffect(() => {
    if (!ai.open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAi();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ai.open, closeAi]);

  const generateSummary = useCallback(async () => {
    const snapSim = simRef.current;
    const mt = computeMetrics(snapSim.machines);
    const stamp = new Date().toLocaleTimeString("en-GB");
    const content = buildSnapshot(snapSim, mt, stamp);
    const chips = [
      { label: "Output", value: `${p1(mt.planPct)}% plan` },
      { label: "OEE", value: `${p1(mt.oee)}%` },
      { label: "Machines", value: `${mt.running}/${mt.total}` },
      { label: "Quality", value: `${p1(mt.quality)}%` },
      { label: "Anomalies", value: String(mt.anomalies.length) },
    ];

    const reqId = ++reqRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const timeout = setTimeout(() => controller.abort(), 45000);

    setCopied(false);
    setAi({ open: true, loading: true, text: "", source: null, note: "", stamp, chips });

    const prompt = [
      "Buat AI Summary berupa KEY POINT produksi untuk supervisor/manajer pabrik, berdasarkan data telemetri IoT real-time pada KONTEN & TEKS HALAMAN.",
      "ATURAN: tanpa sapaan, pembuka, atau penutup. Keluarkan HANYA 8 bullet berikut, tiap bullet maksimal 1 baris (±20 kata), angka persis dari data, jangan mengarang:",
      "• **Status:** KRITIS / TERKENDALI / NORMAL + alasan singkat",
      "• **Output:** pcs hari ini dan % terhadap plan",
      "• **OEE:** nilai OEE beserta Availability, Performance, Quality",
      "• **Kualitas:** OQC % vs target dan jumlah NG",
      "• **Mesin:** jumlah RUN dari total, serta down/maintenance/idle",
      "• **Line Terlemah:** nama line dan % dari plan",
      "• **Mesin Bermasalah:** kode mesin + kondisi (suhu/status), maksimal 4",
      "• **Aksi Prioritas:** 3 sub-bullet bernomor, masing-masing singkat dan menyebut kode mesin",
    ].join("\n");

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model: AI_MODEL,
          messages: [{ role: "user", content: prompt }],
          pageContext: {
            url: window.location.pathname,
            title: document.title || "Production Monitoring",
            headings: ["Production Monitoring", "Production Output (Weekly)", "Live Throughput", "Production Lines", "Machine Floor Map (IoT)", "Recent Alerts"],
            components: ["AI Summary", "Pause/Resume Simulation", "Simulate Fault", "This Week / Last Week"],
            content,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (reqId !== reqRef.current) return;
      if (!res.ok || data.error || !data.reply) throw new Error(data.error || `HTTP ${res.status}`);
      setAi((p) => ({ ...p, loading: false, text: data.reply as string, source: "ai", note: `Generated by TransAI · model ${AI_MODEL} via /api/chat` }));
    } catch (err) {
      if (reqId !== reqRef.current) return;
      const reason = err instanceof Error ? err.message : "unknown error";
      setAi((p) => ({
        ...p,
        loading: false,
        text: buildLocalSummary(mt),
        source: "fallback",
        note: `AI server unavailable (${reason}). Showing locally generated summary.`,
      }));
    } finally {
      clearTimeout(timeout);
    }
  }, []);

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(ai.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard tidak tersedia */
    }
  };

  /* ---- derived card values ---- */
  const offline = metrics.down + metrics.maint;
  const qualityPct = metrics.quality * 100;
  const alertDot: Record<AlertType, string> = {
    error: "bg-rose-500 shadow-[0_0_3px_#f43f5e]",
    warning: "bg-amber-500 shadow-[0_0_3px_#f59e0b]",
    success: "bg-teal-500 shadow-[0_0_3px_#14b8a6]",
    info: "bg-blue-500 shadow-[0_0_3px_#3b82f6]",
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased selection:bg-teal-500/20 p-4 md:p-6 flex flex-col gap-6 animate-in fade-in duration-500">
      {/* Header Dashboard */}
      <header className="bg-white border border-slate-200 rounded shadow-sm px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-md font-bold tracking-wider text-slate-800 uppercase">Production Monitoring</h2>
            <span
              className={`inline-flex items-center gap-1.5 text-[10px] font-bold font-mono px-2 py-0.5 rounded border ${
                live ? "text-teal-700 bg-teal-50 border-teal-200" : "text-slate-500 bg-slate-100 border-slate-300"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${live ? "bg-teal-500 animate-pulse" : "bg-slate-400"}`} />
              {live ? "IoT LIVE" : "PAUSED"}
            </span>
          </div>
          <p className="text-xs font-mono text-slate-500 mt-0.5">
            Overview of real-time production metrics and equipment status · {metrics.total} machines · {LINES.length} lines
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="text-right font-mono mr-2 hidden md:block">
            <p className="text-sm font-bold text-slate-700 leading-none">{now ? now.toLocaleTimeString("en-GB") : "--:--:--"}</p>
            <p className="text-[10px] text-slate-500 mt-1">{shift} · tick #{sim.tick}</p>
          </div>
          <button
            onClick={() => setLive((v) => !v)}
            className="px-3 py-2 rounded border border-slate-300 bg-white text-[11px] font-bold font-mono uppercase tracking-wider text-slate-600 hover:bg-slate-100 transition-colors"
          >
            {live ? "Pause" : "Resume"}
          </button>
          <button
            onClick={injectFault}
            className="px-3 py-2 rounded border border-amber-300 bg-amber-50 text-[11px] font-bold font-mono uppercase tracking-wider text-amber-700 hover:bg-amber-100 transition-colors"
            title="Memicu lonjakan suhu pada satu mesin acak untuk menguji alert dan AI Summary"
          >
            Simulate Fault
          </button>
          <button
            onClick={generateSummary}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-[11px] font-bold font-mono uppercase tracking-wider shadow-sm hover:from-teal-700 hover:to-emerald-700 transition-all focus:outline-none focus:ring-2 focus:ring-teal-500/40"
          >
            <SparkIcon />
            AI Summary
          </button>
        </div>
      </header>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 p-5 rounded shadow-sm hover:border-teal-300 transition-colors">
          <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">Total Output</h3>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-2xl font-bold text-slate-800 font-mono">{n0(metrics.output)}</span>
            <span className="text-[10px] text-teal-700 font-bold font-mono bg-teal-50 border border-teal-200 px-1.5 py-0.5 rounded">{p1(metrics.planPct)}% of plan</span>
          </div>
          <div className="mt-3 h-1.5 w-full bg-slate-100 rounded overflow-hidden">
            <div className="h-full bg-teal-500 transition-all duration-700" style={{ width: `${Math.min(100, metrics.planPct * 100)}%` }} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-5 rounded shadow-sm hover:border-teal-300 transition-colors">
          <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">Active Machines</h3>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-2xl font-bold text-slate-800 font-mono">
              {metrics.running}
              <span className="text-sm text-slate-400">/{metrics.total}</span>
            </span>
            {offline > 0 ? (
              <span className="text-[10px] text-rose-700 font-bold font-mono bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">-{offline} Offline</span>
            ) : (
              <span className="text-[10px] text-teal-700 font-bold font-mono bg-teal-50 border border-teal-200 px-1.5 py-0.5 rounded">All Online</span>
            )}
            {metrics.idle > 0 && (
              <span className="text-[10px] text-slate-600 font-bold font-mono bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">{metrics.idle} Idle</span>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-5 rounded shadow-sm hover:border-teal-300 transition-colors">
          <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">Quality Rate (OQC)</h3>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className={`text-2xl font-bold font-mono ${qualityPct >= QUALITY_TARGET ? "text-teal-600" : "text-rose-600"}`}>{qualityPct.toFixed(1)}%</span>
            <span className="text-[10px] text-teal-700 font-bold font-mono bg-teal-50 border border-teal-200 px-1.5 py-0.5 rounded">Target: {QUALITY_TARGET}%</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-5 rounded shadow-sm hover:border-teal-300 transition-colors">
          <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">Pending Maintenance</h3>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-800 font-mono">{metrics.pending}</span>
            {metrics.pending > 0 ? (
              <span className="text-[10px] text-amber-700 font-bold font-mono bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">Needs Attention</span>
            ) : (
              <span className="text-[10px] text-teal-700 font-bold font-mono bg-teal-50 border border-teal-200 px-1.5 py-0.5 rounded">On Schedule</span>
            )}
          </div>
        </div>
      </div>

      {/* Secondary KPI strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: "OEE", value: `${p1(metrics.oee)}%`, tone: metrics.oee >= 0.75 ? "text-teal-700" : "text-amber-700" },
          { label: "Availability", value: `${p1(metrics.availability)}%`, tone: "text-slate-800" },
          { label: "Performance", value: `${p1(metrics.avgPerf)}%`, tone: "text-slate-800" },
          { label: "Energy Load", value: `${n0(metrics.energy)} kW`, tone: "text-slate-800" },
          { label: "NG Parts", value: n0(metrics.reject), tone: metrics.reject > 0 ? "text-rose-700" : "text-slate-800" },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-slate-200 rounded shadow-sm px-4 py-3">
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider font-mono">{k.label}</p>
            <p className={`text-lg font-bold font-mono mt-0.5 ${k.tone}`}>{k.value}</p>
          </div>
        ))}
      </div>

      {/* Weekly chart + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 min-h-[350px] flex flex-col">
          <CardTitle
            right={
              <select
                value={range}
                onChange={(e) => setRange(e.target.value as "This Week" | "Last Week")}
                className="bg-white border border-slate-300 text-[10px] text-slate-700 rounded px-2 py-1 outline-none focus:border-teal-500 font-mono transition-colors shadow-sm"
              >
                <option>This Week</option>
                <option>Last Week</option>
              </select>
            }
          >
            Production Output (Weekly)
          </CardTitle>
          <div className="flex-1 flex items-center">
            <WeeklyChart
              labels={range === "This Week" ? dayLabels.thisWeek : dayLabels.lastWeek}
              values={weeklyValues}
              plan={metrics.plan}
              liveIndex={range === "This Week" ? 6 : -1}
            />
          </div>
          <p className="text-[10px] font-mono text-slate-400 mt-2">Bar “Today” bergerak live mengikuti telemetri mesin (pcs).</p>
        </Card>

        <Card className="flex flex-col">
          <CardTitle>Recent Alerts</CardTitle>
          <div className={`space-y-2.5 flex-1 pr-2 custom-scrollbar ${showAllAlerts ? "max-h-[420px] overflow-y-auto" : "overflow-y-auto"}`}>
            {visibleAlerts.map((alert) => (
              <div key={alert.id} className="flex gap-3 items-start p-3 rounded bg-slate-50 border border-slate-200 hover:bg-slate-100 transition-colors font-mono animate-in fade-in slide-in-from-top-1 duration-300">
                <div className={`w-1.5 h-1.5 mt-1.5 rounded-full shrink-0 ${alertDot[alert.type]}`} />
                <div>
                  <p className="text-[11px] font-semibold text-slate-700 leading-snug">{alert.msg}</p>
                  <p className="text-[10px] text-slate-500 mt-1">{alert.time}</p>
                </div>
              </div>
            ))}
          </div>
          <button
            onClick={() => setShowAllAlerts((v) => !v)}
            className="w-full mt-4 py-2 rounded border border-slate-200 text-[11px] font-bold text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-all uppercase tracking-wider font-mono"
          >
            {showAllAlerts ? "SHOW LESS" : "VIEW ALL ALERTS"}
          </button>
        </Card>
      </div>

      {/* Lines + live throughput */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardTitle>Production Lines</CardTitle>
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-[11px] min-w-[560px]">
              <thead>
                <tr className="text-slate-500 uppercase tracking-wider text-[10px] border-b border-slate-100">
                  <th className="py-2 pr-3 font-bold">Line</th>
                  <th className="py-2 pr-3 font-bold">Machines</th>
                  <th className="py-2 pr-3 font-bold text-right">Output</th>
                  <th className="py-2 pr-3 font-bold w-40">Plan Progress</th>
                  <th className="py-2 pr-3 font-bold text-right">NG</th>
                  <th className="py-2 font-bold text-right">Avg Temp</th>
                </tr>
              </thead>
              <tbody>
                {metrics.lines.map((l) => {
                  const pct = l.output / l.plan;
                  const ng = l.output ? l.reject / l.output : 0;
                  return (
                    <tr key={l.def.code} className="border-b border-slate-50 hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 pr-3">
                        <span className="font-bold text-slate-800">{l.def.name}</span>
                        <span className="ml-2 text-[10px] text-slate-400">{l.def.code}</span>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">
                        <span className={l.running < l.total ? "text-amber-700 font-bold" : ""}>{l.running}</span>/{l.total}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-slate-800 font-bold">{n0(l.output)}</td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 bg-slate-100 rounded overflow-hidden">
                            <div className={`h-full transition-all duration-700 ${pct >= 0.5 ? "bg-teal-500" : "bg-amber-500"}`} style={{ width: `${Math.min(100, pct * 100)}%` }} />
                          </div>
                          <span className="w-10 text-right text-slate-600">{(pct * 100).toFixed(0)}%</span>
                        </div>
                      </td>
                      <td className={`py-2.5 pr-3 text-right font-bold ${ng * 100 > 100 - QUALITY_TARGET ? "text-rose-700" : "text-slate-700"}`}>{(ng * 100).toFixed(1)}%</td>
                      <td className="py-2.5 text-right text-slate-700">{l.avgTemp ? `${Math.round(l.avgTemp)}°C` : "-"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardTitle>Live Throughput</CardTitle>
          <ThroughputChart data={sim.history} nominal={nominalRate} />
          <p className="text-[10px] font-mono text-slate-400 mt-2">Total pcs / menit dari seluruh mesin RUNNING (update tiap {TICK_MS / 1000} detik).</p>
        </Card>
      </div>

      {/* Machine floor map + detail */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardTitle
            right={
              <div className="hidden sm:flex items-center gap-3 text-[10px] font-mono text-slate-500">
                {(["running", "idle", "down", "maintenance"] as Status[]).map((s) => (
                  <span key={s} className="inline-flex items-center gap-1">
                    <span className={`w-2 h-2 rounded-sm border ${STATUS_STYLE[s].split(" ").slice(0, 2).join(" ")}`} />
                    {s}
                  </span>
                ))}
              </div>
            }
          >
            Machine Floor Map (IoT)
          </CardTitle>
          <div className="space-y-3">
            {LINES.map((L) => (
              <div key={L.code} className="flex items-start gap-3">
                <div className="w-24 shrink-0 pt-1.5 font-mono">
                  <p className="text-[10px] font-bold text-slate-700 uppercase leading-tight">{L.code}</p>
                  <p className="text-[9px] text-slate-400 leading-tight">{L.name}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {sim.machines
                    .filter((m) => m.line === L.code)
                    .map((m) => {
                      const hot = isHot(m);
                      const style = hot ? "bg-amber-100 border-amber-500 text-amber-800 animate-pulse" : STATUS_STYLE[m.status];
                      return (
                        <button
                          key={m.id}
                          onClick={() => setSelectedId(m.id)}
                          title={`${machineLabel(m)} · ${hot ? "OVERHEAT" : STATUS_LABEL[m.status]} · ${Math.round(m.temp)}°C`}
                          className={`w-11 h-11 rounded border font-mono text-center leading-none transition-colors ${style} ${selectedId === m.id ? "ring-2 ring-teal-500 ring-offset-1" : ""}`}
                        >
                          <span className="block text-[10px] font-bold">{m.id.split("-").pop()}</span>
                          <span className="block text-[9px] mt-1 opacity-80">{Math.round(m.temp)}°</span>
                        </button>
                      );
                    })}
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardTitle>Machine Telemetry</CardTitle>
          {selected ? (
            <div className="font-mono">
              <p className="text-sm font-bold text-slate-800">{selected.id}</p>
              <p className="text-[11px] text-slate-500 mb-3">{machineLabel(selected)}</p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[11px]">
                {[
                  ["Status", isHot(selected) ? "OVERHEAT" : STATUS_LABEL[selected.status]],
                  ["Temperature", `${Math.round(selected.temp)} / ${selected.limit}°C`],
                  ["Pressure", `${Math.round(selected.pressure)} bar`],
                  ["Cycle Time", `${(3600 / selected.uph).toFixed(1)} s/pc`],
                  ["Performance", selected.status === "running" ? `${(selected.perf * 100).toFixed(0)}%` : "-"],
                  ["Power", `${selected.kw} kW rated`],
                  ["Output", n0(selected.output)],
                  ["NG", `${n0(selected.reject)} (${selected.output ? ((selected.reject / selected.output) * 100).toFixed(1) : "0.0"}%)`],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-[10px] uppercase tracking-wider text-slate-400">{k}</dt>
                    <dd className={`font-bold ${k === "Status" && (selected.status === "down" || isHot(selected)) ? "text-rose-700" : "text-slate-800"}`}>{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-4">
                <div className="flex justify-between text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                  <span>Wear</span>
                  <span className={selected.wear >= 80 ? "text-amber-700 font-bold" : ""}>{selected.wear.toFixed(0)}%</span>
                </div>
                <div className="h-1.5 bg-slate-100 rounded overflow-hidden">
                  <div className={`h-full transition-all duration-700 ${selected.wear >= 80 ? "bg-amber-500" : "bg-teal-500"}`} style={{ width: `${selected.wear}%` }} />
                </div>
              </div>
            </div>
          ) : (
            <div className="border border-dashed border-slate-300 rounded bg-slate-50 p-6 text-center font-mono">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">No Machine Selected</p>
              <p className="text-[10px] text-slate-400">Klik salah satu mesin pada floor map untuk melihat telemetri sensor.</p>
            </div>
          )}
        </Card>
      </div>

      {/* AI Summary popup */}
      {ai.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={closeAi}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ai-summary-title"
            className="w-full max-w-2xl max-h-[85vh] flex flex-col bg-white border border-slate-200 rounded shadow-2xl animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* header */}
            <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 w-8 h-8 rounded bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shrink-0">
                  <SparkIcon className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="ai-summary-title" className="text-sm font-bold tracking-wider text-slate-800 uppercase">
                    Production Key Points
                  </h3>
                  <p className="text-[10px] font-mono text-slate-500 mt-0.5">Snapshot IoT · {ai.stamp}</p>
                </div>
              </div>
              <button onClick={closeAi} aria-label="Close" className="text-slate-400 hover:text-slate-700 transition-colors p-1 -m-1">
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>

            {/* snapshot chips */}
            <div className="px-6 pt-4 flex flex-wrap gap-2">
              {ai.chips.map((c) => (
                <span key={c.label} className="font-mono text-[10px] bg-slate-50 border border-slate-200 rounded px-2 py-1 text-slate-600">
                  <span className="text-slate-400 uppercase tracking-wider">{c.label}</span> <strong className="text-slate-800">{c.value}</strong>
                </span>
              ))}
            </div>

            {/* body */}
            <div className="px-6 py-4 overflow-y-auto flex-1 min-h-[180px]">
              {ai.loading ? (
                <div className="space-y-3" aria-live="polite">
                  <p className="text-xs font-mono text-teal-700 font-bold uppercase tracking-wider flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full border-2 border-teal-500 border-t-transparent animate-spin" />
                    Menganalisis telemetri {metrics.total} mesin…
                  </p>
                  {[92, 80, 86, 64, 74].map((w, i) => (
                    <div key={i} className="h-3 rounded bg-slate-100 animate-pulse" style={{ width: `${w}%` }} />
                  ))}
                </div>
              ) : (
                <>
                  <AiRich text={ai.text} />
                  {ai.source && (
                    <p
                      className={`mt-4 text-[10px] font-mono px-2 py-1.5 rounded border ${
                        ai.source === "ai" ? "text-teal-700 bg-teal-50 border-teal-200" : "text-amber-700 bg-amber-50 border-amber-200"
                      }`}
                    >
                      {ai.note}
                    </p>
                  )}
                </>
              )}
            </div>

            {/* footer */}
            <div className="flex items-center justify-between gap-2 px-6 py-3 border-t border-slate-200 bg-slate-50">
              <p className="text-[10px] font-mono text-slate-400 hidden sm:block">Data berasal dari simulasi telemetri · tekan Esc untuk menutup</p>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  onClick={copySummary}
                  disabled={ai.loading || !ai.text}
                  className="px-3 py-1.5 rounded border border-slate-300 bg-white text-[11px] font-bold font-mono uppercase tracking-wider text-slate-600 hover:bg-slate-100 disabled:opacity-40 transition-colors"
                >
                  {copied ? "Copied" : "Copy"}
                </button>
                <button
                  onClick={generateSummary}
                  disabled={ai.loading}
                  className="px-3 py-1.5 rounded border border-teal-300 bg-teal-50 text-[11px] font-bold font-mono uppercase tracking-wider text-teal-700 hover:bg-teal-100 disabled:opacity-40 transition-colors"
                >
                  Regenerate
                </button>
                <button
                  onClick={closeAi}
                  className="px-3 py-1.5 rounded bg-slate-800 text-[11px] font-bold font-mono uppercase tracking-wider text-white hover:bg-slate-700 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}                 