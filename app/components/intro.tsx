"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

type IntroProps = {
  duration?: number;
  onReveal?: () => void;
  onFinish?: () => void;
};

type Vec3 = [number, number, number];
type Painter = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

const PALETTE = [0x6366f1, 0x06b6d4, 0x10b981, 0xf59e0b, 0x8b5cf6];
const FONT = "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
const STAGES = [
  "Membaca Sensor Lapangan",
  "Sinkronisasi Controller PLC",
  "Menghubungkan Server Database",
  "Memuat Dashboard",
  "Mengaktifkan AI Analytic Agent",
];

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const createRandom = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const disposeScene = (scene: THREE.Scene) => {
  scene.traverse((obj) => {
    const target = obj as THREE.Mesh;
    if (target.geometry) target.geometry.dispose();
    const material = target.material as THREE.Material | THREE.Material[] | undefined;
    if (!material) return;
    const list = Array.isArray(material) ? material : [material];
    list.forEach((m) => {
      const map = (m as THREE.MeshBasicMaterial).map;
      if (map) map.dispose();
      m.dispose();
    });
  });
};

const createRenderer = (alpha: boolean) => {
  try {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    return renderer;
  } catch {
    return null;
  }
};

const roundedRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
  ctx.lineTo(x + w, y + h - r);
  ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  ctx.lineTo(x + r, y + h);
  ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  ctx.lineTo(x, y + r);
  ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  ctx.closePath();
};

const canvasTexture = (w: number, h: number, paint: Painter) => {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) paint(ctx, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
};

