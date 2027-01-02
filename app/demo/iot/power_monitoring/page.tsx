"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  ResponsiveContainer, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip,
} from "recharts";

// Asumsi instalasi: sesuaikan dengan data lapangan
const TRAFO_KVA = 50;
const FEEDERS = [
  { id: "A", name: "Press A", share: 0.25, warn: false },
  { id: "B", name: "Injection B", share: 0.31, warn: true },
  { id: "C", name: "Mold C", share: 0.21, warn: false },
  { id: "D", name: "Role D", share: 0.23, warn: false },
];
const PHASES = [
  { name: "R", color: "#dc2626" },
  { name: "S", color: "#eab308" },
  { name: "T", color: "#475569" },
];
const BTN = "px-3 py-1.5 text-xs font-bold font-mono uppercase border border-slate-300 rounded bg-white text-slate-700 hover:bg-slate-50 transition-colors";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const CSS = `
.pm { --ink: #1e293b; --box: #ffffff; --live: #0f766e; }
.pm .border.shadow-sm.rounded { border-top: 3px solid #475569; border-radius: 2px; }
.pm .hazard { background: repeating-linear-gradient(45deg, #facc15 0 12px, #1f2937 12px 24px); }
.pm[data-theme=dark] { --ink: #e2e8f0; --box: #131c2e; --live: #2dd4bf; color-scheme: dark; background-color: #0a0f1a; color: #e2e8f0; }
.pm[data-theme=dark] .bg-white { background-color: #131c2e; }
.pm[data-theme=dark] .bg-slate-50, .pm[data-theme=dark] .hover\\:bg-slate-50:hover, .pm[data-theme=dark] .hover\\:bg-slate-100:hover { background-color: #0f1726; }
.pm[data-theme=dark] .bg-slate-200 { background-color: #334155; }
.pm[data-theme=dark] .hover\\:bg-teal-500:hover { background-color: #14b8a6; }
.pm[data-theme=dark] .text-slate-800, .pm[data-theme=dark] .text-slate-700, .pm[data-theme=dark] .hover\\:text-slate-700:hover { color: #e2e8f0; }
.pm[data-theme=dark] .text-slate-500 { color: #94a3b8; }
.pm[data-theme=dark] .text-teal-700, .pm[data-theme=dark] .text-teal-600 { color: #2dd4bf; }
.pm[data-theme=dark] .border-slate-100, .pm[data-theme=dark] .border-slate-200, .pm[data-theme=dark] .border-slate-300, .pm[data-theme=dark] .divide-slate-100 > * { border-color: #27344d; }
.pm[data-theme=dark] .bg-teal-50 { background-color: #0d2f2c; }
.pm[data-theme=dark] .bg-amber-50 { background-color: #33270d; }
.pm[data-theme=dark] .text-amber-700 { color: #fcd34d; }
.pm[data-theme=dark] .border-teal-200 { border-color: #1c5f58; }
.pm[data-theme=dark] .border-amber-200 { border-color: #6b5316; }
`;

/* ------------------------------ AI Markdown Helpers ------------------------------ */
const getSemanticTone = (text: string, dark: boolean): string => {
  const lower = text.toLowerCase();
  const isBad = /🔴|\balarm\b|\bcrit\b|\bkritis\b|\berror\b|\bgagal\b|\bbahaya\b|\boverload\b|\btidak normal\b|\bmelebihi\b/.test(lower);
  const isWarn = /🟠|\bwarn\b|\bwarning\b|\bperlu perhatian\b|\bwaspada\b|\brisiko\b|\bunbalance\b|\btinggi\b|\bpanas\b/.test(lower);
  const isGood = /🟢|\bnormal\b|\boptimal\b|\bstabil\b|\baman\b|\bok\b|\bbaik\b|\bseimbang\b|\bsesuai batas\b|\btidak ada alarm\b/.test(lower);

  if (isBad && !/tidak ada[^.]*alarm|tidak ada[^.]*error|tidak ada[^.]*overload/.test(lower)) {
    return dark ? "text-rose-400" : "text-rose-600";
  }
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
          <table className="w-full text-[10px] border-collapse">
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className={ri === 0 ? "bg-cyan-500/10" : "border-t border-cyan-500/20"}>
                  {r.map((c, ci) => ri === 0
                    ? <th key={ci} className="text-left font-bold px-2 py-1">{aiInline(c, dark)}</th>
                    : <td key={ci} className={`px-2 py-1 ${getSemanticTone(c, dark)}`}>{aiInline(c, dark)}</td>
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
      out.push(<p key={out.length} className={`font-bold uppercase tracking-wider text-[10px] pt-1 ${getSemanticTone(h, dark)}`}>{aiInline(h, dark)}</p>);
      i++;
      continue;
    }
    out.push(<p key={out.length} className={getSemanticTone(line, dark)}>{aiInline(line, dark)}</p>);
    i++;
  }
  return out;
};

/* ------------------------------ Shared AI State Types ------------------------------ */
type MetricsState = {
  voltage: number;
  current: number;
  activePower: number;
  powerFactor: number;
  frequency: number;
  totalEnergy: number;
  phases: { v: number; i: number }[];
};

type AiPanelData = {
  open: boolean;
  loading: boolean;
  reply: string;
  error: string;
  onRefresh: () => void;
  onClose: () => void;
  anchorId: string;
  setAnchorId: (id: string) => void;
};

type ArAnchor = {
  id: string;
  label: string;
  at: [number, number, number];
  floor: [number, number, number];
};

const AR_ANCHORS: ArAnchor[] = [
  { id: "trafo", label: `Trafo ${TRAFO_KVA} kVA`, at: [-2.5, 4.1, 0], floor: [-2.5, 0.03, 0] },
  { id: "lvmdp", label: "Panel LVMDP", at: [3.6, 3.3, 0], floor: [3.6, 0.03, 0] },
  { id: "inj_b", label: "Injection B (Warn)", at: [10.0, 2.2, -1.5], floor: [10.0, 0.03, -1.5] },
];

const makeConcreteTex = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#cfd5dc";
  g.fillRect(0, 0, 512, 512);
  const img = g.getImageData(0, 0, 512, 512);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 20;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = "rgba(0,0,0,0.12)";
  g.lineWidth = 3;
  g.strokeRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
};

