'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback, memo, useId } from 'react';
import { createPortal } from 'react-dom';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  ResponsiveContainer, ComposedChart, BarChart, LineChart, Bar, Cell, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, ReferenceLine,
} from 'recharts';

const SLOTS = ['Laser 01', 'Laser 02', 'Laser 03', 'Laser 04', 'Laser 05', 'Laser 06'];
const TICK_MS = 1000;
const HISTORY_DAYS = 90;
const TARGET_OEE = 0.75;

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
  defects: number[]; stops: number[];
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
  let clearedAt = 0;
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
.lm[data-theme=light] { background-color: #f8fafc; }
.lm[data-theme=dark] { color-scheme: dark; background-color: #030712; color: #e0f7ff; background-image: radial-gradient(900px 500px at 10% -10%, rgba(34,211,238,.16), transparent 60%), radial-gradient(800px 500px at 100% 0%, rgba(168,85,247,.14), transparent 60%), linear-gradient(rgba(34,211,238,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,.045) 1px, transparent 1px); background-size: auto, auto, 40px 40px, 40px 40px; background-attachment: fixed; }
.lm[data-theme=dark] .bg-white { background-color: rgba(7,17,31,.88); }
.lm[data-theme=dark] .bg-slate-50, .lm[data-theme=dark] .bg-slate-100 { background-color: rgba(4,11,22,.92); }
.lm[data-theme=dark] .bg-slate-200 { background-color: #0f2236; }
.lm[data-theme=dark] .text-slate-800, .lm[data-theme=dark] .text-slate-700 { color: #e0f7ff; }
.lm[data-theme=dark] .text-slate-600, .lm[data-theme=dark] .text-slate-500, .lm[data-theme=dark] .text-slate-400 { color: #8fb3c7; }
.lm[data-theme=dark] .border-slate-200, .lm[data-theme=dark] .border-slate-300 { border-color: rgba(34,211,238,.2); }
.lm[data-theme=dark] .shadow-sm { box-shadow: 0 0 0 1px rgba(34,211,238,.05), 0 12px 36px -16px rgba(34,211,238,.42); }
.lm[data-theme=dark] h1 { text-shadow: 0 0 16px rgba(34,211,238,.7); }
.lm[data-theme=dark] h2, .lm[data-theme=dark] h3 { letter-spacing: .06em; }
.lm[data-theme=dark] .bg-teal-600 { background-color: rgba(34,211,238,.18); color: #cffafe; box-shadow: inset 0 0 0 1px rgba(34,211,238,.65), 0 0 16px rgba(34,211,238,.4); }
.lm[data-theme=dark] .bg-teal-50, .lm[data-theme=dark] .bg-teal-100, .lm[data-theme=dark] .hover\\:bg-teal-50:hover, .lm[data-theme=dark] .hover\\:bg-teal-100:hover { background-color: rgba(34,211,238,.1); }
.lm[data-theme=dark] .text-teal-700, .lm[data-theme=dark] .text-teal-600, .lm[data-theme=dark] .hover\\:text-teal-800:hover { color: #67e8f9; }
.lm[data-theme=dark] .border-teal-200, .lm[data-theme=dark] .border-teal-300 { border-color: rgba(34,211,238,.4); }
.lm[data-theme=dark] .bg-emerald-50, .lm[data-theme=dark] .bg-emerald-100, .lm[data-theme=dark] .hover\\:bg-emerald-50:hover, .lm[data-theme=dark] .hover\\:bg-emerald-100:hover { background-color: rgba(52,211,153,.12); }
.lm[data-theme=dark] .text-emerald-700, .lm[data-theme=dark] .text-emerald-600 { color: #6ee7b7; }
.lm[data-theme=dark] .border-emerald-200, .lm[data-theme=dark] .border-emerald-300 { border-color: rgba(52,211,153,.4); }
.lm[data-theme=dark] .bg-emerald-600 { background-color: rgba(16,185,129,.22); color: #a7f3d0; box-shadow: inset 0 0 0 1px rgba(52,211,153,.6), 0 0 16px rgba(52,211,153,.35); }
.lm[data-theme=dark] .bg-rose-50, .lm[data-theme=dark] .bg-rose-100, .lm[data-theme=dark] .hover\\:bg-rose-50:hover, .lm[data-theme=dark] .hover\\:bg-rose-100:hover { background-color: rgba(244,63,94,.12); }
.lm[data-theme=dark] .text-rose-700, .lm[data-theme=dark] .text-rose-600 { color: #fda4af; }
.lm[data-theme=dark] .border-rose-200, .lm[data-theme=dark] .border-rose-300 { border-color: rgba(244,63,94,.45); }
.lm[data-theme=dark] .bg-amber-50, .lm[data-theme=dark] .bg-amber-100, .lm[data-theme=dark] .hover\\:bg-amber-50:hover, .lm[data-theme=dark] .hover\\:bg-amber-100:hover { background-color: rgba(168,85,247,.12); }
.lm[data-theme=dark] .text-amber-700, .lm[data-theme=dark] .text-amber-600 { color: #d8b4fe; }
.lm[data-theme=dark] .border-amber-200, .lm[data-theme=dark] .border-amber-300 { border-color: rgba(168,85,247,.45); }
.lm[data-theme=dark] select, .lm[data-theme=dark] input { background-color: #050c18; color: #cffafe; border-color: rgba(34,211,238,.3); }
.lm[data-theme=dark] svg [fill="#f1f5f9"] { fill: #050c18; }
.lm[data-theme=dark] svg [fill="#e2e8f0"] { fill: #0f2236; }
.lm[data-theme=dark] svg [fill="#cbd5e1"] { fill: #18324c; }
.lm[data-theme=dark] svg [fill="#94a3b8"] { fill: #1d6f8c; }
.lm[data-theme=dark] svg [stroke="#94a3b8"] { stroke: #1d6f8c; }
.lm[data-theme=dark] svg [stroke="#0d9488"] { stroke: #22d3ee; }
.lm[data-theme=dark] svg text[fill="#334155"] { fill: #e0f7ff; }
.lm[data-theme=dark] svg text[fill="#475569"] { fill: #67e8f9; }
.lm[data-theme=dark] svg [fill="#f0fdf4"] { fill: #04241a; }
.lm[data-theme=dark] svg [fill="#fef2f2"] { fill: #2a0b14; }
.lm[data-theme=dark] svg [fill="#bbf7d0"] { fill: #0b5236; }
.lm[data-theme=dark] svg [fill="#fecaca"] { fill: #6b1426; }
.lm[data-theme=dark] svg [fill="#fde68a"] { fill: #4a2a0a; }
.lm[data-theme=dark] svg [stroke="#bbf7d0"] { stroke: #116149; }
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

        {[70, 250, 480, 700].map((x) => <line key={x} x1={x} y1="170" x2={x} y2="250" stroke="#94a3b8" strokeWidth="6" />)}
        {[680, 760].map((x) => <line key={x} x1={x} y1="314" x2={x} y2="335" stroke="#94a3b8" strokeWidth="6" />)}

        <polygon points="588,166 612,166 668,300 646,300" fill="#cbd5e1" stroke="#64748b" strokeWidth="2" />

        <rect x="20" y="146" width="760" height="4" fill="#94a3b8" />
        <rect x="20" y="150" width="760" height="16" rx="8" fill="#334155" />
        <line x1="30" x2="770" y1="158" y2="158" stroke="#64748b" strokeWidth="2" strokeDasharray="6 10" className="belt" />
        <rect x="20" y="166" width="760" height="4" fill="#94a3b8" />
        {[28, 772].map((x) => <circle key={x} cx={x} cy="158" r="11" fill="#64748b" stroke="#334155" strokeWidth="2" />)}

        <g clipPath={`url(#${id('ca')})`}><g className="mv">{partXs(20, 350).map((x) => <Part key={x} x={x} tone={`url(#${id('m')})`} marked={false} />)}</g></g>
        <g clipPath={`url(#${id('cb')})`}><g className="mv">{partXs(470, 780).map((x) => <Part key={x} x={x} tone={`url(#${id('m')})`} marked />)}</g></g>

        <rect x="640" y="296" width="140" height="4" fill="#fca5a5" />
        <rect x="640" y="300" width="140" height="14" rx="7" fill="#334155" />
        <line x1="650" x2="770" y1="307" y2="307" stroke="#64748b" strokeWidth="2" strokeDasharray="6 10" className="belt" />
        <g clipPath={`url(#${id('cc')})`} style={{ opacity: flash ? 1 : 0, transition: 'opacity .4s' }}>
          <g transform="translate(0,150)"><g className="mv">{partXs(650, 780).map((x) => <Part key={x} x={x} tone={`url(#${id('r')})`} marked />)}</g></g>
        </g>

        <rect x="108" y="84" width="8" height="66" fill="#64748b" />
        <rect x="164" y="84" width="8" height="66" fill="#64748b" />
        <rect x="104" y="76" width="72" height="12" rx="2" fill="#475569" />
        <polygon points="140,106 126,142 154,142" fill="#ef4444" opacity=".28" className="beam" />
        <rect x="128" y="88" width="24" height="18" rx="2" fill="#1e293b" />
        <circle cx="140" cy="106" r="4" fill="#ef4444" className="beam" />
        <line x1="124" x2="156" y1="142" y2="142" stroke="#ef4444" strokeWidth="2" className="beam" />

        <rect x="215" y="14" width="90" height="84" rx="3" fill="#e2e8f0" stroke="#64748b" strokeWidth="3" />
        <text x="260" y="27" textAnchor="middle" fontSize="9" fontWeight="800" fill="#334155" letterSpacing=".06em">SERVER / PLC</text>
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <rect x="223" y={34 + i * 20} width="74" height="15" fill="#334155" />
            <circle cx="232" cy={41.5 + i * 20} r="2.5" fill="#22c55e" className={`led ${i === 1 ? 'd2' : i === 2 ? 'd3' : ''}`} />
            <path d={`M244 ${38 + i * 20}h44M244 ${41.5 + i * 20}h44M244 ${45 + i * 20}h44`} stroke="#64748b" strokeWidth="1" />
          </g>
        ))}

        <path d="M140 76 V56 H215" fill="none" stroke="#0d9488" strokeWidth="1.6" className="sig" />
        <path d="M305 56 H410 V50" fill="none" stroke="#0d9488" strokeWidth="1.6" className="sig" />
        <path d="M305 40 H540 V56" fill="none" stroke="#0d9488" strokeWidth="1.6" className="sig" />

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

        <rect x="800" y="110" width="140" height="64" fill="#f0fdf4" stroke="#16a34a" strokeWidth="3" />
        <rect x="800" y="110" width="140" height="8" fill={`url(#${id('hz')})`} />
        <path d="M812 126v42M830 126v42M848 126v42M866 126v42M884 126v42M902 126v42M920 126v42" stroke="#bbf7d0" strokeWidth="2" />
        <rect x="800" y="262" width="140" height="68" fill="#fef2f2" stroke="#dc2626" strokeWidth="3" className={flash ? 'lamp-blink' : ''} />
        <rect x="800" y="262" width="140" height="8" fill={`url(#${id('hz')})`} />
        <path d="M812 278v46M830 278v46M848 278v46M866 278v46M884 278v46M902 278v46M920 278v46" stroke="#fecaca" strokeWidth="2" />
        <CounterPanel x={800} y={26} label="GOOD" color="#16a34a" digit="#4ade80" value={good} />
        <CounterPanel x={800} y={192} label="REJECT" color="#dc2626" digit="#f87171" value={bad} />
        <CounterPanel x={40} y={262} label="TOTAL SCAN" color="#475569" digit="#fbbf24" value={total} />

        {([['1 · BARCODE SCAN', 140], ['2 · LASER MARKING', 410], ['3 · SORTING', 600]] as const).map(([t, x]) => (
          <text key={t} x={x} y="196" textAnchor="middle" fontSize="11" fontWeight="800" fill="#475569" letterSpacing=".05em">{t}</text>
        ))}
        <text x="22" y="118" fontSize="10" fontWeight="700" fill="#64748b" letterSpacing=".08em">INFEED →</text>
        <text x="760" y="330" textAnchor="end" fontSize="9" fontWeight="700" fill="#b91c1c">REJECT LINE</text>
      </svg>
    </div>
  );
});

function Chips({ total, good, bad }: { total: number; good: number; bad: number }) {
  return (
    <div className="flex flex-wrap gap-2 text-[10px] sm:text-xs font-bold">
      <span className="bg-slate-200 text-slate-700 px-2 py-0.5 rounded">Total: {fmt(total)}</span>
      <span className="bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded">Good: {fmt(good)}</span>
      <span className="bg-rose-100 text-rose-700 px-2 py-0.5 rounded">Bad: {fmt(bad)}</span>
      <span className="bg-teal-100 text-teal-700 px-2 py-0.5 rounded">Yield: {total ? pct(good, total).toFixed(1) + '%' : '-'}</span>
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
    <div className="bg-white rounded shadow-sm border border-slate-200 overflow-hidden flex flex-col">
      <div className="bg-slate-50 border-b border-slate-200 p-3 flex flex-wrap justify-between items-center gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-bold text-slate-800 uppercase">{slot}</h2>
          <Chips total={stats.h} good={stats.g} bad={stats.b} />
          <CycleChip stats={stats} />
        </div>
        <button
          onClick={() => onToggle(slot)}
          aria-pressed={!visible}
          className="text-xs font-bold text-teal-600 hover:text-teal-800 bg-teal-50 hover:bg-teal-100 px-3 py-1.5 rounded transition-colors flex items-center gap-1 border border-teal-200"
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

type Line3DItem = { slot: string; stats: Stats };

const rbox3 = (w: number, h: number, d: number, r = 0.03) =>
  new RoundedBoxGeometry(w, h, d, 2, Math.max(0.002, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)));

const flat = (geo: THREE.BufferGeometry, matrix: THREE.Matrix4) => {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  geo.dispose();
  g.applyMatrix4(matrix);
  Object.keys(g.attributes).forEach((k) => {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  });
  return g;
};

const boxesGeo = (items: [number[], number[]][]) =>
  mergeGeometries(items.map(([s, p]) => flat(new THREE.BoxGeometry(s[0], s[1], s[2]), new THREE.Matrix4().makeTranslation(p[0], p[1], p[2]))))!;

const canvasTex = (size: number, draw: (g: CanvasRenderingContext2D, s: number) => void) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d')!, size);
  return new THREE.CanvasTexture(canvas);
};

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
    const bg = new THREE.Color('#e8edf3');
    scene.background = bg;
    const fog = new THREE.Fog('#e8edf3', 60, 160);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 250);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    host.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envTex = pmrem.fromScene(room, 0.04).texture;
    (room as unknown as { dispose?: () => void }).dispose?.();
    pmrem.dispose();
    scene.environment = envTex;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.minPolarAngle = 0.18;
    controls.maxPolarAngle = Math.PI / 2.04;
    controls.minDistance = 8;
    controls.maxDistance = 95;
    controls.target.set(0, 1.2, 0);

    const hemi = new THREE.HemisphereLight('#ffffff', '#64748b', 0.8);
    const keyLight = new THREE.DirectionalLight('#fff7ec', 2.4);
    keyLight.position.set(-12, 24, 16);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    const span = Math.min(36, 13 + count * 4);
    Object.assign(keyLight.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 90 });
    keyLight.shadow.bias = -0.00025;
    keyLight.shadow.normalBias = 0.03;
    const fillLight = new THREE.DirectionalLight('#bfdbfe', 0.6);
    fillLight.position.set(14, 10, -18);
    const rimA = new THREE.PointLight('#22d3ee', 120, 40);
    rimA.position.set(-6, 7, 8);
    const rimB = new THREE.PointLight('#a855f7', 100, 40);
    rimB.position.set(8, 7, -8);
    rimA.visible = rimB.visible = false;
    scene.add(hemi, keyLight, fillLight, rimA, rimB);

    const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.48, ...extra });
    const paint = (color: string) =>
      new THREE.MeshPhysicalMaterial({ color, metalness: 0.2, roughness: 0.34, clearcoat: 0.8, clearcoatRoughness: 0.18 });

    const floorTex = canvasTex(512, (g, s) => {
      g.fillStyle = '#dcdcdc';
      g.fillRect(0, 0, s, s);
      const img = g.getImageData(0, 0, s, s);
      for (let i = 0; i < img.data.length; i += 4) {
        const n = (Math.random() - 0.5) * 18;
        img.data[i] += n;
        img.data[i + 1] += n;
        img.data[i + 2] += n;
      }
      g.putImageData(img, 0, 0);
      g.strokeStyle = 'rgba(0,0,0,0.14)';
      g.lineWidth = 3;
      [0, s].forEach((v) => {
        g.beginPath(); g.moveTo(v, 0); g.lineTo(v, s); g.stroke();
        g.beginPath(); g.moveTo(0, v); g.lineTo(s, v); g.stroke();
      });
    });
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(45, 45);
    floorTex.colorSpace = THREE.SRGBColorSpace;
    floorTex.anisotropy = 4;
    const floorMat = mat('#d7dee7', { roughness: 0.85, metalness: 0.04, map: floorTex });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.08;
    floor.receiveShadow = true;
    scene.add(floor);

    const gridDark = new THREE.GridHelper(100, 100, '#22d3ee', '#0e7490');
    gridDark.position.y = -0.065;
    const gridMat = gridDark.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.3;
    gridDark.visible = false;
    scene.add(gridDark);

    const glowTex = canvasTex(64, (g, s) => {
      const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(0.25, 'rgba(255,255,255,0.5)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, s, s);
    });

    const steel = mat('#aebbc9', { metalness: 0.85, roughness: 0.28 });
    const brightSteel = mat('#dce4ec', { metalness: 0.9, roughness: 0.22 });
    const darkSteel = mat('#334155', { metalness: 0.72, roughness: 0.34 });
    const frame = mat('#64748b', { metalness: 0.78, roughness: 0.32 });
    const black = mat('#172333', { metalness: 0.48, roughness: 0.38 });
    const rubber = mat('#111827', { metalness: 0.05, roughness: 0.86 });
    const yellow = paint('#f4c430');
    const yellowDark = mat('#b7791f', { metalness: 0.55, roughness: 0.42 });
    const blank = mat('#dbe4ed', { metalness: 0.7, roughness: 0.28 });
    const paper = mat('#f8fafc', { metalness: 0.02, roughness: 0.75 });
    const ink = mat('#020617', { metalness: 0.1, roughness: 0.7 });
    const redPart = paint('#dc5656');
    const safetyGlass = new THREE.MeshPhysicalMaterial({
      color: '#ff9a3c', transparent: true, opacity: 0.32, roughness: 0.05, metalness: 0, clearcoat: 1, depthWrite: false,
    });
    const laserMat = new THREE.MeshBasicMaterial({ color: '#ff2638', transparent: true, opacity: 0.9 });
    const beamMat = new THREE.MeshBasicMaterial({ color: '#ff3030', transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false });
    const ledGreen = mat('#22c55e', { emissive: '#16a34a', emissiveIntensity: 1.2, metalness: 0.1 });
    const ledAmber = mat('#f59e0b', { emissive: '#d97706', emissiveIntensity: 1.0, metalness: 0.1 });
    const ledRed = mat('#ef4444', { emissive: '#dc2626', emissiveIntensity: 1.2, metalness: 0.1 });
    const cabinetMat = paint('#d5dbe2');
    const goodBinMat = paint('#15803d');
    const badBinMat = paint('#b91c1c');
    const neon = new THREE.MeshBasicMaterial({ color: '#22d3ee', visible: false });
    const neonViolet = new THREE.MeshBasicMaterial({ color: '#a855f7', visible: false });

    const S = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const tmp = new THREE.Object3D();
    const put = (m: THREE.Material, geo: THREE.BufferGeometry, p: number[], rot: number[] = [0, 0, 0], q?: THREE.Quaternion) => {
      tmp.position.set(p[0], p[1], p[2]);
      if (q) tmp.quaternion.copy(q);
      else tmp.rotation.set(rot[0], rot[1], rot[2]);
      tmp.updateMatrix();
      const list = S.get(m) || [];
      list.push(flat(geo, tmp.matrix));
      S.set(m, list);
    };
    const sbox = (m: THREE.Material, s: number[], p: number[], r = 0.02) =>
      put(m, r > 0 ? rbox3(s[0], s[1], s[2], r) : new THREE.BoxGeometry(s[0], s[1], s[2]), p);
    const scyl = (m: THREE.Material, radius: number, length: number, p: number[], radial = 20, rot?: number[]) =>
      put(m, new THREE.CylinderGeometry(radius, radius, length, radial), p, rot);
    const sbeam = (m: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, t = 0.09) => {
      const d = b.clone().sub(a);
      put(m, new THREE.BoxGeometry(t, d.length(), t), [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2], undefined,
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    };
    const sbolt = (x: number, y: number, z: number) => scyl(brightSteel, 0.055, 0.025, [x, y, z], 8, [Math.PI / 2, 0, 0]);
    const X = Math.PI / 2;

    sbox(yellow, [18.8, 0.018, 0.075], [-0.4, 0.015, -2.35], 0);
    sbox(yellow, [18.8, 0.018, 0.075], [-0.4, 0.015, 2.35], 0);
    [-2.35, 2.35].forEach((z) => sbox(neon, [18.8, 0.02, 0.03], [-0.4, 0.026, z], 0));
    for (let x = -8.5; x < 8.5; x += 1.1) sbox(yellow, [0.52, 0.02, 0.08], [x, 0.02, 2.8], 0);

    sbox(rubber, [16.6, 0.16, 1.52], [-0.45, 1.28, 0], 0.03);
    sbox(darkSteel, [16.8, 0.18, 1.72], [-0.45, 1.16, 0], 0.03);
    [-0.91, 0.91].forEach((z) => {
      sbox(brightSteel, [16.7, 0.3, 0.13], [-0.45, 1.38, z], 0.03);
      sbox(yellow, [16.7, 0.045, 0.035], [-0.45, 1.55, z], 0);
      sbox(neon, [16.7, 0.02, 0.02], [-0.45, 1.46, z + Math.sign(z) * 0.075], 0);
    });
    [-8.75, 7.85].forEach((x) => scyl(steel, 0.17, 1.62, [x, 1.28, 0], 28, [X, 0, 0]));
    for (let x = -8.1; x <= 7.3; x += 0.68) {
      scyl(steel, 0.105, 1.68, [x, 1.22, 0], 16, [X, 0, 0]);
      scyl(darkSteel, 0.13, 0.06, [x, 1.22, -0.86], 16, [X, 0, 0]);
      scyl(darkSteel, 0.13, 0.06, [x, 1.22, 0.86], 16, [X, 0, 0]);
    }
    const legXs = [-7.4, -3.8, -0.2, 3.4, 6.8];
    legXs.forEach((x) => {
      [-0.72, 0.72].forEach((z) => {
        sbox(frame, [0.18, 1.08, 0.18], [x, 0.57, z], 0.025);
        sbox(darkSteel, [0.34, 0.09, 0.34], [x, 0.06, z], 0.02);
        scyl(yellowDark, 0.085, 0.12, [x, 0.015, z], 12);
        sbolt(x, 1.42, z + (z > 0 ? 0.08 : -0.08));
      });
      sbox(steel, [0.16, 0.12, 1.55], [x, 0.9, 0], 0.02);
    });
    for (let i = 0; i < legXs.length - 1; i++) {
      const x1 = legXs[i], x2 = legXs[i + 1];
      sbeam(frame, new THREE.Vector3(x1, 0.15, -0.72), new THREE.Vector3(x2, 0.95, -0.72), 0.075);
      sbeam(frame, new THREE.Vector3(x1, 0.95, 0.72), new THREE.Vector3(x2, 0.15, 0.72), 0.075);
    }
    [-7.6, -4.2, -0.7, 2.8, 6.2].forEach((x) => [-0.99, 0.99].forEach((z) => sbolt(x, 1.43, z)));

    [-1.12, 1.12].forEach((z) => {
      sbox(darkSteel, [0.24, 2.85, 0.24], [-5.55, 2.05, z], 0.03);
      sbox(yellow, [0.3, 0.12, 0.3], [-5.55, 3.48, z], 0.02);
      sbox(steel, [0.42, 0.16, 0.34], [-5.55, 0.68, z], 0.02);
    });
    sbox(brightSteel, [0.34, 0.28, 2.55], [-5.55, 3.5, 0], 0.04);
    sbox(black, [0.72, 0.48, 0.78], [-5.55, 3.12, 0], 0.06);
    sbox(ink, [0.42, 0.06, 0.5], [-5.55, 2.86, 0], 0.01);
    sbox(neon, [0.02, 0.02, 2.55], [-5.37, 3.5, 0], 0);

    [-2.5, 0.15].forEach((x) => [-1.12, 1.12].forEach((z) => {
      sbox(darkSteel, [0.18, 2.1, 0.18], [x, 2.55, z], 0.025);
      sbox(yellow, [0.24, 0.1, 0.24], [x, 3.62, z], 0.02);
    }));
    sbox(steel, [2.85, 0.22, 2.48], [-1.18, 3.62, 0], 0.05);
    sbox(yellow, [2.86, 0.09, 2.5], [-1.18, 3.46, 0], 0.02);
    sbox(darkSteel, [2.7, 0.14, 0.14], [-1.18, 1.55, 1.12], 0.02);
    sbox(brightSteel, [2.55, 0.15, 0.07], [-1.18, 3.185, 1.16], 0.015);
    sbox(brightSteel, [2.55, 0.15, 0.07], [-1.18, 1.915, 1.16], 0.015);
    [-1.205, 1.205].forEach((dx) => sbox(brightSteel, [0.14, 1.42, 0.07], [-1.18 + dx, 2.55, 1.16], 0.015));
    sbox(safetyGlass, [2.28, 1.12, 0.03], [-1.18, 2.55, 1.18], 0);
    sbox(steel, [2.55, 1.8, 0.05], [-1.18, 2.5, -1.15], 0.015);
    [-2.55, 0.2].forEach((x) => sbox(steel, [0.05, 1.2, 2.24], [x, 2.8, 0], 0.015));
    sbox(black, [0.62, 0.52, 0.58], [-1.18, 3.0, 0], 0.06);
    sbox(darkSteel, [0.18, 0.12, 0.18], [-1.18, 2.68, 0], 0.03);
    sbox(yellow, [2.65, 0.08, 0.08], [-1.18, 1.82, 1.22], 0);
    sbox(darkSteel, [0.08, 0.48, 0.1], [-0.08, 2.42, 1.27], 0.02);
    sbox(ledGreen, [0.12, 0.12, 0.04], [-2.28, 3.15, 1.26], 0);
    scyl(yellow, 0.16, 0.04, [-2.25, 1.95, 1.24], 24, [X, 0, 0]);
    scyl(ledRed, 0.11, 0.1, [-2.25, 1.95, 1.3], 24, [X, 0, 0]);
    sbox(neonViolet, [2.86, 0.02, 0.02], [-1.18, 3.5, 1.27], 0);

    const cx = -3.85, cz = -1.85;
    sbox(darkSteel, [1.25, 2.35, 0.95], [cx, 1.25, cz], 0.04);
    sbox(cabinetMat, [1.16, 2.22, 0.07], [cx, 1.25, cz + 0.5], 0.02);
    sbox(black, [0.82, 1.45, 0.035], [cx, 1.35, cz + 0.55], 0.01);
    sbox(steel, [0.7, 0.1, 0.04], [cx, 2.0, cz + 0.59], 0.01);
    for (let i = 0; i < 7; i++) sbox(frame, [0.58, 0.025, 0.025], [cx, 0.7 + i * 0.09, cz + 0.59], 0);
    sbox(ledGreen, [0.09, 0.09, 0.05], [cx - 0.36, 2.02, cz + 0.59], 0);
    sbox(ledAmber, [0.09, 0.09, 0.05], [cx - 0.12, 2.02, cz + 0.59], 0);
    sbox(ledRed, [0.09, 0.09, 0.05], [cx + 0.12, 2.02, cz + 0.59], 0);
    sbox(yellow, [0.16, 0.16, 0.06], [cx + 0.38, 1.3, cz + 0.59], 0.02);
    [-0.42, 0.42].forEach((x) => {
      sbox(steel, [0.045, 0.16, 0.035], [cx + x, 1.25, cz + 0.6], 0);
      sbox(steel, [0.045, 0.16, 0.035], [cx + x, 2.05, cz + 0.6], 0);
    });
    sbox(neon, [1.25, 0.02, 0.02], [cx, 2.43, cz + 0.48], 0);

    sbox(darkSteel, [1.4, 0.16, 2.4], [3.0, 1.12, 2.2], 0.03);
    [-0.66, 0.66].forEach((dx) => sbox(yellow, [0.06, 0.14, 2.4], [3 + dx, 1.27, 2.2], 0.01));
    for (let z = 1.1; z <= 3.3; z += 0.22) scyl(steel, 0.09, 1.2, [3, 1.16, z], 14, [0, 0, X]);
    [-0.55, 0.55].forEach((dx) => [1.2, 3.2].forEach((z) => sbox(frame, [0.1, 1.04, 0.1], [3 + dx, 0.52, z], 0.015)));
    [-0.69, 0.69].forEach((dx) => sbox(neonViolet, [0.02, 0.02, 2.4], [3 + dx, 1.2, 2.2], 0));

    const bin = (x: number, z: number, color: THREE.Material) => {
      sbox(color, [1.75, 0.12, 1.65], [x, 0.12, z], 0.02);
      [-0.82, 0.82].forEach((o) => {
        sbox(color, [0.09, 0.82, 1.65], [x + o, 0.52, z], 0.02);
        sbox(color, [1.75, 0.82, 0.09], [x, 0.52, z + o], 0.02);
      });
      sbox(darkSteel, [1.82, 0.08, 1.72], [x, 0.96, z], 0.02);
      sbox(neon, [1.84, 0.02, 0.02], [x, 0.98, z + 0.87], 0);
    };
    bin(8.25, 0, goodBinMat);
    bin(3.15, 4.35, badBinMat);

    sbox(frame, [0.12, 2.2, 0.12], [2.35, 2.25, -1.55], 0.02);
    sbox(darkSteel, [0.34, 0.04, 0.34], [2.35, 1.17, -1.55], 0.01);
    for (let i = 0; i <= 3; i++) scyl(darkSteel, 0.16, 0.025, [2.35, 3.13 + i * 0.24, -1.55], 24);
    scyl(darkSteel, 0.12, 0.06, [2.35, 3.9, -1.55], 24);

    const template = [...S.entries()].map(([m, list]) => ({ m, geo: mergeGeometries(list)! }));
    S.forEach((list) => list.forEach((g) => g.dispose()));

    const partBody = rbox3(0.82, 0.38, 0.78, 0.045);
    const partBase = boxesGeo([[[0.84, 0.045, 0.8], [0, -0.17, 0]]]);
    const partLabel = boxesGeo([[[0.34, 0.018, 0.3], [-0.16, 0.2, 0.13]]]);
    const partBars = boxesGeo([-0.11, -0.05, 0.01, 0.07].map((x) => [[0.025, 0.012, 0.22], [x - 0.16, 0.212, 0.13]] as [number[], number[]]));
    const partMark = boxesGeo([-0.22, -0.08, 0.06].map((z, i) => [[i === 1 ? 0.22 : 0.32, 0.018, 0.045], [0.17, 0.2, z]] as [number[], number[]]));
    const partSet: [THREE.BufferGeometry, THREE.Material][] = [[partBody, blank], [partBase, darkSteel], [partLabel, paper], [partBars, ink], [partMark, ink]];
    const slatGeo = new THREE.BoxGeometry(0.045, 0.025, 1.5);
    const PARTS = 7;
    const SLATS = 22;
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);

    const makeBoard = (w: number, h: number) => {
      const canvas = document.createElement('canvas');
      canvas.width = 768;
      canvas.height = Math.round((768 * h) / w);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
      sprite.scale.set(w, h, 1);
      let last = '';
      const draw = (rows: [string, string][], neonOn: boolean) => {
        const key = JSON.stringify(rows) + neonOn;
        if (key === last) return;
        last = key;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const W = canvas.width, Hh = canvas.height, r = 28;
        ctx.clearRect(0, 0, W, Hh);
        ctx.beginPath();
        ctx.moveTo(r, 4); ctx.arcTo(W - 4, 4, W - 4, Hh - 4, r); ctx.arcTo(W - 4, Hh - 4, 4, Hh - 4, r);
        ctx.arcTo(4, Hh - 4, 4, 4, r); ctx.arcTo(4, 4, W - 4, 4, r); ctx.closePath();
        ctx.fillStyle = neonOn ? 'rgba(3,10,22,0.9)' : 'rgba(16,28,43,0.94)';
        ctx.fill();
        ctx.lineWidth = 8;
        ctx.strokeStyle = neonOn ? '#22d3ee' : '#64748b';
        ctx.stroke();
        const rowHeight = Hh / rows.length;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        rows.forEach(([label, color], i) => {
          ctx.fillStyle = color;
          ctx.shadowColor = neonOn ? color : 'transparent';
          ctx.shadowBlur = neonOn ? 14 : 0;
          ctx.font = `800 ${Math.min(rowHeight * 0.58, 54)}px ui-sans-serif, system-ui, Arial`;
          ctx.fillText(label, W / 2, rowHeight * (i + 0.5), W - 32);
        });
        texture.needsUpdate = true;
      };
      return { sprite, draw };
    };

    const units = Array.from({ length: count }, (_, index) => {
      const root = new THREE.Group();
      root.position.z = (index - (count - 1) / 2) * 7.2;
      scene.add(root);
      template.forEach(({ m, geo }) => {
        const mesh = new THREE.Mesh(geo, m);
        const lit = m instanceof THREE.MeshStandardMaterial && !(m === safetyGlass);
        mesh.castShadow = lit;
        mesh.receiveShadow = lit;
        root.add(mesh);
      });

      const slats = new THREE.InstancedMesh(slatGeo, frame, SLATS);
      slats.frustumCulled = false;
      slats.castShadow = slats.receiveShadow = true;
      root.add(slats);
      const parts = partSet.map(([geo, m]) => {
        const inst = new THREE.InstancedMesh(geo, m, PARTS);
        inst.frustumCulled = false;
        inst.castShadow = inst.receiveShadow = true;
        root.add(inst);
        return inst;
      });

      const scanBeam = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.82, 4, 1, true), beamMat);
      scanBeam.position.set(-5.55, 2.4, 0);
      root.add(scanBeam);
      const scanHead = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.18), ledRed);
      scanHead.position.set(-5.55, 2.82, 0);
      root.add(scanHead);

      const laser = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.64, 8), laserMat);
      laser.position.set(-1.18, 2.3, 0);
      root.add(laser);
      const spark = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshBasicMaterial({ color: '#fff3a0' }));
      spark.position.set(-1.18, 1.99, 0);
      const sparkGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: '#ffb020', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
      }));
      sparkGlow.scale.setScalar(0.7);
      sparkGlow.position.copy(spark.position);
      root.add(spark, sparkGlow);

      const arm = new THREE.Group();
      arm.position.set(3.45, 1.72, -0.82);
      [
        [new RoundedBoxGeometry(1.55, 0.18, 0.16, 2, 0.04), yellow, -0.62, 0, 0],
        [new RoundedBoxGeometry(0.25, 0.48, 0.24, 2, 0.04), black, 0, -0.14, 0],
        [new THREE.CylinderGeometry(0.16, 0.16, 0.2, 20), brightSteel, 0, 0.08, 0],
      ].forEach(([g, m, x, y, z]) => {
        const mesh = new THREE.Mesh(g as THREE.BufferGeometry, m as THREE.Material);
        mesh.position.set(x as number, y as number, z as number);
        mesh.castShadow = mesh.receiveShadow = true;
        arm.add(mesh);
      });
      root.add(arm);

      const reject = new THREE.Group();
      partSet.forEach(([geo, m], i) => {
        const mesh = new THREE.Mesh(geo, i === 0 ? redPart : m);
        mesh.castShadow = true;
        reject.add(mesh);
      });
      reject.visible = false;
      root.add(reject);

      const lampColors = ['#22c55e', '#f59e0b', '#ef4444'];
      const lamps = lampColors.map((c, i) => {
        const m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.1, roughness: 0.25, metalness: 0, transparent: true, opacity: 0.94 });
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.21, 24), m);
        lens.position.set(2.35, 3.25 + i * 0.24, -1.55);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0,
        }));
        glow.scale.setScalar(1.2);
        glow.position.copy(lens.position);
        root.add(lens, glow);
        return { m, glow, base: new THREE.Color(c) };
      });

      const board = makeBoard(4.8, 2.35);
      board.sprite.position.set(5.4, 3.55, -0.75);
      root.add(board.sprite);

      return { slats, parts, scanBeam, scanHead, laser, spark, sparkGlow, arm, reject, lamps, board, slot: '', bad: 0, flash: 0, travel: 0 };
    });

    const envMats = new Set<THREE.MeshStandardMaterial>();
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m instanceof THREE.MeshStandardMaterial) envMats.add(m);
    });

    const resetCamera = () => {
      const s = Math.max(1, count - 1);
      const d = count === 1 ? 1 : 1 + s * 0.17;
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

    let onScreen = true;
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; });
    io.observe(host);

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const clock = new THREE.Clock();
    let appliedDark: boolean | null = null;

    renderer.setAnimationLoop(() => {
      const dt = Math.min(clock.getDelta(), 0.05);
      if (!onScreen || document.hidden) return;
      const { lines: items, online: isOnline, dark: isDark, paused: isPaused } = live.current;

      if (appliedDark !== isDark) {
        appliedDark = isDark;
        const color = isDark ? '#030712' : '#e8edf3';
        bg.set(color);
        fog.color.set(color);
        floorMat.color.set(isDark ? '#0b1424' : '#d7dee7');
        floorMat.roughness = isDark ? 0.32 : 0.85;
        floorMat.metalness = isDark ? 0.35 : 0.04;
        gridDark.visible = isDark;
        neon.visible = neonViolet.visible = isDark;
        rimA.visible = rimB.visible = isDark;
        hemi.color.set(isDark ? '#7dd3fc' : '#ffffff');
        hemi.groundColor.set(isDark ? '#0b1220' : '#64748b');
        hemi.intensity = isDark ? 0.35 : 0.8;
        keyLight.color.set(isDark ? '#bcd7ff' : '#fff7ec');
        keyLight.intensity = isDark ? 1.0 : 2.4;
        fillLight.intensity = isDark ? 0.25 : 0.6;
        renderer.toneMappingExposure = isDark ? 1.12 : 1.05;
        envMats.forEach((m) => (m.envMapIntensity = isDark ? 0.4 : 1));
      }

      const now = Date.now();
      const blink = Math.sin(now / 130) > 0;
      units.forEach((unit, i) => {
        const item = items[i];
        if (!item) return;
        const { h, g, b } = item.stats;
        if (unit.slot === item.slot && b > unit.bad) unit.flash = 2.5;
        unit.slot = item.slot;
        unit.bad = b;
        unit.flash = Math.max(0, unit.flash - dt);
        const rejecting = unit.flash > 0;
        const sinceLast = item.stats.lastAt ? (now - item.stats.lastAt) / 1000 : 0;
        const speed = classify(sinceLast);
        const pace = !isOnline || isPaused || speed === 'Downtime' ? 0 : speed === 'Slow' ? 0.35 : 1;
        if (!reduceMotion) unit.travel += dt * pace;
        const elapsed = unit.travel;

        for (let n = 0; n < SLATS; n++) {
          tmp.position.set(-8.45 + ((n * 0.76 + elapsed * 1.55) % 15.9), 1.57, 0);
          tmp.rotation.set(0, 0, 0);
          tmp.updateMatrix();
          unit.slats.setMatrixAt(n, tmp.matrix);
        }
        unit.slats.instanceMatrix.needsUpdate = true;

        let marking = false;
        for (let n = 0; n < PARTS; n++) {
          const x = -8 + ((n * 2.2 + elapsed * 1.55) % 15.3);
          tmp.position.set(x, 1.78, 0);
          tmp.updateMatrix();
          unit.parts.forEach((inst, k) => inst.setMatrixAt(n, k === 4 && x <= -1.2 ? hidden : tmp.matrix));
          if (Math.abs(x + 1.18) < 0.48) marking = true;
        }
        unit.parts.forEach((inst) => (inst.instanceMatrix.needsUpdate = true));

        const firing = pace > 0 && marking;
        unit.laser.visible = firing;
        unit.spark.visible = firing;
        unit.sparkGlow.visible = firing;
        if (firing) unit.sparkGlow.scale.setScalar(0.5 + Math.random() * 0.5);
        unit.scanBeam.visible = isOnline;
        unit.scanHead.material = isOnline ? ledGreen : ledRed;
        unit.arm.rotation.y += ((rejecting ? 0.68 : 0) - unit.arm.rotation.y) * Math.min(1, dt * 7);
        unit.reject.visible = rejecting;
        const progress = clamp01((2.5 - unit.flash) / 2);
        unit.reject.position.set(3, 1.78 - 0.36 * clamp01(progress * 3) - 1.02 * clamp01((progress - 0.8) * 5), progress * 4.1);

        unit.lamps.forEach((lamp, n) => {
          const active = n === 0 ? isOnline && !rejecting && speed === 'Normal'
            : n === 1 ? !isOnline || speed === 'Slow'
            : (rejecting || (isOnline && speed === 'Downtime')) && blink;
          lamp.m.emissiveIntensity = active ? 2.2 : 0.06;
          lamp.m.color.copy(lamp.base).multiplyScalar(active ? 1 : 0.3);
          (lamp.glow.material as THREE.SpriteMaterial).opacity = active ? (isDark ? 0.95 : 0.6) : 0;
        });
        unit.board.draw([
          [`${item.slot.toUpperCase()}${isOnline ? '' : ' / OFFLINE'}`, '#ffffff'],
          [`GOOD ${fmt(g)}   REJECT ${fmt(b)}`, b ? '#fca5a5' : '#86efac'],
          [`TOTAL ${fmt(h)}   YIELD ${h ? pct(g, h).toFixed(1) + '%' : '-'}`, '#fbbf24'],
          [`CT ${item.stats.lastCt ? formatCt(item.stats.lastCt) : '-'}   ${isPaused ? 'DIJEDA' : speed.toUpperCase()}`, speed === 'Downtime' ? '#fda4af' : speed === 'Slow' ? '#fcd34d' : '#5eead4'],
        ], isDark);
      });

      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      renderer.setAnimationLoop(null);
      io.disconnect();
      observer.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((m: THREE.Material) => {
            (m as THREE.MeshStandardMaterial).map?.dispose();
            m.dispose();
          });
        }
      });
      envTex.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
    };
  }, [count]);

  return (
    <div className={`relative w-full h-[72vh] min-h-[520px] max-h-[900px] rounded overflow-hidden ${dark ? 'bg-[#030712] ring-1 ring-cyan-400/30 shadow-[0_0_40px_-10px_rgba(34,211,238,0.45)]' : 'bg-slate-200'}`}>
      <div ref={hostRef} className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing" />
      {dark && (
        <>
          <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_120px_rgba(34,211,238,0.14)]" />
          <span className="pointer-events-none absolute top-2 left-2 w-5 h-5 border-t-2 border-l-2 border-cyan-300/80" />
          <span className="pointer-events-none absolute top-2 right-2 w-5 h-5 border-t-2 border-r-2 border-cyan-300/80" />
          <span className="pointer-events-none absolute bottom-2 left-2 w-5 h-5 border-b-2 border-l-2 border-cyan-300/80" />
          <span className="pointer-events-none absolute bottom-2 right-2 w-5 h-5 border-b-2 border-r-2 border-cyan-300/80" />
        </>
      )}
      <div className={`absolute left-3 top-3 pointer-events-none rounded border px-3 py-2 text-[10px] font-bold tracking-widest shadow-lg ${dark ? 'border-cyan-400/40 bg-[#020617]/80 text-cyan-200 [text-shadow:0_0_8px_rgba(34,211,238,0.8)]' : 'border-slate-500/30 bg-slate-950/85 text-slate-100'}`}>
        INDUSTRIAL LASER MARKING LINE · 3D MODEL
      </div>
      <button onClick={() => resetRef.current()} className={`absolute bottom-3 right-3 text-xs font-bold px-3 py-2 rounded border shadow-lg ${dark ? 'bg-[#020617]/85 text-cyan-200 border-cyan-400/50 hover:bg-cyan-400/10' : 'bg-slate-950 text-white border-slate-500 hover:bg-slate-800'}`}>
        Reset Kamera
      </button>
    </div>
  );
}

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
  <section className={`bg-white rounded shadow-sm border border-slate-200 p-4 min-w-0 ${className}`}>
    <div className="flex flex-wrap justify-between items-center gap-2 border-b border-slate-200 pb-2 mb-3">
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-teal-700">{title}</h3>
        {note && <p className="text-[10px] text-slate-500 mt-0.5">{note}</p>}
      </div>
      {action}
    </div>
    {children}
  </section>
);

