'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback, memo, useId } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  ResponsiveContainer, ComposedChart, BarChart, LineChart, Bar, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, ReferenceLine,
} from 'recharts';

// Daftar Slot Mesin Laser
const SLOTS = ['Laser 01', 'Laser 02', 'Laser 03', 'Laser 04', 'Laser 05', 'Laser 06'];
const TICK_MS = 1000;
const HISTORY_DAYS = 90;   // cakupan "Semua tanggal"
const TARGET_OEE = 0.75;   // target output = (3600 / ideal cycle) x TARGET_OEE per jam

/* ------------------------------------------------------------------ */
/* Cycle time: batas sama dengan dashboard referensi                   */
/* <10s Normal, 10-60s Slow, >60s Downtime                             */
/* ------------------------------------------------------------------ */
type Speed = 'Normal' | 'Slow' | 'Downtime';
const classify = (ct: number): Speed => (ct > 60 ? 'Downtime' : ct >= 10 ? 'Slow' : 'Normal');
const SPEED_COLOR: Record<Speed, string> = { Normal: '#0d9488', Slow: '#d97706', Downtime: '#e11d48' };

const formatDuration = (totalSeconds: number) => {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  const parts: string[] = [];
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0 || parts.length === 0) parts.push(`${s}s`);
  return parts.join(' ');
};

/* ------------------------------------------------------------------ */
/* SIMULASI SERVER                                                     */
/* Menggantikan /api/history_barcode, /api/good_barcode, /api/bad_barcode. */
/* - 2 jam terakhir + live: simulasi per part (ada cycle time tiap part)  */
/* - sebelum itu: ringkasan per jam (seed tetap, jadi angkanya konsisten) */
/* ------------------------------------------------------------------ */
// Urutan sama dengan SLOTS. ideal = cycle time ideal (detik)
const PROFILE = [
  { ideal: 5.5, badRate: 0.06, slowRate: 0.025, downRate: 0.0015 },
  { ideal: 6.5, badRate: 0.12, slowRate: 0.035, downRate: 0.002 },
  { ideal: 4.5, badRate: 0.04, slowRate: 0.015, downRate: 0.001 },
  { ideal: 8.0, badRate: 0.2, slowRate: 0.06, downRate: 0.004 },
  { ideal: 6.0, badRate: 0.08, slowRate: 0.03, downRate: 0.002 },
  { ideal: 5.0, badRate: 0.1, slowRate: 0.025, downRate: 0.0015 },
];
const DEFECTS = ['Barcode tidak terbaca', 'Marking pudar', 'Posisi geser', 'Barcode duplikat'];
const DEFECT_W = [0.42, 0.3, 0.2, 0.08];
const STOPS = ['Material habis', 'Setup / ganti lot', 'Bersihkan lensa', 'Error scanner', 'Alarm laser', 'Dijeda manual'];
const STOP_W = [0.34, 0.24, 0.18, 0.14, 0.1, 0];

type Row = {
  Barcode: string; SlotName: string; Date: string; Time: string; Status: 'GOOD' | 'BAD';
  CycleTime: number; Defect: string; Stop: string;
};
type Bucket = {
  total: number; good: number; bad: number; slow: number; down: number;
  downSec: number; runSec: number; idealSec: number;
  defects: number[]; stops: number[]; // stops = detik per penyebab
};

const emptyBucket = (): Bucket => ({
  total: 0, good: 0, bad: 0, slow: 0, down: 0, downSec: 0, runSec: 0, idealSec: 0,
  defects: DEFECTS.map(() => 0), stops: STOPS.map(() => 0),
});
const addInto = (a: Bucket, b: Bucket) => {
  a.total += b.total; a.good += b.good; a.bad += b.bad; a.slow += b.slow; a.down += b.down;
  a.downSec += b.downSec; a.runSec += b.runSec; a.idealSec += b.idealSec;
  b.defects.forEach((v, i) => (a.defects[i] += v));
  b.stops.forEach((v, i) => (a.stops[i] += v));
  return a;
};
const metrics = (b: Bucket) => {
  const availability = b.runSec + b.downSec ? b.runSec / (b.runSec + b.downSec) : 0;
  const performance = b.runSec ? Math.min(1, b.idealSec / b.runSec) : 0;
  const quality = b.total ? b.good / b.total : 0;
  return {
    availability, performance, quality,
    oee: availability * performance * quality,
    avgCt: b.total > b.down ? b.runSec / (b.total - b.down) : 0,
    mttr: b.down ? b.downSec / b.down : 0,
    mtbf: b.down ? b.runSec / b.down : 0,
  };
};

