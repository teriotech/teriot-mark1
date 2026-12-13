"use client";

import React, { useState, useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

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
const BTN = "px-3 py-1.5 text-xs font-bold font-mono uppercase border border-slate-300 rounded bg-white text-slate-700";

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

/* ------------------------------ 3D gardu incoming ------------------------------ */
function Substation3D({ kw, load, dark }: { kw: number; load: number; dark: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const tags = useRef<(HTMLDivElement | null)[]>([]);
  const live = useRef({ kw, dark });
  live.current = { kw, dark };
  const resetRef = useRef<() => void>(() => {});
  const labels = [
    { text: "PLN 20 kV", warn: false, at: [-11, 6.4, 0] },
    { text: "Kubikel TM", warn: false, at: [-7, 3.6, 0] },
    { text: `Trafo ${TRAFO_KVA} kVA, ${load.toFixed(0)}%`, warn: false, at: [-2.5, 4.3, 0] },
    { text: `LVMDP ${kw.toFixed(2)} kW`, warn: false, at: [3.6, 3.8, 0] },
    ...FEEDERS.map((f, i) => ({ text: `${f.name} ${(kw * f.share).toFixed(2)} kW`, warn: f.warn, at: [10, 2.3, -4.5 + i * 3] })),
  ];

  useEffect(() => {
    const host = hostRef.current!;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    host.appendChild(renderer.domElement);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2.1;
    controls.minDistance = 8;
    controls.maxDistance = 70;
    resetRef.current = () => {
      const d = Math.max(1, 1.8 / camera.aspect);
      camera.position.set(3 * d, 13 * d, 23 * d);
      controls.target.set(0, 1.2, 0);
    };
    const hemi = new THREE.HemisphereLight("#ffffff", "#64748b", 1.7);
    const sun = new THREE.DirectionalLight("#ffffff", 1.8);
    sun.position.set(6, 18, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18 });
    scene.add(hemi, sun);

    const mat = (color: string, metalness = 0.35) => new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.5 });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    };
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) =>
      add(new THREE.BoxGeometry(w, h, d), m, x, y, z);
    const cyl = (r: number, h: number, m: THREE.Material, x: number, y: number, z: number) =>
      add(new THREE.CylinderGeometry(r, r, h, 20), m, x, y, z);

    const floorMat = mat("#d5dbe1", 0);
    add(new THREE.PlaneGeometry(90, 90), floorMat, 0, 0, 0).rotation.x = -Math.PI / 2;
    const concrete = mat("#94a3b8", 0), cabinet = mat("#cbd5e1"), dark3 = mat("#334155"), tank = mat("#64748b", 0.6);
    const yellow = mat("#facc15"), ceramic = mat("#92400e", 0.1), screen = new THREE.MeshBasicMaterial({ color: "#2dd4bf" });

    // Tiang PLN + isolator
    cyl(0.18, 6, concrete, -11, 3, 0);
    box(0.15, 0.15, 2.4, dark3, -11, 5.6, 0);
    [-1, 0, 1].forEach((z) => cyl(0.1, 0.35, ceramic, -11, 5.85, z));

    // Kubikel tegangan menengah
    [-8.2, -7, -5.8].forEach((x) => {
      box(1.15, 2.8, 1.5, cabinet, x, 1.55, 0);
      box(0.7, 0.45, 0.03, dark3, x, 2.45, 0.77);
      box(0.08, 0.5, 0.06, dark3, x + 0.35, 1.4, 0.77);
      box(0.5, 0.12, 0.03, yellow, x, 0.65, 0.77);
    });

    // Transformator: tangki, sirip radiator, bushing, konservator
    box(3, 0.3, 2.6, concrete, -2.5, 0.15, 0);
    box(2.1, 2.1, 1.4, tank, -2.5, 1.35, 0);
    for (let x = -3.4; x <= -1.6; x += 0.22) [-0.95, 0.95].forEach((z) => box(0.07, 1.7, 0.5, tank, x, 1.35, z));
    [-0.6, 0, 0.6].forEach((o) => {
      for (let i = 0; i < 4; i++) cyl(0.17 - (i % 2) * 0.06, 0.16, ceramic, -2.5 + o, 2.5 + i * 0.16, -0.3);
      cyl(0.1, 0.3, ceramic, -2.5 + o, 2.55, 0.4);
    });
    cyl(0.28, 1.8, tank, -2.5, 3.45, -0.75).rotation.z = Math.PI / 2;

    // Panel LVMDP dengan power meter, ACB, lampu fasa
    [1.8, 3, 4.2, 5.4].forEach((x, n) => {
      box(1.15, 2.9, 1.2, cabinet, x, 1.6, 0);
      box(1.17, 0.2, 1.22, dark3, x, 0.1, 0);
      if (n === 0) box(0.75, 0.5, 0.03, screen, x, 2.3, 0.62);
      else box(0.5, 0.7, 0.08, dark3, x, 1.6, 0.62);
      PHASES.forEach((p, i) => cyl(0.07, 0.05, mat(p.color), x - 0.25 + i * 0.25, 2.8, 0.62).rotation.x = Math.PI / 2);
    });

    // Mesin beban + lampu status
    FEEDERS.forEach((f, i) => {
      const z = -4.5 + i * 3;
      box(2.2, 1, 1.6, mat("#0f766e"), 10, 0.5, z);
      box(1, 0.7, 1.2, cabinet, 9.6, 1.35, z);
      cyl(0.35, 0.9, tank, 10.6, 1.35, z).rotation.x = Math.PI / 2;
      const lamp = new THREE.MeshBasicMaterial({ color: f.warn ? "#f59e0b" : "#22c55e" });
      cyl(0.12, 0.3, lamp, 9.3, 1.85, z);
    });

    // Pagar pengaman area trafo
    for (let x = -9.5; x <= 0.5; x += 1) cyl(0.05, 1.1, yellow, x, 0.55, 2.4);
    [0.6, 1.05].forEach((y) => box(10, 0.06, 0.06, yellow, -4.5, y, 2.4));

    // Kabel daya + partikel aliran
    const cable = mat("#1e293b", 0.2);
    const V = (p: number[]) => new THREE.Vector3(p[0], p[1], p[2]);
    const routes = [
      ...[-1, 0, 1].map((z) => [[-11, 6, z], [-8.2, 3.2, z * 0.3]]),
      [[-5.8, 2.9, 0], [-5.8, 3.2, 0], [-2.5, 3.2, -0.3], [-2.5, 2.9, -0.3]],
      [[-2.5, 2.7, 0.4], [-2.5, 3.6, 0.4], [1.8, 3.6, 0], [1.8, 3, 0]],
      ...FEEDERS.map((_, i) => [[5.4, 0.15, 0], [7.5, 0.15, 0], [7.5, 0.15, -4.5 + i * 3], [9, 0.15, -4.5 + i * 3]]),
    ];
    const dotMat = new THREE.MeshBasicMaterial({ color: "#22d3ee" });
    const dotGeo = new THREE.SphereGeometry(0.09, 8, 6);
    const streams = routes.map((pts) => {
      const path = new THREE.CurvePath<THREE.Vector3>();
      pts.slice(1).forEach((p, i) => {
        const line = new THREE.LineCurve3(V(pts[i]), V(p));
        path.add(line);
        add(new THREE.TubeGeometry(line, 1, 0.05, 8), cable, 0, 0, 0);
      });
      return { path, dots: Array.from({ length: 6 }, () => add(dotGeo, dotMat, 0, 0, 0)) };
    });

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
    let phase = 0;
    renderer.setAnimationLoop(() => {
      const { kw: power, dark: isDark } = live.current;
      const dt = Math.min(clock.getDelta(), 0.05);
      if (!still) phase += dt * power * 0.025;
      (scene.background as THREE.Color).set(isDark ? "#0b1220" : "#eef2f5");
      floorMat.color.set(isDark ? "#1b2536" : "#d5dbe1");
      hemi.intensity = isDark ? 0.9 : 1.7;
      streams.forEach((s) => s.dots.forEach((d, i) => s.path.getPointAt((phase + i / 6) % 1, d.position)));
      controls.update();
      renderer.render(scene, camera);
      tags.current.forEach((el) => {
        if (!el) return;
        const p = V(el.dataset.at!.split(",").map(Number)).project(camera);
        el.style.left = `${(p.x + 1) * 50}%`;
        el.style.top = `${(1 - p.y) * 50}%`;
      });
    });

    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div className="relative h-[520px] overflow-hidden">
      <div ref={hostRef} className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing" />
      {labels.map((l, i) => (
        <div key={i} data-at={l.at.join(",")} ref={(el) => { tags.current[i] = el; }}
          className={`absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none whitespace-nowrap px-1.5 py-0.5 text-[10px] font-bold font-mono border rounded ${l.warn ? "bg-amber-50 text-amber-700 border-amber-200" : "bg-white text-slate-700 border-slate-300"}`}>
          {l.text}
        </div>
      ))}
      <button onClick={() => resetRef.current()} className={`${BTN} absolute bottom-3 right-3`}>Reset kamera</button>
    </div>
  );
}

