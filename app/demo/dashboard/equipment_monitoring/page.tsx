"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

/* ============================================================================
 * TYPES
 * ========================================================================== */
type MStatus = "active" | "idle" | "maintenance" | "breakdown";
type Kind = "electrical" | "mechanical";
type Cat = "electrical" | "mechanical" | "production" | "safety";
type Cond = "normal" | "warning" | "critical" | "breakdown" | "offline";
type AlertType = "error" | "warning" | "success" | "info";
type Level = "KRITIS" | "WASPADA" | "NORMAL";
type Tone = "bad" | "good" | "warn" | "info" | "plain";

interface Machine {
  code: string;
  tag: string;
  name: string;
  area: string;
  kind: Kind;
  status: MStatus;
  health: number; // 0..100
  vib: number; // mm/s
  temp: number; // °C (motor / body)
  load: number; // %
  hours: number; // runtime
  vibBase: number;
  tempBase: number;
  baseLoad: number;
  downSince: number | null;
  fault: string;
}

interface LogEntry {
  id: number;
  tag: string;
  machine: string;
  tech: string;
  task: string;
  date: string;
  status: "Selesai" | "Proses";
}

interface HistEntry {
  id: number;
  tag: string;
  machine: string;
  tech: string;
  desc: string;
  action: string;
  date: string;
  detail: string;
}

interface AlertItem {
  id: number;
  time: string;
  msg: string;
  type: AlertType;
}

interface Down {
  hours: number;
  count: number;
}

interface Progress {
  done: number;
  planned: number;
}

interface Sim {
  tick: number;
  nextId: number;
  machines: Machine[];
  maintLogs: LogEntry[];
  history: HistEntry[];
  alerts: AlertItem[];
  customJobs: number;
  pmToday: number;
  pmDone: number;
  approvals: number;
  spare: { electrical: number; mechanical: number; rtu: number };
  permit: { approved: number; pending: number };
  abn: Record<Kind, number>;
  tools: number;
  down: Record<Kind, Down>;
  cats: Record<Cat, Progress>;
}

interface Metrics {
  total: number;
  active: number;
  idle: number;
  maint: number;
  broken: number;
  avgHealth: number;
  availability: number;
  dtAll: number;
  dtMech: number;
  dtElec: number;
  spareTotal: number;
  abnTotal: number;
  permitTotal: number;
  critical: number;
  warning: number;
  issues: Machine[];
  level: Level;
}

interface AiChip {
  label: string;
  value: string;
  tone: Tone;
}

interface AiState {
  open: boolean;
  loading: boolean;
  text: string;
  source: "ai" | "fallback" | null;
  note: string;
  stamp: string;
  level: Level;
  chips: AiChip[];
}

/* ============================================================================
 * CONSTANTS
 * ========================================================================== */
const TICK_MS = 2500;
const TICK_HOURS = 0.25; // 1 tick = 15 menit waktu simulasi
const AI_MODEL = "glm-5.3-flash"; // model yang dikirim ke /api/chat
const VIB_WARN = 4.5; // mm/s
const VIB_ALARM = 7.1; // mm/s

const TECHS = ["Nurvandy", "Sigit Setiyono", "Koko Abdul Kohar", "Rahmat Hidayat", "Dedi Prasetyo", "Agus Salim"];

const DEFS: { code: string; name: string; area: string; kind: Kind; vib: number; temp: number; load: number }[] = [
  { code: "WGH-01", name: "LIME WEIGHING", area: "Mixing", kind: "electrical", vib: 1.1, temp: 48, load: 62 },
  { code: "WGH-02", name: "CEMENT WEIGHING", area: "Mixing", kind: "electrical", vib: 1.2, temp: 46, load: 60 },
  { code: "MIX-01", name: "SLURRY MIXER", area: "Mixing", kind: "mechanical", vib: 2.6, temp: 68, load: 78 },
  { code: "MLL-01", name: "BALL MILL", area: "Raw Material", kind: "mechanical", vib: 3.1, temp: 74, load: 82 },
  { code: "CNV-01", name: "BELT CONVEYOR", area: "Raw Material", kind: "mechanical", vib: 1.8, temp: 52, load: 65 },
  { code: "CUT-01", name: "CUTTING BOARD REFEEDING", area: "Cutting", kind: "electrical", vib: 1.9, temp: 58, load: 70 },
  { code: "CRN-01", name: "AUTOMATIC CRANE CAKE DIVIDER", area: "Cutting", kind: "mechanical", vib: 2.2, temp: 56, load: 72 },
  { code: "TRC-01", name: "TRANSFER CAR CUTTING", area: "Cutting", kind: "electrical", vib: 1.7, temp: 54, load: 66 },
  { code: "TRC-02", name: "TRANSFER CAR AUTOCLAVE", area: "Autoclave", kind: "electrical", vib: 1.7, temp: 55, load: 64 },
  { code: "ATC-01", name: "AUTOCLAVE 1", area: "Autoclave", kind: "mechanical", vib: 1.4, temp: 72, load: 88 },
  { code: "ATC-02", name: "AUTOCLAVE 2", area: "Autoclave", kind: "mechanical", vib: 1.4, temp: 72, load: 88 },
  { code: "ATC-03", name: "AUTOCLAVE 3", area: "Autoclave", kind: "mechanical", vib: 1.4, temp: 72, load: 88 },
  { code: "BLR-01", name: "STEAM BOILER", area: "Utility", kind: "mechanical", vib: 2.4, temp: 78, load: 85 },
  { code: "CMP-01", name: "AIR COMPRESSOR", area: "Utility", kind: "mechanical", vib: 3.0, temp: 80, load: 76 },
  { code: "PSU-01", name: "POWER SUPPLY 24 VDC", area: "Utility", kind: "electrical", vib: 0.4, temp: 44, load: 58 },
  { code: "STK-01", name: "STACKER CRANE", area: "Packing", kind: "electrical", vib: 2.0, temp: 57, load: 68 },
];

const FAULTS: Record<Kind, { fault: string; fix: string; action: string }[]> = {
  electrical: [
    { fault: "motor overload trip", fix: "Penggantian thermal overload relay", action: "penggantian" },
    { fault: "inverter fault", fix: "Reset dan penggantian kapasitor inverter", action: "perbaikan" },
    { fault: "sensor proximity failure", fix: "Penggantian sensor proximity", action: "penggantian" },
    { fault: "PLC I/O module error", fix: "Penggantian modul I/O PLC", action: "penggantian" },
    { fault: "power supply 24 VDC drop", fix: "Penggantian power supply 24 VDC", action: "penggantian" },
  ],
  mechanical: [
    { fault: "bearing seized", fix: "Penggantian bearing", action: "penggantian" },
    { fault: "hydraulic leak", fix: "Penggantian seal hydraulic cylinder", action: "penggantian" },
    { fault: "belt slip/putus", fix: "Penggantian belt", action: "penggantian" },
    { fault: "gearbox abnormal noise", fix: "Penggantian oli dan pengecekan gearbox", action: "perbaikan" },
    { fault: "coupling misalignment", fix: "Alignment ulang coupling", action: "penyetelan" },
  ],
};

const PM_TASKS: Record<Kind, string[]> = {
  electrical: ["Kalibrasi loadcell", "Pengecekan panel dan terminal", "Pengecekan inverter", "Pengecekan power supply 24 VDC"],
  mechanical: ["Pelumasan bearing", "Pengecekan belt dan coupling", "Penggantian oli gearbox", "Pengecekan sistem hydraulic"],
};