const seededRandom = (text: string) => {
  let a = 2166136261;
  for (let i = 0; i < text.length; i++) a = Math.imul(a ^ text.charCodeAt(i), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const pickIndex = (weights: number[], r: number) => {
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    acc += weights[i];
    if (r < acc) return i;
  }
  return 0;
};

const dateStr = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hourStartMs = (date: string, hour: number) => new Date(`${date}T${String(hour).padStart(2, '0')}:00:00`).getTime();

function createFakeServer() {
  let history: Row[] = [];
  const live = new Map<string, Bucket>();
  const hourCache = new Map<string, Bucket>();
  const dayCache = new Map<string, Bucket>();
  let lines: { rnd: () => number; last: number; next: number; lastCt: number; manual: boolean }[] = [];
  let seq = 0;
  let detailStart = 0;
  let clearedAt = 0; // > 0 setelah Reset Data: histori dibuang
  let paused = false;

  const sample = (i: number, rnd: () => number) => {
    const p = PROFILE[i];
    const r = rnd();
    if (r < p.downRate) return 61 + rnd() * 239;
    if (r < p.downRate + p.slowRate) return 10 + rnd() * 25;
    return Math.min(9.9, p.ideal * (1 + rnd() * 0.25));
  };

  const advance = (now: number) => {
    if (paused) return;
    const rows: Row[] = [];
    lines.forEach((line, i) => {
      const p = PROFILE[i];
      while (line.next <= now) {
        const end = new Date(line.next);
        const ct = (line.next - line.last) / 1000;
        const isBad = line.rnd() < p.badRate;
        const defect = isBad ? pickIndex(DEFECT_W, line.rnd()) : -1;
        const stop = ct > 60 ? (line.manual ? STOPS.length - 1 : pickIndex(STOP_W, line.rnd())) : -1;
        const date = dateStr(end);
        const key = `${i}|${date}|${end.getHours()}`;
        const b = live.get(key) || emptyBucket();
        live.set(key, b);
        b.total++;
        if (isBad) { b.bad++; b.defects[defect]++; } else b.good++;
        if (ct > 60) { b.down++; b.downSec += ct; b.stops[stop] += ct; }
        else { b.runSec += ct; b.idealSec += p.ideal; if (ct >= 10) b.slow++; }
        rows.push({
          Barcode: '', SlotName: SLOTS[i], Date: date, Time: end.toISOString(),
          Status: isBad ? 'BAD' : 'GOOD', CycleTime: ct,
          Defect: DEFECTS[defect] ?? '', Stop: STOPS[stop] ?? '',
        });
        line.lastCt = ct;
        line.manual = false;
        line.last = line.next;
        line.next += sample(i, line.rnd) * 1000;
      }
    });
    rows.sort((a, b) => a.Time.localeCompare(b.Time));
    for (const row of rows) {
      row.Barcode = `BC${String(++seq).padStart(8, '0')}`;
      history.push(row);
    }
    if (history.length > 40000) history = history.slice(-30000);
  };

  // Ringkasan satu jam di masa lalu (dibuat saat dibutuhkan)
  const generated = (i: number, date: string, hour: number) => {
    const key = `${i}|${date}|${hour}`;
    let b = hourCache.get(key);
    if (b) return b;
    const p = PROFILE[i];
    const rnd = seededRandom(key);
    const vary = () => 0.6 + rnd() * 0.8;
    b = emptyBucket();
    const limit = Math.exp(-(3600 / (p.ideal * 1.2)) * p.downRate);
    for (let prod = rnd(); prod > limit; prod *= rnd()) {
      const sec = 61 + rnd() * 239;
      b.down++; b.downSec += sec; b.stops[pickIndex(STOP_W, rnd())] += sec;
    }
    const normal = p.ideal * 1.125 * (0.97 + rnd() * 0.06);
    const slowRate = p.slowRate * vary();
    b.runSec = Math.max(0, 3600 - b.downSec);
    const ok = Math.floor(b.runSec / ((1 - slowRate) * normal + slowRate * 22.5));
    b.slow = Math.round(ok * slowRate);
    b.idealSec = ok * p.ideal;
    b.total = ok + b.down;
    b.bad = Math.round(b.total * p.badRate * vary());
    b.good = b.total - b.bad;
    let rest = b.bad;
    for (let d = DEFECTS.length - 1; d > 0; d--) {
      b.defects[d] = Math.min(rest, Math.round(b.bad * DEFECT_W[d] * vary()));
      rest -= b.defects[d];
    }
    b.defects[0] = rest;
    hourCache.set(key, b);
    return b;
  };

  const hour = (i: number, date: string, h: number): Bucket =>
    !clearedAt && hourStartMs(date, h) < detailStart
      ? generated(i, date, h)
      : live.get(`${i}|${date}|${h}`) || emptyBucket();

  const day = (i: number, date: string): Bucket => {
    const complete = !clearedAt && hourStartMs(date, 23) + 3600000 <= detailStart;
    const key = `${i}|${date}`;
    const cached = complete ? dayCache.get(key) : undefined;
    if (cached) return cached;
    const sum = emptyBucket();
    for (let h = 0; h < 24; h++) addInto(sum, hour(i, date, h));
    if (complete) dayCache.set(key, sum);
    return sum;
  };

  return {
    start(now: number) {
      if (lines.length) return;
      const d = new Date(now);
      d.setMinutes(0, 0, 0);
      detailStart = d.getTime() - 3600000;
      lines = SLOTS.map((_, i) => {
        const rnd = seededRandom(`${detailStart}|${i}`);
        return { rnd, last: detailStart, next: detailStart + sample(i, rnd) * 1000, lastCt: 0, manual: false };
      });
      advance(now);
    },
    tick: () => advance(Date.now()),
    setPaused(value: boolean) {
      // saat dilanjutkan, part berikutnya mencatat lama jeda sebagai cycle time
      if (paused && !value) lines.forEach((l, i) => { l.next = Date.now() + sample(i, l.rnd) * 1000; l.manual = true; });
      paused = value;
    },
    reset() {
      const now = Date.now();
      history = [];
      live.clear(); hourCache.clear(); dayCache.clear();
      seq = 0;
      clearedAt = now;
      lines.forEach((l, i) => { l.last = now; l.next = now + sample(i, l.rnd) * 1000; l.lastCt = 0; l.manual = false; });
    },
    // jam yang sudah berjalan (0..1) pada satu slot jam, untuk menghitung target
    elapsedHours(date: string, h: number, now: number) {
      const start = hourStartMs(date, h);
      return Math.max(0, Math.min(start + 3600000, now) - Math.max(start, clearedAt)) / 3600000;
    },
    hour,
    day,
    line: (i: number) => ({ lastAt: lines[i]?.last ?? 0, lastCt: lines[i]?.lastCt ?? 0 }),
    log: () => history,
  };
}
type Server = ReturnType<typeof createFakeServer>;
const targetPerHour = (i: number) => (3600 / PROFILE[i].ideal) * TARGET_OEE;

/* ------------------------------------------------------------------ */
/* CSS animasi (hanya transform/opacity/dashoffset -> ringan)          */
/* ------------------------------------------------------------------ */
const CSS = `
.mv { animation: mv 1.6s linear infinite; }
@keyframes mv { to { transform: translateX(80px); } }
.belt { animation: belt .32s linear infinite; }
@keyframes belt { to { stroke-dashoffset: -16; } }
.led { animation: blink 1.2s steps(2, jump-none) infinite; }
.led.d2 { animation-delay: .4s; } .led.d3 { animation-delay: .8s; }
.lamp-blink { animation: blink .6s steps(2, jump-none) infinite; }
@keyframes blink { 50% { opacity: .25; } }
.beam { animation: beam .5s ease-in-out infinite alternate; }
@keyframes beam { from { opacity: .3; } to { opacity: 1; } }
.spark { transform-box: fill-box; transform-origin: center; animation: spark .4s ease-in-out infinite alternate; }
@keyframes spark { from { transform: scale(.6); opacity: .5; } to { transform: scale(1.5); opacity: 1; } }
.sig { stroke-dasharray: 6 5; animation: sig .8s linear infinite; }
@keyframes sig { to { stroke-dashoffset: -11; } }
.arm { transition: transform .35s ease-out; }

.board[data-run="false"] svg .mv, .board[data-run="false"] svg .belt, .board[data-run="false"] svg .beam, .board[data-run="false"] svg .spark,
.board[data-online="false"] svg * { animation-play-state: paused !important; }
.board[data-online="false"] svg { filter: grayscale(.9); }
@media (prefers-reduced-motion: reduce) { .board svg * { animation: none !important; } }
.lm[data-theme=dark] { color-scheme: dark; background-color: #0b1020; color: #e2e8f0; }
.lm[data-theme=dark] .bg-white { background-color: #151d2e; }
.lm[data-theme=dark] .bg-slate-50, .lm[data-theme=dark] .bg-slate-100 { background-color: #111827; }
.lm[data-theme=dark] .bg-slate-200 { background-color: #273246; }
.lm[data-theme=dark] .text-slate-800, .lm[data-theme=dark] .text-slate-700 { color: #e2e8f0; }
.lm[data-theme=dark] .text-slate-600, .lm[data-theme=dark] .text-slate-500, .lm[data-theme=dark] .text-slate-400 { color: #94a3b8; }
.lm[data-theme=dark] .border-slate-200, .lm[data-theme=dark] .border-slate-300 { border-color: #2b3750; }
.lm[data-theme=dark] .bg-indigo-50, .lm[data-theme=dark] .bg-indigo-100, .lm[data-theme=dark] .hover\\:bg-indigo-50:hover, .lm[data-theme=dark] .hover\\:bg-indigo-100:hover { background-color: #232a55; }
.lm[data-theme=dark] .text-indigo-700, .lm[data-theme=dark] .text-indigo-600 { color: #a5b4fc; }
.lm[data-theme=dark] .border-indigo-200, .lm[data-theme=dark] .border-indigo-300 { border-color: #3f478a; }
.lm[data-theme=dark] .bg-emerald-50, .lm[data-theme=dark] .bg-emerald-100, .lm[data-theme=dark] .hover\\:bg-emerald-50:hover, .lm[data-theme=dark] .hover\\:bg-emerald-100:hover { background-color: #0f3326; }
.lm[data-theme=dark] .text-emerald-700, .lm[data-theme=dark] .text-emerald-600 { color: #6ee7b7; }
.lm[data-theme=dark] .border-emerald-200, .lm[data-theme=dark] .border-emerald-300 { border-color: #1f6b4d; }
.lm[data-theme=dark] .bg-rose-50, .lm[data-theme=dark] .bg-rose-100, .lm[data-theme=dark] .hover\\:bg-rose-50:hover, .lm[data-theme=dark] .hover\\:bg-rose-100:hover { background-color: #3b1620; }
.lm[data-theme=dark] .text-rose-700, .lm[data-theme=dark] .text-rose-600 { color: #fda4af; }
.lm[data-theme=dark] .border-rose-200, .lm[data-theme=dark] .border-rose-300 { border-color: #7f2a3c; }
.lm[data-theme=dark] .bg-amber-50, .lm[data-theme=dark] .bg-amber-100, .lm[data-theme=dark] .hover\\:bg-amber-50:hover, .lm[data-theme=dark] .hover\\:bg-amber-100:hover { background-color: #33270d; }
.lm[data-theme=dark] .text-amber-700, .lm[data-theme=dark] .text-amber-600 { color: #fcd34d; }
.lm[data-theme=dark] .border-amber-200, .lm[data-theme=dark] .border-amber-300 { border-color: #6b5316; }
.lm[data-theme=dark] svg [fill="#f1f5f9"] { fill: #111827; }
.lm[data-theme=dark] svg [fill="#e2e8f0"] { fill: #273246; }
.lm[data-theme=dark] svg [fill="#cbd5e1"] { fill: #3b475c; }
.lm[data-theme=dark] svg text[fill="#334155"] { fill: #e2e8f0; }
.lm[data-theme=dark] svg text[fill="#475569"] { fill: #cbd5e1; }
.lm[data-theme=dark] svg [fill="#f0fdf4"] { fill: #0f2a1c; }
.lm[data-theme=dark] svg [fill="#fef2f2"] { fill: #2d1518; }
.lm[data-theme=dark] svg [fill="#bbf7d0"] { fill: #14532d; }
.lm[data-theme=dark] svg [fill="#fecaca"] { fill: #7f1d1d; }
.lm[data-theme=dark] svg [fill="#fde68a"] { fill: #78350f; }
.lm[data-theme=dark] svg [stroke="#bbf7d0"] { stroke: #166534; }
.lm[data-theme=dark] svg [stroke="#fecaca"] { stroke: #7f1d1d; }
`;

const fmt = (n: number) => n.toLocaleString('id-ID');
const pct = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function todayStr() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const stamp = (d: Date) =>
  `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;

/* ------------------------------------------------------------------ */
/* Komponen SVG industrial                                             */
/* ------------------------------------------------------------------ */

// Panel counter LED ala HMI/PLC
function CounterPanel({ x, y, label, color, digit, value }: { x: number; y: number; label: string; color: string; digit: string; value: number }) {
  const text = fmt(value);
  const size = Math.min(26, 116 / (text.length * 0.62));
  return (
    <g transform={`translate(${x},${y})`}>
      <rect width="140" height="62" rx="4" fill="#1e293b" stroke="#475569" strokeWidth="2" />
      <rect width="140" height="16" rx="4" fill={color} />
      <text x="70" y="12" textAnchor="middle" fontSize="10" fontWeight="800" fill="#fff" letterSpacing=".12em">{label}</text>
      <rect x="8" y="22" width="124" height="32" rx="2" fill="#020617" />
      <text x="127" y="46" textAnchor="end" fontSize={size.toFixed(1)} fontWeight="700" fill={digit} fontFamily="ui-monospace, Menlo, monospace">{text}</text>
    </g>
  );
}

// Benda kerja (part) di conveyor; y relatif terhadap permukaan belt (y=150)
function Part({ x, tone, marked }: { x: number; tone: string; marked: boolean }) {
  return (
    <g transform={`translate(${x},0)`}>
      <rect y="126" width="40" height="24" rx="3" fill={tone} stroke="#64748b" strokeWidth="1.2" />
      <rect x="4" y="130" width="14" height="9" fill="#fff" stroke="#94a3b8" strokeWidth=".6" />
      <path d="M6 132v5M9 132v5M11 132v5M14 132v5" stroke="#0f172a" strokeWidth=".9" />
      {marked && <path d="M24 132h12M24 138h8M24 144h12" stroke="#0f172a" strokeWidth="1.6" />}
    </g>
  );
}

const partXs = (x0: number, x1: number) => {
  const xs: number[] = [];
  for (let k = -1; x0 + k * 80 < x1; k++) xs.push(x0 + k * 80);
  return xs;
};

const LineFlow = memo(function LineFlow({
  good, bad, total, size, online, speed, paused,
}: { good: number; bad: number; total: number; size: 'sm' | 'lg'; online: boolean; speed: Speed; paused: boolean }) {
  const uid = useId().replace(/:/g, '');
  const id = (n: string) => `${n}${uid}`;

  // Flash saat ada barang BAD baru (bukan permanen) -> diverter aktif, lampu tower merah berkedip
  const prevBad = useRef(bad);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (bad > prevBad.current) {
      setFlash(true);
      prevBad.current = bad;
      const t = setTimeout(() => setFlash(false), 2500);
      return () => clearTimeout(t);
    }
    prevBad.current = bad;
    setFlash(false);
  }, [bad]);

  const lamp = (on: boolean, c: string, dim: string, y: number, blink?: boolean) => (
    <g>
      {on && <circle cx="540" cy={y + 8} r="14" fill={c} opacity=".3" className={blink ? 'lamp-blink' : ''} />}
      <rect x="528" y={y} width="24" height="16" rx="3" fill={on ? c : dim} stroke="#475569" strokeWidth="1.5" className={on && blink ? 'lamp-blink' : ''} />
    </g>
  );

  return (
    <div className="board" data-online={online} data-run={!paused && speed !== 'Downtime'}>
      <svg viewBox="0 0 960 345" className="w-full h-auto min-w-[640px]" style={size === 'lg' ? { maxHeight: 'calc(100vh - 230px)' } : undefined} fontFamily="ui-sans-serif, system-ui, sans-serif">
        <defs>
          <linearGradient id={id('m')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f1f5f9" /><stop offset="1" stopColor="#94a3b8" />
          </linearGradient>
          <linearGradient id={id('r')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fee2e2" /><stop offset="1" stopColor="#fca5a5" />
          </linearGradient>
          <pattern id={id('hz')} width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="12" fill="#facc15" /><rect x="6" width="6" height="12" fill="#1e293b" />
          </pattern>
          <clipPath id={id('ca')}><rect x="20" y="100" width="330" height="60" /></clipPath>
          <clipPath id={id('cb')}><rect x="470" y="100" width="310" height="60" /></clipPath>
          <clipPath id={id('cc')}><rect x="650" y="250" width="130" height="60" /></clipPath>
        </defs>

        <rect width="960" height="345" fill="#f1f5f9" />
        <rect y="335" width="960" height="10" fill="#e2e8f0" />

        {/* Kaki conveyor */}
        {[70, 250, 480, 700].map((x) => <line key={x} x1={x} y1="170" x2={x} y2="250" stroke="#94a3b8" strokeWidth="6" />)}
        {[680, 760].map((x) => <line key={x} x1={x} y1="314" x2={x} y2="335" stroke="#94a3b8" strokeWidth="6" />)}

        {/* Chute reject */}
        <polygon points="588,166 612,166 668,300 646,300" fill="#cbd5e1" stroke="#64748b" strokeWidth="2" />

        {/* Conveyor utama */}
        <rect x="20" y="146" width="760" height="4" fill="#94a3b8" />
        <rect x="20" y="150" width="760" height="16" rx="8" fill="#334155" />
        <line x1="30" x2="770" y1="158" y2="158" stroke="#64748b" strokeWidth="2" strokeDasharray="6 10" className="belt" />
        <rect x="20" y="166" width="760" height="4" fill="#94a3b8" />
        {[28, 772].map((x) => <circle key={x} cx={x} cy="158" r="11" fill="#64748b" stroke="#334155" strokeWidth="2" />)}

        {/* Benda kerja: sebelum laser (polos) & sesudah laser (bermarking) */}
        <g clipPath={`url(#${id('ca')})`}><g className="mv">{partXs(20, 350).map((x) => <Part key={x} x={x} tone={`url(#${id('m')})`} marked={false} />)}</g></g>
        <g clipPath={`url(#${id('cb')})`}><g className="mv">{partXs(470, 780).map((x) => <Part key={x} x={x} tone={`url(#${id('m')})`} marked />)}</g></g>

        {/* Reject conveyor */}
        <rect x="640" y="296" width="140" height="4" fill="#fca5a5" />
        <rect x="640" y="300" width="140" height="14" rx="7" fill="#334155" />
        <line x1="650" x2="770" y1="307" y2="307" stroke="#64748b" strokeWidth="2" strokeDasharray="6 10" className="belt" />
        <g clipPath={`url(#${id('cc')})`} style={{ opacity: flash ? 1 : 0, transition: 'opacity .4s' }}>
          <g transform="translate(0,150)"><g className="mv">{partXs(650, 780).map((x) => <Part key={x} x={x} tone={`url(#${id('r')})`} marked />)}</g></g>
        </g>

        {/* Gantry barcode scanner */}
        <rect x="108" y="84" width="8" height="66" fill="#64748b" />
        <rect x="164" y="84" width="8" height="66" fill="#64748b" />
        <rect x="104" y="76" width="72" height="12" rx="2" fill="#475569" />
        <polygon points="140,106 126,142 154,142" fill="#ef4444" opacity=".28" className="beam" />
        <rect x="128" y="88" width="24" height="18" rx="2" fill="#1e293b" />
        <circle cx="140" cy="106" r="4" fill="#ef4444" className="beam" />
        <line x1="124" x2="156" y1="142" y2="142" stroke="#ef4444" strokeWidth="2" className="beam" />

        {/* Server / PLC cabinet */}
        <rect x="215" y="14" width="90" height="84" rx="3" fill="#e2e8f0" stroke="#64748b" strokeWidth="3" />
        <text x="260" y="27" textAnchor="middle" fontSize="9" fontWeight="800" fill="#334155" letterSpacing=".06em">SERVER / PLC</text>
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <rect x="223" y={34 + i * 20} width="74" height="15" fill="#334155" />
            <circle cx="232" cy={41.5 + i * 20} r="2.5" fill="#22c55e" className={`led ${i === 1 ? 'd2' : i === 2 ? 'd3' : ''}`} />
            <path d={`M244 ${38 + i * 20}h44M244 ${41.5 + i * 20}h44M244 ${45 + i * 20}h44`} stroke="#64748b" strokeWidth="1" />
          </g>
        ))}

        {/* Jalur sinyal (kontrol) */}
        <path d="M140 76 V56 H215" fill="none" stroke="#6366f1" strokeWidth="1.6" className="sig" />
        <path d="M305 56 H410 V50" fill="none" stroke="#6366f1" strokeWidth="1.6" className="sig" />
        <path d="M305 40 H540 V56" fill="none" stroke="#6366f1" strokeWidth="1.6" className="sig" />

        {/* Laser marking enclosure */}
        <rect x="350" y="50" width="120" height="100" rx="4" fill="#e2e8f0" stroke="#64748b" strokeWidth="3" />
        <rect x="350" y="50" width="120" height="9" fill={`url(#${id('hz')})`} />
        <rect x="360" y="66" width="100" height="52" rx="3" fill="#bae6fd" opacity=".5" stroke="#475569" strokeWidth="1.5" />
        <rect x="397" y="68" width="26" height="24" rx="2" fill="#334155" />
        <rect x="405" y="92" width="10" height="8" fill="#1e293b" />
        <rect x="350" y="122" width="120" height="28" fill="#0f172a" opacity=".92" />
        <rect x="388" y="128" width="44" height="22" rx="3" fill="#64748b" />
        <line x1="410" y1="100" x2="410" y2="128" stroke="#ef4444" strokeWidth="2" className="beam" />
        <circle cx="410" cy="128" r="4" fill="#fde047" className="spark" />
        <circle cx="462" cy="58" r="0" />
        <circle cx="365" cy="76" r="4" fill="#22c55e" className="led" />

        {/* Diverter + tower light */}
        <g transform="translate(596,148)">
          <g className="arm" style={{ transform: `rotate(${flash ? 40 : 0}deg)` }}>
            <rect y="-3" width="42" height="6" rx="2" fill="#facc15" stroke="#1e293b" strokeWidth="1.2" />
          </g>
          <circle r="5" fill="#475569" />
        </g>
        <rect x="537" y="108" width="6" height="42" fill="#64748b" />
        <rect x="526" y="146" width="28" height="4" fill="#475569" />
        <rect x="528" y="56" width="24" height="4" fill="#475569" />
        {lamp(flash || (online && speed === 'Downtime'), '#ef4444', '#fecaca', 60, true)}
        {lamp(!online || speed === 'Slow', '#f59e0b', '#fde68a', 76)}
        {lamp(online && !flash && speed === 'Normal', '#22c55e', '#bbf7d0', 92)}

        {/* Bin OK & Reject + counter */}
        <rect x="800" y="110" width="140" height="64" fill="#f0fdf4" stroke="#16a34a" strokeWidth="3" />
        <rect x="800" y="110" width="140" height="8" fill={`url(#${id('hz')})`} />
        <path d="M812 126v42M830 126v42M848 126v42M866 126v42M884 126v42M902 126v42M920 126v42" stroke="#bbf7d0" strokeWidth="2" />
        <rect x="800" y="262" width="140" height="68" fill="#fef2f2" stroke="#dc2626" strokeWidth="3" className={flash ? 'lamp-blink' : ''} />
        <rect x="800" y="262" width="140" height="8" fill={`url(#${id('hz')})`} />
        <path d="M812 278v46M830 278v46M848 278v46M866 278v46M884 278v46M902 278v46M920 278v46" stroke="#fecaca" strokeWidth="2" />
        <CounterPanel x={800} y={26} label="GOOD" color="#16a34a" digit="#4ade80" value={good} />
        <CounterPanel x={800} y={192} label="REJECT" color="#dc2626" digit="#f87171" value={bad} />
        <CounterPanel x={40} y={262} label="TOTAL SCAN" color="#475569" digit="#fbbf24" value={total} />

        {/* Label stasiun */}
        {([['1 · BARCODE SCAN', 140], ['2 · LASER MARKING', 410], ['3 · SORTING', 600]] as const).map(([t, x]) => (
          <text key={t} x={x} y="196" textAnchor="middle" fontSize="11" fontWeight="800" fill="#475569" letterSpacing=".05em">{t}</text>
        ))}
        <text x="22" y="118" fontSize="10" fontWeight="700" fill="#64748b" letterSpacing=".08em">INFEED →</text>
        <text x="760" y="330" textAnchor="end" fontSize="9" fontWeight="700" fill="#b91c1c">REJECT LINE</text>
      </svg>
    </div>
  );
});

