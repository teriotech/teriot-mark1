"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

type Status = "running" | "idle" | "down" | "maintenance";
type AlertType = "error" | "warning" | "success" | "info";

interface Machine {
  id: string;
  line: string;
  status: Status;
  uph: number;
  baseTemp: number;
  limit: number;
  temp: number;
  basePressure: number;
  pressure: number;
  perf: number;
  defect: number;
  kw: number;
  wear: number;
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
  history: number[];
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

const TICK_MS = 2000;
const HISTORY_LEN = 40;
const PLAN_HOURS = 19.8;
const QUALITY_TARGET = 95;
const AI_MODEL = "glm-5.3-flash";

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

const THIS_WEEK_RATIO = [0.97, 1.02, 0.94, 1.01, 0.89, 0.96];
const LAST_WEEK_RATIO = [0.93, 0.99, 1.03, 0.97, 0.91, 0.95, 0.98];

const STATUS_LABEL: Record<Status, string> = {
  running: "RUNNING",
  idle: "IDLE",
  down: "DOWN",
  maintenance: "MAINTENANCE",
};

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
    const margin = Math.max(1, m.limit - m.baseTemp);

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

    const running = n.status === "running";
    const target = running ? m.baseTemp : restTemp(n);
    let temp = m.temp + (target - m.temp) * 0.1 + (Math.random() - 0.5) * margin * 0.05;
    if (running && Math.random() < 0.002) temp = m.limit + margin * (0.1 + Math.random() * 0.5);
    n.temp = temp;
    if (running && m.temp <= m.limit && temp > m.limit) {
      notify("error", `${label} temperature high (${Math.round(temp)}°C > ${m.limit}°C)`);
    }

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

function themeOf(title: string | null): SectionKey {
  const t = (title || "").toLowerCase();
  if (/ringkas|eksekutif|summary|status|kesimpulan/.test(t)) return "summary";
  if (/risiko|anomali|masalah|alert|bermasalah|peringatan/.test(t)) return "risk";
  if (/rekomendasi|aksi|tindakan|saran|langkah/.test(t)) return "action";
  if (/sorot|data|highlight|poin|produksi|key/.test(t)) return "data";
  return "plain";
}

type ThemeMode = "light" | "dark";
type Tone = "bad" | "good" | "warn" | "info" | "plain";
type VisualStatus = Status | "overheat";
type SectionKey = "summary" | "data" | "risk" | "action" | "plain";
type GuideStep = 0 | 1 | 2 | 3;

interface StatusTone {
  tile: string;
  badge: string;
  dot: string;
  icon: string;
  label: string;
}

interface ThemeTokens {
  root: string;
  header: string;
  card: string;
  cardHead: string;
  title: string;
  strong: string;
  body: string;
  muted: string;
  label: string;
  divider: string;
  box: string;
  track: string;
  rowHover: string;
  tableHead: string;
  link: string;
  btnGhost: string;
  btnWarn: string;
  btnDark: string;
  cta: string;
  ctaIcon: string;
  segWrap: string;
  segOn: string;
  segOff: string;
  ring: string;
  modal: string;
  modalHead: string;
  tone: Record<Tone, string>;
  status: Record<VisualStatus, StatusTone>;
  section: Record<SectionKey, { box: string; head: string; dot: string }>;
  chart: { grid: string; plan: string; planText: string; bar: string; barLive: string; value: string; axis: string; axisLive: string; line: string };
}

const THEMES: Record<ThemeMode, ThemeTokens> = {
  light: {
    root: "bg-slate-50 text-slate-900 [color-scheme:light]",
    header: "border-slate-200 bg-white shadow-sm",
    card: "border-slate-200 bg-white shadow-sm",
    cardHead: "border-slate-200 bg-slate-50",
    title: "text-slate-800",
    strong: "text-slate-800",
    body: "text-slate-700",
    muted: "text-slate-400",
    label: "text-slate-500",
    divider: "border-slate-100",
    box: "border-slate-200 bg-white",
    track: "bg-slate-100",
    rowHover: "hover:bg-slate-50",
    tableHead: "bg-slate-50 text-slate-800",
    link: "text-blue-700",
    btnGhost: "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50",
    btnWarn: "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100",
    btnDark: "border-slate-700 bg-slate-700 text-white hover:bg-slate-800",
    cta: "bg-gradient-to-r from-blue-600 to-indigo-500 text-white shadow-md hover:shadow-lg hover:brightness-110",
    ctaIcon: "bg-gradient-to-br from-blue-600 to-indigo-500 text-white",
    segWrap: "bg-slate-100",
    segOn: "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200",
    segOff: "text-slate-500 hover:text-slate-800",
    ring: "ring-blue-500",
    modal: "border-slate-200 bg-white",
    modalHead: "border-slate-200 bg-slate-50",
    tone: {
      bad: "text-rose-700 bg-rose-50 border-rose-200",
      good: "text-emerald-700 bg-emerald-50 border-emerald-200",
      warn: "text-amber-700 bg-amber-50 border-amber-200",
      info: "text-blue-700 bg-blue-50 border-blue-200",
      plain: "text-slate-700 bg-slate-50 border-slate-200",
    },
    status: {
      running: { tile: "bg-emerald-50 border-emerald-300 text-emerald-700 hover:border-emerald-500", badge: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500", icon: "✓", label: "RUNNING" },
      idle: { tile: "bg-slate-50 border-slate-300 text-slate-500 hover:border-slate-400", badge: "bg-slate-50 text-slate-500 border-slate-300", dot: "bg-slate-400", icon: "○", label: "IDLE" },
      down: { tile: "bg-rose-50 border-rose-400 text-rose-700 hover:border-rose-600", badge: "bg-rose-50 text-rose-700 border-rose-200", dot: "bg-rose-500", icon: "×", label: "DOWN" },
      maintenance: { tile: "bg-amber-50 border-amber-300 text-amber-700 hover:border-amber-500", badge: "bg-amber-50 text-amber-700 border-amber-200", dot: "bg-amber-400", icon: "◷", label: "MAINTENANCE" },
      overheat: { tile: "bg-rose-100 border-rose-500 text-rose-800 animate-pulse", badge: "bg-rose-50 text-rose-700 border-rose-200", dot: "bg-rose-500", icon: "!", label: "OVERHEAT" },
    },
    section: {
      summary: { box: "border-slate-200 border-l-blue-500 bg-blue-50/60", head: "text-blue-700", dot: "bg-blue-600" },
      data: { box: "border-slate-200 border-l-sky-500 bg-white", head: "text-sky-700", dot: "bg-sky-600" },
      risk: { box: "border-slate-200 border-l-rose-500 bg-rose-50/50", head: "text-rose-700", dot: "bg-rose-600" },
      action: { box: "border-slate-200 border-l-amber-500 bg-amber-50/50", head: "text-amber-700", dot: "bg-amber-600" },
      plain: { box: "border-slate-200 border-l-slate-300 bg-white", head: "text-slate-700", dot: "bg-slate-500" },
    },
    chart: { grid: "#e2e8f0", plan: "#f59e0b", planText: "#b45309", bar: "#2563eb", barLive: "#6366f1", value: "#334155", axis: "#64748b", axisLive: "#1d4ed8", line: "#2563eb" },
  },
  dark: {
    root: "pm-futuristic bg-slate-950 text-slate-100 [color-scheme:dark]",
    header: "border-cyan-400/30 bg-slate-900/90 shadow-[0_0_28px_-10px_rgba(34,211,238,0.55)]",
    card: "border-cyan-400/20 bg-slate-900/80 shadow-[0_0_26px_-14px_rgba(34,211,238,0.6)]",
    cardHead: "border-cyan-400/20 bg-gradient-to-r from-cyan-500/10 via-slate-900/40 to-violet-500/10",
    title: "text-cyan-200",
    strong: "text-slate-100",
    body: "text-slate-300",
    muted: "text-slate-500",
    label: "text-slate-400",
    divider: "border-slate-800",
    box: "border-slate-700 bg-slate-900",
    track: "bg-slate-800",
    rowHover: "hover:bg-cyan-500/5",
    tableHead: "bg-slate-900 text-cyan-200",
    link: "text-cyan-300",
    btnGhost: "border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400/60 hover:bg-slate-800",
    btnWarn: "border-amber-400/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20",
    btnDark: "border-cyan-400 bg-cyan-400 text-slate-950 hover:bg-cyan-300",
    cta: "bg-gradient-to-r from-cyan-400 via-blue-500 to-violet-500 text-white shadow-[0_0_18px_rgba(34,211,238,0.55)] hover:brightness-110",
    ctaIcon: "bg-gradient-to-br from-cyan-400 to-violet-500 text-white shadow-[0_0_14px_rgba(34,211,238,0.7)]",
    segWrap: "bg-slate-800",
    segOn: "bg-slate-950 text-cyan-200 ring-1 ring-cyan-400/50 shadow-[0_0_10px_rgba(34,211,238,0.35)]",
    segOff: "text-slate-400 hover:text-slate-100",
    ring: "ring-cyan-400",
    modal: "border-cyan-400/40 bg-slate-900 shadow-[0_0_60px_-10px_rgba(139,92,246,0.6)]",
    modalHead: "border-cyan-400/20 bg-slate-950/60",
    tone: {
      bad: "text-rose-300 bg-rose-500/10 border-rose-400/30",
      good: "text-emerald-300 bg-emerald-500/10 border-emerald-400/30",
      warn: "text-amber-300 bg-amber-500/10 border-amber-400/30",
      info: "text-cyan-300 bg-cyan-500/10 border-cyan-400/30",
      plain: "text-slate-200 bg-slate-800 border-slate-700",
    },
    status: {
      running: { tile: "bg-emerald-500/10 border-emerald-400/40 text-emerald-300 hover:border-emerald-300", badge: "bg-emerald-500/10 text-emerald-300 border-emerald-400/30", dot: "bg-emerald-400", icon: "✓", label: "RUNNING" },
      idle: { tile: "bg-slate-800 border-slate-600 text-slate-400 hover:border-slate-400", badge: "bg-slate-800 text-slate-300 border-slate-600", dot: "bg-slate-500", icon: "○", label: "IDLE" },
      down: { tile: "bg-rose-500/15 border-rose-400/70 text-rose-300 hover:border-rose-300", badge: "bg-rose-500/10 text-rose-300 border-rose-400/30", dot: "bg-rose-400", icon: "×", label: "DOWN" },
      maintenance: { tile: "bg-amber-500/10 border-amber-400/50 text-amber-300 hover:border-amber-300", badge: "bg-amber-500/10 text-amber-300 border-amber-400/30", dot: "bg-amber-400", icon: "◷", label: "MAINTENANCE" },
      overheat: { tile: "bg-rose-500/30 border-rose-400 text-rose-100 shadow-[0_0_12px_rgba(244,63,94,0.7)] animate-pulse", badge: "bg-rose-500/20 text-rose-200 border-rose-400/50", dot: "bg-rose-400", icon: "!", label: "OVERHEAT" },
    },
    section: {
      summary: { box: "border-slate-700 border-l-cyan-400 bg-cyan-500/5", head: "text-cyan-300", dot: "bg-cyan-600" },
      data: { box: "border-slate-700 border-l-blue-400 bg-slate-900", head: "text-blue-300", dot: "bg-blue-600" },
      risk: { box: "border-slate-700 border-l-rose-400 bg-rose-500/5", head: "text-rose-300", dot: "bg-rose-600" },
      action: { box: "border-slate-700 border-l-amber-400 bg-amber-500/5", head: "text-amber-300", dot: "bg-amber-600" },
      plain: { box: "border-slate-700 border-l-slate-500 bg-slate-900", head: "text-slate-300", dot: "bg-slate-600" },
    },
    chart: { grid: "#1e293b", plan: "#fbbf24", planText: "#fcd34d", bar: "#0891b2", barLive: "#a78bfa", value: "#cbd5e1", axis: "#64748b", axisLive: "#67e8f9", line: "#22d3ee" },
  },
};

const ThemeContext = createContext<ThemeTokens>(THEMES.light);
const useTheme = () => useContext(ThemeContext);

const THEME_KEY = "pm-theme";
const GUIDE_KEY = "pm-guide-done";

const GLOBAL_CSS = `
.pm-futuristic{background-image:radial-gradient(900px 420px at 8% -8%,rgba(34,211,238,.16),transparent 60%),radial-gradient(900px 480px at 100% 0%,rgba(139,92,246,.18),transparent 60%),linear-gradient(rgba(34,211,238,.055) 1px,transparent 1px),linear-gradient(90deg,rgba(34,211,238,.055) 1px,transparent 1px);background-size:auto,auto,28px 28px,28px 28px}
.pm-root .custom-scrollbar{scrollbar-width:thin;scrollbar-color:rgba(100,116,139,.45) transparent}
`;

const readStorage = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const writeStorage = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    return;
  }
};