const COND_LABEL: Record<Cond, string> = {
  normal: "ACTIVE",
  warning: "WARNING",
  critical: "CRITICAL",
  breakdown: "BREAKDOWN",
  offline: "OFFLINE",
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
const p2 = (n: number) => String(n).padStart(2, "0");
const fmtD = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const fmtT = (d: Date) => `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
const fmtDT = (d: Date) => `${fmtD(d)} ${fmtT(d)}`;
const n0 = (n: number) => Math.round(n).toLocaleString("en-US");

const tempWarn = (m: Machine) => m.tempBase + 18;
const tempAlarm = (m: Machine) => m.tempBase + 30;

function condition(m: Machine): Cond {
  if (m.status === "breakdown") return "breakdown";
  if (m.status !== "active") return "offline";
  if (m.vib >= VIB_ALARM || m.temp >= tempAlarm(m)) return "critical";
  if (m.vib >= VIB_WARN || m.temp >= tempWarn(m) || m.health < 50) return "warning";
  return "normal";
}

function reason(m: Machine): string {
  if (m.status === "breakdown") return m.fault;
  if (m.vib >= VIB_ALARM) return `vibrasi ${m.vib.toFixed(1)} mm/s melewati batas alarm ${VIB_ALARM}`;
  if (m.temp >= tempAlarm(m)) return `suhu ${Math.round(m.temp)}°C melewati batas ${Math.round(tempAlarm(m))}°C`;
  if (m.vib >= VIB_WARN) return `vibrasi ${m.vib.toFixed(1)} mm/s di atas batas waspada ${VIB_WARN}`;
  if (m.temp >= tempWarn(m)) return `suhu ${Math.round(m.temp)}°C di atas batas waspada ${Math.round(tempWarn(m))}°C`;
  if (m.health < 50) return `health index turun ke ${Math.round(m.health)}%`;
  return "normal";
}

function severity(m: Machine): number {
  const c = condition(m);
  return c === "breakdown" ? 4 : c === "critical" ? 3 : c === "warning" ? 2 : 0;
}

const pickFault = (kind: Kind) => pick(FAULTS[kind]);
const faultInfo = (kind: Kind, fault: string) => FAULTS[kind].find((f) => f.fault === fault) ?? FAULTS[kind][0];

/* ============================================================================
 * SIMULATION ENGINE (IoT sensor + CMMS)
 * ========================================================================== */
function sensorTarget(m: Pick<Machine, "status" | "health" | "vibBase" | "tempBase" | "baseLoad">) {
  if (m.status === "active") {
    return {
      vib: m.vibBase + (100 - m.health) * 0.055,
      temp: m.tempBase + (100 - m.health) * 0.22 + (m.baseLoad - 70) * 0.1,
    };
  }
  if (m.status === "breakdown") return { vib: 0.1, temp: 34 };
  return { vib: 0.2, temp: 36 };
}

function createInitialSim(): Sim {
  const rnd = mulberry32(13122026);
  const between = (a: number, b: number) => a + rnd() * (b - a);
  const IDLE = new Set(["ATC-03", "CNV-01", "STK-01"]);
  const MAINT = new Set(["CMP-01"]);
  const LOW: Record<string, number> = { "CUT-01": 46, "ATC-02": 49, "BLR-01": 58 };

  const machines: Machine[] = DEFS.map((d, i) => {
    const status: MStatus = MAINT.has(d.code) ? "maintenance" : IDLE.has(d.code) ? "idle" : "active";
    const health = LOW[d.code] ?? between(72, 96);
    const base = { status, health, vibBase: d.vib, tempBase: d.temp, baseLoad: d.load };
    const t = sensorTarget(base);
    return {
      code: d.code,
      tag: String(9001 + i * 7),
      name: d.name,
      area: d.area,
      kind: d.kind,
      status,
      health,
      vib: Math.max(0, t.vib + between(-0.15, 0.15)),
      temp: t.temp + between(-1, 1),
      load: status === "active" ? d.load + between(-4, 4) : 0,
      hours: Math.round(between(1800, 9200)),
      vibBase: d.vib,
      tempBase: d.temp,
      baseLoad: d.load,
      downSince: null,
      fault: "",
    };
  });

  const maintLogs: LogEntry[] = [
    { id: 3, tag: "9072", machine: "WGH-01", tech: "Nurvandy", task: "Kalibrasi Loadcell Lime Weighing dengan tag 0 telah", date: "2026-03-17 14:52:05", status: "Selesai" },
    { id: 2, tag: "9072", machine: "WGH-02", tech: "Nurvandy", task: "Kalibrasi Loadcell Cement Weighing dengan tag 0 telah", date: "2026-03-17 12:23:51", status: "Selesai" },
    { id: 1, tag: "9031", machine: "PSU-01", tech: "Sigit Setiyono", task: "Power Supply 24 VDC dengan tag psu telah", date: "2026-02-12 17:10:30", status: "Selesai" },
  ];

  const history: HistEntry[] = [
    { id: 3, tag: "9005", machine: "CUT-01", tech: "Koko Abdul Kohar", desc: "Mesin CUTTING BOARD REFEEDING telah dilakukan", action: "penggantian", date: "2022-12-10", detail: "dengan keterangan Penggantian sensor AS80" },
    { id: 2, tag: "9005", machine: "CRN-01", tech: "Koko Abdul Kohar", desc: "Mesin AUTOMATIC CRANE CAKE DIVIDER telah dilakukan", action: "penggantian", date: "2022-11-02", detail: "dengan keterangan Penggantian sensor slow 2 pos tilting 1" },
    { id: 1, tag: "9005", machine: "TRC-01", tech: "Koko Abdul Kohar", desc: "Mesin TRANSFER CAR CUTTING telah dilakukan", action: "penggantian", date: "2022-10-22", detail: "dengan keterangan Penggantian sensor slow 2 pos tilting up" },
  ];

  const alerts: AlertItem[] = [
    { id: 3, time: "08:12", msg: "PM Approval menunggu persetujuan supervisor", type: "info" },
    { id: 2, time: "07:40", msg: "Permit kerja panas area Autoclave disetujui", type: "success" },
    { id: 1, time: "07:00", msg: "Sinkronisasi sensor IoT dan CMMS selesai", type: "info" },
  ];

  return {
    tick: 0,
    nextId: 100,
    machines,
    maintLogs,
    history,
    alerts,
    customJobs: 3,
    pmToday: 5,
    pmDone: 0,
    approvals: 2,
    spare: { electrical: 249, mechanical: 431, rtu: 17 },
    permit: { approved: 3, pending: 1 },
    abn: { electrical: 218, mechanical: 248 },
    tools: 2,
    down: { electrical: { hours: 5.4, count: 3 }, mechanical: { hours: 9.8, count: 4 } },
    cats: {
      electrical: { done: 7, planned: 12 },
      mechanical: { done: 9, planned: 15 },
      production: { done: 6, planned: 8 },
      safety: { done: 4, planned: 6 },
    },
  };
}

/** Satu langkah simulasi (= 15 menit waktu pabrik). */
function step(prev: Sim): Sim {
  const now = new Date();
  const hhmm = `${p2(now.getHours())}:${p2(now.getMinutes())}`;
  let nextId = prev.nextId;
  const newAlerts: AlertItem[] = [];
  const newLogs: LogEntry[] = [];
  const newHist: HistEntry[] = [];
  const notify = (type: AlertType, msg: string) => {
    newAlerts.push({ id: nextId++, time: hhmm, msg, type });
  };

  let customJobs = prev.customJobs;
  let pmToday = prev.pmToday;
  let pmDone = prev.pmDone;
  let approvals = prev.approvals;
  let tools = prev.tools;
  const spare = { ...prev.spare };
  const permit = { ...prev.permit };
  const abn: Record<Kind, number> = { ...prev.abn };
  const down: Record<Kind, Down> = { electrical: { ...prev.down.electrical }, mechanical: { ...prev.down.mechanical } };
  const cats: Record<Cat, Progress> = {
    electrical: { ...prev.cats.electrical },
    mechanical: { ...prev.cats.mechanical },
    production: { ...prev.cats.production },
    safety: { ...prev.cats.safety },
  };
  const bump = (c: Cat, planned: number, done: number) => {
    cats[c] = { planned: cats[c].planned + planned, done: cats[c].done + done };
  };

  const machines = prev.machines.map((m) => {
    const n: Machine = { ...m };
    const before = condition(m);
    let changed = false;

    if (m.status === "active") {
      n.health = Math.max(5, m.health - (0.08 + Math.random() * 0.12));
      n.hours = m.hours + TICK_HOURS;
      const p = 0.003 + (m.health < 50 ? ((50 - m.health) / 50) * 0.03 : 0) + (before === "critical" ? 0.05 : 0);
      if (Math.random() < p) {
        const f = pickFault(m.kind);
        n.status = "breakdown";
        n.downSince = prev.tick;
        n.fault = f.fault;
        n.load = 0;
        customJobs += 1;
        bump(m.kind, 1, 0);
        notify("error", `${m.code} ${m.name} BREAKDOWN: ${f.fault}`);
        changed = true;
      } else if (m.health < 55 && Math.random() < 0.012) {
        n.status = "maintenance";
        notify("info", `${m.code} ${m.name} masuk jadwal maintenance (health ${Math.round(m.health)}%)`);
        changed = true;
      } else if (Math.random() < 0.012) {
        n.status = "idle";
        bump("production", 1, 0);
        notify("info", `${m.code} ${m.name} standby (menunggu material)`);
        changed = true;
      }
    } else if (m.status === "idle") {
      n.health = Math.max(5, m.health - 0.01);
      if (Math.random() < 0.05) {
        n.status = "active";
        bump("production", 0, 1);
        changed = true;
      }
    } else if (m.status === "breakdown") {
      if (Math.random() < 0.12) {
        const hours = Math.max(TICK_HOURS, (prev.tick - (m.downSince ?? prev.tick) + 1) * TICK_HOURS);
        const info = faultInfo(m.kind, m.fault);
        down[m.kind] = { hours: down[m.kind].hours + hours, count: down[m.kind].count + 1 };
        customJobs = Math.max(0, customJobs - 1);
        bump(m.kind, 0, 1);
        if (m.kind === "electrical") spare.electrical = Math.max(0, spare.electrical - 1);
        else spare.mechanical = Math.max(0, spare.mechanical - 1);
        n.status = "active";
        n.downSince = null;
        n.fault = "";
        n.health = 80 + Math.random() * 15;
        n.load = m.baseLoad;
        newHist.push({
          id: nextId++,
          tag: m.tag,
          machine: m.code,
          tech: pick(TECHS),
          desc: `Mesin ${m.name} telah dilakukan`,
          action: info.action,
          date: fmtD(now),
          detail: `dengan keterangan ${info.fix}`,
        });
        notify("success", `${m.code} ${m.name} kembali RUN setelah ${hours.toFixed(1)} jam downtime`);
        changed = true;
      }
    } else if (m.status === "maintenance") {
      if (Math.random() < 0.06) {
        n.status = "active";
        n.health = 92 + Math.random() * 7;
        n.load = m.baseLoad;
        pmDone += 1;
        pmToday = Math.max(0, pmToday - 1);
        approvals += 1;
        if (abn[m.kind] > 0) abn[m.kind] -= 1;
        bump(m.kind, 0, 1);
        newLogs.push({
          id: nextId++,
          tag: m.tag,
          machine: m.code,
          tech: pick(TECHS),
          task: `${pick(PM_TASKS[m.kind])} ${m.name} dengan tag ${m.code} telah selesai`,
          date: fmtDT(now),
          status: "Selesai",
        });
        notify("success", `Maintenance ${m.code} ${m.name} selesai, menunggu PM approval`);
        changed = true;
      }
    }

    // sensor IoT
    const target = sensorTarget(n);
    let vib = m.vib + (target.vib - m.vib) * 0.25 + (Math.random() - 0.5) * 0.25;
    let temp = m.temp + (target.temp - m.temp) * 0.15 + (Math.random() - 0.5) * 1.2;
    if (n.status === "active" && Math.random() < 0.004) vib += 2.5 + Math.random() * 2;
    if (n.status === "active" && Math.random() < 0.003) temp += 14;
    n.vib = Math.max(0, vib);
    n.temp = temp;
    n.load = n.status === "active" ? clamp((changed ? n.load : m.load) + (Math.random() - 0.5) * 3, 40, 98) : 0;

    // alert saat melewati ambang sensor
    if (!changed) {
      const after = condition(n);
      if ((after === "warning" || after === "critical") && before !== after && !(before === "critical" && after === "warning")) {
        notify(after === "critical" ? "error" : "warning", `${m.code} ${m.name}: ${reason(n)}`);
      }
    }
    return n;
  });

  // backlog PM abnormal bertambah (jadwal terlewat)
  if (Math.random() < 0.05) abn[Math.random() < 0.5 ? "electrical" : "mechanical"] += 1;
  if (Math.random() < 0.02) pmToday += 1;
  // proses approval & permit
  if (approvals > 0 && Math.random() < 0.05) approvals -= 1;
  if (Math.random() < 0.06) {
    permit.pending += 1;
    bump("safety", 1, 0);
  }
  if (permit.pending > 0 && Math.random() < 0.07) {
    permit.pending -= 1;
    permit.approved += 1;
    bump("safety", 0, 1);
  }
  if (Math.random() < 0.03) tools = Math.max(0, tools + (Math.random() < 0.6 ? 1 : -1));
  if (Math.random() < 0.01) spare.rtu = Math.max(0, spare.rtu + (Math.random() < 0.5 ? 1 : -1));
  if (Math.random() < 0.05) bump("production", 1, 0);
  if (Math.random() < 0.05 && cats.production.done < cats.production.planned) bump("production", 0, 1);

  return {
    ...prev,
    tick: prev.tick + 1,
    nextId,
    machines,
    maintLogs: [...newLogs.reverse(), ...prev.maintLogs].slice(0, 30),
    history: [...newHist.reverse(), ...prev.history].slice(0, 30),
    alerts: [...newAlerts.reverse(), ...prev.alerts].slice(0, 40),
    customJobs,
    pmToday,
    pmDone,
    approvals,
    spare,
    permit,
    abn,
    tools,
    down,
    cats,
  };
}

/** Paksa satu mesin aktif mengalami breakdown (untuk demo). */
function forceBreakdown(cur: Sim): Sim {
  const idxs = cur.machines.map((m, i) => (m.status === "active" ? i : -1)).filter((i) => i >= 0);
  if (!idxs.length) return cur;
  const i = idxs[Math.floor(Math.random() * idxs.length)];
  const m = cur.machines[i];
  const f = pickFault(m.kind);
  const machines = [...cur.machines];
  machines[i] = { ...m, status: "breakdown", downSince: cur.tick, fault: f.fault, load: 0, vib: m.kind === "mechanical" ? 8.4 : m.vib };
  const alert: AlertItem = {
    id: cur.nextId,
    time: `${p2(new Date().getHours())}:${p2(new Date().getMinutes())}`,
    msg: `${m.code} ${m.name} BREAKDOWN: ${f.fault}`,
    type: "error",
  };
  return {
    ...cur,
    machines,
    nextId: cur.nextId + 1,
    alerts: [alert, ...cur.alerts].slice(0, 40),
    customJobs: cur.customJobs + 1,
    cats: { ...cur.cats, [m.kind]: { ...cur.cats[m.kind], planned: cur.cats[m.kind].planned + 1 } },
  };
}

function computeMetrics(sim: Sim): Metrics {
  const ms = sim.machines;
  const total = ms.length;
  const count = (s: MStatus) => ms.filter((m) => m.status === s).length;
  const active = count("active");
  const maint = count("maintenance");
  const issues = ms.filter((m) => severity(m) > 0).sort((a, b) => severity(b) - severity(a));
  const broken = count("breakdown");
  const critical = ms.filter((m) => condition(m) === "critical").length;
  const warning = ms.filter((m) => condition(m) === "warning").length;
  const e = sim.down.electrical;
  const c = sim.down.mechanical;
  const avg = (h: number, n: number) => (n > 0 ? h / n : 0);
  const abnTotal = sim.abn.electrical + sim.abn.mechanical;
  const level: Level = broken >= 2 || critical >= 1 ? "KRITIS" : broken >= 1 || warning >= 1 || abnTotal > 300 ? "WASPADA" : "NORMAL";

  return {
    total,
    active,
    idle: count("idle"),
    maint,
    broken,
    avgHealth: ms.reduce((s, m) => s + m.health, 0) / total,
    availability: total - maint > 0 ? active / (total - maint) : 0,
    dtAll: avg(e.hours + c.hours, e.count + c.count),
    dtMech: avg(c.hours, c.count),
    dtElec: avg(e.hours, e.count),
    spareTotal: sim.spare.electrical + sim.spare.mechanical + sim.spare.rtu,
    abnTotal,
    permitTotal: sim.permit.approved + sim.permit.pending,
    critical,
    warning,
    issues,
    level,
  };
}

/** Snapshot teks (<4000 karakter) untuk pageContext.content ke /api/chat */
function buildSnapshot(sim: Sim, mt: Metrics, stamp: string): string {
  const lines = [
    `SNAPSHOT EQUIPMENT MONITORING (simulasi IoT + CMMS, ${stamp}, ${mt.total} mesin pabrik AAC)`,
    `STATUS KESELURUHAN: ${mt.level} | Rata-rata health index ${Math.round(mt.avgHealth)}% | Availability ${Math.round(mt.availability * 100)}%`,
    `MY JOB TODAY: Custom Job ${sim.customJobs} Task | PM ${sim.pmToday} Task (selesai hari ini ${sim.pmDone}) | Request Job: coming soon`,
    `MY MACHINE: Active ${mt.active} | Idle ${mt.idle} | Maintenance ${mt.maint} | Breakdown ${mt.broken} (total ${mt.total})`,
    `DOWNTIME DATA (rata-rata per kejadian): All category ${mt.dtAll.toFixed(2)} Hour | Mechanic ${mt.dtMech.toFixed(2)} Hour | Electric ${mt.dtElec.toFixed(2)} Hour`,
    `MY APPROVAL: PM Approval ${sim.approvals} PM`,
    `MY SPAREPARTS: Non-Store Electrical ${sim.spare.electrical} | Non-Store Mechanical ${sim.spare.mechanical} | RTU Device/Parts ${sim.spare.rtu}`,
    `MY PERMIT TODAY: Approved ${sim.permit.approved} | Not Approved ${sim.permit.pending} | Total ${mt.permitTotal}`,
    `MY ABNORMALITY: PM Electrical ${sim.abn.electrical} PM | PM Mechanical ${sim.abn.mechanical} PM | Total Abnormal ${mt.abnTotal} PM`,
    `MY ORDERED TOOLS: Total ${sim.tools} Tools`,
    `CATEGORY (selesai/rencana): ELECTRICAL ${sim.cats.electrical.done}/${sim.cats.electrical.planned} | MECHANICAL ${sim.cats.mechanical.done}/${sim.cats.mechanical.planned} | PRODUCTION ${sim.cats.production.done}/${sim.cats.production.planned} | SAFETY ${sim.cats.safety.done}/${sim.cats.safety.planned}`,
    `KONDISI SENSOR (batas vibrasi waspada ${VIB_WARN} / alarm ${VIB_ALARM} mm/s):`,
    ...(mt.issues.length
      ? mt.issues
          .slice(0, 8)
          .map((m) => `- ${m.code} ${m.name} [${COND_LABEL[condition(m)]}] health ${Math.round(m.health)}%, vib ${m.vib.toFixed(1)} mm/s, suhu ${Math.round(m.temp)}°C, penyebab: ${reason(m)}`)
      : ["- semua mesin aktif dalam batas normal"]),
    `MESIN MAINTENANCE/IDLE: ${
      sim.machines
        .filter((m) => m.status === "maintenance" || m.status === "idle")
        .map((m) => `${m.code} (${m.status})`)
        .join(", ") || "-"
    }`,
    `ALERT TERBARU:`,
    ...sim.alerts.slice(0, 6).map((a) => `- [${a.time}] ${a.type}: ${a.msg}`),
  ];
  return lines.join("\n").slice(0, 3900);
}

/** Ringkasan lokal (format sama dengan output AI) bila /api/chat gagal */
function buildLocalSummary(sim: Sim, mt: Metrics): string {
  const broken = mt.issues.filter((m) => condition(m) === "breakdown");
  const crit = mt.issues.filter((m) => condition(m) === "critical");
  const warn = mt.issues.filter((m) => condition(m) === "warning");
  const out: string[] = [
    `## Ringkasan Eksekutif`,
    `Kondisi peralatan **${mt.level}**: **${mt.active}/${mt.total}** mesin aktif, **${mt.broken}** breakdown, dan backlog PM abnormal **${mt.abnTotal} PM** masih tinggi.`,
    `## Sorotan Data`,
    `• **My Machine:** **${mt.active}** aktif · **${mt.idle}** idle · **${mt.maint}** maintenance · **${mt.broken}** breakdown`,
    `• **Downtime:** rata-rata **${mt.dtAll.toFixed(2)} jam** (Mechanic **${mt.dtMech.toFixed(2)}** jam, Electric **${mt.dtElec.toFixed(2)}** jam)`,
    `• **Abnormality:** **${sim.abn.electrical} PM** electrical + **${sim.abn.mechanical} PM** mechanical = **${mt.abnTotal} PM** overdue`,
    `• **Job Hari Ini:** **${sim.customJobs}** custom job · **${sim.pmToday}** PM terjadwal · **${sim.approvals}** PM menunggu approval`,
    `• **Permit:** **${sim.permit.approved}** approved · **${sim.permit.pending}** not approved (total **${mt.permitTotal}**)`,
    `• **Spareparts & Tools:** **${sim.spare.electrical}** electrical · **${sim.spare.mechanical}** mechanical · **${sim.spare.rtu}** RTU · **${sim.tools}** tools dipesan`,
    `## Risiko Prioritas`,
  ];
  const risks = [...broken, ...crit, ...warn].slice(0, 3);
  if (risks.length) risks.forEach((m) => out.push(`• **${m.code}** ${m.name}: ${reason(m)}`));
  else out.push(`• Tidak ada mesin di luar batas normal saat ini`);
  out.push(`## Rekomendasi`);
  const recs: string[] = [];
  if (broken.length) recs.push(`Prioritaskan perbaikan **${broken.map((m) => m.code).join(", ")}** untuk menekan downtime`);
  if (crit.length || warn.length) recs.push(`Inspeksi vibrasi dan suhu **${[...crit, ...warn].slice(0, 3).map((m) => m.code).join(", ")}** sebelum berubah menjadi breakdown`);
  if (mt.abnTotal > 300) recs.push(`Kurangi backlog **${mt.abnTotal} PM** overdue, mulai dari mesin dengan health terendah`);
  if (sim.permit.pending > 0) recs.push(`Percepat approval **${sim.permit.pending} permit** yang masih menunggu`);
  if (sim.approvals > 0) recs.push(`Selesaikan **${sim.approvals} PM approval** yang tertunda`);
  if (!recs.length) recs.push(`Pertahankan jadwal PM dan lanjutkan monitoring rutin`);
  recs.slice(0, 3).forEach((r, i) => out.push(`${i + 1}. ${r}`));
  return out.join("\n");
}

