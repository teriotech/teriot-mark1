"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
  BarChart, Bar, Cell
} from "recharts";

interface MachineData {
  id: number;
  machine_no: string;
  count_no: number;
  product_name: string;
  user: string;
  timestamp?: string;
  seq_rawmat?: number;
  seq_welding?: number;
  seq_finish?: number;
  idle?: number;
  weld_points?: number;
}

type Status = "Good" | "Slow Speed" | "Downtime";
type DataSource = "sim" | "api";
type ViewMode = "2d" | "3d";

const classify = (cycleTime: number): Status =>
  cycleTime > 60 ? "Downtime" : cycleTime >= 10 ? "Slow Speed" : "Good";

const STATUS_COLOR: Record<Status, string> = {
  Good: "#0d9488",
  "Slow Speed": "#d97706",
  Downtime: "#e11d48",
};

const CYCLE_PER_MACHINE = true;

const MAX_CHART_POINTS = 120;
const MAX_ALERTS = 100;
const MAX_TABLE_ROWS = 50;
const POWER_COST_PER_HOUR = 500000;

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

const MACHINES = ["ARM-WELD-01", "ARM-WELD-02", "ARM-WELD-03"];
const PRODUCTS = ["Door Panel RH", "Door Panel LH", "Hood Inner", "Roof Panel", "Floor Panel"];
const OPERATORS = [
  ["Budi", "Siti", "Joko"],
  ["Agus", "Dewi", "Rina"],
  ["Rizky", "Andi", "Fajar"],
];
const LOT_SIZE = 250;
const WELD_POINTS = 8;
const MOTION_DOWNTIME = 8;
const SEQ_SPLIT = [0.32, 0.42, 0.26];

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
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
    if (key === sessionKey) {
      const gap = last ? Math.min((sessionStart - last) / 1000, 9) : 8;
      rows.push(makeRecord(m, sessionStart, gap, count + 1));
    }
  });
  return rows.sort((a, b) => a.id - b.id);
};

interface LiveCycle {
  startMs: number;
  motionS: number;
  stallAtS: number;
  stallS: number;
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

interface CellState {
  phase: number;
  elapsed: number;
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

const PART_T = 0.07;
const PART_TOP = 1.02;
const RACK_Y = 0.6;
const L1 = 1.7;
const L2 = 1.6;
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
    [0, HOME_H], [0.07, up(RAW)], [0.125, RAW], [0.155, RAW], [0.2, up(RAW)],
    [0.265, up(JIG)], [0.31, JIG], [0.33, JIG], [0.4, HOME_H],
    [0.73, HOME_H],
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

const rbox = (w: number, h: number, d: number, r = 0.03, s = 2) =>
  new RoundedBoxGeometry(w, h, d, s, Math.max(0.002, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)));

const std = (color: string, metalness = 0.35, roughness = 0.55, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });

const paint = (color: string) =>
  new THREE.MeshPhysicalMaterial({ color, metalness: 0.18, roughness: 0.34, clearcoat: 0.85, clearcoatRoughness: 0.16 });

const addMesh = (
  parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material,
  x = 0, y = 0, z = 0, shadow = true
) => {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
};

const canvasTexture = (size: number, draw: (g: CanvasRenderingContext2D, s: number) => void) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  draw(canvas.getContext("2d")!, size);
  return new THREE.CanvasTexture(canvas);
};

const glowTexture = () =>
  canvasTexture(64, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.2, "rgba(255,255,255,0.6)");
    r.addColorStop(0.5, "rgba(255,255,255,0.15)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, s, s);
  });

const floorTexture = () => {
  const t = canvasTexture(512, (g, s) => {
    g.fillStyle = "#dcdcdc";
    g.fillRect(0, 0, s, s);
    const img = g.getImageData(0, 0, s, s);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 20;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
    g.strokeStyle = "rgba(0,0,0,0.16)";
    g.lineWidth = 3;
    for (let i = 0; i <= s; i += s / 2) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, s); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(s, i); g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

const wireTexture = () => {
  const t = canvasTexture(128, (g, s) => {
    g.clearRect(0, 0, s, s);
    g.strokeStyle = "#ffffff";
    g.lineWidth = 6;
    for (let i = 0; i <= s; i += s / 4) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, s); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(s, i); g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 4);
  return t;
};

const roundRect = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
};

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
  const bevel = 0.004;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: PART_T - 0.008 - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, -bevel, 0);
  return geo;
};

const makeLabel = (text: string) => {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext("2d")!;
  roundRect(ctx, 6, 6, 500, 100, 22);
  ctx.fillStyle = "rgba(8,15,30,0.88)";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#22d3ee";
  ctx.stroke();
  ctx.fillStyle = "#cffafe";
  ctx.font = "bold 44px ui-monospace, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 58);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(1.25, 0.273, 1);
  return sprite;
};

const CAMERA_VIEWS: Record<string, [number, number, number]> = {
  Iso: [5.6, 5.0, 5.4],
  Atas: [0, 9.5, 0.01],
  Samping: [8.2, 2.8, 0.01],
};

type RobotMats = { dark: THREE.Material; metal: THREE.Material; rubber: THREE.Material; neon: THREE.Material };