const Kpi = ({ label, value, sub, color }: { label: string; value: string; sub: string; color?: string }) => (
  <div className="bg-white rounded shadow-sm border border-slate-200 p-3">
    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
    <p className="text-2xl font-bold font-mono text-slate-800 mt-1" style={color ? { color } : undefined}>{value}</p>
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

  const axis = dark ? '#7dd3fc' : '#64748b';
  const grid = dark ? '#12263d' : '#e2e8f0';
  const tooltip = {
    contentStyle: { backgroundColor: dark ? '#050c18' : '#fff', color: dark ? '#cffafe' : '#0f172a', borderColor: grid, borderRadius: 6, fontSize: 11 },
    cursor: { fill: dark ? '#0b1d33' : '#f1f5f9' },
  };
  const empty = (text: string) => <div className="h-full flex items-center justify-center text-center text-xs text-slate-500 px-4">{text}</div>;
  const oeeColor = m.oee >= TARGET_OEE ? '#0d9488' : m.oee >= 0.6 ? '#d97706' : '#e11d48';

  return (
    <div className="w-full max-w-[1900px] mx-auto flex flex-col gap-4">
      <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">Analisis Produksi : {scopeName} · {periodName}</h2>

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
              <Line dataKey="ct" name="CT rata-rata (s)" stroke="#0d9488" strokeWidth={2} isAnimationActive={false} />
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
              <div key={a.Barcode} className="flex gap-2 items-start bg-slate-50 border border-slate-200 rounded p-2">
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
                  className={`border-t border-slate-200 cursor-pointer ${r.name === worst ? 'bg-rose-50 text-rose-700' : ''} ${r.name === selectedSlot ? 'font-bold' : ''}`}>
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

interface HmiSummaryMetrics {
  scopeLabel: string;
  total: number;
  good: number;
  bad: number;
  slow: number;
  down: number;
  downSec: number;
  oee: number;
  availability: number;
  performance: number;
  quality: number;
  avgCt: number;
  isOnline: boolean;
  simPaused: boolean;
}

interface AiSummaryProps {
  dark: boolean;
  pageKey: string;
  pageName: string;
  summaryMetrics: HmiSummaryMetrics;
  getSnapshot: () => string;
  getLiveData: () => Record<string, unknown>;
}

const AI_STEPS = [
  { title: 'Langkah 1 dari 3', text: 'Klik tombol AI Summary untuk meminta ringkasan kondisi halaman ini.' },
  { title: 'Langkah 2 dari 3', text: 'Baca ringkasan, tabel metrik, dan grafik status yang muncul.' },
  { title: 'Langkah 3 dari 3', text: 'Klik tombol close (X) untuk menutup ringkasan.' },
];

const getSemanticTone = (text: string, dark: boolean): string => {
  const lower = text.toLowerCase();
  const isBad = /🔴|\bbad\b|\breject\b|\bdowntime\b|\balarm\b|\bgagal\b|\bkritis\b|\berror\b|\bstop\b|\bbahaya\b|\boffline\b|\banomali\b|\btidak terbaca\b|\bduplikat\b/.test(lower);
  const isWarn = /🟠|\bwarning\b|\bslow\b|\blambat\b|\bperlu perhatian\b|\bwaspada\b|\brisiko\b|\bpudar\b|\bgeser\b|\bdijeda\b/.test(lower);
  const isGood = /🟢|\bgood\b|\bnormal\b|\boptimal\b|\bstabil\b|\bsesuai target\b|\baman\b|\bonline\b|\bberhasil\b|\btidak ada anomali\b/.test(lower);

  if (isBad && !/tidak ada[^.]*downtime|tidak ada[^.]*alarm|tidak ada[^.]*anomali|tidak ada[^.]*error|tidak ada[^.]*reject/.test(lower)) {
    return dark ? 'text-rose-400' : 'text-rose-600';
  }
  if (isWarn) {
    return dark ? 'text-amber-300' : 'text-amber-600';
  }
  if (isGood) {
    return dark ? 'text-emerald-400' : 'text-emerald-700';
  }
  return '';
};

const aiInline = (text: string, dark: boolean) =>
  text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const inner = part.slice(2, -2);
      const tone = getSemanticTone(inner, dark);
      return <strong key={i} className={`font-bold ${tone}`}>{inner}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={i} className="px-1 py-0.5 rounded bg-slate-500/15 text-[10px]">{part.slice(1, -1)}</code>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });

const renderAiMarkdown = (src: string, dark: boolean) => {
  const lines = src.split('\n');
  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }
    if (line.startsWith('|')) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cells = lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      out.push(
        <div key={out.length} className="overflow-x-auto rounded border border-slate-500/25">
          <table className="w-full text-[11px] border-collapse">
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className={ri === 0 ? 'bg-slate-500/10' : 'border-t border-slate-500/20'}>
                  {r.map((c, ci) =>
                    ri === 0 ? (
                      <th key={ci} className="text-left font-bold px-2 py-1.5">{aiInline(c, dark)}</th>
                    ) : (
                      <td key={ci} className={`px-2 py-1.5 ${getSemanticTone(c, dark)}`}>{aiInline(c, dark)}</td>
                    )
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
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      out.push(
        <ul key={out.length} className="space-y-1.5 list-disc pl-4">
          {items.map((t, k) => (
            <li key={k} className={getSemanticTone(t, dark)}>{aiInline(t, dark)}</li>
          ))}
        </ul>
      );
      continue;
    }
    if (/^#{1,4}\s+/.test(line)) {
      const headingText = line.replace(/^#{1,4}\s+/, '');
      out.push(
        <p key={out.length} className={`font-bold uppercase tracking-wider text-[11px] pt-1 ${getSemanticTone(headingText, dark)}`}>
          {aiInline(headingText, dark)}
        </p>
      );
      i++;
      continue;
    }
    out.push(<p key={out.length} className={getSemanticTone(line, dark)}>{aiInline(line, dark)}</p>);
    i++;
  }
  return out;
};

function AiSummary({ dark, pageKey, pageName, summaryMetrics, getSnapshot, getLiveData }: AiSummaryProps) {
  const storageKey = `ai-guide-${pageKey}`;
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const [step, setStep] = useState(-1);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const ui = dark
    ? {
        panel: 'bg-[#07111f]/98 border-cyan-400/40 text-cyan-50 backdrop-blur-xl shadow-[0_0_0_1px_rgba(34,211,238,0.15),0_20px_60px_-10px_rgba(0,0,0,0.85)]',
        subcard: 'bg-[#050c18] border-cyan-400/20',
        divider: 'border-cyan-400/20',
        accent: 'text-cyan-300',
        muted: 'text-slate-400',
        btn: 'bg-cyan-400/20 text-cyan-100 border-cyan-400/60 shadow-[0_0_16px_rgba(34,211,238,0.35)] hover:bg-cyan-400/30',
        ghost: 'bg-[#050c18] border-cyan-400/30 text-cyan-100 hover:border-cyan-300',
        bar: 'bg-cyan-400/15',
        tip: 'bg-[#07111f] border-cyan-400/50 text-cyan-50 shadow-[0_0_28px_rgba(34,211,238,0.4)]',
        ring: '#22d3ee',
        dim: 0.72,
        axis: '#67e8f9',
        grid: '#10233a',
        tooltip: { backgroundColor: '#050c18', borderColor: '#155e75', color: '#cffafe' },
      }
    : {
        panel: 'bg-white border-slate-200 text-slate-800 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.35)]',
        subcard: 'bg-slate-50 border-slate-200',
        divider: 'border-slate-200',
        accent: 'text-teal-700',
        muted: 'text-slate-500',
        btn: 'bg-teal-600 text-white border-teal-600 hover:bg-teal-700',
        ghost: 'bg-white border-slate-300 text-slate-700 hover:border-teal-500',
        bar: 'bg-slate-200',
        tip: 'bg-white border-teal-500 text-slate-800 shadow-xl',
        ring: '#0d9488',
        dim: 0.55,
        axis: '#64748b',
        grid: '#e2e8f0',
        tooltip: { backgroundColor: '#ffffff', borderColor: '#e2e8f0', color: '#0f172a' },
      };

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    try {
      if (!localStorage.getItem(storageKey)) setStep(0);
    } catch {
      setStep(0);
    }
  }, [storageKey]);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (step < 0) return;
    const target = () => (step === 0 ? btnRef.current : step === 1 ? bodyRef.current : closeRef.current);
    const update = () => {
      const el = target();
      if (!el) {
        setRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      setRect(r.width > 0 && r.height > 0 ? r : null);
    };
    update();
    const id = setInterval(update, 150);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      clearInterval(id);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [step, open]);

  const finishGuide = useCallback(() => {
    setStep(-1);
    setRect(null);
    try {
      localStorage.setItem(storageKey, '1');
    } catch {}
  }, [storageKey]);

  const run = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError('');
    setReply('');
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'appverse',
          mode: 'summary',
          pageContext: {
            url: window.location.pathname,
            title: pageName,
            content: getSnapshot(),
            headings: [pageName, 'Analisis Produksi', 'Trend Produksi', 'Cycle Time Alerts', 'Pareto Reject', 'Pareto Downtime'],
            components: ['AI Summary', '3D View', '2D View', 'Filter Tanggal', 'Kontrol Simulasi', 'Export Excel'],
            data: getLiveData(),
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
      setReply(json.reply);
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e instanceof Error ? e.message : 'Gagal membuat ringkasan.');
    } finally {
      if (abortRef.current === controller) setLoading(false);
    }
  }, [getSnapshot, getLiveData, pageName]);

  const openPanel = () => {
    setOpen(true);
    if (step === 0) setStep(1);
    run();
  };

  const closePanel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setOpen(false);
    if (step >= 0) finishGuide();
  };

  const replay = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setOpen(false);
    setStep(0);
  };

  const chartData = [
    { name: 'Good', jumlah: summaryMetrics.good, color: '#0d9488' },
    { name: 'Reject', jumlah: summaryMetrics.bad, color: '#e11d48' },
    { name: 'Slow', jumlah: summaryMetrics.slow, color: '#d97706' },
    { name: 'Down', jumlah: summaryMetrics.down, color: '#9f1239' },
  ];

  const oeeTone =
    summaryMetrics.oee >= TARGET_OEE
      ? dark ? 'text-emerald-400' : 'text-emerald-700'
      : summaryMetrics.oee >= 0.6
      ? dark ? 'text-amber-300' : 'text-amber-600'
      : dark ? 'text-rose-400' : 'text-rose-600';

  const rejectRate = summaryMetrics.total ? pct(summaryMetrics.bad, summaryMetrics.total) : 0;
  const rejectTone =
    rejectRate > 10
      ? dark ? 'text-rose-400' : 'text-rose-600'
      : rejectRate > 5
      ? dark ? 'text-amber-300' : 'text-amber-600'
      : dark ? 'text-emerald-400' : 'text-emerald-700';

  const connTone = !summaryMetrics.isOnline
    ? dark ? 'text-rose-400' : 'text-rose-600'
    : summaryMetrics.simPaused
    ? dark ? 'text-amber-300' : 'text-amber-600'
    : dark ? 'text-emerald-400' : 'text-emerald-700';

  const sparkle = (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z" />
    </svg>
  );

  const portalContent = (
    <>
      {open && (
        <>
          {step < 0 && (
            <div
              className="fixed inset-0 z-[9990] bg-slate-950/40 backdrop-blur-[2px]"
              onClick={closePanel}
              aria-hidden="true"
            />
          )}
          <div className={`fixed z-[9995] top-16 right-3 left-3 sm:left-auto sm:w-[460px] max-h-[82vh] flex flex-col border rounded-lg ${ui.panel}`}>
            <div className={`flex items-center justify-between gap-2 px-4 py-3 border-b ${ui.divider}`}>
              <h3 className={`text-xs font-bold uppercase tracking-wider font-mono truncate ${ui.accent}`}>AI Summary · {pageName}</h3>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={run}
                  disabled={loading}
                  title="Muat ulang"
                  aria-label="Muat ulang ringkasan"
                  className={`inline-flex items-center justify-center border rounded w-7 h-7 text-xs font-mono transition-colors disabled:opacity-40 ${ui.ghost}`}
                >
                  ↻
                </button>
                <button
                  type="button"
                  ref={closeRef}
                  onClick={closePanel}
                  title="Tutup"
                  aria-label="Tutup ringkasan"
                  className={`inline-flex items-center justify-center border rounded w-7 h-7 text-xs font-bold font-mono transition-colors ${ui.ghost}`}
                >
                  ✕
                </button>
              </div>
            </div>

            <div ref={bodyRef} className="p-4 overflow-y-auto min-h-[160px] text-xs leading-relaxed space-y-3 font-mono">
              <div className={`border rounded p-2.5 ${ui.subcard}`}>
                <p className={`text-[10px] font-bold uppercase tracking-wider mb-1.5 ${ui.accent}`}>
                  Distribusi Status ({summaryMetrics.scopeLabel})
                </p>
                <div className="w-full h-[110px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 6, right: 6, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={ui.grid} vertical={false} />
                      <XAxis dataKey="name" stroke={ui.axis} fontSize={10} fontFamily="monospace" />
                      <YAxis stroke={ui.axis} fontSize={10} allowDecimals={false} fontFamily="monospace" />
                      <Tooltip
                        contentStyle={{ ...ui.tooltip, borderRadius: '4px', fontSize: '10px', fontFamily: 'monospace' }}
                        itemStyle={{ color: ui.tooltip.color }}
                      />
                      <Bar dataKey="jumlah" radius={[3, 3, 0, 0]} maxBarSize={38} isAnimationActive={false}>
                        {chartData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className={`overflow-x-auto border rounded ${ui.subcard}`}>
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className={`border-b ${ui.divider} ${ui.muted}`}>
                      <th className="text-left font-semibold px-2.5 py-1.5">Metrik</th>
                      <th className="text-right font-semibold px-2.5 py-1.5">Nilai</th>
                      <th className="text-right font-semibold px-2.5 py-1.5">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className={`border-t ${ui.divider}`}>
                      <td className="px-2.5 py-1.5">OEE</td>
                      <td className="px-2.5 py-1.5 text-right font-bold">{p1(summaryMetrics.oee)}</td>
                      <td className={`px-2.5 py-1.5 text-right font-bold ${oeeTone}`}>
                        {summaryMetrics.oee >= TARGET_OEE ? 'GOOD' : summaryMetrics.oee >= 0.6 ? 'WARN' : 'BAD'}
                      </td>
                    </tr>
                    <tr className={`border-t ${ui.divider}`}>
                      <td className="px-2.5 py-1.5">Reject Rate</td>
                      <td className="px-2.5 py-1.5 text-right font-bold">{rejectRate.toFixed(2)}%</td>
                      <td className={`px-2.5 py-1.5 text-right font-bold ${rejectTone}`}>
                        {rejectRate > 10 ? 'BAD' : rejectRate > 5 ? 'WARN' : 'GOOD'}
                      </td>
                    </tr>
                    <tr className={`border-t ${ui.divider}`}>
                      <td className="px-2.5 py-1.5">Downtime</td>
                      <td className="px-2.5 py-1.5 text-right font-bold">{formatDuration(summaryMetrics.downSec)}</td>
                      <td className={`px-2.5 py-1.5 text-right font-bold ${summaryMetrics.down > 0 ? (dark ? 'text-rose-400' : 'text-rose-600') : (dark ? 'text-emerald-400' : 'text-emerald-700')}`}>
                        {summaryMetrics.down}x
                      </td>
                    </tr>
                    <tr className={`border-t ${ui.divider}`}>
                      <td className="px-2.5 py-1.5">Koneksi / CT</td>
                      <td className="px-2.5 py-1.5 text-right font-bold">{summaryMetrics.avgCt ? `${summaryMetrics.avgCt.toFixed(2)}s` : '-'}</td>
                      <td className={`px-2.5 py-1.5 text-right font-bold ${connTone}`}>
                        {!summaryMetrics.isOnline ? 'OFFLINE' : summaryMetrics.simPaused ? 'PAUSED' : 'ONLINE'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className={`border-t pt-3 space-y-2 ${ui.divider}`}>
                {loading && (
                  <div className="space-y-2 animate-pulse" aria-live="polite">
                    <div className={`h-3 rounded w-3/4 ${ui.bar}`} />
                    <div className={`h-3 rounded w-full ${ui.bar}`} />
                    <div className={`h-3 rounded w-5/6 ${ui.bar}`} />
                    <p className={`text-[10px] pt-1 ${ui.muted}`}>Menyusun ringkasan AI...</p>
                  </div>
                )}
                {!loading && error && (
                  <div className="space-y-2">
                    <p className={dark ? 'text-rose-400 font-bold' : 'text-rose-600 font-bold'}>{error}</p>
                    <button type="button" onClick={run} className={`border rounded px-3 py-1.5 text-[11px] font-bold font-mono ${ui.ghost}`}>
                      Coba lagi
                    </button>
                  </div>
                )}
                {!loading && !error && reply && renderAiMarkdown(reply, dark)}
              </div>
            </div>
          </div>
        </>
      )}

      {step >= 0 && rect && (
        <div
          className="pointer-events-none fixed z-[9998] rounded transition-all duration-200"
          style={{
            top: Math.max(4, rect.top - 6),
            left: Math.max(4, rect.left - 6),
            width: rect.width + 12,
            height: rect.height + 12,
            boxShadow: `0 0 0 9999px rgba(2,6,23,${ui.dim}), 0 0 0 2px ${ui.ring}`,
          }}
        />
      )}

      {step >= 0 && (
        <div
          role="dialog"
          aria-label="Panduan AI Summary"
          className={`fixed z-[9999] bottom-4 left-1/2 -translate-x-1/2 w-[min(92vw,380px)] border rounded p-4 font-mono ${ui.tip}`}
        >
          <p className={`text-[10px] font-bold uppercase tracking-wider ${ui.accent}`}>{AI_STEPS[step].title}</p>
          <p className="text-xs mt-1.5 leading-relaxed">{AI_STEPS[step].text}</p>
          <div className="flex items-center justify-between gap-3 mt-3">
            <button type="button" onClick={finishGuide} className={`text-[10px] font-bold uppercase tracking-wider ${ui.muted} hover:underline`}>
              Lewati panduan
            </button>
            {step === 1 && (
              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={loading}
                className={`border rounded px-3 py-1.5 text-[11px] font-bold disabled:opacity-50 ${ui.btn}`}
              >
                {loading ? 'Menunggu ringkasan...' : 'Lanjut'}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );

  return (
    <>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          ref={btnRef}
          onClick={openPanel}
          className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap border rounded px-3 py-2 text-xs font-bold font-mono uppercase tracking-wider transition-colors ${ui.btn}`}
        >
          {sparkle}
          AI Summary
        </button>
        <button
          type="button"
          onClick={replay}
          title="Ulangi panduan"
          aria-label="Ulangi panduan"
          className={`inline-flex items-center justify-center border rounded w-8 h-8 text-xs font-bold font-mono transition-colors shrink-0 ${ui.ghost}`}
        >
          ?
        </button>
      </div>
      {mounted && createPortal(portalContent, document.body)}
    </>
  );
}

export default function HMIDashboard() {
  const [now, setNow] = useState(0);
  const [period, setPeriod] = useState<Period>('daily');
  const [isOnline, setIsOnline] = useState(true);
  const [lastUpdate, setLastUpdate] = useState('');
  const [filterDate, setFilterDate] = useState(todayStr());
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [simPaused, setSimPaused] = useState(false);
  const [simOffline, setSimOffline] = useState(false);

  const [viewMode, setViewMode] = useState<'all' | 'single'>('single');
  const [renderMode, setRenderMode] = useState<'3d' | '2d'>('3d');
  const [dark, setDark] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('theme') ?? localStorage.getItem('hmi-theme');
      setDark(saved ? saved === 'dark' : document.documentElement.classList.contains('dark'));
    } catch {}
    const onThemeEvent = (e: Event) => {
      const next = (e as CustomEvent<{ theme?: 'light' | 'dark' }>).detail?.theme;
      if (next === 'dark' || next === 'light') setDark(next === 'dark');
    };
    const onStorage = (e: StorageEvent) => {
      if ((e.key === 'theme' || e.key === 'hmi-theme') && (e.newValue === 'dark' || e.newValue === 'light')) setDark(e.newValue === 'dark');
    };
    window.addEventListener('themechange', onThemeEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('themechange', onThemeEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const toggleTheme = () => {
    const mode = dark ? 'light' : 'dark';
    setDark(!dark);
    try {
      localStorage.setItem('hmi-theme', mode);
      localStorage.setItem('theme', mode);
    } catch {}
    window.dispatchEvent(new CustomEvent('themechange', { detail: { theme: mode } }));
  };
  const [selectedSlot, setSelectedSlot] = useState(SLOTS[0]);
  const [visibleLines, setVisibleLines] = useState<Record<string, boolean>>(
    SLOTS.reduce((acc, slot) => ({ ...acc, [slot]: true }), {})
  );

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

  const summaryMetrics = useMemo<HmiSummaryMetrics>(() => {
    const scope = viewMode === 'single' ? [SLOTS.indexOf(selectedSlot)] : SLOTS.map((_, i) => i);
    const total = scope.reduce(
      (acc, i) => addInto(acc, dates.reduce((a, d) => addInto(a, server.day(i, d)), emptyBucket())),
      emptyBucket()
    );
    const m = metrics(total);
    return {
      scopeLabel: viewMode === 'single' ? selectedSlot : 'Semua Line',
      total: total.total,
      good: total.good,
      bad: total.bad,
      slow: total.slow,
      down: total.down,
      downSec: total.downSec,
      oee: m.oee,
      availability: m.availability,
      performance: m.performance,
      quality: m.quality,
      avgCt: m.avgCt,
      isOnline,
      simPaused,
    };
  }, [viewMode, selectedSlot, dates, server, now, isOnline, simPaused]);

  const toggleLine = useCallback((slot: string) => {
    setVisibleLines((prev) => ({ ...prev, [slot]: !prev[slot] }));
  }, []);

  const stepSlot = (dir: number) => {
    const i = SLOTS.indexOf(selectedSlot);
    setSelectedSlot(SLOTS[(i + dir + SLOTS.length) % SLOTS.length]);
  };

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

      const all = emptyBucket();
      const summary = SLOTS.map((slot, i) => {
        const b = scopeDates.reduce((acc, d) => addInto(acc, server.day(i, d)), emptyBucket());
        addInto(all, b);
        return { Line: slot, Tanggal: label, ...row(b) };
      });
      summary.push({ Line: 'SEMUA LINE', Tanggal: label, ...row(all) });
      const wsSum = sheet(summary);

      const perDate = SLOTS.flatMap((slot, i) =>
        lastDates(HISTORY_DAYS).map((d) => ({ Line: slot, Tanggal: d, ...row(server.day(i, d)) })).filter((r) => r.Total > 0));
      const wsDate = sheet(perDate);

      const day = filterDate || todayStr();
      const hourly = SLOTS.flatMap((slot, i) =>
        HOURS.map((h) => ({
          Line: slot, Tanggal: day, Jam: `${pad2(h)}:00`,
          Target: Math.round(targetPerHour(i) * server.elapsedHours(day, h, at)), ...row(server.hour(i, day, h)),
        })).filter((r) => r.Total > 0));
      const wsHour = sheet(hourly);

      const wsPareto = sheet([
        ...DEFECTS.map((name, i) => ({ Kategori: 'Reject (pcs)', Penyebab: name, Nilai: all.defects[i] })),
        ...STOPS.map((name, i) => ({ Kategori: 'Downtime (menit)', Penyebab: name, Nilai: r2(all.stops[i] / 60) })),
      ], 24);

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

  const getSnapshot = () => {
    const scope = viewMode === 'single' ? [SLOTS.indexOf(selectedSlot)] : SLOTS.map((_, i) => i);
    const total = scope.reduce(
      (acc, i) => addInto(acc, dates.reduce((a, d) => addInto(a, server.day(i, d)), emptyBucket())),
      emptyBucket()
    );
    const m = metrics(total);
    const perLine = SLOTS.map((slot) => {
      const s = statsBySlot[slot];
      return `${slot}: total ${s.h}, good ${s.g}, reject ${s.b}, yield ${s.h ? pct(s.g, s.h).toFixed(1) : '0.0'}%, CT terakhir ${s.lastCt ? formatCt(s.lastCt) : '-'}, status ${s.speed}`;
    });
    return [
      `Periode: ${filterDate || `${HISTORY_DAYS} hari terakhir`}`,
      `Cakupan: ${viewMode === 'single' ? selectedSlot : 'Semua line'}`,
      `Koneksi: ${isOnline ? 'online' : 'offline'}${simPaused ? ', simulasi dijeda' : ''}`,
      `OEE ${p1(m.oee)} (target ${TARGET_OEE * 100}%), availability ${p1(m.availability)}, performance ${p1(m.performance)}, quality ${p1(m.quality)}`,
      `Output ${total.total} pcs, good ${total.good}, reject ${total.bad} (${total.total ? pct(total.bad, total.total).toFixed(2) : '0.00'}%)`,
      `CT rata-rata ${m.avgCt.toFixed(2)} detik, cycle slow ${total.slow}`,
      `Downtime ${formatDuration(total.downSec)} sebanyak ${total.down}x, MTTR ${formatDuration(m.mttr)}, MTBF ${formatDuration(m.mtbf)}`,
      `Defect: ${DEFECTS.map((n, i) => `${n}=${total.defects[i]}`).join(', ')}`,
      `Penyebab stop: ${STOPS.map((n, i) => `${n}=${(total.stops[i] / 60).toFixed(1)} menit`).join(', ')}`,
      ...perLine,
    ].join('\n');
  };

  const getLiveData = () => {
    const scope = viewMode === 'single' ? [SLOTS.indexOf(selectedSlot)] : SLOTS.map((_, i) => i);
    const total = scope.reduce(
      (acc, i) => addInto(acc, dates.reduce((a, d) => addInto(a, server.day(i, d)), emptyBucket())),
      emptyBucket()
    );
    const m = metrics(total);
    return {
      period: filterDate || `${HISTORY_DAYS}d`,
      scope: viewMode === 'single' ? selectedSlot : 'All Lines',
      isOnline,
      simPaused,
      kpi: {
        oeePct: Number((m.oee * 100).toFixed(1)),
        targetOeePct: TARGET_OEE * 100,
        availabilityPct: Number((m.availability * 100).toFixed(1)),
        performancePct: Number((m.performance * 100).toFixed(1)),
        qualityPct: Number((m.quality * 100).toFixed(1)),
        total: total.total,
        good: total.good,
        bad: total.bad,
        rejectPct: Number((total.total ? pct(total.bad, total.total) : 0).toFixed(2)),
        slow: total.slow,
        downCount: total.down,
        downSec: Math.round(total.downSec),
        avgCtSec: Number(m.avgCt.toFixed(2)),
      },
      defects: DEFECTS.map((name, i) => ({ name, count: total.defects[i] })),
      stopsMin: STOPS.map((name, i) => ({ name, minutes: Number((total.stops[i] / 60).toFixed(1)) })),
      lines: SLOTS.map((slot) => {
        const s = statsBySlot[slot];
        return {
          slot,
          total: s.h,
          good: s.g,
          bad: s.b,
          yieldPct: Number((s.h ? pct(s.g, s.h) : 0).toFixed(1)),
          lastCtSec: Number(s.lastCt.toFixed(1)),
          avgCtSec: Number(s.avgCt.toFixed(1)),
          speed: s.speed,
        };
      }),
    };
  };

  const cur = statsBySlot[selectedSlot];

  return (
    <div data-theme={dark ? 'dark' : 'light'} className="lm min-h-screen bg-slate-50 text-slate-900 font-mono antialiased selection:bg-teal-500/20 p-4 md:p-6 overflow-x-hidden flex flex-col gap-6">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />

      <header className="flex flex-col lg:flex-row justify-between items-start lg:items-center bg-white px-6 py-4 rounded shadow-sm border border-slate-200 gap-4">
        <div>
          <h1 className="text-sm font-sans font-bold tracking-wider text-slate-800 uppercase">Laser Marker <span className="text-teal-700">HMI</span></h1>
          <p className="text-xs text-slate-500 mt-0.5">Production flow monitoring system</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Kontrol simulasi" className="flex items-center gap-1 bg-amber-50 border border-amber-200 rounded p-0.5">
            <button onClick={togglePause} aria-pressed={simPaused} className="text-xs font-bold px-3 py-1.5 rounded text-amber-700 hover:bg-amber-100 transition-colors">
              {simPaused ? '▶ Lanjut' : '⏸ Jeda'}
            </button>
            <button onClick={() => setSimOffline((v) => !v)} aria-pressed={simOffline} className="text-xs font-bold px-3 py-1.5 rounded text-amber-700 hover:bg-amber-100 transition-colors">
              {simOffline ? 'Sambungkan' : 'Putus Koneksi'}
            </button>
            <button onClick={resetSim} className="text-xs font-bold px-3 py-1.5 rounded text-amber-700 hover:bg-amber-100 transition-colors">
              Reset Data
            </button>
          </div>

          <div role="group" aria-label="Jenis tampilan" className="flex bg-slate-100 border border-slate-200 rounded p-0.5">
            {(['3d', '2d'] as const).map((m) => (
              <button key={m} onClick={() => setRenderMode(m)} aria-pressed={renderMode === m}
                className={`text-xs font-bold px-3 py-1.5 rounded ${renderMode === m ? 'bg-teal-600 text-white shadow-sm' : 'text-slate-600'}`}>
                {m.toUpperCase()}
              </button>
            ))}
          </div>
          <AiSummary
            dark={dark}
            pageKey="hmi-barcode"
            pageName="Laser Marker HMI"
            summaryMetrics={summaryMetrics}
            getSnapshot={getSnapshot}
            getLiveData={getLiveData}
          />
          <button onClick={toggleTheme} className="text-xs font-bold px-3 py-2 rounded border border-slate-200 bg-slate-50 text-slate-700">
            {dark ? '☀ Tema terang' : '🌙 Tema gelap'}
          </button>

          <div role="group" aria-label="Mode tampilan" className="flex bg-slate-100 border border-slate-200 rounded p-0.5">
            {([['all', 'Semua Line'], ['single', 'Satu Line']] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setViewMode(key)}
                aria-pressed={viewMode === key}
                className={`text-xs font-bold px-3 py-1.5 rounded transition-colors ${
                  viewMode === key ? 'bg-teal-600 text-white shadow-sm' : 'text-slate-600 hover:text-teal-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 bg-slate-50 px-3 py-1.5 rounded border border-slate-200">
            <label htmlFor="filter-date" className="text-xs font-bold text-slate-600">Filter Tanggal:</label>
            <input
              id="filter-date"
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="text-xs border border-slate-300 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white"
            />
            {filterDate && (
              <button onClick={() => setFilterDate('')} title="Tampilkan data semua tanggal" className="text-[10px] font-bold text-rose-500 hover:text-rose-700">
                Semua tanggal
              </button>
            )}
          </div>

          <button
            onClick={exportExcel}
            disabled={exporting}
            className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 text-white rounded text-xs font-bold hover:bg-emerald-700 transition-colors shadow-sm disabled:opacity-50"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 4v12m0 0l-4-4m4 4l4-4" />
            </svg>
            {exporting ? 'Mengekspor...' : 'Export Excel'}
          </button>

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
        <div className="bg-rose-50 border border-rose-200 rounded p-3 text-sm text-rose-700">{error}</div>
      )}

      {viewMode === 'all' && renderMode === '2d' && (
        <div className="flex-1 grid grid-cols-1 xl:grid-cols-2 gap-4 w-full max-w-[1600px] mx-auto content-start">
          {SLOTS.map((slot) => (
            <SlotCard key={slot} slot={slot} stats={statsBySlot[slot]} visible={visibleLines[slot]} onToggle={toggleLine} online={isOnline} paused={simPaused} />
          ))}
        </div>
      )}

      {viewMode === 'all' && renderMode === '3d' && (
        <div className="w-full max-w-[1900px] mx-auto bg-white rounded shadow-sm border border-slate-200 p-3">
          <div className="flex flex-wrap gap-2 mb-3">
            {SLOTS.map((slot) => (
              <button key={slot} onClick={() => toggleLine(slot)} aria-pressed={visibleLines[slot]}
                className={`flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded border ${visibleLines[slot] ? 'bg-teal-50 text-teal-700 border-teal-200' : 'bg-slate-100 text-slate-500 border-slate-200'}`}>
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

      {viewMode === 'single' && (
        <div className="flex-1 w-full max-w-[1900px] mx-auto flex flex-col">
          <div className="flex-1 bg-white rounded shadow-sm border border-slate-200 overflow-hidden flex flex-col">
            <div className="bg-slate-50 border-b border-slate-200 p-3 sm:p-4 flex flex-wrap justify-between items-center gap-3">
              <div className="flex items-center gap-2">
                <button onClick={() => stepSlot(-1)} aria-label="Slot sebelumnya" className="w-8 h-8 rounded border border-slate-300 bg-white text-slate-600 hover:bg-teal-50 hover:text-teal-700 font-bold">‹</button>
                <label htmlFor="slot-select" className="sr-only">Pilih Slot Name</label>
                <select
                  id="slot-select"
                  value={selectedSlot}
                  onChange={(e) => setSelectedSlot(e.target.value)}
                  className="text-sm font-bold text-slate-800 uppercase border border-slate-300 rounded px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                >
                  {SLOTS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <button onClick={() => stepSlot(1)} aria-label="Slot berikutnya" className="w-8 h-8 rounded border border-slate-300 bg-white text-slate-600 hover:bg-teal-50 hover:text-teal-700 font-bold">›</button>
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