/* ============================================================================
 * AI SUMMARY RENDERER (bold berwarna, chip kode mesin, angka & status disorot)
 * ========================================================================== */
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

/* ============================================================================
 * SMALL UI PIECES
 * ========================================================================== */
const JobIcon = () => (
  <div className="flex items-center justify-center w-12 h-12 bg-teal-50 border border-teal-200 rounded">
    <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-teal-600" fill="currentColor" viewBox="0 0 20 20">
      <path d="M5 3a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2V5a2 2 0 00-2-2H5zM15 3a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2V5a2 2 0 00-2-2h-2zM5 13a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2v-2a2 2 0 00-2-2H5z" />
    </svg>
  </div>
);

const MachineIcon = () => (
  <div className="flex items-center justify-center w-12 h-12 bg-amber-50 border border-amber-200 rounded">
    <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-amber-600" fill="currentColor" viewBox="0 0 20 20">
      <path d="M7 3a1 1 0 000 2h6a1 1 0 000-2H7zM4 7a1 1 0 011-1h10a1 1 0 011 1v3a2 2 0 01-2 2H6a2 2 0 01-2-2V7zm2 5a2 2 0 012 2v1h4v-1a2 2 0 012-2h2a2 2 0 012 2v3a2 2 0 01-2 2H4a2 2 0 01-2-2v-3a2 2 0 012-2h2z" />
    </svg>
  </div>
);