const buildRobot = (body: THREE.Material, base: THREE.Vector3, toolLength: number, m: RobotMats) => {
  const root = new THREE.Group();
  root.position.copy(base);

  addMesh(root, rbox(1.1, 0.08, 1.1, 0.03), m.dark, 0, 0.04);
  const boltGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10);
  [-0.44, 0.44].forEach((x) => [-0.44, 0.44].forEach((z) => addMesh(root, boltGeo, m.metal, x, 0.095, z)));
  addMesh(root, new THREE.CylinderGeometry(0.42, 0.48, 0.24, 40), body, 0, 0.2);
  addMesh(root, new THREE.CylinderGeometry(0.44, 0.44, 0.035, 40), m.dark, 0, 0.335);
  const baseRing = addMesh(root, new THREE.TorusGeometry(0.565, 0.012, 8, 64), m.neon, 0, 0.02, 0, false);
  baseRing.rotation.x = Math.PI / 2;

  const turret = new THREE.Group();
  root.add(turret);
  addMesh(turret, new THREE.CylinderGeometry(0.36, 0.4, 0.36, 36), body, 0, 0.53);
  addMesh(turret, rbox(0.66, 0.26, 0.6, 0.08), body, 0, 0.8);
  [-0.26, 0.26].forEach((x) => addMesh(turret, rbox(0.12, 0.62, 0.5, 0.05), body, x, 1.1, 0));
  const turretRing = addMesh(turret, new THREE.TorusGeometry(0.385, 0.01, 8, 48), m.neon, 0, 0.72, 0, false);
  turretRing.rotation.x = Math.PI / 2;

  const motor = (parent: THREE.Object3D, r: number, len: number, x: number, y: number, z: number, axis: "x" | "z") => {
    const can = addMesh(parent, new THREE.CylinderGeometry(r, r, len, 24), m.dark, x, y, z);
    const sign = axis === "x" ? Math.sign(x) || 1 : Math.sign(z) || 1;
    const cap = addMesh(parent, new THREE.CylinderGeometry(r * 0.8, r * 0.8, 0.04, 24), m.metal,
      axis === "x" ? x + sign * (len / 2 + 0.02) : x, y, axis === "z" ? z + sign * (len / 2 + 0.02) : z);
    [can, cap].forEach((o) => (axis === "x" ? (o.rotation.z = Math.PI / 2) : (o.rotation.x = Math.PI / 2)));
  };
  motor(turret, 0.11, 0.32, 0, 0.8, -0.44, "z");
  motor(turret, 0.15, 0.22, 0.43, SHOULDER_Y, 0, "x");

  const joint = (parent: THREE.Object3D, radius: number, width: number) => {
    const j = addMesh(parent, new THREE.CylinderGeometry(radius, radius, width, 28), m.dark);
    j.rotation.z = Math.PI / 2;
  };

  const shoulder = new THREE.Group();
  shoulder.position.y = SHOULDER_Y;
  turret.add(shoulder);
  joint(shoulder, 0.2, 0.4);
  addMesh(shoulder, rbox(0.24, L1 + 0.1, 0.34, 0.07), body, 0, L1 / 2);
  addMesh(shoulder, rbox(0.03, L1 * 0.55, 0.16, 0.012), m.dark, 0.122, L1 / 2);
  addMesh(shoulder, rbox(0.012, L1 * 0.5, 0.02, 0.004), m.neon, 0.14, L1 / 2, 0, false);
  const cable = new THREE.CatmullRomCurve3([V(-0.14, 0.15, -0.1), V(-0.23, L1 * 0.5, -0.21), V(-0.14, L1 - 0.15, -0.1)]);
  addMesh(shoulder, new THREE.TubeGeometry(cable, 20, 0.032, 8), m.rubber);

  const elbow = new THREE.Group();
  elbow.position.y = L1;
  shoulder.add(elbow);
  joint(elbow, 0.17, 0.42);
  addMesh(elbow, rbox(0.32, 0.5, 0.36, 0.09), body, 0, 0.1);
  motor(elbow, 0.1, 0.2, -0.27, 0.05, 0, "x");
  addMesh(elbow, new THREE.CylinderGeometry(0.085, 0.115, L2 - 0.5, 28), body, 0, 0.3 + (L2 - 0.5) / 2);
  addMesh(elbow, new THREE.CylinderGeometry(0.1, 0.1, 0.16, 24), body, 0, L2 - 0.22);
  [-0.12, 0.12].forEach((x) => addMesh(elbow, rbox(0.05, 0.24, 0.17, 0.02), body, x, L2 - 0.03, 0));

  const wrist = new THREE.Group();
  wrist.position.y = L2;
  elbow.add(wrist);
  joint(wrist, 0.085, 0.19);
  addMesh(wrist, new THREE.CylinderGeometry(0.08, 0.08, 0.05, 24), m.metal, 0, 0.04);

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
    tool.rotation.y = yaw;
  };

  return { root, elbow, tool, moveTo };
};