/* ------------------------------------------------------------------ */
/* Komponen kecil UI                                                   */
/* ------------------------------------------------------------------ */
function Chips({ total, good, bad }: { total: number; good: number; bad: number }) {
  return (
    <div className="flex flex-wrap gap-2 text-[10px] sm:text-xs font-bold">
      <span className="bg-slate-200 text-slate-700 px-2 py-0.5 rounded">Total: {fmt(total)}</span>
      <span className="bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded">Good: {fmt(good)}</span>
      <span className="bg-rose-100 text-rose-700 px-2 py-0.5 rounded">Bad: {fmt(bad)}</span>
      <span className="bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded">Yield: {total ? pct(good, total).toFixed(1) + '%' : '-'}</span>
    </div>
  );
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      {off ? (
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
      ) : (
        <>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </>
      )}
    </svg>
  );
}

type Stats = { h: number; g: number; b: number; lastAt: number; lastCt: number; avgCt: number; speed: Speed };

function CycleChip({ stats }: { stats: Stats }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-[10px] sm:text-xs font-bold">
      <span className="text-white px-2 py-0.5 rounded" style={{ backgroundColor: SPEED_COLOR[stats.speed] }}>{stats.speed.toUpperCase()}</span>
      <span className="bg-slate-200 text-slate-700 px-2 py-0.5 rounded">CT terakhir: {stats.lastCt ? formatCt(stats.lastCt) : '-'}</span>
      <span className="bg-slate-200 text-slate-700 px-2 py-0.5 rounded">CT rata-rata: {stats.avgCt ? stats.avgCt.toFixed(1) + 's' : '-'}</span>
    </div>
  );
}
const formatCt = (ct: number) => (ct > 60 ? formatDuration(ct) : ct.toFixed(1) + 's');

const SlotCard = memo(function SlotCard({
  slot, stats, visible, onToggle, online, paused,
}: { slot: string; stats: Stats; visible: boolean; onToggle: (slot: string) => void; online: boolean; paused: boolean }) {
  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
      <div className="bg-slate-50 border-b border-slate-200 p-3 flex flex-wrap justify-between items-center gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-black text-slate-800 uppercase">{slot}</h2>
          <Chips total={stats.h} good={stats.g} bad={stats.b} />
          <CycleChip stats={stats} />
        </div>
        <button
          onClick={() => onToggle(slot)}
          aria-pressed={!visible}
          className="text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-md transition-colors flex items-center gap-1 border border-indigo-200"
        >
          <EyeIcon off={visible} />
          {visible ? 'Hide' : 'Unhide'}
        </button>
      </div>
      {visible && (
        <div className="p-3 overflow-x-auto">
          <LineFlow good={stats.g} bad={stats.b} total={stats.h} size="sm" online={online} speed={stats.speed} paused={paused} />
        </div>
      )}
    </div>
  );
});

