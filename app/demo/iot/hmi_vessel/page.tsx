"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { RefreshCw, Download, RotateCcw, Compass, Pause, Play, X, Sun, Moon } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Barlow_Semi_Condensed } from 'next/font/google';

const font = Barlow_Semi_Condensed({ subsets: ['latin'], weight: ['400', '600', '700'] });
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold bg-[var(--btn)] text-[var(--ink)] border border-[var(--line)] rounded-sm hover:bg-[var(--btnh)] disabled:opacity-50';

interface IoTRecord {
  id: string | number;
  sensor_name: string;
  sensor_value: number | string;
  created_at: string;
}

type ViewMode = '2d' | '3d';

/* ------------------------------------------------------------------ */
/* SIMULASI SERVER                                                     */
/* Menggantikan fetch('/api/iot_esp'). Data disimpan di memori         */
/* (useRef), jadi otomatis RESET saat halaman di-refresh.              */
/* Tiap tick server menghasilkan 3 record: pressure, temperature, flow */
/* dengan pola random walk supaya nilainya bergerak halus & realistis. */
/* ------------------------------------------------------------------ */
const TICK_MS = 3000;
const MAX_RECORDS = 10000;

// Rentang instrumen (sama dengan skala 4-20 mA di diagram)
const RANGE = { pressure: 150, temperature: 100, flow: 1200 } as const;
const UNIT = { pressure: 'psi', temperature: '°C', flow: 'L/m' } as const;
type SensorKey = keyof typeof RANGE;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round1 = (v: number) => Math.round(v * 10) / 10;
const walk = (v: number, step: number, max: number) =>
  round1(clamp(v + (Math.random() - 0.5) * 2 * step, max * 0.05, max * 0.95));

function createFakeServer() {
  const records: IoTRecord[] = [];
  let seq = 0;
  let state: Record<SensorKey, number> = { pressure: 90, temperature: 60, flow: 700 };

  return {
    tick(at = Date.now()) {
      state = {
        pressure: walk(state.pressure, 4, RANGE.pressure),
        temperature: walk(state.temperature, 1.5, RANGE.temperature),
        flow: walk(state.flow, 35, RANGE.flow),
      };
      const created_at = new Date(at).toISOString();
      (Object.keys(state) as SensorKey[]).forEach((k) => {
        records.push({ id: ++seq, sensor_name: k, sensor_value: state[k], created_at });
      });
      if (records.length > MAX_RECORDS) records.splice(0, records.length - MAX_RECORDS);
    },
    fetchAll(): IoTRecord[] {
      return records.slice();
    },
    reset() {
      records.length = 0;
      seq = 0;
      state = { pressure: 90, temperature: 60, flow: 700 };
    },
  };
}

// Konversi nilai ke sinyal 4-20 mA: ((Value / MaxRange) * 16) + 4
const toMA = (value: number, maxRange: number) => (value === 0 ? 0 : (value / maxRange) * 16 + 4);
const calculateMA = (value: number, maxRange: number) => toMA(value, maxRange).toFixed(2);
const toPercent = (value: number, maxRange: number) =>
  Math.round(clamp((value / maxRange) * 100, 0, 100));

const pad = (n: number) => String(n).padStart(2, '0');
const stamp = (d: Date) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

const LIMIT: Record<SensorKey, { lo: number; hi: number }> = {
  pressure: { lo: 30, hi: 120 },
  temperature: { lo: 20, hi: 80 },
  flow: { lo: 240, hi: 960 },
};
const KEYS: SensorKey[] = ['pressure', 'temperature', 'flow'];
const INST = {
  pressure: { tag: 'PT-101', name: 'Tekanan' },
  temperature: { tag: 'TT-101', name: 'Temperatur' },
  flow: { tag: 'FT-101', name: 'Laju alir' },
};
type Values = Record<SensorKey, number>;
type Row = Values & { time: string };

const alarmOf = (k: SensorKey, v: number) => (v > LIMIT[k].hi ? 'HI' : v < LIMIT[k].lo ? 'LO' : null);
const levelOf = (v: Values) =>
  clamp((v.pressure / RANGE.pressure) * 0.65 + (v.flow / RANGE.flow) * 0.25, 0.15, 0.85);