function createRobotCell(container: HTMLDivElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = "block";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const bg = new THREE.Color("#eef2f6");
  scene.background = bg;
  const fog = new THREE.Fog("#eef2f6", 16, 34);
  scene.fog = fog;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envTex = pmrem.fromScene(room, 0.04).texture;
  (room as unknown as { dispose?: () => void }).dispose?.();
  pmrem.dispose();
  scene.environment = envTex;

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(...CAMERA_VIEWS.Iso);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.9, 0);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2.05;
  controls.minDistance = 3;
  controls.maxDistance = 18;

  const hemi = new THREE.HemisphereLight("#ffffff", "#8a96a8", 0.75);
  const sun = new THREE.DirectionalLight("#fff6ea", 2.6);
  sun.position.set(4, 9, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5, near: 1, far: 25 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.02;
  const rimA = new THREE.PointLight("#22d3ee", 30, 14);
  rimA.position.set(-4.5, 3.2, 3);
  const rimB = new THREE.PointLight("#a855f7", 26, 14);
  rimB.position.set(4.5, 3.2, -3);
  rimA.visible = rimB.visible = false;
  scene.add(hemi, sun, rimA, rimB);

  const glowTex = glowTexture();
  const neon = new THREE.MeshBasicMaterial({ color: "#22d3ee", visible: false });
  const neonViolet = new THREE.MeshBasicMaterial({ color: "#a855f7", visible: false });

  const floorTex = floorTexture();
  floorTex.repeat.set(14 / 2.4, 11 / 2.4);
  const floorMat = std("#c9d0d8", 0.05, 0.78, { map: floorTex });
  const floor = addMesh(scene, new THREE.PlaneGeometry(14, 11), floorMat, 0, 0, 0);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  const grid = new THREE.GridHelper(14, 28, "#22d3ee", "#0e7490");
  grid.scale.z = 11 / 14;
  grid.position.y = 0.004;
  const gridMat = grid.material as THREE.LineBasicMaterial;
  gridMat.transparent = true;
  gridMat.opacity = 0.28;
  grid.visible = false;
  scene.add(grid);

  const yellow = paint("#e5b30c");
  const steel = std("#7b8794", 0.85, 0.3);
  const darkSteel = std("#2c3440", 0.7, 0.38);
  const metal = std("#a9b4bf", 0.95, 0.22);
  const alu = std("#cfd6dd", 0.9, 0.28);
  const rubber = std("#16191f", 0.05, 0.85);

  [-3.7, 3.3].forEach((z) => {
    addMesh(scene, new THREE.BoxGeometry(8.4, 0.01, 0.08), yellow, 0, 0.006, z, false).receiveShadow = true;
    addMesh(scene, new THREE.BoxGeometry(8.4, 0.012, 0.03), neon, 0, 0.012, z, false);
  });
  [-4.2, 4.2].forEach((x) => {
    addMesh(scene, new THREE.BoxGeometry(0.08, 0.01, 7), yellow, x, 0.006, -0.2, false).receiveShadow = true;
    addMesh(scene, new THREE.BoxGeometry(0.03, 0.012, 7), neon, x, 0.012, -0.2, false);
  });

  const wireMat = std("#1f2937", 0.6, 0.45, { alphaMap: wireTexture(), alphaTest: 0.5, side: THREE.DoubleSide });
  const postGeo = rbox(0.08, 1.8, 0.08, 0.015);
  const footGeo = rbox(0.18, 0.02, 0.18, 0.005);
  const panelGeo = new THREE.PlaneGeometry(1.38, 1.5);
  const railGeo = rbox(1.42, 0.04, 0.04, 0.01);
  const post = (x: number, z: number) => {
    addMesh(scene, postGeo, yellow, x, 0.9, z);
    addMesh(scene, footGeo, darkSteel, x, 0.01, z);
  };
  const panel = (x: number, z: number, rot: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    scene.add(g);
    addMesh(g, panelGeo, wireMat, 0, 0.9, 0);
    [0.15, 1.65].forEach((y) => addMesh(g, railGeo, yellow, 0, y, 0));
  };
  for (let x = -4.5; x <= 4.5; x += 1.5) post(x, -3.85);
  for (let x = -3.75; x <= 3.75; x += 1.5) panel(x, -3.85, 0);
  [-4.5, 4.5].forEach((x) => {
    [-2.35, -0.85].forEach((z) => post(x, z));
    [-3.1, -1.6].forEach((z) => panel(x, z, Math.PI / 2));
  });

  const frameTable = (x: number, z: number, h: number, w: number, d: number, top: THREE.Material) => {
    addMesh(scene, rbox(w, 0.06, d, 0.02), top, x, h - 0.03, z);
    const leg = rbox(0.08, h - 0.06, 0.08, 0.012);
    const foot = new THREE.CylinderGeometry(0.05, 0.06, 0.03, 16);
    [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => {
      const lx = x + sx * (w / 2 - 0.1);
      const lz = z + sz * (d / 2 - 0.1);
      addMesh(scene, leg, steel, lx, (h - 0.06) / 2, lz);
      addMesh(scene, foot, darkSteel, lx, 0.015, lz);
    }));
    [-1, 1].forEach((s) => {
      addMesh(scene, rbox(w - 0.2, 0.05, 0.05, 0.01), steel, x, 0.16, z + s * (d / 2 - 0.1));
      addMesh(scene, rbox(0.05, 0.05, d - 0.2, 0.01), steel, x + s * (w / 2 - 0.1), 0.16, z);
    });
    addMesh(scene, new THREE.BoxGeometry(w, 0.014, 0.014), neon, x, h - 0.03, z + d / 2 + 0.008, false);
  };

  frameTable(RAW.x, RAW.z, RACK_Y, 2, 1.35, steel);
  const guide = rbox(0.04, 0.5, 0.04, 0.008);
  [-0.93, 0.93].forEach((dx) => [-0.63, 0.63].forEach((dz) => addMesh(scene, guide, yellow, RAW.x + dx, RACK_Y + 0.25, RAW.z + dz)));

  const palletH = 0.124;
  frameTable(FIN.x, FIN.z, RACK_Y - palletH, 2, 1.35, darkSteel);
  const wood = std("#b98a55", 0, 0.85);
  const woodDark = std("#8a6238", 0, 0.9);
  const topBoard = rbox(1.9, 0.022, 0.2, 0.006);
  const block = rbox(0.14, 0.08, 0.14, 0.01);
  const bottomBoard = rbox(1.9, 0.022, 0.14, 0.006);
  [-0.52, -0.26, 0, 0.26, 0.52].forEach((dz) => addMesh(scene, topBoard, wood, FIN.x, RACK_Y - 0.011, FIN.z + dz));
  [-0.85, 0, 0.85].forEach((dx) => [-0.5, 0, 0.5].forEach((dz) => addMesh(scene, block, woodDark, FIN.x + dx, RACK_Y - 0.062, FIN.z + dz)));
  [-0.5, 0, 0.5].forEach((dz) => addMesh(scene, bottomBoard, wood, FIN.x, RACK_Y - 0.113, FIN.z + dz));

  frameTable(0, 0, PART_TOP - PART_T, 2.05, 1.3, std("#3b4654", 0.75, 0.35));
  const clampMat = paint("#2563eb");
  const gripMat = std("#dc2626", 0.1, 0.5);
  [-1, 1].forEach((sx) => [-0.3, 0.3].forEach((z) => {
    const x = sx * 0.95;
    addMesh(scene, rbox(0.16, 0.08, 0.16, 0.02), clampMat, x, PART_TOP - 0.03, z);
    addMesh(scene, rbox(0.2, 0.035, 0.05, 0.01), clampMat, x - sx * 0.08, PART_TOP + 0.03, z);
    const handle = addMesh(scene, new THREE.CylinderGeometry(0.018, 0.018, 0.22, 10), gripMat, x + sx * 0.08, PART_TOP + 0.09, z);
    handle.rotation.z = sx * 0.9;
    addMesh(scene, new THREE.CylinderGeometry(0.025, 0.025, 0.03, 12), rubber, x - sx * 0.16, PART_TOP + 0.005, z);
  }));

  ([["1 RAWMAT", RAW.x, 1.75, RAW.z - 0.7], ["2 WELDING", 0, 0.35, 0.75], ["3 FINISH", FIN.x, 1.75, FIN.z - 0.7]] as const)
    .forEach(([text, x, y, z]) => {
      const label = makeLabel(text);
      label.position.set(x, y, z);
      scene.add(label);
    });

  const cab = std("#d7dce2", 0.4, 0.45);
  const cabinet = new THREE.Group();
  cabinet.position.set(-3.2, 0, -3.35);
  scene.add(cabinet);
  addMesh(cabinet, rbox(0.82, 0.06, 0.57, 0.02), darkSteel, 0, 0.03, 0);
  addMesh(cabinet, rbox(0.8, 1.5, 0.55, 0.03), cab, 0, 0.81, 0);
  addMesh(cabinet, rbox(0.74, 1.4, 0.02, 0.008), std("#c4cad1", 0.4, 0.4), 0, 0.81, 0.28);
  for (let i = 0; i < 6; i++) addMesh(cabinet, rbox(0.4, 0.015, 0.02, 0.005), darkSteel, 0, 0.3 + i * 0.05, 0.295);
  addMesh(cabinet, rbox(0.03, 0.16, 0.04, 0.008), metal, 0.3, 0.95, 0.3);
  const mainSwitch = addMesh(cabinet, new THREE.CylinderGeometry(0.06, 0.06, 0.04, 20), gripMat, 0.22, 1.3, 0.3);
  mainSwitch.rotation.x = Math.PI / 2;
  addMesh(cabinet, rbox(0.06, 0.04, 0.02, 0.005), std("#22c55e", 0, 0.4, { emissive: "#22c55e", emissiveIntensity: 1.5 }), -0.25, 1.4, 0.295, false);
  const pendant = addMesh(cabinet, rbox(0.22, 0.3, 0.05, 0.02), darkSteel, 0.44, 1.05, 0.05);
  pendant.rotation.y = Math.PI / 2;
  addMesh(cabinet, new THREE.BoxGeometry(0.82, 0.012, 0.012), neonViolet, 0, 1.56, 0.285, false);

  const welderBox = new THREE.Group();
  welderBox.position.set(-3.3, 0, 2.6);
  scene.add(welderBox);
  addMesh(welderBox, rbox(0.6, 0.72, 0.85, 0.04), paint("#1d4ed8"), 0, 0.46, 0);
  addMesh(welderBox, rbox(0.5, 0.22, 0.02, 0.01), darkSteel, 0, 0.62, 0.43);
  const wheel = new THREE.CylinderGeometry(0.07, 0.07, 0.05, 18);
  [-0.25, 0.25].forEach((x) => [-0.32, 0.32].forEach((z) => {
    const w = addMesh(welderBox, wheel, rubber, x, 0.07, z);
    w.rotation.z = Math.PI / 2;
  }));
  const spool = addMesh(welderBox, new THREE.CylinderGeometry(0.2, 0.2, 0.14, 28), darkSteel, 0, 0.94, 0);
  spool.rotation.z = Math.PI / 2;
  const coil = addMesh(welderBox, new THREE.CylinderGeometry(0.16, 0.16, 0.12, 28), std("#b87333", 0.9, 0.3), 0, 0.94, 0);
  coil.rotation.z = Math.PI / 2;

  addMesh(scene, rbox(0.3, 0.03, 0.3, 0.01), darkSteel, 1.5, 0.015, -3.1);
  addMesh(scene, new THREE.CylinderGeometry(0.025, 0.025, 2, 12), steel, 1.5, 1, -3.1);
  const sep = new THREE.CylinderGeometry(0.115, 0.115, 0.025, 24);
  const lens = new THREE.CylinderGeometry(0.11, 0.11, 0.17, 24);
  addMesh(scene, sep, darkSteel, 1.5, 2.0, -3.1);
  const lamps = (["#22c55e", "#f59e0b", "#ef4444"] as const).map((color, i) => {
    const y = 2.1 + i * 0.2;
    const mat = new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: 0.05, roughness: 0.25, metalness: 0, transparent: true, opacity: 0.92,
    });
    addMesh(scene, lens, mat, 1.5, y, -3.1);
    addMesh(scene, sep, darkSteel, 1.5, y + 0.1, -3.1);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0,
    }));
    glow.scale.setScalar(0.9);
    glow.position.set(1.5, y, -3.1);
    scene.add(glow);
    return { mat, glow, base: new THREE.Color(color) };
  });
  addMesh(scene, new THREE.CylinderGeometry(0.08, 0.115, 0.06, 24), darkSteel, 1.5, 2.63, -3.1);

  const handlerPaint = paint("#f26b1d");
  const welderPaint = paint("#f2c014");
  const robotMats = { dark: darkSteel, metal, rubber, neon };
  const handler = buildRobot(handlerPaint, V(0, 0, -2.15), 0.5, robotMats);
  const welder = buildRobot(welderPaint, V(0, 0, 2.15), 0.6, robotMats);
  scene.add(handler.root, welder.root);

  addMesh(handler.tool, new THREE.CylinderGeometry(0.055, 0.055, 0.26, 16), metal, 0, 0.15);
  addMesh(handler.tool, rbox(0.16, 0.08, 0.14, 0.02), darkSteel, 0, 0.3);
  addMesh(handler.tool, rbox(1.1, 0.05, 0.08, 0.015), alu, 0, 0.37);
  addMesh(handler.tool, rbox(0.08, 0.05, 0.7, 0.015), alu, 0, 0.37);
  const stem = new THREE.CylinderGeometry(0.022, 0.022, 0.06, 10);
  const bellow = new THREE.CylinderGeometry(0.045, 0.045, 0.03, 14);
  const cup = new THREE.CylinderGeometry(0.08, 0.05, 0.045, 18);
  [[-0.5, 0], [0.5, 0], [0, -0.3], [0, 0.3]].forEach(([x, z]) => {
    addMesh(handler.tool, stem, metal, x, 0.42, z);
    addMesh(handler.tool, bellow, rubber, x, 0.445, z);
    addMesh(handler.tool, cup, rubber, x, 0.4775, z);
  });

  addMesh(welder.tool, new THREE.CylinderGeometry(0.08, 0.08, 0.12, 20), darkSteel, 0, 0.06);
  addMesh(welder.tool, rbox(0.14, 0.1, 0.14, 0.02), metal, 0, 0.16);
  addMesh(welder.tool, new THREE.CylinderGeometry(0.04, 0.045, 0.22, 16), darkSteel, 0, 0.32);
  addMesh(welder.tool, new THREE.CylinderGeometry(0.035, 0.05, 0.13, 20), std("#b87333", 0.95, 0.28), 0, 0.495);
  addMesh(welder.tool, new THREE.CylinderGeometry(0.008, 0.014, 0.04, 8), std("#d4a24c", 0.95, 0.3), 0, 0.58);
  const hose = new THREE.CatmullRomCurve3([V(0, 0.25, -0.04), V(0, 0.1, -0.22), V(0, -0.2, -0.28)]);
  addMesh(welder.tool, new THREE.TubeGeometry(hose, 12, 0.03, 8), rubber);
  addMesh(welder.elbow, rbox(0.26, 0.22, 0.3, 0.04), darkSteel, 0, 0.12, -0.34);
  addMesh(welder.elbow, rbox(0.27, 0.015, 0.012, 0.004), neonViolet, 0, 0.23, -0.19, false);

  const partGeo = buildPartGeometry();
  const partMat = std("#b8c2cc", 0.85, 0.34);
  const finishedMat = std("#6fa8a0", 0.55, 0.38);
  const part = new THREE.Group();
  addMesh(part, partGeo, partMat);
  const dotGeo = new THREE.SphereGeometry(0.035, 12, 8);
  const dots = SPOTS.map(([x, z]) => {
    const mat = new THREE.MeshStandardMaterial({ color: "#3b2f2a", metalness: 0.6, roughness: 0.5, emissive: "#ff6a00", emissiveIntensity: 0 });
    const dot = addMesh(part, dotGeo, mat, x, 0.008, z, false);
    dot.scale.y = 0.35;
    dot.visible = false;
    return { dot, mat };
  });
  scene.add(part);

  const stack = (x: number, z: number, mat: THREE.Material) =>
    Array.from({ length: 5 }, (_, i) => addMesh(scene, partGeo, mat, x, RACK_Y + (i + 1) * PART_T, z));
  stack(RAW.x, RAW.z, partMat);
  const finishedStack = stack(FIN.x, FIN.z, finishedMat);

  const SPARKS = 140;
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkVel = new Float32Array(SPARKS * 3);
  const sparkLife = new Float32Array(SPARKS);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({
    color: "#ffb347", size: 0.06, map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  const arc = new THREE.PointLight("#ffb347", 0, 4);
  scene.add(arc);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: "#fff3c4", blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  }));
  scene.add(flash);

  const envMats = new Set<THREE.MeshStandardMaterial>();
  scene.traverse((o) => {
    const mat = (o as THREE.Mesh).material;
    (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => {
      if (x instanceof THREE.MeshStandardMaterial) envMats.add(x);
    });
  });

  const wKeys = weldKeys();
  const hTip = new THREE.Vector3();
  const wTip = new THREE.Vector3();
  let onScreen = true;
  const io = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; });
  io.observe(container);

  const update = (s: CellState, dt: number, now: number) => {
    if (!onScreen || document.hidden) return;
    const p = s.phase;
    const finishedBelow = (s.count - 1) % 6;
    const finishTopY = RACK_Y + (finishedBelow + 1) * PART_T;

    sampleKeys(handlingKeys(finishTopY), p, hTip);
    sampleKeys(wKeys, p, wTip);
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
      mat.emissiveIntensity = dot.visible ? Math.max(0, 2.4 - (p - hit) * 20) : 0;
    });

    const inSlot = slot >= 0 && slot < SPOTS.length && slot % 1 >= 0.5;
    const welding = inSlot && !s.stalled && !s.paused;
    arc.position.set(wTip.x, wTip.y + 0.15, wTip.z);
    arc.intensity = welding ? 6 + Math.random() * 10 : 0;
    flash.visible = welding;
    flash.position.copy(wTip);
    flash.scale.setScalar(0.35 + Math.random() * 0.45);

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
    const blink = Math.sin(now / 130) > 0 ? 1 : 0.1;
    const on = [status === "Good" && !s.paused, status === "Slow Speed" && !s.paused, status === "Downtime" || s.paused];
    lamps.forEach((l, i) => {
      const k = on[i] ? (i === 2 ? blink : 1) : 0;
      l.mat.emissiveIntensity = 0.04 + k * 2.2;
      l.mat.color.copy(l.base).multiplyScalar(k > 0.5 ? 1 : 0.3);
      (l.glow.material as THREE.SpriteMaterial).opacity = k * 0.85;
    });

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
      const color = dark ? "#030712" : "#eef2f6";
      bg.set(color);
      fog.color.set(color);
      floorMat.color.set(dark ? "#0b1424" : "#c9d0d8");
      floorMat.roughness = dark ? 0.32 : 0.78;
      floorMat.metalness = dark ? 0.35 : 0.05;
      grid.visible = dark;
      neon.visible = neonViolet.visible = dark;
      rimA.visible = rimB.visible = dark;
      hemi.color.set(dark ? "#7dd3fc" : "#ffffff");
      hemi.groundColor.set(dark ? "#0b1220" : "#8a96a8");
      hemi.intensity = dark ? 0.35 : 0.75;
      sun.color.set(dark ? "#bcd7ff" : "#fff6ea");
      sun.intensity = dark ? 0.9 : 2.6;
      renderer.toneMappingExposure = dark ? 1.1 : 1;
      envMats.forEach((m) => (m.envMapIntensity = dark ? 0.35 : 1));
    },
    setView(name: string) {
      camera.position.set(...CAMERA_VIEWS[name]);
      controls.update();
    },
    dispose() {
      io.disconnect();
      observer.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        mats.forEach((mat) => {
          const x = mat as THREE.MeshStandardMaterial;
          x.map?.dispose();
          x.alphaMap?.dispose();
          mat.dispose();
        });
      });
      envTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