/* ------------------------------------------------------------------ */
/* Tampilan 3D (three.js): satu scene untuk 1 atau banyak line         */
/* ------------------------------------------------------------------ */
type Line3DItem = { slot: string; stats: Stats };

function makeLabel(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = Math.round((512 * h) / w);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture }));
  sprite.scale.set(w, h, 1);
  let last = '';
  const draw = (rows: [string, string][]) => {
    const key = JSON.stringify(rows);
    if (key === last) return;
    last = key;
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#0f172a';
    c.fillRect(0, 0, canvas.width, canvas.height);
    const rh = canvas.height / rows.length;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    rows.forEach(([text, color], i) => {
      c.fillStyle = color;
      c.font = `800 ${Math.min(rh * 0.62, 48)}px ui-sans-serif, system-ui, sans-serif`;
      c.fillText(text, 256, rh * (i + 0.5), 496);
    });
    texture.needsUpdate = true;
  };
  return { sprite, draw };
}

function Line3D({ lines, online, dark, paused }: { lines: Line3DItem[]; online: boolean; dark: boolean; paused: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const live = useRef({ lines, online, dark, paused });
  live.current = { lines, online, dark, paused };
  const resetRef = useRef<() => void>(() => {});
  const count = lines.length;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#e8edf3');
    scene.fog = new THREE.Fog('#e8edf3', 60, 160);

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 250);
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    host.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = true;
    controls.enableZoom = true;
    controls.enableRotate = true;
    controls.minPolarAngle = 0.18;
    controls.maxPolarAngle = Math.PI / 2.04;
    controls.minDistance = 8;
    controls.maxDistance = 95;
    controls.target.set(0, 1.2, 0);

    const hemi = new THREE.HemisphereLight('#ffffff', '#64748b', 1.45);
    const keyLight = new THREE.DirectionalLight('#ffffff', 2.25);
    keyLight.position.set(-12, 24, 16);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -35;
    keyLight.shadow.camera.right = 35;
    keyLight.shadow.camera.top = 35;
    keyLight.shadow.camera.bottom = -35;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 90;
    keyLight.shadow.bias = -0.00025;
    const fillLight = new THREE.DirectionalLight('#bfdbfe', 0.75);
    fillLight.position.set(14, 10, -18);
    const rimLight = new THREE.PointLight('#38bdf8', 18, 55);
    rimLight.position.set(0, 8, -12);
    scene.add(hemi, keyLight, fillLight, rimLight);

    const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.48, ...extra });

    const floorMat = mat('#d7dee7', { roughness: 0.92, metalness: 0.04 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.08;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(100, 100, '#94a3b8', '#cbd5e1');
    grid.position.y = -0.065;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.24;
    scene.add(grid);

    const steel = mat('#aebbc9', { metalness: 0.82, roughness: 0.3 });
    const brightSteel = mat('#dce4ec', { metalness: 0.86, roughness: 0.24 });
    const darkSteel = mat('#334155', { metalness: 0.72, roughness: 0.34 });
    const frame = mat('#64748b', { metalness: 0.78, roughness: 0.32 });
    const black = mat('#172333', { metalness: 0.48, roughness: 0.38 });
    const rubber = mat('#111827', { metalness: 0.08, roughness: 0.86 });
    const yellow = mat('#f4c430', { metalness: 0.35, roughness: 0.4 });
    const yellowDark = mat('#b7791f', { metalness: 0.55, roughness: 0.42 });
    const blank = mat('#dbe4ed', { metalness: 0.58, roughness: 0.3 });
    const paper = mat('#f8fafc', { metalness: 0.08, roughness: 0.72 });
    const ink = mat('#020617', { metalness: 0.15, roughness: 0.7 });
    const redPart = mat('#dc5656', { metalness: 0.32, roughness: 0.4 });
    const glass = mat('#67c7e8', { transparent: true, opacity: 0.28, roughness: 0.12, metalness: 0.12, depthWrite: false });
    const laserMat = new THREE.MeshBasicMaterial({ color: '#ff2638', transparent: true, opacity: 0.85 });
    const beamMat = new THREE.MeshBasicMaterial({ color: '#ff3030', transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });
    const ledGreen = mat('#22c55e', { emissive: '#16a34a', emissiveIntensity: 0.8 });
    const ledAmber = mat('#f59e0b', { emissive: '#d97706', emissiveIntensity: 0.7 });
    const ledRed = mat('#ef4444', { emissive: '#dc2626', emissiveIntensity: 0.8 });

    const box = (parent: THREE.Object3D, material: THREE.Material, size: number[], pos: number[]) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    const cylinder = (parent: THREE.Object3D, material: THREE.Material, radius: number, length: number, pos: number[], radial = 20) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, radial), material);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    const beamBetween = (parent: THREE.Object3D, material: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, thickness = 0.09) => {
      const delta = new THREE.Vector3().subVectors(b, a);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(thickness, delta.length(), thickness), material);
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    const bolt = (parent: THREE.Object3D, x: number, y: number, z: number) => {
      const b = cylinder(parent, brightSteel, 0.055, 0.025, [x, y, z], 8);
      b.rotation.x = Math.PI / 2;
      return b;
    };

    const makePart = (parent: THREE.Object3D, body: THREE.Material) => {
      const group = new THREE.Group();
      box(group, body, [0.82, 0.38, 0.78], [0, 0, 0]);
      box(group, darkSteel, [0.84, 0.045, 0.8], [0, -0.17, 0]);
      box(group, paper, [0.34, 0.018, 0.3], [-0.16, 0.205, 0.13]);
      [-0.11, -0.05, 0.01, 0.07].forEach((x) => box(group, ink, [0.025, 0.012, 0.22], [x - 0.16, 0.22, 0.13]));
      const mark = new THREE.Group();
      [-0.22, -0.08, 0.06].forEach((z, i) => box(mark, ink, [i === 1 ? 0.22 : 0.32, 0.018, 0.045], [0.17, 0.2, z]));
      group.add(mark);
      parent.add(group);
      return { g: group, mark };
    };

    const makeLabel = (w: number, h: number) => {
      const canvas = document.createElement('canvas');
      canvas.width = 768;
      canvas.height = Math.round((768 * h) / w);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
      sprite.scale.set(w, h, 1);
      let last = '';
      const draw = (rows: [string, string][]) => {
        const key = JSON.stringify(rows);
        if (key === last) return;
        last = key;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#101c2b';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 8;
        ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
        const rowHeight = canvas.height / rows.length;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        rows.forEach(([label, color], i) => {
          ctx.fillStyle = color;
          ctx.font = `800 ${Math.min(rowHeight * 0.58, 54)}px Arial`;
          ctx.fillText(label, canvas.width / 2, rowHeight * (i + 0.5), canvas.width - 24);
        });
        texture.needsUpdate = true;
      };
      return { sprite, draw };
    };

    const units = Array.from({ length: count }, (_, index) => {
      const root = new THREE.Group();
      root.position.z = (index - (count - 1) / 2) * 7.2;
      scene.add(root);

      // Floor marking: batas area mesin dan jalur operator.
      box(root, yellow, [18.8, 0.018, 0.075], [-0.4, 0.015, -2.35]);
      box(root, yellow, [18.8, 0.018, 0.075], [-0.4, 0.015, 2.35]);
      for (let x = -8.5; x < 8.5; x += 1.1) {
        box(root, yellow, [0.52, 0.02, 0.08], [x, 0.02, 2.8]);
      }

      // Conveyor heavy-duty: side rail, cross member, adjustable feet and braces.
      box(root, rubber, [16.6, 0.16, 1.52], [-0.45, 1.28, 0]);
      box(root, darkSteel, [16.8, 0.18, 1.72], [-0.45, 1.16, 0]);
      [-0.91, 0.91].forEach((z) => {
        box(root, brightSteel, [16.7, 0.3, 0.13], [-0.45, 1.38, z]);
        box(root, yellow, [16.7, 0.045, 0.035], [-0.45, 1.55, z]);
      });
      const rollerGroup = new THREE.Group();
      root.add(rollerGroup);
      for (let x = -8.1; x <= 7.3; x += 0.68) {
        const roller = cylinder(rollerGroup, steel, 0.105, 1.68, [x, 1.22, 0], 16);
        roller.rotation.z = Math.PI / 2;
        cylinder(rollerGroup, darkSteel, 0.13, 0.06, [x, 1.22, -0.86], 16).rotation.z = Math.PI / 2;
        cylinder(rollerGroup, darkSteel, 0.13, 0.06, [x, 1.22, 0.86], 16).rotation.z = Math.PI / 2;
      }
      const slats = Array.from({ length: 22 }, () => box(root, frame, [0.045, 0.025, 1.5], [0, 1.57, 0]));

      const legXs = [-7.4, -3.8, -0.2, 3.4, 6.8];
      legXs.forEach((x) => {
        [-0.72, 0.72].forEach((z) => {
          box(root, frame, [0.18, 1.08, 0.18], [x, 0.57, z]);
          box(root, darkSteel, [0.34, 0.09, 0.34], [x, 0.06, z]);
          cylinder(root, yellowDark, 0.085, 0.12, [x, 0.015, z], 12);
          bolt(root, x, 1.42, z + (z > 0 ? 0.08 : -0.08));
        });
        box(root, steel, [0.16, 0.12, 1.55], [x, 0.9, 0]);
      });
      for (let i = 0; i < legXs.length - 1; i++) {
        const x1 = legXs[i], x2 = legXs[i + 1];
        beamBetween(root, frame, new THREE.Vector3(x1, 0.15, -0.72), new THREE.Vector3(x2, 0.95, -0.72), 0.075);
        beamBetween(root, frame, new THREE.Vector3(x1, 0.95, 0.72), new THREE.Vector3(x2, 0.15, 0.72), 0.075);
      }

      const parts = Array.from({ length: 7 }, () => makePart(root, blank));

      // 1. Barcode scanner gantry with rigid uprights and sensor head.
      [-1.12, 1.12].forEach((z) => {
        box(root, darkSteel, [0.24, 2.85, 0.24], [-5.55, 2.05, z]);
        box(root, yellow, [0.3, 0.12, 0.3], [-5.55, 3.48, z]);
        box(root, steel, [0.42, 0.16, 0.34], [-5.55, 0.68, z]);
      });
      box(root, brightSteel, [0.34, 0.28, 2.55], [-5.55, 3.5, 0]);
      box(root, black, [0.72, 0.48, 0.78], [-5.55, 3.12, 0]);
      box(root, ink, [0.42, 0.06, 0.5], [-5.55, 2.86, 0]);
      const scanBeam = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.12, 4, 1, true), beamMat);
      scanBeam.position.set(-5.55, 2.0, 0);
      root.add(scanBeam);
      const scanHead = box(root, ledRed, [0.18, 0.08, 0.18], [-5.55, 2.82, 0]);

      // 2. Laser marking enclosure: rigid cabinet, reinforced frame and guarded window.
      const enclosure = new THREE.Group();
      root.add(enclosure);
      [-2.5, 0.15].forEach((x) => [-1.12, 1.12].forEach((z) => {
        box(enclosure, darkSteel, [0.18, 2.1, 0.18], [x, 2.55, z]);
        box(enclosure, yellow, [0.24, 0.1, 0.24], [x, 3.62, z]);
      }));
      box(enclosure, steel, [2.85, 0.22, 2.48], [-1.18, 3.62, 0]);
      box(enclosure, yellow, [2.86, 0.09, 2.5], [-1.18, 3.46, 0]);
      box(enclosure, darkSteel, [2.7, 0.14, 0.14], [-1.18, 1.55, 1.12]);
      box(enclosure, brightSteel, [2.55, 1.42, 0.07], [-1.18, 2.55, 1.16]);
      box(enclosure, glass, [2.28, 1.12, 0.035], [-1.18, 2.62, 1.205]);
      box(enclosure, black, [0.62, 0.52, 0.58], [-1.18, 3.0, 0]);
      box(enclosure, yellow, [2.65, 0.08, 0.08], [-1.18, 1.82, 1.22]);
      box(enclosure, darkSteel, [0.08, 0.48, 0.1], [-0.08, 2.42, 1.27]);
      box(enclosure, ledGreen, [0.12, 0.12, 0.04], [-2.28, 3.15, 1.26]);
      const laser = box(enclosure, laserMat, [0.035, 1.1, 0.035], [-1.18, 2.02, 0]);
      const spark = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 12), new THREE.MeshBasicMaterial({ color: '#fde047' }));
      spark.position.set(-1.18, 1.55, 0);
      enclosure.add(spark);
      // Emergency stop is a visual element only; it is not a safety circuit.
      cylinder(enclosure, ledRed, 0.12, 0.12, [-2.25, 1.95, 1.3], 16);

      // PLC / electrical cabinet with door, ventilation and status lamps.
      const cabinet = new THREE.Group();
      cabinet.position.set(-3.85, 0, -1.85);
      root.add(cabinet);
      box(cabinet, darkSteel, [1.25, 2.35, 0.95], [0, 1.25, 0]);
      box(cabinet, brightSteel, [1.16, 2.22, 0.07], [0, 1.25, 0.5]);
      box(cabinet, black, [0.82, 1.45, 0.035], [0, 1.35, 0.55]);
      box(cabinet, steel, [0.7, 0.1, 0.04], [0, 2.0, 0.59]);
      for (let i = 0; i < 7; i++) box(cabinet, frame, [0.58, 0.025, 0.025], [0, 0.7 + i * 0.09, 0.59]);
      box(cabinet, ledGreen, [0.09, 0.09, 0.05], [-0.36, 2.02, 0.59]);
      box(cabinet, ledAmber, [0.09, 0.09, 0.05], [-0.12, 2.02, 0.59]);
      box(cabinet, ledRed, [0.09, 0.09, 0.05], [0.12, 2.02, 0.59]);
      box(cabinet, yellow, [0.16, 0.16, 0.06], [0.38, 1.3, 0.59]);
      [-0.42, 0.42].forEach((x) => {
        box(cabinet, steel, [0.045, 0.16, 0.035], [x, 1.25, 0.6]);
        box(cabinet, steel, [0.045, 0.16, 0.035], [x, 2.05, 0.6]);
      });

      // 3. Sorting diverter, reject conveyor, and separated bins.
      const arm = new THREE.Group();
      arm.position.set(3.45, 1.72, -0.82);
      box(arm, yellow, [1.55, 0.18, 0.16], [-0.62, 0, 0]);
      box(arm, black, [0.25, 0.48, 0.24], [0, -0.14, 0]);
      cylinder(arm, brightSteel, 0.16, 0.2, [0, 0.08, 0], 20);
      root.add(arm);

      box(root, darkSteel, [3.2, 0.16, 1.45], [3.0, 0.88, 2.0]);
      [-0.68, 0.68].forEach((x) => box(root, yellow, [0.1, 0.2, 1.48], [3 + x, 1.0, 2.0]));
      for (let z = 1.35; z <= 2.65; z += 0.26) {
        const roller = cylinder(root, steel, 0.09, 3.0, [3, 0.92, z], 14);
        roller.rotation.z = Math.PI / 2;
      }
      [-0.5, 0.5].forEach((x) => [1.55, 2.45].forEach((z) => {
        box(root, frame, [0.14, 0.75, 0.14], [3 + x, 0.42, z]);
      }));

      const bin = (x: number, z: number, color: THREE.Material) => {
        box(root, color, [1.75, 0.12, 1.65], [x, 0.12, z]);
        [-0.82, 0.82].forEach((offset) => {
          box(root, color, [0.09, 0.82, 1.65], [x + offset, 0.52, z]);
          box(root, color, [1.75, 0.82, 0.09], [x, 0.52, z + offset]);
        });
        box(root, darkSteel, [1.82, 0.08, 1.72], [x, 0.96, z]);
      };
      const goodBinMat = mat('#15803d', { metalness: 0.42, roughness: 0.48 });
      const badBinMat = mat('#b91c1c', { metalness: 0.42, roughness: 0.48 });
      bin(8.25, 0, goodBinMat);
      bin(3.15, 4.35, badBinMat);
      const reject = makePart(root, redPart);
      reject.g.visible = false;

      // Tower lamp + industrial HMI status panel.
      box(root, frame, [0.12, 2.2, 0.12], [2.35, 2.25, -1.55]);
      const lamps = [ledGreen, ledAmber, ledRed];
      lamps.forEach((material, i) => {
        cylinder(root, material, 0.15, 0.22, [2.35, 3.25 + i * 0.24, -1.55], 20);
      });
      const board = makeLabel(4.8, 2.35);
      board.sprite.position.set(5.4, 3.55, -0.75);
      root.add(board.sprite);

      // Visible fastening points on the main machine frame.
      [-7.6, -4.2, -0.7, 2.8, 6.2].forEach((x) => [-0.99, 0.99].forEach((z) => bolt(root, x, 1.43, z)));

      return { slats, parts, scanBeam, scanHead, laser, spark, arm, reject, lamps, board, slot: '', bad: 0, flash: 0, travel: 0 };
    });

    const resetCamera = () => {
      const span = Math.max(1, count - 1);
      const d = count === 1 ? 1 : 1 + span * 0.17;
      camera.position.set(13.5 * d, 11.5 * d, 18.5 * d);
      controls.target.set(0, 1.25, 0);
      controls.update();
    };
    resetRef.current = resetCamera;

    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    resetCamera();

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const clock = new THREE.Clock();
    let appliedDark: boolean | null = null;

    renderer.setAnimationLoop(() => {
      const { lines: items, online: isOnline, dark: isDark, paused: isPaused } = live.current;
      const dt = Math.min(clock.getDelta(), 0.05);

      if (appliedDark !== isDark) {
        appliedDark = isDark;
        const bg = isDark ? '#0b1220' : '#e8edf3';
        scene.background = new THREE.Color(bg);
        scene.fog = new THREE.Fog(bg, 60, 160);
        floorMat.color.set(isDark ? '#172334' : '#d7dee7');
        grid.visible = !isDark;
        hemi.intensity = isDark ? 0.92 : 1.45;
        keyLight.intensity = isDark ? 1.75 : 2.25;
        fillLight.intensity = isDark ? 0.42 : 0.75;
      }

      units.forEach((unit, i) => {
        const item = items[i];
        if (!item) return;
        const { h, g, b } = item.stats;
        if (unit.slot === item.slot && b > unit.bad) unit.flash = 2.5;
        unit.slot = item.slot;
        unit.bad = b;
        unit.flash = Math.max(0, unit.flash - dt);
        const rejecting = unit.flash > 0;
        // status cycle time real-time: conveyor melambat saat Slow, berhenti saat Downtime / jeda
        const sinceLast = item.stats.lastAt ? (Date.now() - item.stats.lastAt) / 1000 : 0;
        const speed = classify(sinceLast);
        const pace = !isOnline || isPaused || speed === 'Downtime' ? 0 : speed === 'Slow' ? 0.35 : 1;
        if (!reduceMotion) unit.travel += dt * pace;
        const elapsed = unit.travel;

        unit.slats.forEach((slat, n) => {
          slat.position.x = -8.45 + ((n * 0.76 + elapsed * 1.55) % 15.9);
        });
        let marking = false;
        unit.parts.forEach((part, n) => {
          const x = -8 + ((n * 2.2 + elapsed * 1.55) % 15.3);
          part.g.position.set(x, 1.78, 0);
          part.mark.visible = x > -1.2;
          if (Math.abs(x + 1.18) < 0.48) marking = true;
        });
        unit.laser.visible = pace > 0 && marking;
        unit.spark.visible = pace > 0 && marking;
        unit.scanBeam.visible = isOnline;
        unit.scanHead.material = isOnline ? ledGreen : ledRed;
        unit.arm.rotation.y += ((rejecting ? 0.68 : 0) - unit.arm.rotation.y) * Math.min(1, dt * 7);
        unit.reject.g.visible = rejecting;
        const progress = clamp01((2.5 - unit.flash) / 2);
        unit.reject.g.position.set(3, 1.78 - 0.36 * clamp01(progress * 3) - 0.72 * clamp01((progress - 0.8) * 5), progress * 4.1);
        unit.lamps.forEach((lamp, n) => {
          const blink = Math.sin(Date.now() / 130) > 0;
          const active = n === 0 ? isOnline && !rejecting && speed === 'Normal'
            : n === 1 ? !isOnline || speed === 'Slow'
            : (rejecting || (isOnline && speed === 'Downtime')) && blink;
          (lamp as THREE.MeshStandardMaterial).emissiveIntensity = active ? 1.25 : 0.12;
        });
        unit.board.draw([
          [`${item.slot.toUpperCase()}${isOnline ? '' : ' / OFFLINE'}`, '#ffffff'],
          [`GOOD ${fmt(g)}   REJECT ${fmt(b)}`, b ? '#fca5a5' : '#86efac'],
          [`TOTAL ${fmt(h)}   YIELD ${h ? pct(g, h).toFixed(1) + '%' : '-'}`, '#fbbf24'],
          [`CT ${item.stats.lastCt ? formatCt(item.stats.lastCt) : '-'}   ${isPaused ? 'DIJEDA' : speed.toUpperCase()}`, speed === 'Downtime' ? '#fda4af' : speed === 'Slow' ? '#fcd34d' : '#5eead4'],
        ]);
      });

      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        } else if (object instanceof THREE.Sprite) {
          object.material.map?.dispose();
          object.material.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
    };
  }, [count]);

  return (
    <div className="relative w-full h-[72vh] min-h-[520px] max-h-[900px] rounded-lg overflow-hidden bg-slate-200">
      <div ref={hostRef} className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing" />
      <div className="absolute left-3 top-3 pointer-events-none rounded-md border border-slate-500/30 bg-slate-950/85 px-3 py-2 text-[10px] font-bold tracking-widest text-slate-100 shadow-lg">
        INDUSTRIAL LASER MARKING LINE · 3D MODEL
      </div>
      <button onClick={() => resetRef.current()} className="absolute bottom-3 right-3 text-xs font-bold px-3 py-2 rounded-md bg-slate-950 text-white border border-slate-500 shadow-lg hover:bg-slate-800">
        Reset Kamera
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Analisis produksi                                                   */
/* ------------------------------------------------------------------ */
type Period = 'daily' | 'weekly' | 'monthly' | 'yearly';
const SHIFTS = [
  { name: 'Shift 1 (06-14)', hours: [6, 7, 8, 9, 10, 11, 12, 13] },
  { name: 'Shift 2 (14-22)', hours: [14, 15, 16, 17, 18, 19, 20, 21] },
  { name: 'Shift 3 (22-06)', hours: [22, 23, 0, 1, 2, 3, 4, 5] },
];
const HOURS = Array.from({ length: 24 }, (_, h) => h);

const lastDates = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (n - 1 - i));
    return dateStr(d);
  });

