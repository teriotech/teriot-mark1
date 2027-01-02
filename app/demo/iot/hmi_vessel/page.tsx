"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { RefreshCw, Download, RotateCcw, Compass, Pause, Play, X, Sun, Moon } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  ResponsiveContainer, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';

const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold font-mono transition-colors bg-[var(--btn)] text-[var(--ink)] border border-[var(--line)] rounded shadow-sm hover:bg-[var(--btnh)] disabled:opacity-50';

interface IoTRecord {
  id: string | number;
  sensor_name: string;
  sensor_value: number | string;
  created_at: string;
}

type ViewMode = '2d' | '3d';

const TICK_MS = 3000;
const MAX_RECORDS = 10000;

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

const makeCanvasTexture = (size: number, draw: (g: CanvasRenderingContext2D, s: number) => void) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d')!, size);
  return new THREE.CanvasTexture(canvas);
};

const concreteTexture = () => {
  const t = makeCanvasTexture(512, (g, s) => {
    g.fillStyle = '#d4d4d4';
    g.fillRect(0, 0, s, s);
    const img = g.getImageData(0, 0, s, s);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 26;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
    g.strokeStyle = 'rgba(0,0,0,0.2)';
    g.lineWidth = 3;
    [0, s].forEach((v) => {
      g.beginPath(); g.moveTo(v, 0); g.lineTo(v, s); g.stroke();
      g.beginPath(); g.moveTo(0, v); g.lineTo(s, v); g.stroke();
    });
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

const gratingTexture = () => {
  const t = makeCanvasTexture(64, (g, s) => {
    g.clearRect(0, 0, s, s);
    g.fillStyle = '#ffffff';
    for (let i = 0; i < s; i += 8) g.fillRect(i, 0, 3, s);
    for (let i = 0; i < s; i += 32) g.fillRect(0, i, s, 3);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(24, 3);
  return t;
};

const glowSprite = () =>
  makeCanvasTexture(64, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, s, s);
  });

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
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bg = new THREE.Color('#e3e8ec');
    scene.background = bg;
    const fog = new THREE.Fog('#e3e8ec', 24, 48);
    scene.fog = fog;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envTex = pmrem.fromScene(room, 0.04).texture;
    (room as unknown as { dispose?: () => void }).dispose?.();
    pmrem.dispose();
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.minDistance = 7;
    controls.maxDistance = 22;
    controls.maxPolarAngle = Math.PI / 2.05;
    resetRef.current = () => {
      const far = camera.aspect < 1 ? 1.5 : 1;
      camera.position.set(5.5 * far, 5.2 * far, 10.5 * far);
      controls.target.set(0, 2.5, 0);
    };

    const hemi = new THREE.HemisphereLight('#ffffff', '#59636a', 0.8);
    const sun = new THREE.DirectionalLight('#fff4e0', 2.6);
    sun.position.set(6, 12, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.02;
    const rimA = new THREE.PointLight('#38e8ff', 60, 18);
    rimA.position.set(-5, 4, 4);
    const rimB = new THREE.PointLight('#b46cff', 50, 18);
    rimB.position.set(5, 6, -4);
    rimA.visible = rimB.visible = false;
    scene.add(hemi, sun, rimA, rimB);

    const mat = (color: string, metalness = 0.55, roughness = 0.4, extra: THREE.MeshStandardMaterialParameters = {}) =>
      new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
    const paint = (color: string, extra: THREE.MeshPhysicalMaterialParameters = {}) =>
      new THREE.MeshPhysicalMaterial({ color, metalness: 0.25, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.2, ...extra });
    const shell = paint('#e2e7ea', { side: THREE.DoubleSide });
    const steel = mat('#aab4bc', 0.88, 0.28);
    const dark = mat('#3a434a', 0.7, 0.4);
    const yellow = paint('#e1a907');
    const pipeMat = mat('#9aa5ad', 0.9, 0.28);
    const concrete = mat('#a9afb3', 0, 0.92);
    const neon = new THREE.MeshBasicMaterial({ color: '#38e8ff', visible: false });
    const neonViolet = new THREE.MeshBasicMaterial({ color: '#b46cff', visible: false });
    const glowTex = glowSprite();

    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = shadow;
      scene.add(mesh);
      return mesh;
    };
    const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
    const rbox = (w: number, h: number, d: number, r = 0.03) =>
      new RoundedBoxGeometry(w, h, d, 2, Math.max(0.002, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)));
    const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material, seg = 20) => {
      const dir = b.clone().sub(a);
      const mesh = add(new THREE.CylinderGeometry(r, r, dir.length(), seg), m);
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(V(0, 1), dir.normalize());
      return mesh;
    };
    const ring = (y: number, r: number, t: number, m: THREE.Material, shadow = true) => {
      add(new THREE.TorusGeometry(r, t, 12, 72), m, 0, y, 0, shadow).rotation.x = Math.PI / 2;
    };
    const boltGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.05, 6);
    const bolts: THREE.Matrix4[] = [];
    const flange = (center: THREE.Vector3, axis: THREE.Vector3, r: number) => {
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1), axis.clone().normalize());
      const disk = add(new THREE.CylinderGeometry(r, r, 0.08, 32), dark);
      disk.position.copy(center);
      disk.quaternion.copy(q);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const p = V(Math.cos(a) * r * 0.8, 0, Math.sin(a) * r * 0.8).applyQuaternion(q).add(center);
        bolts.push(new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 2.2, 1)));
      }
    };

    const floorTex = concreteTexture();
    floorTex.repeat.set(10, 10);
    const floorMat = mat('#a7adb1', 0, 0.9, { map: floorTex });
    add(new THREE.PlaneGeometry(40, 40), floorMat, 0, 0, 0).rotation.x = -Math.PI / 2;
    const grid = new THREE.GridHelper(40, 40, '#38e8ff', '#0e5a75');
    grid.position.y = 0.01;
    const gridMat = grid.material as THREE.LineBasicMaterial;
    gridMat.transparent = true;
    gridMat.opacity = 0.35;
    grid.visible = false;
    scene.add(grid);
    add(rbox(4.2, 0.25, 4.2, 0.04), concrete, 0, 0.125);
    [-2.04, 2.04].forEach((x) => add(new THREE.BoxGeometry(0.06, 0.012, 4.1), yellow, x, 0.256, 0, false));
    [-2.04, 2.04].forEach((z) => add(new THREE.BoxGeometry(4.1, 0.012, 0.06), yellow, 0, 0.256, z, false));
    const padGlow = add(new THREE.TorusGeometry(3.0, 0.02, 8, 96), neon, 0, 0.02, 0, false);
    padGlow.rotation.x = Math.PI / 2;

    const R = 1.4, BOT = 1.3, H = 3.2, HEAD = 0.45;
    const cut = (100 * Math.PI) / 180;
    add(new THREE.CylinderGeometry(R, R, H, 72, 1, true, cut / 2, Math.PI * 2 - cut), shell, 0, BOT + H / 2);
    const liner = add(new THREE.CylinderGeometry(R - 0.025, R - 0.025, H, 48, 1, true, cut / 2, Math.PI * 2 - cut),
      mat('#5d6971', 0.6, 0.55, { side: THREE.BackSide }), 0, BOT + H / 2);
    liner.castShadow = false;
    [-cut / 2, cut / 2].forEach((a) => add(rbox(0.06, H, 0.08, 0.02), steel, Math.sin(a) * R, BOT + H / 2, Math.cos(a) * R));
    const glass = new THREE.MeshPhysicalMaterial({
      color: '#dff1ff', transparent: true, opacity: 0.14, roughness: 0.04, metalness: 0, clearcoat: 1, depthWrite: false,
    });
    add(new THREE.CylinderGeometry(R + 0.005, R + 0.005, H, 32, 1, true, -cut / 2, cut), glass, 0, BOT + H / 2, 0, false);

    const headProfile = (r: number, top: boolean) =>
      Array.from({ length: 17 }, (_, i) => {
        const a = ((top ? i : 16 - i) / 16) * (Math.PI / 2);
        return new THREE.Vector2(Math.max(0.0001, Math.cos(a) * r), (top ? 1 : -1) * Math.sin(a) * r * HEAD);
      });
    add(new THREE.LatheGeometry(headProfile(R, true), 72), shell, 0, BOT + H);
    add(new THREE.LatheGeometry(headProfile(R, false), 72), shell, 0, BOT);
    [BOT, BOT + H / 2, BOT + H].forEach((y) => ring(y, R + 0.02, 0.055, dark));
    [BOT + 0.02, BOT + H - 0.02].forEach((y) => ring(y, R + 0.08, 0.016, neon, false));

    const manway = new THREE.Group();
    manway.position.set(0, 2.1, 0);
    manway.rotation.y = (3 * Math.PI) / 4;
    scene.add(manway);
    const mwNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.4, 32), shell);
    mwNeck.rotation.x = Math.PI / 2;
    mwNeck.position.z = R + 0.1;
    const mwCover = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 32), dark);
    mwCover.rotation.x = Math.PI / 2;
    mwCover.position.z = R + 0.33;
    const mwHandle = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.02, 8, 24, Math.PI), steel);
    mwHandle.position.z = R + 0.38;
    [mwNeck, mwCover, mwHandle].forEach((m) => { m.castShadow = m.receiveShadow = true; manway.add(m); });
    const plate = new THREE.Mesh(rbox(0.42, 0.26, 0.02, 0.01), mat('#c9a227', 0.9, 0.3));
    plate.position.set(0, 0.9, R + 0.02);
    manway.add(plate);

    [45, 135, 225, 315].forEach((deg) => {
      const a = (deg * Math.PI) / 180;
      rod(V(Math.cos(a) * 1.5, 0.28, Math.sin(a) * 1.5), V(Math.cos(a) * 1.25, BOT + 0.25, Math.sin(a) * 1.25), 0.11, dark);
      add(rbox(0.42, 0.04, 0.42, 0.01), dark, Math.cos(a) * 1.5, 0.27, Math.sin(a) * 1.5);
    });

    const top = BOT + H - 0.15;
    const deckMat = mat('#8f999f', 0.85, 0.35, { alphaMap: gratingTexture(), alphaTest: 0.5, side: THREE.DoubleSide });
    add(new THREE.RingGeometry(R + 0.02, R + 0.5, 72, 1), deckMat, 0, top + 0.03).rotation.x = -Math.PI / 2;
    ring(top, R + 0.3, 0.06, dark);
    ring(top + 0.03, R + 0.5, 0.03, dark);
    add(new THREE.CylinderGeometry(R + 0.5, R + 0.5, 0.12, 72, 1, true), yellow, 0, top + 0.09);
    ring(top + 0.6, R + 0.45, 0.03, yellow);
    ring(top + 0.32, R + 0.45, 0.02, yellow);
    ring(top + 0.62, R + 0.45, 0.012, neonViolet, false);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const x = Math.cos(a) * (R + 0.45), z = Math.sin(a) * (R + 0.45);
      rod(V(x, top, z), V(x, top + 0.6, z), 0.025, yellow, 10);
    }
    const lz = -R - 0.5;
    [-0.28, 0.28].forEach((x) => rod(V(x, 0.25, lz), V(x, top + 0.6, lz), 0.035, yellow, 12));
    for (let y = 0.5; y < top; y += 0.32) rod(V(-0.28, y, lz), V(0.28, y, lz), 0.022, yellow, 8);
    for (let y = 2.4; y <= top + 0.5; y += 0.6) {
      add(new THREE.TorusGeometry(0.4, 0.016, 6, 24, Math.PI), yellow, 0, y, lz).rotation.x = -Math.PI / 2;
    }
    [0.35, 0.9, 1.57, 2.24, 2.79].forEach((t) =>
      rod(V(Math.cos(t) * 0.4, 2.4, lz - Math.sin(t) * 0.4), V(Math.cos(t) * 0.4, top + 0.5, lz - Math.sin(t) * 0.4), 0.014, yellow, 6));

    const liquidMat = new THREE.MeshStandardMaterial({ color: '#2f8fc4', transparent: true, opacity: 0.85, roughness: 0.12, metalness: 0.05 });
    const liquid = add(new THREE.CylinderGeometry(R - 0.07, R - 0.07, 1, 64, 1, true), liquidMat, 0, 0, 0, false);
    add(new THREE.LatheGeometry(headProfile(R - 0.07, false), 48), liquidMat, 0, BOT, 0, false);
    const surfaceMat = new THREE.MeshStandardMaterial({ color: '#8fd3f4', transparent: true, opacity: 0.9, roughness: 0.05, metalness: 0.1 });
    const surface = add(new THREE.CircleGeometry(R - 0.07, 64), surfaceMat, 0, 0, 0, false);
    surface.rotation.x = -Math.PI / 2;

    const paths = [
      [V(-6, 2.6), V(-R, 2.6)],
      [V(R, 1.7), V(3, 1.7), V(3, 0.7), V(6, 0.7)],
      [V(0, BOT + H + 0.6), V(0, 6), V(4, 6)],
    ].map((pts) => {
      const curve = new THREE.CurvePath<THREE.Vector3>();
      pts.slice(1).forEach((b, i) => {
        rod(pts[i], b, 0.17, pipeMat, 28);
        if (i < pts.length - 2) add(new THREE.SphereGeometry(0.17, 24, 16), pipeMat, b.x, b.y, b.z);
        curve.add(new THREE.LineCurve3(pts[i], b));
      });
      return curve;
    });
    add(new THREE.CylinderGeometry(0.17, 0.17, 0.6, 28), pipeMat, 0, BOT + H + 0.35);
    [-R - 0.15, -4.3, -3.3].forEach((x) => flange(V(x, 2.6), V(1, 0), 0.29));
    flange(V(R + 0.16, 1.7), V(1, 0), 0.29);
    flange(V(0, BOT + H + 0.75), V(0, 1), 0.29);
    flange(V(4.6, 0.7), V(1, 0), 0.29);
    [-5, 5].forEach((x) => {
      const h = x < 0 ? 2.45 : 0.55;
      rod(V(x, 0), V(x, h), 0.08, dark);
      add(rbox(0.5, 0.06, 0.3, 0.01), dark, x, h, 0);
      add(rbox(0.4, 0.04, 0.4, 0.01), dark, x, 0.02, 0);
    });
    rod(V(2.6, 6), V(2.6, 0), 0.07, dark);
    add(rbox(0.5, 0.06, 0.3, 0.01), dark, 2.6, 5.81, 0);
    add(rbox(0.4, 0.04, 0.4, 0.01), dark, 2.6, 0.02, 0);

    const dotMat = new THREE.SpriteMaterial({
      map: glowTex, color: '#35d0ff', blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true,
    });
    const dots = paths.flatMap((path) =>
      Array.from({ length: 9 }, (_, i) => {
        const mesh = new THREE.Sprite(dotMat);
        mesh.scale.setScalar(0.32);
        mesh.renderOrder = 10;
        scene.add(mesh);
        return { path, off: i / 9, mesh };
      })
    );

    const valveBody = mat('#56616a', 0.75, 0.35);
    add(new THREE.SphereGeometry(0.3, 32, 20), valveBody, -2.5, 2.6).scale.set(1.15, 1, 1);
    [-1, 1].forEach((s) => {
      add(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 24), valveBody, -2.5 + s * 0.3, 2.6).rotation.z = Math.PI / 2;
      flange(V(-2.5 + s * 0.4, 2.6), V(1, 0), 0.29);
    });
    add(new THREE.CylinderGeometry(0.14, 0.18, 0.3, 24), valveBody, -2.5, 2.98);
    [-0.12, 0.12].forEach((x) => rod(V(-2.5 + x, 3.12), V(-2.5 + x, 3.3), 0.025, steel, 8));
    rod(V(-2.5, 3.0), V(-2.5, 3.33), 0.03, steel, 10);
    add(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 40), dark, -2.5, 3.33);
    const actuator = paint('#b3362d');
    add(new THREE.SphereGeometry(0.42, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), actuator, -2.5, 3.36).scale.y = 0.5;
    add(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 40), actuator, -2.5, 3.33);
    add(rbox(0.18, 0.22, 0.12, 0.02), paint('#2b5f8a'), -2.5, 3.18, 0.22);

    add(rbox(0.32, 0.36, 0.32, 0.03), valveBody, 4.2, 0.7);
    add(new THREE.CylinderGeometry(0.08, 0.1, 0.4, 20), valveBody, 4.2, 1.06);
    rod(V(4.2, 1.2), V(4.2, 1.52), 0.025, steel, 8);
    const wheel = paint('#b3362d');
    add(new THREE.TorusGeometry(0.22, 0.025, 8, 32), wheel, 4.2, 1.48).rotation.x = Math.PI / 2;
    [0, Math.PI / 2].forEach((a) => add(new THREE.BoxGeometry(0.44, 0.02, 0.02), wheel, 4.2, 1.48).rotation.y = a);

    const spots: Record<SensorKey, [THREE.Vector3, THREE.Vector3]> = {
      flow: [V(-3.8, 2.6), V(-3.8, 3.6)],
      pressure: [V(-0.8, BOT + H + 0.4), V(-1.1, 5.9)],
      temperature: [V(R, 3.5), V(2.4, 3.8)],
    };
    const txBody = paint('#2b5f8a');
    const txCap = mat('#c8d0d6', 0.8, 0.3);
    const txGlass = new THREE.MeshPhysicalMaterial({ color: '#b9e6ff', roughness: 0.05, metalness: 0, clearcoat: 1, emissive: '#0b4f8a', emissiveIntensity: 0.25 });
    const lamps = {} as Record<SensorKey, { m: THREE.MeshStandardMaterial; glow: THREE.Sprite }>;
    KEYS.forEach((k) => {
      const [from, at] = spots[k];
      rod(from, at.clone().add(V(0, -0.2)), 0.03, steel, 10);
      add(new THREE.CylinderGeometry(0.09, 0.11, 0.18, 20), txCap, at.x, at.y - 0.14, at.z);
      const housing = add(new THREE.CylinderGeometry(0.2, 0.2, 0.34, 32), txBody, at.x, at.y + 0.04, at.z);
      housing.rotation.x = Math.PI / 2;
      [-1, 1].forEach((s) => {
        add(new THREE.CylinderGeometry(0.205, 0.205, 0.05, 32), txCap, at.x, at.y + 0.04, at.z + s * 0.19).rotation.x = Math.PI / 2;
      });
      add(new THREE.CircleGeometry(0.15, 32), txGlass, at.x, at.y + 0.04, at.z + 0.216, false);
      add(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 12), txCap, at.x + 0.22, at.y + 0.04, at.z).rotation.z = Math.PI / 2;
      const m = mat('#59636a', 0.1, 0.3, { transparent: true, opacity: 0.95 });
      add(new THREE.SphereGeometry(0.09, 20, 14), m, at.x, at.y + 0.34, at.z);
      add(new THREE.CylinderGeometry(0.06, 0.07, 0.06, 16), dark, at.x, at.y + 0.26, at.z);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: '#ffb000', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0,
      }));
      glow.scale.setScalar(0.9);
      glow.position.set(at.x, at.y + 0.34, at.z);
      scene.add(glow);
      lamps[k] = { m, glow };
    });

    const boltMesh = new THREE.InstancedMesh(boltGeo, steel, bolts.length);
    bolts.forEach((b, i) => boltMesh.setMatrixAt(i, b));
    boltMesh.castShadow = true;
    scene.add(boltMesh);

    const envMats = new Set<THREE.MeshStandardMaterial>();
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m instanceof THREE.MeshStandardMaterial) envMats.add(m);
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

    let onScreen = true;
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; });
    io.observe(host);

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const clock = new THREE.Clock();
    const cold = new THREE.Color('#2f8fc4');
    const hot = new THREE.Color('#d9632b');
    let phase = 0;
    let level = levelOf(valuesRef.current);
    let applied: boolean | null = null;
    renderer.setAnimationLoop(() => {
      const dt = clock.getDelta();
      if (!onScreen || document.hidden) return;
      if (applied !== darkRef.current) {
        applied = darkRef.current;
        const color = applied ? '#03080f' : '#e3e8ec';
        bg.set(color);
        fog.color.set(color);
        floorMat.color.set(applied ? '#0c1520' : '#a7adb1');
        floorMat.roughness = applied ? 0.35 : 0.9;
        floorMat.metalness = applied ? 0.35 : 0;
        concrete.color.set(applied ? '#141e2a' : '#a9afb3');
        grid.visible = applied;
        neon.visible = neonViolet.visible = applied;
        rimA.visible = rimB.visible = applied;
        hemi.color.set(applied ? '#7fdcff' : '#ffffff');
        hemi.groundColor.set(applied ? '#0a1018' : '#59636a');
        hemi.intensity = applied ? 0.35 : 0.8;
        sun.color.set(applied ? '#bcd7ff' : '#fff4e0');
        sun.intensity = applied ? 1.0 : 2.6;
        renderer.toneMappingExposure = applied ? 1.1 : 1;
        envMats.forEach((m) => (m.envMapIntensity = applied ? 0.4 : 1));
        dotMat.color.set(applied ? '#38e8ff' : '#0f8fd0');
        dotMat.blending = applied ? THREE.AdditiveBlending : THREE.NormalBlending;
        dotMat.needsUpdate = true;
      }
      const v = valuesRef.current;
      level += (levelOf(v) - level) * Math.min(1, dt * 2);
      const t = clock.elapsedTime;
      const lh = level * H;
      liquid.scale.y = lh;
      liquid.position.y = BOT + lh / 2;
      surface.position.y = BOT + lh + (still ? 0 : Math.sin(t * 1.6) * 0.008);
      const heat = clamp(v.temperature / RANGE.temperature, 0, 1);
      liquidMat.color.copy(cold).lerp(hot, heat);
      surfaceMat.color.copy(liquidMat.color).lerp(new THREE.Color('#ffffff'), 0.35);
      liquidMat.emissive.copy(liquidMat.color).multiplyScalar(applied ? 0.35 : 0);
      surfaceMat.emissive.copy(surfaceMat.color).multiplyScalar(applied ? 0.3 : 0);
      if (!still) phase += dt * (v.flow / RANGE.flow) * 0.45;
      dots.forEach((d) => d.path.getPointAt((phase + d.off) % 1, d.mesh.position));
      const blink = Math.sin(t * 8) > 0 ? 1 : 0.35;
      KEYS.forEach((k) => {
        const alarm = alarmOf(k, v[k]);
        lamps[k].m.color.set(alarm ? '#ffb000' : '#59636a');
        lamps[k].m.emissive.set(alarm ? '#ff8800' : '#000000');
        lamps[k].m.emissiveIntensity = alarm ? 1.6 * blink : 0;
        (lamps[k].glow.material as THREE.SpriteMaterial).opacity = alarm ? 0.9 * blink : 0;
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
      io.disconnect();
      observer.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) {
          o.geometry.dispose();
          const m = o.material as THREE.MeshStandardMaterial;
          m.map?.dispose();
          m.alphaMap?.dispose();
          m.dispose();
        }
      });
      envTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div className="relative h-[480px] lg:h-full overflow-hidden">
      <div ref={hostRef} className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing" />
      {isDark && (
        <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_100px_rgba(56,232,255,0.14)]" />
      )}
      {KEYS.map((k) => (
        <button
          key={k}
          ref={(el) => { labelRefs.current[k] = el; }}
          type="button"
          onClick={() => onSelect(k)}
          title={`Buka history ${INST[k].tag}`}
          className={`tag absolute -translate-x-1/2 -translate-y-1/2 border-2 px-2 py-1 text-left leading-tight shadow-md rounded ${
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
      <p className="absolute bottom-3 left-3 hidden sm:block text-xs bg-[var(--panel)] border border-[var(--soft)] px-2 py-1 rounded">
        Seret untuk memutar, scroll untuk zoom, klik tag untuk history
      </p>
    </div>
  );
}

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
        <g strokeWidth="6" markerEnd="url(#arr)" className="glow">
          <path d="M20 340H376" markerEnd="url(#arr)" />
          <path d="M580 430H940" markerEnd="url(#arr)" />
          <path d="M480 145V30H940" markerEnd="url(#arr)" />
        </g>
        <path d="M380 180Q480 110 580 180V450Q480 520 380 450Z" fill="var(--vessel)" />
        <rect x="380" y={top} width="200" height={520 - top} fill="var(--liquid)" stroke="none" clipPath="url(#shell)" />
        <path d={`M380 ${top}H580`} stroke="var(--val)" />
        <path d="M380 180Q480 110 580 180V450Q480 520 380 450ZM380 180H580M380 450H580" strokeWidth="3" />
        <path d="M405 482L395 535M555 482L565 535M370 535H590" strokeWidth="5" />
        <path d="M225 322V358L285 322V358Z" fill="var(--vessel)" />
        <path d="M255 340V300M230 300Q255 270 280 300Z" fill="var(--vessel)" />
        <g strokeDasharray="7 5" strokeWidth="1.5" className="sig">
          <path d="M120 315V232H255V285M130 340H120" />
          <path d="M562 150L650 100" />
          <path d="M620 290H790" />
        </g>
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
      className="pop card shrink-0 bg-[var(--panel)] border border-[var(--line)] rounded overflow-hidden"
    >
      <header className={`flex items-center justify-between px-3 py-1 ${alarm ? 'bg-[#ffc43d] text-[#1c2226]' : 'phead bg-[var(--phead)] text-[var(--pheadink)]'}`}>
        <h2 className="text-xs font-bold uppercase tracking-wider">{INST[k].tag} {INST[k].name} {alarm && `(alarm ${alarm})`}</h2>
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

interface VesselSummaryMetrics {
  values: Values;
  levelPct: number;
  alarms: SensorKey[];
  autoRefresh: boolean;
  totalRows: number;
}

interface AiSummaryProps {
  dark: boolean;
  pageKey: string;
  pageName: string;
  summaryMetrics: VesselSummaryMetrics;
  getSnapshot: () => string;
  getLiveData: () => Record<string, unknown>;
}

const AI_STEPS = [
  { title: 'Langkah 1 dari 3', text: 'Klik tombol AI Summary untuk meminta ringkasan kondisi halaman ini.' },
  { title: 'Langkah 2 dari 3', text: 'Baca ringkasan, grafik span instrumen, dan tabel status yang muncul.' },
  { title: 'Langkah 3 dari 3', text: 'Klik tombol close (X) untuk menutup ringkasan.' },
];

const getSemanticTone = (text: string, dark: boolean): string => {
  const lower = text.toLowerCase();
  const isBad = /🔴|\balarm\b|\bhi\b|\blo\b|\bkritis\b|\berror\b|\bgagal\b|\bbahaya\b|\boffline\b|\banomali\b|\btidak normal\b|\bmelebihi\b|\bdibawah batas\b/.test(lower);
  const isWarn = /🟠|\bwarning\b|\bperlu perhatian\b|\bwaspada\b|\brisiko\b|\btinggi\b|\brendah\b|\bdijeda\b|\bpaused\b/.test(lower);
  const isGood = /🟢|\bnormal\b|\boptimal\b|\bstabil\b|\baman\b|\bok\b|\baktif\b|\btidak ada alarm\b|\btidak ada anomali\b|\bsesuai batas\b/.test(lower);

  if (isBad && !/tidak ada[^.]*alarm|tidak ada[^.]*anomali|tidak ada[^.]*error/.test(lower)) {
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
            headings: [pageName, 'Tampilan 3D / P&ID 2D', 'Alarm Aktif', 'Log Proses'],
            components: ['AI Summary', 'Tampilan 3D', 'P&ID 2D', 'History Popup', 'Export Excel'],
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
    ...KEYS.map((k) => ({
      name: INST[k].tag,
      span: toPercent(summaryMetrics.values[k], RANGE[k]),
      color: alarmOf(k, summaryMetrics.values[k]) ? '#e11d48' : '#0d9488',
    })),
    {
      name: 'Level',
      span: summaryMetrics.levelPct,
      color: summaryMetrics.levelPct >= 80 || summaryMetrics.levelPct <= 20 ? '#d97706' : '#0d9488',
    },
  ];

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
                  % Span Instrumen &amp; Level V-101
                </p>
                <div className="w-full h-[110px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 6, right: 6, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={ui.grid} vertical={false} />
                      <XAxis dataKey="name" stroke={ui.axis} fontSize={10} fontFamily="monospace" />
                      <YAxis stroke={ui.axis} fontSize={10} domain={[0, 100]} fontFamily="monospace" />
                      <Tooltip
                        contentStyle={{ ...ui.tooltip, borderRadius: '4px', fontSize: '10px', fontFamily: 'monospace' }}
                        itemStyle={{ color: ui.tooltip.color }}
                        formatter={(val: any) => [`${val}%`, 'Span']}
                      />
                      <Bar dataKey="span" radius={[3, 3, 0, 0]} maxBarSize={38} isAnimationActive={false}>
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
                      <th className="text-left font-semibold px-2.5 py-1.5">Tag</th>
                      <th className="text-right font-semibold px-2.5 py-1.5">Nilai</th>
                      <th className="text-right font-semibold px-2.5 py-1.5">Sinyal</th>
                      <th className="text-right font-semibold px-2.5 py-1.5">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {KEYS.map((k) => {
                      const val = summaryMetrics.values[k];
                      const alm = alarmOf(k, val);
                      const statusTone = alm
                        ? dark ? 'text-rose-400' : 'text-rose-600'
                        : dark ? 'text-emerald-400' : 'text-emerald-700';
                      return (
                        <tr key={k} className={`border-t ${ui.divider}`}>
                          <td className="px-2.5 py-1.5 font-bold">{INST[k].tag}</td>
                          <td className="px-2.5 py-1.5 text-right">{val} {UNIT[k]}</td>
                          <td className="px-2.5 py-1.5 text-right">{calculateMA(val, RANGE[k])} mA</td>
                          <td className={`px-2.5 py-1.5 text-right font-bold ${statusTone}`}>{alm ?? 'OK'}</td>
                        </tr>
                      );
                    })}
                    <tr className={`border-t ${ui.divider}`}>
                      <td className="px-2.5 py-1.5 font-bold">V-101</td>
                      <td className="px-2.5 py-1.5 text-right">{summaryMetrics.levelPct}%</td>
                      <td className="px-2.5 py-1.5 text-right">{summaryMetrics.totalRows} log</td>
                      <td className={`px-2.5 py-1.5 text-right font-bold ${summaryMetrics.autoRefresh ? (dark ? 'text-emerald-400' : 'text-emerald-700') : (dark ? 'text-amber-300' : 'text-amber-600')}`}>
                        {summaryMetrics.autoRefresh ? 'LIVE' : 'PAUSED'}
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
          className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap border rounded px-3 py-1.5 text-xs font-bold font-mono uppercase tracking-wider transition-colors ${ui.btn}`}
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
  const [data, setData] = useState<IoTRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastRefetched, setLastRefetched] = useState<Date | null>(null);
  const [exporting, setExporting] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('3d');
  const [popups, setPopups] = useState<SensorKey[]>(KEYS);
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
  const levelPct = Math.round(levelOf(values) * 100);
  const open = (k: SensorKey) => setPopups((p) => [k, ...p.filter((x) => x !== k)]);
  const recent = timeline.slice(-8).reverse();

  const summaryMetrics = useMemo<VesselSummaryMetrics>(() => ({
    values,
    levelPct,
    alarms,
    autoRefresh,
    totalRows: timeline.length,
  }), [values.pressure, values.temperature, values.flow, levelPct, alarms.join(','), autoRefresh, timeline.length]);

  const getSnapshot = () => {
    const last = timeline.slice(-30);
    return [
      `Unit: Unit-01 Main Separator V-101, tampilan ${viewMode === '3d' ? '3D' : 'P&ID 2D'}`,
      `Pembaruan terakhir: ${lastRefetched ? lastRefetched.toLocaleTimeString('id-ID') : '-'}, auto refresh ${autoRefresh ? 'aktif' : 'dijeda'}`,
      ...KEYS.map((k) => `${INST[k].tag} ${INST[k].name}: ${values[k]} ${UNIT[k]} (${calculateMA(values[k], RANGE[k])} mA, ${toPercent(values[k], RANGE[k])}% span), batas normal ${LIMIT[k].lo}-${LIMIT[k].hi}, status ${alarmOf(k, values[k]) ?? 'normal'}`),
      `Estimasi level V-101: ${levelPct}%`,
      `Alarm aktif: ${alarms.length ? alarms.map((k) => `${INST[k].tag} ${alarmOf(k, values[k])}`).join(', ') : 'tidak ada'}`,
      ...KEYS.map((k) => {
        const v = last.map((r) => r[k]);
        return `Statistik ${INST[k].tag} (${v.length} data terakhir): min ${v.length ? Math.min(...v) : 0}, maks ${v.length ? Math.max(...v) : 0}, rata-rata ${v.length ? round1(v.reduce((a, b) => a + b, 0) / v.length) : 0}`;
      }),
      `Jumlah data tercatat: ${timeline.length}`,
    ].join('\n');
  };

  const getLiveData = () => {
    const last = timeline.slice(-30);
    return {
      unit: 'Unit-01 Main Separator V-101',
      viewMode,
      autoRefresh,
      levelPct,
      totalRows: timeline.length,
      activeAlarms: alarms.map((k) => ({
        tag: INST[k].tag,
        type: alarmOf(k, values[k]),
        value: values[k],
        unit: UNIT[k],
      })),
      instruments: KEYS.map((k) => {
        const v = last.map((r) => r[k]);
        return {
          key: k,
          tag: INST[k].tag,
          name: INST[k].name,
          value: values[k],
          unit: UNIT[k],
          mA: Number(toMA(values[k], RANGE[k]).toFixed(2)),
          spanPct: toPercent(values[k], RANGE[k]),
          limitLo: LIMIT[k].lo,
          limitHi: LIMIT[k].hi,
          status: alarmOf(k, values[k]) ?? 'OK',
          recentMin: v.length ? Math.min(...v) : 0,
          recentMax: v.length ? Math.max(...v) : 0,
          recentAvg: v.length ? round1(v.reduce((a, b) => a + b, 0) / v.length) : 0,
        };
      }),
    };
  };

  return (
    <div data-theme={dark ? 'dark' : 'light'} className="hmi font-mono antialiased selection:bg-teal-500/20 min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      <style>{`
        .hmi { color-scheme: light; --bg: #f8fafc; --panel: #ffffff; --sub: #f1f5f9; --btn: #ffffff; --btnh: #f1f5f9; --ink: #0f172a; --line: #e2e8f0; --soft: #e2e8f0; --val: #0f766e; --canvas: #f8fafc; --vessel: #ffffff; --bubble: #f0fdfa; --liquid: #5eead4; --range: #99f6e4; --pipe: #334155; --head: #ffffff; --headink: #1e293b; --headsub: #64748b; --headline: #e2e8f0; --accent: #0d9488; --accentink: #ffffff; --phead: #f1f5f9; --pheadink: #0f766e; }
        .hmi[data-theme=dark] { color-scheme: dark; --bg: #03080f; --panel: rgba(8,20,34,0.86); --sub: rgba(14,32,52,0.88); --btn: rgba(10,26,44,0.92); --btnh: rgba(20,52,80,0.96); --ink: #d6f6ff; --line: #1d5672; --soft: #12344a; --val: #3be8ff; --canvas: #050d18; --vessel: #0a1a2b; --bubble: #0b2034; --liquid: #0f6e9a; --range: #1b5a78; --pipe: #48c6ec; --head: rgba(4,12,22,0.94); --headink: #e6fbff; --headsub: #7fb6c9; --headline: #38e8ff; --accent: #38e8ff; --accentink: #02131d; --phead: #062a3d; --pheadink: #bff4ff; background-image: radial-gradient(900px 500px at 10% -10%, rgba(56,232,255,.16), transparent 60%), radial-gradient(700px 500px at 100% 0%, rgba(180,108,255,.14), transparent 60%), linear-gradient(rgba(56,232,255,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(56,232,255,.045) 1px, transparent 1px); background-size: auto, auto, 36px 36px, 36px 36px; background-attachment: fixed; }
        .hmi .card { box-shadow: 0 1px 2px rgba(15,23,42,.05), 0 10px 26px -18px rgba(15,23,42,.35); }
        .hmi[data-theme=dark] .card { box-shadow: 0 0 0 1px rgba(56,232,255,.08), 0 14px 40px -18px rgba(56,232,255,.45); }
        .hmi[data-theme=dark] .pop, .hmi[data-theme=dark] section.card { backdrop-filter: blur(6px); }
        .hmi[data-theme=dark] header.top { box-shadow: 0 0 28px rgba(56,232,255,.22); backdrop-filter: blur(6px); }
        .hmi[data-theme=dark] h1 { text-shadow: 0 0 14px rgba(56,232,255,.6); }
        .hmi[data-theme=dark] .tag { box-shadow: 0 0 14px rgba(56,232,255,.35); }
        .hmi[data-theme=dark] .glow { filter: drop-shadow(0 0 3px rgba(72,198,236,.7)); }
        .hmi[data-theme=dark] .phead { background: linear-gradient(90deg, #06324a, #0b1c33); border-bottom: 1px solid rgba(56,232,255,.35); }
        .hmi[data-theme=dark] button[aria-pressed=true] { box-shadow: 0 0 14px rgba(56,232,255,.55); }
        @keyframes pop { from { opacity: 0; transform: translateX(24px) scale(.96); } }
        .pop { animation: pop .35s ease-out backwards; }
        @keyframes sig { to { stroke-dashoffset: -24; } }
        .sig { animation: sig 1s linear infinite; }
        @media (prefers-reduced-motion: reduce) { .pop, .sig { animation: none; } }
      `}</style>

      <header className="top mx-3 mt-3 md:mx-6 md:mt-6 flex flex-wrap items-center justify-between gap-3 bg-[var(--head)] text-[var(--headink)] px-6 py-4 border border-[var(--headline)] rounded shadow-sm">
        <div>
          <h1 className="text-sm font-sans font-bold tracking-wider uppercase">Unit-01 Main Separator <span className="text-[var(--val)]">V-101</span></h1>
          <p className="text-xs text-[var(--headsub)]">Data simulasi, diperbarui {lastRefetched ? lastRefetched.toLocaleTimeString('id-ID') : '...'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['3d', '2d'] as ViewMode[]).map((m) => (
            <button key={m} type="button" aria-pressed={viewMode === m} onClick={() => setViewMode(m)}
              className={`${BTN} ${viewMode === m ? '!bg-[var(--accent)] !text-[var(--accentink)] !border-[var(--accent)]' : ''}`}>
              {m === '3d' ? 'Tampilan 3D' : 'P&ID 2D'}
            </button>
          ))}
          <AiSummary
            dark={dark}
            pageKey="hmi-vessel"
            pageName="Unit-01 Main Separator V-101"
            summaryMetrics={summaryMetrics}
            getSnapshot={getSnapshot}
            getLiveData={getLiveData}
          />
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

      <div role="status" className={`mx-3 md:mx-6 mt-6 rounded border border-[var(--line)] px-4 py-2 text-xs font-bold ${alarms.length || error ? 'bg-[#ffc43d] text-[#1c2226]' : 'bg-[var(--sub)]'}`}>
        {error ??
          (alarms.length
            ? `Alarm aktif: ${alarms.map((k) => `${INST[k].tag} ${alarmOf(k, values[k])} ${values[k]} ${UNIT[k]}`).join(', ')}`
            : 'Tidak ada alarm aktif')}
      </div>

      <main className="p-3 md:p-6 space-y-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:h-[760px]">
          <div className="card border border-[var(--line)] min-w-0 min-h-0 rounded overflow-hidden">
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

        <section className="card bg-[var(--panel)] border border-[var(--line)] overflow-x-auto rounded">
          <h2 className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-[var(--val)] bg-[var(--sub)] border-b border-[var(--line)]">Log proses, 8 data terbaru dari {timeline.length}</h2>
          <table className="w-full text-xs tabular-nums">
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
