"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import {
  Activity,
  BrainCircuit,
  Cpu,
  Database,
  LayoutDashboard,
  Radio,
  ShieldCheck,
  Wifi,
} from "lucide-react";

type IntroProps = {
  duration?: number;
  onReveal?: () => void;
  onFinish?: () => void;
};

type Vec3 = [number, number, number];
type Painter = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

const PALETTE = [0xf59e0b, 0x22d3ee, 0xfb923c, 0x6366f1, 0x10b981];
const FONT = "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
const STAGES = [
  { label: "Membaca Sensor Lapangan", code: "NODE-01", Icon: Radio },
  { label: "Sinkronisasi Controller PLC", code: "PLC-SYNC", Icon: Cpu },
  { label: "Menghubungkan Server Database", code: "DB-CLUSTER", Icon: Database },
  { label: "Memuat Dashboard", code: "HMI-CORE", Icon: LayoutDashboard },
  { label: "Mengaktifkan AI Analytic Agent", code: "AI-ENGINE", Icon: BrainCircuit },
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
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  scene.traverse((obj) => {
    const target = obj as THREE.Mesh;
    if (target.geometry) geometries.add(target.geometry);
    const material = target.material as THREE.Material | THREE.Material[] | undefined;
    if (!material) return;
    const list = Array.isArray(material) ? material : [material];
    list.forEach((m) => {
      materials.add(m);
      const std = m as THREE.MeshStandardMaterial;
      if (std.map) textures.add(std.map);
      if (std.roughnessMap) textures.add(std.roughnessMap);
      if (std.metalnessMap) textures.add(std.metalnessMap);
      if (std.emissiveMap) textures.add(std.emissiveMap);
      if (std.bumpMap) textures.add(std.bumpMap);
    });
  });

  textures.forEach((t) => t.dispose());
  materials.forEach((m) => m.dispose());
  geometries.forEach((g) => g.dispose());
};

const createRenderer = (alpha: boolean) => {
  try {
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    return renderer;
  } catch {
    return null;
  }
};

const roundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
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

const shojiTexture = (warm: boolean) =>
  canvasTexture(256, 384, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (warm) {
      grad.addColorStop(0, "#7c2d12");
      grad.addColorStop(0.5, "#d97706");
      grad.addColorStop(1, "#451a03");
    } else {
      grad.addColorStop(0, "#0c4a6e");
      grad.addColorStop(0.5, "#0891b2");
      grad.addColorStop(1, "#082f49");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = warm ? "rgba(254,243,199,0.22)" : "rgba(186,230,253,0.18)";
    ctx.fillRect(16, 16, w - 32, h - 32);

    ctx.strokeStyle = "#110d0a";
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, w - 14, h - 14);

    ctx.lineWidth = 7;
    for (let x = 64; x < w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 48; y < h; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  });

const timberTexture = (rand: () => number) =>
  canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#1e1612";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = i % 3 === 0 ? "#2d2018" : "#120d0a";
      ctx.globalAlpha = 0.25 + rand() * 0.35;
      ctx.fillRect(0, Math.floor(rand() * h), w, 1 + Math.floor(rand() * 3));
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(245,158,11,0.08)";
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  });

const tatamiCircuitTexture = (rand: () => number) =>
  canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#151210";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "#2b221b";
    ctx.lineWidth = 4;
    for (let y = 0; y < h; y += 128) {
      ctx.strokeRect(2, y + 2, w - 4, 124);
      ctx.fillStyle = "rgba(217,119,6,0.06)";
      ctx.fillRect(10, y + 10, w - 20, 108);
    }

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let i = 0; i < 36; i++) {
      let x = Math.round(rand() * 16) * 32;
      let y = Math.round(rand() * 16) * 32;
      const isCyan = rand() < 0.45;
      ctx.strokeStyle = isCyan ? "rgba(34,211,238,0.55)" : "rgba(245,158,11,0.55)";
      ctx.lineWidth = rand() < 0.3 ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const steps = 2 + Math.floor(rand() * 3);
      for (let s = 0; s < steps; s++) {
        const len = (1 + Math.floor(rand() * 3)) * 32;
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
      ctx.fillStyle = isCyan ? "#22d3ee" : "#f59e0b";
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  });