const sumDay = (server: Server, scope: number[], date: string) =>
  scope.reduce((acc, i) => addInto(acc, server.day(i, date)), emptyBucket());

const targetFor = (server: Server, scope: number[], date: string, hours: number[], now: number) => {
  const elapsed = hours.reduce((a, h) => a + server.elapsedHours(date, h, now), 0);
  return Math.round(scope.reduce((a, i) => a + targetPerHour(i) * elapsed, 0));
};

function buildTrend(server: Server, scope: number[], anchor: string, period: Period, now: number) {
  const point = (label: string, b: Bucket, target: number) => ({
    label, good: b.good, bad: b.bad, target,
    ct: b.total > b.down ? Number(metrics(b).avgCt.toFixed(2)) : null,
  });
  const base = new Date(`${anchor}T00:00:00`);
  const y = base.getFullYear();
  const m = base.getMonth();

  if (period === 'daily') {
    return HOURS.map((h) => point(
      `${pad2(h)}:00`,
      scope.reduce((acc, i) => addInto(acc, server.hour(i, anchor, h)), emptyBucket()),
      targetFor(server, scope, anchor, [h], now),
    ));
  }
  const fromDates = (label: string, dates: string[]) => point(
    label,
    dates.reduce((acc, d) => addInto(acc, sumDay(server, scope, d)), emptyBucket()),
    dates.reduce((acc, d) => acc + targetFor(server, scope, d, HOURS, now), 0),
  );
  if (period === 'weekly') {
    const monday = base.getDate() - ((base.getDay() + 6) % 7);
    return ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']
      .map((label, i) => fromDates(label, [dateStr(new Date(y, m, monday + i))]));
  }
  const monthDates = (month: number) =>
    Array.from({ length: new Date(y, month + 1, 0).getDate() }, (_, i) => dateStr(new Date(y, month, i + 1)));
  if (period === 'monthly') return monthDates(m).map((d, i) => fromDates(`${i + 1}`, [d]));
  return ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des']
    .map((label, month) => fromDates(label, monthDates(month)));
}

