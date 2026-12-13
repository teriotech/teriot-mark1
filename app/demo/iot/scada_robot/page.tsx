"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
  BarChart, Bar, Cell
} from "recharts";

// =====================================================================
// TIPE DATA
// =====================================================================
// Field utama sama dengan response API. Field opsional = detail simulasi.
interface MachineData {
  id: number;
  machine_no: string;
  count_no: number;
  product_name: string;
  user: string;
  timestamp?: string;
  seq_rawmat?: number;  // detik
  seq_welding?: number; // detik
  seq_finish?: number;  // detik
  idle?: number;        // detik (mesin berhenti)
  weld_points?: number;
}

type Status = "Good" | "Slow Speed" | "Downtime";
type DataSource = "sim" | "api";
type ViewMode = "2d" | "3d";

// =====================================================================
// ATURAN CYCLE TIME (sama dengan kode referensi)
// =====================================================================
const classify = (cycleTime: number): Status =>
  cycleTime > 60 ? "Downtime" : cycleTime >= 10 ? "Slow Speed" : "Good";

const STATUS_COLOR: Record<Status, string> = {
  Good: "#0d9488",
  "Slow Speed": "#d97706",
  Downtime: "#e11d48",
};

// true  = cycle time dihitung terhadap record sebelumnya DARI MESIN YANG SAMA
// false = persis kode referensi (record sebelumnya, mesin apa pun)
// Hasil keduanya identik jika hanya satu mesin yang dipilih.
const CYCLE_PER_MACHINE = true;

const MAX_CHART_POINTS = 120;
const MAX_ALERTS = 100;
const MAX_TABLE_ROWS = 50;
const POWER_COST_PER_HOUR = 500000;

// Fungsi untuk mengubah detik menjadi format Jam, Menit, Detik
const formatDuration = (totalSeconds: number) => {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);

  const parts = [];
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0 || parts.length === 0) parts.push(`${s}s`);

  return parts.join(" ");
};