/* ------------------------------ 3D (three.js) ------------------------------ */
function Vessel3D({ values, dark: isDark, onSelect }: { values: Values; dark: boolean; onSelect: (k: SensorKey) => void }) {
  const darkRef = useRef(isDark);
  darkRef.current = isDark;
  const hostRef = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<Partial<Record<SensorKey, HTMLButtonElement | null>>>({});
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const resetRef = useRef<() => void>(() => {});

  useEffect(() => {
    const host = hostRef.current!;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#b9c0c4');
    scene.fog = new THREE.Fog('#b9c0c4', 22, 45);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.minDistance = 7;
    controls.maxDistance = 22;
    controls.maxPolarAngle = Math.PI / 2.05;
    resetRef.current = () => {
      // jarak menyesuaikan layar sempit
      const far = camera.aspect < 1 ? 1.5 : 1;
      camera.position.set(5.5 * far, 5.2 * far, 10.5 * far);
      controls.target.set(0, 2.5, 0);
    };

    const hemi = new THREE.HemisphereLight('#ffffff', '#59636a', 1.6);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
    sun.position.set(6, 12, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
    scene.add(sun);

    const mat = (color: string, metalness = 0.55, roughness = 0.4) =>
      new THREE.MeshStandardMaterial({ color, metalness, roughness, side: THREE.DoubleSide });
    const steel = mat('#c3cacf');
    const dark = mat('#4a545b');
    const yellow = mat('#d9a404', 0.3, 0.5);
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    };
    const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
    const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material) => {
      const dir = b.clone().sub(a);
      const mesh = add(new THREE.CylinderGeometry(r, r, dir.length(), 20), m);
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(V(0, 1), dir.normalize());
      return mesh;
    };
    const ring = (y: number, r: number, t: number, m: THREE.Material) => {
      add(new THREE.TorusGeometry(r, t, 10, 64), m, 0, y).rotation.x = Math.PI / 2;
    };

    // Lantai beton, grid, pondasi
    const floorMat = mat('#9aa1a5', 0, 0.95);
    add(new THREE.PlaneGeometry(40, 40), floorMat).rotation.x = -Math.PI / 2;
    const grid = new THREE.GridHelper(40, 40, '#ffffff', '#ffffff');
    grid.position.y = 0.01;
    scene.add(grid);
    add(new THREE.BoxGeometry(4.2, 0.25, 4.2), mat('#7f878c', 0, 0.9), 0, 0.125);

    // Vessel: shell dengan jendela potong 100 derajat di sisi depan
    const R = 1.4, BOT = 1.3, H = 3.2;
    const cut = (100 * Math.PI) / 180;
    add(new THREE.CylinderGeometry(R, R, H, 64, 1, true, cut / 2, Math.PI * 2 - cut), steel, 0, BOT + H / 2);
    const glass = new THREE.MeshPhysicalMaterial({
      color: '#dff1ff', transparent: true, opacity: 0.16, roughness: 0.05, depthWrite: false,
    });
    add(new THREE.CylinderGeometry(R, R, H, 24, 1, true, -cut / 2, cut), glass, 0, BOT + H / 2).castShadow = false;
    const head = new THREE.SphereGeometry(R, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2);
    add(head, steel, 0, BOT + H).scale.y = 0.45;
    const bottom = add(head, steel, 0, BOT);
    bottom.scale.y = 0.45;
    bottom.rotation.x = Math.PI;
    [BOT, BOT + H / 2, BOT + H].forEach((y) => ring(y, R + 0.02, 0.055, dark));
    [45, 135, 225, 315].forEach((deg) => {
      const a = (deg * Math.PI) / 180;
      rod(V(Math.cos(a) * 1.5, 0.2, Math.sin(a) * 1.5), V(Math.cos(a) * 1.3, BOT + 0.2, Math.sin(a) * 1.3), 0.11, dark);
    });
    // Platform, handrail, tangga
    const top = BOT + H - 0.15;
    ring(top, R + 0.3, 0.06, dark);
    ring(top + 0.6, R + 0.45, 0.03, yellow);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const x = Math.cos(a) * (R + 0.45), z = Math.sin(a) * (R + 0.45);
      rod(V(x, top, z), V(x, top + 0.6, z), 0.025, yellow);
    }
    [-0.28, 0.28].forEach((x) => rod(V(x, 0.2, -R - 0.5), V(x, top + 0.6, -R - 0.5), 0.035, yellow));
    for (let y = 0.5; y < top; y += 0.32) rod(V(-0.28, y, -R - 0.5), V(0.28, y, -R - 0.5), 0.022, yellow);

    const liquidMat = new THREE.MeshStandardMaterial({ color: '#2f8fc4', transparent: true, opacity: 0.82, roughness: 0.2 });
    const liquid = add(new THREE.CylinderGeometry(R - 0.07, R - 0.07, 1, 64), liquidMat);

    // Perpipaan + flange + partikel aliran
    const pipeMat = mat('#8d989f', 0.7, 0.3);
    const paths = [
      [V(-6, 2.6), V(-R, 2.6)],
      [V(R, 1.7), V(3, 1.7), V(3, 0.7), V(6, 0.7)],
      [V(0, BOT + H + 0.6), V(0, 6), V(4, 6)],
    ].map((pts) => {
      const curve = new THREE.CurvePath<THREE.Vector3>();
      pts.slice(1).forEach((b, i) => {
        rod(pts[i], b, 0.17, pipeMat);
        add(new THREE.SphereGeometry(0.17, 20, 16), pipeMat, b.x, b.y, b.z);
        curve.add(new THREE.LineCurve3(pts[i], b));
      });
      return curve;
    });
    [-R - 0.15, -4.3, -3.3].forEach((x) => rod(V(x - 0.06, 2.6), V(x + 0.06, 2.6), 0.29, dark));
    rod(V(R + 0.1, 1.7), V(R + 0.22, 1.7), 0.29, dark);
    [-5, 5].forEach((x) => rod(V(x, 0), V(x, x < 0 ? 2.45 : 0.55), 0.08, dark));
    const dotMat = new THREE.MeshBasicMaterial({ color: '#35d0ff', depthTest: false });
    const dots = paths.flatMap((path) =>
      Array.from({ length: 9 }, (_, i) => ({ path, off: i / 9, mesh: add(new THREE.SphereGeometry(0.06, 10, 8), dotMat) }))
    );

    // Control valve CV-101 dengan aktuator diafragma
    [-1, 1].forEach((s) => {
      add(new THREE.ConeGeometry(0.34, 0.42, 24), dark, -2.5 + s * 0.21, 2.6).rotation.z = (s * Math.PI) / 2;
    });
    rod(V(-2.5, 2.6), V(-2.5, 3.35), 0.06, steel);
    add(new THREE.SphereGeometry(0.4, 32, 16), mat('#b3362d'), -2.5, 3.4).scale.y = 0.55;

    // Transmitter + lampu alarm
    const spots: Record<SensorKey, [THREE.Vector3, THREE.Vector3]> = {
      flow: [V(-3.8, 2.6), V(-3.8, 3.6)],
      pressure: [V(-0.8, BOT + H + 0.4), V(-1.1, 5.9)],
      temperature: [V(R, 3.5), V(2.4, 3.8)],
    };
    const lamps = {} as Record<SensorKey, THREE.MeshStandardMaterial>;
    KEYS.forEach((k) => {
      const [from, at] = spots[k];
      rod(from, at, 0.045, steel);
      rod(V(at.x, at.y, -0.18), V(at.x, at.y, 0.18), 0.27, mat('#2b5f8a'));
      rod(V(at.x, at.y, 0.18), V(at.x, at.y, 0.22), 0.19, mat('#eef2f3', 0.1));
      lamps[k] = mat('#59636a', 0.1);
      add(new THREE.SphereGeometry(0.09, 16, 12), lamps[k], at.x, at.y + 0.34, at.z);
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

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const clock = new THREE.Clock();
    let phase = 0;
    let level = levelOf(valuesRef.current);
    let applied: boolean | null = null;
    renderer.setAnimationLoop(() => {
      if (applied !== darkRef.current) {
        applied = darkRef.current;
        const bg = applied ? '#12171a' : '#b9c0c4';
        (scene.background as THREE.Color).set(bg);
        scene.fog!.color.set(bg);
        floorMat.color.set(applied ? '#232a2f' : '#9aa1a5');
        (grid.material as THREE.LineBasicMaterial).color.set(applied ? '#3d474e' : '#848c91');
        hemi.intensity = applied ? 0.9 : 1.6;
        sun.intensity = applied ? 1.8 : 2.2;
      }
      const v = valuesRef.current;
      const dt = clock.getDelta();
      level += (levelOf(v) - level) * Math.min(1, dt * 2);
      liquid.scale.y = level * H;
      liquid.position.y = BOT + (level * H) / 2;
      const heat = clamp(v.temperature / RANGE.temperature, 0, 1);
      liquidMat.color.set('#2f8fc4').lerp(new THREE.Color('#d9632b'), heat);
      if (!still) phase += dt * (v.flow / RANGE.flow) * 0.45;
      dots.forEach((d) => d.path.getPointAt((phase + d.off) % 1, d.mesh.position));
      KEYS.forEach((k) => {
        const alarm = alarmOf(k, v[k]);
        lamps[k].color.set(alarm ? '#ffb000' : '#59636a');
        lamps[k].emissive.set(alarm ? '#ff8800' : '#000000');
      });
      controls.update();
      renderer.render(scene, camera);
      KEYS.forEach((k) => {
        const el = labelRefs.current[k];
        if (!el) return;
        const p = spots[k][1].clone().add(V(0, 0.65)).project(camera);
        el.style.left = `${clamp((p.x + 1) * 50, 10, 90)}%`;
        el.style.top = `${clamp((1 - p.y) * 50, 6, 94)}%`;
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
    <div className="relative h-[480px] lg:h-full overflow-hidden">
      <div ref={hostRef} className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing" />
      {KEYS.map((k) => (
        <button
          key={k}
          ref={(el) => { labelRefs.current[k] = el; }}
          type="button"
          onClick={() => onSelect(k)}
          title={`Buka history ${INST[k].tag}`}
          className={`absolute -translate-x-1/2 -translate-y-1/2 border-2 px-2 py-1 text-left leading-tight shadow-md ${
            alarmOf(k, values[k]) ? 'bg-[#ffc43d] border-[#8a5a00] text-[#1c2226] [--val:#1c2226]' : 'bg-[var(--panel)] border-[var(--line)]'
          }`}
        >
          <span className="block text-[11px] font-semibold">{INST[k].tag}</span>
          <span className="block text-base font-bold tabular-nums text-[var(--val)]">{values[k]} {UNIT[k]}</span>
        </button>
      ))}
      <button type="button" onClick={() => resetRef.current()} className={`${BTN} absolute bottom-3 right-3`}>
        <Compass className="w-4 h-4" /> Reset kamera
      </button>
      <p className="absolute bottom-3 left-3 hidden sm:block text-xs bg-[var(--panel)] px-2 py-1">
        Seret untuk memutar, scroll untuk zoom, klik tag untuk history
      </p>
    </div>
  );
}

/* ------------------------------ 2D P&ID ------------------------------ */
function PID2D({ values, onSelect }: { values: Values; onSelect: (k: SensorKey) => void }) {
  const level = levelOf(values);
  const top = 450 - level * 270;
  const faces: [SensorKey, number, number][] = [['flow', 40, 60], ['pressure', 650, 60], ['temperature', 790, 240]];
  return (
    <div className="overflow-x-auto h-full bg-[var(--canvas)]">
      <svg viewBox="0 0 960 560" className="w-full h-full min-w-[760px]" fill="none" stroke="var(--pipe)" strokeWidth="2">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto">
            <path d="M0 0L10 5L0 10z" fill="var(--pipe)" stroke="none" />
          </marker>
          <clipPath id="shell"><path d="M380 180Q480 110 580 180V450Q480 520 380 450Z" /></clipPath>
        </defs>
        {/* Jalur proses */}
        <g strokeWidth="6" markerEnd="url(#arr)">
          <path d="M20 340H376" markerEnd="url(#arr)" />
          <path d="M580 430H940" markerEnd="url(#arr)" />
          <path d="M480 145V30H940" markerEnd="url(#arr)" />
        </g>
        {/* Vessel & level */}
        <path d="M380 180Q480 110 580 180V450Q480 520 380 450Z" fill="var(--vessel)" />
        <rect x="380" y={top} width="200" height={520 - top} fill="var(--liquid)" stroke="none" clipPath="url(#shell)" />
        <path d={`M380 ${top}H580`} stroke="var(--val)" />
        <path d="M380 180Q480 110 580 180V450Q480 520 380 450ZM380 180H580M380 450H580" strokeWidth="3" />
        <path d="M405 482L395 535M555 482L565 535M370 535H590" strokeWidth="5" />
        {/* Control valve */}
        <path d="M225 322V358L285 322V358Z" fill="var(--vessel)" />
        <path d="M255 340V300M230 300Q255 270 280 300Z" fill="var(--vessel)" />
        {/* Sinyal listrik 4-20 mA */}
        <g strokeDasharray="7 5" strokeWidth="1.5" className="sig">
          <path d="M120 315V232H255V285M130 340H120" />
          <path d="M562 150L650 100" />
          <path d="M620 290H790" />
        </g>
        {/* Bubble instrumen ISA-5.1 */}
        {([['flow', 120, 340], ['pressure', 540, 150], ['temperature', 595, 290]] as [SensorKey, number, number][]).map(([k, x, y]) => (
          <g key={k} transform={`translate(${x} ${y})`} onClick={() => onSelect(k)} className="cursor-pointer">
            <circle r="25" fill={alarmOf(k, values[k]) ? '#ffc43d' : 'var(--bubble)'} />
            <path d="M-25 0H25" strokeWidth="1" opacity="0" />
            <g fill={alarmOf(k, values[k]) ? '#1c2226' : 'var(--ink)'} stroke="none" textAnchor="middle" fontSize="13" fontWeight="700">
              <text y="-2">{INST[k].tag.slice(0, 2)}</text>
              <text y="13">101</text>
            </g>
          </g>
        ))}
        {/* Faceplate dengan indikator analog */}
        {faces.map(([k, x, y]) => {
          const pct = (v: number) => 74 - (clamp(v / RANGE[k], 0, 1) * 64);
          return (
            <g key={k} transform={`translate(${x} ${y})`} onClick={() => onSelect(k)} className="cursor-pointer">
              <rect width="150" height="84" fill="var(--panel)" stroke={alarmOf(k, values[k]) ? '#c67f00' : 'var(--line)'} strokeWidth={alarmOf(k, values[k]) ? 4 : 1.5} />
              <rect x="128" y="10" width="10" height="64" fill="var(--soft)" stroke="none" />
              <rect x="128" y={pct(LIMIT[k].hi)} width="10" height={pct(LIMIT[k].lo) - pct(LIMIT[k].hi)} fill="var(--range)" stroke="none" />
              <path d={`M122 ${pct(values[k])}H144`} strokeWidth="3" stroke="var(--val)" />
              <g fill="var(--ink)" stroke="none">
                <text x="10" y="19" fontSize="13" fontWeight="600">{INST[k].tag} {alarmOf(k, values[k])}</text>
                <text x="10" y="51" fontSize="28" fontWeight="700" fill="var(--val)">{values[k]}</text>
                <text x="10" y="72" fontSize="12">{UNIT[k]}, {calculateMA(values[k], RANGE[k])} mA</text>
              </g>
            </g>
          );
        })}
        <g fill="var(--ink)" stroke="none" fontSize="14" fontWeight="600" textAnchor="middle">
          <text x="480" y="320" fontSize="22" fontWeight="700">V-101</text>
          <text x="480" y="342">Level ±{Math.round(level * 100)}%</text>
          <text x="255" y="382">CV-101</text>
          <text x="60" y="366">Inlet</text>
          <text x="880" y="456">Outlet cairan</text>
          <text x="890" y="55">Outlet gas</text>
        </g>
      </svg>
    </div>
  );
}

/* ------------------------------ Popup history ------------------------------ */
function HistoryPopup({ k, rows, delay, onClose }: { k: SensorKey; rows: Row[]; delay: number; onClose: () => void }) {
  const last = rows.slice(-30);
  const vals = last.map((r) => r[k]);
  const now = vals.length ? vals[vals.length - 1] : 0;
  const alarm = alarmOf(k, now);
  const y = (v: number) => 60 - (v / RANGE[k]) * 60;
  const points = vals.map((v, i) => `${(i / Math.max(1, vals.length - 1)) * 300},${y(v)}`).join(' ');
  const avg = vals.length ? round1(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
  return (
    <section
      aria-label={`History ${INST[k].tag}`}
      style={{ animationDelay: `${delay}ms` }}
      className="pop shrink-0 bg-[var(--panel)] border border-[var(--line)] shadow-lg"
    >
      <header className={`flex items-center justify-between px-3 py-1 ${alarm ? 'bg-[#ffc43d] text-[#1c2226]' : 'bg-[#3d464c] text-white'}`}>
        <h2 className="text-sm font-semibold">{INST[k].tag} {INST[k].name} {alarm && `(alarm ${alarm})`}</h2>
        <button type="button" onClick={onClose} aria-label={`Tutup ${INST[k].tag}`}><X className="w-4 h-4" /></button>
      </header>
      <div className="px-3 py-2">
        <div className="flex items-baseline justify-between tabular-nums">
          <p className="text-2xl font-bold text-[var(--val)]">{now} <span className="text-sm">{UNIT[k]}</span></p>
          <p className="text-xs">{calculateMA(now, RANGE[k])} mA, {toPercent(now, RANGE[k])}% span</p>
        </div>
        <svg viewBox="0 0 300 60" preserveAspectRatio="none" className="w-full h-16 bg-[var(--sub)]">
          {[LIMIT[k].lo, LIMIT[k].hi].map((v) => (
            <path key={v} d={`M0 ${y(v)}H300`} stroke="#c67f00" strokeDasharray="4 4" />
          ))}
          <polyline points={points} fill="none" stroke="var(--val)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
        <p className="flex justify-between text-xs py-1 tabular-nums">
          <span>Min {vals.length ? Math.min(...vals) : 0}</span><span>Rata-rata {avg}</span><span>Maks {vals.length ? Math.max(...vals) : 0}</span>
        </p>
        <table className="w-full text-xs tabular-nums">
          <tbody>
            {last.slice(-4).reverse().map((r) => (
              <tr key={r.time} className="border-t border-[var(--soft)]">
                <td>{new Date(r.time).toLocaleTimeString('id-ID')}</td>
                <td className="text-right font-semibold">{r[k]} {UNIT[k]}</td>
                <td className="text-right w-10">{alarmOf(k, r[k]) ?? 'OK'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ------------------------------ Halaman ------------------------------ */
export default function HMIDashboard() {
  const [data, setData] = useState<IoTRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastRefetched, setLastRefetched] = useState<Date | null>(null);
  const [exporting, setExporting] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('3d');
  const [popups, setPopups] = useState<SensorKey[]>(KEYS);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    try { setDark(localStorage.getItem('hmi-theme') === 'dark'); } catch {}
  }, []);
  const toggleTheme = () => {
    setDark(!dark);
    try { localStorage.setItem('hmi-theme', dark ? 'light' : 'dark'); } catch {}
  };

  const serverRef = useRef<ReturnType<typeof createFakeServer> | null>(null);
  if (!serverRef.current) serverRef.current = createFakeServer();

  const pull = useCallback(() => {
    setData(serverRef.current!.fetchAll());
    setLastRefetched(new Date());
  }, []);
  const tick = useCallback(() => {
    serverRef.current!.tick();
    pull();
  }, [pull]);
  // Isi 30 data awal supaya history langsung terlihat saat halaman dibuka
  const seed = useCallback(() => {
    const server = serverRef.current!;
    server.reset();
    for (let i = 29; i >= 0; i--) server.tick(Date.now() - i * TICK_MS);
    pull();
  }, [pull]);

  useEffect(() => { seed(); }, [seed]);
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(tick, TICK_MS);
    return () => clearInterval(interval);
  }, [autoRefresh, tick]);

  const dashboardData = useMemo(() => {
    let latestPressure = 0;
    let latestTemp = 0;
    let latestFlow = 0;

    for (const item of data) {
      const value = Number(item.sensor_value);
      const name = item.sensor_name.toLowerCase();
      if (name.includes('pressure')) latestPressure = value;
      else if (name.includes('temperature')) latestTemp = value;
      else if (name.includes('flow')) latestFlow = value;
    }
    return { latestPressure, latestTemp, latestFlow };
  }, [data]);

  const timeline = useMemo(() => {
    const map = new Map<string, { time: string; pressure: number; temperature: number; flow: number }>();
    for (const r of data) {
      let row = map.get(r.created_at);
      if (!row) {
        row = { time: r.created_at, pressure: 0, temperature: 0, flow: 0 };
        map.set(r.created_at, row);
      }
      const key = r.sensor_name.toLowerCase() as SensorKey;
      if (key in RANGE) row[key] = Number(r.sensor_value);
    }
    return [...map.values()];
  }, [data]);

  const exportExcel = async () => {
    if (timeline.length === 0) return;
    setExporting(true);
    setError(null);
    try {
      const XLSX = await import('xlsx');

      const rows = timeline.map((t, i) => ({
        No: i + 1,
        Waktu: new Date(t.time).toLocaleString('id-ID'),
        'Pressure (psi)': t.pressure,
        'Pressure (mA)': Number(toMA(t.pressure, RANGE.pressure).toFixed(2)),
        'Temperature (°C)': t.temperature,
        'Temperature (mA)': Number(toMA(t.temperature, RANGE.temperature).toFixed(2)),
        'Flow (L/m)': t.flow,
        'Flow (mA)': Number(toMA(t.flow, RANGE.flow).toFixed(2)),
      }));
      const wsData = XLSX.utils.json_to_sheet(rows);
      wsData['!cols'] = [{ wch: 6 }, { wch: 22 }, ...Array(6).fill({ wch: 18 })];

      const summary = (['pressure', 'temperature', 'flow'] as SensorKey[]).map((k) => {
        const vals = timeline.map((t) => t[k]);
        const sum = vals.reduce((a, b) => a + b, 0);
        return {
          Sensor: k.charAt(0).toUpperCase() + k.slice(1),
          Satuan: UNIT[k],
          'Range Maks': RANGE[k],
          Jumlah: vals.length,
          Min: Math.min(...vals),
          Maks: Math.max(...vals),
          'Rata-rata': Number((sum / vals.length).toFixed(2)),
          Terakhir: vals[vals.length - 1],
        };
      });
      const wsSum = XLSX.utils.json_to_sheet(summary);
      wsSum['!cols'] = Array(8).fill({ wch: 14 });

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, wsData, 'Data Simulasi');
      XLSX.utils.book_append_sheet(wb, wsSum, 'Ringkasan');
      XLSX.writeFile(wb, `simulasi_pid_${stamp(new Date())}.xlsx`);
    } catch (err: any) {
      setError(err?.message || 'Gagal mengekspor file Excel.');
    } finally {
      setExporting(false);
    }
  };

  const values: Values = {
    pressure: dashboardData.latestPressure,
    temperature: dashboardData.latestTemp,
    flow: dashboardData.latestFlow,
  };
  const alarms = data.length ? KEYS.filter((k) => alarmOf(k, values[k])) : [];
  const open = (k: SensorKey) => setPopups((p) => [k, ...p.filter((x) => x !== k)]);
  const recent = timeline.slice(-8).reverse();

  return (
    <div data-theme={dark ? 'dark' : 'light'} className={`hmi ${font.className} min-h-screen bg-[var(--bg)] text-[var(--ink)]`}>
      <style>{`
        .hmi { color-scheme: light; --bg: #c9ced1; --panel: #eef0f1; --sub: #dde0e2; --btn: #e6e8e9; --btnh: #ffffff; --ink: #1c2226; --line: #5b656b; --soft: #c3c8cb; --val: #0b4f8a; --canvas: #d6d9da; --vessel: #eceeef; --bubble: #f4f5f5; --liquid: #7fa6c4; --range: #9fb2bf; --pipe: #343c42; }
        .hmi[data-theme=dark] { color-scheme: dark; --bg: #101416; --panel: #1d2327; --sub: #262e33; --btn: #2c353b; --btnh: #3b474e; --ink: #dfe5e8; --line: #56636b; --soft: #37424a; --val: #6cc4ff; --canvas: #161b1e; --vessel: #252e34; --bubble: #2c353b; --liquid: #2b607f; --range: #4c6272; --pipe: #a9b4bb; }
        @keyframes pop { from { opacity: 0; transform: translateX(24px) scale(.96); } }
        .pop { animation: pop .35s ease-out backwards; }
        @keyframes sig { to { stroke-dashoffset: -24; } }
        .sig { animation: sig 1s linear infinite; }
        @media (prefers-reduced-motion: reduce) { .pop, .sig { animation: none; } }
      `}</style>

      <header className="flex flex-wrap items-center justify-between gap-3 bg-[#2b3338] text-white px-4 py-3 border-b-4 border-[#d9a404]">
        <div>
          <h1 className="text-xl font-bold">Unit-01 Main Separator V-101</h1>
          <p className="text-xs text-[#c9ced1]">Data simulasi, diperbarui {lastRefetched ? lastRefetched.toLocaleTimeString('id-ID') : '...'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['3d', '2d'] as ViewMode[]).map((m) => (
            <button key={m} type="button" aria-pressed={viewMode === m} onClick={() => setViewMode(m)}
              className={`${BTN} ${viewMode === m ? '!bg-[#d9a404]' : ''}`}>
              {m === '3d' ? 'Tampilan 3D' : 'P&ID 2D'}
            </button>
          ))}
          <button type="button" onClick={toggleTheme} className={`${BTN} ml-3`}>
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            {dark ? 'Tema terang' : 'Tema gelap'}
          </button>
          <button type="button" onClick={() => setAutoRefresh(!autoRefresh)} className={`${BTN} ml-3`}>
            {autoRefresh ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {autoRefresh ? 'Jeda' : 'Lanjutkan'}
          </button>
          <button type="button" onClick={tick} className={BTN}><RefreshCw className="w-4 h-4" /> Refresh</button>
          <button type="button" onClick={seed} className={BTN}><RotateCcw className="w-4 h-4" /> Reset data</button>
          <button type="button" onClick={exportExcel} disabled={exporting || !timeline.length} className={BTN}>
            <Download className="w-4 h-4" /> {exporting ? 'Mengekspor...' : `Export Excel (${timeline.length})`}
          </button>
        </div>
      </header>

      <div role="status" className={`px-4 py-1.5 text-sm font-semibold ${alarms.length || error ? 'bg-[#ffc43d] text-[#1c2226]' : 'bg-[var(--sub)]'}`}>
        {error ??
          (alarms.length
            ? `Alarm aktif: ${alarms.map((k) => `${INST[k].tag} ${alarmOf(k, values[k])} ${values[k]} ${UNIT[k]}`).join(', ')}`
            : 'Tidak ada alarm aktif')}
      </div>

      <main className="p-3 space-y-3">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px] lg:h-[760px]">
          <div className="border border-[var(--line)] min-w-0 min-h-0">
            {viewMode === '3d' ? <Vessel3D values={values} dark={dark} onSelect={open} /> : <PID2D values={values} onSelect={open} />}
          </div>
          <aside className="flex flex-col gap-2 overflow-y-auto min-h-0">
            {popups.length < KEYS.length && (
              <div className="flex gap-2">
                {KEYS.filter((k) => !popups.includes(k)).map((k) => (
                  <button key={k} type="button" onClick={() => open(k)} className={BTN}>History {INST[k].tag}</button>
                ))}
              </div>
            )}
            {data.length > 0 && popups.map((k, i) => (
              <HistoryPopup key={k} k={k} rows={timeline} delay={i * 180}
                onClose={() => setPopups((p) => p.filter((x) => x !== k))} />
            ))}
          </aside>
        </div>

        <section className="bg-[var(--panel)] border border-[var(--line)] overflow-x-auto">
          <h2 className="px-3 py-2 text-sm font-semibold bg-[var(--sub)]">Log proses, 8 data terbaru dari {timeline.length}</h2>
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-left">
                <th className="px-3 py-1">Waktu</th>
                {KEYS.map((k) => <th key={k} className="px-3 py-1 text-right">{INST[k].tag} ({UNIT[k]})</th>)}
              </tr>
            </thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.time} className="border-t border-[var(--soft)]">
                  <td className="px-3 py-1">{new Date(r.time).toLocaleTimeString('id-ID')}</td>
                  {KEYS.map((k) => (
                    <td key={k} className={`px-3 py-1 text-right ${alarmOf(k, r[k]) ? 'bg-[#ffd978] text-[#1c2226] font-bold' : ''}`}>{r[k]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </main>
    </div>
  );
}