const DowntimeIcon = () => (
  <div className="flex items-center justify-center w-12 h-12 bg-rose-50 border border-rose-200 rounded">
    <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-rose-600" fill="currentColor" viewBox="0 0 20 20">
      <path fillRule="evenodd" d="M11.3 1.046A1 1 0 0012 2v5h4.77c.896 0 1.311.754 1.319 1.543a1 1 0 01-.82 1.946h-.2l-5.433 9.3a1 1 0 01-1.854-.228l-.016-.057L9.46 10H4.77a1 1 0 010-2H9.2L11.3 1.046zM9.357 5L7.772 8.267h4.023.04L9.357 5z" clipRule="evenodd" />
    </svg>
  </div>
);

const ApprovalIcon = () => (
  <div className="flex items-center justify-center w-12 h-12 bg-blue-50 border border-blue-200 rounded">
    <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-blue-600" fill="currentColor" viewBox="0 0 20 20">
      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
    </svg>
  </div>
);

const SparepartsIcon = () => (
  <div className="flex items-center justify-center w-12 h-12 bg-teal-50 border border-teal-200 rounded">
    <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-teal-600" fill="currentColor" viewBox="0 0 20 20">
      <path d="M13 7H7v6h6V7z" />
      <path fillRule="evenodd" d="M7 2a1 1 0 012 0v1h2V2a1 1 0 112 0v1h2V2a1 1 0 112 0v1a2 2 0 012 2v2h1a1 1 0 110 2h-1v2h1a1 1 0 110 2h-1v2a2 2 0 01-2 2v1a1 1 0 11-2 0v-1h-2v1a1 1 0 11-2 0v-1a2 2 0 01-2-2v-2H3a1 1 0 110-2h1V9H3a1 1 0 010-2h1V5a2 2 0 012-2v-1z" clipRule="evenodd" />
    </svg>
  </div>
);