const wallScreenTexture = (
  title: string,
  subtitle: string,
  accent: string,
  paint: Painter
) =>
  canvasTexture(640, 420, (ctx, w, h) => {
    roundedRect(ctx, 8, 8, w - 16, h - 16, 22);
    ctx.fillStyle = "rgba(10,12,18,0.96)";
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = accent;
    ctx.stroke();

    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 1;
    for (let x = 40; x < w; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 16);
      ctx.lineTo(x, h - 16);
      ctx.stroke();
    }

    ctx.fillStyle = accent;
    ctx.fillRect(28, 28, w - 56, 6);

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(48, 66, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f8fafc";
    ctx.font = `900 44px ${FONT}`;
    ctx.textBaseline = "middle";
    ctx.fillText(title, 70, 68);

    ctx.fillStyle = "rgba(226,232,240,0.72)";
    ctx.font = `700 20px ${FONT}`;
    ctx.fillText(subtitle, 70, 108);

    ctx.fillStyle = accent;
    roundedRect(ctx, w - 122, 48, 88, 34, 10);
    ctx.fill();
    ctx.fillStyle = "#090605";
    ctx.font = `900 18px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText("LIVE", w - 78, 66);
    ctx.textAlign = "left";

    paint(ctx, w, h);
  });

export default function Intro({ duration = 12000, onReveal, onFinish }: IntroProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const pctRef = useRef<HTMLSpanElement>(null);
  const revealRef = useRef(onReveal);
  const finishRef = useRef(onFinish);
  const [stageIndex, setStageIndex] = useState(0);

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

    const BG = 0x090605;
    const ROOMS = 26;
    const GAP = 20;
    const W = 26;
    const H = 18;
    const LENGTH = ROOMS * GAP;
    const zStart = 18;
    const zEnd = -(ROOMS - 1) * GAP + 6;

    renderer.setClearColor(BG, 1);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG);
    scene.fog = new THREE.FogExp2(BG, 0.0112);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.55;

    const camera = new THREE.PerspectiveCamera(64, 1, 0.1, 460);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.55, 0.82);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    scene.add(new THREE.HemisphereLight(0xfde68a, 0x0f172a, 0.9));
    const sunKey = new THREE.DirectionalLight(0xfbbf24, 1.5);
    sunKey.position.set(16, 22, 18);
    scene.add(sunKey);
    const coolRim = new THREE.DirectionalLight(0x38bdf8, 1.3);
    coolRim.position.set(-18, -14, -12);
    scene.add(coolRim);

    const camWarm = new THREE.PointLight(0xf59e0b, 98, 82, 1.42);
    const camCool = new THREE.PointLight(0x22d3ee, 60, 62, 1.48);
    scene.add(camWarm);
    scene.add(camCool);

    const rand = createRandom(20270102);
    const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];

    const timberMap = timberTexture(rand);
    const floorMap = tatamiCircuitTexture(rand);
    const shojiWarmMap = shojiTexture(true);
    const shojiCoolMap = shojiTexture(false);

    const mTimber = new THREE.MeshStandardMaterial({
      color: 0x3b281c,
      map: timberMap,
      roughness: 0.62,
      metalness: 0.18,
    });
    const mDarkTimber = new THREE.MeshStandardMaterial({
      color: 0x201610,
      map: timberMap,
      roughness: 0.72,
      metalness: 0.22,
    });
    const mSteel = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.28,
      metalness: 0.9,
    });
    const mChassis = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.84,
    });
    const mTatami = new THREE.MeshStandardMaterial({
      color: 0x2c221b,
      map: floorMap,
      roughness: 0.68,
      metalness: 0.25,
      emissive: 0xd97706,
      emissiveMap: floorMap,
      emissiveIntensity: 0.28,
    });
    const mShojiWarm = new THREE.MeshStandardMaterial({
      map: shojiWarmMap,
      emissive: 0xf59e0b,
      emissiveMap: shojiWarmMap,
      emissiveIntensity: 1.05,
      roughness: 0.55,
      metalness: 0.05,
    });
    const mShojiCool = new THREE.MeshStandardMaterial({
      map: shojiCoolMap,
      emissive: 0x06b6d4,
      emissiveMap: shojiCoolMap,
      emissiveIntensity: 0.95,
      roughness: 0.45,
      metalness: 0.1,
    });

    const emissiveMat = (color: number, intensity = 2.3) =>
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: intensity,
        roughness: 0.2,
        metalness: 0.2,
        toneMapped: false,
      });

    const mAmberGlow = emissiveMat(0xf59e0b, 2.4);
    const mCyanGlow = emissiveMat(0x22d3ee, 2.6);
    const mGreenGlow = emissiveMat(0x10b981, 2.3);
    const mVioletGlow = emissiveMat(0x8b5cf6, 2.2);
    const mWire = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.52,
    });

    const gBox = new THREE.BoxGeometry(1, 1, 1);
    const gCyl = new THREE.CylinderGeometry(1, 1, 1, 24);
    const gHex = new THREE.CylinderGeometry(1, 1, 1, 6);
    const gIco = new THREE.IcosahedronGeometry(1, 1);
    const gOct = new THREE.OctahedronGeometry(1, 0);
    const gRing = new THREE.TorusGeometry(1, 0.07, 10, 40);
    const gArc = new THREE.TorusGeometry(1, 0.045, 8, 20, Math.PI / 2);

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
      part(g, gBox, mChassis, [0, 0, 0], [1.9, 2.8, 1.35]);
      [-0.9, 0.9].forEach((x) => {
        part(g, gBox, mSteel, [x, 0, 0.65], [0.09, 2.75, 0.08]);
        part(g, gBox, mSteel, [x, 0, -0.65], [0.09, 2.75, 0.08]);
      });
      for (let k = 0; k < 4; k++) {
        const y = (k - 1.5) * 0.62;
        part(g, gBox, mDarkTimber, [0, y, 0.04], [1.62, 0.48, 1.2]);
        part(g, gBox, k % 2 ? mCyanGlow : mAmberGlow, [0.22, y + 0.08, 0.67], [0.46, 0.05, 0.02]);
        part(g, gBox, mGreenGlow, [0.6, y - 0.08, 0.67], [0.08, 0.08, 0.02]);
      }
      return g;
    };

    const buildDatabase = () => {
      const g = new THREE.Group();
      part(g, gCyl, mChassis, [0, -1.15, 0], [1.1, 0.2, 1.1]);
      part(g, gCyl, mChassis, [0, 1.15, 0], [1.1, 0.2, 1.1]);
      for (let k = 0; k < 3; k++) {
        const y = (k - 1) * 0.68;
        part(g, gCyl, mSteel, [0, y, 0], [0.92, 0.48, 0.92]);
        part(g, gCyl, k === 1 ? mAmberGlow : mCyanGlow, [0, y, 0], [0.96, 0.08, 0.96]);
      }
      return g;
    };

    const buildChip = () => {
      const g = new THREE.Group();
      const body = new THREE.Group();
      body.rotation.x = 0.95;
      part(body, gBox, mChassis, [0, -0.05, 0], [1.8, 0.18, 1.8]);
      part(body, gBox, mDarkTimber, [0, 0.06, 0], [1.45, 0.08, 1.45]);
      part(body, gBox, mSteel, [0, 0.16, 0], [0.98, 0.14, 0.98]);
      part(body, gBox, mAmberGlow, [0, 0.24, 0], [0.46, 0.03, 0.46]);
      for (let k = 0; k < 6; k++) {
        const o = (k - 2.5) * 0.24;
        part(body, gBox, mSteel, [o, -0.05, 0.98], [0.08, 0.06, 0.24]);
        part(body, gBox, mSteel, [o, -0.05, -0.98], [0.08, 0.06, 0.24]);
      }
      g.add(body);
      return g;
    };

    const buildSensor = () => {
      const g = new THREE.Group();
      part(g, gCyl, mChassis, [0, 0.48, 0], [0.78, 0.56, 0.78], [Math.PI / 2, 0, 0]);
      part(g, gCyl, mSteel, [0, 0.48, 0.28], [0.82, 0.12, 0.82], [Math.PI / 2, 0, 0]);
      part(g, gBox, mAmberGlow, [0.12, 0.58, 0.36], [0.06, 0.44, 0.03], [0, 0, -0.7]);
      part(g, gCyl, mSteel, [0, -0.32, 0], [0.22, 0.66, 0.22]);
      part(g, gHex, mChassis, [0, -0.7, 0], [0.38, 0.26, 0.38]);
      part(g, gCyl, mCyanGlow, [0, -1.04, 0], [0.18, 0.34, 0.18]);
      return g;
    };

    const buildAgent = () => {
      const g = new THREE.Group();
      part(g, gIco, mWire, [0, 0, 0], [1.2, 1.2, 1.2]);
      part(g, gRing, mAmberGlow, [0, 0, 0], [0.95, 0.95, 0.95], [Math.PI / 3, 0, 0]);
      part(g, gRing, mCyanGlow, [0, 0, 0], [0.72, 0.72, 0.72], [0, Math.PI / 3, 0]);
      part(g, gOct, mVioletGlow, [0, 0, 0], [0.44, 0.44, 0.44]);
      return g;
    };

    const buildGateway = () => {
      const g = new THREE.Group();
      part(g, gBox, mChassis, [0, -0.28, 0], [1.9, 0.62, 1.12]);
      [-0.68, 0.68].forEach((x) => {
        part(g, gCyl, mSteel, [x, 0.65, 0], [0.06, 0.96, 0.06]);
        part(g, gCyl, mAmberGlow, [x, 1.15, 0], [0.07, 0.09, 0.07]);
      });
      [-0.45, -0.15, 0.15].forEach((x) =>
        part(g, gBox, mGreenGlow, [x, -0.24, 0.58], [0.12, 0.07, 0.02])
      );
      [0.48, 0.78, 1.08].forEach((r) =>
        part(g, gArc, mCyanGlow, [0, 0.72, 0], [r, r, 1], [0, 0, Math.PI / 4])
      );
      return g;
    };

    const deviceBuilders = [buildSensor, buildChip, buildGateway, buildServer, buildDatabase, buildAgent];

    const wallModules = [
      {
        accentHex: 0x22d3ee,
        tex: wallScreenTexture("IoT", "IIoT TELEMETRY & MQTT", "#22d3ee", (ctx) => {
          ["EDGE-01", "PLC-LINE", "TEMP-S2", "PRESS-04"].forEach((name, idx) => {
            const y = 164 + idx * 54;
            ctx.fillStyle = idx === 2 ? "#f59e0b" : "#10b981";
            ctx.beginPath();
            ctx.arc(62, y + 14, 9, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#e2e8f0";
            ctx.font = `700 22px ${FONT}`;
            ctx.fillText(name, 88, y + 15);
            ctx.fillStyle = "rgba(34,211,238,0.22)";
            roundedRect(ctx, 260, y, 290, 28, 8);
            ctx.fill();
            ctx.fillStyle = "#22d3ee";
            roundedRect(ctx, 260, y, 160 + idx * 32, 28, 8);
            ctx.fill();
          });
        }),
      },
      {
        accentHex: 0x38bdf8,
        tex: wallScreenTexture("DASHBOARD", "REAL-TIME PLANT HMI", "#38bdf8", (ctx) => {
          [
            { x: 52, label: "UNITS", val: "14,280" },
            { x: 234, label: "UPTIME", val: "98.4%" },
            { x: 416, label: "ALARMS", val: "0" },
          ].forEach((k) => {
            roundedRect(ctx, k.x, 158, 164, 94, 14);
            ctx.fillStyle = "rgba(30,41,59,0.85)";
            ctx.fill();
            ctx.fillStyle = "#94a3b8";
            ctx.font = `700 18px ${FONT}`;
            ctx.fillText(k.label, k.x + 18, 186);
            ctx.fillStyle = "#38bdf8";
            ctx.font = `900 32px ${FONT}`;
            ctx.fillText(k.val, k.x + 18, 224);
          });
          ctx.beginPath();
          [0.35, 0.55, 0.48, 0.72, 0.65, 0.88, 0.8].forEach((v, i) => {
            const x = 58 + i * 86;
            const y = 376 - v * 96;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.strokeStyle = "#22d3ee";
          ctx.lineWidth = 6;
          ctx.stroke();
        }),
      },
      {
        accentHex: 0xf59e0b,
        tex: wallScreenTexture("OEE", "EFFICIENCY ANALYTICS", "#f59e0b", (ctx) => {
          const vals = [
            { l: "AVAIL", v: 0.92, c: "#10b981" },
            { l: "PERF", v: 0.86, c: "#f59e0b" },
            { l: "QUAL", v: 0.98, c: "#22d3ee" },
            { l: "TOTAL", v: 0.89, c: "#fb923c" },
          ];
          vals.forEach((b, i) => {
            const x = 64 + i * 134;
            const bh = b.v * 185;
            ctx.fillStyle = "rgba(148,163,184,0.16)";
            roundedRect(ctx, x, 160, 88, 185, 12);
            ctx.fill();
            ctx.fillStyle = b.c;
            roundedRect(ctx, x, 345 - bh, 88, bh, 12);
            ctx.fill();
            ctx.fillStyle = "#f8fafc";
            ctx.font = `800 22px ${FONT}`;
            ctx.textAlign = "center";
            ctx.fillText(`${Math.round(b.v * 100)}%`, x + 44, 376);
            ctx.fillStyle = "#cbd5e1";
            ctx.font = `700 18px ${FONT}`;
            ctx.fillText(b.l, x + 44, 398);
            ctx.textAlign = "left";
          });
        }),
      },
      {
        accentHex: 0xa78bfa,
        tex: wallScreenTexture("AI SUMMARY", "PREDICTIVE DIAGNOSTICS", "#a78bfa", (ctx) => {
          [
            "BEARING TEMP STABLE +0.4°C",
            "LINE 2 CYCLE OPTIMAL 99.1%",
            "ZERO ANOMALY DETECTED",
            "NEXT PM SCHEDULED: +14D",
          ].forEach((line, idx) => {
            const y = 160 + idx * 56;
            roundedRect(ctx, 48, y, 544, 42, 10);
            ctx.fillStyle = "rgba(139,92,246,0.18)";
            ctx.fill();
            ctx.fillStyle = "#a78bfa";
            ctx.fillRect(48, y, 8, 42);
            ctx.fillStyle = "#f1f5f9";
            ctx.font = `700 20px ${FONT}`;
            ctx.fillText(line, 74, y + 22);
          });
        }),
      },
      {
        accentHex: 0x10b981,
        tex: wallScreenTexture("RPA", "ROBOTIC PROCESS AUTO", "#10b981", (ctx) => {
          const nodes = ["TRIGGER", "EXTRACT", "SYNC", "NOTIFY"];
          nodes.forEach((n, i) => {
            const x = 48 + i * 140;
            roundedRect(ctx, x, 200, 114, 72, 14);
            ctx.fillStyle = "rgba(16,185,129,0.22)";
            ctx.fill();
            ctx.lineWidth = 3;
            ctx.strokeStyle = "#10b981";
            ctx.stroke();
            ctx.fillStyle = "#ecfdf5";
            ctx.font = `800 18px ${FONT}`;
            ctx.textAlign = "center";
            ctx.fillText(n, x + 57, 238);
            ctx.textAlign = "left";
            if (i < 3) {
              ctx.strokeStyle = "#34d399";
              ctx.lineWidth = 5;
              ctx.beginPath();
              ctx.moveTo(x + 114, 236);
              ctx.lineTo(x + 140, 236);
              ctx.stroke();
            }
          });
          ctx.fillStyle = "#34d399";
          ctx.font = `700 22px ${FONT}`;
          ctx.fillText("128 BOT WORKFLOWS ACTIVE • 0 ERRORS", 52, 340);
        }),
      },
      {
        accentHex: 0x0ea5e9,
        tex: wallScreenTexture("SAP", "ERP & PRODUCTION SYNC", "#0ea5e9", (ctx) => {
          [
            { l: "PROD ORDER", v: "SYNCED" },
            { l: "INVENTORY", v: "99.8%" },
            { l: "COST CENTER", v: "ACTIVE" },
            { l: "ERP BRIDGE", v: "18 ms" },
          ].forEach((row, i) => {
            const y = 160 + i * 56;
            roundedRect(ctx, 48, y, 544, 42, 10);
            ctx.fillStyle = "rgba(14,165,233,0.16)";
            ctx.fill();
            ctx.fillStyle = "#e0f2fe";
            ctx.font = `700 21px ${FONT}`;
            ctx.fillText(row.l, 72, y + 22);
            ctx.fillStyle = "#38bdf8";
            ctx.textAlign = "right";
            ctx.font = `800 21px ${FONT}`;
            ctx.fillText(row.v, 568, y + 22);
            ctx.textAlign = "left";
          });
        }),
      },
      {
        accentHex: 0xfb923c,
        tex: wallScreenTexture("MAXIMO", "ASSET & CMMS CONTROL", "#fb923c", (ctx) => {
          ctx.lineWidth = 28;
          ctx.lineCap = "round";
          ctx.strokeStyle = "rgba(148,163,184,0.2)";
          ctx.beginPath();
          ctx.arc(190, 278, 92, Math.PI, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = "#fb923c";
          ctx.beginPath();
          ctx.arc(190, 278, 92, Math.PI, Math.PI * 1.88);
          ctx.stroke();
          ctx.fillStyle = "#fff7ed";
          ctx.font = `900 46px ${FONT}`;
          ctx.textAlign = "center";
          ctx.fillText("94%", 190, 286);
          ctx.textAlign = "left";

          ["WO OPEN: 4", "PM DONE: 42", "MTBF: 312h", "HEALTH: OK"].forEach((t, i) => {
            ctx.fillStyle = "#fed7aa";
            ctx.font = `800 24px ${FONT}`;
            ctx.fillText(t, 336, 198 + i * 50);
          });
        }),
      },
      {
        accentHex: 0x2dd4bf,
        tex: wallScreenTexture("HEXAGON", "EAM & DIGITAL TWIN", "#2dd4bf", (ctx) => {
          const cx = 190;
          const cy = 266;
          for (let r = 1; r <= 2; r++) {
            ctx.beginPath();
            for (let k = 0; k < 6; k++) {
              const a = (Math.PI / 3) * k - Math.PI / 6;
              const px = cx + Math.cos(a) * r * 48;
              const py = cy + Math.sin(a) * r * 48;
              if (k === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.strokeStyle = r === 1 ? "#2dd4bf" : "rgba(45,212,191,0.5)";
            ctx.lineWidth = r === 1 ? 6 : 3;
            ctx.stroke();
          }
          ["3D ASSET MAP", "WORK PERMITS", "LIFECYCLE DB", "TWIN STATUS: ON"].forEach((t, i) => {
            ctx.fillStyle = "#ccfbf1";
            ctx.font = `800 23px ${FONT}`;
            ctx.fillText(t, 332, 198 + i * 50);
          });
        }),
      },
    ];

    const gWallScreen = new THREE.PlaneGeometry(8.8, 5.75);
    const screenMaterials = wallModules.map(
      (m) =>
        new THREE.MeshBasicMaterial({
          map: m.tex,
          toneMapped: false,
          side: THREE.DoubleSide,
        })
    );

    const buildWallPanel = (moduleIndex: number) => {
      const mod = wallModules[moduleIndex];
      const group = new THREE.Group();
      part(group, gBox, mDarkTimber, [0, 0, -0.22], [9.5, 6.45, 0.36]);
      part(group, gBox, mSteel, [0, 3.22, -0.02], [9.65, 0.16, 0.44]);
      part(group, gBox, mSteel, [0, -3.22, -0.02], [9.65, 0.16, 0.44]);
      const glowMat = emissiveMat(mod.accentHex, 2.0);
      part(group, gBox, glowMat, [-4.76, 0, 0.02], [0.14, 6.2, 0.16]);
      part(group, gBox, glowMat, [4.76, 0, 0.02], [0.14, 6.2, 0.16]);
      const face = new THREE.Mesh(gWallScreen, screenMaterials[moduleIndex]);
      face.position.set(0, 0, 0.02);
      group.add(face);
      return group;
    };

    const buckets: Record<string, THREE.Matrix4[]> = {
      timber: [],
      darkTimber: [],
      floors: [],
      shojiWarm: [],
      shojiCool: [],
      steel: [],
      lanterns: [],
      cyanStrips: [],
    };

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
    const shiftingBlocks: {
      group: THREE.Group;
      basePos: Vec3;
      axis: "x" | "y";
      amp: number;
      speed: number;
      phase: number;
    }[] = [];
    const linkPoints: THREE.Vector3[] = [];

    const addHouseModule = (parent: THREE.Matrix4, p: Vec3, r: Vec3, warm: boolean, size: Vec3) => {
      const m = local(p, [1, 1, 1], r).premultiply(parent);
      const [bw, bh, bd] = size;
      place(buckets.darkTimber, m, [0, -bh / 2, 0], [bw + 0.8, 0.9, bd + 0.8]);
      place(buckets.darkTimber, m, [0, bh / 2, 0], [bw + 1.6, 0.65, bd + 1.6]);
      place(buckets.timber, m, [0, bh / 2 + 0.55, 0], [bw + 2.6, 0.45, bd + 2.6]);

      [-1, 1].forEach((sx) =>
        [-1, 1].forEach((sz) => {
          place(buckets.timber, m, [sx * (bw / 2), 0, sz * (bd / 2)], [0.65, bh, 0.65]);
          place(buckets.lanterns, m, [sx * (bw / 2 + 0.42), bh * 0.2, sz * (bd / 2 + 0.42)], [0.42, 0.68, 0.42]);
        })
      );

      place(warm ? buckets.shojiWarm : buckets.shojiCool, m, [0, 0, bd / 2 - 0.12], [bw - 0.9, bh - 0.9, 0.16]);
      place(warm ? buckets.shojiWarm : buckets.shojiCool, m, [0, 0, -bd / 2 + 0.12], [bw - 0.9, bh - 0.9, 0.16]);
      place(buckets.darkTimber, m, [0, -bh / 2 + 1.1, bd / 2 + 0.55], [bw + 0.8, 0.18, 0.18]);
      place(buckets.cyanStrips, m, [0, bh / 2 - 0.2, bd / 2 + 0.35], [bw - 0.6, 0.12, 0.12]);
    };

    for (let i = 0; i < ROOMS; i++) {
      const roll = i < 2 ? 0 : Math.floor(rand() * 4) * (Math.PI / 2) + (rand() - 0.5) * 0.22;
      const ox = i < 2 ? 0 : (rand() - 0.5) * 4.2;
      const oy = i < 2 ? 0 : (rand() - 0.5) * 3.4;
      const parent = new THREE.Matrix4().makeRotationZ(roll).setPosition(ox, oy, -i * GAP);

      place(buckets.timber, parent, [0, H / 2, 0], [W + 14, 1.1, 1.1]);
      place(buckets.timber, parent, [0, -H / 2, 0], [W + 14, 1.1, 1.1]);
      place(buckets.timber, parent, [-W / 2, 0, 0], [1.1, H + 14, 1.1]);
      place(buckets.timber, parent, [W / 2, 0, 0], [1.1, H + 14, 1.1]);

      place(buckets.floors, parent, [0, -H / 2, -GAP / 2], [W * 0.96, 0.65, GAP * 0.92]);
      if (i % 2 === 0) {
        place(buckets.floors, parent, [0, H / 2, -GAP / 2], [W * 0.72, 0.65, GAP * 0.68]);
      }

      const warmSide = i % 2 === 0;
      addHouseModule(parent, [-W / 2 - 4.2, -H * 0.08, -GAP / 2], [0, Math.PI / 2, 0], warmSide, [
        GAP * 0.74,
        H * 0.72,
        6.2,
      ]);
      addHouseModule(parent, [W / 2 + 4.2, H * 0.08, -GAP / 2], [0, -Math.PI / 2, 0], !warmSide, [
        GAP * 0.74,
        H * 0.72,
        6.2,
      ]);

      if (i % 2 === 1) {
        addHouseModule(
          parent,
          [(rand() - 0.5) * 12, H / 2 + 6.5, -GAP * 0.45],
          [0, 0, Math.PI],
          true,
          [12, 8.2, 6.5]
        );
      }

      addHouseModule(
        parent,
        [-29 - rand() * 14, (rand() - 0.5) * 32, -GAP * 0.5],
        [0, Math.PI / 2, Math.floor(rand() * 4) * (Math.PI / 2)],
        rand() > 0.35,
        [14, 11, 8]
      );
      addHouseModule(
        parent,
        [29 + rand() * 14, (rand() - 0.5) * 32, -GAP * 0.5],
        [0, -Math.PI / 2, Math.floor(rand() * 4) * (Math.PI / 2)],
        rand() > 0.35,
        [14, 11, 8]
      );

      const leftIdx = (i * 2) % wallModules.length;
      const rightIdx = (i * 2 + 1) % wallModules.length;

      anchor(parent, [-W / 2 + 0.55, 0.2, -GAP * 0.5], [1, 1, 1], [0, 1.05, 0]).add(
        buildWallPanel(leftIdx)
      );
      anchor(parent, [W / 2 - 0.55, -0.2, -GAP * 0.5], [1, 1, 1], [0, -1.05, 0]).add(
        buildWallPanel(rightIdx)
      );

      if (i % 3 === 1) {
        const topIdx = (i * 2 + 3) % wallModules.length;
        anchor(parent, [0, H / 2 - 0.55, -GAP * 0.52], [0.92, 0.92, 0.92], [0.65, 0, 0]).add(
          buildWallPanel(topIdx)
        );
      }

      if (i % 3 === 0) {
        const shiftGroup = new THREE.Group();
        const basePos: Vec3 = [(rand() - 0.5) * 8, -H / 2 + 2.4, -GAP * 0.5];
        part(shiftGroup, gBox, mDarkTimber, [0, 0, 0], [8.2, 0.65, 4.2]);
        part(shiftGroup, gBox, mTatami, [0, 0.36, 0], [7.8, 0.12, 3.8]);
        part(shiftGroup, gBox, mCyanGlow, [0, -0.36, 2.05], [7.0, 0.1, 0.1]);
        part(shiftGroup, gBox, mAmberGlow, [0, -0.36, -2.05], [7.0, 0.1, 0.1]);
        const holder = anchor(parent, basePos);
        holder.add(shiftGroup);
        shiftingBlocks.push({
          group: shiftGroup,
          basePos: [0, 0, 0],
          axis: i % 2 === 0 ? "x" : "y",
          amp: 2.0 + rand() * 1.4,
          speed: 0.7 + rand() * 0.5,
          phase: rand() * Math.PI * 2,
        });
      }

      [-1, 1].forEach((side) => {
        place(buckets.lanterns, parent, [side * (W / 2 - 1.4), -H / 2 + 1.8, -GAP * 0.18], [0.52, 0.85, 0.52]);
        place(buckets.cyanStrips, parent, [side * (W / 2 - 0.8), H / 2 - 0.65, -GAP / 2], [0.16, 0.16, GAP * 0.8]);
      });

      const side = i % 2 ? 1 : -1;
      const dp: Vec3 = [side * (W / 2 - 4.2), -H / 2 + 3.6, -GAP * 0.22];
      const device = deviceBuilders[i % deviceBuilders.length]();
      anchor(parent, dp, [1.18, 1.18, 1.18]).add(device);
      devices.push(device);
      linkPoints.push(
        new THREE.Vector3(dp[0], dp[1], dp[2]).applyMatrix4(parent),
        new THREE.Vector3(side * (W / 2 - 0.6), 0, -GAP * 0.5).applyMatrix4(parent)
      );
    }

    const bucketMaterials: Record<string, THREE.Material> = {
      timber: mTimber,
      darkTimber: mDarkTimber,
      floors: mTatami,
      shojiWarm: mShojiWarm,
      shojiCool: mShojiCool,
      steel: mSteel,
      lanterns: mAmberGlow,
      cyanStrips: mCyanGlow,
    };

    Object.keys(buckets).forEach((key) => {
      const list = buckets[key];
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(gBox, bucketMaterials[key], list.length);
      list.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
    });

    scene.add(
      new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(linkPoints),
        new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42 })
      )
    );

    const STREAMS = 420;
    const streams = new THREE.InstancedMesh(
      gBox,
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      STREAMS
    );
    streams.frustumCulled = false;
    const streamData = new Float32Array(STREAMS * 5);
    const color = new THREE.Color();
    for (let i = 0; i < STREAMS; i++) {
      const angle = rand() * Math.PI * 2;
      const radius = 6.2 + rand() * 14;
      streamData[i * 5] = Math.cos(angle) * radius;
      streamData[i * 5 + 1] = Math.sin(angle) * radius * 0.72;
      streamData[i * 5 + 2] = rand() * LENGTH;
      streamData[i * 5 + 3] = 55 + rand() * 125;
      streamData[i * 5 + 4] = 1.4 + rand() * 4.5;
      streams.setColorAt(i, color.setHex(pick(PALETTE)));
    }
    scene.add(streams);

    const DUST = 1600;
    const dustPositions = new Float32Array(DUST * 3);
    for (let i = 0; i < DUST; i++) {
      dustPositions[i * 3] = (rand() - 0.5) * 95;
      dustPositions[i * 3 + 1] = (rand() - 0.5) * 75;
      dustPositions[i * 3 + 2] = zStart - rand() * LENGTH;
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
    scene.add(
      new THREE.Points(
        dustGeometry,
        new THREE.PointsMaterial({
          color: 0xfbbf24,
          size: 0.11,
          transparent: true,
          opacity: 0.7,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      )
    );

    const portal = new THREE.Group();
    portal.position.set(0, 0, zEnd - 22);
    [4.2, 6.2, 8.2].forEach((radius, k) => {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(radius, 0.18, 10, 6 + k * 2),
        emissiveMat(k % 2 === 0 ? 0xf59e0b : 0x22d3ee, 2.5)
      );
      portal.add(ring);
    });
    scene.add(portal);

    const resize = () => {
      const w = mount.clientWidth || window.innerWidth;
      const h = mount.clientHeight || window.innerHeight;
      renderer.setSize(w, h);
      composer.setSize(w, h);
      bloomPass.resolution.set(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);

    const matrix = new THREE.Matrix4();
    const identity = new THREE.Quaternion();
    const start = performance.now();
    let frame = 0;
    let revealed = false;
    let finished = false;
    let activeStage = 0;

    const tick = (now: number) => {
      const elapsed = (now - start) / 1000;
      const t = clamp((now - start) / total, 0, 1);
      const travel = Math.pow(t, 1.82);
      const calm = 1 - smoothstep(0.72, 1, t);

      const camX = Math.sin(t * Math.PI * 3.0) * 1.9 * calm;
      const camY = Math.cos(t * Math.PI * 2.2) * 1.25 * calm;
      const camZ = zStart + (zEnd - zStart) * travel;
      camera.position.set(camX, camY, camZ);
      camera.rotation.set(
        Math.sin(t * Math.PI * 2) * 0.04 * calm,
        Math.cos(t * Math.PI * 2.5) * 0.06 * calm,
        travel * Math.PI * 1.2 + Math.sin(t * Math.PI * 2.1) * 0.12 * calm
      );
      camera.fov = 64 + 30 * smoothstep(0.45, 1, t);
      camera.updateProjectionMatrix();

      camWarm.position.set(camX, camY + 1.5, camZ - 6);
      camCool.position.set(camX - 2, camY - 1, camZ - 14);

      for (let i = 0; i < STREAMS; i++) {
        const o = i * 5;
        const z = zStart - ((streamData[o + 2] + elapsed * streamData[o + 3]) % LENGTH);
        pos.set(streamData[o], streamData[o + 1], z);
        scl.set(0.055, 0.055, streamData[o + 4]);
        streams.setMatrixAt(i, matrix.compose(pos, identity, scl));
      }
      streams.instanceMatrix.needsUpdate = true;

      shiftingBlocks.forEach((b) => {
        const offset = Math.sin(elapsed * b.speed + b.phase) * b.amp;
        b.group.position.set(
          b.basePos[0] + (b.axis === "x" ? offset : 0),
          b.basePos[1] + (b.axis === "y" ? offset : 0),
          b.basePos[2]
        );
      });

      devices.forEach((device, i) => {
        device.rotation.y = elapsed * 0.8 + i;
      });
      portal.children.forEach((ring, k) => {
        ring.rotation.z = elapsed * (k % 2 ? -1.1 : 1.45);
      });

      composer.render();

      if (labelRef.current) {
        labelRef.current.style.opacity = String(1 - smoothstep(0.12, 0.36, t));
        labelRef.current.style.transform = `scale(${1 + t * 1.45})`;
      }
      if (hudRef.current) {
        hudRef.current.style.opacity = String(1 - smoothstep(beforeEnd(2300), beforeEnd(1900), t));
      }

      const progress = Math.min(1, t / beforeEnd(2000));
      if (barRef.current) barRef.current.style.width = `${progress * 100}%`;
      if (pctRef.current) pctRef.current.textContent = `${Math.round(progress * 100)}%`;

      const nextStage = Math.min(STAGES.length - 1, Math.floor(progress * STAGES.length));
      if (nextStage !== activeStage) {
        activeStage = nextStage;
        setStageIndex(nextStage);
      }

      if (flashRef.current) {
        flashRef.current.style.opacity = String(smoothstep(beforeEnd(1900), beforeEnd(1300), t));
      }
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
      screenMaterials.forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
      [gBox, gCyl, gHex, gIco, gOct, gRing, gArc, gWallScreen].forEach((g) => g.dispose());
      timberMap.dispose();
      floorMap.dispose();
      shojiWarmMap.dispose();
      shojiCoolMap.dispose();
      envTarget.dispose();
      pmrem.dispose();
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, [duration]);

  const CurrentIcon = STAGES[stageIndex].Icon;

  return (
    <div ref={rootRef} aria-hidden className="fixed inset-0 z-[100] overflow-hidden bg-[#090605] text-amber-50">
      <div ref={mountRef} className="absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_38%,rgba(9,6,5,0.82)_100%)]" />

      <div className="pointer-events-none absolute inset-x-6 top-6 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-200/80">
        <div className="flex items-center gap-2 rounded-full border border-amber-500/30 bg-[#120c09]/70 px-3 py-1.5 backdrop-blur-md">
          <Activity className="h-3.5 w-3.5 animate-pulse text-amber-400" />
          <span>Terra AI</span>
        </div>
        <div className="hidden items-center gap-3 rounded-full border border-amber-500/30 bg-[#120c09]/70 px-3.5 py-1.5 backdrop-blur-md sm:flex">
          <span className="flex items-center gap-1.5 text-emerald-400">
            <Wifi className="h-3.5 w-3.5" />
            Property of
          </span>
          <span className="h-3 w-px bg-amber-900/80" />
          <span className="flex items-center gap-1.5 text-cyan-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            Teriot Technology
          </span>
        </div>
      </div>

      <div
        ref={labelRef}
        className="pointer-events-none absolute inset-0 flex select-none flex-col items-center justify-center leading-none"
      >
        <span className="bg-gradient-to-r from-amber-300 via-orange-400 to-cyan-300 bg-clip-text text-4xl font-black tracking-[0.2em] text-transparent drop-shadow-[0_0_28px_rgba(245,158,11,0.5)] sm:text-6xl">
          TRANSINDO
        </span>
        <span className="mt-3 text-xs font-bold uppercase tracking-[0.46em] text-amber-100/90 sm:text-sm">
          AIOT STUDIO
        </span>
      </div>

      <div
        ref={hudRef}
        className="pointer-events-none absolute inset-x-0 bottom-10 flex select-none flex-col items-center gap-3 px-6"
      >
        <div className="flex items-center gap-2.5 rounded-full border border-amber-500/35 bg-[#120c09]/80 px-4 py-2 shadow-[0_0_26px_rgba(245,158,11,0.2)] backdrop-blur-md">
          <CurrentIcon className="h-4 w-4 animate-pulse text-amber-400" />
          <span className="text-[10px] font-bold tracking-[0.18em] text-amber-400">
            {STAGES[stageIndex].code}
          </span>
          <span className="h-3 w-px bg-amber-900/90" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-50">
            {STAGES[stageIndex].label}
          </span>
          <span ref={pctRef} className="ml-1 min-w-[3ch] text-right font-mono text-[11px] font-bold text-cyan-400">
            0%
          </span>
        </div>
        <div className="h-1.5 w-64 overflow-hidden rounded-full border border-amber-900/60 bg-stone-950/90 sm:w-80">
          <div
            ref={barRef}
            className="h-full rounded-full bg-gradient-to-r from-amber-500 via-orange-400 to-cyan-400 shadow-[0_0_12px_rgba(245,158,11,0.85)]"
            style={{ width: "0%" }}
          />
        </div>
      </div>

      <div
        ref={flashRef}
        className="pointer-events-none absolute inset-0 bg-[#090605]"
        style={{ opacity: 0 }}
      />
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
    const LINK = 7.2;
    const MAX_SEGMENTS = 750;
    const PULSES = 16;
    const HUBS = 6;

    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
    camera.position.set(0, 0, CAM_Z);

    const world = new THREE.Group();
    scene.add(world);

    const rand = createRandom(7781);
    const area = (mount.clientWidth || 1280) * (mount.clientHeight || 720);
    const COUNT = clamp(Math.round(area / 14500), 40, 115);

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
      velocities[i * 3] = (rand() - 0.5) * 0.48;
      velocities[i * 3 + 1] = (rand() - 0.5) * 0.48;
      velocities[i * 3 + 2] = (rand() - 0.5) * 0.2;
    }

    const dot = canvasTexture(64, 64, (ctx) => {
      const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      gradient.addColorStop(0, "rgba(255,255,255,1)");
      gradient.addColorStop(0.35, "rgba(255,255,255,0.85)");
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
          color: 0xf59e0b,
          size: 0.48,
          map: dot,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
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
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    lines.frustumCulled = false;
    world.add(lines);

    const pulsePositions = new Float32Array(PULSES * 3);
    const pulseGeometry = new THREE.BufferGeometry();
    pulseGeometry.setAttribute("position", new THREE.BufferAttribute(pulsePositions, 3));
    const pulsePoints = new THREE.Points(
      pulseGeometry,
      new THREE.PointsMaterial({
        color: 0x22d3ee,
        size: 1.05,
        map: dot,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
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
      return { a, b: nextNode(a), p: rand(), speed: 0.75 + rand() * 0.9 };
    });

    const ringGeometry = new THREE.RingGeometry(0.92, 1, 48);
    const hubs = Array.from({ length: HUBS }, (_, k) => {
      const material = new THREE.MeshBasicMaterial({
        color: k % 2 ? 0x22d3ee : 0xf59e0b,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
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
          const alpha = (1 - Math.sqrt(d) / LINK) * 0.45;
          const p = segments * 6;
          const c = segments * 8;
          linePositions[p] = positions[i * 3];
          linePositions[p + 1] = positions[i * 3 + 1];
          linePositions[p + 2] = positions[i * 3 + 2];
          linePositions[p + 3] = positions[j * 3];
          linePositions[p + 4] = positions[j * 3 + 1];
          linePositions[p + 5] = positions[j * 3 + 2];
          lineColors[c] = 0.96;
          lineColors[c + 1] = 0.62;
          lineColors[c + 2] = 0.04;
          lineColors[c + 3] = alpha;
          lineColors[c + 4] = 0.13;
          lineColors[c + 5] = 0.83;
          lineColors[c + 6] = 0.93;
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
        hub.ring.position.set(
          positions[hub.node * 3],
          positions[hub.node * 3 + 1],
          positions[hub.node * 3 + 2]
        );
        hub.ring.scale.setScalar(0.6 + k * 3.4);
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
      dot.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div
      ref={mountRef}
      aria-hidden
      className={`pointer-events-none absolute inset-0 bg-[#090605] opacity-85 [mask-image:radial-gradient(ellipse_at_center,rgba(0,0,0,0.65),black_80%)] ${className}`}
    />
  );
}