// =====================================================================
// SIMULASI DATA
// =====================================================================
const MACHINES = ["ARM-WELD-01", "ARM-WELD-02", "ARM-WELD-03"];
const PRODUCTS = ["Door Panel RH", "Door Panel LH", "Hood Inner", "Roof Panel", "Floor Panel"];
// Shift 1: 06-14, Shift 2: 14-22, Shift 3: 22-06 (satu operator per cell)
const OPERATORS = [
  ["Budi", "Siti", "Joko"],
  ["Agus", "Dewi", "Rina"],
  ["Rizky", "Andi", "Fajar"],
];
const LOT_SIZE = 250;     // ganti model setiap 250 pcs
const WELD_POINTS = 8;
const MOTION_DOWNTIME = 8; // detik gerak robot pada cycle yang kena downtime
const SEQ_SPLIT = [0.32, 0.42, 0.26]; // porsi: ambil rawmat, welding, finish

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Timestamp waktu lokal (tanpa "Z") supaya filter tanggal & jam konsisten
const toLocalISO = (ms: number) => {
  const d = new Date(ms);
  return `${dateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
};

const operatorFor = (ms: number, machineIdx: number) => {
  const h = new Date(ms).getHours();
  const shift = h >= 6 && h < 14 ? 0 : h >= 14 && h < 22 ? 1 : 2;
  return OPERATORS[shift][machineIdx];
};
const productFor = (count: number, machineIdx: number) =>
  PRODUCTS[(Math.floor(count / LOT_SIZE) + machineIdx) % PRODUCTS.length];

// Random dengan seed: data tanggal yang sama selalu sama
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

// Distribusi: 90% Good (6.5-9.5s), 8.5% Slow (10-40s), 1.5% Downtime
const sampleDuration = (rnd: () => number, maxDowntime = 300) => {
  const r = rnd();
  if (r < 0.9) return 6.5 + rnd() * 3;
  if (r < 0.985) return 10 + rnd() * 30;
  return 62 + rnd() * (maxDowntime - 62);
};

const makeRecord = (
  machineIdx: number, ms: number, duration: number, count: number, pausedS = 0
): MachineData => {
  const motion = duration > 60 ? MOTION_DOWNTIME : duration;
  return {
    id: Math.round(ms) * 10 + machineIdx,
    machine_no: MACHINES[machineIdx],
    count_no: count,
    product_name: productFor(count - 1, machineIdx),
    user: operatorFor(ms, machineIdx),
    timestamp: toLocalISO(ms),
    seq_rawmat: motion * SEQ_SPLIT[0],
    seq_welding: motion * SEQ_SPLIT[1],
    seq_finish: motion * SEQ_SPLIT[2],
    idle: duration - motion + pausedS,
    weld_points: WELD_POINTS,
  };
};

// Jalankan produksi satu hari untuk satu mesin (24 jam, 3 shift)
const walkDay = (
  key: string, machineIdx: number, endMs: number,
  onRecord?: (ms: number, duration: number, count: number) => void
) => {
  const rnd = seededRandom(`${key}|${machineIdx}`);
  const [y, m, d] = key.split("-").map(Number);
  const start = new Date(y, m - 1, d).getTime();
  const limit = Math.min(endMs, start + 86400000);
  let t = start + rnd() * 5000;
  let count = 0;
  for (;;) {
    const duration = sampleDuration(rnd);
    if (t + duration * 1000 >= limit) break;
    t += duration * 1000;
    count++;
    onRecord?.(t, duration, count);
  }
  return count;
};

// Histori satu hari (hari ini = sampai halaman dibuka)
const simDayRecords = (key: string, sessionStart: number): MachineData[] => {
  const sessionKey = dateKey(new Date(sessionStart));
  if (!key || key > sessionKey) return [];
  const rows: MachineData[] = [];
  MACHINES.forEach((_, m) => {
    let last = 0;
    const count = walkDay(key, m, key === sessionKey ? sessionStart : Infinity, (ms, dur, c) => {
      rows.push(makeRecord(m, ms, dur, c));
      last = ms;
    });
    // record "jangkar" agar cycle live pertama dihitung dari saat halaman dibuka
    if (key === sessionKey) {
      const gap = last ? Math.min((sessionStart - last) / 1000, 9) : 8;
      rows.push(makeRecord(m, sessionStart, gap, count + 1));
    }
  });
  return rows.sort((a, b) => a.id - b.id);
};

// ---------- Engine produksi live ----------
interface LiveCycle {
  startMs: number;
  motionS: number;  // lama gerak robot
  stallAtS: number; // detik ke berapa robot berhenti (fault)
  stallS: number;   // lama berhenti
  pausedMs: number;
  pausedAt: number | null;
  count: number;
  nextSlow: boolean;
}

const newCycle = (startMs: number, count: number, forceSlow = false): LiveCycle => {
  const duration = forceSlow ? 18 + Math.random() * 12 : sampleDuration(Math.random, 90);
  const down = duration > 60;
  return {
    startMs,
    motionS: down ? MOTION_DOWNTIME : duration,
    stallAtS: down ? MOTION_DOWNTIME * 0.5 : 0,
    stallS: down ? duration - MOTION_DOWNTIME : 0,
    pausedMs: 0,
    pausedAt: null,
    count,
    nextSlow: false,
  };
};

const cycleElapsed = (c: LiveCycle, now: number) =>
  Math.max(0, ((c.pausedAt ?? now) - c.startMs - c.pausedMs) / 1000);

// State yang dibaca animasi 3D
interface CellState {
  phase: number;   // 0..1 posisi dalam 3 sequence
  elapsed: number; // detik
  stalled: boolean;
  paused: boolean;
  count: number;
  product: string;
  user: string;
}

const liveCellState = (c: LiveCycle, machineIdx: number, now: number): CellState => {
  const e = cycleElapsed(c, now);
  let motion = e;
  let stalled = false;
  if (c.stallS > 0 && e >= c.stallAtS) {
    if (e < c.stallAtS + c.stallS) { motion = c.stallAtS; stalled = true; }
    else motion = e - c.stallS;
  }
  const paused = c.pausedAt !== null;
  return {
    phase: Math.min(motion / c.motionS, 0.999),
    elapsed: e + (c.pausedMs + (paused ? now - (c.pausedAt as number) : 0)) / 1000,
    stalled,
    paused,
    count: c.count,
    product: productFor(c.count - 1, machineIdx),
    user: operatorFor(now, machineIdx),
  };
};

const sequenceOf = (phase: number) =>
  phase < SEQ_SPLIT[0] ? 0 : phase < SEQ_SPLIT[0] + SEQ_SPLIT[1] ? 1 : 2;
const SEQ_NAMES = ["Ambil Rawmat", "Welding", "Finish"];

// =====================================================================
// THREE.JS : ROBOT, CELL, ANIMASI
// =====================================================================
const PART_T = 0.07;
const PART_TOP = 1.02;          // tinggi permukaan part di jig
const RACK_Y = 0.6;
const L1 = 1.7;                 // panjang upper arm
const L2 = 1.6;                 // panjang forearm
const SHOULDER_Y = 1.2;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const RAW = V(-2.5, PART_TOP, -0.9);
const JIG = V(0, PART_TOP, 0);
const FIN = V(2.5, PART_TOP, -0.9);
const HOME_H = V(0, 2.35, -1.05);
const HOME_W = V(0, 2.2, 1.15);
const SPOTS: [number, number][] = [
  [-0.72, 0.42], [-0.24, 0.45], [0.24, 0.45], [0.72, 0.42],
  [0.77, 0.04], [0.45, -0.47], [-0.25, -0.47], [-0.73, 0.06],
];
const WELD_START = 0.355;
const WELD_SLOT = 0.043;

type Keyframe = [number, THREE.Vector3];

const smooth = (t: number) => t * t * (3 - 2 * t);

const sampleKeys = (keys: Keyframe[], p: number, out: THREE.Vector3) => {
  for (let i = 1; i < keys.length; i++) {
    if (p <= keys[i][0]) {
      const [p0, a] = keys[i - 1];
      const [p1, b] = keys[i];
      return out.lerpVectors(a, b, smooth((p - p0) / (p1 - p0 || 1)));
    }
  }
  return out.copy(keys[keys.length - 1][1]);
};

const up = (v: THREE.Vector3, y = 2.15) => V(v.x, y, v.z);

const handlingKeys = (finishTopY: number): Keyframe[] => {
  const fin = V(FIN.x, finishTopY, FIN.z);
  return [
    // Sequence 1: ambil rawmat -> taruh di jig
    [0, HOME_H], [0.07, up(RAW)], [0.125, RAW], [0.155, RAW], [0.2, up(RAW)],
    [0.265, up(JIG)], [0.31, JIG], [0.33, JIG], [0.4, HOME_H],
    // Sequence 2: menunggu welding
    [0.73, HOME_H],
    // Sequence 3: angkat hasil -> pallet finish
    [0.775, up(JIG)], [0.81, JIG], [0.83, JIG], [0.865, up(JIG)],
    [0.925, up(fin)], [0.955, fin], [0.97, fin], [1, HOME_H],
  ];
};

const weldKeys = (): Keyframe[] => {
  const keys: Keyframe[] = [[0, HOME_W], [0.325, HOME_W]];
  SPOTS.forEach(([x, z], i) => {
    const start = WELD_START + i * WELD_SLOT;
    const spot = V(x, PART_TOP + 0.015, z);
    keys.push([start + WELD_SLOT * 0.5, spot], [start + WELD_SLOT, spot]);
  });
  keys.push([0.74, HOME_W], [1, HOME_W]);
  return keys;
};

const std = (color: string, metalness = 0.35, roughness = 0.55) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness });

const addMesh = (
  parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material,
  x = 0, y = 0, z = 0
) => {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
};

// Robot 6-axis (disederhanakan) dengan inverse kinematics, tool selalu menghadap bawah
const buildRobot = (color: string, base: THREE.Vector3, toolLength: number) => {
  const paint = std(color, 0.3, 0.45);
  const dark = std("#1f2937", 0.6, 0.4);
  const root = new THREE.Group();
  root.position.copy(base);

  addMesh(root, new THREE.CylinderGeometry(0.42, 0.52, 0.3, 32), dark, 0, 0.15);
  const turret = new THREE.Group();
  root.add(turret);
  addMesh(turret, new THREE.CylinderGeometry(0.3, 0.36, 0.8, 24), paint, 0, 0.7);

  const joint = (parent: THREE.Object3D, radius: number, width: number) => {
    const m = addMesh(parent, new THREE.CylinderGeometry(radius, radius, width, 24), dark);
    m.rotation.z = Math.PI / 2;
  };

  const shoulder = new THREE.Group();
  shoulder.position.y = SHOULDER_Y;
  turret.add(shoulder);
  joint(shoulder, 0.24, 0.55);
  addMesh(shoulder, new THREE.BoxGeometry(0.26, L1, 0.3), paint, 0, L1 / 2);

  const elbow = new THREE.Group();
  elbow.position.y = L1;
  shoulder.add(elbow);
  joint(elbow, 0.19, 0.46);
  addMesh(elbow, new THREE.BoxGeometry(0.2, L2, 0.22), paint, 0, L2 / 2);

  const wrist = new THREE.Group();
  wrist.position.y = L2;
  elbow.add(wrist);
  joint(wrist, 0.11, 0.3);

  const tool = new THREE.Group();
  wrist.add(tool);

  const moveTo = (target: THREE.Vector3) => {
    const dx = target.x - base.x;
    const dz = target.z - base.z;
    const yaw = Math.atan2(dx, dz);
    const r = Math.hypot(dx, dz);
    const h = target.y + toolLength - SHOULDER_Y - base.y;
    const d = THREE.MathUtils.clamp(Math.hypot(r, h), Math.abs(L1 - L2) + 0.01, L1 + L2 - 0.001);
    const q2 = Math.acos(THREE.MathUtils.clamp((d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1));
    const q1 = Math.atan2(r, h) - Math.atan2(L2 * Math.sin(q2), L1 + L2 * Math.cos(q2));
    turret.rotation.y = yaw;
    shoulder.rotation.x = q1;
    elbow.rotation.x = q2;
    wrist.rotation.x = Math.PI - q1 - q2;
    tool.rotation.y = yaw; // gripper tetap sejajar part
  };

  return { root, tool, moveTo };
};

// Panel pintu mobil, origin di permukaan atas
const buildPartGeometry = () => {
  const shape = new THREE.Shape();
  shape.moveTo(-0.85, 0.55);
  shape.lineTo(0.85, 0.55);
  shape.lineTo(0.85, -0.45);
  shape.lineTo(0.75, -0.55);
  shape.lineTo(-0.35, -0.55);
  shape.lineTo(-0.85, -0.05);
  shape.closePath();
  const win = new THREE.Path();
  win.moveTo(-0.6, -0.07);
  win.lineTo(0.68, -0.07);
  win.lineTo(0.68, -0.39);
  win.lineTo(-0.28, -0.39);
  win.closePath();
  shape.holes.push(win);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: PART_T - 0.008, bevelEnabled: false });
  geo.rotateX(Math.PI / 2);
  return geo;
};

const makeLabel = (text: string) => {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "rgba(15,23,42,0.85)";
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = "#5eead4";
  ctx.font = "bold 42px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 50);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture }));
  sprite.scale.set(1.25, 0.235, 1);
  return sprite;
};

const CAMERA_VIEWS: Record<string, [number, number, number]> = {
  Iso: [5.6, 5.0, 5.4],
  Atas: [0, 9.5, 0.01],
  Samping: [8.2, 2.8, 0.01],
};

function createRobotCell(container: HTMLDivElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.domElement.style.display = "block";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(...CAMERA_VIEWS.Iso);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.9, 0);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2.05;
  controls.minDistance = 3;
  controls.maxDistance = 18;

  scene.add(new THREE.HemisphereLight("#ffffff", "#64748b", 1.6));
  const sun = new THREE.DirectionalLight("#ffffff", 1.7);
  sun.position.set(4, 8, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
  scene.add(sun);

  // Lantai + grid
  const floorMat = std("#e2e8f0", 0, 0.95);
  const floor = addMesh(scene, new THREE.PlaneGeometry(10, 8), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  const grid = new THREE.GridHelper(10, 20, "#ffffff", "#ffffff");
  grid.scale.z = 0.8;
  grid.position.y = 0.003;
  const gridMat = grid.material as THREE.LineBasicMaterial;
  gridMat.vertexColors = false;
  scene.add(grid);

  // Garis area aman + pagar pengaman
  const yellow = std("#eab308", 0.1, 0.7);
  [-3.7, 3.3].forEach((z) => addMesh(scene, new THREE.BoxGeometry(8.4, 0.01, 0.08), yellow, 0, 0.008, z));
  [-4.2, 4.2].forEach((x) => addMesh(scene, new THREE.BoxGeometry(0.08, 0.01, 7), yellow, x, 0.008, -0.2));
  const post = new THREE.BoxGeometry(0.08, 1.5, 0.08);
  for (let x = -4.5; x <= 4.5; x += 1.5) addMesh(scene, post, yellow, x, 0.75, -3.85);
  [0.55, 1.45].forEach((y) => addMesh(scene, new THREE.BoxGeometry(9.1, 0.05, 0.05), yellow, 0, y, -3.85));

  // Meja rawmat, jig welding, pallet finish
  const steel = std("#64748b", 0.7, 0.35);
  const wood = std("#b45309", 0.05, 0.85);
  const table = (x: number, z: number, h: number, w: number, d: number, mat: THREE.Material) => {
    addMesh(scene, new THREE.BoxGeometry(w, 0.08, d), mat, x, h - 0.04, z);
    [-1, 1].forEach((sx) => [-1, 1].forEach((sz) =>
      addMesh(scene, new THREE.BoxGeometry(0.1, h - 0.08, 0.1), steel,
        x + sx * (w / 2 - 0.1), (h - 0.08) / 2, z + sz * (d / 2 - 0.1))));
  };
  table(RAW.x, RAW.z, RACK_Y, 2, 1.35, steel);
  table(FIN.x, FIN.z, RACK_Y, 2, 1.35, wood);
  table(0, 0, PART_TOP - PART_T, 2.05, 1.3, std("#334155", 0.6, 0.4));
  const clamp = std("#2563eb", 0.4, 0.5);
  [-0.95, 0.95].forEach((x) => [-0.3, 0.3].forEach((z) =>
    addMesh(scene, new THREE.BoxGeometry(0.12, 0.14, 0.18), clamp, x, PART_TOP - 0.01, z)));

  ([["1 RAWMAT", RAW.x, 1.75, RAW.z - 0.7], ["2 WELDING", 0, 0.35, 0.75], ["3 FINISH", FIN.x, 1.75, FIN.z - 0.7]] as const)
    .forEach(([text, x, y, z]) => {
      const label = makeLabel(text);
      label.position.set(x, y, z);
      scene.add(label);
    });

  // Lampu tower (hijau / kuning / merah)
  addMesh(scene, new THREE.CylinderGeometry(0.04, 0.04, 2, 12), steel, 1.5, 1, -3.1);
  const lamps = (["#22c55e", "#f59e0b", "#ef4444"] as const).map((color, i) => {
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.05 });
    addMesh(scene, new THREE.CylinderGeometry(0.13, 0.13, 0.18, 20), mat, 1.5, 2.1 + i * 0.2, -3.1);
    return mat;
  });

  // Robot: handling (gripper vakum) & welding (torch)
  const handler = buildRobot("#f97316", V(0, 0, -2.15), 0.5);
  const welder = buildRobot("#facc15", V(0, 0, 2.15), 0.6);
  scene.add(handler.root, welder.root);

  const metal = std("#334155", 0.8, 0.3);
  addMesh(handler.tool, new THREE.CylinderGeometry(0.06, 0.06, 0.38, 12), metal, 0, 0.19);
  addMesh(handler.tool, new THREE.BoxGeometry(1.1, 0.06, 0.08), metal, 0, 0.39);
  addMesh(handler.tool, new THREE.BoxGeometry(0.08, 0.06, 0.7), metal, 0, 0.39);
  const cup = new THREE.CylinderGeometry(0.07, 0.085, 0.09, 16);
  const rubber = std("#111827", 0.1, 0.8);
  [[-0.5, 0], [0.5, 0], [0, -0.3], [0, 0.3]].forEach(([x, z]) =>
    addMesh(handler.tool, cup, rubber, x, 0.455, z));

  addMesh(welder.tool, new THREE.CylinderGeometry(0.09, 0.09, 0.3, 16), metal, 0, 0.15);
  addMesh(welder.tool, new THREE.CylinderGeometry(0.05, 0.035, 0.22, 16), std("#b87333", 0.9, 0.3), 0, 0.4);
  addMesh(welder.tool, new THREE.CylinderGeometry(0.018, 0.008, 0.1, 8), metal, 0, 0.55);

  // Part aktif + titik las
  const partGeo = buildPartGeometry();
  const partMat = std("#94a3b8", 0.75, 0.32);
  const finishedMat = std("#7dd3c0", 0.6, 0.35);
  const part = new THREE.Group();
  addMesh(part, partGeo, partMat);
  const dotGeo = new THREE.SphereGeometry(0.035, 12, 8);
  const dots = SPOTS.map(([x, z]) => {
    const mat = new THREE.MeshStandardMaterial({ color: "#1f2937", emissive: "#ff6a00", emissiveIntensity: 0 });
    const dot = addMesh(part, dotGeo, mat, x, 0.008, z);
    dot.scale.y = 0.35;
    dot.visible = false;
    return { dot, mat };
  });
  scene.add(part);

  // Tumpukan rawmat (5) dan hasil jadi (maks 5)
  const stack = (x: number, z: number, mat: THREE.Material) =>
    Array.from({ length: 5 }, (_, i) => addMesh(scene, partGeo, mat, x, RACK_Y + (i + 1) * PART_T, z));
  stack(RAW.x, RAW.z, partMat);
  const finishedStack = stack(FIN.x, FIN.z, finishedMat);

  // Percikan las
  const SPARKS = 140;
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkVel = new Float32Array(SPARKS * 3);
  const sparkLife = new Float32Array(SPARKS);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: "#ff8a00", size: 0.05 }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  const arc = new THREE.PointLight("#ffb347", 0, 4);
  scene.add(arc);
  const flash = addMesh(scene, new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshBasicMaterial({ color: "#fff7cc" }));
  flash.castShadow = false;

  const wKeys = weldKeys();
  const hTip = new THREE.Vector3();
  const wTip = new THREE.Vector3();

  const update = (s: CellState, dt: number, now: number) => {
    const p = s.phase;
    const finishedBelow = (s.count - 1) % 6;
    const finishTopY = RACK_Y + (finishedBelow + 1) * PART_T;

    sampleKeys(handlingKeys(finishTopY), p, hTip);
    sampleKeys(wKeys, p, wTip);
    // sedikit angkat torch saat pindah antar titik
    const slot = (p - WELD_START) / WELD_SLOT;
    if (slot > 1 && slot < SPOTS.length && slot % 1 < 0.5) wTip.y += Math.sin((slot % 1) * 2 * Math.PI) * 0.14;
    handler.moveTo(hTip);
    welder.moveTo(wTip);

    finishedStack.forEach((m, i) => (m.visible = i < finishedBelow));

    if (p < 0.14) part.position.copy(RAW);
    else if (p < 0.315) part.position.copy(hTip);
    else if (p < 0.82) part.position.copy(JIG);
    else if (p < 0.96) part.position.copy(hTip);
    else part.position.set(FIN.x, finishTopY, FIN.z);

    dots.forEach(({ dot, mat }, i) => {
      const hit = WELD_START + i * WELD_SLOT + WELD_SLOT * 0.5;
      dot.visible = p >= hit;
      mat.emissiveIntensity = dot.visible ? Math.max(0, 1.6 - (p - hit) * 14) : 0;
    });

    const inSlot = slot >= 0 && slot < SPOTS.length && slot % 1 >= 0.5;
    const welding = inSlot && !s.stalled && !s.paused;
    arc.position.set(wTip.x, wTip.y + 0.15, wTip.z);
    arc.intensity = welding ? 6 + Math.random() * 10 : 0;
    flash.visible = welding;
    flash.position.copy(wTip);
    flash.scale.setScalar(0.6 + Math.random());

    for (let i = 0; i < SPARKS; i++) {
      const k = i * 3;
      sparkLife[i] -= dt;
      if (sparkLife[i] <= 0) {
        if (welding && Math.random() < 0.3) {
          sparkLife[i] = 0.2 + Math.random() * 0.4;
          sparkPos.set([wTip.x, wTip.y, wTip.z], k);
          sparkVel.set([(Math.random() - 0.5) * 2.4, Math.random() * 1.8, (Math.random() - 0.5) * 2.4], k);
        } else sparkPos[k + 1] = -10;
        continue;
      }
      sparkVel[k + 1] -= 7 * dt;
      for (let j = 0; j < 3; j++) sparkPos[k + j] += sparkVel[k + j] * dt;
    }
    sparkGeo.attributes.position.needsUpdate = true;

    const status = classify(s.elapsed);
    const blink = Math.sin(now / 130) > 0 ? 1.4 : 0.15;
    lamps[0].emissiveIntensity = status === "Good" && !s.paused ? 1 : 0.05;
    lamps[1].emissiveIntensity = status === "Slow Speed" && !s.paused ? 1 : 0.05;
    lamps[2].emissiveIntensity = status === "Downtime" || s.paused ? blink : 0.05;
    // lampu mati dibuat gelap supaya jelas mana yang aktif
    lamps.forEach((m) => m.color.copy(m.emissive).multiplyScalar(m.emissiveIntensity > 0.5 ? 1 : 0.18));

    controls.update();
    renderer.render(scene, camera);
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.fov = w / h < 1.2 ? 58 : 42;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  return {
    update,
    setTheme(dark: boolean) {
      scene.background = new THREE.Color(dark ? "#020617" : "#f8fafc");
      floorMat.color.set(dark ? "#111c33" : "#e2e8f0");
      gridMat.color.set(dark ? "#2b3b59" : "#c3cfdd");
    },
    setView(name: string) {
      camera.position.set(...CAMERA_VIEWS[name]);
      controls.update();
    },
    dispose() {
      observer.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        mats.forEach((mat) => {
          (mat as THREE.SpriteMaterial).map?.dispose();
          mat.dispose();
        });
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

// =====================================================================
// TEMA
// =====================================================================
const THEMES = {
  light: {
    page: "bg-slate-50 text-slate-900",
    card: "bg-white border-slate-200",
    title: "text-slate-800",
    muted: "text-slate-500",
    accent: "text-teal-700",
    divider: "border-slate-100",
    input: "bg-white border-slate-300 text-slate-700",
    row: "bg-slate-50 border-slate-200 hover:bg-slate-100",
    track: "bg-slate-200",
    grid: "#e2e8f0", axis: "#64748b", cursor: "#f1f5f9", emptyBar: "#f1f5f9",
    tooltip: { backgroundColor: "#ffffff", borderColor: "#e2e8f0", color: "#0f172a" },
  },
  dark: {
    page: "bg-slate-950 text-slate-100",
    card: "bg-slate-900 border-slate-800",
    title: "text-slate-100",
    muted: "text-slate-400",
    accent: "text-teal-400",
    divider: "border-slate-800",
    input: "bg-slate-900 border-slate-700 text-slate-200",
    row: "bg-slate-800/60 border-slate-700 hover:bg-slate-800",
    track: "bg-slate-700",
    grid: "#1e293b", axis: "#94a3b8", cursor: "#1e293b", emptyBar: "#1e293b",
    tooltip: { backgroundColor: "#0f172a", borderColor: "#334155", color: "#e2e8f0" },
  },
};
type UI = (typeof THEMES)["light"];

// =====================================================================
// KOMPONEN 3D
// =====================================================================
function RobotCell3D({
  ui, dark, getState, machineName, controlsSlot, children,
}: {
  ui: UI;
  dark: boolean;
  getState: (now: number) => CellState;
  machineName: string;
  controlsSlot?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const cellRef = useRef<ReturnType<typeof createRobotCell> | null>(null);
  const getStateRef = useRef(getState);
  getStateRef.current = getState;
  const [hud, setHud] = useState<CellState>(() => getState(Date.now()));
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    if (!hostRef.current) return;
    let cell: ReturnType<typeof createRobotCell>;
    try {
      cell = createRobotCell(hostRef.current);
    } catch (e) {
      console.error(e);
      setWebglError(true);
      return;
    }
    cellRef.current = cell;
    let frame = 0;
    let prev = performance.now();
    let lastHud = 0;
    const loop = (t: number) => {
      const dt = Math.min((t - prev) / 1000, 0.05);
      prev = t;
      const now = Date.now();
      const state = getStateRef.current(now);
      cell.update(state, dt, now);
      if (t - lastHud > 120) {
        lastHud = t;
        setHud(state);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      cell.dispose();
      cellRef.current = null;
    };
  }, []);

  useEffect(() => {
    cellRef.current?.setTheme(dark);
  }, [dark]);

  const status = classify(hud.elapsed);
  const seq = sequenceOf(hud.phase);
  const bounds = [0, SEQ_SPLIT[0], SEQ_SPLIT[0] + SEQ_SPLIT[1], 1];
  const weldsDone = Math.max(0, Math.min(WELD_POINTS,
    Math.floor((hud.phase - WELD_START - WELD_SLOT * 0.5) / WELD_SLOT) + 1));
  const badge = hud.paused ? "STOP" : status === "Downtime" ? "DOWNTIME" : hud.stalled ? "BERHENTI" : status.toUpperCase();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className={`lg:col-span-2 border rounded shadow-sm p-4 flex flex-col gap-3 ${ui.card}`}>
        <div className={`flex flex-wrap justify-between items-center gap-2 border-b pb-2 ${ui.divider}`}>
          <h3 className={`text-xs font-bold uppercase tracking-wider font-mono ${ui.accent}`}>3D Welding Cell : {machineName}</h3>
          <div className="flex gap-1">
            {Object.keys(CAMERA_VIEWS).map((v) => (
              <button key={v} onClick={() => cellRef.current?.setView(v)}
                className={`border rounded px-2 py-1 text-[10px] font-mono ${ui.input}`}>{v}</button>
            ))}
          </div>
        </div>
        <div className="relative w-full h-[380px] md:h-[520px] rounded overflow-hidden">
          <div ref={hostRef} className="absolute inset-0" />
          <span className="absolute top-3 left-3 rounded px-2.5 py-1 text-[11px] font-bold font-mono text-white"
            style={{ backgroundColor: hud.paused ? STATUS_COLOR.Downtime : hud.stalled && status === "Good" ? STATUS_COLOR["Slow Speed"] : STATUS_COLOR[status] }}>
            {badge} • {hud.elapsed.toFixed(1)}s
          </span>
          <span className={`absolute bottom-2 right-3 text-[10px] font-mono pointer-events-none ${ui.muted}`}>
            drag = putar • scroll = zoom
          </span>
          {webglError && (
            <div className={`absolute inset-0 flex items-center justify-center text-xs font-mono ${ui.muted}`}>
              Browser ini tidak mendukung WebGL.
            </div>
          )}
        </div>
        {controlsSlot}
      </div>

      <div className="flex flex-col gap-4">
        <div className={`border rounded shadow-sm p-5 font-mono ${ui.card}`}>
          <h3 className={`text-xs font-bold uppercase tracking-wider border-b pb-2 mb-3 ${ui.accent} ${ui.divider}`}>Sequence Berjalan</h3>
          <div className="space-y-3">
            {SEQ_NAMES.map((name, i) => {
              const pct = Math.max(0, Math.min(1, (hud.phase - bounds[i]) / (bounds[i + 1] - bounds[i]))) * 100;
              return (
                <div key={name}>
                  <div className={`flex justify-between text-[11px] mb-1 ${seq === i ? `font-bold ${ui.title}` : ui.muted}`}>
                    <span>{i + 1}. {name}{i === 1 ? ` (${weldsDone}/${WELD_POINTS} titik)` : ""}</span>
                    <span>{Math.round(pct)}%</span>
                  </div>
                  <div className={`h-1.5 rounded ${ui.track}`}>
                    <div className="h-1.5 rounded" style={{ width: `${pct}%`, backgroundColor: STATUS_COLOR[status] }} />
                  </div>
                </div>
              );
            })}
          </div>
          <dl className={`grid grid-cols-2 gap-y-1 text-[11px] mt-4 ${ui.muted}`}>
            <dt>Produk</dt><dd className={`text-right ${ui.title}`}>{hud.product}</dd>
            <dt>Operator</dt><dd className={`text-right ${ui.title}`}>{hud.user}</dd>
            <dt>Count No</dt><dd className={`text-right ${ui.title}`}>{hud.count}</dd>
          </dl>
        </div>
        {children}
      </div>
    </div>
  );
}

// =====================================================================
// HALAMAN DASHBOARD
// =====================================================================
export default function DashboardPage() {
  const [source, setSource] = useState<DataSource>("sim");
  const [view, setView] = useState<ViewMode>("3d");
  const [dark, setDark] = useState(false);
  const [apiData, setApiData] = useState<MachineData[]>([]);
  const [apiError, setApiError] = useState(false);
  const [liveData, setLiveData] = useState<MachineData[]>([]);
  const [sessionStart, setSessionStart] = useState<number | null>(null);
  const [, setControlTick] = useState(0);

  // Filter States
  const [selectedDate, setSelectedDate] = useState<string>(() => dateKey(new Date())); // tanggal lokal
  const [selectedMachine, setSelectedMachine] = useState<string>("All");
  const [timeFilter, setTimeFilter] = useState<string>("daily");

  const cyclesRef = useRef<LiveCycle[]>([]);
  const countCache = useRef(new Map<string, number>());
  const ui = dark ? THEMES.dark : THEMES.light;

  // Preferensi tema (tampilan selalu dibuka dalam 3D)
  useEffect(() => {
    try {
      setDark(localStorage.getItem("press-theme") === "dark");
    } catch { /* storage diblokir */ }
  }, []);
  const toggleTheme = () => {
    setDark(!dark);
    try { localStorage.setItem("press-theme", dark ? "light" : "dark"); } catch { /* abaikan */ }
  };

  // Engine simulasi: berjalan terus, terlepas dari tampilan 2D/3D
  useEffect(() => {
    const start = Date.now();
    const key = dateKey(new Date(start));
    cyclesRef.current = MACHINES.map((_, m) => {
      const done = walkDay(key, m, start) + 1;
      return newCycle(start, done + 1);
    });
    setSessionStart(start);

    const id = setInterval(() => {
      const now = Date.now();
      const emitted: MachineData[] = [];
      cyclesRef.current.forEach((c, m) => {
        let cur = c;
        while (cur.pausedAt === null) {
          const activeS = cur.motionS + cur.stallS;
          const end = cur.startMs + activeS * 1000 + cur.pausedMs;
          if (now < end) break;
          emitted.push(makeRecord(m, end, activeS, cur.count, cur.pausedMs / 1000));
          cur = newCycle(end, cur.count + 1, cur.nextSlow);
        }
        cyclesRef.current[m] = cur;
      });
      if (emitted.length) setLiveData((prev) => [...prev, ...emitted.sort((a, b) => a.id - b.id)]);
    }, 200);
    return () => clearInterval(id);
  }, []);

  // Fetch Data dari API setiap 10 detik (mode API)
  useEffect(() => {
    if (source !== "api") return;
    const fetchData = async () => {
      try {
        const res = await fetch("/api/machine_press");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: MachineData[] = await res.json();
        data.sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime());
        setApiData(data);
        setApiError(false);
      } catch (error) {
        console.error("Failed to fetch data:", error);
        setApiError(true);
      }
    };
    fetchData();
    const intervalId = setInterval(fetchData, 10000);
    return () => clearInterval(intervalId);
  }, [source]);

  const simHistory = useMemo(
    () => (sessionStart ? simDayRecords(selectedDate, sessionStart) : []),
    [selectedDate, sessionStart]
  );

  const rawData = useMemo(() => {
    if (source === "api") return apiData;
    return simHistory.concat(liveData.filter((d) => d.timestamp!.startsWith(selectedDate)));
  }, [source, apiData, simHistory, liveData, selectedDate]);

  const machineList = useMemo(() => {
    const machines = source === "sim"
      ? MACHINES
      : Array.from(new Set(rawData.map((d) => d.machine_no).filter(Boolean)));
    return ["All", ...machines];
  }, [rawData, source]);

  // Proses Data berdasarkan Filter (Date & Machine)
  const processedData = useMemo(() => {
    const filtered = rawData.filter((d) => {
      const dateMatch = d.timestamp ? d.timestamp.startsWith(selectedDate) : false;
      const machineMatch = selectedMachine === "All" || d.machine_no === selectedMachine;
      return dateMatch && machineMatch;
    });

    const prevTime: Record<string, number> = {};
    const cycles = new Array<number>(filtered.length);
    let totalDowntimeCount = 0;
    for (let i = 0; i < filtered.length; i++) {
      const key = CYCLE_PER_MACHINE ? filtered[i].machine_no : "all";
      const current = new Date(filtered[i].timestamp || 0).getTime();
      cycles[i] = key in prevTime ? (current - prevTime[key]) / 1000 : 0;
      prevTime[key] = current;
      if (cycles[i] > 60) totalDowntimeCount++;
    }

    const timeOf = (d: MachineData, seconds = true) =>
      d.timestamp
        ? new Date(d.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", ...(seconds ? { second: "2-digit" as const } : {}) })
        : "-";

    const chartData = [];
    for (let i = Math.max(0, filtered.length - MAX_CHART_POINTS); i < filtered.length; i++) {
      const status = classify(cycles[i]);
      chartData.push({
        time: timeOf(filtered[i], false),
        cycleTime: Math.round(cycles[i]),
        status,
        color: STATUS_COLOR[status],
      });
    }

    const alerts = [];
    for (let i = filtered.length - 1; i >= 0 && alerts.length < MAX_ALERTS; i--) {
      const status = classify(cycles[i]);
      if (status === "Good") continue;
      const d = filtered[i];
      alerts.push({
        id: d.id,
        time: timeOf(d),
        msg: status === "Downtime"
          ? `Downtime detected (${formatDuration(cycles[i])})`
          : `Slow speed (${Math.round(cycles[i])}s)`,
        product: d.product_name || "Unknown",
        user: d.user || "Unknown",
        machine: d.machine_no,
        type: status === "Downtime" ? "error" : "warning",
      });
    }

    const rows = [];
    for (let i = filtered.length - 1; i >= 0 && rows.length < MAX_TABLE_ROWS; i--) {
      rows.push({ ...filtered[i], time: timeOf(filtered[i]), cycleTime: cycles[i], status: classify(cycles[i]) });
    }

    const totalOutput = filtered.length;
    const activeUsers = Array.from(new Set(filtered.map((d) => d.user).filter(Boolean)));
    const downtimeRate = totalOutput > 0 ? ((totalDowntimeCount / totalOutput) * 100).toFixed(1) : "0.0";

    let electricityCost = 0;
    if (filtered.length > 1) {
      const firstTime = new Date(filtered[0].timestamp!).getTime();
      const lastTime = new Date(filtered[filtered.length - 1].timestamp!).getTime();
      electricityCost = Math.max(0, ((lastTime - firstTime) / 3600000) * POWER_COST_PER_HOUR);
    }

    return { filtered, cycles, chartData, alerts, rows, totalOutput, activeUsers, downtimeRate, electricityCost };
  }, [rawData, selectedDate, selectedMachine]);

  // Data untuk bottom chart
  const bottomChartData = useMemo(() => {
    const machineFiltered = rawData.filter((d) => selectedMachine === "All" || d.machine_no === selectedMachine);
    const targetDate = new Date(`${selectedDate}T00:00:00`);
    const targetYear = targetDate.getFullYear();
    const targetMonth = targetDate.getMonth();
    if (Number.isNaN(targetYear)) return [];

    // jumlah produksi satu tanggal
    const perDay = new Map<string, number>();
    const source_ = source === "sim" ? liveData : machineFiltered;
    source_.forEach((d) => {
      if (!d.timestamp || (selectedMachine !== "All" && d.machine_no !== selectedMachine)) return;
      const k = source === "sim" ? d.timestamp.slice(0, 10) : dateKey(new Date(d.timestamp));
      perDay.set(k, (perDay.get(k) || 0) + 1);
    });
    const qtyOn = (date: Date) => {
      const key = dateKey(date);
      let qty = perDay.get(key) || 0;
      if (source === "sim" && sessionStart) {
        const sessionKey = dateKey(new Date(sessionStart));
        if (key <= sessionKey) {
          MACHINES.forEach((name, m) => {
            if (selectedMachine !== "All" && selectedMachine !== name) return;
            const cacheKey = `${key}|${m}|${sessionStart}`;
            let n = countCache.current.get(cacheKey);
            if (n === undefined) {
              const today = key === sessionKey;
              n = walkDay(key, m, today ? sessionStart : Infinity) + (today ? 1 : 0);
              countCache.current.set(cacheKey, n);
            }
            qty += n;
          });
        }
      }
      return qty;
    };

    if (timeFilter === "daily") {
      const result = Array.from({ length: 24 }, (_, i) => ({ label: `${pad(i)}:00`, qty: 0 }));
      machineFiltered.forEach((d) => {
        if (d.timestamp?.startsWith(selectedDate)) result[new Date(d.timestamp).getHours()].qty += 1;
      });
      return result;
    }
    if (timeFilter === "weekly") {
      const monday = targetDate.getDate() - ((targetDate.getDay() + 6) % 7);
      return ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"].map((label, i) => ({
        label, qty: qtyOn(new Date(targetYear, targetMonth, monday + i)),
      }));
    }
    if (timeFilter === "monthly") {
      const days = new Date(targetYear, targetMonth + 1, 0).getDate();
      return Array.from({ length: days }, (_, i) => ({
        label: `${i + 1}`, qty: qtyOn(new Date(targetYear, targetMonth, i + 1)),
      }));
    }
    return ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Ags", "Sep", "Okt", "Nov", "Des"].map((label, month) => {
      let qty = 0;
      const days = new Date(targetYear, month + 1, 0).getDate();
      for (let day = 1; day <= days; day++) qty += qtyOn(new Date(targetYear, month, day));
      return { label, qty };
    });
  }, [rawData, liveData, source, sessionStart, selectedMachine, selectedDate, timeFilter]);

  const hasBottomChartData = bottomChartData.some((d) => d.qty > 0);

  // ---------- 3D ----------
  const cellIdx = Math.max(0, machineList.indexOf(selectedMachine) - 1);
  const cellName = machineList[cellIdx + 1] || "-";

  const apiCell = useMemo(() => {
    const rows = apiData.filter((d) => d.machine_no === cellName && d.timestamp);
    const last = rows[rows.length - 1];
    const prev = rows[rows.length - 2];
    const lastMs = last ? new Date(last.timestamp!).getTime() : 0;
    return { last, lastMs, cycle: prev ? (lastMs - new Date(prev.timestamp!).getTime()) / 1000 : 8 };
  }, [apiData, cellName]);

  const getCellState = useCallback((now: number): CellState => {
    if (source === "sim") {
      const c = cyclesRef.current[cellIdx];
      if (c) return liveCellState(c, cellIdx, now);
    }
    // Mode API: gerak mengikuti cycle time terakhir, berhenti jika > 60s tanpa data
    const { last, lastMs, cycle } = apiCell;
    const since = last ? Math.max(0, (now - lastMs) / 1000) : 0;
    const stalled = !last || since > 60;
    const period = Math.min(Math.max(cycle, 6), 60);
    return {
      phase: stalled ? 0.5 : (since % period) / period,
      elapsed: since,
      stalled,
      paused: false,
      count: last?.count_no || 1,
      product: last?.product_name || "-",
      user: last?.user || "-",
    };
  }, [source, cellIdx, apiCell]);

  const controlCycle = (action: "stop" | "slow" | "down") => {
    const c = cyclesRef.current[cellIdx];
    if (!c) return;
    const now = Date.now();
    if (action === "stop") {
      if (c.pausedAt === null) c.pausedAt = now;
      else { c.pausedMs += now - c.pausedAt; c.pausedAt = null; }
    } else if (action === "slow") {
      c.nextSlow = true;
    } else if (c.stallS === 0) {
      c.stallAtS = Math.min(cycleElapsed(c, now), c.motionS * 0.99);
      c.stallS = 65;
    }
    setControlTick((n) => n + 1);
  };

  const exportCsv = () => {
    const head = "timestamp,machine_no,count_no,product_name,user,seq_rawmat_s,seq_welding_s,seq_finish_s,idle_s,weld_points,cycle_time_s,status";
    const n = (v?: number) => (v === undefined ? "" : v.toFixed(2));
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = processedData.filtered.map((d, i) => [
      d.timestamp, q(d.machine_no), d.count_no, q(d.product_name), q(d.user),
      n(d.seq_rawmat), n(d.seq_welding), n(d.seq_finish), n(d.idle), d.weld_points ?? "",
      n(processedData.cycles[i]), classify(processedData.cycles[i]),
    ].join(","));
    const url = URL.createObjectURL(new Blob([[head, ...lines].join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `welding-${selectedDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!sessionStart) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-teal-600 font-mono font-bold tracking-widest uppercase text-xs">
        Loading Dashboard...
      </div>
    );
  }

  const CustomDot = (props: any) => {
    const { cx, cy, payload } = props;
    return <circle cx={cx} cy={cy} r={3.5} fill={payload.color} stroke={dark ? "#0f172a" : "#ffffff"} strokeWidth={1.5} />;
  };

  const tooltipStyle = { ...ui.tooltip, borderRadius: "4px", fontSize: "11px", fontFamily: "monospace" };
  const card = `border rounded shadow-sm ${ui.card}`;
  const heading = `text-xs font-bold uppercase tracking-wider font-mono ${ui.accent}`;
  const statTitle = `text-[11px] font-bold uppercase tracking-wider font-mono border-b pb-1.5 mb-2 ${ui.accent} ${ui.divider}`;
  const field = `border text-xs rounded px-3 py-2 focus:outline-none focus:border-teal-500 font-mono shadow-sm ${ui.input}`;
  const segment = (active: boolean) =>
    `px-3 py-2 text-xs font-mono ${active ? "bg-teal-600 text-white" : ui.input}`;
  const liveCycle = cyclesRef.current[cellIdx];

  const alertPanel = (
    <div className={`${card} p-5 flex flex-col h-[350px]`}>
      <h3 className={`${heading} border-b pb-2 mb-4 ${ui.divider}`}>Cycle Time Alerts</h3>
      <div className="space-y-2.5 flex-1 overflow-y-auto pr-2">
        {processedData.alerts.length > 0 ? (
          processedData.alerts.map((alert) => (
            <div key={`${alert.id}-${alert.machine}`} className={`flex gap-3 items-start p-3 rounded border font-mono ${ui.row}`}>
              <div className={`w-1.5 h-1.5 mt-1.5 rounded-full shrink-0 ${alert.type === "error" ? "bg-rose-500" : "bg-amber-500"}`} />
              <div className="flex-1">
                <p className={`text-[11px] font-semibold leading-snug ${ui.title}`}>{alert.msg}</p>
                <div className="flex justify-between items-center mt-1.5 gap-2">
                  <p className={`text-[10px] ${ui.muted}`}>{alert.machine} • {alert.product} • {alert.user}</p>
                  <p className={`text-[9px] ${ui.muted}`}>{alert.time}</p>
                </div>
              </div>
            </div>
          ))
        ) : (
          <div className={`h-full flex items-center justify-center text-xs font-mono ${ui.muted}`}>No alerts for today.</div>
        )}
      </div>
    </div>
  );

  return (
    <div className={`min-h-screen font-sans antialiased p-4 md:p-6 flex flex-col gap-6 ${ui.page}`} style={{ colorScheme: dark ? "dark" : "light" }}>
      {/* Header & Filters */}
      <header className={`${card} px-6 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4`}>
        <div>
          <h2 className={`text-base font-bold tracking-wider uppercase ${ui.title}`}>Robot Welding : Body Assembly Line</h2>
          <p className={`text-xs font-mono mt-0.5 ${ui.muted}`}>
            Real-time Monitoring : <span className={`font-semibold ${ui.accent}`}>{selectedMachine === "All" ? "All Machines" : selectedMachine}</span>
            {source === "sim" ? " (data simulasi)" : " (data API)"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded overflow-hidden shadow-sm">
            <button className={segment(view === "3d")} onClick={() => setView("3d")}>3D View</button>
            <button className={segment(view === "2d")} onClick={() => setView("2d")}>2D Dashboard</button>
          </div>
          <select value={source} onChange={(e) => { setSource(e.target.value as DataSource); setSelectedMachine("All"); }} className={field}>
            <option value="sim">Simulasi</option>
            <option value="api">API</option>
          </select>
          <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className={field} />
          <select value={selectedMachine} onChange={(e) => setSelectedMachine(e.target.value)} className={field}>
            {machineList.map((mc) => (
              <option key={mc} value={mc}>{mc === "All" ? "All Machines" : mc}</option>
            ))}
          </select>
          <button onClick={toggleTheme} className={field}>{dark ? "☀ Light" : "☾ Dark"}</button>
        </div>
      </header>

      {source === "api" && apiError && (
        <div className="border border-rose-400 text-rose-500 rounded px-4 py-2 text-xs font-mono">
          Gagal mengambil data dari /api/machine_press. Dicoba lagi tiap 10 detik.
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`${card} p-4`}>
          <h3 className={statTitle}>Total Output</h3>
          <span className={`text-2xl font-bold font-mono ${ui.title}`}>{processedData.totalOutput.toLocaleString("id-ID")}</span>
          <span className={`text-[10px] font-mono ml-2 ${ui.muted}`}>pcs</span>
        </div>
        <div className={`${card} p-4`}>
          <h3 className={statTitle}>Active Users</h3>
          <span className={`text-2xl font-bold font-mono ${ui.title}`}>{processedData.activeUsers.length}</span>
          <span className={`text-[10px] font-mono ml-2 ${ui.muted}`}>Users</span>
          <p className={`text-[10px] font-mono truncate ${ui.muted}`}>{processedData.activeUsers.join(", ") || "No active users"}</p>
        </div>
        <div className={`${card} p-4`}>
          <h3 className={statTitle}>Downtime Rate</h3>
          <span className={`text-2xl font-bold font-mono ${Number(processedData.downtimeRate) > 10 ? "text-rose-500" : "text-teal-500"}`}>
            {processedData.downtimeRate}%
          </span>
          <span className={`text-[10px] font-mono ml-2 ${ui.muted}`}>(&gt;60s cycle)</span>
        </div>
        <div className={`${card} p-4`}>
          <h3 className={statTitle}>Electricity Cost</h3>
          <span className="text-xl font-bold text-amber-500 font-mono">
            {new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(processedData.electricityCost)}
          </span>
          <p className={`text-[9px] font-mono mt-1 ${ui.muted}`}>Est. 500k/hour based on runtime</p>
        </div>
      </div>

      {view === "3d" ? (
        <RobotCell3D
          ui={ui}
          dark={dark}
          getState={getCellState}
          machineName={cellName}
          controlsSlot={source === "sim" ? (
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => controlCycle("stop")} className={field}>
                {liveCycle?.pausedAt != null ? "▶ Jalankan Robot" : "■ Stop Robot"}
              </button>
              <button onClick={() => controlCycle("slow")} className={field}>
                {liveCycle?.nextSlow ? "Slow antre..." : "Simulasi Slow (cycle berikutnya)"}
              </button>
              <button onClick={() => controlCycle("down")} className={field}>Simulasi Downtime</button>
            </div>
          ) : null}
        >
          {alertPanel}
        </RobotCell3D>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className={`lg:col-span-2 ${card} p-5 min-h-[350px] flex flex-col`}>
            <div className={`border-b pb-2 mb-4 ${ui.divider}`}>
              <h3 className={heading}>Cycle Time Analysis</h3>
              <p className={`text-[10px] font-mono mt-1 ${ui.muted}`}>
                <span className="text-teal-500">● &lt;10s (Good)</span> | <span className="text-amber-500">● 10-60s (Slow)</span> | <span className="text-rose-500">● &gt;60s (Downtime)</span> | {MAX_CHART_POINTS} cycle terakhir
              </p>
            </div>
            <div className="w-full h-[270px]">
              {processedData.chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={processedData.chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ui.grid} vertical={false} />
                    <XAxis dataKey="time" stroke={ui.axis} fontSize={10} tickMargin={10} fontFamily="monospace" />
                    <YAxis stroke={ui.axis} fontSize={10} tickFormatter={(val) => `${val}s`} fontFamily="monospace" />
                    <RechartsTooltip contentStyle={tooltipStyle} itemStyle={{ color: ui.tooltip.color }} />
                    <Line type="monotone" dataKey="cycleTime" stroke="#0d9488" strokeWidth={2} dot={<CustomDot />} activeDot={{ r: 6, strokeWidth: 0 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className={`h-full flex items-center justify-center text-xs font-mono ${ui.muted}`}>No data available for selected date.</div>
              )}
            </div>
          </div>
          {alertPanel}
        </div>
      )}

      {/* Bottom Chart: Date vs Qty */}
      <div className={`${card} p-5 flex flex-col`}>
        <div className={`flex justify-between items-center border-b pb-2 mb-4 ${ui.divider}`}>
          <h3 className={heading}>Production Quantity Trend</h3>
          <select value={timeFilter} onChange={(e) => setTimeFilter(e.target.value)} className={`border text-[10px] rounded px-2 py-1 font-mono ${ui.input}`}>
            <option value="daily">Daily (Hours)</option>
            <option value="weekly">Weekly (Days)</option>
            <option value="monthly">Monthly (Dates)</option>
            <option value="yearly">Yearly (Months)</option>
          </select>
        </div>
        <div className="w-full h-[300px]">
          {hasBottomChartData ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bottomChartData} margin={{ top: 10, right: 10, left: 0, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={ui.grid} vertical={false} />
                <XAxis dataKey="label" stroke={ui.axis} fontSize={10} tickMargin={10} fontFamily="monospace"
                  angle={timeFilter === "monthly" ? -45 : 0} textAnchor={timeFilter === "monthly" ? "end" : "middle"} />
                <YAxis stroke={ui.axis} fontSize={10} allowDecimals={false} fontFamily="monospace" />
                <RechartsTooltip cursor={{ fill: ui.cursor }} contentStyle={tooltipStyle} itemStyle={{ color: ui.tooltip.color }} />
                <Bar dataKey="qty" radius={[2, 2, 0, 0]} maxBarSize={50} isAnimationActive={false}>
                  {bottomChartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.qty > 0 ? "#0d9488" : ui.emptyBar} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className={`h-full flex items-center justify-center text-xs font-mono ${ui.muted}`}>
              Tidak ada data produksi untuk filter waktu ini.
            </div>
          )}
        </div>
      </div>

      {/* Detail Data */}
      <div className={`${card} p-5`}>
        <div className={`flex justify-between items-center border-b pb-2 mb-3 ${ui.divider}`}>
          <h3 className={heading}>Detail Data Produksi ({MAX_TABLE_ROWS} terbaru)</h3>
          <button onClick={exportCsv} className={`border text-[10px] rounded px-2 py-1 font-mono ${ui.input}`}>Export CSV</button>
        </div>
        <div className="overflow-auto max-h-[360px]">
          <table className="w-full text-[11px] font-mono whitespace-nowrap">
            <thead>
              <tr className={ui.muted}>
                {["Waktu", "Mesin", "Count", "Produk", "Operator", "Rawmat (s)", "Welding (s)", "Finish (s)", "Idle (s)", "Cycle (s)", "Status"].map((h) => (
                  <th key={h} className="text-left font-semibold px-2 py-1.5">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {processedData.rows.map((r) => (
                <tr key={`${r.id}-${r.machine_no}`} className={`border-t ${ui.divider}`}>
                  <td className="px-2 py-1.5">{r.time}</td>
                  <td className="px-2">{r.machine_no}</td>
                  <td className="px-2">{r.count_no}</td>
                  <td className="px-2">{r.product_name}</td>
                  <td className="px-2">{r.user}</td>
                  <td className="px-2">{r.seq_rawmat?.toFixed(1) ?? "-"}</td>
                  <td className="px-2">{r.seq_welding?.toFixed(1) ?? "-"}</td>
                  <td className="px-2">{r.seq_finish?.toFixed(1) ?? "-"}</td>
                  <td className="px-2">{r.idle?.toFixed(1) ?? "-"}</td>
                  <td className="px-2 font-bold">{r.cycleTime.toFixed(1)}</td>
                  <td className="px-2 font-bold" style={{ color: STATUS_COLOR[r.status] }}>{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}