"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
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

const GUIDE_STORAGE_KEY = "ai-guide-gc-101";

const CSS = `
.gc { --ink: #1e293b; --box: #ffffff; --live: #0f766e; }
.gc .border.shadow-sm.rounded { border-top: 3px solid #475569; border-radius: 2px; }
.gc .flow { stroke-dasharray: 9 7; animation: gc-dash 1.1s linear infinite; }
@keyframes gc-dash { to { stroke-dashoffset: -16; } }
.gc.paused .flow { animation-play-state: paused; }
.gc[data-theme=dark] { --ink: #e2e8f0; --box: #131c2e; --live: #2dd4bf; color-scheme: dark; background-color: #0a0f1a; color: #e2e8f0; }
.gc[data-theme=dark] .bg-white { background-color: #131c2e; }
.gc[data-theme=dark] .bg-slate-50, .gc[data-theme=dark] .hover\\:bg-slate-50:hover, .gc[data-theme=dark] .hover\\:bg-slate-100:hover { background-color: #0f1726; }
.gc[data-theme=dark] .bg-slate-200 { background-color: #334155; }
.gc[data-theme=dark] .text-slate-800, .gc[data-theme=dark] .text-slate-700, .gc[data-theme=dark] .hover\\:text-slate-700:hover { color: #e2e8f0; }
.gc[data-theme=dark] .text-slate-500, .gc[data-theme=dark] .text-slate-400 { color: #94a3b8; }
.gc[data-theme=dark] .text-teal-700, .gc[data-theme=dark] .text-teal-600 { color: #2dd4bf; }
.gc[data-theme=dark] .border-slate-100, .gc[data-theme=dark] .border-slate-200, .gc[data-theme=dark] .border-slate-300, .gc[data-theme=dark] .divide-slate-100 > * { border-color: #27344d; }
.gc[data-theme=dark] .bg-teal-50 { background-color: #0d2f2c; }
.gc[data-theme=dark] .bg-amber-50 { background-color: #33270d; }
.gc[data-theme=dark] .text-amber-700 { color: #fcd34d; }
.gc[data-theme=dark] .border-teal-200 { border-color: #1c5f58; }
.gc[data-theme=dark] .border-amber-200 { border-color: #6b5316; }
.gc[data-theme=dark] .bg-emerald-50 { background-color: #0f3326; }
.gc[data-theme=dark] .text-emerald-700 { color: #6ee7b7; }
.gc[data-theme=dark] .border-emerald-300 { border-color: #1f6b4d; }
`;

/* ------------------------------ Types & Constants ------------------------------ */
type GasComponent = {
  id: string;
  name: string;
  rt: number;
  sigma: number;
  baseMol: number;
  mol: number;
  color: string;
  warnMax?: number;
};

type GcMetrics = {
  carrierFlow: number;
  ovenTemp: number;
  colPress: number;
  sampleFlow: number;
  detectorMv: number;
  ghvBtu: number;
  cycleSec: number;
  components: GasComponent[];
  updatedAt: string;
};

type AiPanelData = {
  open: boolean;
  loading: boolean;
  reply: string;
  error: string;
  expanded: boolean;
  onToggleExpand: () => void;
  onRefresh: () => void;
  onClose: () => void;
};

const BASE_COMPONENTS: Omit<GasComponent, "mol">[] = [
  { id: "N2", name: "Nitrogen", rt: 1.15, sigma: 0.14, baseMol: 1.85, color: "#64748b", warnMax: 4.0 },
  { id: "CH4", name: "Methane", rt: 2.05, sigma: 0.21, baseMol: 88.4, color: "#0d9488" },
  { id: "CO2", name: "Carbon Dioxide", rt: 3.1, sigma: 0.17, baseMol: 1.45, color: "#f59e0b", warnMax: 2.5 },
  { id: "C2H6", name: "Ethane", rt: 4.25, sigma: 0.19, baseMol: 5.1, color: "#0284c7" },
  { id: "C3H8", name: "Propane", rt: 5.65, sigma: 0.22, baseMol: 2.15, color: "#6366f1" },
  { id: "C4H10", name: "n-Butane", rt: 7.05, sigma: 0.25, baseMol: 1.05, color: "#ec4899" },
];

const buildInitialMetrics = (): GcMetrics => ({
  carrierFlow: 25.0,
  ovenTemp: 85.0,
  colPress: 32.4,
  sampleFlow: 60.2,
  detectorMv: 142.8,
  ghvBtu: 1038.5,
  cycleSec: 45,
  components: BASE_COMPONENTS.map((c) => ({ ...c, mol: c.baseMol })),
  updatedAt: new Date().toLocaleTimeString("id-ID"),
});

const buildChromatogram = (comps: GasComponent[]) => {
  const pts: { t: number; mv: number }[] = [];
  for (let t = 0; t <= 8.2; t += 0.1) {
    let signal = 1.2 + Math.sin(t * 2.3) * 0.15;
    for (const c of comps) {
      const amp = c.id === "CH4" ? 110 : c.mol * 8.5;
      signal += amp * Math.exp(-((t - c.rt) ** 2) / (2 * c.sigma ** 2));
    }
    pts.push({ t: Number(t.toFixed(1)), mv: Number(signal.toFixed(2)) });
  }
  return pts;
};