const visualStatus = (m: Machine): VisualStatus => (isHot(m) ? "overheat" : m.status);

const BTN = "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 sm:px-3 text-[10px] sm:text-[11px] font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-40";
const LABEL = "text-[9px] font-extrabold uppercase tracking-wide";

function Card({ title, right, children, className = "", bodyClassName = "" }: { title: string; right?: React.ReactNode; children: React.ReactNode; className?: string; bodyClassName?: string }) {
  const t = useTheme();
  return (
    <section className={`flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border ${t.card} ${className}`}>
      <div className={`flex min-h-[34px] flex-none flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 ${t.cardHead}`}>
        <h3 className={`truncate text-xs font-extrabold ${t.title}`} title={title}>{title}</h3>
        {right}
      </div>
      <div className={`min-h-0 flex-1 p-2.5 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

function Segmented<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: { value: V; label: string; icon?: React.ReactNode }[]; onChange: (v: V) => void }) {
  const t = useTheme();
  return (
    <div className={`inline-flex max-w-full items-center overflow-x-auto rounded-lg p-0.5 ${t.segWrap}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[10px] font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${value === o.value ? t.segOn : t.segOff}`}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

function SparkIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8L12 2zM19 14l.9 2.6L22.5 17.5l-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9L19 14zM5 15l.7 2 2 .7-2 .7L5 20.5l-.7-2-2-.7 2-.7L5 15z" />
    </svg>
  );
}

function LineIcon({ d, className = "h-3.5 w-3.5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const ICON = {
  sun: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19",
  moon: "M21 13A9 9 0 1111 3a7 7 0 0010 10z",
  close: "M6 6l12 12M18 6L6 18",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  summary: "M5 4h14v16H5zM9 9h6M9 13h6M9 17h3",
  data: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  risk: "M12 3l10 18H2L12 3zM12 10v5M12 18h.01",
  action: "M5 12l5 5L20 7",
  plain: "M12 9a3 3 0 100 6 3 3 0 000-6z",
};

function StatusBadge({ status }: { status: VisualStatus }) {
  const s = useTheme().status[status];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[9px] font-extrabold ${s.badge}`}>
      <span aria-hidden="true">{s.icon}</span>
      {s.label}
    </span>
  );
}