const THEMES = {
  light: {
    page: "fx-light text-slate-900 selection:bg-teal-500/20",
    card: "bg-white border-slate-200 shadow-sm",
    title: "text-slate-800",
    muted: "text-slate-500",
    accent: "text-teal-700",
    divider: "border-slate-100",
    input: "bg-white border-slate-300 text-slate-700 hover:border-teal-500",
    active: "bg-teal-600 text-white",
    row: "bg-slate-50 border-slate-200 hover:bg-slate-100",
    track: "bg-slate-200",
    frame: "border-slate-200",
    line: "#0d9488",
    grid: "#e2e8f0", axis: "#64748b", cursor: "#f1f5f9", emptyBar: "#f1f5f9",
    tooltip: { backgroundColor: "#ffffff", borderColor: "#e2e8f0", color: "#0f172a" },
  },
  dark: {
    page: "fx-dark text-slate-100 selection:bg-cyan-400/30",
    card: "bg-[#07111f]/85 border-cyan-400/20 backdrop-blur-md shadow-[0_0_0_1px_rgba(34,211,238,0.05),0_12px_36px_-14px_rgba(34,211,238,0.35)]",
    title: "text-cyan-50",
    muted: "text-slate-400",
    accent: "text-cyan-300 [text-shadow:0_0_10px_rgba(34,211,238,0.65)]",
    divider: "border-cyan-400/15",
    input: "bg-[#050c18] border-cyan-400/30 text-cyan-100 hover:border-cyan-300",
    active: "bg-cyan-400/20 text-cyan-100 shadow-[inset_0_0_0_1px_rgba(34,211,238,0.6),0_0_16px_rgba(34,211,238,0.35)]",
    row: "bg-cyan-400/[0.04] border-cyan-400/15 hover:bg-cyan-400/[0.08]",
    track: "bg-slate-800",
    frame: "border-cyan-400/30",
    line: "#22d3ee",
    grid: "#10233a", axis: "#67e8f9", cursor: "#0b1d33", emptyBar: "#0d1b2e",
    tooltip: { backgroundColor: "#050c18", borderColor: "#155e75", color: "#cffafe" },
  },
};
type UI = (typeof THEMES)["light"];