/* ------------------------------ Semantic AI Markdown ------------------------------ */
const getSemanticTone = (text: string, dark: boolean): string => {
  const lower = text.toLowerCase();
  const isBad = /🔴|\balarm\b|\bcrit\b|\bkritis\b|\berror\b|\bgagal\b|\bbahaya\b|\boverload\b|\bdrift\b|\bleak\b|\bbocor\b|\bmelebihi\b/.test(lower);
  const isWarn = /🟠|\bwarn\b|\bwarning\b|\bperlu perhatian\b|\bwaspada\b|\brisiko\b|\btinggi\b|\brendah\b|\bco2\b/.test(lower);
  const isGood = /🟢|\bnormal\b|\boptimal\b|\bstabil\b|\baman\b|\bok\b|\bbaik\b|\bvalid\b|\bsesuai batas\b|\btidak ada alarm\b/.test(lower);

  if (isBad && !/tidak ada[^.]*alarm|tidak ada[^.]*error|tidak ada[^.]*bocor/.test(lower)) {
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

const makeConcreteTex = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#cfd5dc";
  g.fillRect(0, 0, 512, 512);
  const img = g.getImageData(0, 0, 512, 512);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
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

/* ------------------------------ AR AI Summary Body ------------------------------ */
function GcAiSummaryBody({
  dark,
  metrics,
  ai,
  compact,
}: {
  dark: boolean;
  metrics: GcMetrics;
  ai: AiPanelData;
  compact?: boolean;
}) {
  const minorComps = useMemo(
    () => metrics.components.filter((c) => c.id !== "CH4"),
    [metrics.components]
  );
  const ch4 = metrics.components.find((c) => c.id === "CH4");
  const co2 = metrics.components.find((c) => c.id === "CO2");
  const co2Warn = (co2?.mol ?? 0) > (co2?.warnMax ?? 2.5);

  return (
    <div className={compact ? "space-y-2.5 text-[11px] leading-relaxed font-mono" : "grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs leading-relaxed font-mono"}>
      {/* Kolom Visual: KPI + Chart + Table */}
      <div className={compact ? "space-y-2.5" : "lg:col-span-5 space-y-4"}>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className={`rounded border px-2 py-1.5 ${dark ? "bg-slate-950/60 border-cyan-400/25" : "bg-white/80 border-teal-600/25"}`}>
            <p className="text-[9px] opacity-70">CH₄</p>
            <p className={compact ? "font-bold text-xs tabular-nums" : "font-bold text-base tabular-nums"}>{ch4?.mol.toFixed(1)}%</p>
          </div>
          <div className={`rounded border px-2 py-1.5 ${dark ? "bg-slate-950/60 border-cyan-400/25" : "bg-white/80 border-teal-600/25"}`}>
            <p className="text-[9px] opacity-70">OVEN</p>
            <p className={compact ? "font-bold text-xs tabular-nums" : "font-bold text-base tabular-nums"}>{metrics.ovenTemp.toFixed(1)}°C</p>
          </div>
          <div className={`rounded border px-2 py-1.5 ${dark ? "bg-slate-950/60 border-cyan-400/25" : "bg-white/80 border-teal-600/25"}`}>
            <p className="text-[9px] opacity-70">GHV</p>
            <p className={compact ? "font-bold text-xs tabular-nums" : "font-bold text-base tabular-nums"}>{metrics.ghvBtu.toFixed(0)}</p>
          </div>
        </div>

        <div className={`rounded border p-2.5 ${dark ? "bg-slate-950/60 border-cyan-400/20" : "bg-white/80 border-teal-600/20"}`}>
          <p className={`text-[10px] font-bold uppercase tracking-wider mb-1.5 ${dark ? "text-cyan-300" : "text-teal-700"}`}>
            Fraksi Minor Gas (mol%)
          </p>
          <div className={compact ? "w-full h-[80px]" : "w-full h-[180px]"}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={minorComps} margin={{ top: 6, right: 8, left: -22, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={dark ? "#164e63" : "#cbd5e1"} vertical={false} />
                <XAxis dataKey="id" stroke={dark ? "#67e8f9" : "#0f766e"} fontSize={compact ? 9 : 11} fontFamily="monospace" />
                <YAxis stroke={dark ? "#67e8f9" : "#0f766e"} fontSize={compact ? 9 : 11} fontFamily="monospace" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: dark ? "#050c18" : "#ffffff",
                    borderColor: dark ? "#155e75" : "#cbd5e1",
                    color: dark ? "#cffafe" : "#0f172a",
                    borderRadius: "4px",
                    fontSize: "10px",
                    fontFamily: "monospace",
                  }}
                  formatter={(val: any, _n: any, p: any) => [`${val}%`, p?.payload?.name || "Mol%"]}
                />
                <Bar dataKey="mol" radius={[2, 2, 0, 0]} maxBarSize={compact ? 28 : 48} isAnimationActive={false}>
                  {minorComps.map((entry) => (
                    <Cell key={entry.id} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={`overflow-x-auto rounded border ${dark ? "bg-slate-950/60 border-cyan-400/20" : "bg-white/80 border-teal-600/20"}`}>
          <table className={compact ? "w-full text-[10px] border-collapse" : "w-full text-xs border-collapse"}>
            <tbody>
              <tr className={`border-b ${dark ? "border-cyan-400/20 text-cyan-200/70" : "border-teal-600/15 text-slate-500"}`}>
                <th className="text-left px-2.5 py-1.5 font-semibold">Parameter</th>
                <th className="text-right px-2.5 py-1.5 font-semibold">Nilai</th>
                <th className="text-right px-2.5 py-1.5 font-semibold">Status</th>
              </tr>
              <tr className={`border-t ${dark ? "border-cyan-400/15" : "border-teal-600/10"}`}>
                <td className="px-2.5 py-1.5 font-bold">FC-101 He</td>
                <td className="px-2.5 py-1.5 text-right">{metrics.carrierFlow.toFixed(1)} mL/m</td>
                <td className={`px-2.5 py-1.5 text-right font-bold ${dark ? "text-emerald-400" : "text-emerald-700"}`}>OK</td>
              </tr>
              <tr className={`border-t ${dark ? "border-cyan-400/15" : "border-teal-600/10"}`}>
                <td className="px-2.5 py-1.5 font-bold">CO₂ Fraksi</td>
                <td className="px-2.5 py-1.5 text-right">{co2?.mol.toFixed(2)}%</td>
                <td className={`px-2.5 py-1.5 text-right font-bold ${co2Warn ? "text-amber-500" : dark ? "text-emerald-400" : "text-emerald-700"}`}>
                  {co2Warn ? "HIGH" : "OK"}
                </td>
              </tr>
              <tr className={`border-t ${dark ? "border-cyan-400/15" : "border-teal-600/10"}`}>
                <td className="px-2.5 py-1.5 font-bold">PT-101 Col</td>
                <td className="px-2.5 py-1.5 text-right">{metrics.colPress.toFixed(1)} psig</td>
                <td className={`px-2.5 py-1.5 text-right font-bold ${dark ? "text-emerald-400" : "text-emerald-700"}`}>OK</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Kolom Narasi AI */}
      <div className={compact ? `border-t pt-2 space-y-1.5 ${dark ? "border-cyan-400/25" : "border-teal-600/25"}` : `lg:col-span-7 border-t lg:border-t-0 lg:border-l pt-3 lg:pt-0 lg:pl-5 space-y-2.5 ${dark ? "border-cyan-400/25" : "border-slate-200"}`}>
        {!compact && (
          <p className={`text-[11px] font-bold uppercase tracking-wider ${dark ? "text-cyan-300" : "text-teal-700"}`}>
            Analisis & Rekomendasi AI · GC-101
          </p>
        )}
        {ai.loading && (
          <div className="space-y-2 animate-pulse" aria-live="polite">
            <div className={`h-3 rounded w-3/4 ${dark ? "bg-cyan-400/20" : "bg-teal-600/20"}`} />
            <div className={`h-3 rounded w-full ${dark ? "bg-cyan-400/20" : "bg-teal-600/20"}`} />
            <div className={`h-3 rounded w-4/5 ${dark ? "bg-cyan-400/20" : "bg-teal-600/20"}`} />
            <p className="text-[10px] opacity-70">Menganalisis spektrum GC-101...</p>
          </div>
        )}
        {!ai.loading && ai.error && (
          <div className="space-y-2">
            <p className={dark ? "text-rose-400 font-bold" : "text-rose-600 font-bold"}>{ai.error}</p>
            <button
              type="button"
              onClick={ai.onRefresh}
              className={`border rounded px-2.5 py-1 text-[10px] font-bold ${
                dark ? "border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/15" : "border-teal-600/40 text-teal-800 hover:bg-teal-600/10"
              }`}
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

/* ------------------------------ 3D Gas Chromatography Scene ------------------------------ */
const GC_ANCHOR: [number, number, number] = [0.6, 4.35, 0.0];
const GC_FLOOR: [number, number, number] = [0.6, 0.03, 0.0];

function GasChromatography3D({
  metrics,
  dark,
  running,
  ai,
  onClickGcTag,
  gcTagRef,
}: {
  metrics: GcMetrics;
  dark: boolean;
  running: boolean;
  ai: AiPanelData;
  onClickGcTag: () => void;
  gcTagRef: React.MutableRefObject<HTMLButtonElement | null>;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const tagRefs = useRef<(HTMLElement | null)[]>([]);
  const arCardRef = useRef<HTMLDivElement>(null);
  const arLineRef = useRef<SVGLineElement>(null);
  const arDotRef = useRef<SVGCircleElement>(null);
  const live = useRef({ metrics, dark, running, arOpen: ai.open && !ai.expanded });
  live.current = { metrics, dark, running, arOpen: ai.open && !ai.expanded };
  const resetRef = useRef<() => void>(() => {});

  const tags = [
    { id: "carrier", label: "FC-101 Carrier He", sub: `${metrics.carrierFlow.toFixed(1)} mL/m`, at: [-7.2, 4.8, -0.8], interactive: false },
    { id: "cond", label: "SCS-101 Sample", sub: `${metrics.sampleFlow.toFixed(1)} mL/m`, at: [-3.6, 3.6, 0.2], interactive: false },
    { id: "gc", label: "GC-101 Analyzer", sub: "Klik untuk AR AI", at: [0.6, 4.25, 0.0], interactive: true },
    { id: "det", label: "AT-101 TCD/FID", sub: `${metrics.detectorMv.toFixed(1)} mV`, at: [4.2, 3.6, 0.0], interactive: false },
    { id: "vent", label: "VENT-101", sub: "Safe Exhaust", at: [6.8, 5.2, 0.0], interactive: false },
  ];

  useEffect(() => {
    const host = hostRef.current!;
    const scene = new THREE.Scene();
    const bgColor = new THREE.Color("#e4eaf0");
    scene.background = bgColor;
    const fog = new THREE.Fog("#e4eaf0", 30, 80);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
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
    controls.maxPolarAngle = Math.PI / 2.06;
    controls.minDistance = 7;
    controls.maxDistance = 42;
    resetRef.current = () => {
      const d = Math.max(1, 1.65 / camera.aspect);
      camera.position.set(1.5 * d, 7.6 * d, 16.5 * d);
      controls.target.set(0.0, 2.2, 0.0);
    };

    const hemi = new THREE.HemisphereLight("#f8fafc", "#475569", 1.1);
    const sun = new THREE.DirectionalLight("#fff7ea", 2.2);
    sun.position.set(10, 20, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14 });
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.02;
    const fill = new THREE.DirectionalLight("#93c5fd", 0.55);
    fill.position.set(-12, 8, -10);
    scene.add(hemi, sun, fill);

    const std = (color: string, metalness = 0.45, roughness = 0.42, extra: THREE.MeshStandardMaterialParameters = {}) =>
      new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
    const paint = (color: string, roughness = 0.34, metalness = 0.25) =>
      new THREE.MeshPhysicalMaterial({ color, metalness, roughness, clearcoat: 0.5, clearcoatRoughness: 0.25 });

    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, shadow = true) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = shadow;
      scene.add(mesh);
      return mesh;
    };
    const rbox = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, r = 0.03) =>
      add(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w * 0.2, h * 0.2, d * 0.2)), m, x, y, z);
    const cyl = (r: number, h: number, m: THREE.Material, x: number, y: number, z: number, seg = 24) =>
      add(new THREE.CylinderGeometry(r, r, h, seg), m, x, y, z);
    const V = (p: number[]) => new THREE.Vector3(p[0], p[1], p[2]);
    const rod = (a: number[], b: number[], r: number, m: THREE.Material) => {
      const va = V(a), dir = V(b).sub(va);
      const mesh = add(new THREE.CylinderGeometry(r, r, dir.length(), 14), m, a[0], a[1], a[2]);
      mesh.position.addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      return mesh;
    };

    const floorTex = makeConcreteTex();
    const floorMat = std("#c7cfd8", 0, 0.92, { map: floorTex });
    add(new THREE.PlaneGeometry(80, 80), floorMat, 0, 0, 0).rotation.x = -Math.PI / 2;

    const grid = new THREE.GridHelper(48, 48, "#22d3ee", "#0e4a66");
    grid.position.y = 0.01;
    (grid.material as THREE.LineBasicMaterial).transparent = true;
    (grid.material as THREE.LineBasicMaterial).opacity = 0.22;
    grid.visible = false;
    scene.add(grid);

    const concrete = std("#94a3b8", 0.05, 0.92);
    const steel = std("#9aa5b1", 0.88, 0.28);
    const steelDark = std("#334155", 0.72, 0.42);
    const cabinet = paint("#e2e8f0", 0.36, 0.22);
    const tealPaint = paint("#0f766e", 0.35, 0.25);
    const brass = std("#c9a227", 0.86, 0.28);
    const yellow = paint("#eab308", 0.36, 0.16);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: "#e0f2fe",
      transparent: true,
      opacity: 0.22,
      roughness: 0.06,
      clearcoat: 1,
      depthWrite: false,
    });

    // Concrete skid pad
    rbox(16.2, 0.28, 5.2, concrete, -0.3, 0.14, 0, 0.04);
    rbox(16.26, 0.04, 0.08, yellow, -0.3, 0.29, 2.58, 0.01);
    rbox(16.26, 0.04, 0.08, yellow, -0.3, 0.29, -2.58, 0.01);

    // 1. Carrier Gas Cylinders (He & N2)
    const makeCylinder = (x: number, z: number, color: string) => {
      const m = paint(color, 0.32, 0.3);
      cyl(0.46, 3.0, m, x, 1.8, z, 28);
      add(new THREE.SphereGeometry(0.46, 28, 16), m, x, 3.3, z);
      cyl(0.11, 0.36, brass, x, 3.82, z, 14);
      const gBody = add(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 20), steelDark, x, 4.08, z + 0.16);
      gBody.rotation.x = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.13, 0.13, 0.09, 20), new THREE.MeshBasicMaterial({ color: "#f8fafc" }), x, 4.08, z + 0.17).rotation.x = Math.PI / 2;
    };
    makeCylinder(-7.2, -0.8, "#7c3aed");
    makeCylinder(-6.0, -0.8, "#1e293b");
    rbox(2.8, 0.14, 0.14, steelDark, -6.6, 2.4, -1.35, 0.02);

    // 2. Sample Conditioning System (SCS-101)
    rbox(0.2, 2.7, 0.2, steelDark, -3.6, 1.65, -0.8, 0.02);
    rbox(1.9, 2.3, 1.05, cabinet, -3.6, 2.0, 0.1, 0.04);
    rbox(1.92, 0.18, 1.08, tealPaint, -3.6, 3.12, 0.1, 0.02);
    cyl(0.18, 0.65, steel, -4.05, 1.9, 0.68, 20);
    cyl(0.18, 0.65, steel, -3.15, 1.9, 0.68, 20);
    rbox(0.55, 0.32, 0.06, new THREE.MeshBasicMaterial({ color: "#0f172a" }), -3.6, 2.65, 0.64, 0.01);

    // 3. Main Analyzer: GC-101 Oven & Column Assembly
    rbox(3.4, 3.55, 2.25, cabinet, 0.6, 2.05, 0, 0.06);
    rbox(3.42, 0.72, 2.27, steelDark, 0.6, 3.45, 0, 0.04);
    rbox(1.5, 0.42, 0.05, new THREE.MeshBasicMaterial({ color: "#0d9488" }), -0.1, 3.45, 1.14, 0.01);
    const ovenGlowMat = std("#7c2d12", 0.2, 0.75, { emissive: "#f97316", emissiveIntensity: 0.45 });
    rbox(2.35, 1.95, 0.08, ovenGlowMat, 0.6, 1.85, 0.55, 0.02);

    const coilMat = std("#d97706", 0.9, 0.25);
    const coilGroup = new THREE.Group();
    coilGroup.position.set(0.6, 1.85, 0.78);
    for (let i = 0; i < 6; i++) {
      const r = 0.58 + i * 0.055;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.022, 10, 48), coilMat);
      ring.position.z = (i - 2.5) * 0.04;
      coilGroup.add(ring);
    }
    scene.add(coilGroup);

    add(new THREE.BoxGeometry(2.55, 2.15, 0.06), glassMat, 0.6, 1.85, 1.12, false);
    cyl(0.28, 0.2, brass, -1.25, 2.25, 0.35, 16).rotation.z = Math.PI / 2;
    const valveKnob = add(new THREE.CylinderGeometry(0.14, 0.14, 0.16, 12), tealPaint, -1.38, 2.25, 0.35);
    valveKnob.rotation.z = Math.PI / 2;

    // 4. TCD / FID Detector Assembly (AT-101)
    rbox(1.55, 2.5, 1.5, cabinet, 4.2, 1.55, 0, 0.05);
    rbox(1.57, 0.22, 1.52, tealPaint, 4.2, 2.72, 0, 0.02);
    cyl(0.26, 0.72, steel, 4.2, 3.16, 0, 22);
    const detLed = new THREE.MeshBasicMaterial({ color: "#22c55e" });
    cyl(0.08, 0.06, detLed, 4.7, 2.25, 0.77, 14).rotation.x = Math.PI / 2;

    // 5. Vent / Exhaust Stack
    cyl(0.18, 4.8, steelDark, 6.8, 2.65, 0, 20);
    cyl(0.32, 0.12, steel, 6.8, 5.1, 0, 20);
    rod([6.8, 2.65, 0], [6.8, 5.1, 0], 0.14, steelDark);

    // 6. Stainless Steel Tubing + Animated Flow Particles
    const routes: { pts: number[][]; color: string; speed: number }[] = [
      { pts: [[-7.2, 3.9, -0.8], [-7.2, 4.45, -0.8], [-1.35, 4.45, -0.8], [-1.35, 2.4, 0.2]], color: "#a855f7", speed: 0.42 },
      { pts: [[-5.0, 1.0, 1.6], [-4.1, 1.0, 1.6], [-4.1, 1.0, 0.2], [-3.6, 1.0, 0.2]], color: "#14b8a6", speed: 0.38 },
      { pts: [[-2.65, 2.25, 0.2], [-1.38, 2.25, 0.35]], color: "#14b8a6", speed: 0.46 },
      { pts: [[2.3, 2.15, 0.0], [3.42, 2.15, 0.0]], color: "#f97316", speed: 0.52 },
      { pts: [[4.98, 2.15, 0.0], [6.65, 2.15, 0.0], [6.65, 4.9, 0.0]], color: "#94a3b8", speed: 0.35 },
    ];

    const dotGeo = new THREE.SphereGeometry(0.085, 10, 8);
    const streams = routes.map((r) => {
      const path = new THREE.CurvePath<THREE.Vector3>();
      r.pts.slice(1).forEach((b, i) => {
        const a = r.pts[i];
        path.add(new THREE.LineCurve3(V(a), V(b)));
        rod(a, b, 0.05, steel);
        if (i < r.pts.length - 2) add(new THREE.SphereGeometry(0.052, 12, 10), steel, b[0], b[1], b[2]);
      });
      const dotMat = new THREE.MeshBasicMaterial({ color: r.color });
      const dots = Array.from({ length: 5 }, () => add(dotGeo, dotMat, r.pts[0][0], r.pts[0][1], r.pts[0][2], false));
      return { path, dots, speed: r.speed, phase: 0 };
    });

    // AR Hologram Anchor on GC-101
    const arGroup = new THREE.Group();
    arGroup.visible = false;
    scene.add(arGroup);

    const arScanRing = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 1.98, 52),
      new THREE.MeshBasicMaterial({ color: "#22d3ee", transparent: true, opacity: 0.8, side: THREE.DoubleSide })
    );
    arScanRing.rotation.x = -Math.PI / 2;
    arGroup.add(arScanRing);

    const arInnerRing = new THREE.Mesh(
      new THREE.RingGeometry(1.2, 1.32, 48),
      new THREE.MeshBasicMaterial({ color: "#2dd4bf", transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    arInnerRing.rotation.x = -Math.PI / 2;
    arGroup.add(arInnerRing);

    const arBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 1, 12),
      new THREE.MeshBasicMaterial({ color: "#22d3ee", transparent: true, opacity: 0.35, depthWrite: false })
    );
    arGroup.add(arBeam);

    const arOrb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshBasicMaterial({ color: "#22d3ee", wireframe: true })
    );
    arGroup.add(arOrb);

    const arOrbCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 14, 14),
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
    let t = 0;
    let appliedDark: boolean | null = null;

    renderer.setAnimationLoop(() => {
      const { metrics: m, dark: isDark, running: on, arOpen } = live.current;
      const dt = Math.min(clock.getDelta(), 0.05);
      const move = on && !still ? dt : 0;
      t += move;

      if (appliedDark !== isDark) {
        appliedDark = isDark;
        const hex = isDark ? "#07101f" : "#e4eaf0";
        bgColor.set(hex);
        fog.color.set(hex);
        floorMat.color.set(isDark ? "#131d30" : "#c7cfd8");
        floorMat.roughness = isDark ? 0.55 : 0.92;
        concrete.color.set(isDark ? "#1e293b" : "#94a3b8");
        grid.visible = isDark;
        hemi.intensity = isDark ? 0.65 : 1.1;
        sun.intensity = isDark ? 1.4 : 2.2;
      }

      ovenGlowMat.emissiveIntensity = 0.28 + 0.38 * clamp((m.ovenTemp - 40) / 80, 0, 1);
      valveKnob.rotation.x += move * 0.6;

      streams.forEach((s) => {
        s.phase += move * s.speed * (m.carrierFlow / 25);
        s.dots.forEach((d, i) => s.path.getPointAt((s.phase + i / s.dots.length) % 1, d.position));
      });

      arGroup.visible = arOpen;
      if (arOpen) {
        const [ax, ay, az] = GC_ANCHOR;
        const [fx, fy, fz] = GC_FLOOR;
        const orbY = ay + 0.32 + Math.sin(t * 2.4) * 0.1;
        arScanRing.position.set(fx, fy, fz);
        arScanRing.scale.setScalar(1 + 0.06 * Math.sin(t * 3.5));
        arInnerRing.position.set(fx, fy + 0.01, fz);
        arInnerRing.rotation.z = t * 0.9;
        arBeam.position.set(fx, (fy + orbY) / 2, fz);
        arBeam.scale.set(1, Math.max(0.2, orbY - fy), 1);
        arOrb.position.set(ax, orbY, az);
        arOrb.rotation.y = t * 1.4;
        arOrb.rotation.x = t * 0.7;
        arOrbCore.position.set(ax, orbY, az);
      }

      controls.update();
      renderer.render(scene, camera);

      const cw = host.clientWidth;
      const ch = host.clientHeight;

      tagRefs.current.forEach((el) => {
        if (!el) return;
        const p = V(el.dataset.at!.split(",").map(Number)).project(camera);
        el.style.left = `${(p.x + 1) * 50}%`;
        el.style.top = `${(1 - p.y) * 50}%`;
      });

      if (arOpen && arCardRef.current && cw > 0 && ch > 0) {
        tmpV.set(GC_ANCHOR[0], GC_ANCHOR[1] + 0.32, GC_ANCHOR[2]).project(camera);
        const axPx = clamp((tmpV.x + 1) * 0.5 * cw, 24, cw - 24);
        const ayPx = clamp((1 - tmpV.y) * 0.5 * ch, 24, ch - 24);

        const cardW = arCardRef.current.offsetWidth || 320;
        const cardH = arCardRef.current.offsetHeight || 290;
        const preferRight = axPx < cw * 0.55;
        const cardX = clamp(preferRight ? axPx + 46 : axPx - cardW - 46, 12, Math.max(12, cw - cardW - 12));
        const cardY = clamp(ayPx - cardH * 0.35, 12, Math.max(12, ch - cardH - 12));

        const tiltY = clamp(((cw * 0.5 - (cardX + cardW * 0.5)) / cw) * 10, -7, 7);
        const tiltX = clamp((((cardY + cardH * 0.5) - ch * 0.5) / ch) * 6, -4, 4);

        arCardRef.current.style.transform = `translate3d(${cardX.toFixed(1)}px, ${cardY.toFixed(1)}px, 0) perspective(1100px) rotateY(${tiltY.toFixed(2)}deg) rotateX(${tiltX.toFixed(2)}deg)`;

        if (arLineRef.current && arDotRef.current) {
          const lineEndX = preferRight ? cardX : cardX + cardW;
          arLineRef.current.setAttribute("x1", String(axPx));
          arLineRef.current.setAttribute("y1", String(ayPx));
          arLineRef.current.setAttribute("x2", String(lineEndX));
          arLineRef.current.setAttribute("y2", String(cardY + 26));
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

  const showFloatingAr = ai.open && !ai.expanded;

  return (
    <div className="relative h-[540px] overflow-hidden">
      <div ref={hostRef} className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing" />

      {tags.map((t, i) =>
        t.interactive ? (
          <button
            key={t.id}
            type="button"
            data-at={t.at.join(",")}
            ref={(el) => {
              tagRefs.current[i] = el;
              gcTagRef.current = el;
            }}
            onClick={onClickGcTag}
            className={`absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap px-2.5 py-1 text-[10px] font-bold font-mono border rounded shadow-md transition-all cursor-pointer z-[5] ${
              ai.open
                ? "bg-cyan-500 text-slate-950 border-cyan-300 ring-2 ring-cyan-300/60"
                : "bg-teal-700 text-white border-teal-500 hover:bg-teal-600"
            }`}
          >
            <span className="block">{t.label}</span>
            <span className="block text-[9px] font-normal opacity-90">{ai.open ? "AR Active" : t.sub}</span>
          </button>
        ) : (
          <div
            key={t.id}
            data-at={t.at.join(",")}
            ref={(el) => { tagRefs.current[i] = el; }}
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none whitespace-nowrap px-1.5 py-0.5 text-[10px] font-bold font-mono border rounded bg-white/95 text-slate-700 border-slate-300 shadow-sm"
          >
            <span className="block">{t.label}</span>
            <span className="block text-[9px] font-normal text-slate-500">{t.sub}</span>
          </div>
        )
      )}

      {showFloatingAr && (
        <svg className="absolute inset-0 w-full h-full pointer-events-none z-20">
          <line
            ref={arLineRef}
            stroke={dark ? "#22d3ee" : "#0d9488"}
            strokeWidth="1.5"
            strokeDasharray="5 4"
            opacity="0.92"
          />
          <circle ref={arDotRef} r="5" fill={dark ? "#22d3ee" : "#0d9488"} stroke="#ffffff" strokeWidth="1.5" />
        </svg>
      )}

      {showFloatingAr && (
        <div
          ref={arCardRef}
          style={{ willChange: "transform" }}
          className={`absolute top-0 left-0 z-30 w-[min(335px,88vw)] max-h-[465px] flex flex-col rounded-lg border backdrop-blur-md transition-colors ${
            dark
              ? "bg-[#061224]/84 border-cyan-400/60 text-cyan-50 shadow-[0_0_28px_rgba(34,211,238,0.28)]"
              : "bg-white/90 border-teal-600/50 text-slate-800 shadow-[0_14px_38px_-10px_rgba(13,148,136,0.38)]"
          }`}
        >
          <span className={`pointer-events-none absolute -top-0.5 -left-0.5 w-3 h-3 border-t-2 border-l-2 ${dark ? "border-cyan-300" : "border-teal-600"}`} />
          <span className={`pointer-events-none absolute -top-0.5 -right-0.5 w-3 h-3 border-t-2 border-r-2 ${dark ? "border-cyan-300" : "border-teal-600"}`} />
          <span className={`pointer-events-none absolute -bottom-0.5 -left-0.5 w-3 h-3 border-b-2 border-l-2 ${dark ? "border-cyan-300" : "border-teal-600"}`} />
          <span className={`pointer-events-none absolute -bottom-0.5 -right-0.5 w-3 h-3 border-b-2 border-r-2 ${dark ? "border-cyan-300" : "border-teal-600"}`} />

          <div className={`px-3 py-2 border-b flex items-center justify-between gap-2 ${dark ? "border-cyan-400/30" : "border-teal-600/25"}`}>
            <div className="min-w-0">
              <p className={`text-[9px] font-bold uppercase tracking-[0.16em] font-mono ${dark ? "text-cyan-300" : "text-teal-700"}`}>
                AR · AI Summary GC-101
              </p>
              <p className="text-[10px] font-mono truncate opacity-80">Anchor: Gas Chromatograph</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={ai.onToggleExpand}
                title="Pop up full wide"
                aria-label="Perbesar ke Full Wide"
                className={`px-1.5 h-6 rounded border text-[9px] font-bold font-mono flex items-center justify-center ${
                  dark ? "border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/20" : "border-teal-600/40 text-teal-800 hover:bg-teal-600/10"
                }`}
              >
                ⤢ Wide
              </button>
              <button
                type="button"
                onClick={ai.onRefresh}
                disabled={ai.loading}
                title="Muat ulang"
                className={`w-6 h-6 rounded border text-[11px] font-bold font-mono flex items-center justify-center disabled:opacity-40 ${
                  dark ? "border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/20" : "border-teal-600/40 text-teal-800 hover:bg-teal-600/10"
                }`}
              >
                ↻
              </button>
              <button
                type="button"
                onClick={ai.onClose}
                title="Tutup"
                className={`w-6 h-6 rounded border text-[10px] font-bold font-mono flex items-center justify-center ${
                  dark ? "border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/20" : "border-teal-600/40 text-teal-800 hover:bg-teal-600/10"
                }`}
              >
                ✕
              </button>
            </div>
          </div>

          <div className="p-2.5 overflow-y-auto">
            <GcAiSummaryBody dark={dark} metrics={metrics} ai={ai} compact />
          </div>
        </div>
      )}

      <button onClick={() => resetRef.current()} className={`${BTN} absolute bottom-3 right-3 z-10`}>
        Reset kamera
      </button>
    </div>
  );
}

/* ------------------------------ 2D Flow Diagram ------------------------------ */
function GcFlow2D({ metrics, onClickGcTag }: { metrics: GcMetrics; onClickGcTag: () => void }) {
  return (
    <div className="overflow-x-auto">
      <svg viewBox="0 0 920 340" className="w-full h-[540px] min-w-[700px]" fontFamily="ui-monospace, Menlo, monospace">
        <path d="M100 90 H320 V150" fill="none" stroke="#94a3b8" strokeWidth="6" />
        <path d="M100 90 H320 V150" fill="none" stroke="#a855f7" strokeWidth="3" className="flow" />
        <path d="M70 210 H320 V180" fill="none" stroke="#94a3b8" strokeWidth="6" />
        <path d="M70 210 H320 V180" fill="none" stroke="#14b8a6" strokeWidth="3" className="flow" />
        <path d="M350 165 H770 V80" fill="none" stroke="#94a3b8" strokeWidth="6" />
        <path d="M350 165 H770 V80" fill="none" stroke="#f97316" strokeWidth="3" className="flow" />

        <rect x="45" y="55" width="60" height="75" rx="12" fill="var(--box)" stroke="#7c3aed" strokeWidth="2.5" />
        <text x="75" y="90" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--ink)">He / N₂</text>
        <text x="75" y="108" textAnchor="middle" fontSize="9" fill="#7c3aed">{metrics.carrierFlow.toFixed(1)} mL/m</text>

        <rect x="145" y="182" width="120" height="58" rx="4" fill="var(--box)" stroke="var(--live)" strokeWidth="2.5" />
        <text x="205" y="206" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--ink)">SCS-101</text>
        <text x="205" y="224" textAnchor="middle" fontSize="9" fill="var(--ink)">{metrics.sampleFlow.toFixed(1)} mL/m</text>

        <circle cx="335" cy="165" r="24" fill="var(--box)" stroke="#0f766e" strokeWidth="2.5" />
        <text x="335" y="169" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--ink)">6-PORT</text>
        <text x="335" y="208" textAnchor="middle" fontSize="9" fill="var(--ink)">Injection</text>

        <g onClick={onClickGcTag} className="cursor-pointer">
          <rect x="415" y="105" width="180" height="120" rx="6" fill="var(--box)" stroke="#0d9488" strokeWidth="3" />
          <text x="505" y="130" textAnchor="middle" fontSize="13" fontWeight="700" fill="#0d9488">GC-101 OVEN</text>
          <path d="M445 165 Q460 140 475 165 T505 165 T535 165 T565 165" fill="none" stroke="#f97316" strokeWidth="3" />
          <text x="505" y="196" textAnchor="middle" fontSize="10" fill="var(--ink)">{metrics.ovenTemp.toFixed(1)} °C · {metrics.colPress.toFixed(1)} psig</text>
          <text x="505" y="213" textAnchor="middle" fontSize="9" fontWeight="700" fill="#0d9488">[Klik untuk AI Summary]</text>
        </g>

        <rect x="645" y="135" width="100" height="60" rx="4" fill="var(--box)" stroke="#475569" strokeWidth="2.5" />
        <text x="695" y="162" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--ink)">AT-101</text>
        <text x="695" y="178" textAnchor="middle" fontSize="9" fill="var(--ink)">{metrics.detectorMv.toFixed(1)} mV</text>

        <polygon points="755,80 785,80 770,50" fill="var(--box)" stroke="#475569" strokeWidth="2" />
        <text x="770" y="42" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--ink)">VENT</text>
      </svg>
    </div>
  );
}