/* ------------------------------ 3D AR AI Summary Body ------------------------------ */
function AiSummaryBody({
  dark,
  kw,
  load,
  kva,
  unbalance,
  metrics,
  ai,
  compact,
}: {
  dark: boolean;
  kw: number;
  load: number;
  kva: number;
  unbalance: number;
  metrics: MetricsState;
  ai: AiPanelData;
  compact?: boolean;
}) {
  const chartData = useMemo(
    () =>
      FEEDERS.map((f) => ({
        name: f.id,
        full: f.name,
        kw: Number((kw * f.share).toFixed(2)),
        color: f.warn ? "#f59e0b" : "#14b8a6",
      })),
    [kw]
  );

  const axisColor = dark ? "#67e8f9" : "#0f766e";
  const gridColor = dark ? "#164e63" : "#cbd5e1";

  return (
    <div className="space-y-2.5 text-[11px] leading-relaxed font-mono">
      {/* KPI strip */}
      <div className="grid grid-cols-3 gap-1.5 text-center">
        <div className={`rounded border px-1.5 py-1 ${dark ? "bg-slate-950/60 border-cyan-400/25" : "bg-white/75 border-teal-600/25"}`}>
          <p className="text-[9px] opacity-70">DAYA</p>
          <p className="font-bold text-xs tabular-nums">{kw.toFixed(2)} kW</p>
        </div>
        <div className={`rounded border px-1.5 py-1 ${dark ? "bg-slate-950/60 border-cyan-400/25" : "bg-white/75 border-teal-600/25"}`}>
          <p className="text-[9px] opacity-70">TRAFO</p>
          <p className={`font-bold text-xs tabular-nums ${load > 80 ? "text-amber-500" : ""}`}>{load.toFixed(0)}%</p>
        </div>
        <div className={`rounded border px-1.5 py-1 ${dark ? "bg-slate-950/60 border-cyan-400/25" : "bg-white/75 border-teal-600/25"}`}>
          <p className="text-[9px] opacity-70">PF</p>
          <p className="font-bold text-xs tabular-nums">{metrics.powerFactor.toFixed(2)}</p>
        </div>
      </div>

      {/* Mini chart beban feeder */}
      <div className={`rounded border p-2 ${dark ? "bg-slate-950/60 border-cyan-400/20" : "bg-white/75 border-teal-600/20"}`}>
        <p className={`text-[9px] font-bold uppercase tracking-wider mb-1 ${dark ? "text-cyan-300" : "text-teal-700"}`}>
          Distribusi Beban Feeder (kW)
        </p>
        <div className={compact ? "w-full h-[78px]" : "w-full h-[105px]"}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 4, right: 4, left: -26, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis dataKey="name" stroke={axisColor} fontSize={9} fontFamily="monospace" />
              <YAxis stroke={axisColor} fontSize={9} fontFamily="monospace" />
              <Tooltip
                contentStyle={{
                  backgroundColor: dark ? "#050c18" : "#ffffff",
                  borderColor: dark ? "#155e75" : "#cbd5e1",
                  color: dark ? "#cffafe" : "#0f172a",
                  borderRadius: "4px",
                  fontSize: "10px",
                  fontFamily: "monospace",
                }}
                formatter={(val: any, _n: any, p: any) => [`${val} kW`, p?.payload?.full || "Beban"]}
              />
              <Bar dataKey="kw" radius={[2, 2, 0, 0]} maxBarSize={32} isAnimationActive={false}>
                {chartData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Mini table status fasa & sistem */}
      <div className={`overflow-x-auto rounded border ${dark ? "bg-slate-950/60 border-cyan-400/20" : "bg-white/75 border-teal-600/20"}`}>
        <table className="w-full text-[10px] border-collapse">
          <tbody>
            <tr className={`border-b ${dark ? "border-cyan-400/20 text-cyan-200/70" : "border-teal-600/15 text-slate-500"}`}>
              <th className="text-left px-2 py-1 font-semibold">Metric</th>
              <th className="text-right px-2 py-1 font-semibold">Nilai</th>
              <th className="text-right px-2 py-1 font-semibold">Status</th>
            </tr>
            <tr className={`border-t ${dark ? "border-cyan-400/15" : "border-teal-600/10"}`}>
              <td className="px-2 py-1 font-bold">S (kVA)</td>
              <td className="px-2 py-1 text-right">{kva.toFixed(2)} kVA</td>
              <td className={`px-2 py-1 text-right font-bold ${load > 80 ? "text-amber-500" : dark ? "text-emerald-400" : "text-emerald-700"}`}>
                {load > 80 ? "HIGH" : "OK"}
              </td>
            </tr>
            <tr className={`border-t ${dark ? "border-cyan-400/15" : "border-teal-600/10"}`}>
              <td className="px-2 py-1 font-bold">Unbalance</td>
              <td className="px-2 py-1 text-right">{unbalance.toFixed(1)}%</td>
              <td className={`px-2 py-1 text-right font-bold ${unbalance > 5 ? "text-amber-500" : dark ? "text-emerald-400" : "text-emerald-700"}`}>
                {unbalance > 5 ? "WARN" : "OK"}
              </td>
            </tr>
            <tr className={`border-t ${dark ? "border-cyan-400/15" : "border-teal-600/10"}`}>
              <td className="px-2 py-1 font-bold">Injection B</td>
              <td className="px-2 py-1 text-right">{(kw * 0.31).toFixed(2)} kW</td>
              <td className="px-2 py-1 text-right font-bold text-amber-500">WARN</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Output narasi AI */}
      <div className={`border-t pt-2 space-y-1.5 ${dark ? "border-cyan-400/25" : "border-teal-600/25"}`}>
        {ai.loading && (
          <div className="space-y-1.5 animate-pulse" aria-live="polite">
            <div className={`h-2.5 rounded w-3/4 ${dark ? "bg-cyan-400/20" : "bg-teal-600/20"}`} />
            <div className={`h-2.5 rounded w-full ${dark ? "bg-cyan-400/20" : "bg-teal-600/20"}`} />
            <div className={`h-2.5 rounded w-4/5 ${dark ? "bg-cyan-400/20" : "bg-teal-600/20"}`} />
            <p className="text-[9px] opacity-70">Memindai objek 3D & menyusun ringkasan AI...</p>
          </div>
        )}
        {!ai.loading && ai.error && (
          <div className="space-y-1.5">
            <p className={dark ? "text-rose-400 font-bold" : "text-rose-600 font-bold"}>{ai.error}</p>
            <button
              type="button"
              onClick={ai.onRefresh}
              className={`border rounded px-2 py-1 text-[10px] font-bold ${dark ? "border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/15" : "border-teal-600/40 text-teal-800 hover:bg-teal-600/10"}`}
            >
              Coba lagi
            </button>
          </div>
        )}
        {!ai.loading && !ai.error && ai.reply && renderAiMarkdown(ai.reply, dark)}
      </div>
    </div>
  );
}