/* ------------------------------ 2D single line diagram ------------------------------ */
function SingleLine({ kw, load }: { kw: number; load: number }) {
  return (
    <div className="overflow-x-auto">
      <svg viewBox="0 0 800 520" className="w-full h-[520px] min-w-[640px]" fill="var(--box)" stroke="var(--ink)" strokeWidth="2" fontFamily="ui-monospace, Menlo, monospace">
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
  // State untuk simulasi data real-time (3 fasa)
  const [metrics, setMetrics] = useState({
    voltage: 220.5,
    current: 20.1,
    activePower: 13.03,
    powerFactor: 0.98,
    frequency: 50.01,
    totalEnergy: 12450.8,
    phases: [{ v: 220.5, i: 20.4 }, { v: 220.3, i: 19.8 }, { v: 220.7, i: 20.1 }],
  });

  useEffect(() => {
    try { setDark(localStorage.getItem("hmi-theme") === "dark"); } catch {}
  }, []);
  const toggleTheme = () => {
    setDark(!dark);
    try { localStorage.setItem("hmi-theme", dark ? "light" : "dark"); } catch {}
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

  // Data dummy untuk tabel log
  const recentLogs = [
    { id: 1, time: "10:45:22", machine: "Machine Press A", status: "Normal", power: "3.35 kW" },
    { id: 2, time: "10:40:15", machine: "Machine Injection B", status: "Warning", power: "4.12 kW" },
    { id: 3, time: "10:35:01", machine: "Machine Mold C", status: "Normal", power: "2.80 kW" },
    { id: 4, time: "10:30:55", machine: "Machine Role D", status: "Normal", power: "3.10 kW" },
  ];

  return (
    <div data-theme={dark ? "dark" : "light"} className="pm min-h-screen bg-slate-50 text-slate-900 font-sans antialiased selection:bg-teal-500/20 p-4 md:p-6 flex flex-col gap-6 animate-in fade-in duration-500">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />

      {/* HEADER SECTION */}
      <header className="bg-white border border-slate-200 rounded shadow-sm overflow-hidden">
        <div className="h-2 hazard" />
        <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold tracking-wider text-slate-800 uppercase">
              Power Incoming <span className="text-teal-700">Pabrik</span>
            </h1>
            <p className="text-xs font-mono text-slate-500 mt-0.5">PLN 20 kV, trafo {TRAFO_KVA} kVA, LVMDP 400 V (data simulasi)</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["3d", "2d"] as const).map((m) => (
              <button key={m} onClick={() => setView(m)} aria-pressed={view === m}
                className={view === m ? "px-3 py-1.5 text-xs font-bold font-mono uppercase rounded bg-teal-700 text-white" : BTN}>
                {m === "3d" ? "Gardu 3D" : "Single line 2D"}
              </button>
            ))}
            <button onClick={toggleTheme} className={BTN}>{dark ? "Tema terang" : "Tema gelap"}</button>
          </div>
        </div>
      </header>

      {/* INCOMING VIEW + POWER METER */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="bg-white border border-slate-200 rounded shadow-sm overflow-hidden min-w-0">
          {view === "3d" ? <Substation3D kw={metrics.activePower} load={load} dark={dark} /> : <SingleLine kw={metrics.activePower} load={load} />}
        </div>
        <aside className="bg-white border border-slate-200 rounded shadow-sm p-4 font-mono">
          <h2 className="text-xs font-bold text-teal-700 uppercase tracking-wider border-b border-slate-100 pb-2">Power meter incoming</h2>
          <div className="my-3 p-3 rounded bg-[#06231f] text-[#5eead4] text-right">
            <p className="text-4xl font-bold tabular-nums">{metrics.activePower.toFixed(2)}</p>
            <p className="text-xs">kW total</p>
          </div>
          <table className="w-full text-xs text-right tabular-nums">
            <thead className="text-slate-500">
              <tr><th className="text-left py-1">Fasa</th><th>V (L-N)</th><th>A</th><th>kVA</th></tr>
            </thead>
            <tbody>
              {metrics.phases.map((p, i) => (
                <tr key={i} className="border-t border-slate-100">
                  <td className="text-left py-1.5 font-bold">
                    <span className="inline-block w-2.5 h-2.5 mr-1.5" style={{ background: PHASES[i].color }} />{PHASES[i].name}
                  </td>
                  <td>{p.v.toFixed(1)}</td><td>{p.i.toFixed(2)}</td><td>{((p.v * p.i) / 1000).toFixed(2)}</td>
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
              <div key={k} className="flex justify-between border-t border-slate-100 py-1.5"><dt className="text-slate-500">{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
          <div className="h-2 bg-slate-200"><div className={`h-full ${load > 80 ? "bg-amber-500" : "bg-teal-600"}`} style={{ width: `${Math.min(100, load)}%` }} /></div>
        </aside>
      </div>

      {/* KPI CARDS GRID */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {/* Card 1: Voltage */}
        <div className="bg-white border border-slate-200 p-4 rounded shadow-sm hover:border-teal-300 transition-colors">
          <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">Voltage (V)</h3>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-800 font-mono">{metrics.voltage}</span>
            <span className="text-[10px] text-slate-500 font-mono">V</span>
          </div>
        </div>

        {/* Card 2: Current */}
        <div className="bg-white border border-slate-200 p-4 rounded shadow-sm hover:border-teal-300 transition-colors">
          <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">Current (A)</h3>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-800 font-mono">{metrics.current}</span>
            <span className="text-[10px] text-slate-500 font-mono">A</span>
          </div>
        </div>

        {/* Card 3: Active Power */}
        <div className="bg-white border border-slate-200 p-4 rounded shadow-sm hover:border-teal-300 transition-colors">
          <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">Active Power</h3>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-teal-600 font-mono">{metrics.activePower}</span>
            <span className="text-[10px] text-slate-500 font-mono">kW</span>
          </div>
        </div>

        {/* Card 4: Power Factor */}
        <div className="bg-white border border-slate-200 p-4 rounded shadow-sm hover:border-teal-300 transition-colors">
          <h3 className="text-[11px] font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-1.5 mb-2">Power Factor</h3>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-800 font-mono">{metrics.powerFactor}</span>
            <span className="text-[10px] text-slate-500 font-mono">PF</span>
          </div>
        </div>

        {/* Card 5: Frequency */}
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
        
        {/* CHART SECTION (Mockup) */}
        <div className="lg:col-span-2 bg-white border border-slate-200 p-5 rounded shadow-sm flex flex-col">
          <div className="flex justify-between items-center border-b border-slate-100 pb-2 mb-4">
            <h2 className="text-xs font-bold text-teal-700 uppercase tracking-wider font-mono">Trend Konsumsi Daya</h2>
            <select className="bg-white border border-slate-300 text-[10px] text-slate-700 rounded px-2 py-1 outline-none focus:border-teal-500 font-mono transition-colors shadow-sm">
              <option>Hari Ini</option>
              <option>7 Hari Terakhir</option>
              <option>Bulan Ini</option>
            </select>
          </div>
          
          {/* Mockup Bar Chart menggunakan Flexbox */}
          <div className="flex-1 flex items-end justify-between gap-2 h-48 mt-auto border-b border-slate-100 pb-2">
            {[40, 65, 45, 80, 55, 90, 70, 85, 60, 75, 50, 95].map((height, idx) => (
              <div key={idx} className="w-full flex flex-col items-center gap-2 group">
                <div 
                  className="w-full bg-slate-200 hover:bg-teal-500 rounded-t-sm transition-colors relative"
                  style={{ height: `${height}%` }}
                >
                  {/* Tooltip on hover */}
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

        {/* RECENT LOGS TABLE */}
        <div className="bg-white border border-slate-200 p-5 rounded shadow-sm flex flex-col">
          <h2 className="text-xs font-bold text-teal-700 uppercase tracking-wider font-mono border-b border-slate-100 pb-2 mb-4">Log Aktivitas Terbaru</h2>
          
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
                      <span className={`px-2 py-1 rounded text-[9px] font-bold uppercase tracking-wider ${
                        log.status === "Normal" 
                          ? "bg-teal-50 text-teal-700 border border-teal-200" 
                          : "bg-amber-50 text-amber-700 border border-amber-200"
                      }`}>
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