/* ------------------------------ Main Page Component ------------------------------ */
export default function GasChromatographyPage() {
  const [view, setView] = useState<"3d" | "2d">("3d");
  const [dark, setDark] = useState(false);
  const [running, setRunning] = useState(true);
  const [mounted, setMounted] = useState(false);
  const [metrics, setMetrics] = useState<GcMetrics>(buildInitialMetrics);

  // AR AI Summary state
  const [aiOpen, setAiOpen] = useState(false);
  const [aiExpanded, setAiExpanded] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiReply, setAiReply] = useState("");
  const [aiError, setAiError] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  // First-load Guidance state (spotlight ke tag GC-101)
  const [guideStep, setGuideStep] = useState(-1); // -1: off, 0: click GC-101, 1: selesai/tip
  const [guideRect, setGuideRect] = useState<DOMRect | null>(null);
  const gcTagRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    try {
      const saved = localStorage.getItem("theme") ?? localStorage.getItem("hmi-theme");
      setDark(saved ? saved === "dark" : document.documentElement.classList.contains("dark"));
    } catch {}
    try {
      if (!localStorage.getItem(GUIDE_STORAGE_KEY)) setGuideStep(0);
    } catch {
      setGuideStep(0);
    }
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

  // Track posisi tombol GC-101 secara real-time saat guidance aktif
  useEffect(() => {
    if (guideStep !== 0 || view !== "3d") {
      setGuideRect(null);
      return;
    }
    const update = () => {
      const el = gcTagRef.current;
      if (!el) { setGuideRect(null); return; }
      const r = el.getBoundingClientRect();
      setGuideRect(r.width > 0 && r.height > 0 ? r : null);
    };
    update();
    const id = setInterval(update, 120);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      clearInterval(id);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [guideStep, view]);

  const finishGuide = useCallback(() => {
    setGuideStep(-1);
    setGuideRect(null);
    try { localStorage.setItem(GUIDE_STORAGE_KEY, "1"); } catch {}
  }, []);

  const replayGuide = () => {
    abortRef.current?.abort();
    setAiLoading(false);
    setAiOpen(false);
    setAiExpanded(false);
    setView("3d");
    setGuideStep(0);
  };

  const toggleTheme = () => {
    const mode = dark ? "light" : "dark";
    setDark(!dark);
    try {
      localStorage.setItem("hmi-theme", mode);
      localStorage.setItem("theme", mode);
    } catch {}
    window.dispatchEvent(new CustomEvent("themechange", { detail: { theme: mode } }));
  };

  const tick = useCallback(() => {
    setMetrics((prev) => {
      const jitter = (base: number, amp: number) => +(base + (Math.random() - 0.5) * amp).toFixed(2);
      const nextComps = prev.components.map((c) => {
        if (c.id === "CH4") return { ...c, mol: clamp(jitter(c.baseMol, 0.7), 85, 92) };
        if (c.id === "CO2") return { ...c, mol: clamp(jitter(c.baseMol, 0.35), 0.8, 3.1) };
        return { ...c, mol: clamp(jitter(c.baseMol, 0.25), 0.5, 8) };
      });
      const total = nextComps.reduce((a, c) => a + c.mol, 0);
      const norm = nextComps.map((c) => ({ ...c, mol: +((c.mol / total) * 100).toFixed(2) }));
      const ch4 = norm.find((c) => c.id === "CH4")?.mol ?? 88.4;
      const c2 = norm.find((c) => c.id === "C2H6")?.mol ?? 5.1;
      const c3 = norm.find((c) => c.id === "C3H8")?.mol ?? 2.1;
      return {
        carrierFlow: clamp(jitter(25.0, 0.4), 23.5, 26.5),
        ovenTemp: clamp(jitter(85.0, 0.6), 82, 88),
        colPress: clamp(jitter(32.4, 0.5), 30, 35),
        sampleFlow: clamp(jitter(60.2, 1.4), 55, 65),
        detectorMv: clamp(jitter(142.8, 6.0), 125, 165),
        ghvBtu: +(ch4 * 10.1 + c2 * 17.7 + c3 * 25.1 + 5).toFixed(1),
        cycleSec: (prev.cycleSec + 5) % 480,
        components: norm,
        updatedAt: new Date().toLocaleTimeString("id-ID"),
      };
    });
  }, []);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(tick, 2500);
    return () => clearInterval(id);
  }, [running, tick]);

  const chromatogram = useMemo(() => buildChromatogram(metrics.components), [metrics.components]);

  const runAiSummary = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setAiLoading(true);
    setAiError("");
    setAiReply("");
    try {
      const snapshot = [
        `Unit: Gas Chromatograph Analyzer GC-101 (mode ${view.toUpperCase()})`,
        `Carrier Flow (FC-101): ${metrics.carrierFlow.toFixed(1)} mL/min | Sample Flow: ${metrics.sampleFlow.toFixed(1)} mL/min`,
        `Oven Temp (TC-101): ${metrics.ovenTemp.toFixed(1)} °C | Column Pressure (PT-101): ${metrics.colPress.toFixed(1)} psig`,
        `Detector (AT-101): ${metrics.detectorMv.toFixed(1)} mV | GHV: ${metrics.ghvBtu.toFixed(1)} BTU/scf`,
        `Komposisi Gas: ${metrics.components.map((c) => `${c.id} ${c.mol.toFixed(2)}%`).join(", ")}`,
      ].join("\n");

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "appverse",
          mode: "summary",
          pageContext: {
            url: window.location.pathname,
            title: "Gas Chromatography Flow (GC-101)",
            content: snapshot,
            headings: ["Gas Chromatography Flow", "Kromatogram Live", "Komposisi Gas"],
            components: ["GasChromatography3D", "AR AI Summary GC-101", "Chromatogram Chart"],
            data: {
              tag: "GC-101",
              carrierFlow: metrics.carrierFlow,
              ovenTemp: metrics.ovenTemp,
              colPress: metrics.colPress,
              sampleFlow: metrics.sampleFlow,
              detectorMv: metrics.detectorMv,
              ghvBtu: metrics.ghvBtu,
              components: metrics.components.map((c) => ({ id: c.id, name: c.name, molPct: c.mol, rtMin: c.rt })),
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
  }, [metrics, view]);

  const handleToggleGcAi = () => {
    if (!aiOpen) {
      setAiOpen(true);
      if (guideStep === 0) setGuideStep(1);
      runAiSummary();
    } else {
      abortRef.current?.abort();
      setAiLoading(false);
      setAiOpen(false);
      setAiExpanded(false);
      if (guideStep >= 0) finishGuide();
    }
  };

  const closeAi = () => {
    abortRef.current?.abort();
    setAiLoading(false);
    setAiOpen(false);
    setAiExpanded(false);
    if (guideStep >= 0) finishGuide();
  };

  const aiPanel: AiPanelData = {
    open: aiOpen,
    loading: aiLoading,
    reply: aiReply,
    error: aiError,
    expanded: aiExpanded,
    onToggleExpand: () => setAiExpanded((p) => !p),
    onRefresh: runAiSummary,
    onClose: closeAi,
  };

  // Portal: Full-wide pop up (dari 3D AR maupun mode 2D)
  const modalPortal =
    mounted && aiOpen && (view === "2d" || aiExpanded)
      ? createPortal(
          <>
            <div
              className="fixed inset-0 z-[9990] bg-slate-950/55 backdrop-blur-[3px]"
              onClick={closeAi}
              aria-hidden="true"
            />
            <div
              className={`fixed z-[9995] ${
                aiExpanded
                  ? "inset-3 sm:inset-6"
                  : "top-16 right-3 left-3 sm:left-auto sm:w-[440px] max-h-[82vh]"
              } flex flex-col border rounded-lg shadow-2xl ${
                dark
                  ? "bg-[#07111f]/98 border-cyan-400/50 text-cyan-50 shadow-[0_0_40px_rgba(34,211,238,0.2)]"
                  : "bg-white border-slate-200 text-slate-800"
              }`}
            >
              <div className={`flex items-center justify-between gap-2 px-5 py-3 border-b ${dark ? "border-cyan-400/25" : "border-slate-200"}`}>
                <div>
                  <h3 className={`text-xs sm:text-sm font-bold uppercase tracking-wider font-mono ${dark ? "text-cyan-300" : "text-teal-700"}`}>
                    AI Summary · GC-101 Analyzer {aiExpanded ? "(Full Wide)" : ""}
                  </h3>
                  <p className="text-[10px] font-mono opacity-70">
                    Update terakhir: {metrics.updatedAt} · Oven {metrics.ovenTemp.toFixed(1)} °C · GHV {metrics.ghvBtu.toFixed(1)} BTU/scf
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {view === "3d" && (
                    <button
                      type="button"
                      onClick={() => setAiExpanded((p) => !p)}
                      className={`${BTN} !px-2.5 !py-1 ${
                        dark ? "!bg-cyan-400/15 !border-cyan-400/50 !text-cyan-200 hover:!bg-cyan-400/25" : ""
                      }`}
                    >
                      {aiExpanded ? "⤡ Mode AR" : "⤢ Full Wide"}
                    </button>
                  )}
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
                    onClick={closeAi}
                    className={`${BTN} !px-2.5 !py-1`}
                    title="Tutup"
                  >
                    ✕
                  </button>
                </div>
              </div>
              <div className="p-5 overflow-y-auto flex-1">
                <GcAiSummaryBody dark={dark} metrics={metrics} ai={aiPanel} compact={!aiExpanded} />
              </div>
            </div>
          </>,
          document.body
        )
      : null;

  // Portal: Guidance spotlight saat pertama kali load
  const guidePortal =
    mounted && guideStep >= 0
      ? createPortal(
          <>
            {guideStep === 0 && guideRect && (
              <div
                className="pointer-events-none fixed z-[9998] rounded-md transition-all duration-150"
                style={{
                  top: Math.max(4, guideRect.top - 7),
                  left: Math.max(4, guideRect.left - 7),
                  width: guideRect.width + 14,
                  height: guideRect.height + 14,
                  boxShadow: dark
                    ? "0 0 0 9999px rgba(2,6,23,0.72), 0 0 0 2px #22d3ee, 0 0 20px rgba(34,211,238,0.65)"
                    : "0 0 0 9999px rgba(2,6,23,0.58), 0 0 0 2px #0d9488, 0 0 18px rgba(13,148,136,0.55)",
                }}
              />
            )}
            <div
              role="dialog"
              aria-label="Panduan AI Summary GC-101"
              className={`fixed z-[9999] bottom-5 left-1/2 -translate-x-1/2 w-[min(92vw,400px)] border rounded-lg p-4 font-mono shadow-2xl ${
                dark
                  ? "bg-[#07111f] border-cyan-400/60 text-cyan-50 shadow-[0_0_28px_rgba(34,211,238,0.35)]"
                  : "bg-white border-teal-600 text-slate-800"
              }`}
            >
              <p className={`text-[10px] font-bold uppercase tracking-wider ${dark ? "text-cyan-300" : "text-teal-700"}`}>
                {guideStep === 0 ? "Panduan 1 dari 2 · Klik Tag GC-101" : "Panduan 2 dari 2 · Mode AR & Full Wide"}
              </p>
              <p className="text-xs mt-1.5 leading-relaxed">
                {guideStep === 0
                  ? "Klik tombol tag GC-101 Analyzer di dalam model 3D untuk membuka contoh AI Summary dalam tampilan Augmented Reality (AR)."
                  : "AI Summary AR kini menempel pada objek GC-101. Anda bisa mengklik tombol \"⤢ Wide\" untuk memperbesarnya ke pop-up full wide."}
              </p>
              <div className="flex items-center justify-between gap-3 mt-3">
                <button
                  type="button"
                  onClick={finishGuide}
                  className={`text-[10px] font-bold uppercase tracking-wider hover:underline ${dark ? "text-slate-400" : "text-slate-500"}`}
                >
                  Lewati panduan
                </button>
                {guideStep === 1 && (
                  <button
                    type="button"
                    onClick={finishGuide}
                    className={`px-3 py-1.5 rounded text-[11px] font-bold border ${
                      dark
                        ? "bg-cyan-400/20 border-cyan-400/60 text-cyan-100 hover:bg-cyan-400/30"
                        : "bg-teal-700 border-teal-700 text-white hover:bg-teal-800"
                    }`}
                  >
                    Mengerti
                  </button>
                )}
              </div>
            </div>
          </>,
          document.body
        )
      : null;

  return (
    <div
      data-theme={dark ? "dark" : "light"}
      className={`gc min-h-screen bg-slate-50 text-slate-900 font-sans antialiased p-4 md:p-6 flex flex-col gap-6 ${running ? "" : "paused"}`}
    >
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {modalPortal}
      {guidePortal}

      {/* HEADER (tanpa garis kuning hitam) */}
      <header className="bg-white border border-slate-200 rounded shadow-sm overflow-hidden">
        <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold tracking-wider text-slate-800 uppercase">
              Gas Chromatography <span className="text-teal-700">Flow (GC-101)</span>
            </h1>
            <p className="text-xs font-mono text-slate-500 mt-0.5">
              Klik tag <span className="font-bold text-teal-700">GC-101</span> pada model 3D untuk membuka Augmented Reality AI Summary · Update: {metrics.updatedAt}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(["3d", "2d"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setView(m)}
                aria-pressed={view === m}
                className={view === m ? "px-3 py-1.5 text-xs font-bold font-mono uppercase rounded bg-teal-700 text-white" : BTN}
              >
                {m === "3d" ? "Skid 3D" : "Flow 2D"}
              </button>
            ))}
            <button
              type="button"
              onClick={handleToggleGcAi}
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
              {view === "3d" ? (aiOpen ? "Tutup AR GC-101" : "AI Summary AR") : "AI Summary"}
            </button>
            <button
              type="button"
              onClick={replayGuide}
              title="Ulangi panduan"
              aria-label="Ulangi panduan"
              className={`${BTN} !px-2.5`}
            >
              ?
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
            <button type="button" onClick={tick} className={BTN}>Refresh</button>
            <button type="button" onClick={toggleTheme} className={BTN}>
              {dark ? "Tema terang" : "Tema gelap"}
            </button>
          </div>
        </div>
      </header>

      {/* 3D / 2D VIEW + COMPOSITION PANEL */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="bg-white border border-slate-200 rounded shadow-sm overflow-hidden min-w-0">
          {view === "3d" ? (
            <GasChromatography3D
              metrics={metrics}
              dark={dark}
              running={running}
              ai={aiPanel}
              onClickGcTag={handleToggleGcAi}
              gcTagRef={gcTagRef}
            />
          ) : (
            <GcFlow2D metrics={metrics} onClickGcTag={handleToggleGcAi} />
          )}
        </div>

        <aside className="bg-white border border-slate-200 rounded shadow-sm p-4 font-mono">
          <h2 className="text-xs font-bold text-teal-700 uppercase tracking-wider border-b border-slate-100 pb-2">
            Komposisi Gas (GC-101)
          </h2>
          <div className="my-3 p-3 rounded bg-[#06231f] text-[#5eead4] text-right">
            <p className="text-3xl font-bold tabular-nums">{metrics.ghvBtu.toFixed(1)}</p>
            <p className="text-[11px]">BTU/scf · Heating Value (GHV)</p>
          </div>
          <table className="w-full text-xs text-right tabular-nums">
            <thead className="text-slate-500">
              <tr>
                <th className="text-left py-1">Komponen</th>
                <th>RT (m)</th>
                <th>mol%</th>
              </tr>
            </thead>
            <tbody>
              {metrics.components.map((c) => {
                const warn = c.warnMax !== undefined && c.mol > c.warnMax;
                return (
                  <tr key={c.id} className="border-t border-slate-100">
                    <td className="text-left py-1.5 font-bold">
                      <span className="inline-block w-2.5 h-2.5 mr-1.5 rounded-sm" style={{ background: c.color }} />
                      {c.id}
                    </td>
                    <td className="text-slate-500">{c.rt.toFixed(2)}</td>
                    <td className={`font-bold ${warn ? "text-amber-600" : ""}`}>{c.mol.toFixed(2)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="mt-3 pt-2 border-t border-slate-100 flex justify-between text-[11px] text-slate-500">
            <span>Siklus analisis</span>
            <span className="font-bold text-slate-700">{metrics.cycleSec} / 480 s</span>
          </div>
        </aside>
      </div>

      {/* KPI GRID */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: "Carrier Flow (FC-101)", val: metrics.carrierFlow.toFixed(1), unit: "mL/min" },
          { label: "Sample Flow (SCS-101)", val: metrics.sampleFlow.toFixed(1), unit: "mL/min" },
          { label: "Oven Temp (TC-101)", val: metrics.ovenTemp.toFixed(1), unit: "°C" },
          { label: "Column Press (PT-101)", val: metrics.colPress.toFixed(1), unit: "psig" },
          { label: "Detector (AT-101)", val: metrics.detectorMv.toFixed(1), unit: "mV" },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-slate-200 p-4 rounded shadow-sm">
            <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">
              {k.label}
            </h3>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-800 font-mono">{k.val}</span>
              <span className="text-[10px] text-slate-500 font-mono">{k.unit}</span>
            </div>
          </div>
        ))}
      </div>

      {/* LIVE CHROMATOGRAM */}
      <div className="bg-white border border-slate-200 p-5 rounded shadow-sm">
        <div className="flex flex-wrap justify-between items-center gap-2 border-b border-slate-100 pb-2 mb-4">
          <h2 className="text-xs font-bold text-teal-700 uppercase tracking-wider font-mono">
            Live Chromatogram — TCD/FID Response vs Retention Time
          </h2>
          <span className="text-[10px] font-mono text-slate-500">Retention Window: 0.0 – 8.2 min</span>
        </div>
        <div className="w-full h-[240px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chromatogram} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="gcPeakGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={dark ? "#22d3ee" : "#0d9488"} stopOpacity={0.45} />
                  <stop offset="95%" stopColor={dark ? "#22d3ee" : "#0d9488"} stopOpacity={0.03} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={dark ? "#1f2e45" : "#e2e8f0"} />
              <XAxis
                dataKey="t"
                stroke={dark ? "#94a3b8" : "#64748b"}
                fontSize={10}
                fontFamily="monospace"
                tickFormatter={(v) => `${v}m`}
              />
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
                labelFormatter={(v) => `RT: ${v} min`}
                formatter={(val: any) => [`${val} mV`, "Signal"]}
              />
              <Area
                type="monotone"
                dataKey="mv"
                stroke={dark ? "#22d3ee" : "#0d9488"}
                strokeWidth={2}
                fill="url(#gcPeakGrad)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