const PAGE_CSS = `
.fx-light { background-color: #f8fafc; }
.fx-dark { background-color: #030712; background-image: radial-gradient(900px 500px at 10% -10%, rgba(34,211,238,0.16), transparent 60%), radial-gradient(800px 500px at 100% 0%, rgba(168,85,247,0.14), transparent 60%), linear-gradient(rgba(34,211,238,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,0.05) 1px, transparent 1px); background-size: auto, auto, 40px 40px, 40px 40px; background-attachment: fixed; }
.fx-dark ::-webkit-scrollbar { width: 8px; height: 8px; }
.fx-dark ::-webkit-scrollbar-thumb { background: rgba(34,211,238,0.3); border-radius: 8px; }
.fx-corner { position: absolute; width: 18px; height: 18px; border-color: rgba(34,211,238,0.8); pointer-events: none; }
@keyframes fx-scan { from { transform: translateY(-100%); } to { transform: translateY(100%); } }
.fx-scan { animation: fx-scan 6s linear infinite; background: linear-gradient(180deg, transparent, rgba(34,211,238,0.07), transparent); }
@media (prefers-reduced-motion: reduce) { .fx-scan { animation: none; display: none; } }
`;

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
  const darkRef = useRef(dark);
  darkRef.current = dark;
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
    cell.setTheme(darkRef.current);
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
  const badgeColor = hud.paused ? STATUS_COLOR.Downtime : hud.stalled && status === "Good" ? STATUS_COLOR["Slow Speed"] : STATUS_COLOR[status];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className={`lg:col-span-2 border rounded p-4 flex flex-col gap-3 ${ui.card}`}>
        <div className={`flex flex-wrap justify-between items-center gap-2 border-b pb-2 ${ui.divider}`}>
          <h3 className={`text-xs font-bold uppercase tracking-wider font-mono ${ui.accent}`}>3D Welding Cell : {machineName}</h3>
          <div className="flex gap-1">
            {Object.keys(CAMERA_VIEWS).map((v) => (
              <button type="button" key={v} onClick={() => cellRef.current?.setView(v)}
                className={`border rounded px-2 py-1 text-[10px] font-mono transition-colors ${ui.input}`}>{v}</button>
            ))}
          </div>
        </div>
        <div className={`relative w-full h-[380px] md:h-[520px] rounded overflow-hidden border ${ui.frame}`}>
          <div ref={hostRef} className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing" />
          {dark && (
            <>
              <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_90px_rgba(34,211,238,0.14)]" />
              <div className="pointer-events-none absolute inset-0 overflow-hidden"><div className="fx-scan h-full w-full" /></div>
              <span className="fx-corner top-2 left-2 border-t-2 border-l-2" />
              <span className="fx-corner top-2 right-2 border-t-2 border-r-2" />
              <span className="fx-corner bottom-2 left-2 border-b-2 border-l-2" />
              <span className="fx-corner bottom-2 right-2 border-b-2 border-r-2" />
            </>
          )}
          <span className="absolute top-3 left-3 rounded px-2.5 py-1 text-[11px] font-bold font-mono text-white"
            style={{ backgroundColor: badgeColor, boxShadow: dark ? `0 0 18px ${badgeColor}` : "0 2px 6px rgba(15,23,42,0.2)" }}>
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
        <div className={`border rounded p-5 font-mono ${ui.card}`}>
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
                  <div className={`h-1.5 rounded-full overflow-hidden ${ui.track}`}>
                    <div className="h-1.5 rounded-full" style={{
                      width: `${pct}%`, backgroundColor: STATUS_COLOR[status],
                      boxShadow: dark ? `0 0 10px ${STATUS_COLOR[status]}` : undefined,
                    }} />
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