const PermitIcon = () => (
  <div className="flex items-center justify-center w-12 h-12 bg-rose-50 border border-rose-200 rounded">
    <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-rose-600" fill="currentColor" viewBox="0 0 20 20">
      <path d="M4 4a2 2 0 012-2h6a1 1 0 00-1 1v12a1 1 0 102 0V4h4a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" />
    </svg>
  </div>
);

const AbnormalityIcon = () => (
  <div className="flex items-center justify-center w-12 h-12 bg-slate-100 border border-slate-200 rounded">
    <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-slate-600" fill="currentColor" viewBox="0 0 20 20">
      <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
    </svg>
  </div>
);

const ToolsIcon = () => (
  <div className="flex items-center justify-center w-12 h-12 bg-amber-50 border border-amber-200 rounded">
    <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-amber-600" fill="currentColor" viewBox="0 0 20 20">
      <path fillRule="evenodd" d="M3.172 5.172a4 4 0 015.656 0L10 6.343l1.172-1.171a4 4 0 115.656 5.656L10 17.657l-6.828-6.829a4 4 0 010-5.656z" clipRule="evenodd" />
    </svg>
  </div>
);

function SparkIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8L12 2zM19 14l.9 2.6L22.5 17.5l-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9L19 14zM5 15l.7 2 2 .7-2 .7L5 20.5l-.7-2-2-.7 2-.7L5 15z" />
    </svg>
  );
}

const VAL: Record<string, string> = {
  teal: "text-teal-600",
  amber: "text-amber-600",
  rose: "text-rose-600",
  slate: "text-slate-700",
};

function StatCard({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white border border-slate-200 rounded shadow-sm p-5 hover:border-teal-300 transition-colors">
      <div className="flex gap-4 items-start">
        {icon}
        <div className="flex-1">
          <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">{title}</h3>
          <div className="space-y-1 text-[10px] font-mono text-slate-500">{children}</div>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone: keyof typeof VAL }) {
  return (
    <p>
      {label}: <span className={`${VAL[tone]} font-semibold`}>{value}</span>
    </p>
  );
}

const COND_CHIP: Record<Cond, string> = {
  normal: "bg-teal-50 text-teal-700 border-teal-200",
  warning: "bg-amber-50 text-amber-700 border-amber-300",
  critical: "bg-rose-50 text-rose-700 border-rose-300 animate-pulse",
  breakdown: "bg-rose-100 text-rose-800 border-rose-400",
  offline: "bg-slate-100 text-slate-500 border-slate-300",
};