const Panel = ({ title, note, action, className = '', children }: {
  title: string; note?: string; action?: React.ReactNode; className?: string; children: React.ReactNode;
}) => (
  <section className={`bg-white rounded-xl shadow-sm border border-slate-200 p-4 min-w-0 ${className}`}>
    <div className="flex flex-wrap justify-between items-center gap-2 border-b border-slate-200 pb-2 mb-3">
      <div>
        <h3 className="text-xs font-black uppercase tracking-wider text-indigo-700">{title}</h3>
        {note && <p className="text-[10px] text-slate-500 mt-0.5">{note}</p>}
      </div>
      {action}
    </div>
    {children}
  </section>
);

const Kpi = ({ label, value, sub, color }: { label: string; value: string; sub: string; color?: string }) => (
  <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3">
    <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">{label}</p>
    <p className="text-2xl font-black font-mono text-slate-800 mt-1" style={color ? { color } : undefined}>{value}</p>
    <p className="text-[10px] text-slate-500 mt-1">{sub}</p>
  </div>
);

const p1 = (v: number) => (v * 100).toFixed(1) + '%';
const th = 'text-left font-bold px-2 py-1.5 text-slate-500';

function Analysis({
  server, now, scope, dates, filterDate, period, setPeriod, selectedSlot, setSelectedSlot, dark,
}: {
  server: Server; now: number; scope: number[]; dates: string[]; filterDate: string;
  period: Period; setPeriod: (p: Period) => void; selectedSlot: string; setSelectedSlot: (s: string) => void; dark: boolean;
}) {
  const today = dateStr(new Date());
  const anchor = filterDate || today;
  const scopeName = scope.length === 1 ? SLOTS[scope[0]] : 'Semua line';
  const periodName = filterDate || `${HISTORY_DAYS} hari terakhir`;

  const perLine = SLOTS.map((_, i) => dates.reduce((acc, d) => addInto(acc, server.day(i, d)), emptyBucket()));
  const total = scope.reduce((acc, i) => addInto(acc, perLine[i]), emptyBucket());
  const m = metrics(total);
  const target = dates.reduce((a, d) => a + targetFor(server, scope, d, HOURS, now), 0);
  const hoursRun = dates.reduce((a, d) => a + HOURS.reduce((x, h) => x + server.elapsedHours(d, h, now), 0), 0);
  const uph = hoursRun ? total.total / hoursRun : 0;
  const hoursLeft = Math.max(0, (hourStartMs(today, 23) + 3600000 - now) / 3600000);
  const projection = filterDate === today ? Math.round(total.total + uph * hoursLeft) : null;

  const trend = buildTrend(server, scope, anchor, period, now);
  const defects = DEFECTS.map((name, i) => ({ name, value: total.defects[i] })).sort((a, b) => b.value - a.value);
  const stops = STOPS.map((name, i) => ({ name, value: Number((total.stops[i] / 60).toFixed(1)) }))
    .filter((s) => s.value > 0).sort((a, b) => b.value - a.value);

  // Detail per part (log): grafik cycle time + alert
  const log = server.log();
  const cycles: { time: string; ct: number; color: string }[] = [];
  const alerts: Row[] = [];
  const names = scope.map((i) => SLOTS[i]);
  for (let i = log.length - 1; i >= 0 && (cycles.length < 60 || alerts.length < 50); i--) {
    const r = log[i];
    if (filterDate && r.Date !== filterDate) continue;
    if (cycles.length < 60 && r.SlotName === selectedSlot) {
      cycles.push({
        time: new Date(r.Time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
        ct: Number(r.CycleTime.toFixed(1)),
        color: SPEED_COLOR[classify(r.CycleTime)],
      });
    }
    if (alerts.length < 50 && r.CycleTime >= 10 && names.includes(r.SlotName)) alerts.push(r);
  }
  cycles.reverse();

  const rank = SLOTS.map((name, i) => ({ name, i, b: perLine[i], m: metrics(perLine[i]) }));
  const worst = rank.filter((r) => r.b.total).sort((a, b) => a.m.oee - b.m.oee)[0]?.name;

  const axis = dark ? '#94a3b8' : '#64748b';
  const grid = dark ? '#2b3750' : '#e2e8f0';
  const tooltip = {
    contentStyle: { backgroundColor: dark ? '#0f172a' : '#fff', borderColor: grid, borderRadius: 6, fontSize: 11 },
    cursor: { fill: dark ? '#1e293b' : '#f1f5f9' },
  };
  const empty = (text: string) => <div className="h-full flex items-center justify-center text-center text-xs text-slate-500 px-4">{text}</div>;
  const oeeColor = m.oee >= TARGET_OEE ? '#0d9488' : m.oee >= 0.6 ? '#d97706' : '#e11d48';

  return (
    <div className="w-full max-w-[1900px] mx-auto mt-4 flex flex-col gap-4">
      <h2 className="text-sm font-black uppercase tracking-wider text-slate-700">Analisis Produksi : {scopeName} · {periodName}</h2>

      <div className="grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-6 gap-3">
        <Kpi label="OEE" value={p1(m.oee)} color={oeeColor} sub={`A ${p1(m.availability)} · P ${p1(m.performance)} · Q ${p1(m.quality)}`} />
        <Kpi label="Good vs Target" value={fmt(total.good)} sub={`Target ${fmt(target)} (${target ? pct(total.good, target).toFixed(1) : '0.0'}%) · total scan ${fmt(total.total)}`} />
        <Kpi label="Output / Jam" value={fmt(Math.round(uph))} sub={projection === null ? 'Rata-rata periode' : `Proyeksi akhir hari ${fmt(projection)} pcs`} />
        <Kpi label="Cycle Time Rata-rata" value={m.avgCt ? m.avgCt.toFixed(2) + 's' : '-'} sub={`${fmt(total.slow)} cycle slow (10-60s)`} />
        <Kpi label="Downtime" value={formatDuration(total.downSec)} color="#e11d48" sub={`${fmt(total.down)}x · MTTR ${formatDuration(m.mttr)} · MTBF ${formatDuration(m.mtbf)}`} />
        <Kpi label="Reject" value={total.total ? pct(total.bad, total.total).toFixed(2) + '%' : '-'} color="#d97706" sub={`${fmt(total.bad)} pcs · Yield ${p1(m.quality)}`} />
      </div>

      <Panel title="Trend Produksi (Simulasi)" note={`Acuan tanggal ${anchor} · target OEE ${TARGET_OEE * 100}%`}
        action={(
          <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Periode trend"
            className="text-xs border border-slate-300 rounded px-2 py-1 bg-white">
            <option value="daily">Harian (per jam)</option>
            <option value="weekly">Mingguan (per hari)</option>
            <option value="monthly">Bulanan (per tanggal)</option>
            <option value="yearly">Tahunan (per bulan)</option>
          </select>
        )}>
        <div className="h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={trend} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={grid} vertical={false} />
              <XAxis dataKey="label" stroke={axis} fontSize={10} />
              <YAxis stroke={axis} fontSize={10} tickFormatter={(v) => fmt(v)} width={60} />
              <Tooltip {...tooltip} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="good" name="Good" stackId="q" fill="#0d9488" isAnimationActive={false} />
              <Bar dataKey="bad" name="Reject" stackId="q" fill="#e11d48" isAnimationActive={false} />
              <Line dataKey="target" name="Target good" stroke="#d97706" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="text-[10px] font-bold text-slate-500 mt-3">Cycle time rata-rata (detik)</p>
        <div className="h-[130px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trend} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={grid} vertical={false} />
              <XAxis dataKey="label" stroke={axis} fontSize={10} />
              <YAxis stroke={axis} fontSize={10} width={60} domain={[(min: number) => Math.max(0, Math.floor(min - 1)), (max: number) => Math.ceil(max + 1)]} tickFormatter={(v) => Number(v).toFixed(1)} />
              <Tooltip {...tooltip} />
              <Line dataKey="ct" name="CT rata-rata (s)" stroke="#6366f1" strokeWidth={2} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Panel className="xl:col-span-2" title="Cycle Time Analysis" note="60 part terakhir · <10s Normal · 10-60s Slow · >60s Downtime"
          action={(
            <select value={selectedSlot} onChange={(e) => setSelectedSlot(e.target.value)} aria-label="Line untuk cycle time"
              className="text-xs border border-slate-300 rounded px-2 py-1 bg-white">
              {SLOTS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          )}>
          <div className="h-[280px]">
            {cycles.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={cycles} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={grid} vertical={false} />
                  <XAxis dataKey="time" stroke={axis} fontSize={10} />
                  <YAxis stroke={axis} fontSize={10} width={45} tickFormatter={(v) => `${v}s`} />
                  <Tooltip {...tooltip} />
                  <ReferenceLine y={10} stroke="#d97706" strokeDasharray="4 4" />
                  {cycles.some((c) => c.ct > 60) && <ReferenceLine y={60} stroke="#e11d48" strokeDasharray="4 4" />}
                  <Line dataKey="ct" name="Cycle time (s)" stroke="#0d9488" strokeWidth={2} isAnimationActive={false}
                    dot={(props: any) => <circle key={props.index} cx={props.cx} cy={props.cy} r={3.5} fill={props.payload.color} />} />
                </LineChart>
              </ResponsiveContainer>
            ) : empty('Detail per part hanya tersedia untuk 2 jam terakhir dan data live. Tanggal lampau memakai ringkasan per jam.')}
          </div>
        </Panel>

        <Panel title="Cycle Time Alerts" note="50 alert terbaru">
          <div className="h-[280px] overflow-y-auto space-y-2 pr-1">
            {alerts.length ? alerts.map((a) => (
              <div key={a.Barcode} className="flex gap-2 items-start bg-slate-50 border border-slate-200 rounded-md p-2">
                <span className="w-2 h-2 rounded-full mt-1 shrink-0" style={{ backgroundColor: SPEED_COLOR[classify(a.CycleTime)] }} />
                <div className="flex-1">
                  <p className="text-[11px] font-bold text-slate-700">
                    {a.CycleTime > 60 ? `Downtime ${formatDuration(a.CycleTime)} · ${a.Stop}` : `Slow speed (${Math.round(a.CycleTime)}s)`}
                  </p>
                  <p className="text-[10px] text-slate-500">{a.SlotName} · {a.Barcode} · {new Date(a.Time).toLocaleTimeString('id-ID')}</p>
                </div>
              </div>
            )) : empty('Tidak ada alert.')}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {([
          ['Pareto Reject', 'Jumlah pcs per jenis defect', defects, '#e11d48', 'pcs'],
          ['Pareto Downtime', 'Menit per penyebab', stops, '#d97706', 'menit'],
        ] as const).map(([title, note, data, color, unit]) => (
          <Panel key={title} title={title} note={note}>
            <div className="h-[220px]">
              {data.some((d) => d.value > 0) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={[...data]} layout="vertical" margin={{ top: 0, right: 20, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={grid} horizontal={false} />
                    <XAxis type="number" stroke={axis} fontSize={10} />
                    <YAxis type="category" dataKey="name" stroke={axis} fontSize={10} width={130} />
                    <Tooltip {...tooltip} />
                    <Bar dataKey="value" name={unit} fill={color} isAnimationActive={false} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              ) : empty('Belum ada data.')}
            </div>
          </Panel>
        ))}
      </div>

      <Panel title="Perbandingan Line" note={`${periodName} · baris merah = OEE terendah`}>
        <div className="overflow-x-auto">
          <table className="w-full text-[11px] font-mono whitespace-nowrap">
            <thead>
              <tr>{['Line', 'Output', 'Reject %', 'CT ideal', 'CT rata-rata', 'Downtime', 'Availability', 'Performance', 'Quality', 'OEE'].map((h) => <th key={h} className={th}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rank.map((r) => (
                <tr key={r.name} onClick={() => setSelectedSlot(r.name)}
                  className={`border-t border-slate-200 cursor-pointer ${r.name === worst ? 'bg-rose-50 text-rose-700' : ''} ${r.name === selectedSlot ? 'font-black' : ''}`}>
                  <td className="px-2 py-1.5">{r.name}</td>
                  <td className="px-2">{fmt(r.b.total)}</td>
                  <td className="px-2">{pct(r.b.bad, r.b.total).toFixed(2)}%</td>
                  <td className="px-2">{PROFILE[r.i].ideal.toFixed(1)}s</td>
                  <td className="px-2">{r.m.avgCt.toFixed(2)}s</td>
                  <td className="px-2">{formatDuration(r.b.downSec)}</td>
                  <td className="px-2">{p1(r.m.availability)}</td>
                  <td className="px-2">{p1(r.m.performance)}</td>
                  <td className="px-2">{p1(r.m.quality)}</td>
                  <td className="px-2 font-bold">{p1(r.m.oee)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Ringkasan per Shift" note={`${scopeName} · tanggal ${anchor} (Shift 3 = jam 00-06 dan 22-24 pada tanggal tersebut)`}>
        <div className="overflow-x-auto">
          <table className="w-full text-[11px] font-mono whitespace-nowrap">
            <thead>
              <tr>{['Shift', 'Output', 'Target Good', 'Pencapaian', 'Reject', 'Downtime', 'CT rata-rata', 'OEE'].map((h) => <th key={h} className={th}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {SHIFTS.map((shift) => {
                const b = emptyBucket();
                scope.forEach((i) => shift.hours.forEach((h) => addInto(b, server.hour(i, anchor, h))));
                const t = targetFor(server, scope, anchor, shift.hours, now);
                const x = metrics(b);
                return (
                  <tr key={shift.name} className="border-t border-slate-200">
                    <td className="px-2 py-1.5">{shift.name}</td>
                    <td className="px-2">{fmt(b.total)}</td>
                    <td className="px-2">{fmt(t)}</td>
                    <td className="px-2">{t ? pct(b.good, t).toFixed(1) + '%' : '-'}</td>
                    <td className="px-2">{fmt(b.bad)}</td>
                    <td className="px-2">{formatDuration(b.downSec)}</td>
                    <td className="px-2">{x.avgCt ? x.avgCt.toFixed(2) + 's' : '-'}</td>
                    <td className="px-2 font-bold">{b.total ? p1(x.oee) : '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Halaman utama                                                       */
/* ------------------------------------------------------------------ */
export default function HMIDashboard() {
  const [now, setNow] = useState(0); // waktu sync terakhir
  const [period, setPeriod] = useState<Period>('daily');
  const [isOnline, setIsOnline] = useState(true);
  const [lastUpdate, setLastUpdate] = useState('');
  const [filterDate, setFilterDate] = useState(todayStr());
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Kontrol simulasi
  const [simPaused, setSimPaused] = useState(false);
  const [simOffline, setSimOffline] = useState(false);

  const [viewMode, setViewMode] = useState<'all' | 'single'>('single');
  const [renderMode, setRenderMode] = useState<'3d' | '2d'>('3d');
  const [dark, setDark] = useState(false);

  useEffect(() => {
    try { setDark(localStorage.getItem('hmi-theme') === 'dark'); } catch {}
  }, []);
  const toggleTheme = () => {
    setDark(!dark);
    try { localStorage.setItem('hmi-theme', dark ? 'light' : 'dark'); } catch {}
  };
  const [selectedSlot, setSelectedSlot] = useState(SLOTS[0]);
  const [visibleLines, setVisibleLines] = useState<Record<string, boolean>>(
    SLOTS.reduce((acc, slot) => ({ ...acc, [slot]: true }), {})
  );

  // "Server" palsu: hidup di memori
  const serverRef = useRef<Server | null>(null);
  if (!serverRef.current) serverRef.current = createFakeServer();
  const server = serverRef.current;

  const offlineRef = useRef(false);
  offlineRef.current = simOffline;

  const pull = useCallback(() => {
    if (offlineRef.current) {
      setIsOnline(false);
      return;
    }
    setNow(Date.now());
    setLastUpdate(new Date().toLocaleTimeString());
    setIsOnline(true);
  }, []);

  useEffect(() => {
    const srv = serverRef.current!;
    srv.start(Date.now());
    const tick = () => {
      srv.tick();
      pull();
    };
    tick();
    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }, [pull]);

  const togglePause = () => {
    server.setPaused(!simPaused);
    setSimPaused(!simPaused);
  };
  const resetSim = () => {
    server.reset();
    pull();
  };

  const dates = useMemo(() => (filterDate ? [filterDate] : lastDates(HISTORY_DAYS)), [filterDate]);

  const statsBySlot = useMemo(() => {
    const res: Record<string, Stats> = {};
    SLOTS.forEach((slot, i) => {
      const sum = dates.reduce((acc, d) => addInto(acc, server.day(i, d)), emptyBucket());
      const { lastAt, lastCt } = server.line(i);
      res[slot] = {
        h: sum.total, g: sum.good, b: sum.bad, lastAt, lastCt,
        avgCt: metrics(sum).avgCt,
        speed: classify(lastAt ? (now - lastAt) / 1000 : 0),
      };
    });
    return res;
  }, [server, dates, now]);

  const toggleLine = useCallback((slot: string) => {
    setVisibleLines((prev) => ({ ...prev, [slot]: !prev[slot] }));
  }, []);

  const stepSlot = (dir: number) => {
    const i = SLOTS.indexOf(selectedSlot);
    setSelectedSlot(SLOTS[(i + dir + SLOTS.length) % SLOTS.length]);
  };

  // Export Excel: sheet Ringkasan (sesuai filter tanggal), Per Tanggal, dan Data Barcode (log lengkap)
  const exportExcel = async () => {
    setExporting(true);
    setError(null);
    try {
      const XLSX = await import('xlsx');
      const r2 = (v: number) => Number(v.toFixed(2));
      const at = Date.now();
      const scopeDates = filterDate ? [filterDate] : lastDates(HISTORY_DAYS);
      const label = filterDate || `${HISTORY_DAYS} hari terakhir`;
      const row = (b: Bucket) => {
        const x = metrics(b);
        return {
          Total: b.total, Good: b.good, Bad: b.bad, 'Yield (%)': r2(pct(b.good, b.total)), 'Reject (%)': r2(pct(b.bad, b.total)),
          'CT rata-rata (s)': r2(x.avgCt), 'Cycle Slow': b.slow, 'Downtime (x)': b.down, 'Downtime (menit)': r2(b.downSec / 60),
          'Availability (%)': r2(x.availability * 100), 'Performance (%)': r2(x.performance * 100), 'OEE (%)': r2(x.oee * 100),
        };
      };
      const sheet = (rows: object[], width = 16) => {
        const ws = XLSX.utils.json_to_sheet(rows);
        ws['!cols'] = Array(Object.keys(rows[0] || {}).length).fill({ wch: width });
        return ws;
      };

      // 1) Ringkasan per line
      const all = emptyBucket();
      const summary = SLOTS.map((slot, i) => {
        const b = scopeDates.reduce((acc, d) => addInto(acc, server.day(i, d)), emptyBucket());
        addInto(all, b);
        return { Line: slot, Tanggal: label, ...row(b) };
      });
      summary.push({ Line: 'SEMUA LINE', Tanggal: label, ...row(all) });
      const wsSum = sheet(summary);

      // 2) Per tanggal (90 hari terakhir)
      const perDate = SLOTS.flatMap((slot, i) =>
        lastDates(HISTORY_DAYS).map((d) => ({ Line: slot, Tanggal: d, ...row(server.day(i, d)) })).filter((r) => r.Total > 0));
      const wsDate = sheet(perDate);

      // 3) Trend per jam pada tanggal terpilih
      const day = filterDate || todayStr();
      const hourly = SLOTS.flatMap((slot, i) =>
        HOURS.map((h) => ({
          Line: slot, Tanggal: day, Jam: `${pad2(h)}:00`,
          Target: Math.round(targetPerHour(i) * server.elapsedHours(day, h, at)), ...row(server.hour(i, day, h)),
        })).filter((r) => r.Total > 0));
      const wsHour = sheet(hourly);

      // 4) Pareto reject & downtime
      const wsPareto = sheet([
        ...DEFECTS.map((name, i) => ({ Kategori: 'Reject (pcs)', Penyebab: name, Nilai: all.defects[i] })),
        ...STOPS.map((name, i) => ({ Kategori: 'Downtime (menit)', Penyebab: name, Nilai: r2(all.stops[i] / 60) })),
      ], 24);

      // 5) Log barcode (detail per part: 2 jam terakhir + live)
      const raw = server.log()
        .filter((r) => !filterDate || r.Date === filterDate)
        .map((r, i) => ({
          No: i + 1,
          Waktu: new Date(r.Time).toLocaleString('id-ID'),
          Tanggal: r.Date,
          Line: r.SlotName,
          Barcode: r.Barcode,
          Status: r.Status,
          'Cycle Time (s)': r2(r.CycleTime),
          'Status Cycle': classify(r.CycleTime),
          Defect: r.Defect,
          'Penyebab Stop': r.Stop,
        }));
      const wsRaw = sheet(raw, 18);

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, wsSum, 'Ringkasan');
      XLSX.utils.book_append_sheet(wb, wsDate, 'Per Tanggal');
      XLSX.utils.book_append_sheet(wb, wsHour, 'Trend Per Jam');
      XLSX.utils.book_append_sheet(wb, wsPareto, 'Pareto');
      XLSX.utils.book_append_sheet(wb, wsRaw, 'Data Barcode');
      XLSX.writeFile(wb, `laser_marker_${stamp(new Date())}.xlsx`);
    } catch (err: any) {
      setError(err?.message || 'Gagal mengekspor file Excel.');
    } finally {
      setExporting(false);
    }
  };

  const cur = statsBySlot[selectedSlot];

  return (
    <div data-theme={dark ? 'dark' : 'light'} className="lm min-h-screen bg-slate-100 text-slate-800 font-sans p-4 sm:p-6 overflow-x-hidden flex flex-col">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />

      {/* HEADER DASHBOARD */}
      <header className="flex flex-col lg:flex-row justify-between items-start lg:items-center bg-white p-4 rounded-xl shadow-sm border border-slate-200 mb-4 gap-4">
        <div>
          <h1 className="text-2xl font-black text-indigo-700 tracking-wide">LASER MARKER HMI</h1>
          <p className="text-xs text-slate-500 mt-0.5 font-medium">PRODUCTION FLOW MONITORING SYSTEM</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Kontrol simulasi */}
          <div role="group" aria-label="Kontrol simulasi" className="flex items-center gap-1 bg-amber-50 border border-amber-200 rounded-lg p-0.5">
            <button onClick={togglePause} aria-pressed={simPaused} className="text-xs font-bold px-3 py-1.5 rounded-md text-amber-700 hover:bg-amber-100 transition-colors">
              {simPaused ? '▶ Lanjut' : '⏸ Jeda'}
            </button>
            <button onClick={() => setSimOffline((v) => !v)} aria-pressed={simOffline} className="text-xs font-bold px-3 py-1.5 rounded-md text-amber-700 hover:bg-amber-100 transition-colors">
              {simOffline ? 'Sambungkan' : 'Putus Koneksi'}
            </button>
            <button onClick={resetSim} className="text-xs font-bold px-3 py-1.5 rounded-md text-amber-700 hover:bg-amber-100 transition-colors">
              Reset Data
            </button>
          </div>

          {/* 3D / 2D dan tema */}
          <div role="group" aria-label="Jenis tampilan" className="flex bg-slate-100 border border-slate-200 rounded-lg p-0.5">
            {(['3d', '2d'] as const).map((m) => (
              <button key={m} onClick={() => setRenderMode(m)} aria-pressed={renderMode === m}
                className={`text-xs font-bold px-3 py-1.5 rounded-md ${renderMode === m ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600'}`}>
                {m.toUpperCase()}
              </button>
            ))}
          </div>
          <button onClick={toggleTheme} className="text-xs font-bold px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
            {dark ? '☀ Tema terang' : '🌙 Tema gelap'}
          </button>

          {/* Pilihan mode tampilan */}
          <div role="group" aria-label="Mode tampilan" className="flex bg-slate-100 border border-slate-200 rounded-lg p-0.5">
            {([['all', 'Semua Line'], ['single', 'Satu Line']] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setViewMode(key)}
                aria-pressed={viewMode === key}
                className={`text-xs font-bold px-3 py-1.5 rounded-md transition-colors ${
                  viewMode === key ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:text-indigo-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Filter Tanggal */}
          <div className="flex items-center gap-2 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
            <label htmlFor="filter-date" className="text-xs font-bold text-slate-600">Filter Tanggal:</label>
            <input
              id="filter-date"
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="text-xs border border-slate-300 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
            />
            {filterDate && (
              <button onClick={() => setFilterDate('')} title="Tampilkan data semua tanggal" className="text-[10px] font-bold text-rose-500 hover:text-rose-700">
                Semua tanggal
              </button>
            )}
          </div>

          {/* Export Excel */}
          <button
            onClick={exportExcel}
            disabled={exporting}
            className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 transition-colors shadow-sm disabled:opacity-50"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 4v12m0 0l-4-4m4 4l4-4" />
            </svg>
            {exporting ? 'Mengekspor...' : 'Export Excel'}
          </button>

          {/* Status Sistem */}
          <div className="flex flex-col items-end">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold text-slate-500 tracking-wider">STATUS:</span>
              <div
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  isOnline ? 'bg-emerald-100 text-emerald-700 border border-emerald-300' : 'bg-rose-100 text-rose-700 border border-rose-300'
                }`}
              >
                {isOnline ? 'ONLINE' : 'OFFLINE'}
              </div>
            </div>
            <p className="text-[9px] text-slate-400 mt-1">LAST SYNC: {lastUpdate || '--:--:--'}</p>
          </div>
        </div>
      </header>

      {error && (
        <div className="mb-4 bg-rose-50 border border-rose-200 rounded-xl p-3 text-sm text-rose-700">{error}</div>
      )}

      {/* MODE A: SEMUA LINE */}
      {viewMode === 'all' && renderMode === '2d' && (
        <div className="flex-1 grid grid-cols-1 xl:grid-cols-2 gap-4 w-full max-w-[1600px] mx-auto content-start">
          {SLOTS.map((slot) => (
            <SlotCard key={slot} slot={slot} stats={statsBySlot[slot]} visible={visibleLines[slot]} onToggle={toggleLine} online={isOnline} paused={simPaused} />
          ))}
        </div>
      )}

      {viewMode === 'all' && renderMode === '3d' && (
        <div className="w-full max-w-[1900px] mx-auto bg-white rounded-xl shadow-sm border border-slate-200 p-3">
          <div className="flex flex-wrap gap-2 mb-3">
            {SLOTS.map((slot) => (
              <button key={slot} onClick={() => toggleLine(slot)} aria-pressed={visibleLines[slot]}
                className={`flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-md border ${visibleLines[slot] ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-slate-100 text-slate-500 border-slate-200'}`}>
                <EyeIcon off={!visibleLines[slot]} /> {slot}
              </button>
            ))}
          </div>
          {SLOTS.some((slot) => visibleLines[slot]) ? (
            <Line3D dark={dark} paused={simPaused} online={isOnline} lines={SLOTS.filter((slot) => visibleLines[slot]).map((slot) => ({ slot, stats: statsBySlot[slot] }))} />
          ) : (
            <p className="p-8 text-center text-sm text-slate-500">Semua line disembunyikan. Pilih line di atas untuk menampilkannya.</p>
          )}
        </div>
      )}

      {/* MODE B: SATU LINE (FULLWIDE) */}
      {viewMode === 'single' && (
        <div className="flex-1 w-full max-w-[1900px] mx-auto flex flex-col">
          <div className="flex-1 bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
            <div className="bg-slate-50 border-b border-slate-200 p-3 sm:p-4 flex flex-wrap justify-between items-center gap-3">
              <div className="flex items-center gap-2">
                <button onClick={() => stepSlot(-1)} aria-label="Slot sebelumnya" className="w-8 h-8 rounded-md border border-slate-300 bg-white text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 font-bold">‹</button>
                <label htmlFor="slot-select" className="sr-only">Pilih Slot Name</label>
                <select
                  id="slot-select"
                  value={selectedSlot}
                  onChange={(e) => setSelectedSlot(e.target.value)}
                  className="text-base font-black text-slate-800 uppercase border border-slate-300 rounded-md px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {SLOTS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <button onClick={() => stepSlot(1)} aria-label="Slot berikutnya" className="w-8 h-8 rounded-md border border-slate-300 bg-white text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 font-bold">›</button>
              </div>
              <div className="flex flex-col items-end gap-1">
                <Chips total={cur.h} good={cur.g} bad={cur.b} />
                <CycleChip stats={cur} />
              </div>
            </div>

            <div className="flex-1 flex items-center justify-center p-3 sm:p-6 overflow-x-auto">
              <div className="w-full">
                {renderMode === '3d' ? (
                  <Line3D dark={dark} paused={simPaused} online={isOnline} lines={[{ slot: selectedSlot, stats: cur }]} />
                ) : (
                  <LineFlow good={cur.g} bad={cur.b} total={cur.h} size="lg" online={isOnline} speed={cur.speed} paused={simPaused} />
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {now > 0 && (
        <Analysis
          server={server} now={now} dates={dates} filterDate={filterDate} dark={dark}
          scope={viewMode === 'single' ? [SLOTS.indexOf(selectedSlot)] : SLOTS.map((_, i) => i)}
          period={period} setPeriod={setPeriod} selectedSlot={selectedSlot} setSelectedSlot={setSelectedSlot}
        />
      )}
    </div>
  );
}