function Auto({ text }: { text: string }) {
  const t = useTheme();
  const out: React.ReactNode[] = [];
  let last = 0;
  Array.from(text.matchAll(AUTO)).forEach((m, i) => {
    const idx = m.index ?? 0;
    if (idx > last) out.push(text.slice(last, idx));
    const tok = m[0];
    if (m[1]) {
      out.push(
        <span key={i} className={`rounded border px-1 py-px text-[10px] font-extrabold ${t.tone.plain}`}>
          {tok}
        </span>
      );
    } else if (m[2]) {
      out.push(
        <span key={i} className={`font-extrabold tabular-nums ${t.link}`}>
          {tok}
        </span>
      );
    } else {
      out.push(
        <span key={i} className={`rounded border px-1 py-px font-extrabold ${t.tone[toneOf(tok)]}`}>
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
  const t = useTheme();
  const clean = text.replace(/\*\*\s*$/, "").replace(/`/g, "");
  const parts = clean.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return (
    <>
      {parts.map((p, i) =>
        p.length > 4 && p.startsWith("**") && p.endsWith("**") ? (
          <strong key={i} className={`rounded border px-1 py-px font-extrabold ${t.tone[toneOf(p.slice(2, -2))]}`}>
            {p.slice(2, -2)}
          </strong>
        ) : (
          <Auto key={i} text={p.replace(/\*\*/g, "")} />
        )
      )}
    </>
  );
}

function AiRich({ text }: { text: string }) {
  const t = useTheme();
  return (
    <div className="space-y-2">
      {parseAi(text).map((s, si) => {
        const key = themeOf(s.title);
        const th = t.section[key];
        return (
          <section key={si} className={`rounded-lg border border-l-4 px-3 py-2.5 ${th.box}`}>
            {s.title && (
              <h4 className={`mb-2 flex items-center gap-1.5 ${LABEL} ${th.head}`}>
                <LineIcon d={ICON[key]} />
                {s.title}
              </h4>
            )}
            <div className={`space-y-1.5 text-[11px] font-semibold leading-relaxed ${t.body}`}>
              {s.blocks.map((b, bi) => {
                if (b.kind === "num") {
                  return (
                    <div key={bi} className="flex items-start gap-2 sm:ml-[108px]">
                      <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-black text-white ${th.dot}`}>{b.n}</span>
                      <span className="min-w-0 flex-1 break-words">
                        <RichInline text={b.text} />
                      </span>
                    </div>
                  );
                }
                if (b.kind === "sub") {
                  return (
                    <div key={bi} className="ml-4 flex gap-2 sm:ml-5">
                      <span className={`shrink-0 ${t.muted}`}>–</span>
                      <span className="min-w-0 flex-1 break-words">
                        <RichInline text={b.text} />
                      </span>
                    </div>
                  );
                }
                if (b.kind === "bullet") {
                  const lab = b.text.match(/^\*\*([^*]+?)\s*:\s*\*\*\s*(.*)$/) || b.text.match(/^\*\*([^*]+?)\*\*\s*:\s*(.*)$/);
                  if (lab) {
                    return (
                      <div key={bi} className="flex flex-col sm:flex-row sm:gap-3">
                        <span className={`shrink-0 pt-0.5 sm:w-24 ${LABEL} ${th.head}`}>{lab[1]}</span>
                        <span className="min-w-0 flex-1 break-words">
                          <RichInline text={lab[2]} />
                        </span>
                      </div>
                    );
                  }
                  return (
                    <div key={bi} className="flex gap-2">
                      <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${th.dot}`} />
                      <span className="min-w-0 flex-1 break-words">
                        <RichInline text={b.text} />
                      </span>
                    </div>
                  );
                }
                return (
                  <p key={bi} className="break-words">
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

function WeeklyChart({ labels, values, plan, liveIndex }: { labels: string[]; values: number[]; plan: number; liveIndex: number }) {
  const c = useTheme().chart;
  const W = 520;
  const H = 210;
  const padX = 8;
  const top = 30;
  const bottom = 22;
  const innerH = H - top - bottom;
  const max = Math.max(plan * 1.2, ...values, 1);
  const slot = (W - padX * 2) / values.length;
  const barW = slot * 0.56;
  const y = (v: number) => top + innerH - (v / max) * innerH;
  const planY = y(plan);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full max-h-full w-full" role="img" aria-label="Production output per day versus plan">
      {[0.25, 0.5, 0.75, 1].map((g) => (
        <line key={g} x1={padX} x2={W - padX} y1={top + innerH * (1 - g)} y2={top + innerH * (1 - g)} stroke={c.grid} />
      ))}
      {values.map((v, i) => {
        const x = padX + slot * i + (slot - barW) / 2;
        const live = i === liveIndex;
        return (
          <g key={i}>
            <title>{`${labels[i]}: ${n0(v)} pcs`}</title>
            <rect x={x} y={y(v)} width={barW} height={Math.max(0, top + innerH - y(v))} rx="3" fill={live ? c.barLive : c.bar} className={live ? "animate-pulse" : ""} />
            <text x={x + barW / 2} y={Math.max(top - 6, y(v) - 5)} textAnchor="middle" fontSize="10" fill={c.value} fontWeight="800">
              {(v / 1000).toFixed(1)}k
            </text>
            <text x={x + barW / 2} y={H - 6} textAnchor="middle" fontSize="10" fill={live ? c.axisLive : c.axis} fontWeight={live ? "800" : "600"}>
              {labels[i]}
            </text>
          </g>
        );
      })}
      <line x1={padX} x2={W - padX} y1={planY} y2={planY} stroke={c.plan} strokeWidth="1.2" strokeDasharray="5 4" />
      <text x={padX} y={12} fontSize="10" fill={c.planText} fontWeight="800">
        - - DAILY PLAN {(plan / 1000).toFixed(1)}k
      </text>
    </svg>
  );
}

function ThroughputChart({ data, nominal }: { data: number[]; nominal: number }) {
  const c = useTheme().chart;
  const W = 400;
  const H = 210;
  const pad = 6;
  const top = 28;
  const bottom = 8;
  const innerH = H - top - bottom;
  const max = Math.max(nominal * 1.25, ...data, 1);
  const denom = Math.max(1, data.length - 1);
  const x = (i: number) => pad + (i / denom) * (W - pad * 2);
  const y = (v: number) => top + innerH - (v / max) * innerH;
  const line = data.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${pad},${top + innerH} ${line} ${W - pad},${top + innerH}`;
  const last = data[data.length - 1] ?? 0;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full max-h-full w-full" role="img" aria-label="Live throughput per minute">
      <defs>
        <linearGradient id="thrGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={c.line} stopOpacity="0.35" />
          <stop offset="100%" stopColor={c.line} stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((g) => (
        <line key={g} x1={pad} x2={W - pad} y1={top + innerH * g} y2={top + innerH * g} stroke={c.grid} />
      ))}
      <polygon points={area} fill="url(#thrGrad)" />
      <polyline points={line} fill="none" stroke={c.line} strokeWidth="2" strokeLinejoin="round" />
      <line x1={pad} x2={W - pad} y1={y(nominal)} y2={y(nominal)} stroke={c.plan} strokeDasharray="5 4" />
      <circle cx={x(data.length - 1)} cy={y(last)} r="3.5" fill={c.line} />
      <text x={pad} y={12} fontSize="11" fill={c.planText} fontWeight="800">
        - - TARGET {Math.round(nominal)}
      </text>
      <text x={W - pad} y={12} textAnchor="end" fontSize="12" fill={c.axisLive} fontWeight="900">
        {last} pcs/min
      </text>
    </svg>
  );
}

const GUIDE_TEXT: Record<1 | 2 | 3, { title: string; hint: string }> = {
  1: { title: "Click AI Summary", hint: "Klik tombol AI Summary untuk membuat ringkasan produksi dari data mesin saat ini." },
  2: { title: "Read the Summary", hint: "Baca Status, Output, OEE, Mesin Bermasalah, dan Aksi Prioritas. Setelah selesai, klik Lanjut." },
  3: { title: "Close the Summary", hint: "Klik tombol Close untuk kembali ke dashboard." },
};

function GuideRing({ rounded = "rounded-xl" }: { rounded?: string }) {
  return <span aria-hidden="true" className={`pointer-events-none absolute -inset-1 z-[89] animate-pulse border-2 border-blue-500 shadow-[0_0_0_4px_rgba(59,130,246,0.3)] ${rounded}`} />;
}

function GuideBubble({ step, arrow, className = "", nextLabel, nextDisabled, onNext, onBack, onSkip }: { step: 1 | 2 | 3; arrow: "up" | "down"; className?: string; nextLabel?: string; nextDisabled?: boolean; onNext?: () => void; onBack?: () => void; onSkip: () => void }) {
  const t = useTheme();
  const copy = GUIDE_TEXT[step];
  return (
    <div role="status" className={`z-[95] rounded-xl border p-3 text-left shadow-2xl ring-1 ${t.box} ${t.ring} ${className}`}>
      <div className="flex items-center gap-2">
        <LineIcon d={ICON[arrow]} className={`h-4 w-4 animate-bounce ${t.link}`} />
        <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-extrabold ${t.tone.info}`}>Step {step} / 3</span>
        <span className="ml-auto flex items-center gap-1" aria-hidden="true">
          {[1, 2, 3].map((n) => (
            <span key={n} className={`h-1.5 rounded-full ${n === step ? "w-4 bg-blue-600" : "w-1.5 bg-slate-400/50"}`} />
          ))}
        </span>
      </div>
      <p className={`mt-2 text-xs font-extrabold ${t.strong}`}>{copy.title}</p>
      <p className={`mt-0.5 text-[10px] font-medium leading-relaxed ${t.label}`}>{copy.hint}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={onSkip} className={`mr-auto text-[10px] font-bold hover:underline ${t.muted}`}>
          Lewati
        </button>
        {onBack && (
          <button type="button" onClick={onBack} className={`${BTN} !h-7 ${t.btnGhost}`}>
            Kembali
          </button>
        )}
        {onNext && (
          <button type="button" onClick={onNext} disabled={nextDisabled} className={`${BTN} !h-7 border-blue-600 bg-blue-600 text-white hover:bg-blue-700`}>
            {nextLabel}
          </button>
        )}
      </div>
    </div>
  );
}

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
  const [mode, setMode] = useState<ThemeMode>("light");
  const [guide, setGuide] = useState<GuideStep>(0);
  const [guideAlign, setGuideAlign] = useState<{ right: boolean; above: boolean }>({ right: true, above: false });
  const reqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aiBtnRef = useRef<HTMLDivElement | null>(null);
  const t = THEMES[mode];

  useEffect(() => {
    const saved = readStorage("theme") ?? readStorage(THEME_KEY);
    if (saved === "light" || saved === "dark") setMode(saved);
    else setMode(document.documentElement.classList.contains("dark") ? "dark" : "light");
    if (!readStorage(GUIDE_KEY)) setGuide(1);
    const onThemeEvent = (e: Event) => {
      const next = (e as CustomEvent<{ theme?: ThemeMode }>).detail?.theme;
      if (next === "light" || next === "dark") setMode(next);
    };
    const onStorage = (e: StorageEvent) => {
      if ((e.key === "theme" || e.key === THEME_KEY) && (e.newValue === "light" || e.newValue === "dark")) {
        setMode(e.newValue);
      }
    };
    window.addEventListener("themechange", onThemeEvent);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("themechange", onThemeEvent);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (guide !== 1) return;
    const updateAlign = () => {
      const el = aiBtnRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const bubbleWidth = 288;
      const bubbleHeight = 160;
      const margin = 12;
      const right = rect.right >= bubbleWidth + margin;
      const above = rect.bottom + bubbleHeight + margin > window.innerHeight && rect.top > bubbleHeight + margin;
      setGuideAlign({ right, above });
    };
    updateAlign();
    window.addEventListener("scroll", updateAlign, true);
    window.addEventListener("resize", updateAlign);
    const timer = window.setTimeout(updateAlign, 350);
    return () => {
      window.removeEventListener("scroll", updateAlign, true);
      window.removeEventListener("resize", updateAlign);
      window.clearTimeout(timer);
    };
  }, [guide]);

  useEffect(() => {
    if (guide === 1 && aiBtnRef.current) {
      aiBtnRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [guide]);

  const changeMode = (next: ThemeMode) => {
    setMode(next);
    writeStorage(THEME_KEY, next);
    writeStorage("theme", next);
    window.dispatchEvent(new CustomEvent("themechange", { detail: { theme: next } }));
  };

  const finishGuide = useCallback(() => {
    setGuide(0);
    writeStorage(GUIDE_KEY, "1");
  }, []);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => {
      const next = step(simRef.current);
      simRef.current = next;
      setSim(next);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [live]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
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

  const weeklyValues = range === "This Week" ? [...THIS_WEEK_RATIO.map((r) => r * metrics.plan), metrics.output] : LAST_WEEK_RATIO.map((r) => r * metrics.plan);

  const nominalRate = useMemo(() => sim.machines.reduce((s, m) => s + (m.uph * 0.9) / 60, 0), [sim.machines]);

  const shift = now ? (now.getHours() >= 7 && now.getHours() < 15 ? "Shift 1" : now.getHours() >= 15 && now.getHours() < 23 ? "Shift 2" : "Shift 3") : "Shift -";
  const selected = selectedId ? sim.machines.find((m) => m.id === selectedId) ?? null : null;
  const visibleAlerts = sim.alerts.slice(0, showAllAlerts ? 40 : 5);

  const injectFault = () => {
    const cur = simRef.current;
    const cands = cur.machines.map((m, i) => (m.status === "running" && m.temp <= m.limit ? i : -1)).filter((i) => i >= 0);
    if (!cands.length) return;
    const i = cands[Math.floor(Math.random() * cands.length)];
    const m = cur.machines[i];
    const temp = m.limit + Math.max(1, m.limit - m.baseTemp) * 0.55;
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
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    setAi((p) => ({ ...p, open: false, loading: false }));
    if (guide === 3) finishGuide();
    else if (guide === 2) setGuide(1);
  }, [guide, finishGuide]);

  useEffect(() => {
    if (!ai.open && guide === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (ai.open) closeAi();
      else finishGuide();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ai.open, guide, closeAi, finishGuide]);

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
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    const controller = new AbortController();
    abortRef.current = controller;
    timeoutRef.current = setTimeout(() => controller.abort(), 45000);

    setCopied(false);
    setGuide((g) => (g === 1 ? 2 : g));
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
      setAi((p) => ({ ...p, loading: false, text: data.reply as string, source: "ai", note: "Generated by Terra AI" }));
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
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    }
  }, []);

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(ai.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      return;
    }
  };

  const offline = metrics.down + metrics.maint;
  const qualityPct = metrics.quality * 100;
  const alertTone: Record<AlertType, { dot: string; icon: string }> = {
    error: { dot: "bg-rose-500", icon: "×" },
    warning: { dot: "bg-amber-500", icon: "!" },
    success: { dot: "bg-emerald-500", icon: "✓" },
    info: { dot: "bg-blue-500", icon: "i" },
  };

  const kpis: { label: string; value: string; meta: string; tone: Tone; dot: string }[] = [
    { label: "Total Output", value: n0(metrics.output), meta: `${p1(metrics.planPct)}% of plan`, tone: "info", dot: "bg-blue-500" },
    { label: "Active Machines", value: `${metrics.running}/${metrics.total}`, meta: offline > 0 ? `× ${offline} Offline · ${metrics.idle} Idle` : `✓ All Online · ${metrics.idle} Idle`, tone: offline > 0 ? "bad" : "good", dot: "bg-emerald-500" },
    { label: "Quality (OQC)", value: `${qualityPct.toFixed(1)}%`, meta: `${qualityPct >= QUALITY_TARGET ? "✓" : "×"} Target ${QUALITY_TARGET}%`, tone: qualityPct >= QUALITY_TARGET ? "good" : "bad", dot: "bg-teal-500" },
    { label: "Pending Maint.", value: String(metrics.pending), meta: metrics.pending > 0 ? "! Needs Attention" : "✓ On Schedule", tone: metrics.pending > 0 ? "warn" : "good", dot: "bg-amber-500" },
    { label: "OEE", value: `${p1(metrics.oee)}%`, meta: metrics.oee >= 0.75 ? "✓ Healthy" : "! Below 75%", tone: metrics.oee >= 0.75 ? "good" : "warn", dot: "bg-indigo-500" },
    { label: "Availability", value: `${p1(metrics.availability)}%`, meta: "Run / Available", tone: "plain", dot: "bg-sky-500" },
    { label: "Performance", value: `${p1(metrics.avgPerf)}%`, meta: "Avg Speed", tone: "plain", dot: "bg-violet-500" },
    { label: "Energy Load", value: `${n0(metrics.energy)} kW`, meta: "Live Power", tone: "plain", dot: "bg-orange-500" },
    { label: "NG Parts", value: n0(metrics.reject), meta: "Reject Today", tone: metrics.reject > 0 ? "bad" : "good", dot: "bg-rose-500" },
  ];

  return (
    <ThemeContext.Provider value={t}>
      <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />
      <div className={`pm-root flex min-h-[100dvh] w-full min-w-0 flex-col gap-2.5 p-2.5 font-sans text-sm antialiased transition-colors sm:gap-3 sm:p-3 xl:h-[100dvh] xl:min-h-[620px] xl:overflow-hidden ${t.root}`}>
        {guide === 1 && <div className="fixed inset-0 z-[88] bg-slate-950/60" aria-hidden="true" />}

        <header className={`sticky top-16 flex flex-none flex-col justify-between gap-2 rounded-xl border px-3 py-2 lg:flex-row lg:items-center xl:static xl:backdrop-blur-none ${guide === 1 ? "z-[89]" : "z-30 backdrop-blur-md"} ${t.header}`}>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <h2 className={`text-sm font-black uppercase tracking-tight ${t.strong}`}>Production Monitoring</h2>
              <span role="status" className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-extrabold ${live ? t.tone.good : t.tone.plain}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${live ? "animate-pulse bg-emerald-500" : "bg-slate-400"}`} />
                {live ? "IoT LIVE" : "PAUSED"}
              </span>
              {mode === "dark" && <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${t.tone.info}`}>✦ AI Core Online</span>}
            </div>
            <p className={`truncate text-[10px] font-medium tabular-nums ${t.label}`}>
              {now ? now.toLocaleTimeString("en-GB") : "--:--:--"} · {shift} · tick #{sim.tick} · {metrics.total} machines · {LINES.length} lines
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <Segmented
              label="Theme"
              value={mode}
              onChange={changeMode}
              options={[
                { value: "light", label: "Light", icon: <LineIcon d={ICON.sun} className="h-3 w-3" /> },
                { value: "dark", label: "Dark AI", icon: <LineIcon d={ICON.moon} className="h-3 w-3" /> },
              ]}
            />
            <button type="button" onClick={() => setGuide(1)} className={`${BTN} ${t.btnGhost}`} title="Tampilkan lagi panduan langkah">
              Guide
            </button>
            <button type="button" onClick={() => setLive((v) => !v)} className={`${BTN} ${t.btnGhost}`}>
              {live ? "Pause" : "Resume"}
            </button>
            <button type="button" onClick={injectFault} className={`${BTN} ${t.btnWarn}`} title="Memicu lonjakan suhu pada satu mesin acak untuk menguji alert dan AI Summary">
              Simulate Fault
            </button>
            <div ref={aiBtnRef} className={`relative ${guide === 1 ? "z-[92]" : ""}`}>
              <button type="button" onClick={generateSummary} className={`${BTN} relative z-[91] border-transparent ${t.cta}`}>
                <SparkIcon />
                AI Summary
              </button>
              {guide === 1 && <GuideRing />}
              {guide === 1 && (
                <GuideBubble
                  step={1}
                  arrow={guideAlign.above ? "down" : "up"}
                  onSkip={finishGuide}
                  className={`hidden sm:block sm:absolute sm:w-72 sm:max-w-[calc(100vw-24px)] ${
                    guideAlign.right ? "sm:right-0 sm:left-auto" : "sm:left-0 sm:right-auto"
                  } ${
                    guideAlign.above ? "sm:bottom-full sm:top-auto sm:mb-3" : "sm:top-full sm:bottom-auto sm:mt-3"
                  }`}
                />
              )}
            </div>
          </div>
        </header>

        {guide === 1 && (
          <GuideBubble
            step={1}
            arrow="up"
            onSkip={finishGuide}
            className="fixed inset-x-3 bottom-3 sm:hidden"
          />
        )}

        <div className="grid flex-none grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9">
          {kpis.map((k) => (
            <div key={k.label} className={`min-w-0 rounded-lg border px-2.5 py-1.5 ${t.card}`} title={`${k.label}: ${k.value} (${k.meta})`}>
              <p className={`flex items-center gap-1.5 truncate ${LABEL} ${t.label}`}>
                <span className={`h-2 w-2 shrink-0 rounded-full ${k.dot}`} />
                {k.label}
              </p>
              <p className={`mt-0.5 truncate text-base font-black tabular-nums ${t.strong}`}>{k.value}</p>
              <span className={`inline-block max-w-full truncate rounded-full border px-1.5 text-[8px] font-extrabold ${t.tone[k.tone]}`}>{k.meta}</span>
            </div>
          ))}
        </div>

        <main className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 sm:gap-3 lg:grid-cols-12 xl:grid-rows-2">
          <Card
            className="h-56 sm:h-64 lg:col-span-6 xl:col-span-5 xl:h-auto"
            title="Production Output (Weekly)"
            right={
              <Segmented
                label="Week range"
                value={range}
                onChange={setRange}
                options={[
                  { value: "This Week", label: "This Week" },
                  { value: "Last Week", label: "Last Week" },
                ]}
              />
            }
          >
            <WeeklyChart labels={range === "This Week" ? dayLabels.thisWeek : dayLabels.lastWeek} values={weeklyValues} plan={metrics.plan} liveIndex={range === "This Week" ? 6 : -1} />
          </Card>

          <Card className="h-56 sm:h-64 lg:col-span-6 xl:col-span-4 xl:h-auto" title="Live Throughput" right={<span className={`text-[9px] font-medium ${t.muted}`}>update tiap {TICK_MS / 1000} detik</span>}>
            <ThroughputChart data={sim.history} nominal={nominalRate} />
          </Card>

          <Card
            className="h-60 sm:h-64 lg:col-span-12 xl:col-span-3 xl:h-auto"
            title="Recent Alerts"
            bodyClassName="custom-scrollbar space-y-1.5 overflow-y-auto"
            right={
              <button type="button" aria-pressed={showAllAlerts} onClick={() => setShowAllAlerts((v) => !v)} className={`shrink-0 text-[10px] font-bold hover:underline ${t.link}`}>
                {showAllAlerts ? "Show Less" : "View All"}
              </button>
            }
          >
            {visibleAlerts.map((alert) => (
              <div key={alert.id} className={`flex items-start gap-2 rounded-lg border px-2 py-1.5 ${t.box}`}>
                <span className={`mt-px flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-[9px] font-black text-white ${alertTone[alert.type].dot}`} title={alert.type}>
                  {alertTone[alert.type].icon}
                </span>
                <p className={`min-w-0 flex-1 break-words text-[10px] font-semibold leading-snug ${t.body}`}>{alert.msg}</p>
                <span className={`shrink-0 text-[9px] tabular-nums ${t.muted}`}>{alert.time}</span>
              </div>
            ))}
          </Card>

          <Card className="lg:col-span-12 xl:col-span-5" title="Production Lines" bodyClassName="custom-scrollbar overflow-auto !p-0">
            <table className="w-full min-w-[460px] border-separate border-spacing-0 text-left text-[11px]">
              <thead className={`sticky top-0 z-10 ${t.tableHead}`}>
                <tr className="text-[10px] uppercase tracking-wide">
                  {["Line", "Run", "Output", "Plan Progress", "NG", "Temp"].map((h) => (
                    <th key={h} className={`whitespace-nowrap border-b px-2.5 py-1.5 font-extrabold ${t.divider}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className={t.body}>
                {metrics.lines.map((l) => {
                  const pct = l.plan > 0 ? l.output / l.plan : 0;
                  const ng = l.output ? l.reject / l.output : 0;
                  const cell = `whitespace-nowrap border-b px-2.5 py-1 ${t.divider}`;
                  return (
                    <tr key={l.def.code} className={`transition-colors ${t.rowHover}`}>
                      <td className={`${cell} max-w-[150px]`} title={`${l.def.name} (${l.def.code})`}>
                        <p className={`truncate font-extrabold ${t.strong}`}>{l.def.name}</p>
                      </td>
                      <td className={`${cell} tabular-nums`}>
                        <span className={`rounded-full border px-1.5 text-[9px] font-extrabold ${l.running < l.total ? t.tone.warn : t.tone.good}`}>
                          {l.running < l.total ? "!" : "✓"} {l.running}/{l.total}
                        </span>
                      </td>
                      <td className={`${cell} font-extrabold tabular-nums ${t.strong}`}>{n0(l.output)}</td>
                      <td className={`${cell} w-32`}>
                        <div className="flex items-center gap-2">
                          <div className={`h-1.5 flex-1 overflow-hidden rounded-full ${t.track}`}>
                            <div className={`h-full transition-all duration-700 ${pct >= 0.5 ? "bg-blue-500" : "bg-amber-500"}`} style={{ width: `${Math.min(100, pct * 100)}%` }} />
                          </div>
                          <span className="w-7 text-right text-[10px] tabular-nums">{(pct * 100).toFixed(0)}%</span>
                        </div>
                      </td>
                      <td className={`${cell} font-bold tabular-nums ${ng * 100 > 100 - QUALITY_TARGET ? "text-rose-500" : ""}`}>{(ng * 100).toFixed(1)}%</td>
                      <td className={`${cell} tabular-nums`}>{l.avgTemp ? `${Math.round(l.avgTemp)}°C` : "-"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          <Card className="lg:col-span-8 xl:col-span-4" title="Machine Floor Map (IoT)" bodyClassName="custom-scrollbar flex flex-col gap-1.5 overflow-auto !py-2">
            <div className={`flex flex-wrap gap-x-2.5 gap-y-1 text-[9px] font-bold ${t.label}`}>
              {(["running", "idle", "down", "maintenance", "overheat"] as VisualStatus[]).map((s) => (
                <span key={s} className="inline-flex items-center gap-1">
                  <span className={`h-2 w-2 rounded-full ${t.status[s].dot}`} />
                  {t.status[s].icon} {t.status[s].label}
                </span>
              ))}
            </div>
            {LINES.map((L) => (
              <div key={L.code} className="flex items-start gap-2">
                <div className={`w-9 shrink-0 pt-1.5 ${LABEL} ${t.label}`} title={L.name}>{L.code}</div>
                <div className="flex flex-1 flex-wrap gap-1">
                  {sim.machines
                    .filter((m) => m.line === L.code)
                    .map((m) => {
                      const s = t.status[visualStatus(m)];
                      const no = m.id.split("-").pop();
                      const info = `${machineLabel(m)} · ${s.label} · ${Math.round(m.temp)}°C`;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setSelectedId(m.id)}
                          title={info}
                          aria-label={info}
                          aria-pressed={selectedId === m.id}
                          className={`h-8 w-8 rounded-md border text-center leading-none transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 sm:h-7 sm:w-7 ${s.tile} ${selectedId === m.id ? `ring-2 ${t.ring}` : ""}`}
                        >
                          <span className="block text-[9px] font-extrabold tabular-nums">{no}</span>
                          <span className="block text-[8px] font-black" aria-hidden="true">{s.icon}</span>
                        </button>
                      );
                    })}
                </div>
              </div>
            ))}
          </Card>

          <Card className="lg:col-span-4 xl:col-span-3" title="Machine Telemetry" right={selected ? <StatusBadge status={visualStatus(selected)} /> : null} bodyClassName="custom-scrollbar overflow-auto">
            {selected ? (
              <div>
                <p className={`truncate text-[11px] font-extrabold ${t.strong}`} title={machineLabel(selected)}>
                  {selected.id} · <span className={`font-semibold ${t.label}`}>{machineLabel(selected)}</span>
                </p>
                <dl className="mt-2 grid grid-cols-2 gap-1.5">
                  {[
                    ["Temperature", `${Math.round(selected.temp)} / ${selected.limit}°C`],
                    ["Pressure", `${Math.round(selected.pressure)} bar`],
                    ["Cycle Time", `${(3600 / selected.uph).toFixed(1)} s/pc`],
                    ["Performance", selected.status === "running" ? `${(selected.perf * 100).toFixed(0)}%` : "-"],
                    ["Power", `${selected.kw} kW rated`],
                    ["Output", n0(selected.output)],
                    ["NG", `${n0(selected.reject)} (${selected.output ? ((selected.reject / selected.output) * 100).toFixed(1) : "0.0"}%)`],
                    ["Wear", `${selected.wear.toFixed(0)}%`],
                  ].map(([k, v]) => (
                    <div key={k} className={`rounded-lg border px-2 py-1 ${t.box}`}>
                      <dt className={`text-[8px] font-extrabold uppercase tracking-wider ${t.muted}`}>{k}</dt>
                      <dd className={`text-[11px] font-bold tabular-nums ${k === "Temperature" && isHot(selected) ? "text-rose-500" : t.strong}`}>{v}</dd>
                    </div>
                  ))}
                </dl>
                <div className={`mt-2 h-1.5 overflow-hidden rounded-full ${t.track}`} role="progressbar" aria-label="Wear" aria-valuenow={Math.round(selected.wear)} aria-valuemin={0} aria-valuemax={100}>
                  <div className={`h-full transition-all duration-700 ${selected.wear >= 80 ? "bg-amber-500" : "bg-blue-500"}`} style={{ width: `${selected.wear}%` }} />
                </div>
              </div>
            ) : (
              <div className={`flex h-full flex-col items-center justify-center rounded-lg border border-dashed p-4 text-center ${t.box}`}>
                <p className={`${LABEL} ${t.label}`}>No Machine Selected</p>
                <p className={`mt-1 text-[10px] font-medium ${t.muted}`}>Klik salah satu mesin pada floor map untuk melihat telemetri sensor.</p>
              </div>
            )}
          </Card>
        </main>

        {ai.open && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-2 backdrop-blur-sm sm:p-3" onClick={guide ? undefined : closeAi} role="presentation">
            <div role="dialog" aria-modal="true" aria-labelledby="ai-summary-title" className={`flex max-h-[calc(100dvh-1rem)] w-full max-w-2xl flex-col rounded-xl border shadow-2xl sm:max-h-[92dvh] ${t.modal}`} onClick={(e) => e.stopPropagation()}>
              <div className={`flex flex-none items-center justify-between gap-2 rounded-t-xl border-b px-3 py-2 sm:gap-3 sm:px-4 ${t.modalHead}`}>
                <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
                  <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${t.ctaIcon}`}>
                    <SparkIcon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 id="ai-summary-title" className={`truncate text-xs font-black tracking-tight sm:text-sm ${t.strong}`}>Production Key Points</h3>
                    <p className={`truncate text-[10px] font-medium tabular-nums ${t.label}`}>Snapshot IoT · {ai.stamp}</p>
                  </div>
                </div>
                <button type="button" onClick={closeAi} aria-label="Close" title="Tutup (Esc)" className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${t.btnGhost}`}>
                  <LineIcon d={ICON.close} />
                </button>
              </div>

              <div className="custom-scrollbar flex flex-none gap-1.5 overflow-x-auto px-3 pt-2.5 sm:flex-wrap sm:overflow-visible sm:px-4 sm:pt-3">
                {ai.chips.map((c) => (
                  <span key={c.label} className={`shrink-0 whitespace-nowrap rounded-lg border px-2 py-1 text-[10px] ${t.box}`}>
                    <span className={`${LABEL} ${t.muted}`}>{c.label}</span> <strong className={`font-extrabold tabular-nums ${t.strong}`}>{c.value}</strong>
                  </span>
                ))}
              </div>

              {guide === 2 && (
                <GuideBubble
                  step={2}
                  arrow="down"
                  onSkip={finishGuide}
                  onNext={() => setGuide(3)}
                  nextLabel={ai.loading ? "Menunggu..." : "Lanjut"}
                  nextDisabled={ai.loading}
                  className="mx-3 mt-2.5 flex-none sm:mx-4 sm:mt-3"
                />
              )}

              <div className="relative m-2.5 flex min-h-0 flex-1 flex-col sm:m-3">
                {guide === 2 && <GuideRing />}
                <div className="custom-scrollbar min-h-[110px] flex-1 overflow-y-auto p-1 sm:min-h-[120px]">
                  {ai.loading ? (
                    <div className="space-y-2" aria-live="polite">
                      <p className={`flex items-center gap-2 ${LABEL} ${t.link}`}>
                        <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
                        Menganalisis telemetri {metrics.total} mesin…
                      </p>
                      {[92, 80, 86, 64, 74].map((w, i) => (
                        <div key={i} className={`h-3 animate-pulse rounded ${t.track}`} style={{ width: `${w}%` }} />
                      ))}
                    </div>
                  ) : (
                    <>
                      <AiRich text={ai.text} />
                      {ai.source && <p className={`mt-2 break-words rounded-md border px-2.5 py-1.5 text-[10px] font-bold ${ai.source === "ai" ? t.tone.good : t.tone.warn}`}>{ai.note}</p>}
                    </>
                  )}
                </div>
              </div>

              <div className={`relative flex flex-none flex-wrap items-center justify-between gap-2 rounded-b-xl border-t px-3 py-2 sm:px-4 sm:py-2.5 ${t.modalHead}`}>
                <p className={`hidden text-[10px] font-medium sm:block ${t.muted}`}>Data berasal dari simulasi telemetri · tekan Esc untuk menutup</p>
                <div className="ml-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <button type="button" onClick={copySummary} disabled={ai.loading || !ai.text} className={`${BTN} ${t.btnGhost}`}>
                    {copied ? "Copied" : "Copy"}
                  </button>
                  <button type="button" onClick={generateSummary} disabled={ai.loading} className={`${BTN} ${t.btnGhost}`}>
                    Regenerate
                  </button>
                  <div className="relative">
                    <button type="button" onClick={closeAi} className={`${BTN} relative z-[91] ${t.btnDark}`}>
                      Close
                    </button>
                    {guide === 3 && <GuideRing />}
                  </div>
                </div>
                {guide === 3 && (
                  <GuideBubble
                    step={3}
                    arrow="down"
                    onSkip={finishGuide}
                    onBack={() => setGuide(2)}
                    className="absolute inset-x-2 bottom-full mb-2 max-w-[calc(100vw-2rem)] sm:inset-x-auto sm:right-3 sm:w-72"
                  />
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </ThemeContext.Provider>
  );
}