const cardTexture = (w: number, h: number, title: string, paint: Painter) =>
  canvasTexture(w, h, (ctx) => {
    roundedRect(ctx, 4, 4, w - 8, h - 8, 26);
    ctx.fillStyle = "rgba(255,255,255,0.86)";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#a5b4fc";
    ctx.stroke();
    if (title) {
      ctx.fillStyle = "#10b981";
      ctx.beginPath();
      ctx.arc(40, 44, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#475569";
      ctx.font = `700 26px ${FONT}`;
      ctx.textBaseline = "middle";
      ctx.fillText(title, 60, 46);
    }
    paint(ctx, w, h);
  });

const tagTexture = (text: string, color: string) =>
  cardTexture(512, 180, "", (ctx, w, h) => {
    ctx.fillStyle = color;
    ctx.font = `800 84px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, h / 2 + 6);
    ctx.fillStyle = "#10b981";
    ctx.beginPath();
    ctx.arc(40, 40, 9, 0, Math.PI * 2);
    ctx.fill();
  });

const circuitTexture = (rand: () => number) =>
  canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 0, w, h);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let i = 0; i < 46; i++) {
      let x = Math.round(rand() * 16) * 32;
      let y = Math.round(rand() * 16) * 32;
      ctx.strokeStyle = rand() < 0.25 ? "#67e8f9" : "#c7d2fe";
      ctx.lineWidth = rand() < 0.3 ? 5 : 3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const steps = 2 + Math.floor(rand() * 4);
      for (let s = 0; s < steps; s++) {
        const len = (1 + Math.floor(rand() * 4)) * 32;
        const dir = Math.floor(rand() * 4);
        if (dir === 0) x += len;
        else if (dir === 1) y += len;
        else if (dir === 2) {
          x += len;
          y += len;
        } else {
          x += len;
          y -= len;
        }
        ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  });

export default function Intro({ duration = 5000, onReveal, onFinish }: IntroProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const revealRef = useRef(onReveal);
  const finishRef = useRef(onFinish);

  useEffect(() => {
    revealRef.current = onReveal;
    finishRef.current = onFinish;
  }, [onReveal, onFinish]);

  useEffect(() => {
    const mount = mountRef.current;
    const root = rootRef.current;
    if (!mount || !root) return;

    const total = clamp(duration, 3000, 20000);
    const beforeEnd = (ms: number) => 1 - ms / total;
    const renderer = createRenderer(false);

    if (!renderer) {
      const a = window.setTimeout(() => revealRef.current?.(), 50);
      const b = window.setTimeout(() => finishRef.current?.(), 800);
      return () => {
        window.clearTimeout(a);
        window.clearTimeout(b);
      };
    }

    const BG = 0xf8fafc;
    const ROOMS = 34;
    const GAP = 16;
    const W = 22;
    const H = 14;
    const LENGTH = ROOMS * GAP;
    const zStart = 12;
    const zEnd = -(ROOMS - 1) * GAP + 4;

    renderer.setClearColor(BG, 1);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(BG, 18, 150);

    const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 400);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xc7d2fe, 1.25));
    const sun = new THREE.DirectionalLight(0xffffff, 1.35);
    sun.position.set(6, 12, 8);
    scene.add(sun);
    const glow = new THREE.PointLight(0x818cf8, 60, 70, 1.6);
    scene.add(glow);

    const rand = createRandom(20261231);
    const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];

    const std = (color: number, roughness = 0.5, metalness = 0.1) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const basic = (color: number, opacity = 1) =>
      new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity });

    const mWhite = std(0xffffff, 0.6);
    const mSlate = std(0x94a3b8, 0.35, 0.6);
    const mDark = std(0x475569, 0.4, 0.5);
    const mIndigo = std(0x6366f1, 0.4, 0.2);
    const mViolet = std(0x8b5cf6, 0.35, 0.2);
    const mCyan = std(0x06b6d4, 0.4, 0.2);
    const mLedGreen = basic(0x10b981);
    const mLedAmber = basic(0xf59e0b);
    const mLedCyan = basic(0x22d3ee);
    const mWire = new THREE.MeshBasicMaterial({ color: 0x6366f1, wireframe: true, transparent: true, opacity: 0.65 });

    const gBox = new THREE.BoxGeometry(1, 1, 1);
    const gCyl = new THREE.CylinderGeometry(1, 1, 1, 28);
    const gHex = new THREE.CylinderGeometry(1, 1, 1, 6);
    const gIco = new THREE.IcosahedronGeometry(1, 1);
    const gOct = new THREE.OctahedronGeometry(1);
    const gArc = new THREE.TorusGeometry(1, 0.05, 6, 20, Math.PI / 2);

    const part = (
      parent: THREE.Object3D,
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      p: Vec3,
      s: Vec3 = [1, 1, 1],
      r: Vec3 = [0, 0, 0]
    ) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(p[0], p[1], p[2]);
      mesh.scale.set(s[0], s[1], s[2]);
      mesh.rotation.set(r[0], r[1], r[2]);
      parent.add(mesh);
      return mesh;
    };

    const buildServer = () => {
      const g = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const y = (k - 1.5) * 0.62;
        part(g, gBox, mWhite, [0, y, 0], [1.6, 0.5, 1.1]);
        part(g, gBox, mLedGreen, [-0.4, y, 0.56], [0.5, 0.06, 0.02]);
        part(g, gBox, mLedAmber, [0.55, y, 0.56], [0.1, 0.1, 0.02]);
      }
      return g;
    };

    const buildDatabase = () => {
      const g = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const y = (k - 1) * 0.56;
        part(g, gCyl, mWhite, [0, y, 0], [0.85, 0.44, 0.85]);
        part(g, gCyl, mCyan, [0, y + 0.27, 0], [0.87, 0.06, 0.87]);
      }
      return g;
    };

    const buildChip = () => {
      const g = new THREE.Group();
      const body = new THREE.Group();
      body.rotation.x = 1.05;
      part(body, gBox, mDark, [0, 0, 0], [1.5, 0.18, 1.5]);
      part(body, gBox, mIndigo, [0, 0.12, 0], [0.8, 0.08, 0.8]);
      part(body, gBox, mLedCyan, [0, 0.17, 0], [0.3, 0.02, 0.3]);
      for (let k = 0; k < 5; k++) {
        const o = (k - 2) * 0.28;
        part(body, gBox, mSlate, [o, 0, 0.85], [0.1, 0.06, 0.24]);
        part(body, gBox, mSlate, [o, 0, -0.85], [0.1, 0.06, 0.24]);
        part(body, gBox, mSlate, [0.85, 0, o], [0.24, 0.06, 0.1]);
        part(body, gBox, mSlate, [-0.85, 0, o], [0.24, 0.06, 0.1]);
      }
      g.add(body);
      return g;
    };

    const buildSensor = () => {
      const g = new THREE.Group();
      part(g, gCyl, mIndigo, [0, 0.45, 0], [0.7, 0.5, 0.7], [Math.PI / 2, 0, 0]);
      part(g, gCyl, mWhite, [0, 0.45, 0.27], [0.54, 0.04, 0.54], [Math.PI / 2, 0, 0]);
      part(g, gBox, mLedAmber, [0.12, 0.55, 0.3], [0.06, 0.4, 0.02], [0, 0, -0.7]);
      part(g, gCyl, mSlate, [0, -0.35, 0], [0.18, 0.6, 0.18]);
      part(g, gHex, mDark, [0, -0.75, 0], [0.3, 0.24, 0.3]);
      part(g, gCyl, mSlate, [0, -1.05, 0], [0.14, 0.36, 0.14]);
      return g;
    };

    const buildAgent = () => {
      const g = new THREE.Group();
      part(g, gIco, mWire, [0, 0, 0], [1.05, 1.05, 1.05]);
      part(g, gOct, mViolet, [0, 0, 0], [0.5, 0.5, 0.5]);
      return g;
    };

    const buildGateway = () => {
      const g = new THREE.Group();
      part(g, gBox, mWhite, [0, -0.3, 0], [1.7, 0.5, 1]);
      part(g, gCyl, mSlate, [-0.6, 0.35, 0], [0.05, 0.9, 0.05]);
      part(g, gCyl, mSlate, [0.6, 0.35, 0], [0.05, 0.9, 0.05]);
      [-0.3, 0, 0.3].forEach((x) => part(g, gBox, mLedGreen, [x, -0.3, 0.51], [0.12, 0.08, 0.02]));
      [0.45, 0.75, 1.05].forEach((r) => part(g, gArc, mLedCyan, [0, 0.55, 0], [r, r, 1], [0, 0, Math.PI / 4]));
      return g;
    };

    const deviceBuilders = [buildSensor, buildChip, buildGateway, buildServer, buildDatabase, buildAgent];

    const chartTextures = [
      cardTexture(512, 320, "OEE LINE 1", (ctx) => {
        const values = [0.5, 0.72, 0.6, 0.86, 0.66, 0.92, 0.78];
        values.forEach((v, k) => {
          ctx.fillStyle = k % 2 ? "#06b6d4" : "#6366f1";
          roundedRect(ctx, 44 + k * 62, 280 - v * 190, 40, v * 190, 8);
          ctx.fill();
        });
      }),
      cardTexture(512, 320, "PRESSURE TREND", (ctx) => {
        const values = [0.4, 0.55, 0.48, 0.7, 0.62, 0.8, 0.72, 0.9];
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 2;
        [120, 180, 240].forEach((y) => {
          ctx.beginPath();
          ctx.moveTo(36, y);
          ctx.lineTo(476, y);
          ctx.stroke();
        });
        ctx.beginPath();
        values.forEach((v, k) => {
          const x = 40 + k * 62;
          const y = 286 - v * 200;
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = "#10b981";
        ctx.lineWidth = 7;
        ctx.lineJoin = "round";
        ctx.stroke();
        ctx.lineTo(474, 286);
        ctx.lineTo(40, 286);
        ctx.closePath();
        ctx.fillStyle = "rgba(16,185,129,0.16)";
        ctx.fill();
      }),
      cardTexture(512, 320, "POWER LOAD", (ctx, w) => {
        ctx.lineCap = "round";
        ctx.lineWidth = 30;
        ctx.strokeStyle = "#e2e8f0";
        ctx.beginPath();
        ctx.arc(w / 2, 220, 110, Math.PI, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = "#6366f1";
        ctx.beginPath();
        ctx.arc(w / 2, 220, 110, Math.PI, Math.PI * 1.78);
        ctx.stroke();
        ctx.fillStyle = "#334155";
        ctx.font = `800 64px ${FONT}`;
        ctx.textAlign = "center";
        ctx.fillText("78%", w / 2, 232);
      }),
      cardTexture(512, 320, "DATA INTEGRATION", (ctx) => {
        ["#10b981", "#10b981", "#f59e0b", "#10b981"].forEach((color, k) => {
          const y = 96 + k * 52;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(52, y + 14, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#cbd5e1";
          roundedRect(ctx, 82, y, 200 + ((k * 53) % 110), 28, 10);
          ctx.fill();
          ctx.fillStyle = "#c7d2fe";
          roundedRect(ctx, 404, y, 70, 28, 10);
          ctx.fill();
        });
      }),
    ];

    const tagColors = ["#4f46e5", "#0891b2", "#059669", "#7c3aed"];
    const tagTextures = ["MQTT", "OPC UA", "MODBUS", "PLC", "SCADA", "SQL", "REST API", "MES", "ERP", "AI AGENT"].map(
      (text, k) => tagTexture(text, tagColors[k % tagColors.length])
    );

    const gChart = new THREE.PlaneGeometry(5.2, 3.25);
    const gTag = new THREE.PlaneGeometry(4.4, 1.55);
    const panelMaterial = (map: THREE.Texture) =>
      new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const chartMaterials = chartTextures.map(panelMaterial);
    const tagMaterials = tagTextures.map(panelMaterial);

    const buckets: Record<string, THREE.Matrix4[]> = { beams: [], floors: [], walls: [], lattice: [], accents: [] };
    const euler = new THREE.Euler();
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();

    const local = (p: Vec3, s: Vec3 = [1, 1, 1], r: Vec3 = [0, 0, 0]) => {
      euler.set(r[0], r[1], r[2]);
      quat.setFromEuler(euler);
      pos.set(p[0], p[1], p[2]);
      scl.set(s[0], s[1], s[2]);
      return new THREE.Matrix4().compose(pos, quat, scl);
    };

    const place = (bucket: THREE.Matrix4[], parent: THREE.Matrix4, p: Vec3, s: Vec3, r?: Vec3) =>
      bucket.push(local(p, s, r).premultiply(parent));

    const anchor = (parent: THREE.Matrix4, p: Vec3, s: Vec3 = [1, 1, 1], r?: Vec3) => {
      const holder = new THREE.Group();
      holder.matrixAutoUpdate = false;
      holder.matrix.copy(local(p, s, r).premultiply(parent));
      scene.add(holder);
      return holder;
    };

    const devices: THREE.Group[] = [];
    const spinners: { group: THREE.Group; speed: number }[] = [];
    const linkPoints: THREE.Vector3[] = [];

    for (let i = 0; i < ROOMS; i++) {
      const roll = i < 2 ? 0 : Math.floor(rand() * 4) * (Math.PI / 2) + (rand() - 0.5) * 0.55;
      const ox = i < 2 ? 0 : (rand() - 0.5) * 3;
      const oy = i < 2 ? 0 : (rand() - 0.5) * 2;
      const parent = new THREE.Matrix4().makeRotationZ(roll).setPosition(ox, oy, -i * GAP);

      place(buckets.beams, parent, [0, H / 2, 0], [W + 0.4, 0.4, 0.4]);
      place(buckets.beams, parent, [0, -H / 2, 0], [W + 0.4, 0.4, 0.4]);
      place(buckets.beams, parent, [-W / 2, 0, 0], [0.4, H + 0.4, 0.4]);
      place(buckets.beams, parent, [W / 2, 0, 0], [0.4, H + 0.4, 0.4]);

      if (rand() < 0.7) place(buckets.floors, parent, [0, -H / 2, -GAP / 2], [W, 0.16, GAP * 0.92]);

      [-1, 1].forEach((side) => {
        if (rand() > 0.4) return;
        const depth = GAP * 0.8;
        place(buckets.walls, parent, [side * (W / 2), 0, -GAP / 2], [0.1, H, depth]);
        for (let k = 0; k < 6; k++) {
          place(
            buckets.lattice,
            parent,
            [side * (W / 2 - 0.12), 0, -GAP / 2 + ((k - 2.5) * depth) / 6],
            [0.12, H, 0.12]
          );
        }
      });

      [-1, 1].forEach((sx) =>
        place(buckets.accents, parent, [sx * (W / 2 - 0.8), -(H / 2 - 0.8), 0], [0.4, 0.4, 0.4])
      );

      const chartAngle = rand() * Math.PI * 2;
      const chartRadius = 7 + rand() * 1.8;
      const cx = Math.cos(chartAngle) * chartRadius * 1.1;
      const cy = Math.sin(chartAngle) * chartRadius * 0.62;
      const chart = new THREE.Mesh(gChart, pick(chartMaterials));
      anchor(parent, [cx, cy, -rand() * GAP], [1, 1, 1], [0, -Math.sign(cx) * 0.55, (rand() - 0.5) * 0.3]).add(chart);

      const tagAngle = chartAngle + Math.PI * (0.7 + rand() * 0.6);
      const tagRadius = 6.5 + rand() * 2;
      const tx = Math.cos(tagAngle) * tagRadius * 1.1;
      const ty = Math.sin(tagAngle) * tagRadius * 0.62;
      const tag = new THREE.Mesh(gTag, tagMaterials[i % tagMaterials.length]);
      anchor(parent, [tx, ty, -rand() * GAP], [1, 1, 1], [0, -Math.sign(tx) * 0.5, (rand() - 0.5) * 0.3]).add(tag);

      const side = i % 2 ? 1 : -1;
      const dp: Vec3 = [side * (W / 2 - 3), (rand() - 0.5) * H * 0.45, -rand() * GAP];
      const device = deviceBuilders[i % deviceBuilders.length]();
      anchor(parent, dp, [1.3, 1.3, 1.3]).add(device);
      devices.push(device);
      linkPoints.push(
        new THREE.Vector3(dp[0], dp[1], dp[2]).applyMatrix4(parent),
        new THREE.Vector3(0, 0, dp[2] - 6).applyMatrix4(parent)
      );

      if (i % 3 === 1) {
        const holder = anchor(parent, [0, 0, -GAP / 2]);
        const outer = new THREE.Mesh(new THREE.TorusGeometry(6.4, 0.14, 6, 8), mIndigo);
        outer.rotation.z = Math.PI / 8;
        holder.add(outer);
        const spin = new THREE.Group();
        for (let k = 0; k < 3; k++) {
          const arc = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.09, 6, 24, 1.3), mLedCyan);
          arc.rotation.z = (k * Math.PI * 2) / 3;
          spin.add(arc);
        }
        holder.add(spin);
        spinners.push({ group: spin, speed: (i % 2 ? 1 : -1) * 1.4 });
      }
    }

    const bucketMaterials: Record<string, THREE.Material> = {
      beams: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 }),
      floors: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, map: circuitTexture(rand) }),
      walls: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, transparent: true, opacity: 0.8 }),
      lattice: new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.6 }),
      accents: basic(0x6366f1),
    };

    Object.keys(buckets).forEach((key) => {
      const list = buckets[key];
      const mesh = new THREE.InstancedMesh(gBox, bucketMaterials[key], list.length);
      list.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
    });

    scene.add(
      new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(linkPoints),
        new THREE.LineBasicMaterial({ color: 0x818cf8, transparent: true, opacity: 0.7 })
      )
    );

    const STREAMS = 520;
    const streams = new THREE.InstancedMesh(gBox, new THREE.MeshBasicMaterial({ color: 0xffffff }), STREAMS);
    streams.frustumCulled = false;
    const streamData = new Float32Array(STREAMS * 5);
    const color = new THREE.Color();
    for (let i = 0; i < STREAMS; i++) {
      const angle = rand() * Math.PI * 2;
      const radius = 4.8 + rand() * 5.7;
      streamData[i * 5] = Math.cos(angle) * radius;
      streamData[i * 5 + 1] = Math.sin(angle) * radius * 0.62;
      streamData[i * 5 + 2] = rand() * LENGTH;
      streamData[i * 5 + 3] = 50 + rand() * 120;
      streamData[i * 5 + 4] = 1.5 + rand() * 5.5;
      streams.setColorAt(i, color.setHex(pick(PALETTE)));
    }
    scene.add(streams);

    const STRANDS = 3;
    const PER_STRAND = 14;
    const helix = new THREE.InstancedMesh(gOct, new THREE.MeshBasicMaterial({ color: 0xffffff }), STRANDS * PER_STRAND);
    helix.frustumCulled = false;
    for (let i = 0; i < STRANDS * PER_STRAND; i++) {
      helix.setColorAt(i, color.setHex(PALETTE[Math.floor(i / PER_STRAND) % PALETTE.length]));
    }
    scene.add(helix);

    const DUST = 1400;
    const dustPositions = new Float32Array(DUST * 3);
    for (let i = 0; i < DUST; i++) {
      dustPositions[i * 3] = (rand() - 0.5) * W * 1.1;
      dustPositions[i * 3 + 1] = (rand() - 0.5) * H * 1.1;
      dustPositions[i * 3 + 2] = zStart - rand() * LENGTH;
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
    scene.add(
      new THREE.Points(
        dustGeometry,
        new THREE.PointsMaterial({ color: 0x818cf8, size: 0.09, transparent: true, opacity: 0.8 })
      )
    );

    const portal = new THREE.Group();
    portal.position.set(0, 0, zEnd - 16);
    [3, 4.3, 5.6].forEach((radius, k) => {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(radius, 0.1, 8, 6 + k * 2),
        new THREE.MeshBasicMaterial({ color: PALETTE[k], fog: false })
      );
      portal.add(ring);
    });
    scene.add(portal);

    const resize = () => {
      const w = mount.clientWidth || window.innerWidth;
      const h = mount.clientHeight || window.innerHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);

    const matrix = new THREE.Matrix4();
    const identity = new THREE.Quaternion();
    const spinQuat = new THREE.Quaternion();
    const start = performance.now();
    let frame = 0;
    let revealed = false;
    let finished = false;
    let stageIndex = -1;

    const tick = (now: number) => {
      const elapsed = (now - start) / 1000;
      const t = clamp((now - start) / total, 0, 1);
      const travel = Math.pow(t, 1.9);
      const calm = 1 - smoothstep(0.7, 1, t);

      camera.position.set(
        Math.sin(t * Math.PI * 3) * 1.4 * calm,
        Math.cos(t * Math.PI * 2.2) * 0.9 * calm,
        zStart + (zEnd - zStart) * travel
      );
      camera.rotation.set(0, 0, travel * Math.PI * 1.5 + Math.sin(t * Math.PI * 2) * 0.12 * calm);
      camera.fov = 62 + 36 * smoothstep(0.45, 1, t);
      camera.updateProjectionMatrix();
      glow.position.copy(camera.position);

      for (let i = 0; i < STREAMS; i++) {
        const o = i * 5;
        const z = zStart - ((streamData[o + 2] + elapsed * streamData[o + 3]) % LENGTH);
        pos.set(streamData[o], streamData[o + 1], z);
        scl.set(0.07, 0.07, streamData[o + 4]);
        streams.setMatrixAt(i, matrix.compose(pos, identity, scl));
      }
      streams.instanceMatrix.needsUpdate = true;

      const helixSize = 0.2 * (1 - smoothstep(beforeEnd(2200), beforeEnd(1500), t));
      euler.set(elapsed * 2, elapsed * 3, 0);
      spinQuat.setFromEuler(euler);
      for (let s = 0; s < STRANDS; s++) {
        for (let k = 0; k < PER_STRAND; k++) {
          const angle = k * 0.55 - elapsed * 2.6 + (s * Math.PI * 2) / STRANDS;
          const radius = 2.5 + Math.sin(elapsed * 2 + k) * 0.3;
          pos.set(Math.cos(angle) * radius, Math.sin(angle) * radius, camera.position.z - 7 - k * 2.6);
          scl.setScalar(helixSize * (1 + 0.4 * Math.sin(elapsed * 6 + k + s)));
          helix.setMatrixAt(s * PER_STRAND + k, matrix.compose(pos, spinQuat, scl));
        }
      }
      helix.instanceMatrix.needsUpdate = true;

      devices.forEach((device, i) => {
        device.rotation.y = elapsed * 0.9 + i;
      });
      spinners.forEach((spinner) => {
        spinner.group.rotation.z = elapsed * spinner.speed;
      });
      portal.children.forEach((ring, k) => {
        ring.rotation.z = elapsed * (k % 2 ? -1.2 : 1.6);
      });

      renderer.render(scene, camera);

      if (labelRef.current) {
        labelRef.current.style.opacity = String(1 - smoothstep(0.12, 0.38, t));
        labelRef.current.style.transform = `scale(${1 + t * 1.6})`;
      }
      if (hudRef.current) hudRef.current.style.opacity = String(1 - smoothstep(beforeEnd(2300), beforeEnd(1900), t));
      const progress = Math.min(1, t / beforeEnd(2000));
      if (barRef.current) barRef.current.style.width = `${progress * 100}%`;
      const nextStage = Math.min(STAGES.length - 1, Math.floor(progress * STAGES.length));
      if (nextStage !== stageIndex && stageRef.current) {
        stageIndex = nextStage;
        stageRef.current.textContent = STAGES[nextStage];
      }
      if (flashRef.current) flashRef.current.style.opacity = String(smoothstep(beforeEnd(1900), beforeEnd(1300), t));
      root.style.opacity = String(1 - smoothstep(beforeEnd(1200), beforeEnd(100), t));

      if (!revealed && t >= beforeEnd(1250)) {
        revealed = true;
        root.style.pointerEvents = "none";
        revealRef.current?.();
      }

      if (t >= 1) {
        if (!finished) {
          finished = true;
          finishRef.current?.();
        }
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      disposeScene(scene);
      [...chartMaterials, ...tagMaterials].forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
      [gBox, gCyl, gHex, gIco, gOct, gArc, gChart, gTag].forEach((g) => g.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, [duration]);

  return (
    <div ref={rootRef} aria-hidden className="fixed inset-0 z-[100] overflow-hidden bg-slate-50">
      <div ref={mountRef} className="absolute inset-0" />
      <div
        ref={labelRef}
        className="pointer-events-none absolute inset-0 flex select-none flex-col items-center justify-center leading-none"
      >
        <span className="bg-gradient-to-r from-cyan-500 via-blue-600 to-indigo-600 bg-clip-text text-3xl font-extrabold tracking-wider text-transparent sm:text-5xl">
          TRANSINDO
        </span>
        <span className="mt-3 text-xs font-bold uppercase tracking-[0.4em] text-slate-500 sm:text-sm">
          AIOT STUDIO
        </span>
      </div>
      <div
        ref={hudRef}
        className="pointer-events-none absolute inset-x-0 bottom-10 flex select-none flex-col items-center gap-3 px-6"
      >
        <div className="flex items-center gap-2 rounded-full border border-indigo-100 bg-white/80 px-4 py-1.5 shadow-sm backdrop-blur">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          <span ref={stageRef} className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-600">
            {STAGES[0]}
          </span>
        </div>
        <div className="h-1 w-56 overflow-hidden rounded-full bg-slate-200/80 sm:w-72">
          <div ref={barRef} className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-indigo-600" style={{ width: "0%" }} />
        </div>
      </div>
      <div ref={flashRef} className="pointer-events-none absolute inset-0 bg-white" style={{ opacity: 0 }} />
    </div>
  );
}

export function LoginBackground({ className = "" }: { className?: string }) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const renderer = createRenderer(true);
    if (!renderer) return;

    const CAM_Z = 30;
    const FOV = 50;
    const LINK = 7;
    const MAX_SEGMENTS = 700;
    const PULSES = 12;
    const HUBS = 5;

    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
    camera.position.set(0, 0, CAM_Z);

    const world = new THREE.Group();
    scene.add(world);

    const rand = createRandom(7781);
    const area = (mount.clientWidth || 1280) * (mount.clientHeight || 720);
    const COUNT = clamp(Math.round(area / 15000), 36, 110);

    let halfW = 30;
    let halfH = 18;
    const measure = () => {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      halfH = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * CAM_Z * 1.25;
      halfW = halfH * camera.aspect;
    };
    measure();

    const positions = new Float32Array(COUNT * 3);
    const velocities = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      positions[i * 3] = (rand() * 2 - 1) * halfW;
      positions[i * 3 + 1] = (rand() * 2 - 1) * halfH;
      positions[i * 3 + 2] = -9 + rand() * 14;
      velocities[i * 3] = (rand() - 0.5) * 0.5;
      velocities[i * 3 + 1] = (rand() - 0.5) * 0.5;
      velocities[i * 3 + 2] = (rand() - 0.5) * 0.2;
    }

    const dot = canvasTexture(64, 64, (ctx) => {
      const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      gradient.addColorStop(0, "rgba(255,255,255,1)");
      gradient.addColorStop(0.45, "rgba(255,255,255,1)");
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 64, 64);
    });

    const nodeGeometry = new THREE.BufferGeometry();
    nodeGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    world.add(
      new THREE.Points(
        nodeGeometry,
        new THREE.PointsMaterial({
          color: 0x6366f1,
          size: 0.42,
          map: dot,
          transparent: true,
          opacity: 0.75,
          depthWrite: false,
        })
      )
    );

    const linePositions = new Float32Array(MAX_SEGMENTS * 6);
    const lineColors = new Float32Array(MAX_SEGMENTS * 8);
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute("position", new THREE.BufferAttribute(linePositions, 3));
    lineGeometry.setAttribute("color", new THREE.BufferAttribute(lineColors, 4));
    const lines = new THREE.LineSegments(
      lineGeometry,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })
    );
    lines.frustumCulled = false;
    world.add(lines);

    const pulsePositions = new Float32Array(PULSES * 3);
    const pulseGeometry = new THREE.BufferGeometry();
    pulseGeometry.setAttribute("position", new THREE.BufferAttribute(pulsePositions, 3));
    const pulsePoints = new THREE.Points(
      pulseGeometry,
      new THREE.PointsMaterial({
        color: 0x06b6d4,
        size: 0.8,
        map: dot,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      })
    );
    pulsePoints.frustumCulled = false;
    world.add(pulsePoints);

    const distanceSq = (a: number, b: number) => {
      const dx = positions[a * 3] - positions[b * 3];
      const dy = positions[a * 3 + 1] - positions[b * 3 + 1];
      const dz = positions[a * 3 + 2] - positions[b * 3 + 2];
      return dx * dx + dy * dy + dz * dz;
    };

    const nextNode = (from: number) => {
      const near: number[] = [];
      for (let j = 0; j < COUNT; j++) {
        if (j !== from && distanceSq(from, j) < LINK * LINK) near.push(j);
      }
      if (near.length) return near[Math.floor(rand() * near.length)];
      return Math.floor(rand() * COUNT);
    };

    const pulses = Array.from({ length: PULSES }, () => {
      const a = Math.floor(rand() * COUNT);
      return { a, b: nextNode(a), p: rand(), speed: 0.7 + rand() * 0.8 };
    });

    const ringGeometry = new THREE.RingGeometry(0.92, 1, 48);
    const hubs = Array.from({ length: HUBS }, (_, k) => {
      const material = new THREE.MeshBasicMaterial({
        color: k % 2 ? 0x06b6d4 : 0x6366f1,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeometry, material);
      world.add(ring);
      return { ring, material, node: Math.floor(((k + 0.5) / HUBS) * COUNT), phase: k / HUBS };
    });

    const observer = new ResizeObserver(measure);
    observer.observe(mount);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const speed = reduced ? 0.2 : 1;
    const origin = new THREE.Vector3(0, 0, 0);
    let last = performance.now();
    let time = 0;
    let frame = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000) * speed;
      last = now;
      time += dt;

      for (let i = 0; i < COUNT; i++) {
        const o = i * 3;
        positions[o] += velocities[o] * dt;
        positions[o + 1] += velocities[o + 1] * dt;
        positions[o + 2] += velocities[o + 2] * dt;
        if (Math.abs(positions[o]) > halfW) {
          positions[o] = Math.sign(positions[o]) * halfW;
          velocities[o] *= -1;
        }
        if (Math.abs(positions[o + 1]) > halfH) {
          positions[o + 1] = Math.sign(positions[o + 1]) * halfH;
          velocities[o + 1] *= -1;
        }
        if (positions[o + 2] > 5 || positions[o + 2] < -9) velocities[o + 2] *= -1;
      }
      nodeGeometry.attributes.position.needsUpdate = true;

      let segments = 0;
      for (let i = 0; i < COUNT && segments < MAX_SEGMENTS; i++) {
        for (let j = i + 1; j < COUNT && segments < MAX_SEGMENTS; j++) {
          const d = distanceSq(i, j);
          if (d > LINK * LINK) continue;
          const alpha = (1 - Math.sqrt(d) / LINK) * 0.55;
          const p = segments * 6;
          const c = segments * 8;
          linePositions[p] = positions[i * 3];
          linePositions[p + 1] = positions[i * 3 + 1];
          linePositions[p + 2] = positions[i * 3 + 2];
          linePositions[p + 3] = positions[j * 3];
          linePositions[p + 4] = positions[j * 3 + 1];
          linePositions[p + 5] = positions[j * 3 + 2];
          lineColors[c] = 0.39;
          lineColors[c + 1] = 0.4;
          lineColors[c + 2] = 0.95;
          lineColors[c + 3] = alpha;
          lineColors[c + 4] = 0.02;
          lineColors[c + 5] = 0.71;
          lineColors[c + 6] = 0.83;
          lineColors[c + 7] = alpha;
          segments++;
        }
      }
      lineGeometry.setDrawRange(0, segments * 2);
      lineGeometry.attributes.position.needsUpdate = true;
      lineGeometry.attributes.color.needsUpdate = true;

      pulses.forEach((pulse, k) => {
        pulse.p += dt * pulse.speed;
        if (pulse.p >= 1) {
          pulse.p = 0;
          pulse.a = pulse.b;
          pulse.b = nextNode(pulse.a);
        }
        for (let axis = 0; axis < 3; axis++) {
          const from = positions[pulse.a * 3 + axis];
          const to = positions[pulse.b * 3 + axis];
          pulsePositions[k * 3 + axis] = from + (to - from) * pulse.p;
        }
      });
      pulseGeometry.attributes.position.needsUpdate = true;

      hubs.forEach((hub) => {
        const k = (time * 0.35 + hub.phase) % 1;
        hub.ring.position.set(positions[hub.node * 3], positions[hub.node * 3 + 1], positions[hub.node * 3 + 2]);
        hub.ring.scale.setScalar(0.6 + k * 3.2);
        hub.material.opacity = 0.55 * (1 - k);
      });

      world.rotation.y = Math.sin(time * 0.12) * 0.12;
      world.rotation.x = Math.cos(time * 0.1) * 0.05;
      camera.position.set(Math.sin(time * 0.15) * 1.5, Math.cos(time * 0.13) * 0.8, CAM_Z);
      camera.lookAt(origin);

      renderer.render(scene, camera);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      disposeScene(scene);
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div
      ref={mountRef}
      aria-hidden
      className={`pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_center,rgba(0,0,0,0.55),black_75%)] ${className}`}
    />
  );
}