interface SummaryMetrics {
  totalOutput: number;
  goodCount: number;
  slowCount: number;
  downtimeCount: number;
  downtimeRate: number;
  activeUsersCount: number;
  electricityCost: number;
  cellName: string;
  cellStatus: string;
  cellElapsed: number;
}

interface AiSummaryProps {
  dark: boolean;
  pageKey: string;
  pageName: string;
  metrics: SummaryMetrics;
  getSnapshot: () => string;
  getLiveData: () => Record<string, unknown>;
}

const AI_STEPS = [
  { title: "Langkah 1 dari 3", text: "Klik tombol AI Summary untuk meminta ringkasan kondisi halaman ini." },
  { title: "Langkah 2 dari 3", text: "Baca ringkasan, tabel metrik, dan grafik status yang muncul." },
  { title: "Langkah 3 dari 3", text: "Klik tombol close (X) untuk menutup ringkasan." },
];

const getSemanticTone = (text: string, dark: boolean): string => {
  const lower = text.toLowerCase();
  const isBad = /🔴|\bbad\b|\bdowntime\b|\balarm\b|\bgagal\b|\bkritis\b|\berror\b|\bstop\b|\bbahaya\b|\bdi luar batas\b|\btidak sesuai\b|\bberhenti\b|\banomali\b/.test(lower);
  const isWarn = /🟠|\bwarning\b|\bslow\b|\blambat\b|\bperlu perhatian\b|\bwaspada\b|\brisiko\b|\bterpotong\b/.test(lower);
  const isGood = /🟢|\bgood\b|\bnormal\b|\boptimal\b|\bstabil\b|\bsesuai target\b|\baman\b|\bberhasil\b|\btidak ada anomali\b/.test(lower);

  if (isBad && !/tidak ada[^.]*downtime|tidak ada[^.]*alarm|tidak ada[^.]*anomali|tidak ada[^.]*error/.test(lower)) {
    return dark ? "text-rose-400" : "text-rose-600";
  }
  if (isWarn) {
    return dark ? "text-amber-300" : "text-amber-600";
  }
  if (isGood) {
    return dark ? "text-emerald-400" : "text-emerald-700";
  }
  return "";
};

const aiInline = (text: string, dark: boolean) =>
  text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      const inner = part.slice(2, -2);
      const tone = getSemanticTone(inner, dark);
      return <strong key={i} className={`font-bold ${tone}`}>{inner}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return <code key={i} className="px-1 py-0.5 rounded bg-slate-500/15 text-[10px]">{part.slice(1, -1)}</code>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });

const renderAiMarkdown = (src: string, dark: boolean) => {
  const lines = src.split("\n");
  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }
    if (line.startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const cells = lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      out.push(
        <div key={out.length} className="overflow-x-auto rounded border border-slate-500/25">
          <table className="w-full text-[11px] border-collapse">
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className={ri === 0 ? "bg-slate-500/10" : "border-t border-slate-500/20"}>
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
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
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
      const headingText = line.replace(/^#{1,4}\s+/, "");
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

function AiSummary({ dark, pageKey, pageName, metrics, getSnapshot, getLiveData }: AiSummaryProps) {
  const storageKey = `ai-guide-${pageKey}`;
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [step, setStep] = useState(-1);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const ui = dark
    ? {
        panel: "bg-[#07111f]/98 border-cyan-400/40 text-cyan-50 backdrop-blur-xl shadow-[0_0_0_1px_rgba(34,211,238,0.15),0_20px_60px_-10px_rgba(0,0,0,0.85)]",
        subcard: "bg-[#050c18] border-cyan-400/20",
        divider: "border-cyan-400/20",
        accent: "text-cyan-300",
        muted: "text-slate-400",
        btn: "bg-cyan-400/20 text-cyan-100 border-cyan-400/60 shadow-[0_0_16px_rgba(34,211,238,0.35)] hover:bg-cyan-400/30",
        ghost: "bg-[#050c18] border-cyan-400/30 text-cyan-100 hover:border-cyan-300",
        bar: "bg-cyan-400/15",
        tip: "bg-[#07111f] border-cyan-400/50 text-cyan-50 shadow-[0_0_28px_rgba(34,211,238,0.4)]",
        ring: "#22d3ee",
        dim: 0.72,
        axis: "#67e8f9",
        grid: "#10233a",
        tooltip: { backgroundColor: "#050c18", borderColor: "#155e75", color: "#cffafe" },
      }
    : {
        panel: "bg-white border-slate-200 text-slate-800 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.35)]",
        subcard: "bg-slate-50 border-slate-200",
        divider: "border-slate-200",
        accent: "text-teal-700",
        muted: "text-slate-500",
        btn: "bg-teal-600 text-white border-teal-600 hover:bg-teal-700",
        ghost: "bg-white border-slate-300 text-slate-700 hover:border-teal-500",
        bar: "bg-slate-200",
        tip: "bg-white border-teal-500 text-slate-800 shadow-xl",
        ring: "#0d9488",
        dim: 0.55,
        axis: "#64748b",
        grid: "#e2e8f0",
        tooltip: { backgroundColor: "#ffffff", borderColor: "#e2e8f0", color: "#0f172a" },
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
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      clearInterval(id);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [step, open]);

  const finishGuide = useCallback(() => {
    setStep(-1);
    setRect(null);
    try {
      localStorage.setItem(storageKey, "1");
    } catch {}
  }, [storageKey]);

  const run = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError("");
    setReply("");
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "appverse",
          mode: "summary",
          pageContext: {
            url: window.location.pathname,
            title: pageName,
            content: getSnapshot(),
            headings: [pageName, "Cycle Time Alerts", "Production Quantity Trend", "Detail Data Produksi"],
            components: ["AI Summary", "3D View", "2D Dashboard", "Filter Sumber Data", "Filter Tanggal", "Filter Mesin", "Export CSV"],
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
      setError(e instanceof Error ? e.message : "Gagal membuat ringkasan.");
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

  const statusChartData = [
    { name: "Good", jumlah: metrics.goodCount, color: STATUS_COLOR.Good },
    { name: "Slow", jumlah: metrics.slowCount, color: STATUS_COLOR["Slow Speed"] },
    { name: "Downtime", jumlah: metrics.downtimeCount, color: STATUS_COLOR.Downtime },
  ];

  const downtimeTone =
    metrics.downtimeRate > 10
      ? dark ? "text-rose-400" : "text-rose-600"
      : metrics.downtimeRate > 3
      ? dark ? "text-amber-300" : "text-amber-600"
      : dark ? "text-emerald-400" : "text-emerald-700";

  const cellStatusTone =
    metrics.cellStatus === "Downtime" || metrics.cellStatus === "STOP"
      ? dark ? "text-rose-400" : "text-rose-600"
      : metrics.cellStatus === "Slow Speed"
      ? dark ? "text-amber-300" : "text-amber-600"
      : dark ? "text-emerald-400" : "text-emerald-700";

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
                <p className={`text-[10px] font-bold uppercase tracking-wider mb-1.5 ${ui.accent}`}>Distribusi Status Cycle</p>
                <div className="w-full h-[110px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={statusChartData} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={ui.grid} vertical={false} />
                      <XAxis dataKey="name" stroke={ui.axis} fontSize={10} fontFamily="monospace" />
                      <YAxis stroke={ui.axis} fontSize={10} allowDecimals={false} fontFamily="monospace" />
                      <RechartsTooltip
                        contentStyle={{ ...ui.tooltip, borderRadius: "4px", fontSize: "10px", fontFamily: "monospace" }}
                        itemStyle={{ color: ui.tooltip.color }}
                      />
                      <Bar dataKey="jumlah" radius={[3, 3, 0, 0]} maxBarSize={42} isAnimationActive={false}>
                        {statusChartData.map((entry) => (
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
                      <td className="px-2.5 py-1.5">Total Output</td>
                      <td className="px-2.5 py-1.5 text-right font-bold">{metrics.totalOutput.toLocaleString("id-ID")} pcs</td>
                      <td className={`px-2.5 py-1.5 text-right font-bold ${metrics.totalOutput > 0 ? (dark ? "text-emerald-400" : "text-emerald-700") : ui.muted}`}>
                        {metrics.totalOutput > 0 ? "GOOD" : "EMPTY"}
                      </td>
                    </tr>
                    <tr className={`border-t ${ui.divider}`}>
                      <td className="px-2.5 py-1.5">Downtime Rate</td>
                      <td className="px-2.5 py-1.5 text-right font-bold">{metrics.downtimeRate.toFixed(1)}%</td>
                      <td className={`px-2.5 py-1.5 text-right font-bold ${downtimeTone}`}>
                        {metrics.downtimeRate > 10 ? "BAD" : metrics.downtimeRate > 3 ? "WARN" : "GOOD"}
                      </td>
                    </tr>
                    <tr className={`border-t ${ui.divider}`}>
                      <td className="px-2.5 py-1.5">Sel {metrics.cellName}</td>
                      <td className="px-2.5 py-1.5 text-right font-bold">{metrics.cellElapsed.toFixed(1)}s</td>
                      <td className={`px-2.5 py-1.5 text-right font-bold ${cellStatusTone}`}>{metrics.cellStatus.toUpperCase()}</td>
                    </tr>
                    <tr className={`border-t ${ui.divider}`}>
                      <td className="px-2.5 py-1.5">Est. Listrik</td>
                      <td className="px-2.5 py-1.5 text-right font-bold">
                        {new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(metrics.electricityCost)}
                      </td>
                      <td className={`px-2.5 py-1.5 text-right font-bold ${ui.muted}`}>{metrics.activeUsersCount} Operator</td>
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
                    <p className={dark ? "text-rose-400 font-bold" : "text-rose-600 font-bold"}>{error}</p>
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
                {loading ? "Menunggu ringkasan..." : "Lanjut"}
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

export default function DashboardPage() {
  const [source, setSource] = useState<DataSource>("sim");
  const [view, setView] = useState<ViewMode>("3d");
  const [dark, setDark] = useState(false);
  const [apiData, setApiData] = useState<MachineData[]>([]);
  const [apiError, setApiError] = useState(false);
  const [liveData, setLiveData] = useState<MachineData[]>([]);
  const [sessionStart, setSessionStart] = useState<number | null>(null);
  const [, setControlTick] = useState(0);

  const [selectedDate, setSelectedDate] = useState<string>(() => dateKey(new Date()));
  const [selectedMachine, setSelectedMachine] = useState<string>("All");
  const [timeFilter, setTimeFilter] = useState<string>("daily");

  const cyclesRef = useRef<LiveCycle[]>([]);
  const countCache = useRef(new Map<string, number>());
  const ui = dark ? THEMES.dark : THEMES.light;

  useEffect(() => {
    try {
      const saved = localStorage.getItem("theme") ?? localStorage.getItem("press-theme");
      setDark(saved ? saved === "dark" : document.documentElement.classList.contains("dark"));
    } catch {
      setDark(false);
    }
    const onThemeEvent = (e: Event) => {
      const next = (e as CustomEvent<{ theme?: "light" | "dark" }>).detail?.theme;
      if (next === "dark" || next === "light") setDark(next === "dark");
    };
    const onStorage = (e: StorageEvent) => {
      if ((e.key === "theme" || e.key === "press-theme") && (e.newValue === "dark" || e.newValue === "light")) {
        setDark(e.newValue === "dark");
      }
    };
    window.addEventListener("themechange", onThemeEvent);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("themechange", onThemeEvent);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    const mode = next ? "dark" : "light";
    setDark(next);
    try {
      localStorage.setItem("press-theme", mode);
      localStorage.setItem("theme", mode);
    } catch {}
    window.dispatchEvent(new CustomEvent("themechange", { detail: { theme: mode } }));
  };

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

  const processedData = useMemo(() => {
    const filtered = rawData.filter((d) => {
      const dateMatch = d.timestamp ? d.timestamp.startsWith(selectedDate) : false;
      const machineMatch = selectedMachine === "All" || d.machine_no === selectedMachine;
      return dateMatch && machineMatch;
    });

    const prevTime: Record<string, number> = {};
    const cycles = new Array<number>(filtered.length);
    let goodCount = 0;
    let slowCount = 0;
    let totalDowntimeCount = 0;
    for (let i = 0; i < filtered.length; i++) {
      const key = CYCLE_PER_MACHINE ? filtered[i].machine_no : "all";
      const current = new Date(filtered[i].timestamp || 0).getTime();
      cycles[i] = key in prevTime ? (current - prevTime[key]) / 1000 : 0;
      prevTime[key] = current;
      const st = classify(cycles[i]);
      if (st === "Downtime") totalDowntimeCount++;
      else if (st === "Slow Speed") slowCount++;
      else goodCount++;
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

    return {
      filtered,
      cycles,
      chartData,
      alerts,
      rows,
      totalOutput,
      goodCount,
      slowCount,
      downtimeCount: totalDowntimeCount,
      activeUsers,
      downtimeRate,
      electricityCost,
    };
  }, [rawData, selectedDate, selectedMachine]);

  const bottomChartData = useMemo(() => {
    const machineFiltered = rawData.filter((d) => selectedMachine === "All" || d.machine_no === selectedMachine);
    const targetDate = new Date(`${selectedDate}T00:00:00`);
    const targetYear = targetDate.getFullYear();
    const targetMonth = targetDate.getMonth();
    if (Number.isNaN(targetYear)) return [];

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
      <div className={`min-h-screen flex items-center justify-center font-mono font-bold tracking-widest uppercase text-xs ${dark ? "bg-[#030712] text-cyan-300" : "bg-slate-50 text-teal-600"}`}>
        Loading Dashboard...
      </div>
    );
  }

  const currentCellSnapshot = getCellState(Date.now());
  const summaryMetrics: SummaryMetrics = {
    totalOutput: processedData.totalOutput,
    goodCount: processedData.goodCount,
    slowCount: processedData.slowCount,
    downtimeCount: processedData.downtimeCount,
    downtimeRate: Number(processedData.downtimeRate),
    activeUsersCount: processedData.activeUsers.length,
    electricityCost: processedData.electricityCost,
    cellName,
    cellStatus: currentCellSnapshot.paused ? "STOP" : classify(currentCellSnapshot.elapsed),
    cellElapsed: currentCellSnapshot.elapsed,
  };

  const getSnapshot = () => {
    const p = processedData;
    const s = getCellState(Date.now());
    return [
      `Mesin: ${selectedMachine === "All" ? "Semua mesin" : selectedMachine}`,
      `Tanggal: ${selectedDate}`,
      `Sumber data: ${source === "sim" ? "simulasi" : "API"}`,
      `Total output: ${p.totalOutput} pcs (Good: ${p.goodCount}, Slow: ${p.slowCount}, Downtime: ${p.downtimeCount})`,
      `Operator aktif: ${p.activeUsers.join(", ") || "-"}`,
      `Downtime rate: ${p.downtimeRate}% (cycle lebih dari 60 detik)`,
      `Estimasi biaya listrik: Rp ${Math.round(p.electricityCost)}`,
      `Sel robot ${cellName}: status ${classify(s.elapsed)}, produk ${s.product}, operator ${s.user}, count ${s.count}, cycle berjalan ${s.elapsed.toFixed(1)} detik${s.paused ? ", robot dihentikan" : ""}`,
      `Alert terbaru: ${p.alerts.slice(0, 8).map((a) => `${a.time} ${a.machine} ${a.msg}`).join("; ") || "tidak ada"}`,
      `Produksi per periode (${timeFilter}): ${bottomChartData.filter((d) => d.qty > 0).slice(0, 24).map((d) => `${d.label}=${d.qty}`).join(", ") || "tidak ada"}`,
    ].join("\n");
  };

  const getLiveData = () => {
    const p = processedData;
    const s = getCellState(Date.now());
    return {
      source,
      selectedDate,
      selectedMachine,
      timeFilter,
      kpi: {
        totalOutput: p.totalOutput,
        goodCount: p.goodCount,
        slowCount: p.slowCount,
        downtimeCount: p.downtimeCount,
        activeUsers: p.activeUsers,
        downtimeRatePct: Number(p.downtimeRate),
        electricityCostIdr: Math.round(p.electricityCost),
      },
      robotCell: {
        machine: cellName,
        status: s.paused ? "STOP" : classify(s.elapsed),
        product: s.product,
        operator: s.user,
        count: s.count,
        cycleElapsedSec: Number(s.elapsed.toFixed(1)),
        paused: s.paused,
        stalled: s.stalled,
      },
      recentAlerts: p.alerts.slice(0, 10),
      trend: bottomChartData.filter((d) => d.qty > 0).slice(0, 24),
      recentRows: p.rows.slice(0, 10).map((r) => ({
        time: r.time,
        machine: r.machine_no,
        count: r.count_no,
        product: r.product_name,
        user: r.user,
        cycleTimeSec: Number(r.cycleTime.toFixed(1)),
        status: r.status,
      })),
    };
  };

  const CustomDot = (props: { cx?: number; cy?: number; payload?: { color: string } }) => {
    const { cx, cy, payload } = props;
    if (cx === undefined || cy === undefined || !payload) return null;
    return <circle cx={cx} cy={cy} r={3.5} fill={payload.color} stroke={dark ? "#030712" : "#ffffff"} strokeWidth={1.5} />;
  };

  const tooltipStyle = { ...ui.tooltip, borderRadius: "4px", fontSize: "11px", fontFamily: "monospace" };
  const card = `border rounded ${ui.card}`;
  const heading = `text-xs font-bold uppercase tracking-wider font-mono ${ui.accent}`;
  const statTitle = `text-[11px] font-bold uppercase tracking-wider font-mono border-b pb-1.5 mb-2 ${ui.accent} ${ui.divider}`;
  const field = `border text-xs rounded px-3 py-2 focus:outline-none font-mono shadow-sm transition-colors ${dark ? "focus:border-cyan-300" : "focus:border-teal-500"} ${ui.input}`;
  const segment = (active: boolean) =>
    `px-3 py-2 text-xs font-mono transition-colors ${active ? ui.active : ui.input}`;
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
      <style>{PAGE_CSS}</style>
      <header className={`${card} px-6 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4`}>
        <div>
          <h1 className={`text-sm font-bold tracking-wider uppercase ${ui.title} ${dark ? "[text-shadow:0_0_14px_rgba(34,211,238,0.55)]" : ""}`}>Robot Welding <span className={ui.accent}>: Body Assembly Line</span></h1>
          <p className={`text-xs font-mono mt-0.5 ${ui.muted}`}>
            Real-time Monitoring : <span className={`font-semibold ${ui.accent}`}>{selectedMachine === "All" ? "All Machines" : selectedMachine}</span>
            {source === "sim" ? " (data simulasi)" : " (data API)"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className={`flex rounded overflow-hidden border ${ui.frame}`}>
            <button type="button" className={segment(view === "3d")} onClick={() => setView("3d")}>3D View</button>
            <button type="button" className={segment(view === "2d")} onClick={() => setView("2d")}>2D Dashboard</button>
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
          <AiSummary
            dark={dark}
            pageKey="scada-robot"
            pageName="Robot Welding : Body Assembly Line"
            metrics={summaryMetrics}
            getSnapshot={getSnapshot}
            getLiveData={getLiveData}
          />
          <button type="button" onClick={toggleTheme} className={field}>{dark ? "☀ Light" : "☾ Dark"}</button>
        </div>
      </header>

      {source === "api" && apiError && (
        <div className="border border-rose-400 text-rose-500 rounded px-4 py-2 text-xs font-mono">
          Gagal mengambil data dari /api/machine_press. Dicoba lagi tiap 10 detik.
        </div>
      )}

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
          <span className={`text-2xl font-bold font-mono ${Number(processedData.downtimeRate) > 10 ? "text-rose-500" : dark ? "text-cyan-300" : "text-teal-500"}`}>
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
              <button type="button" onClick={() => controlCycle("stop")} className={field}>
                {liveCycle?.pausedAt != null ? "▶ Jalankan Robot" : "■ Stop Robot"}
              </button>
              <button type="button" onClick={() => controlCycle("slow")} className={field}>
                {liveCycle?.nextSlow ? "Slow antre..." : "Simulasi Slow (cycle berikutnya)"}
              </button>
              <button type="button" onClick={() => controlCycle("down")} className={field}>Simulasi Downtime</button>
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
                    <Line type="monotone" dataKey="cycleTime" stroke={ui.line} strokeWidth={2} dot={<CustomDot />} activeDot={{ r: 6, strokeWidth: 0 }} isAnimationActive={false} />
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
                    <Cell key={`cell-${index}`} fill={entry.qty > 0 ? ui.line : ui.emptyBar} />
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

      <div className={`${card} p-5`}>
        <div className={`flex justify-between items-center border-b pb-2 mb-3 ${ui.divider}`}>
          <h3 className={heading}>Detail Data Produksi ({MAX_TABLE_ROWS} terbaru)</h3>
          <button type="button" onClick={exportCsv} className={`border text-[10px] rounded px-2 py-1 font-mono ${ui.input}`}>Export CSV</button>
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