/* ------------------------------ 3D gardu incoming + AR AI Summary ------------------------------ */
function Substation3D({
  kw,
  load,
  kva,
  unbalance,
  metrics,
  dark,
  ai,
}: {
  kw: number;
  load: number;
  kva: number;
  unbalance: number;
  metrics: MetricsState;
  dark: boolean;
  ai: AiPanelData;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const tags = useRef<(HTMLDivElement | null)[]>([]);
  const arCardRef = useRef<HTMLDivElement>(null);
  const arLineRef = useRef<SVGLineElement>(null);
  const arDotRef = useRef<SVGCircleElement>(null);
  const live = useRef({ kw, dark, arOpen: ai.open, anchorId: ai.anchorId });
  live.current = { kw, dark, arOpen: ai.open, anchorId: ai.anchorId };
  const resetRef = useRef<() => void>(() => {});

  const labels = [
    { text: "PLN 20 kV", warn: false, at: [-11, 6.4, 0] },
    { text: "Kubikel TM", warn: false, at: [-7, 3.6, 0] },
    { text: `Trafo ${TRAFO_KVA} kVA, ${load.toFixed(0)}%`, warn: false, at: [-2.5, 4.3, 0] },
    { text: `LVMDP ${kw.toFixed(2)} kW`, warn: false, at: [3.6, 3.8, 0] },
    ...FEEDERS.map((f, i) => ({
      text: `${f.name} ${(kw * f.share).toFixed(2)} kW`,
      warn: f.warn,
      at: [10, 2.3, -4.5 + i * 3],
    })),
  ];

  useEffect(() => {
    const host = hostRef.current!;
    const scene = new THREE.Scene();
    const bgColor = new THREE.Color("#e4eaf0");
    scene.background = bgColor;
    const fog = new THREE.Fog("#e4eaf0", 36, 95);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 220);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envTex = pmrem.fromScene(room, 0.04).texture;
    (room as unknown as { dispose?: () => void }).dispose?.();
    pmrem.dispose();
    scene.environment = envTex;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2.08;
    controls.minDistance = 8;
    controls.maxDistance = 68;
    resetRef.current = () => {
      const d = Math.max(1, 1.75 / camera.aspect);
      camera.position.set(2.5 * d, 11.8 * d, 22.5 * d);
      controls.target.set(0, 1.6, 0);
    };

    const hemi = new THREE.HemisphereLight("#f8fafc", "#475569", 1.05);
    const sun = new THREE.DirectionalLight("#fff7ea", 2.2);
    sun.position.set(10, 22, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 18, bottom: -18 });
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.025;
    const fill = new THREE.DirectionalLight("#93c5fd", 0.55);
    fill.position.set(-14, 9, -12);
    scene.add(hemi, sun, fill);

    const std = (color: string, metalness = 0.45, roughness = 0.42, extra: THREE.MeshStandardMaterialParameters = {}) =>
      new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
    const paint = (color: string, roughness = 0.36, metalness = 0.28) =>
      new THREE.MeshPhysicalMaterial({ color, metalness, roughness, clearcoat: 0.45, clearcoatRoughness: 0.28 });

    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, shadow = true) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = shadow;
      scene.add(mesh);
      return mesh;
    };
    const rbox = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, r = 0.03) =>
      add(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w * 0.2, h * 0.2, d * 0.2)), m, x, y, z);
    const cyl = (r: number, h: number, m: THREE.Material, x: number, y: number, z: number, seg = 20) =>
      add(new THREE.CylinderGeometry(r, r, h, seg), m, x, y, z);

    const floorTex = makeConcreteTex();
    const floorMat = std("#c7cfd8", 0, 0.92, { map: floorTex });
    add(new THREE.PlaneGeometry(100, 100), floorMat, 0, 0, 0).rotation.x = -Math.PI / 2;

    const grid = new THREE.GridHelper(60, 60, "#22d3ee", "#0e4a66");
    grid.position.y = 0.012;
    (grid.material as THREE.LineBasicMaterial).transparent = true;
    (grid.material as THREE.LineBasicMaterial).opacity = 0.22;
    grid.visible = false;
    scene.add(grid);

    const concrete = std("#94a3b8", 0.05, 0.92);
    const cabinet = paint("#cbd5e1", 0.4, 0.3);
    const dark3 = std("#334155", 0.72, 0.4);
    const tank = std("#5b6776", 0.78, 0.34);
    const yellow = paint("#eab308", 0.38, 0.15);
    const ceramic = std("#7c2d12", 0.12, 0.25);
    const screen = new THREE.MeshBasicMaterial({ color: "#2dd4bf" });

    // Concrete equipment pads
    rbox(4.8, 0.24, 2.7, concrete, -7.0, 0.12, 0, 0.03);
    rbox(3.4, 0.28, 2.9, concrete, -2.5, 0.14, 0, 0.03);
    rbox(5.6, 0.22, 2.4, concrete, 3.6, 0.11, 0, 0.03);

    // Tiang PLN + isolator
    cyl(0.2, 6.2, concrete, -11, 3.1, 0, 24);
    rbox(0.18, 0.18, 2.5, dark3, -11, 5.6, 0, 0.02);
    [-1, 0, 1].forEach((z) => {
      cyl(0.11, 0.4, ceramic, -11, 5.88, z, 16);
      cyl(0.15, 0.08, ceramic, -11, 5.95, z, 16);
    });

    // Kubikel tegangan menengah (solid housing + bevel)
    [-8.2, -7, -5.8].forEach((x) => {
      rbox(1.14, 2.75, 1.48, cabinet, x, 1.62, 0, 0.03);
      rbox(0.72, 0.46, 0.05, dark3, x, 2.48, 0.75, 0.01);
      rbox(0.08, 0.5, 0.07, dark3, x + 0.36, 1.42, 0.75, 0.01);
      rbox(0.5, 0.12, 0.04, yellow, x, 0.65, 0.75, 0.01);
    });

    // Transformator: tangki, sirip radiator, bushing keramik, konservator
    rbox(2.15, 2.08, 1.42, tank, -2.5, 1.38, 0, 0.04);
    for (let x = -3.38; x <= -1.62; x += 0.22) {
      [-0.95, 0.95].forEach((z) => rbox(0.07, 1.72, 0.48, tank, x, 1.38, z, 0.01));
    }
    [-0.6, 0, 0.6].forEach((o) => {
      for (let i = 0; i < 4; i++) cyl(0.17 - (i % 2) * 0.055, 0.16, ceramic, -2.5 + o, 2.5 + i * 0.16, -0.3, 18);
      cyl(0.1, 0.32, ceramic, -2.5 + o, 2.56, 0.4, 16);
    });
    cyl(0.28, 1.85, tank, -2.5, 3.45, -0.75, 24).rotation.z = Math.PI / 2;

    // Panel LVMDP dengan power meter, ACB, lampu fasa
    [1.8, 3, 4.2, 5.4].forEach((x, n) => {
      rbox(1.14, 2.85, 1.2, cabinet, x, 1.64, 0, 0.03);
      rbox(1.18, 0.18, 1.24, dark3, x, 0.28, 0, 0.01);
      if (n === 0) rbox(0.76, 0.5, 0.04, screen, x, 2.34, 0.61, 0.01);
      else rbox(0.5, 0.72, 0.08, dark3, x, 1.6, 0.61, 0.01);
      PHASES.forEach((p, i) => {
        cyl(0.07, 0.06, std(p.color, 0.2, 0.3), x - 0.25 + i * 0.25, 2.82, 0.61, 14).rotation.x = Math.PI / 2;
      });
    });

    // Mesin beban + lampu status
    FEEDERS.forEach((f, i) => {
      const z = -4.5 + i * 3;
      rbox(2.3, 1.0, 1.62, paint("#0f766e"), 10, 0.5, z, 0.04);
      rbox(1.02, 0.72, 1.2, cabinet, 9.6, 1.36, z, 0.03);
      cyl(0.36, 0.92, tank, 10.6, 1.36, z, 22).rotation.x = Math.PI / 2;
      const lamp = new THREE.MeshBasicMaterial({ color: f.warn ? "#f59e0b" : "#22c55e" });
      cyl(0.12, 0.3, lamp, 9.3, 1.88, z, 14);
    });

    // Pagar pengaman area trafo
    for (let x = -9.5; x <= 0.5; x += 1) cyl(0.05, 1.1, yellow, x, 0.55, 2.45, 12);
    [0.6, 1.05].forEach((y) => rbox(10, 0.065, 0.065, yellow, -4.5, y, 2.45, 0.01));

    // Kabel daya + partikel aliran
    const cable = std("#1e293b", 0.25, 0.65);
    const V = (p: number[]) => new THREE.Vector3(p[0], p[1], p[2]);
    const routes = [
      ...[-1, 0, 1].map((z) => [[-11, 6, z], [-8.2, 3.2, z * 0.3]]),
      [[-5.8, 2.9, 0], [-5.8, 3.2, 0], [-2.5, 3.2, -0.3], [-2.5, 2.9, -0.3]],
      [[-2.5, 2.7, 0.4], [-2.5, 3.6, 0.4], [1.8, 3.6, 0], [1.8, 3, 0]],
      ...FEEDERS.map((_, i) => [[5.4, 0.16, 0], [7.5, 0.16, 0], [7.5, 0.16, -4.5 + i * 3], [9, 0.16, -4.5 + i * 3]]),
    ];
    const dotMat = new THREE.MeshBasicMaterial({ color: "#22d3ee" });
    const dotGeo = new THREE.SphereGeometry(0.095, 10, 8);
    const streams = routes.map((pts) => {
      const path = new THREE.CurvePath<THREE.Vector3>();
      pts.slice(1).forEach((p, i) => {
        const line = new THREE.LineCurve3(V(pts[i]), V(p));
        path.add(line);
        add(new THREE.TubeGeometry(line, 1, 0.055, 10), cable, 0, 0, 0);
      });
      return { path, dots: Array.from({ length: 6 }, () => add(dotGeo, dotMat, 0, 0, 0, false)) };
    });

    // ===== AR HOLOGRAM ANCHOR OBJECTS (inside Three.js scene) =====
    const arGroup = new THREE.Group();
    arGroup.visible = false;
    scene.add(arGroup);

    const arRingMat = new THREE.MeshBasicMaterial({ color: "#22d3ee", transparent: true, opacity: 0.78, side: THREE.DoubleSide });
    const arScanRing = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.85, 48), arRingMat);
    arScanRing.rotation.x = -Math.PI / 2;
    arGroup.add(arScanRing);

    const arInnerRing = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.24, 48),
      new THREE.MeshBasicMaterial({ color: "#2dd4bf", transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    arInnerRing.rotation.x = -Math.PI / 2;
    arGroup.add(arInnerRing);

    const arBeamMat = new THREE.MeshBasicMaterial({ color: "#22d3ee", transparent: true, opacity: 0.35, depthWrite: false });
    const arBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 12), arBeamMat);
    arGroup.add(arBeam);

    const arOrb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshBasicMaterial({ color: "#22d3ee", wireframe: true })
    );
    arGroup.add(arOrb);

    const arOrbCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 14, 14),
      new THREE.MeshBasicMaterial({ color: "#ecfeff" })
    );
    arGroup.add(arOrbCore);

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    resetRef.current();

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const clock = new THREE.Clock();
    const tmpV = new THREE.Vector3();
    let phase = 0;
    let arTime = 0;
    let appliedDark: boolean | null = null;

    renderer.setAnimationLoop(() => {
      const { kw: power, dark: isDark, arOpen, anchorId } = live.current;
      const dt = Math.min(clock.getDelta(), 0.05);
      if (!still) {
        phase += dt * power * 0.025;
        arTime += dt;
      }

      if (appliedDark !== isDark) {
        appliedDark = isDark;
        const bgHex = isDark ? "#07101f" : "#e4eaf0";
        bgColor.set(bgHex);
        fog.color.set(bgHex);
        floorMat.color.set(isDark ? "#131d30" : "#c7cfd8");
        floorMat.roughness = isDark ? 0.55 : 0.92;
        concrete.color.set(isDark ? "#1e293b" : "#94a3b8");
        grid.visible = isDark;
        hemi.intensity = isDark ? 0.65 : 1.05;
        sun.intensity = isDark ? 1.45 : 2.2;
      }

      streams.forEach((s) => s.dots.forEach((d, i) => s.path.getPointAt((phase + i / 6) % 1, d.position)));

      // Update AR hologram anchor inside 3D scene
      arGroup.visible = arOpen;
      if (arOpen) {
        const anchor = AR_ANCHORS.find((a) => a.id === anchorId) || AR_ANCHORS[0];
        const [ax, ay, az] = anchor.at;
        const [fx, fy, fz] = anchor.floor;
        const bob = Math.sin(arTime * 2.4) * 0.12;
        const orbY = ay + 0.35 + bob;
        arScanRing.position.set(fx, fy, fz);
        arScanRing.scale.setScalar(1 + 0.07 * Math.sin(arTime * 3.5));
        arInnerRing.position.set(fx, fy + 0.01, fz);
        arInnerRing.rotation.z = arTime * 0.9;
        arBeam.position.set(fx, (fy + orbY) / 2, fz);
        arBeam.scale.set(1, Math.max(0.2, orbY - fy), 1);
        arOrb.position.set(ax, orbY, az);
        arOrb.rotation.y = arTime * 1.4;
        arOrb.rotation.x = arTime * 0.7;
        arOrbCore.position.set(ax, orbY, az);
      }

      controls.update();
      renderer.render(scene, camera);

      const cw = host.clientWidth;
      const ch = host.clientHeight;

      // Project standard equipment labels
      tags.current.forEach((el) => {
        if (!el) return;
        const p = V(el.dataset.at!.split(",").map(Number)).project(camera);
        el.style.left = `${(p.x + 1) * 50}%`;
        el.style.top = `${(1 - p.y) * 50}%`;
      });

      // Project floating AR AI Summary card & SVG leader line
      if (arOpen && arCardRef.current && cw > 0 && ch > 0) {
        const anchor = AR_ANCHORS.find((a) => a.id === anchorId) || AR_ANCHORS[0];
        tmpV.set(anchor.at[0], anchor.at[1] + 0.35, anchor.at[2]).project(camera);
        const axPx = clamp((tmpV.x + 1) * 0.5 * cw, 24, cw - 24);
        const ayPx = clamp((1 - tmpV.y) * 0.5 * ch, 24, ch - 24);

        const cardW = arCardRef.current.offsetWidth || 320;
        const cardH = arCardRef.current.offsetHeight || 280;
        const preferRight = axPx < cw * 0.58;
        const cardX = clamp(preferRight ? axPx + 42 : axPx - cardW - 42, 12, Math.max(12, cw - cardW - 12));
        const cardY = clamp(ayPx - cardH * 0.35, 12, Math.max(12, ch - cardH - 12));

        // Subtle 3D perspective tilt responding to screen offset (AR feel)
        const tiltY = clamp(((cw * 0.5 - (cardX + cardW * 0.5)) / cw) * 10, -7, 7);
        const tiltX = clamp((((cardY + cardH * 0.5) - ch * 0.5) / ch) * 6, -4, 4);

        arCardRef.current.style.transform = `translate3d(${cardX.toFixed(1)}px, ${cardY.toFixed(1)}px, 0) perspective(1100px) rotateY(${tiltY.toFixed(2)}deg) rotateX(${tiltX.toFixed(2)}deg)`;

        if (arLineRef.current && arDotRef.current) {
          const lineEndX = preferRight ? cardX : cardX + cardW;
          const lineEndY = cardY + 26;
          arLineRef.current.setAttribute("x1", String(axPx));
          arLineRef.current.setAttribute("y1", String(ayPx));
          arLineRef.current.setAttribute("x2", String(lineEndX));
          arLineRef.current.setAttribute("y2", String(lineEndY));
          arDotRef.current.setAttribute("cx", String(axPx));
          arDotRef.current.setAttribute("cy", String(ayPx));
        }
      }
    });

    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          const m = o.material as THREE.Material;
          if ("map" in m && (m as THREE.MeshStandardMaterial).map) {
            (m as THREE.MeshStandardMaterial).map?.dispose();
          }
          m.dispose();
        }
      });
      envTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div className="relative h-[540px] overflow-hidden">
      <div ref={hostRef} className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing" />

      {/* Label objek 3D */}
      {labels.map((l, i) => (
        <div
          key={i}
          data-at={l.at.join(",")}
          ref={(el) => { tags.current[i] = el; }}
          className={`absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none whitespace-nowrap px-1.5 py-0.5 text-[10px] font-bold font-mono border rounded shadow-sm ${
            l.warn ? "bg-amber-50 text-amber-700 border-amber-300" : "bg-white/95 text-slate-700 border-slate-300"
          }`}
        >
          {l.text}
        </div>
      ))}

      {/* AR SVG leader line connecting 3D anchor orb -> holographic card */}
      {ai.open && (
        <svg className="absolute inset-0 w-full h-full pointer-events-none z-20">
          <line
            ref={arLineRef}
            stroke={dark ? "#22d3ee" : "#0d9488"}
            strokeWidth="1.5"
            strokeDasharray="5 4"
            opacity="0.9"
          />
          <circle
            ref={arDotRef}
            r="5"
            fill={dark ? "#22d3ee" : "#0d9488"}
            stroke="#ffffff"
            strokeWidth="1.5"
          />
        </svg>
      )}

      {/* AR Holographic Floating AI Summary Card inside 3D scene */}
      {ai.open && (
        <div
          ref={arCardRef}
          style={{ willChange: "transform" }}
          className={`absolute top-0 left-0 z-30 w-[min(325px,88vw)] max-h-[460px] flex flex-col rounded-lg border backdrop-blur-md transition-colors ${
            dark
              ? "bg-[#061224]/82 border-cyan-400/60 text-cyan-50 shadow-[0_0_28px_rgba(34,211,238,0.28)]"
              : "bg-white/88 border-teal-600/50 text-slate-800 shadow-[0_14px_38px_-10px_rgba(13,148,136,0.38)]"
          }`}
        >
          {/* Corner reticle ticks for AR feel */}
          <span className={`pointer-events-none absolute -top-0.5 -left-0.5 w-3 h-3 border-t-2 border-l-2 ${dark ? "border-cyan-300" : "border-teal-600"}`} />
          <span className={`pointer-events-none absolute -top-0.5 -right-0.5 w-3 h-3 border-t-2 border-r-2 ${dark ? "border-cyan-300" : "border-teal-600"}`} />
          <span className={`pointer-events-none absolute -bottom-0.5 -left-0.5 w-3 h-3 border-b-2 border-l-2 ${dark ? "border-cyan-300" : "border-teal-600"}`} />
          <span className={`pointer-events-none absolute -bottom-0.5 -right-0.5 w-3 h-3 border-b-2 border-r-2 ${dark ? "border-cyan-300" : "border-teal-600"}`} />

          {/* Header AR Card */}
          <div className={`px-3 py-2 border-b flex items-center justify-between gap-2 ${dark ? "border-cyan-400/30" : "border-teal-600/25"}`}>
            <div className="min-w-0">
              <p className={`text-[9px] font-bold uppercase tracking-[0.16em] font-mono ${dark ? "text-cyan-300" : "text-teal-700"}`}>
                AR · AI Summary Overlay
              </p>
              <p className="text-[10px] font-mono truncate opacity-80">
                Anchor: {AR_ANCHORS.find((a) => a.id === ai.anchorId)?.label}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={ai.onRefresh}
                disabled={ai.loading}
                title="Muat ulang ringkasan"
                className={`w-6 h-6 rounded border text-[11px] font-bold font-mono flex items-center justify-center disabled:opacity-40 ${
                  dark ? "border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/20" : "border-teal-600/40 text-teal-800 hover:bg-teal-600/10"
                }`}
              >
                ↻
              </button>
              <button
                type="button"
                onClick={ai.onClose}
                title="Tutup AR AI Summary"
                className={`w-6 h-6 rounded border text-[10px] font-bold font-mono flex items-center justify-center ${
                  dark ? "border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/20" : "border-teal-600/40 text-teal-800 hover:bg-teal-600/10"
                }`}
              >
                ✕
              </button>
            </div>
          </div>

          {/* Anchor switcher */}
          <div className={`px-2.5 py-1.5 flex items-center gap-1 border-b ${dark ? "border-cyan-400/20 bg-slate-950/35" : "border-teal-600/15 bg-teal-50/50"}`}>
            {AR_ANCHORS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => ai.setAnchorId(a.id)}
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono transition-colors ${
                  ai.anchorId === a.id
                    ? dark
                      ? "bg-cyan-400/30 text-cyan-100 border border-cyan-300/60"
                      : "bg-teal-700 text-white border border-teal-700"
                    : dark
                      ? "text-cyan-200/70 hover:text-cyan-100 border border-transparent"
                      : "text-slate-600 hover:text-teal-800 border border-transparent"
                }`}
              >
                {a.id === "trafo" ? "Trafo" : a.id === "lvmdp" ? "LVMDP" : "Inj. B"}
              </button>
            ))}
          </div>

          <div className="p-2.5 overflow-y-auto">
            <AiSummaryBody
              dark={dark}
              kw={kw}
              load={load}
              kva={kva}
              unbalance={unbalance}
              metrics={metrics}
              ai={ai}
              compact
            />
          </div>
        </div>
      )}

      <button onClick={() => resetRef.current()} className={`${BTN} absolute bottom-3 right-3 z-10`}>
        Reset kamera
      </button>
    </div>
  );
}

/* ------------------------------ 2D single line diagram ------------------------------ */
function SingleLine({ kw, load }: { kw: number; load: number }) {
  return (
    <div className="overflow-x-auto">
      <svg viewBox="0 0 800 520" className="w-full h-[540px] min-w-[640px]" fill="var(--box)" stroke="var(--ink)" strokeWidth="2" fontFamily="ui-monospace, Menlo, monospace">
        <path d="M400 30V330M130 330H670" stroke="var(--live)" strokeWidth="4" fill="none" />
        <path d="M385 30L400 10L415 30Z" />
        <rect x="386" y="66" width="28" height="28" />
        <rect x="392" y="110" width="16" height="30" />
        <circle cx="400" cy="168" r="14" fill="none" />
        <circle cx="400" cy="214" r="22" fill="none" />
        <circle cx="400" cy="242" r="22" fill="none" />
        <rect x="386" y="288" width="28" height="28" />
        <path d="M414 302H500" fill="none" strokeDasharray="5 4" />
        <rect x="500" y="276" width="170" height="44" />
        {FEEDERS.map((f, i) => {
          const x = 130 + i * 180;
          return (
            <g key={f.id}>
              <path d={`M${x} 330V430`} stroke="var(--live)" strokeWidth="3" />
              <rect x={x - 12} y="355" width="24" height="24" />
              <circle cx={x} cy="452" r="26" fill={f.warn ? "#fbbf24" : "var(--box)"} />
              <g stroke="none" fill="var(--ink)" textAnchor="middle" fontSize="13">
                <text x={x} y="457" fontWeight="700" fill={f.warn ? "#1f2937" : "var(--ink)"}>M</text>
                <text x={x} y="498">{f.name}</text>
                <text x={x} y="515" fontWeight="700">{(kw * f.share).toFixed(2)} kW</text>
              </g>
            </g>
          );
        })}
        <g stroke="none" fill="var(--ink)" fontSize="13">
          <text x="430" y="24" fontWeight="700">PLN 20 kV, 50 Hz</text>
          <text x="430" y="85">LBS incoming</text>
          <text x="430" y="130">Fuse TM</text>
          <text x="430" y="173">CT / PT metering</text>
          <text x="440" y="232">Trafo 20 kV / 400 V, {TRAFO_KVA} kVA ({load.toFixed(0)}%)</text>
          <text x="300" y="307">ACB utama</text>
          <text x="512" y="295">Power meter</text>
          <text x="512" y="312" fontWeight="700">{kw.toFixed(2)} kW</text>
          <text x="40" y="320" fontWeight="700">Busbar LVMDP 400 V</text>
        </g>
      </svg>
    </div>
  );
}

export default function PowerMeterDashboard() {
  const [view, setView] = useState<"3d" | "2d">("3d");
  const [dark, setDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  // State simulasi data real-time (3 fasa)
  const [metrics, setMetrics] = useState<MetricsState>({
    voltage: 220.5,
    current: 20.1,
    activePower: 13.03,
    powerFactor: 0.98,
    frequency: 50.01,
    totalEnergy: 12450.8,
    phases: [{ v: 220.5, i: 20.4 }, { v: 220.3, i: 19.8 }, { v: 220.7, i: 20.1 }],
  });

  // State AI Summary (AR di 3D / Drawer di 2D)
  const [aiOpen, setAiOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiReply, setAiReply] = useState("");
  const [aiError, setAiError] = useState("");
  const [anchorId, setAnchorId] = useState("trafo");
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
    const mode = dark ? "light" : "dark";
    setDark(!dark);
    try {
      localStorage.setItem("hmi-theme", mode);
      localStorage.setItem("theme", mode);
    } catch {}
    window.dispatchEvent(new CustomEvent("themechange", { detail: { theme: mode } }));
  };

  // Simulasi update data setiap 2 detik
  useEffect(() => {
    const interval = setInterval(() => {
      setMetrics((prev) => {
        const phases = [20.4, 19.8, 20.1].map((base) => ({
          v: +(220 + Math.random() * 2 - 1).toFixed(1),
          i: +(base + Math.random() * 0.8 - 0.4).toFixed(2),
        }));
        const powerFactor = +(0.97 + Math.random() * 0.02).toFixed(2);
        const activePower = +((phases.reduce((a, p) => a + p.v * p.i, 0) * powerFactor) / 1000).toFixed(2);
        return {
          phases,
          powerFactor,
          activePower,
          voltage: +(phases.reduce((a, p) => a + p.v, 0) / 3).toFixed(1),
          current: +(phases.reduce((a, p) => a + p.i, 0) / 3).toFixed(2),
          frequency: +(50 + Math.random() * 0.04 - 0.02).toFixed(2),
          totalEnergy: prev.totalEnergy + (activePower * 2) / 3600,
        };
      });
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  const kva = metrics.phases.reduce((a, p) => a + p.v * p.i, 0) / 1000;
  const kvar = Math.sqrt(Math.max(0, kva ** 2 - metrics.activePower ** 2));
  const load = (kva / TRAFO_KVA) * 100;
  const unbalance = (Math.max(...metrics.phases.map((p) => Math.abs(p.i - metrics.current))) / metrics.current) * 100;

  const runAiSummary = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setAiLoading(true);
    setAiError("");
    setAiReply("");
    try {
      const snapshot = [
        `Unit: Power Incoming Pabrik (PLN 20 kV, Trafo ${TRAFO_KVA} kVA, LVMDP 400 V)`,
        `Daya Aktif: ${metrics.activePower.toFixed(2)} kW | Daya Semu: ${kva.toFixed(2)} kVA | Daya Reaktif: ${kvar.toFixed(2)} kVAR`,
        `Beban Trafo: ${load.toFixed(1)}% | Power Factor: ${metrics.powerFactor.toFixed(2)} | Frekuensi: ${metrics.frequency.toFixed(2)} Hz`,
        `Tegangan rata-rata L-N: ${metrics.voltage.toFixed(1)} V | Arus rata-rata: ${metrics.current.toFixed(2)} A | Unbalance arus: ${unbalance.toFixed(1)}%`,
        ...FEEDERS.map((f) => `Feeder ${f.name}: ${(metrics.activePower * f.share).toFixed(2)} kW (${f.warn ? "WARNING" : "NORMAL"})`),
      ].join("\n");

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "appverse",
          mode: "summary",
          pageContext: {
            url: window.location.pathname,
            title: "Power Incoming Pabrik",
            content: snapshot,
            headings: ["Power Incoming Pabrik", "Gardu 3D", "Power Meter Incoming", "Trend Konsumsi Daya"],
            components: ["Substation3D", "AR AI Summary", "SingleLine 2D", "KPI Grid"],
            data: {
              trafoKva: TRAFO_KVA,
              activePowerKw: metrics.activePower,
              apparentPowerKva: Number(kva.toFixed(2)),
              reactivePowerKvar: Number(kvar.toFixed(2)),
              loadPct: Number(load.toFixed(1)),
              powerFactor: metrics.powerFactor,
              frequencyHz: metrics.frequency,
              unbalancePct: Number(unbalance.toFixed(1)),
              feeders: FEEDERS.map((f) => ({
                name: f.name,
                kw: Number((metrics.activePower * f.share).toFixed(2)),
                status: f.warn ? "WARNING" : "NORMAL",
              })),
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
  }, [metrics, kva, kvar, load, unbalance]);

  const toggleAiSummary = () => {
    if (!aiOpen) {
      setAiOpen(true);
      runAiSummary();
    } else {
      abortRef.current?.abort();
      setAiLoading(false);
      setAiOpen(false);
    }
  };

  const closeAiSummary = () => {
    abortRef.current?.abort();
    setAiLoading(false);
    setAiOpen(false);
  };

  const aiPanel: AiPanelData = {
    open: aiOpen,
    loading: aiLoading,
    reply: aiReply,
    error: aiError,
    onRefresh: runAiSummary,
    onClose: closeAiSummary,
    anchorId,
    setAnchorId,
  };

  // Data dummy untuk tabel log
  const recentLogs = [
    { id: 1, time: "10:45:22", machine: "Machine Press A", status: "Normal", power: "3.35 kW" },
    { id: 2, time: "10:40:15", machine: "Machine Injection B", status: "Warning", power: "4.12 kW" },
    { id: 3, time: "10:35:01", machine: "Machine Mold C", status: "Normal", power: "2.80 kW" },
    { id: 4, time: "10:30:55", machine: "Machine Role D", status: "Normal", power: "3.10 kW" },
  ];

  // Fallback portal overlay ketika di mode Single Line 2D
  const drawer2D =
    mounted && aiOpen && view === "2d"
      ? createPortal(
          <>
            <div className="fixed inset-0 z-[9990] bg-slate-950/40 backdrop-blur-[2px]" onClick={closeAiSummary} aria-hidden="true" />
            <div
              className={`fixed z-[9995] top-16 right-3 left-3 sm:left-auto sm:w-[440px] max-h-[82vh] flex flex-col border rounded-lg shadow-2xl ${
                dark ? "bg-[#07111f]/98 border-cyan-400/40 text-cyan-50" : "bg-white border-slate-200 text-slate-800"
              }`}
            >
              <div className={`flex items-center justify-between gap-2 px-4 py-3 border-b ${dark ? "border-cyan-400/20" : "border-slate-200"}`}>
                <h3 className={`text-xs font-bold uppercase tracking-wider font-mono ${dark ? "text-cyan-300" : "text-teal-700"}`}>
                  AI Summary · Power Incoming
                </h3>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={runAiSummary} disabled={aiLoading} className={`${BTN} !px-2 !py-1 disabled:opacity-40`}>↻</button>
                  <button type="button" onClick={closeAiSummary} className={`${BTN} !px-2 !py-1`}>✕</button>
                </div>
              </div>
              <div className="p-4 overflow-y-auto">
                <AiSummaryBody dark={dark} kw={metrics.activePower} load={load} kva={kva} unbalance={unbalance} metrics={metrics} ai={aiPanel} />
              </div>
            </div>
          </>,
          document.body
        )
      : null;

  return (
    <div data-theme={dark ? "dark" : "light"} className="pm min-h-screen bg-slate-50 text-slate-900 font-sans antialiased selection:bg-teal-500/20 p-4 md:p-6 flex flex-col gap-6 animate-in fade-in duration-500">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {drawer2D}

      {/* HEADER SECTION */}
      <header className="bg-white border border-slate-200 rounded shadow-sm overflow-hidden">
        <div className="h-2 hazard" />
        <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold tracking-wider text-slate-800 uppercase">
              Power Incoming <span className="text-teal-700">Pabrik</span>
            </h1>
            <p className="text-xs font-mono text-slate-500 mt-0.5">
              PLN 20 kV, trafo {TRAFO_KVA} kVA, LVMDP 400 V (data simulasi)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["3d", "2d"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setView(m)}
                aria-pressed={view === m}
                className={view === m ? "px-3 py-1.5 text-xs font-bold font-mono uppercase rounded bg-teal-700 text-white" : BTN}
              >
                {m === "3d" ? "Gardu 3D" : "Single line 2D"}
              </button>
            ))}
            <button
              type="button"
              onClick={toggleAiSummary}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold font-mono uppercase rounded border transition-colors ${
                aiOpen
                  ? dark
                    ? "bg-cyan-400/25 border-cyan-300 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.35)]"
                    : "bg-teal-600 border-teal-700 text-white shadow-sm"
                  : dark
                    ? "bg-cyan-400/15 border-cyan-400/50 text-cyan-200 hover:bg-cyan-400/25"
                    : "bg-teal-50 border-teal-300 text-teal-800 hover:bg-teal-100"
              }`}
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-3.5 h-3.5" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z" />
              </svg>
              {view === "3d" ? (aiOpen ? "Tutup AR AI" : "AI Summary AR") : "AI Summary"}
            </button>
            <button onClick={toggleTheme} className={BTN}>
              {dark ? "Tema terang" : "Tema gelap"}
            </button>
          </div>
        </div>
      </header>

      {/* INCOMING VIEW + POWER METER */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="bg-white border border-slate-200 rounded shadow-sm overflow-hidden min-w-0">
          {view === "3d" ? (
            <Substation3D
              kw={metrics.activePower}
              load={load}
              kva={kva}
              unbalance={unbalance}
              metrics={metrics}
              dark={dark}
              ai={aiPanel}
            />
          ) : (
            <SingleLine kw={metrics.activePower} load={load} />
          )}
        </div>
        <aside className="bg-white border border-slate-200 rounded shadow-sm p-4 font-mono">
          <h2 className="text-xs font-bold text-teal-700 uppercase tracking-wider border-b border-slate-100 pb-2">
            Power meter incoming
          </h2>
          <div className="my-3 p-3 rounded bg-[#06231f] text-[#5eead4] text-right">
            <p className="text-4xl font-bold tabular-nums">{metrics.activePower.toFixed(2)}</p>
            <p className="text-xs">kW total</p>
          </div>
          <table className="w-full text-xs text-right tabular-nums">
            <thead className="text-slate-500">
              <tr>
                <th className="text-left py-1">Fasa</th>
                <th>V (L-N)</th>
                <th>A</th>
                <th>kVA</th>
              </tr>
            </thead>
            <tbody>
              {metrics.phases.map((p, i) => (
                <tr key={i} className="border-t border-slate-100">
                  <td className="text-left py-1.5 font-bold">
                    <span className="inline-block w-2.5 h-2.5 mr-1.5" style={{ background: PHASES[i].color }} />
                    {PHASES[i].name}
                  </td>
                  <td>{p.v.toFixed(1)}</td>
                  <td>{p.i.toFixed(2)}</td>
                  <td>{((p.v * p.i) / 1000).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="mt-3 text-xs">
            {[
              ["Daya semu", `${kva.toFixed(2)} kVA`],
              ["Daya reaktif", `${kvar.toFixed(2)} kVAR`],
              ["Tegangan L-L (perkiraan)", `${(metrics.voltage * Math.sqrt(3)).toFixed(0)} V`],
              ["Unbalance arus", `${unbalance.toFixed(1)} %`],
              ["Energi total", `${metrics.totalEnergy.toFixed(1)} kWh`],
              ["Beban trafo", `${load.toFixed(1)} %`],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between border-t border-slate-100 py-1.5">
                <dt className="text-slate-500">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="h-2 bg-slate-200">
            <div className={`h-full ${load > 80 ? "bg-amber-500" : "bg-teal-600"}`} style={{ width: `${Math.min(100, load)}%` }} />
          </div>
        </aside>
      </div>

      {/* KPI CARDS GRID */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 p-4 rounded shadow-sm hover:border-teal-300 transition-colors">
          <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">Voltage (V)</h3>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-800 font-mono">{metrics.voltage}</span>
            <span className="text-[10px] text-slate-500 font-mono">V</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 p-4 rounded shadow-sm hover:border-teal-300 transition-colors">
          <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">Current (A)</h3>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-800 font-mono">{metrics.current}</span>
            <span className="text-[10px] text-slate-500 font-mono">A</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 p-4 rounded shadow-sm hover:border-teal-300 transition-colors">
          <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">Active Power</h3>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-teal-600 font-mono">{metrics.activePower}</span>
            <span className="text-[10px] text-slate-500 font-mono">kW</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 p-4 rounded shadow-sm hover:border-teal-300 transition-colors">
          <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">Power Factor</h3>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-800 font-mono">{metrics.powerFactor}</span>
            <span className="text-[10px] text-slate-500 font-mono">PF</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 p-4 rounded shadow-sm hover:border-teal-300 transition-colors">
          <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">Frequency</h3>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-800 font-mono">{metrics.frequency}</span>
            <span className="text-[10px] text-slate-500 font-mono">Hz</span>
          </div>
        </div>
      </div>

      {/* MAIN CONTENT GRID (Chart Placeholder & Table) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 p-5 rounded shadow-sm flex flex-col">
          <div className="flex justify-between items-center border-b border-slate-100 pb-2 mb-4">
            <h2 className="text-xs font-bold text-teal-700 uppercase tracking-wider font-mono">Trend Konsumsi Daya</h2>
            <select className="bg-white border border-slate-300 text-[10px] text-slate-700 rounded px-2 py-1 outline-none focus:border-teal-500 font-mono transition-colors shadow-sm">
              <option>Hari Ini</option>
              <option>7 Hari Terakhir</option>
              <option>Bulan Ini</option>
            </select>
          </div>
          <div className="flex-1 flex items-end justify-between gap-2 h-48 mt-auto border-b border-slate-100 pb-2">
            {[40, 65, 45, 80, 55, 90, 70, 85, 60, 75, 50, 95].map((height, idx) => (
              <div key={idx} className="w-full flex flex-col items-center gap-2 group">
                <div
                  className="w-full bg-slate-200 hover:bg-teal-500 rounded-t-sm transition-colors relative"
                  style={{ height: `${height}%` }}
                >
                  <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-white border border-slate-200 text-slate-700 shadow-sm text-[10px] font-mono px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
                    {height}kW
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-between text-[10px] text-slate-500 font-mono mt-3">
            <span>00:00</span>
            <span>06:00</span>
            <span>12:00</span>
            <span>18:00</span>
            <span>23:59</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-5 rounded shadow-sm flex flex-col">
          <h2 className="text-xs font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-2 mb-4">
            Log Aktivitas Terbaru
          </h2>
          <div className="flex-1 overflow-x-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 bg-slate-50">
                  <th className="p-3 font-medium">Waktu</th>
                  <th className="p-3 font-medium">Mesin</th>
                  <th className="p-3 font-medium">Status</th>
                  <th className="p-3 font-medium text-right">Daya</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {recentLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 transition-colors">
                    <td className="p-3 text-slate-500">{log.time}</td>
                    <td className="p-3">{log.machine}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-1 rounded text-[9px] font-bold uppercase tracking-wider ${
                          log.status === "Normal"
                            ? "bg-teal-50 text-teal-700 border border-teal-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="p-3 text-right text-teal-600 font-semibold">{log.power}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="w-full mt-4 py-2 rounded border border-slate-200 text-[11px] font-bold text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-all uppercase tracking-wider font-mono">
            Lihat Semua Log
          </button>
        </div>
      </div>
    </div>
  );
}