function MachineTile({ m }: { m: Machine }) {
  const c = condition(m);
  const label = c === "offline" ? m.status.toUpperCase() : COND_LABEL[c];
  const hColor = m.health >= 70 ? "bg-teal-500" : m.health >= 50 ? "bg-amber-500" : "bg-rose-500";
  const vibCls = m.status !== "active" ? "text-slate-400" : m.vib >= VIB_ALARM ? "text-rose-700 font-bold" : m.vib >= VIB_WARN ? "text-amber-700 font-bold" : "text-slate-700";
  const tmpCls = m.status !== "active" ? "text-slate-400" : m.temp >= tempAlarm(m) ? "text-rose-700 font-bold" : m.temp >= tempWarn(m) ? "text-amber-700 font-bold" : "text-slate-700";
  const border = c === "breakdown" || c === "critical" ? "border-rose-300" : c === "warning" ? "border-amber-300" : "border-slate-200";
  return (
    <div className={`bg-white border ${border} rounded p-3 font-mono hover:shadow-sm transition-shadow`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-bold text-slate-800">{m.code}</p>
          <p className="text-[9px] text-slate-400 truncate" title={m.name}>
            {m.name}
          </p>
        </div>
        <span className={`shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded border ${COND_CHIP[c]}`}>{label}</span>
      </div>
      <div className="mt-2.5">
        <div className="flex justify-between text-[9px] uppercase tracking-wider text-slate-400 mb-0.5">
          <span>Health</span>
          <span className={m.health < 50 ? "text-rose-600 font-bold" : "text-slate-600"}>{Math.round(m.health)}%</span>
        </div>
        <div className="h-1.5 bg-slate-100 rounded overflow-hidden">
          <div className={`h-full transition-all duration-700 ${hColor}`} style={{ width: `${m.health}%` }} />
        </div>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1 text-[10px]">
        <div>
          <p className="text-[8px] uppercase text-slate-400">Vib</p>
          <p className={vibCls}>{m.vib.toFixed(1)}</p>
        </div>
        <div>
          <p className="text-[8px] uppercase text-slate-400">Temp</p>
          <p className={tmpCls}>{Math.round(m.temp)}°</p>
        </div>
        <div>
          <p className="text-[8px] uppercase text-slate-400">Load</p>
          <p className="text-slate-700">{m.status === "active" ? `${Math.round(m.load)}%` : "-"}</p>
        </div>
      </div>
      {m.status === "breakdown" && <p className="mt-2 text-[9px] text-rose-700 leading-snug">⚠ {m.fault}</p>}
    </div>
  );
}

const LOAD_STEPS = ["Membaca data sensor IoT dan CMMS…", "Menganalisis downtime dan abnormalitas PM…", "Menyusun key point dan rekomendasi…"];

function LoadingSteps() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((v) => Math.min(v + 1, LOAD_STEPS.length - 1)), 1400);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="space-y-4" aria-live="polite">
      <div className="space-y-2">
        {LOAD_STEPS.map((s, idx) => (
          <div key={s} className={`flex items-center gap-2 text-xs font-mono transition-opacity ${idx <= i ? "opacity-100" : "opacity-30"}`}>
            {idx < i ? (
              <span className="w-4 h-4 rounded-full bg-teal-500 text-white flex items-center justify-center text-[9px]">✓</span>
            ) : idx === i ? (
              <span className="w-4 h-4 rounded-full border-2 border-teal-500 border-t-transparent animate-spin" />
            ) : (
              <span className="w-4 h-4 rounded-full border border-slate-300" />
            )}
            <span className={idx === i ? "text-teal-700 font-bold" : "text-slate-500"}>{s}</span>
          </div>
        ))}
      </div>
      {[92, 78, 86, 60].map((w, k) => (
        <div key={k} className="h-3 rounded bg-slate-100 animate-pulse" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}

const LEVEL_BANNER: Record<Level, string> = {
  KRITIS: "from-rose-700 to-rose-500",
  WASPADA: "from-amber-600 to-orange-500",
  NORMAL: "from-teal-700 to-emerald-600",
};
const CHIP_VAL: Record<Tone, string> = {
  bad: "text-rose-700",
  warn: "text-amber-700",
  good: "text-teal-700",
  info: "text-blue-700",
  plain: "text-slate-800",
};

/* ============================================================================
 * PAGE
 * ========================================================================== */
const AI_INITIAL: AiState = { open: false, loading: false, text: "", source: null, note: "", stamp: "", level: "NORMAL", chips: [] };

export default function EquipmentMonitoring() {
  const [activeTab, setActiveTab] = useState<"maintenance" | "history">("maintenance");
  const [sim, setSim] = useState<Sim>(createInitialSim);
  const simRef = useRef<Sim>(sim);
  const [live, setLive] = useState(true);
  const [now, setNow] = useState<Date | null>(null);
  const [ai, setAi] = useState<AiState>(AI_INITIAL);
  const [copied, setCopied] = useState(false);
  const reqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => {
      const next = step(simRef.current);
      simRef.current = next;
      setSim(next);
    }, TICK_MS);
    return () => clearInterval(t);
  }, [live]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const mt = useMemo(() => computeMetrics(sim), [sim]);

  const categories: { key: Cat; name: string; colorClass: string; bar: string }[] = [
    { key: "electrical", name: "ELECTRICAL", colorClass: "text-amber-600", bar: "bg-amber-500" },
    { key: "mechanical", name: "MECHANICAL", colorClass: "text-blue-600", bar: "bg-blue-500" },
    { key: "production", name: "PRODUCTION", colorClass: "text-teal-600", bar: "bg-teal-500" },
    { key: "safety", name: "SAFETY", colorClass: "text-rose-600", bar: "bg-rose-500" },
  ];

  const alertDot: Record<AlertType, string> = {
    error: "bg-rose-500 shadow-[0_0_3px_#f43f5e]",
    warning: "bg-amber-500 shadow-[0_0_3px_#f59e0b]",
    success: "bg-teal-500 shadow-[0_0_3px_#14b8a6]",
    info: "bg-blue-500 shadow-[0_0_3px_#3b82f6]",
  };

  const injectBreakdown = () => {
    const next = forceBreakdown(simRef.current);
    simRef.current = next;
    setSim(next);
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
    const snap = simRef.current;
    const m = computeMetrics(snap);
    const stamp = new Date().toLocaleTimeString("en-GB");
    const content = buildSnapshot(snap, m, stamp);
    const chips: AiChip[] = [
      { label: "Mesin Aktif", value: `${m.active}/${m.total}`, tone: m.broken > 0 ? "bad" : "good" },
      { label: "Breakdown", value: String(m.broken), tone: m.broken > 0 ? "bad" : "good" },
      { label: "Avg Downtime", value: `${m.dtAll.toFixed(1)} jam`, tone: m.dtAll > 4 ? "warn" : "good" },
      { label: "PM Abnormal", value: n0(m.abnTotal), tone: m.abnTotal > 300 ? "bad" : "warn" },
      { label: "Permit Pending", value: String(snap.permit.pending), tone: snap.permit.pending > 2 ? "warn" : "good" },
    ];

    const reqId = ++reqRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const timeout = setTimeout(() => controller.abort(), 45000);

    setCopied(false);
    setAi({ open: true, loading: true, text: "", source: null, note: "", stamp, level: m.level, chips });

    const prompt = [
      "Buat AI Summary kondisi equipment/maintenance pabrik berdasarkan data poin-poin yang tampil di dashboard (lihat KONTEN & TEKS HALAMAN).",
      "ATURAN: tanpa sapaan, pembuka, atau penutup. Gunakan PERSIS struktur markdown berikut, tiap bullet maksimal 1 baris (±20 kata), angka persis dari data, jangan mengarang.",
      "Beri **bold** pada angka penting, kode mesin (contoh WGH-01), dan kata status (KRITIS, WASPADA, NORMAL, BREAKDOWN, OVERDUE).",
      "",
      "## Ringkasan Eksekutif",
      "(1-2 kalimat: status KRITIS/WASPADA/NORMAL dan alasan utama)",
      "## Sorotan Data",
      "• **My Machine:** ...",
      "• **Downtime:** ...",
      "• **Abnormality:** ...",
      "• **Job Hari Ini:** ...",
      "• **Permit:** ...",
      "• **Spareparts & Tools:** ...",
      "## Risiko Prioritas",
      "(maks 3 bullet; sebut kode mesin, kondisi sensor, dan penyebab)",
      "## Rekomendasi",
      "1. ... 2. ... 3. ... (tiga aksi singkat, sebut kode mesin atau jumlah)",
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
            title: document.title || "Equipment Monitoring",
            headings: ["Equipment Monitoring", "My Job Today", "My Machine", "Downtime Data", "My Approval", "My Spareparts", "My Permit Today", "My Abnormality", "My Ordered Tools", "Machine Condition (IoT)", "Time Base Maintenance Log", "Machine History", "Category Breakdown"],
            components: ["AI Summary", "Pause/Resume Simulation", "Simulate Breakdown", "Time Base Maintenance Log tab", "Machine History tab"],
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
      const why = err instanceof Error ? err.message : "unknown error";
      setAi((p) => ({
        ...p,
        loading: false,
        text: buildLocalSummary(snap, m),
        source: "fallback",
        note: `AI server unavailable (${why}). Menampilkan ringkasan yang dihitung lokal dari data simulasi.`,
      }));
    } finally {
      clearTimeout(timeout);
    }
  }, []);

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(ai.text.replace(/\*\*/g, ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard tidak tersedia */
    }
  };

  const levelDot = mt.level === "KRITIS" ? "bg-rose-500" : mt.level === "WASPADA" ? "bg-amber-500" : "bg-teal-500";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased selection:bg-teal-500/20 p-4 md:p-6 flex flex-col gap-6 animate-in fade-in duration-500">
      {/* HEADER */}
      <header className="bg-white border border-slate-200 rounded shadow-sm px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-md font-bold tracking-wider text-slate-800 uppercase">Equipment Monitoring</h1>
            <span
              className={`inline-flex items-center gap-1.5 text-[10px] font-bold font-mono px-2 py-0.5 rounded border ${
                live ? "text-teal-700 bg-teal-50 border-teal-200" : "text-slate-500 bg-slate-100 border-slate-300"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${live ? "bg-teal-500 animate-pulse" : "bg-slate-400"}`} />
              {live ? "IoT LIVE" : "PAUSED"}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold font-mono px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-slate-600">
              <span className={`w-1.5 h-1.5 rounded-full ${levelDot}`} />
              {mt.level}
            </span>
          </div>
          <p className="text-xs font-mono text-slate-500 mt-0.5">Pantau status peralatan dan mesin produksi · {mt.total} mesin · health rata-rata {Math.round(mt.avgHealth)}%</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="text-right font-mono mr-2 hidden md:block">
            <p className="text-sm font-bold text-slate-700 leading-none">{now ? now.toLocaleTimeString("en-GB") : "--:--:--"}</p>
            <p className="text-[10px] text-slate-500 mt-1">tick #{sim.tick}</p>
          </div>
          <button
            onClick={() => setLive((v) => !v)}
            className="px-3 py-2 rounded border border-slate-300 bg-white text-[11px] font-bold font-mono uppercase tracking-wider text-slate-600 hover:bg-slate-100 transition-colors"
          >
            {live ? "Pause" : "Resume"}
          </button>
          <button
            onClick={injectBreakdown}
            className="px-3 py-2 rounded border border-rose-300 bg-rose-50 text-[11px] font-bold font-mono uppercase tracking-wider text-rose-700 hover:bg-rose-100 transition-colors"
            title="Memicu breakdown pada satu mesin aktif secara acak untuk menguji alert dan AI Summary"
          >
            Simulate Breakdown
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

      {/* STAT CARDS ROW 1 */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={<JobIcon />} title="My Job Today">
          <Row label="Custom Job" value={`${sim.customJobs} Task`} tone={sim.customJobs > 0 ? "amber" : "teal"} />
          <Row label="PM" value={`${sim.pmToday} Task`} tone="teal" />
          <Row label="Request Job" value="(coming soon)" tone="amber" />
        </StatCard>

        <StatCard icon={<MachineIcon />} title="My Machine">
          <Row label="Active Machines" value={String(mt.active)} tone="teal" />
          <Row label="Idle Machines" value={String(mt.idle)} tone="amber" />
          <Row label="Maintenance" value={String(mt.maint)} tone="rose" />
          <Row label="Breakdown" value={String(mt.broken)} tone={mt.broken > 0 ? "rose" : "teal"} />
        </StatCard>

        <StatCard icon={<DowntimeIcon />} title="Downtime Data (avg)">
          <Row label="All category" value={`${mt.dtAll.toFixed(2)} Hour`} tone={mt.dtAll > 4 ? "rose" : "teal"} />
          <Row label="Mechanic" value={`${mt.dtMech.toFixed(2)} Hour`} tone={mt.dtMech > 4 ? "rose" : "teal"} />
          <Row label="Electric" value={`${mt.dtElec.toFixed(2)} Hour`} tone={mt.dtElec > 4 ? "rose" : "teal"} />
        </StatCard>

        <StatCard icon={<ApprovalIcon />} title="My Approval">
          <Row label="PM Approval" value={`${sim.approvals} PM`} tone={sim.approvals > 0 ? "amber" : "teal"} />
        </StatCard>
      </div>

      {/* STAT CARDS ROW 2 */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={<SparepartsIcon />} title="My Spareparts">
          <Row label="Non-Store Electrical" value={String(sim.spare.electrical)} tone="teal" />
          <Row label="Non-Store Mechanical" value={String(sim.spare.mechanical)} tone="teal" />
          <Row label="RTU Device/Parts" value={String(sim.spare.rtu)} tone="teal" />
        </StatCard>

        <StatCard icon={<PermitIcon />} title="My Permit Today">
          <Row label="Approved Permit" value={`${sim.permit.approved} Permit`} tone="teal" />
          <Row label="Not Approved" value={`${sim.permit.pending} Permit`} tone="rose" />
          <Row label="Total Permit" value={`${mt.permitTotal} Permit`} tone="slate" />
        </StatCard>

        <StatCard icon={<AbnormalityIcon />} title="My Abnormality">
          <Row label="PM Electrical" value={`${sim.abn.electrical} PM`} tone="rose" />
          <Row label="PM Mechanical" value={`${sim.abn.mechanical} PM`} tone="rose" />
          <Row label="Total Abnormal" value={`${mt.abnTotal} PM`} tone="rose" />
        </StatCard>

        <StatCard icon={<ToolsIcon />} title="My Ordered Tools">
          <Row label="Total" value={`${sim.tools} Tools`} tone="teal" />
        </StatCard>
      </div>

      {/* MACHINE CONDITION (IoT) */}
      <div className="bg-white border border-slate-200 rounded shadow-sm p-5">
        <div className="flex flex-wrap justify-between items-center gap-2 border-b border-slate-100 pb-2 mb-4">
          <h3 className="text-xs font-bold text-teal-700 uppercase tracking-wider font-mono">Machine Condition Monitoring (IoT)</h3>
          <p className="text-[10px] font-mono text-slate-500">
            Vib mm/s (waspada {VIB_WARN} · alarm {VIB_ALARM}) · Temp °C · <span className="text-amber-700 font-bold">{mt.warning} warning</span> ·{" "}
            <span className="text-rose-700 font-bold">{mt.critical + mt.broken} critical/breakdown</span>
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {sim.machines.map((m) => (
            <MachineTile key={m.code} m={m} />
          ))}
        </div>
      </div>

      {/* LIVE REPORT SECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* LEFT: Maintenance Log & Machine History */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex gap-2 border-b border-slate-200">
            <button
              onClick={() => setActiveTab("maintenance")}
              className={`px-4 py-3 font-mono text-[11px] font-bold uppercase tracking-wider transition-all border-b-2 ${
                activeTab === "maintenance" ? "border-teal-600 text-teal-700" : "border-transparent text-slate-500 hover:text-slate-700"
              }`}
            >
              <span className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                  <path d="M2 11a1 1 0 011-1h2a1 1 0 011 1v5a1 1 0 01-1 1H3a1 1 0 01-1-1v-5zM8 7a1 1 0 011-1h2a1 1 0 011 1v9a1 1 0 01-1 1H9a1 1 0 01-1-1V7zM14 4a1 1 0 011-1h2a1 1 0 011 1v12a1 1 0 01-1 1h-2a1 1 0 01-1-1V4z" />
                </svg>
                Time Base Maintenance Log
              </span>
            </button>
            <button
              onClick={() => setActiveTab("history")}
              className={`px-4 py-3 font-mono text-[11px] font-bold uppercase tracking-wider transition-all border-b-2 ${
                activeTab === "history" ? "border-teal-600 text-teal-700" : "border-transparent text-slate-500 hover:text-slate-700"
              }`}
            >
              <span className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" clipRule="evenodd" />
                </svg>
                Machine History
              </span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded shadow-sm p-5 max-h-[460px] overflow-y-auto">
            {activeTab === "maintenance" ? (
              <div className="space-y-4">
                {sim.maintLogs.map((log) => (
                  <div key={log.id} className="flex gap-4 pb-4 border-b border-slate-100 last:border-0 last:pb-0 animate-in fade-in slide-in-from-top-1 duration-300">
                    <div className="flex-shrink-0 w-10 h-10 rounded bg-slate-50 border border-slate-200 flex items-center justify-center">
                      <span className="text-[10px] font-bold font-mono text-teal-600">{log.machine.split("-")[0]}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-slate-800 font-mono">{log.tech}</p>
                      <p className="text-[11px] text-slate-600 mt-1 font-mono">{log.task}</p>
                      <div className="flex flex-wrap gap-2 mt-2 items-center">
                        <span className="text-[10px] text-slate-500 font-mono">{log.date}</span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {log.machine} · tag {log.tag}
                        </span>
                        <span
                          className={`px-2 py-1 text-[9px] font-bold uppercase tracking-wider rounded font-mono ${
                            log.status === "Selesai" ? "bg-teal-50 text-teal-700 border border-teal-200" : "bg-amber-50 text-amber-700 border border-amber-200"
                          }`}
                        >
                          {log.status}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                {sim.history.map((h) => (
                  <div key={h.id} className="flex gap-4 pb-4 border-b border-slate-100 last:border-0 last:pb-0 animate-in fade-in slide-in-from-top-1 duration-300">
                    <div className="flex-shrink-0 w-10 h-10 rounded bg-slate-50 border border-slate-200 flex items-center justify-center">
                      <span className="text-[10px] font-bold font-mono text-blue-600">{h.machine.split("-")[0]}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-slate-800 font-mono">{h.tech}</p>
                      <p className="text-[11px] text-slate-600 mt-1 font-mono">{h.desc}</p>
                      <div className="flex flex-wrap gap-2 mt-2 items-center">
                        <span className="px-2 py-1 text-[9px] font-bold uppercase tracking-wider rounded font-mono bg-blue-50 text-blue-700 border border-blue-200">{h.action}</span>
                        <span className="text-[10px] text-slate-500 font-mono">{h.date}</span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {h.machine} · tag {h.tag}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1.5 font-mono italic">{h.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Category Stats + Live Alerts */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-200 pb-2 mb-4">Category Breakdown</h3>
          {categories.map((c) => {
            const p = sim.cats[c.key];
            const pct = p.planned > 0 ? Math.min(100, (p.done / p.planned) * 100) : 0;
            return (
              <div key={c.key} className="bg-white border border-slate-200 rounded shadow-sm p-4 hover:border-teal-300 transition-colors">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded bg-slate-50 border border-slate-200 flex items-center justify-center text-sm font-bold ${c.colorClass}`}>{Math.round(pct)}%</div>
                  <div className="flex-1">
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider font-mono">{c.name}</p>
                    <p className="text-sm text-slate-800 font-bold font-mono mt-0.5">
                      {p.done}/{p.planned} item(s)
                    </p>
                    <div className="h-1 mt-1.5 bg-slate-100 rounded overflow-hidden">
                      <div className={`h-full transition-all duration-700 ${c.bar}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          <h3 className="text-xs font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-200 pb-2 pt-2">Live Alerts</h3>
          <div className="bg-white border border-slate-200 rounded shadow-sm p-3 space-y-2 max-h-[300px] overflow-y-auto">
            {sim.alerts.slice(0, 8).map((a) => (
              <div key={a.id} className="flex gap-3 items-start p-2.5 rounded bg-slate-50 border border-slate-200 font-mono animate-in fade-in slide-in-from-top-1 duration-300">
                <div className={`w-1.5 h-1.5 mt-1.5 rounded-full shrink-0 ${alertDot[a.type]}`} />
                <div>
                  <p className="text-[11px] font-semibold text-slate-700 leading-snug">{a.msg}</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">{a.time}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* AI SUMMARY POPUP */}
      {ai.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200" onClick={closeAi} role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ai-eq-title"
            className="w-full max-w-3xl max-h-[90vh] flex flex-col bg-slate-50 border border-slate-200 rounded shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* banner */}
            <div className={`px-6 py-4 text-white bg-gradient-to-r ${LEVEL_BANNER[ai.level]}`}>
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 w-9 h-9 rounded bg-white/20 flex items-center justify-center shrink-0">
                    <SparkIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 id="ai-eq-title" className="text-sm font-bold tracking-wider uppercase">
                      AI Equipment Summary
                    </h3>
                    <p className="text-[10px] font-mono text-white/80 mt-0.5">Snapshot sensor &amp; CMMS · {ai.stamp}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold font-mono px-2.5 py-1 rounded-full bg-white text-slate-800">
                    <span className={`w-2 h-2 rounded-full animate-pulse ${ai.level === "KRITIS" ? "bg-rose-500" : ai.level === "WASPADA" ? "bg-amber-500" : "bg-teal-500"}`} />
                    {ai.level}
                  </span>
                  <button onClick={closeAi} aria-label="Close" className="text-white/80 hover:text-white transition-colors p-1 -m-1">
                    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>

            {/* KPI chips */}
            <div className="px-6 py-3 grid grid-cols-2 sm:grid-cols-5 gap-2 bg-white border-b border-slate-200">
              {ai.chips.map((c) => (
                <div key={c.label} className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                  <p className="text-[9px] font-bold font-mono uppercase tracking-wider text-slate-400">{c.label}</p>
                  <p className={`text-base font-bold font-mono ${CHIP_VAL[c.tone]}`}>{c.value}</p>
                </div>
              ))}
            </div>

            {/* body */}
            <div className="px-6 py-4 overflow-y-auto flex-1 min-h-[200px]">
              {ai.loading ? (
                <LoadingSteps />
              ) : (
                <>
                  <AiRich text={ai.text} />
                  {ai.source && (
                    <p className={`mt-4 text-[10px] font-mono px-2 py-1.5 rounded border ${ai.source === "ai" ? "text-teal-700 bg-teal-50 border-teal-200" : "text-amber-700 bg-amber-50 border-amber-200"}`}>
                      {ai.note}
                    </p>
                  )}
                </>
              )}
            </div>

            {/* footer */}
            <div className="flex items-center justify-between gap-2 px-6 py-3 border-t border-slate-200 bg-white">
              <p className="text-[10px] font-mono text-slate-400 hidden sm:block">Data berasal dari simulasi IoT · tekan Esc untuk menutup</p>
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
                <button onClick={closeAi} className="px-3 py-1.5 rounded bg-slate-800 text-[11px] font-bold font-mono uppercase tracking-wider text-white hover:bg-slate-700 transition-colors">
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