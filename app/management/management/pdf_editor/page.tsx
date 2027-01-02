"use client";

// app/demo/management/pdf_editor/page.tsx
// Dependensi: npm i pdf-lib pdfjs-dist
//
// Fitur utama:
//  • Edit TEKS ASLI PDF (klik teks → edit, pindah, ubah font/ukuran/warna/bold/italic/underline)
//  • Edit GAMBAR ASLI & OBJEK BENTUK ASLI (pilih, pindah, resize 8 handle, ganti gambar, warna isi/garis, hapus)
//  • Tambah teks, highlight, kotak (dengan isi), whiteout, coretan, gambar/tanda tangan
//  • Hapus halaman, undo/redo, simpan ke riwayat (Supabase), export PDF
//
// Cara kerja edit objek asli: area objek lama ditutup "cover" berwarna latar (disampel dari
// render halaman), lalu objek pengganti (teks/gambar/bentuk) digambar di atas. Keduanya
// diterapkan ke PDF saat export via pdf-lib.

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy, PDFPageProxy, PageViewport } from "pdfjs-dist";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  degrees,
  LineCapStyle,
  type PDFFont,
  type PDFImage,
} from "pdf-lib";
import {
  AlertCircle,
  Bold,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eraser,
  FileText,
  Highlighter,
  History,
  ImagePlus,
  Italic,
  Loader2,
  Maximize2,
  MousePointer2,
  Pencil,
  Redo2,
  RefreshCw,
  Save,
  Square,
  Trash2,
  Type,
  Underline,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from "lucide-react";

/* ======================================================================
   TYPES & CONSTANTS
   Semua koordinat anotasi disimpan dalam satuan "point" PDF
   (origin kiri-atas halaman), sehingga independen dari zoom.
   ====================================================================== */
type Tool = "select" | "text" | "highlight" | "rect" | "whiteout" | "draw";
type FontName = "Helvetica" | "Times" | "Courier";

/** origKey: terisi bila anotasi ini hasil edit objek ASLI dari PDF (teks/gambar/bentuk). */
type Base = { id: string; page: number; origKey?: string };
type TextAnn = Base & {
  type: "text";
  x: number;
  y: number;
  text: string;
  fontSize: number;
  color: string;
  font: FontName;
  bold: boolean;
  italic?: boolean;
  underline?: boolean;
  /** pergeseran (pt) yang sudah diterapkan ke teks tetangga satu baris akibat perubahan lebar teks ini */
  reflow?: number;
};
type BoxAnn = Base & {
  /** cover = penutup area objek asli (tidak bisa dipilih), rect bisa punya warna isi */
  type: "highlight" | "rect" | "whiteout" | "cover";
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  strokeWidth: number;
  fill?: string | null;
};
type DrawAnn = Base & {
  type: "draw";
  points: [number, number][];
  color: string;
  strokeWidth: number;
};
type ImageAnn = Base & {
  type: "image";
  x: number;
  y: number;
  w: number;
  h: number;
  dataUrl: string;
};
type Annotation = TextAnn | BoxAnn | DrawAnn | ImageAnn;
type DocState = { annotations: Annotation[]; deleted: number[] };

type DefKey = "text" | "highlight" | "rect" | "whiteout" | "draw";
type Defaults = {
  text: { color: string; fontSize: number; font: FontName; bold: boolean; italic: boolean; underline: boolean };
  highlight: { color: string };
  rect: { color: string; strokeWidth: number; fill: string | null };
  whiteout: { color: string };
  draw: { color: string; strokeWidth: number };
};

type DocMeta = {
  id: string | null;
  hasSource: boolean;
  hasThumb: boolean;
  version: number;
  savedAt: string | null;
};

type HistoryItem = {
  id: string;
  title: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  version: number;
  updatedAt: string;
  thumbUrl: string | null;
};

/* ---------- Objek asli hasil deteksi pdf.js ---------- */
type ObjBox = { key: string; x: number; y: number; w: number; h: number };
type TextObj = ObjBox & {
  kind: "text";
  str: string;
  baseline: number;
  fontSize: number;
  font: FontName;
  bold: boolean;
  italic: boolean;
};
type PdfImgData = {
  width: number;
  height: number;
  data?: Uint8ClampedArray | Uint8Array | null;
  bitmap?: ImageBitmap | null;
};
type ImageObj = ObjBox & {
  kind: "image";
  name?: string;
  inline?: PdfImgData;
  flipX: boolean;
  flipY: boolean;
};
type ShapeObj = ObjBox & {
  kind: "shape";
  fill: string | null;
  /** true bila warna isi berupa pattern/gradient (diambil dari render) */
  fillUnknown: boolean;
  stroke: string | null;
  lineWidth: number;
};
type PageObj = TextObj | ImageObj | ShapeObj;
type ObjInfo = { bg: string; color: string; fill: string | null; dataUrl?: string; cropUrl?: string };

const EMPTY: DocState = { annotations: [], deleted: [] };
const NEW_META: DocMeta = { id: null, hasSource: false, hasThumb: false, version: 0, savedAt: null };

const MAX_FILE_MB = 50;
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
const THUMB_W = 112;
const HIGHLIGHT_OPACITY = 0.35;
const FONTS: FontName[] = ["Helvetica", "Times", "Courier"];
const CSS_FONT: Record<FontName, string> = {
  Helvetica: "Helvetica, Arial, sans-serif",
  Times: "'Times New Roman', Times, serif",
  Courier: "'Courier New', Courier, monospace",
};
const PALETTE = ["#111827", "#EF4444", "#F97316", "#FACC15", "#22C55E", "#2563EB", "#7C3AED", "#FFFFFF"];
const LAYER: Record<Annotation["type"], number> = {
  cover: -1,
  whiteout: 0,
  highlight: 1,
  image: 2,
  rect: 3,
  draw: 4,
  text: 5,
};
const TYPE_LABEL: Record<Annotation["type"], string> = {
  text: "Teks",
  highlight: "Highlight",
  rect: "Kotak / Bentuk",
  whiteout: "Whiteout (tutup area)",
  draw: "Coretan",
  image: "Gambar",
  cover: "Penutup objek asli",
};

const DEFAULT_STYLE: Defaults = {
  text: { color: "#111827", fontSize: 14, font: "Helvetica", bold: false, italic: false, underline: false },
  highlight: { color: "#FACC15" },
  rect: { color: "#EF4444", strokeWidth: 2, fill: null },
  whiteout: { color: "#FFFFFF" },
  draw: { color: "#2563EB", strokeWidth: 2 },
};

const TOOLS: { id: Tool; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "select", label: "Pilih / Edit", icon: MousePointer2 },
  { id: "text", label: "Teks", icon: Type },
  { id: "highlight", label: "Highlight", icon: Highlighter },
  { id: "rect", label: "Kotak", icon: Square },
  { id: "whiteout", label: "Whiteout", icon: Eraser },
  { id: "draw", label: "Coret", icon: Pencil },
];

const labelCls = "font-bold text-slate-500 uppercase tracking-wider text-[10px]";
const btnBase =
  "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed";
const btnGhost = `${btnBase} border border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700`;
const btnPrimary = `${btnBase} bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-200 hover:shadow-md`;
const fieldCls =
  "w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

/** Gaya hotspot objek asli (hover = garis putus-putus seperti editor PDF online) */
const EDITOR_CSS = `
.pe-hot{position:absolute;box-sizing:border-box;touch-action:none;border-radius:2px;}
.pe-hot:hover{outline:1.5px dashed #6366f1;outline-offset:1px;background:rgba(99,102,241,.08);}
.pe-hot-image:hover{outline-color:#10b981;background:rgba(16,185,129,.08);}
.pe-hot-shape:hover{outline-color:#f59e0b;background:rgba(245,158,11,.08);}
.pe-hot-sel,.pe-hot-sel:hover{outline:1.5px solid #6366f1;outline-offset:1px;background:rgba(99,102,241,.08);}
`;

/* ======================================================================
   HELPERS
   ====================================================================== */
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);
const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const isBox = (a: Annotation): a is BoxAnn =>
  a.type === "highlight" || a.type === "rect" || a.type === "whiteout" || a.type === "cover";
const toBlob = (bytes: Uint8Array, type = "application/pdf") => new Blob([bytes as unknown as BlobPart], { type });
const baseName = (n: string) => n.replace(/\.pdf$/i, "");
const safeFileBase = (n: string) => n.replace(/[\\/:*?"<>|\r\n]+/g, "_").trim() || "dokumen";
const fmtBytes = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const fmtDate = (s: string) =>
  new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(s));

const repId = (key: string) => `rep:${key}`;
const covId = (key: string) => `cov:${key}`;

function authHeaders(): Record<string, string> {
  try {
    const u = JSON.parse(localStorage.getItem("currentUser") || "null");
    if (u?.id !== undefined && u?.id !== null) return { "x-user-id": String(u.id) };
  } catch {
    /* abaikan */
  }
  return {};
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/* ---------- pdf.js (di-load hanya di browser) ---------- */
type Pdfjs = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<Pdfjs> | null = null;
const getPdfjs = () =>
  (pdfjsPromise ??= import("pdfjs-dist").then((m) => {
    // Worker di-bundle oleh Next. Alternatif CDN:
    // `https://unpkg.com/pdfjs-dist@${m.version}/build/pdf.worker.min.mjs`
    m.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    return m;
  }));

function renderPageTo(page: PDFPageProxy, canvas: HTMLCanvasElement, viewport: PageViewport) {
  const ctx = canvas.getContext("2d")!;
  return page.render({ canvasContext: ctx, viewport, canvas } as unknown as Parameters<PDFPageProxy["render"]>[0]);
}

async function renderFirstPageThumb(pdf: PDFDocumentProxy): Promise<Blob | null> {
  const page = await pdf.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: 320 / base.width });
  const c = document.createElement("canvas");
  c.width = Math.floor(vp.width);
  c.height = Math.floor(vp.height);
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  await renderPageTo(page, c, vp).promise;
  return new Promise((resolve) => c.toBlob(resolve, "image/jpeg", 0.75));
}

async function fileToPng(file: File, maxSide = 1000): Promise<{ dataUrl: string; w: number; h: number }> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * s));
  const h = Math.max(1, Math.round(bmp.height * s));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return { dataUrl: c.toDataURL("image/png"), w, h };
}

/* ---------- Undo / redo ---------- */
function useHistory<T>(initial: T) {
  const [s, setS] = useState<{ past: T[]; present: T; future: T[] }>({ past: [], present: initial, future: [] });

  /** record=true → masuk riwayat undo. record=false → ubah "live" (drag, ketik) */
  const set = useCallback((fn: (p: T) => T, record = true) => {
    setS((c) => {
      const next = fn(c.present);
      if (next === c.present) return c;
      return record
        ? { past: [...c.past.slice(-99), c.present], present: next, future: [] }
        : { ...c, present: next };
    });
  }, []);
  const checkpoint = useCallback(
    () => setS((c) => ({ past: [...c.past.slice(-99), c.present], present: c.present, future: [] })),
    []
  );
  const discardLast = useCallback(
    () =>
      setS((c) =>
        c.past.length ? { past: c.past.slice(0, -1), present: c.past[c.past.length - 1], future: c.future } : c
      ),
    []
  );
  const undo = useCallback(
    () =>
      setS((c) =>
        c.past.length
          ? { past: c.past.slice(0, -1), present: c.past[c.past.length - 1], future: [c.present, ...c.future] }
          : c
      ),
    []
  );
  const redo = useCallback(
    () =>
      setS((c) =>
        c.future.length
          ? { past: [...c.past, c.present], present: c.future[0], future: c.future.slice(1) }
          : c
      ),
    []
  );
  const reset = useCallback((v: T) => setS({ past: [], present: v, future: [] }), []);

  return {
    present: s.present,
    canUndo: s.past.length > 0,
    canRedo: s.future.length > 0,
    set,
    checkpoint,
    discardLast,
    undo,
    redo,
    reset,
  };
}

/* ---------- Geometri anotasi ---------- */
function moveAnn(a: Annotation, dx: number, dy: number, pw: number, ph: number): Annotation {
  switch (a.type) {
    case "draw":
      return { ...a, points: a.points.map(([px, py]) => [px + dx, py + dy] as [number, number]) };
    case "text":
      return { ...a, x: Math.max(0, a.x + dx), y: Math.max(0, a.y + dy) };
    default:
      return { ...a, x: clamp(a.x + dx, 0, Math.max(0, pw - a.w)), y: clamp(a.y + dy, 0, Math.max(0, ph - a.h)) };
  }
}

/**
 * Resize lewat salah satu dari 8 handle (n, s, e, w, ne, nw, se, sw).
 * Gambar: handle sudut mempertahankan rasio, handle sisi meregangkan bebas.
 */
function resizeAnn(a: Annotation, dir: string, dx: number, dy: number, pw: number, ph: number): Annotation {
  if (a.type !== "image" && !isBox(a)) return a;
  const MIN = a.type === "image" ? 16 : 4;
  const right = a.x + a.w;
  const bottom = a.y + a.h;
  const hasW = dir.includes("w");
  const hasE = dir.includes("e");
  const hasN = dir.includes("n");
  const hasS = dir.includes("s");

  if (a.type === "image" && dir.length === 2) {
    const nw = hasE ? a.w + dx : a.w - dx;
    const nh = hasS ? a.h + dy : a.h - dy;
    const minS = Math.max(MIN / a.w, MIN / a.h);
    const maxS = Math.min(hasE ? (pw - a.x) / a.w : right / a.w, hasS ? (ph - a.y) / a.h : bottom / a.h);
    const s = clamp(Math.max(nw / a.w, nh / a.h), minS, Math.max(minS, maxS));
    const w = a.w * s;
    const h = a.h * s;
    return { ...a, x: hasW ? right - w : a.x, y: hasN ? bottom - h : a.y, w, h };
  }

  let x1 = a.x;
  let x2 = right;
  let y1 = a.y;
  let y2 = bottom;
  if (hasW) x1 = clamp(a.x + dx, 0, x2 - MIN);
  if (hasE) x2 = clamp(right + dx, x1 + MIN, pw);
  if (hasN) y1 = clamp(a.y + dy, 0, y2 - MIN);
  if (hasS) y2 = clamp(bottom + dy, y1 + MIN, ph);
  return { ...a, x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** Salin hanya geometri (x,y,w,h / points) dari g ke a — agar properti lain (mis. dataUrl) tidak tertimpa. */
function withGeom(a: Annotation, g: Annotation): Annotation {
  if (a.type === "draw" && g.type === "draw") return { ...a, points: g.points };
  const out = { ...a } as unknown as Record<string, unknown>;
  const src = g as unknown as Record<string, unknown>;
  (["x", "y", "w", "h"] as const).forEach((k) => {
    if (k in src && k in out) out[k] = src[k];
  });
  return out as unknown as Annotation;
}

const pathD = (pts: [number, number][]) => {
  const p = pts.length === 1 ? [pts[0], pts[0]] : pts;
  return p.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
};

/* ======================================================================
   DETEKSI OBJEK ASLI (teks / gambar / bentuk) DARI pdf.js
   ====================================================================== */
/* ==== DETEKSI START ==== */
type Mat = [number, number, number, number, number, number];
const IDENT: Mat = [1, 0, 0, 1, 0, 0];

/** Setara pdfjs Util.transform: terapkan m2 dulu, lalu m1. */
const mulM = (m1: Mat, m2: Mat): Mat => [
  m1[0] * m2[0] + m1[2] * m2[1],
  m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3],
  m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
  m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
];
const applyM = (m: Mat, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

function bboxOf(m: Mat, x0: number, y0: number, x1: number, y1: number) {
  const pts = [applyM(m, x0, y0), applyM(m, x1, y0), applyM(m, x1, y1), applyM(m, x0, y1)];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { x: minX, y: minY, w: Math.max(...xs) - minX, h: Math.max(...ys) - minY };
}

const toHex2 = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
const rgbHex = (r: number, g: number, b: number) => `#${toHex2(r)}${toHex2(g)}${toHex2(b)}`;

/** Argumen warna dari operator list: pdf.js baru memakai ["#rrggbb"], versi lama [r,g,b]. */
function colorFromArgs(args: unknown): string | null {
  const arr = Array.from((args ?? []) as ArrayLike<unknown>);
  if (typeof arr[0] === "string") return /^#[0-9a-f]{6}$/i.test(arr[0]) ? arr[0] : null;
  if (arr.length >= 3 && arr.slice(0, 3).every((n) => typeof n === "number")) {
    return rgbHex(arr[0] as number, arr[1] as number, arr[2] as number);
  }
  return null;
}

type StyleInfo = { ascent?: number; descent?: number; fontFamily?: string };

function classifyFont(page: PDFPageProxy, fontName: string, style?: StyleInfo): { font: FontName; bold: boolean; italic: boolean } {
  let name = "";
  let bold = false;
  let italic = false;
  let mono = false;
  let serif = false;
  try {
    if (page.commonObjs.has(fontName)) {
      const f = page.commonObjs.get(fontName) as {
        name?: string;
        bold?: boolean;
        italic?: boolean;
        black?: boolean;
        isMonospace?: boolean;
        isSerifFont?: boolean;
      } | null;
      if (f) {
        name = f.name ?? "";
        bold = !!(f.bold || f.black);
        italic = !!f.italic;
        mono = !!f.isMonospace;
        serif = !!f.isSerifFont;
      }
    }
  } catch {
    /* font belum ter-resolve → pakai heuristik */
  }
  const n = name.replace(/^[A-Z]{6}\+/, "");
  if (/bold|black|heavy|semibold|demi/i.test(n)) bold = true;
  if (/italic|oblique/i.test(n)) italic = true;
  if (/courier|mono|consolas|menlo/i.test(n)) mono = true;
  if (/times|serif|georgia|garamond|palatino|cambria|minion/i.test(n) && !/sans/i.test(n)) serif = true;
  const fam = (style?.fontFamily ?? "").toLowerCase();
  if (fam.includes("monospace")) mono = true;
  else if (fam.includes("serif") && !fam.includes("sans")) serif = true;
  return { font: mono ? "Courier" : serif ? "Times" : "Helvetica", bold, italic };
}

async function detectPageObjects(pdfjs: Pdfjs, page: PDFPageProxy, pageIndex: number): Promise<PageObj[]> {
  const viewport = page.getViewport({ scale: 1 });
  const vt = viewport.transform as Mat;
  const PW = viewport.width;
  const PH = viewport.height;
  const O = pdfjs.OPS as unknown as Record<string, number>;
  const k = (name: string) => `${pageIndex}:${name}`;

  /* ---------- 1) gambar & bentuk dari operator list ---------- */
  const opList = await page.getOperatorList();
  const fillOps = new Set([O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]);
  const strokeOps = new Set([O.stroke, O.closeStroke, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]);

  type GState = { ctm: Mat; fill: string | null; stroke: string | null; lw: number };
  const stack: GState[] = [];
  let ctm: Mat = IDENT;
  let fill: string | null = "#000000";
  let stroke: string | null = "#000000";
  let lw = 1;
  let pendingMinMax: number[] | null = null; // pdf.js lama: constructPath terpisah dari operator paint

  const images: ImageObj[] = [];
  const shapes: ShapeObj[] = [];
  const seen = new Set<string>();

  const addShape = (minMax: ArrayLike<number> | null | undefined, op: number) => {
    if (!minMax || minMax.length < 4) return;
    const hasFill = fillOps.has(op);
    const hasStroke = strokeOps.has(op);
    if (!hasFill && !hasStroke) return;
    const [x0, y0, x1, y1] = [minMax[0], minMax[1], minMax[2], minMax[3]];
    if (![x0, y0, x1, y1].every(Number.isFinite)) return;
    const full = mulM(vt, ctm);
    const bb = bboxOf(full, x0, y0, x1, y1);
    if (Math.abs(full[1]) > 0.5 || Math.abs(full[2]) > 0.5) return; // bentuk terotasi: tidak didukung
    const scale = Math.sqrt(Math.abs(full[0] * full[3] - full[1] * full[2])) || 1;
    const strokeW = hasStroke ? Math.max(0.25, lw * scale) : 0;
    const pad = strokeW / 2;
    const x = bb.x - pad;
    const y = bb.y - pad;
    const w = bb.w + strokeW;
    const h = bb.h + strokeW;
    if (w * h < 64 && Math.max(w, h) < 30) return; // terlalu kecil (noda/glyph vektor)
    if (w >= PW * 0.92 && h >= PH * 0.92) return; // latar halaman penuh
    const id = [x, y, w, h].map((v) => Math.round(v)).join("|") + `|${hasFill ? fill : "-"}|${hasStroke ? stroke : "-"}`;
    if (seen.has(id)) return;
    seen.add(id);
    shapes.push({
      key: "",
      kind: "shape",
      x,
      y,
      w,
      h,
      fill: hasFill ? fill : null,
      fillUnknown: hasFill && fill === null,
      stroke: hasStroke ? stroke : null,
      lineWidth: strokeW,
    });
  };

  const addImage = (name: string | undefined, inline: PdfImgData | undefined) => {
    const full = mulM(vt, ctm);
    if (Math.abs(full[1]) > 0.5 || Math.abs(full[2]) > 0.5) return; // gambar terotasi: tidak didukung
    const bb = bboxOf(full, 0, 0, 1, 1);
    if (bb.w < 4 || bb.h < 4) return;
    images.push({
      key: "",
      kind: "image",
      ...bb,
      name,
      inline,
      flipX: full[0] < 0,
      flipY: full[3] > 0,
    });
  };

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i] as unknown;
    switch (fn) {
      case O.save:
        stack.push({ ctm, fill, stroke, lw });
        break;
      case O.restore: {
        const s = stack.pop();
        if (s) ({ ctm, fill, stroke, lw } = s);
        break;
      }
      case O.transform:
        ctm = mulM(ctm, Array.from(args as ArrayLike<number>) as Mat);
        break;
      case O.paintFormXObjectBegin: {
        stack.push({ ctm, fill, stroke, lw });
        const m = (args as unknown[] | null)?.[0];
        if (m) ctm = mulM(ctm, Array.from(m as ArrayLike<number>) as Mat);
        break;
      }
      case O.paintFormXObjectEnd: {
        const s = stack.pop();
        if (s) ({ ctm, fill, stroke, lw } = s);
        break;
      }
      case O.setLineWidth:
        lw = Number((args as unknown[])[0]) || 0;
        break;
      case O.setFillRGBColor:
        fill = colorFromArgs(args);
        break;
      case O.setStrokeRGBColor:
        stroke = colorFromArgs(args);
        break;
      case O.setFillColorN:
        fill = colorFromArgs(args); // pattern/gradient → null (diambil dari render)
        break;
      case O.setStrokeColorN:
        stroke = colorFromArgs(args);
        break;
      case O.paintImageXObject: {
        const a = args as unknown[];
        addImage(typeof a[0] === "string" ? a[0] : undefined, undefined);
        break;
      }
      case O.paintInlineImageXObject: {
        const a = args as unknown[];
        addImage(undefined, a[0] as PdfImgData);
        break;
      }
      case O.constructPath: {
        const a = args as unknown[];
        if (typeof a[0] === "number") {
          // pdf.js baru: [operatorPaint, data, minMax]
          addShape(a[2] as ArrayLike<number>, a[0]);
          pendingMinMax = null;
        } else {
          // pdf.js lama: [ops, coords, minMax] lalu operator paint terpisah
          pendingMinMax = (a[2] as number[]) ?? null;
        }
        break;
      }
      case O.endPath:
        pendingMinMax = null;
        break;
      default:
        if ((fillOps.has(fn) || strokeOps.has(fn)) && pendingMinMax) {
          addShape(pendingMinMax, fn);
          pendingMinMax = null;
        }
    }
  }

  // urutan gambar: besar di bawah → kecil di atas
  shapes.sort((a, b) => b.w * b.h - a.w * a.h);
  const shapeList = shapes.length > 300 ? shapes.slice(0, 300) : shapes;
  shapeList.forEach((s, i) => (s.key = k(`s${i}`)));
  images.forEach((im, i) => (im.key = k(`i${i}`)));

  /* ---------- 2) teks: gabungkan item sejalur menjadi satu "run" ---------- */
  const content = await page.getTextContent();
  const styles = (content.styles ?? {}) as Record<string, StyleInfo>;
  // endX = ujung termasuk spasi akhir (untuk menggabung item); endT = ujung glyph terakhir tanpa spasi (untuk lebar objek)
  type Run = { str: string; x: number; endX: number; endT: number; base: number; fs: number; fontName: string };
  const runs: Run[] = [];
  const pushRun = (r: Run | null) => {
    if (r && r.str.trim()) runs.push({ ...r, str: r.str.replace(/\s+$/, "") });
  };
  let cur: Run | null = null;
  for (const it of content.items) {
    if (!("str" in it) || !it.str) continue;
    const t = mulM(vt, it.transform as Mat);
    const fs = Math.hypot(t[2], t[3]);
    if (Math.abs(Math.atan2(t[1], t[0])) > 0.02 || fs < 1.5) {
      pushRun(cur);
      cur = null;
      continue; // teks terotasi: tidak dapat diedit
    }
    const x = t[4];
    const base = t[5];
    // spasi di akhir item tidak dihitung sebagai bagian lebar teks (≈0.278 em per spasi)
    const trail = (it.str.length - it.str.trimEnd().length) * 0.278 * fs;
    const textEnd: number | null = it.str.trim() ? x + it.width - trail : null;
    const gap = cur ? x - cur.endX : 0;
    const same =
      cur !== null &&
      cur.fontName === it.fontName &&
      Math.abs(cur.base - base) < fs * 0.25 &&
      Math.abs(cur.fs - fs) < 0.5 &&
      gap > -fs * 0.5 &&
      gap < fs * 1.5;
    if (cur && same) {
      const needSpace = gap > fs * 0.15 && !cur.str.endsWith(" ") && !it.str.startsWith(" ");
      cur.str += (needSpace ? " " : "") + it.str;
      cur.endX = Math.max(cur.endX, x + it.width);
      if (textEnd !== null) cur.endT = Math.max(cur.endT, textEnd);
    } else {
      pushRun(cur);
      cur = { str: it.str, x, endX: x + it.width, endT: textEnd ?? x, base, fs, fontName: it.fontName };
    }
  }
  pushRun(cur);

  const fontCache = new Map<string, ReturnType<typeof classifyFont>>();
  const texts: TextObj[] = [];
  runs.forEach((r, i) => {
    const st = styles[r.fontName];
    let f = fontCache.get(r.fontName);
    if (!f) {
      f = classifyFont(page, r.fontName, st);
      fontCache.set(r.fontName, f);
    }
    const asc = clamp(Math.max(st?.ascent ?? 0.9, 0.8), 0.8, 1.1);
    const desc = clamp(Math.min(st?.descent ?? -0.22, -0.22), -0.45, -0.2);
    const w = r.endT - r.x;
    if (w < 1) return;
    texts.push({
      key: k(`t${i}`),
      kind: "text",
      x: r.x,
      y: r.base - r.fs * asc,
      w,
      h: r.fs * (asc - desc),
      str: r.str,
      baseline: r.base,
      fontSize: r.fs,
      font: f.font,
      bold: f.bold,
      italic: f.italic,
    });
  });

  return [...shapeList, ...images, ...texts];
}

/**
 * Teks-teks yang "menempel" di kanan `o` pada baris yang sama (celah kecil berantai).
 * Dipakai agar saat `o` melebar/menyempit, teks lanjutannya ikut bergeser dan tidak saling timpa.
 * Kolom tabel yang berjauhan sengaja tidak termasuk.
 */
function chainAfter(objs: PageObj[], o: TextObj): TextObj[] {
  const line = objs
    .filter(
      (t): t is TextObj =>
        t.kind === "text" &&
        t.key !== o.key &&
        Math.abs(t.baseline - o.baseline) < o.fontSize * 0.3 &&
        t.x >= o.x + o.w - 1
    )
    .sort((a, b) => a.x - b.x);
  const out: TextObj[] = [];
  let end = o.x + o.w;
  for (const t of line) {
    if (t.x - end > Math.max(o.fontSize, t.fontSize) * 1.2) break;
    out.push(t);
    end = t.x + t.w;
  }
  return out;
}

/** Celah (pt) antara `o` dan teks tetangga terdekat di kiri / kanan pada baris yang sama. */
function sideGaps(objs: PageObj[], o: TextObj): { left: number; right: number } {
  let left = Infinity;
  let right = Infinity;
  for (const t of objs) {
    if (t.kind !== "text" || t.key === o.key || Math.abs(t.baseline - o.baseline) >= o.fontSize * 0.3) continue;
    if (t.x >= o.x + o.w - 1) right = Math.min(right, t.x - (o.x + o.w));
    else if (t.x + t.w <= o.x + 1) left = Math.min(left, o.x - (t.x + t.w));
  }
  return { left, right };
}

/** Ambil piksel gambar asli (bukan crop render) dan ubah menjadi data URL. Mengembalikan null bila gagal. */
async function extractPdfImage(page: PDFPageProxy, o: ImageObj): Promise<string | null> {
  try {
    let img: PdfImgData | null = o.inline ?? null;
    if (!img && o.name) {
      const store = o.name.startsWith("g_") ? page.commonObjs : page.objs;
      const name = o.name;
      img = await new Promise<PdfImgData | null>((resolve) => {
        const t = setTimeout(() => resolve(null), 4000);
        try {
          store.get(name, (d: unknown) => {
            clearTimeout(t);
            resolve((d as PdfImgData) ?? null);
          });
        } catch {
          clearTimeout(t);
          resolve(null);
        }
      });
    }
    if (!img || !img.width || !img.height) return null;
    const w = img.width;
    const h = img.height;
    const src = document.createElement("canvas");
    src.width = w;
    src.height = h;
    const sctx = src.getContext("2d");
    if (!sctx) return null;
    let hasAlpha = false;
    if (img.bitmap) {
      sctx.drawImage(img.bitmap, 0, 0, w, h);
      hasAlpha = true;
    } else if (img.data) {
      const d = img.data;
      const out = sctx.createImageData(w, h);
      const o4 = out.data;
      if (d.length >= w * h * 4) {
        o4.set(d.subarray(0, w * h * 4));
        hasAlpha = true;
      } else if (d.length >= w * h * 3) {
        for (let i = 0, j = 0; i < w * h; i++) {
          o4[j++] = d[i * 3];
          o4[j++] = d[i * 3 + 1];
          o4[j++] = d[i * 3 + 2];
          o4[j++] = 255;
        }
      } else {
        const stride = (w + 7) >> 3; // 1 bit per piksel
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const v = (d[y * stride + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
            const j = (y * w + x) * 4;
            o4[j] = o4[j + 1] = o4[j + 2] = v;
            o4[j + 3] = 255;
          }
        }
      }
      sctx.putImageData(out, 0, 0);
    } else {
      return null;
    }
    const s = Math.min(1, 1600 / Math.max(w, h));
    const ow = Math.max(1, Math.round(w * s));
    const oh = Math.max(1, Math.round(h * s));
    const out = document.createElement("canvas");
    out.width = ow;
    out.height = oh;
    const octx = out.getContext("2d");
    if (!octx) return null;
    octx.translate(o.flipX ? ow : 0, o.flipY ? oh : 0);
    octx.scale(o.flipX ? -1 : 1, o.flipY ? -1 : 1);
    octx.imageSmoothingQuality = "high";
    octx.drawImage(src, 0, 0, ow, oh);
    return hasAlpha ? out.toDataURL("image/png") : out.toDataURL("image/jpeg", 0.92);
  } catch {
    return null;
  }
}
/* ==== DETEKSI END ==== */

/* ---------- Sampling warna dari render halaman ---------- */
type RGB = [number, number, number];
const hexOf = (c: RGB) => rgbHex(c[0], c[1], c[2]);
const lumOf = (c: RGB) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;

function readRect(canvas: HTMLCanvasElement, sc: number, x: number, y: number, w: number, h: number): ImageData | null {
  const sx = Math.max(0, Math.floor(x * sc));
  const sy = Math.max(0, Math.floor(y * sc));
  const ex = Math.min(canvas.width, Math.ceil((x + w) * sc));
  const ey = Math.min(canvas.height, Math.ceil((y + h) * sc));
  if (ex - sx <= 0 || ey - sy <= 0) return null;
  try {
    return canvas.getContext("2d")!.getImageData(sx, sy, ex - sx, ey - sy);
  } catch {
    return null;
  }
}

/** Warna paling dominan (dikuantisasi 5-bit/kanal) dari beberapa potongan piksel. */
function dominant(chunks: ImageData[]): RGB | null {
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (const im of chunks) {
    const d = im.data;
    const total = d.length / 4;
    const step = Math.max(1, Math.floor(total / 3000));
    for (let i = 0; i < total; i += step) {
      const o = i * 4;
      if (d[o + 3] < 128) continue;
      const key = ((d[o] >> 3) << 10) | ((d[o + 1] >> 3) << 5) | (d[o + 2] >> 3);
      const e = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      e.n++;
      e.r += d[o];
      e.g += d[o + 1];
      e.b += d[o + 2];
      bins.set(key, e);
    }
  }
  let best: { n: number; r: number; g: number; b: number } | null = null;
  for (const e of Array.from(bins.values())) if (!best || e.n > best.n) best = e;
  return best ? [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)] : null;
}

/** Warna piksel yang paling berbeda dari latar = warna teks. */
function farthest(im: ImageData, bg: RGB): RGB | null {
  const d = im.data;
  const dist = (i: number) => Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]);
  let max = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) max = Math.max(max, dist(i));
  if (max < 90) return null;
  const th = max * 0.85;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] >= 128 && dist(i) >= th) {
      r += d[i];
      g += d[i + 1];
      b += d[i + 2];
      n++;
    }
  }
  return n ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)] : null;
}

function sampleObjInfo(canvas: HTMLCanvasElement | null, pw: number, o: PageObj): ObjInfo {
  const info: ObjInfo = { bg: "#ffffff", color: "#111827", fill: null };
  if (!canvas || !pw || !canvas.width) return info;
  const sc = canvas.width / pw;

  if (o.kind === "text") {
    const im = readRect(canvas, sc, o.x, o.y, o.w, o.h);
    const bg = im ? dominant([im]) : null;
    if (im && bg) {
      info.bg = hexOf(bg);
      const c = farthest(im, bg);
      info.color = c ? hexOf(c) : lumOf(bg) < 0.5 ? "#ffffff" : "#111827";
    }
    return info;
  }

  // gambar / bentuk: latar = warna di sekeliling objek
  const p = 3;
  const strips: [number, number, number, number][] = [
    [o.x - p, o.y - p, o.w + 2 * p, 2],
    [o.x - p, o.y + o.h + p - 2, o.w + 2 * p, 2],
    [o.x - p, o.y - p, 2, o.h + 2 * p],
    [o.x + o.w + p - 2, o.y - p, 2, o.h + 2 * p],
  ];
  const chunks = strips.map(([x, y, w, h]) => readRect(canvas, sc, x, y, w, h)).filter((c): c is ImageData => !!c);
  const bg = chunks.length ? dominant(chunks) : null;
  if (bg) info.bg = hexOf(bg);
  if (o.kind === "shape" && o.fillUnknown) {
    const inner = readRect(canvas, sc, o.x, o.y, o.w, o.h);
    const f = inner ? dominant([inner]) : null;
    if (f) info.fill = hexOf(f);
  }
  return info;
}

function cropToDataUrl(canvas: HTMLCanvasElement, pw: number, o: ObjBox, maxSide = 1600): string {
  const sc = canvas.width / pw;
  const sw = Math.max(1, Math.round(o.w * sc));
  const sh = Math.max(1, Math.round(o.h * sc));
  const s = Math.min(1, maxSide / Math.max(sw, sh));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(sw * s));
  c.height = Math.max(1, Math.round(sh * s));
  c.getContext("2d")!.drawImage(canvas, o.x * sc, o.y * sc, o.w * sc, o.h * sc, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

/** Objek pengganti (editable) untuk sebuah objek asli. */
function buildRep(o: PageObj, info: ObjInfo, page: number, dataUrl: string): Annotation {
  const id = repId(o.key);
  if (o.kind === "text") {
    return {
      id,
      page,
      origKey: o.key,
      type: "text",
      x: o.x,
      // export menaruh baseline pada y + 0.94 × fontSize
      y: o.baseline - 0.94 * o.fontSize,
      text: o.str,
      fontSize: Math.round(o.fontSize * 10) / 10,
      color: info.color,
      font: o.font,
      bold: o.bold,
      italic: o.italic,
      underline: false,
    };
  }
  if (o.kind === "image") {
    return { id, page, origKey: o.key, type: "image", x: o.x, y: o.y, w: o.w, h: o.h, dataUrl };
  }
  return {
    id,
    page,
    origKey: o.key,
    type: "rect",
    x: o.x,
    y: o.y,
    w: o.w,
    h: o.h,
    color: o.stroke ?? "#000000",
    strokeWidth: o.stroke ? o.lineWidth : 0,
    fill: o.fill ?? (o.fillUnknown ? info.fill : null),
  };
}

/** Penutup area objek asli (berwarna latar). Untuk teks, padding horizontal dibatasi agar tidak memotong huruf tetangga. */
function buildCover(o: PageObj, info: ObjInfo, page: number, objs: PageObj[] = []): BoxAnn {
  let padL = 1.5;
  let padR = 1.5;
  let padY = 1;
  if (o.kind === "text") {
    const g = sideGaps(objs, o);
    padL = clamp(g.left - 0.3, 0, 1.5);
    padR = clamp(g.right - 0.3, 0, 1.5);
  } else {
    padL = padR = o.kind === "image" ? 0.5 : 1;
    padY = padL;
  }
  return {
    id: covId(o.key),
    page,
    origKey: o.key,
    type: "cover",
    x: o.x - padL,
    y: o.y - padY,
    w: o.w + padL + padR,
    h: o.h + padY * 2,
    color: info.bg,
    strokeWidth: 0,
  };
}

/** Ukur lebar teks (pt) dengan font yang sama seperti tampilan/export (Helvetica≈Arial, Times, Courier). */
let measureCtx: CanvasRenderingContext2D | null = null;
function measureTextWidth(a: TextAnn): number {
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return 0;
  measureCtx.font = `${a.italic ? "italic " : ""}${a.bold ? 700 : 400} ${a.fontSize}px ${CSS_FONT[a.font]}`;
  const ctx = measureCtx;
  return Math.max(0, ...a.text.split("\n").map((l) => ctx.measureText(l).width));
}

/** Tanda tangan anotasi untuk deteksi "tidak ada perubahan" (abaikan pergeseran reflow). */
const annSig = (a: Annotation) => JSON.stringify({ ...a, reflow: undefined });

/* ======================================================================
   EXPORT (pdf-lib) — menerapkan semua anotasi ke PDF asli
   ====================================================================== */
const FONT_MAP: Record<FontName, Record<"r" | "b" | "i" | "bi", StandardFonts>> = {
  Helvetica: {
    r: StandardFonts.Helvetica,
    b: StandardFonts.HelveticaBold,
    i: StandardFonts.HelveticaOblique,
    bi: StandardFonts.HelveticaBoldOblique,
  },
  Times: {
    r: StandardFonts.TimesRoman,
    b: StandardFonts.TimesRomanBold,
    i: StandardFonts.TimesRomanItalic,
    bi: StandardFonts.TimesRomanBoldItalic,
  },
  Courier: {
    r: StandardFonts.Courier,
    b: StandardFonts.CourierBold,
    i: StandardFonts.CourierOblique,
    bi: StandardFonts.CourierBoldOblique,
  },
};

const hexToRgb = (hex: string) => {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16) || 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/** Font standar PDF hanya mendukung WinAnsi; karakter lain diganti "?" agar export tidak gagal. */
const safeText = (font: PDFFont, s: string) =>
  Array.from(s.replace(/\t/g, "    "))
    .map((ch) => {
      try {
        font.encodeText(ch);
        return ch;
      } catch {
        return "?";
      }
    })
    .join("");

const dataUrlToBytes = (u: string) => Uint8Array.from(atob(u.split(",")[1] ?? ""), (c) => c.charCodeAt(0));

async function buildEditedPdf(source: Uint8Array, state: DocState): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(source, { ignoreEncryption: true, updateMetadata: false });
  const pages = pdf.getPages();
  if (state.deleted.filter((i) => i < pages.length).length >= pages.length) {
    throw new Error("Minimal satu halaman harus tersisa.");
  }

  const fontCache = new Map<string, PDFFont>();
  const getFont = async (name: FontName, bold: boolean, italic: boolean) => {
    const variant = bold ? (italic ? "bi" : "b") : italic ? "i" : "r";
    const key = `${name}-${variant}`;
    let f = fontCache.get(key);
    if (!f) {
      f = await pdf.embedFont(FONT_MAP[name][variant]);
      fontCache.set(key, f);
    }
    return f;
  };
  const imgCache = new Map<string, PDFImage>();

  const ordered = [...state.annotations].sort((a, b) => LAYER[a.type] - LAYER[b.type]);
  for (const ann of ordered) {
    const page = pages[ann.page];
    if (!page || state.deleted.includes(ann.page)) continue;

    // Koordinat tampilan (kiri-atas, sudah terotasi) → ruang user PDF (kiri-bawah)
    const box = page.getCropBox();
    const rot = ((page.getRotation().angle % 360) + 360) % 360;
    const W = box.width;
    const H = box.height;
    const toUser = (vx: number, vy: number): [number, number] => {
      switch (rot) {
        case 90:
          return [box.x + vy, box.y + vx];
        case 180:
          return [box.x + W - vx, box.y + vy];
        case 270:
          return [box.x + W - vy, box.y + H - vx];
        default:
          return [box.x + vx, box.y + H - vy];
      }
    };
    const rectOf = (x1: number, y1: number, x2: number, y2: number) => {
      const [ax, ay] = toUser(x1, y1);
      const [bx, by] = toUser(x2, y2);
      return { x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay) };
    };

    if (ann.type === "highlight" || ann.type === "whiteout" || ann.type === "cover") {
      page.drawRectangle({
        ...rectOf(ann.x, ann.y, ann.x + ann.w, ann.y + ann.h),
        color: hexToRgb(ann.color),
        opacity: ann.type === "highlight" ? HIGHLIGHT_OPACITY : 1,
        borderWidth: 0,
      });
    } else if (ann.type === "rect") {
      const sw = ann.strokeWidth;
      const hasFill = !!ann.fill;
      const hasStroke = sw > 0;
      if (!hasFill && !hasStroke) continue;
      const i = sw / 2;
      page.drawRectangle({
        ...rectOf(ann.x + i, ann.y + i, ann.x + ann.w - i, ann.y + ann.h - i),
        ...(hasFill ? { color: hexToRgb(ann.fill as string) } : {}),
        ...(hasStroke ? { borderColor: hexToRgb(ann.color), borderWidth: sw } : { borderWidth: 0 }),
      });
    } else if (ann.type === "draw") {
      const color = hexToRgb(ann.color);
      const pts = ann.points.map(([x, y]) => toUser(x, y));
      if (pts.length === 1) {
        page.drawCircle({ x: pts[0][0], y: pts[0][1], size: ann.strokeWidth / 2, color });
      } else {
        for (let i = 1; i < pts.length; i++) {
          page.drawLine({
            start: { x: pts[i - 1][0], y: pts[i - 1][1] },
            end: { x: pts[i][0], y: pts[i][1] },
            thickness: ann.strokeWidth,
            color,
            lineCap: LineCapStyle.Round,
          });
        }
      }
    } else if (ann.type === "text") {
      if (!ann.text.trim()) continue;
      const font = await getFont(ann.font, ann.bold, !!ann.italic);
      const color = hexToRgb(ann.color);
      ann.text.split("\n").forEach((line, i) => {
        if (!line.trim()) return;
        // baseline ≈ 0.94 × ukuran font dari sisi atas baris (line-height 1.2)
        const lineTop = ann.y + i * ann.fontSize * 1.2;
        const baseY = lineTop + ann.fontSize * 0.94;
        const txt = safeText(font, line);
        const [ux, uy] = toUser(ann.x, baseY);
        page.drawText(txt, { x: ux, y: uy, size: ann.fontSize, font, color, rotate: degrees(rot) });
        if (ann.underline) {
          const width = font.widthOfTextAtSize(txt, ann.fontSize);
          const yu = baseY + ann.fontSize * 0.1;
          const [sx, sy] = toUser(ann.x, yu);
          const [ex, ey] = toUser(ann.x + width, yu);
          page.drawLine({
            start: { x: sx, y: sy },
            end: { x: ex, y: ey },
            thickness: Math.max(0.5, ann.fontSize / 16),
            color,
          });
        }
      });
    } else if (ann.type === "image") {
      if (!ann.dataUrl) continue;
      let img = imgCache.get(ann.id);
      if (!img) {
        const bytes = dataUrlToBytes(ann.dataUrl);
        img = ann.dataUrl.startsWith("data:image/jpeg") ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes);
        imgCache.set(ann.id, img);
      }
      const [ux, uy] = toUser(ann.x, ann.y + ann.h); // sudut kiri-bawah gambar di tampilan
      page.drawImage(img, { x: ux, y: uy, width: ann.w, height: ann.h, rotate: degrees(rot) });
    }
  }

  [...state.deleted].sort((a, b) => b - a).forEach((i) => i < pdf.getPageCount() && pdf.removePage(i));
  return pdf.save();
}

/* ======================================================================
   SUB-KOMPONEN
   ====================================================================== */
function PageThumb({
  pdf,
  index,
  w,
  h,
}: {
  pdf: PDFDocumentProxy;
  index: number;
  w: number;
  h: number;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([en]) => {
        if (en.isIntersecting) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "300px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let task: ReturnType<typeof renderPageTo> | null = null;
    let dead = false;
    (async () => {
      const page = await pdf.getPage(index + 1);
      if (dead || !canvasRef.current) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vp = page.getViewport({ scale: (THUMB_W * dpr) / w });
      const c = canvasRef.current;
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      task = renderPageTo(page, c, vp);
      await task.promise;
    })().catch(() => {
      /* dibatalkan / dokumen sudah ditutup */
    });
    return () => {
      dead = true;
      task?.cancel();
    };
  }, [visible, pdf, index, w]);

  return (
    <div ref={wrapRef} className="bg-white" style={{ width: THUMB_W, height: (THUMB_W * h) / w }}>
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}

const HANDLE_POS: [string, string][] = [
  ["nw", "left-0 top-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize"],
  ["n", "left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize"],
  ["ne", "right-0 top-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize"],
  ["e", "right-0 top-1/2 translate-x-1/2 -translate-y-1/2 cursor-ew-resize"],
  ["se", "right-0 bottom-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize"],
  ["s", "left-1/2 bottom-0 -translate-x-1/2 translate-y-1/2 cursor-ns-resize"],
  ["sw", "left-0 bottom-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize"],
  ["w", "left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize"],
];

function Handles() {
  return (
    <>
      {HANDLE_POS.map(([dir, cls]) => (
        <div
          key={dir}
          data-handle={dir}
          className={`absolute h-2.5 w-2.5 rounded-sm border border-white bg-indigo-600 shadow ${cls}`}
        />
      ))}
    </>
  );
}

function BoxView({ a, zoom, selected }: { a: BoxAnn | ImageAnn; zoom: number; selected: boolean }) {
  if (a.type === "cover") {
    return (
      <div
        className="pointer-events-none absolute"
        style={{ left: a.x * zoom, top: a.y * zoom, width: a.w * zoom, height: a.h * zoom, background: a.color }}
      />
    );
  }
  return (
    <div
      data-ann={a.id}
      className="absolute"
      style={{ left: a.x * zoom, top: a.y * zoom, width: a.w * zoom, height: a.h * zoom, touchAction: "none" }}
    >
      {a.type === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={a.dataUrl} alt="" draggable={false} className="pointer-events-none h-full w-full select-none" />
      ) : a.type === "rect" ? (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            border: a.strokeWidth > 0 ? `${a.strokeWidth * zoom}px solid ${a.color}` : "none",
            background: a.fill || "transparent",
            boxSizing: "border-box",
          }}
        />
      ) : (
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: a.color, opacity: a.type === "highlight" ? HIGHLIGHT_OPACITY : 1 }}
        />
      )}
      {selected && (
        <>
          <div className="pointer-events-none absolute -inset-0.5 rounded-sm ring-2 ring-indigo-500" />
          <Handles />
        </>
      )}
    </div>
  );
}

function TextView({
  a,
  zoom,
  selected,
  editing,
  onChange,
  onFinish,
  onToggle,
}: {
  a: TextAnn;
  zoom: number;
  selected: boolean;
  editing: boolean;
  onChange: (v: string) => void;
  onFinish: () => void;
  onToggle: (k: "bold" | "italic" | "underline") => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const textStyle: React.CSSProperties = {
    fontSize: a.fontSize * zoom,
    lineHeight: 1.2,
    color: a.color,
    fontFamily: CSS_FONT[a.font],
    fontWeight: a.bold ? 700 : 400,
    fontStyle: a.italic ? "italic" : "normal",
    textDecoration: a.underline ? "underline" : "none",
    whiteSpace: "pre",
    margin: 0,
    padding: 0,
  };

  // fokus ditunda sedikit supaya tidak "dicuri" oleh event mousedown yang menyusul pointerdown
  useEffect(() => {
    if (!editing) return;
    const t = setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }, 30);
    return () => clearTimeout(t);
  }, [editing]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.width = "1px";
    el.style.height = "1px";
    el.style.width = `${Math.max(el.scrollWidth + 4, 40)}px`;
    el.style.height = `${el.scrollHeight}px`;
  }, [editing, a.text, a.fontSize, a.font, a.bold, a.italic, zoom]);

  return (
    <div
      data-ann={a.id}
      className="absolute"
      style={{
        left: a.x * zoom,
        top: a.y * zoom,
        touchAction: "none",
        cursor: editing ? "text" : "move",
        outline: selected || editing ? "1.5px dashed #6366f1" : "none",
        outlineOffset: 3,
      }}
    >
      {editing ? (
        <textarea
          ref={ref}
          wrap="off"
          value={a.text}
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onFinish}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              (e.target as HTMLTextAreaElement).blur();
              return;
            }
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
              const k = e.key.toLowerCase();
              if (k === "b" || k === "i" || k === "u") {
                e.preventDefault();
                onToggle(k === "b" ? "bold" : k === "i" ? "italic" : "underline");
              }
            }
          }}
          className="block resize-none overflow-hidden border-0 bg-indigo-500/5 outline-none"
          style={textStyle}
        />
      ) : (
        <div className="select-none" style={textStyle}>
          {a.text || "\u00A0"}
        </div>
      )}
    </div>
  );
}

function ColorRow({
  label,
  value,
  onChange,
  allowNone,
}: {
  label: string;
  value: string | null | undefined;
  onChange: (v: string | null) => void;
  allowNone?: boolean;
}) {
  const v = value ?? null;
  return (
    <div className="flex flex-col gap-2">
      <span className={labelCls}>{label}</span>
      <div className="flex flex-wrap items-center gap-1.5">
        {allowNone && (
          <button
            type="button"
            onClick={() => onChange(null)}
            title="Tanpa warna"
            aria-label="Tanpa warna"
            className={`relative h-6 w-6 overflow-hidden rounded-full border bg-white ${v === null ? "ring-2 ring-indigo-500 ring-offset-1" : "border-slate-300"}`}
          >
            <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 rotate-45 bg-red-500" />
          </button>
        )}
        {PALETTE.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            className={`h-6 w-6 rounded-full border ${v?.toLowerCase() === c.toLowerCase() ? "ring-2 ring-indigo-500 ring-offset-1" : "border-slate-300"}`}
            style={{ background: c }}
            aria-label={c}
          />
        ))}
        <input
          type="color"
          value={v ?? "#ffffff"}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 w-8 cursor-pointer rounded border border-slate-300 bg-white p-0"
        />
      </div>
    </div>
  );
}

/* ======================================================================
   HALAMAN UTAMA
   ====================================================================== */
export default function PdfEditorPage() {
  /* ---------- dokumen ---------- */
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const sourceRef = useRef<Uint8Array | null>(null);
  const [fileName, setFileName] = useState("");
  const [title, setTitle] = useState("");
  const [pageSizes, setPageSizes] = useState<{ w: number; h: number }[]>([]);
  const [docKey, setDocKey] = useState(0);
  const [meta, setMeta] = useState<DocMeta>(NEW_META);
  const [savedSnap, setSavedSnap] = useState<{ state: DocState; title: string }>({ state: EMPTY, title: "" });

  const { present: doc, canUndo, canRedo, set: setDoc, checkpoint, discardLast, undo, redo, reset } =
    useHistory<DocState>(EMPTY);

  /* ---------- UI ---------- */
  const [pageIndex, setPageIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [tool, setTool] = useState<Tool>("select");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [defaults, setDefaults] = useState<Defaults>(DEFAULT_STYLE);
  const [draft, setDraftState] = useState<Annotation | null>(null);
  const [busy, setBusy] = useState<null | "open" | "save" | "export">(null);
  const [dragOver, setDragOver] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [pageObjs, setPageObjs] = useState<PageObj[]>([]);
  const [objState, setObjState] = useState<"idle" | "loading" | "ready">("idle");

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  /* ---------- refs ---------- */
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef<Annotation | null>(null);
  const renderTaskRef = useRef<ReturnType<typeof renderPageTo> | null>(null);
  const newTextRef = useRef<string | null>(null);
  const lastEdit = useRef<{ id: string; key: string; t: number }>({ id: "", key: "", t: 0 });
  const pageObjsRef = useRef<PageObj[]>([]);
  const objCacheRef = useRef<Map<number, PageObj[]>>(new Map());
  const infoRef = useRef<Map<string, ObjInfo>>(new Map());
  const editingRef = useRef<string | null>(null);
  const editSnap = useRef<{ id: string; json: string } | null>(null);
  type Drag =
    | {
        kind: "move" | "resize";
        id: string;
        handle: string;
        start: { x: number; y: number };
        orig: Annotation;
        moved: boolean;
        wasSelected: boolean;
      }
    | { kind: "create"; tool: DefKey; start: { x: number; y: number }; id: string };
  const dragRef = useRef<Drag | null>(null);

  const size = pageSizes[pageIndex];
  const pw = size?.w ?? 0;
  const ph = size?.h ?? 0;
  const pageDeleted = doc.deleted.includes(pageIndex);
  const remainingPages = pageSizes.length - doc.deleted.length;
  const dirty = doc !== savedSnap.state || title !== savedSnap.title;
  editingRef.current = editingId;

  const setDraft = (a: Annotation | null) => {
    draftRef.current = a;
    setDraftState(a);
  };
  const notify = (type: "ok" | "err", text: string) => setNotice({ type, text });

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  /* peringatan sebelum menutup tab bila ada perubahan */
  useEffect(() => {
    if (!dirty || !pdfDoc) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty, pdfDoc]);

  /* ---------- render halaman aktif ---------- */
  useEffect(() => {
    if (!pdfDoc || !pw) return;
    let dead = false;
    (async () => {
      const prev = renderTaskRef.current;
      prev?.cancel();
      try {
        await prev?.promise;
      } catch {
        /* dibatalkan */
      }
      const page = await pdfDoc.getPage(pageIndex + 1);
      const canvas = canvasRef.current;
      if (dead || !canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vp = page.getViewport({ scale: zoom * dpr });
      const cw = Math.floor(vp.width);
      const chh = Math.floor(vp.height);
      if (canvas.width !== cw || canvas.height !== chh) {
        canvas.width = cw;
        canvas.height = chh;
      }
      const task = renderPageTo(page, canvas, vp);
      renderTaskRef.current = task;
      await task.promise;
    })().catch((e) => {
      if (e?.name !== "RenderingCancelledException") console.error("Render PDF gagal:", e);
    });
    return () => {
      dead = true;
      renderTaskRef.current?.cancel();
    };
  }, [pdfDoc, pageIndex, zoom, pw]);

  /* ---------- deteksi teks / gambar / bentuk asli pada halaman aktif ---------- */
  useEffect(() => {
    if (!pdfDoc) {
      pageObjsRef.current = [];
      setPageObjs([]);
      setObjState("idle");
      return;
    }
    const cached = objCacheRef.current.get(pageIndex);
    if (cached) {
      pageObjsRef.current = cached;
      setPageObjs(cached);
      setObjState("ready");
      return;
    }
    let dead = false;
    pageObjsRef.current = [];
    setPageObjs([]);
    setObjState("loading");
    (async () => {
      const pdfjs = await getPdfjs();
      const page = await pdfDoc.getPage(pageIndex + 1);
      const objs = await detectPageObjects(pdfjs, page, pageIndex);
      if (dead) return;
      objCacheRef.current.set(pageIndex, objs);
      pageObjsRef.current = objs;
      setPageObjs(objs);
      setObjState("ready");
    })().catch((e) => {
      if (dead) return;
      console.error("Deteksi objek PDF gagal:", e);
      setObjState("ready");
    });
    return () => {
      dead = true;
    };
  }, [pdfDoc, pageIndex]);

  /* ---------- buka PDF ---------- */
  const openPdf = useCallback(
    async (
      bytes: Uint8Array,
      name: string,
      opts?: { state?: DocState; title?: string; meta?: DocMeta }
    ) => {
      setBusy("open");
      try {
        const pdfjs = await getPdfjs();
        const loaded = await pdfjs.getDocument({ data: bytes.slice(0) }).promise;
        const sizes: { w: number; h: number }[] = [];
        for (let i = 1; i <= loaded.numPages; i++) {
          const v = (await loaded.getPage(i)).getViewport({ scale: 1 });
          sizes.push({ w: v.width, h: v.height });
        }
        const nextTitle = opts?.title ?? baseName(name);
        const nextState = opts?.state ?? EMPTY;

        const old = pdfRef.current;
        pdfRef.current = loaded;
        sourceRef.current = bytes;
        objCacheRef.current = new Map();
        infoRef.current = new Map();
        pageObjsRef.current = [];
        setPageObjs([]);
        setPdfDoc(loaded);
        void old?.loadingTask.destroy();

        setFileName(name);
        setTitle(nextTitle);
        setPageSizes(sizes);
        setPageIndex(0);
        setSelectedId(null);
        setEditingId(null);
        setTool("select");
        setDraft(null);
        reset(nextState);
        setSavedSnap({ state: nextState, title: nextTitle });
        setMeta(opts?.meta ?? NEW_META);
        setDocKey((k) => k + 1);
        const cw = scrollRef.current?.clientWidth ?? 800;
        setZoom(clamp((cw - 48) / sizes[0].w, 0.5, 1.5));
      } catch (e) {
        const msg =
          (e as { name?: string })?.name === "PasswordException"
            ? "PDF dilindungi password dan belum didukung."
            : "Gagal membuka PDF. File mungkin rusak.";
        notify("err", msg);
      } finally {
        setBusy(null);
      }
    },
    [reset]
  );

  const confirmDiscard = () => !dirty || window.confirm("Perubahan yang belum disimpan akan hilang. Lanjutkan?");

  const handleFile = async (file: File | undefined | null) => {
    if (!file) return;
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return notify("err", "File harus berformat PDF.");
    if (file.size > MAX_FILE_MB * 1024 * 1024) return notify("err", `Ukuran file maksimal ${MAX_FILE_MB} MB.`);
    if (!confirmDiscard()) return;
    await openPdf(new Uint8Array(await file.arrayBuffer()), file.name);
  };

  /* ---------- objek asli: info warna, objek pengganti, materialisasi ---------- */
  const getInfo = (o: PageObj): ObjInfo => {
    const hit = infoRef.current.get(o.key);
    if (hit) return hit;
    const info = sampleObjInfo(canvasRef.current, pw, o);
    infoRef.current.set(o.key, info);
    if (o.kind === "image") {
      const pdf = pdfRef.current;
      const idx = pageIndex;
      if (pdf) {
        void pdf
          .getPage(idx + 1)
          .then((p) => extractPdfImage(p, o))
          .then((url) => {
            if (url) info.dataUrl = url;
          })
          .catch(() => {
            /* pakai crop render sebagai cadangan */
          });
      }
    }
    return info;
  };

  /** forWrite=true → untuk disimpan ke dokumen (gambar wajib punya piksel). */
  const repOf = (o: PageObj, forWrite: boolean): Annotation => {
    const info = getInfo(o);
    let dataUrl = "";
    if (o.kind === "image") {
      if (info.dataUrl) dataUrl = info.dataUrl;
      else if (forWrite) {
        const c = canvasRef.current;
        if (!info.cropUrl && c && pw) info.cropUrl = cropToDataUrl(c, pw, o);
        dataUrl = info.cropUrl ?? "";
      }
    }
    return buildRep(o, info, pageIndex, dataUrl);
  };

  /** Jika id menunjuk objek asli yang belum diedit, tambahkan cover + objek pengganti ke dokumen. */
  const materialize = (s: DocState, id: string): DocState => {
    if (s.annotations.some((a) => a.id === id)) return s;
    if (!id.startsWith("rep:")) return s;
    const key = id.slice(4);
    const o = pageObjsRef.current.find((x) => x.key === key);
    if (!o) return s;
    return { ...s, annotations: [...s.annotations, buildCover(o, getInfo(o), pageIndex), repOf(o, true)] };
  };

  const getAnn = (id: string | null): Annotation | null => {
    if (!id) return null;
    const a = doc.annotations.find((x) => x.id === id);
    if (a) return a;
    if (id.startsWith("rep:")) {
      const o = pageObjs.find((x) => repId(x.key) === id);
      if (o) return repOf(o, false);
    }
    return null;
  };

  const selected = useMemo(() => {
    const a = getAnn(selectedId);
    return a && a.page === pageIndex ? a : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.annotations, selectedId, pageIndex, pageObjs]);

  const matKeys = useMemo(() => {
    const s = new Set<string>();
    doc.annotations.forEach((a) => a.origKey && s.add(a.origKey));
    return s;
  }, [doc.annotations]);

  /** Objek asli yang masih utuh → dirender sebagai hotspot yang bisa diklik. */
  const hotspots = useMemo(
    () =>
      pageDeleted
        ? []
        : pageObjs.filter((o) => !matKeys.has(o.key) && (tool === "select" || (tool === "text" && o.kind === "text"))),
    [pageObjs, matKeys, tool, pageDeleted]
  );

  const selectedMaterialized = !!selected?.origKey && doc.annotations.some((a) => a.origKey === selected.origKey);

  /* ---------- operasi anotasi ---------- */
  const addAnn = (a: Annotation) => setDoc((s) => ({ ...s, annotations: [...s.annotations, a] }));

  const deleteSelected = () => {
    if (!selectedId) return;
    const id = selectedId;
    // objek asli: cover tetap ada → objek lama hilang dari hasil export
    setDoc((s) => {
      const s2 = materialize(s, id);
      return { ...s2, annotations: s2.annotations.filter((a) => a.id !== id) };
    });
    setSelectedId(null);
    setEditingId(null);
  };

  const duplicateSelected = () => {
    if (!selected) return;
    const base = selected.type === "image" && !selected.dataUrl ? (repOf(pageObjs.find((o) => repId(o.key) === selected.id)!, true) as ImageAnn) : selected;
    const copy = { ...moveAnn(base, 14, 14, pw, ph), id: uid(), origKey: undefined } as Annotation;
    addAnn(copy);
    setSelectedId(copy.id);
  };

  const restoreOriginal = () => {
    const key = selected?.origKey;
    if (!key) return;
    setDoc((s) => ({ ...s, annotations: s.annotations.filter((a) => a.origKey !== key) }));
    setSelectedId(null);
    setEditingId(null);
  };

  const beginEdit = (id: string) => {
    if (editingRef.current === id) return;
    const a = getAnn(id);
    if (!a || a.type !== "text") return;
    checkpoint();
    setDoc((s) => materialize(s, id), false);
    editSnap.current = { id, json: JSON.stringify(a) };
    setEditingId(id);
  };

  const finishEdit = (id: string) => {
    setEditingId((cur) => (cur === id ? null : cur));
    const ann = doc.annotations.find((a) => a.id === id);
    const snap = editSnap.current?.id === id ? editSnap.current : null;
    editSnap.current = null;
    if (ann?.type === "text" && !ann.text.trim()) {
      if (newTextRef.current === id) discardLast();
      else setDoc((s) => ({ ...s, annotations: s.annotations.filter((a) => a.id !== id) }), false);
      setSelectedId(null);
    } else if (ann && snap && JSON.stringify(ann) === snap.json) {
      discardLast(); // tidak ada perubahan → batalkan langkah undo kosong (& materialisasi)
    }
    if (newTextRef.current === id) newTextRef.current = null;
  };

  const onPickImage = async (file: File | undefined | null) => {
    if (!file || !pw) return;
    try {
      const { dataUrl, w, h } = await fileToPng(file);
      const width = Math.min(180, pw * 0.4);
      const height = (width * h) / w;
      const a: ImageAnn = {
        id: uid(),
        page: pageIndex,
        type: "image",
        x: (pw - width) / 2,
        y: (ph - height) / 2,
        w: width,
        h: height,
        dataUrl,
      };
      addAnn(a);
      setTool("select");
      setSelectedId(a.id);
    } catch {
      notify("err", "Gambar tidak dapat dibaca.");
    }
  };

  /** Ganti isi gambar yang dipilih (gambar asli PDF maupun gambar sisipan), posisi & lebar dipertahankan. */
  const onReplaceImage = async (file: File | undefined | null) => {
    if (!file || !selected || selected.type !== "image") return;
    const id = selected.id;
    try {
      const { dataUrl, w, h } = await fileToPng(file, 1600);
      setDoc((s) => {
        const s2 = materialize(s, id);
        return {
          ...s2,
          annotations: s2.annotations.map((a) =>
            a.id === id && a.type === "image"
              ? { ...a, dataUrl, h: clamp((a.w * h) / w, 8, Math.max(8, ph - a.y)) }
              : a
          ),
        };
      });
    } catch {
      notify("err", "Gambar tidak dapat dibaca.");
    }
  };

  const toggleDeletePage = (i: number) => {
    const isDeleted = doc.deleted.includes(i);
    if (!isDeleted && pageSizes.length - doc.deleted.length <= 1) {
      return notify("err", "Minimal satu halaman harus tersisa.");
    }
    setDoc((s) => ({ ...s, deleted: isDeleted ? s.deleted.filter((d) => d !== i) : [...s.deleted, i] }));
  };

  const goPage = (i: number) => {
    if (!pageSizes.length) return;
    const n = clamp(i, 0, pageSizes.length - 1);
    if (n === pageIndex) return;
    setPageIndex(n);
    setSelectedId(null);
    setEditingId(null);
    setDraft(null);
    scrollRef.current?.scrollTo({ top: 0 });
  };

  /* ---------- inspector ---------- */
  const activeType: DefKey | "image" | null =
    selected && selected.type !== "cover" ? selected.type : tool !== "select" ? tool : null;
  const propSource: Record<string, unknown> | null =
    activeType && activeType !== "image"
      ? ((selected && selected.type === activeType ? selected : defaults[activeType]) as unknown as Record<string, unknown>)
      : null;

  const setProp = (key: string, value: string | number | boolean | null) => {
    if (!activeType || activeType === "image") return;
    setDefaults((d) => ({ ...d, [activeType]: { ...d[activeType], [key]: value } }));
    if (selected && selected.type === activeType) {
      const id = selected.id;
      const now = Date.now();
      const le = lastEdit.current;
      const coalesce = le.id === id && le.key === key && now - le.t < 1000;
      lastEdit.current = { id, key, t: now };
      setDoc((s) => {
        const s2 = materialize(s, id);
        return {
          ...s2,
          annotations: s2.annotations.map((a) => (a.id === id ? ({ ...a, [key]: value } as Annotation) : a)),
        };
      }, !coalesce);
    }
  };

  const toggleTextStyle = (k: "bold" | "italic" | "underline") => {
    if (selected?.type !== "text") return;
    setProp(k, !selected[k]);
  };

  const nudge = (dx: number, dy: number) => {
    if (!selectedId) return;
    const id = selectedId;
    const now = Date.now();
    const le = lastEdit.current;
    const coalesce = le.id === id && le.key === "nudge" && now - le.t < 700;
    lastEdit.current = { id, key: "nudge", t: now };
    setDoc((s) => {
      const s2 = materialize(s, id);
      return { ...s2, annotations: s2.annotations.map((a) => (a.id === id ? moveAnn(a, dx, dy, pw, ph) : a)) };
    }, !coalesce);
  };

  /* ---------- pointer handling pada overlay halaman ---------- */
  const getPos = (e: { clientX: number; clientY: number }) => {
    const r = overlayRef.current!.getBoundingClientRect();
    return {
      x: clamp(((e.clientX - r.left) / r.width) * pw, 0, pw),
      y: clamp(((e.clientY - r.top) / r.height) * ph, 0, ph),
    };
  };

  const onOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || pageDeleted) return;
    const target = e.target as Element;
    if (target.tagName === "TEXTAREA") return;
    (document.activeElement as HTMLElement | null)?.blur?.();

    const pos = getPos(e);
    const annId = (target.closest("[data-ann]") as HTMLElement | null)?.dataset.ann ?? null;
    const handle = (target.closest("[data-handle]") as HTMLElement | null)?.dataset.handle ?? "";
    const capture = () => overlayRef.current?.setPointerCapture(e.pointerId);

    if (tool === "select") {
      if (!annId) {
        setSelectedId(null);
        setEditingId(null);
        return;
      }
      const ann = getAnn(annId);
      if (!ann) return;
      const wasSelected = selectedId === annId;
      setSelectedId(annId);
      if (editingId && editingId !== annId) setEditingId(null);
      dragRef.current = { kind: handle ? "resize" : "move", id: annId, handle, start: pos, orig: ann, moved: false, wasSelected };
      capture();
      return;
    }

    e.preventDefault();

    if (tool === "text") {
      const existing = annId ? getAnn(annId) : null;
      if (existing?.type === "text") {
        setSelectedId(existing.id);
        beginEdit(existing.id);
        return;
      }
      const d = defaults.text;
      const a: TextAnn = {
        id: uid(),
        page: pageIndex,
        type: "text",
        x: pos.x,
        y: pos.y,
        text: "",
        fontSize: d.fontSize,
        color: d.color,
        font: d.font,
        bold: d.bold,
        italic: d.italic,
        underline: d.underline,
      };
      addAnn(a);
      newTextRef.current = a.id;
      setSelectedId(a.id);
      setEditingId(a.id);
      setTool("select");
      return;
    }

    // alat gambar bentuk / coretan
    setSelectedId(null);
    setEditingId(null);
    const id = uid();
    dragRef.current = { kind: "create", tool, start: pos, id };
    if (tool === "draw") {
      const d = defaults.draw;
      setDraft({ id, page: pageIndex, type: "draw", points: [[pos.x, pos.y]], color: d.color, strokeWidth: d.strokeWidth });
    } else {
      const d = defaults[tool];
      setDraft({
        id,
        page: pageIndex,
        type: tool,
        x: pos.x,
        y: pos.y,
        w: 0,
        h: 0,
        color: d.color,
        strokeWidth: "strokeWidth" in d ? d.strokeWidth : 2,
        fill: tool === "rect" ? defaults.rect.fill : undefined,
      });
    }
    capture();
  };

  const onOverlayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const pos = getPos(e);

    if (d.kind === "create") {
      const cur = draftRef.current;
      if (!cur) return;
      if (cur.type === "draw") {
        const last = cur.points[cur.points.length - 1];
        if (Math.hypot(pos.x - last[0], pos.y - last[1]) < 1.2) return;
        setDraft({ ...cur, points: [...cur.points, [pos.x, pos.y]] });
      } else if (isBox(cur)) {
        setDraft({
          ...cur,
          x: Math.min(d.start.x, pos.x),
          y: Math.min(d.start.y, pos.y),
          w: Math.abs(pos.x - d.start.x),
          h: Math.abs(pos.y - d.start.y),
        });
      }
      return;
    }

    const dx = pos.x - d.start.x;
    const dy = pos.y - d.start.y;
    if (!d.moved) {
      if (Math.hypot(dx, dy) * zoom < 3) return;
      d.moved = true;
      checkpoint(); // satu langkah undo per gestur drag (termasuk materialisasi objek asli)
    }
    const next = d.kind === "move" ? moveAnn(d.orig, dx, dy, pw, ph) : resizeAnn(d.orig, d.handle, dx, dy, pw, ph);
    const id = d.id;
    setDoc((s) => {
      const s2 = materialize(s, id);
      return { ...s2, annotations: s2.annotations.map((a) => (a.id === id ? withGeom(a, next) : a)) };
    }, false);
  };

  const onOverlayPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    try {
      overlayRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* sudah dilepas */
    }
    if (!d) return;
    if (d.kind !== "create") {
      // klik kedua pada teks yang sudah terpilih → masuk mode edit
      if (d.kind === "move" && !d.moved && d.wasSelected && getAnn(d.id)?.type === "text") beginEdit(d.id);
      return;
    }
    const dr = draftRef.current;
    setDraft(null);
    if (!dr) return;
    const ok = dr.type === "draw" ? true : isBox(dr) && dr.w > 3 && dr.h > 3;
    if (ok) addAnn(dr);
  };

  const onOverlayDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (tool !== "select" || pageDeleted) return;
    const id = (e.target as Element).closest("[data-ann]")?.getAttribute("data-ann") ?? null;
    const ann = getAnn(id);
    if (ann?.type === "text") {
      setSelectedId(ann.id);
      beginEdit(ann.id);
    }
  };

  /* ---------- export & simpan ---------- */
  const handleExport = async () => {
    const bytes = sourceRef.current;
    if (!bytes || busy) return;
    setBusy("export");
    try {
      const out = await buildEditedPdf(bytes, doc);
      downloadBlob(toBlob(out), `${safeFileBase(title || baseName(fileName))}-edited.pdf`);
      notify("ok", "PDF berhasil diexport.");
    } catch (e) {
      notify("err", e instanceof Error ? e.message : "Gagal export PDF.");
    } finally {
      setBusy(null);
    }
  };

  const handleSave = async () => {
    const bytes = sourceRef.current;
    const pdf = pdfRef.current;
    if (!bytes || !pdf || busy) return;
    setBusy("save");
    const snapshot = doc;
    try {
      const out = await buildEditedPdf(bytes, snapshot);
      const fd = new FormData();
      fd.append(
        "meta",
        JSON.stringify({
          id: meta.id,
          title: title.trim() || "Tanpa judul",
          fileName,
          fileSize: bytes.length,
          pageCount: pageSizes.length,
          annotations: snapshot.annotations,
          deletedPages: snapshot.deleted,
        })
      );
      if (!meta.id || !meta.hasSource) fd.append("source", toBlob(bytes), fileName || "source.pdf");
      fd.append("output", toBlob(out), "output.pdf");
      if (!meta.hasThumb) {
        const th = await renderFirstPageThumb(pdf);
        if (th) fd.append("thumbnail", th, "thumb.jpg");
      }

      const res = await fetch("/api/pdf_editor/documents", { method: "POST", headers: authHeaders(), body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan dokumen.");

      const d = json.document;
      setMeta({ id: d.id, hasSource: true, hasThumb: !!d.hasThumb, version: d.version, savedAt: d.updatedAt });
      setSavedSnap({ state: snapshot, title });
      notify("ok", `Tersimpan ke riwayat (versi ${d.version}).`);
    } catch (e) {
      notify("err", e instanceof Error ? e.message : "Gagal menyimpan dokumen.");
    } finally {
      setBusy(null);
    }
  };

  /* ---------- riwayat ---------- */
  const loadHistory = async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await fetch("/api/pdf_editor/documents", { headers: authHeaders(), cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat riwayat.");
      setHistoryItems(json.documents ?? []);
    } catch (e) {
      setHistoryError(e instanceof Error ? e.message : "Gagal memuat riwayat.");
    } finally {
      setHistoryLoading(false);
    }
  };

  const openHistory = () => {
    setHistoryOpen(true);
    void loadHistory();
  };

  const openFromHistory = async (id: string) => {
    if (!confirmDiscard()) return;
    setBusy("open");
    try {
      const res = await fetch(`/api/pdf_editor/documents/${id}`, { headers: authHeaders(), cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal membuka dokumen.");
      if (!json.sourceUrl) throw new Error("File sumber tidak ditemukan di bucket.");
      const fileRes = await fetch(json.sourceUrl);
      if (!fileRes.ok) throw new Error("Gagal mengunduh file dari bucket.");
      const bytes = new Uint8Array(await fileRes.arrayBuffer());
      const d = json.document;
      setHistoryOpen(false);
      await openPdf(
        bytes,
        d.fileName,
        {
          title: d.title,
          state: {
            annotations: Array.isArray(d.annotations) ? (d.annotations as Annotation[]) : [],
            deleted: Array.isArray(d.deletedPages) ? (d.deletedPages as number[]) : [],
          },
          meta: { id: d.id, hasSource: true, hasThumb: !!d.hasThumb, version: d.version, savedAt: d.updatedAt },
        }
      );
    } catch (e) {
      notify("err", e instanceof Error ? e.message : "Gagal membuka dokumen.");
      setBusy(null);
    }
  };

  const downloadFromHistory = async (id: string) => {
    try {
      const res = await fetch(`/api/pdf_editor/documents/${id}`, { headers: authHeaders(), cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal mengambil file.");
      if (!json.outputUrl) throw new Error("Hasil edit belum tersedia.");
      window.location.href = json.outputUrl;
    } catch (e) {
      notify("err", e instanceof Error ? e.message : "Gagal mengunduh.");
    }
  };

  const deleteFromHistory = async (item: HistoryItem) => {
    if (!window.confirm(`Hapus "${item.title}" dari riwayat? File di bucket juga akan dihapus.`)) return;
    try {
      const res = await fetch(`/api/pdf_editor/documents/${item.id}`, { method: "DELETE", headers: authHeaders() });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menghapus.");
      setHistoryItems((arr) => arr.filter((x) => x.id !== item.id));
      if (meta.id === item.id) setMeta(NEW_META);
      notify("ok", "Dokumen dihapus dari riwayat.");
    } catch (e) {
      notify("err", e instanceof Error ? e.message : "Gagal menghapus.");
    }
  };

  /* ---------- zoom ---------- */
  const zoomIn = () => setZoom((z) => ZOOM_STEPS.find((s) => s > z + 0.01) ?? z);
  const zoomOut = () => setZoom((z) => [...ZOOM_STEPS].reverse().find((s) => s < z - 0.01) ?? z);
  const fitWidth = () => {
    const cw = scrollRef.current?.clientWidth ?? 0;
    if (pw && cw) setZoom(clamp((cw - 48) / pw, 0.4, 3));
  };

  /* ---------- shortcut keyboard ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "s") {
        e.preventDefault();
        if (pdfRef.current) void handleSave();
        return;
      }
      if (typing) {
        if (e.key === "Escape") t?.blur();
        return;
      }
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && k === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (e.key === "Escape") {
        setTool("select");
        setSelectedId(null);
        return;
      }
      if (!selectedId) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        deleteSelected();
      } else if (e.key === "Enter" && selected?.type === "text") {
        e.preventDefault();
        beginEdit(selected.id);
      } else if (e.key.startsWith("Arrow") && selected && selected.type !== "cover") {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        nudge(e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0, e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  /* ---------- data render ---------- */
  const visibleAnns = useMemo(() => {
    const list = doc.annotations.filter((a) => a.page === pageIndex);
    if (draft && draft.page === pageIndex) list.push(draft);
    return list.sort((a, b) => LAYER[a.type] - LAYER[b.type]);
  }, [doc.annotations, draft, pageIndex]);

  const drawAnns = visibleAnns.filter((a): a is DrawAnn => a.type === "draw");
  const underDraw = visibleAnns.filter((a): a is BoxAnn | ImageAnn => LAYER[a.type] < LAYER.draw);
  const textAnns = visibleAnns.filter((a): a is TextAnn => a.type === "text");

  const countByPage = useMemo(() => {
    const m = new Map<number, number>();
    doc.annotations.forEach((a) => a.type !== "cover" && m.set(a.page, (m.get(a.page) ?? 0) + 1));
    return m;
  }, [doc.annotations]);

  const cursor = tool === "select" ? "default" : tool === "text" ? "text" : "crosshair";
  const hasTextObjs = pageObjs.some((o) => o.kind === "text");

  /* ---------- inspector (dipakai di panel kanan & strip mobile) ---------- */
  const inspector = (
    <div className="flex flex-col gap-4 p-4 text-xs">
      <div>
        <p className={labelCls}>Properti</p>
        <p className="mt-1 text-sm font-extrabold text-slate-800">{activeType ? TYPE_LABEL[activeType] : "—"}</p>
        {selected?.origKey && (
          <p className="mt-1 inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-700 ring-1 ring-indigo-100">
            Objek asli PDF
          </p>
        )}
        {!activeType && (
          <p className="mt-1 font-medium leading-relaxed text-slate-500">
            Klik teks, gambar, atau bentuk pada halaman untuk memilihnya. Klik teks sekali lagi (atau klik 2×) untuk mengedit
            isinya, seret untuk memindah.
          </p>
        )}
      </div>

      {activeType === "text" && propSource && (
        <>
          <div className="grid grid-cols-[1fr_72px] items-end gap-2">
            <label className="flex flex-col gap-1">
              <span className={labelCls}>Font</span>
              <select className={fieldCls} value={String(propSource.font)} onChange={(e) => setProp("font", e.target.value)}>
                {FONTS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className={labelCls}>Ukuran</span>
              <input
                type="number"
                min={6}
                max={120}
                step={0.5}
                className={fieldCls}
                value={Number(propSource.fontSize)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) setProp("fontSize", clamp(v, 6, 120));
                }}
              />
            </label>
          </div>
          <div className="flex gap-1.5">
            {(
              [
                ["bold", Bold, "Tebal (Ctrl+B)"],
                ["italic", Italic, "Miring (Ctrl+I)"],
                ["underline", Underline, "Garis bawah (Ctrl+U)"],
              ] as const
            ).map(([key, Icon, tip]) => (
              <button
                key={key}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setProp(key, !propSource[key])}
                className={`rounded-lg border p-2 ${propSource[key] ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"}`}
                title={tip}
                aria-label={tip}
              >
                <Icon className="h-4 w-4" />
              </button>
            ))}
          </div>
        </>
      )}

      {propSource && "color" in propSource && (
        <ColorRow
          label={activeType === "rect" ? "Warna garis" : "Warna"}
          value={String(propSource.color)}
          onChange={(v) => v && setProp("color", v)}
        />
      )}

      {activeType === "rect" && propSource && (
        <ColorRow
          label="Warna isi"
          value={(propSource.fill as string | null | undefined) ?? null}
          allowNone
          onChange={(v) => setProp("fill", v)}
        />
      )}

      {(activeType === "rect" || activeType === "draw") && propSource && (
        <label className="flex flex-col gap-1">
          <span className={labelCls}>Ketebalan garis · {Number(propSource.strokeWidth)} pt</span>
          <input
            type="range"
            min={activeType === "rect" ? 0 : 1}
            max={12}
            step={0.5}
            value={Number(propSource.strokeWidth)}
            onChange={(e) => setProp("strokeWidth", Number(e.target.value))}
            className="accent-indigo-600"
          />
        </label>
      )}

      {selected && selected.type !== "cover" && (
        <div className="flex flex-wrap gap-2">
          {selected.type === "text" && (
            <button type="button" className={btnGhost} onClick={() => beginEdit(selected.id)}>
              <Type className="h-3.5 w-3.5" /> Edit teks
            </button>
          )}
          {selected.type === "image" && (
            <button type="button" className={btnGhost} onClick={() => replaceInputRef.current?.click()}>
              <RefreshCw className="h-3.5 w-3.5" /> Ganti gambar
            </button>
          )}
          <button type="button" className={btnGhost} onClick={duplicateSelected}>
            <Copy className="h-3.5 w-3.5" /> Duplikat
          </button>
          {selectedMaterialized && (
            <button type="button" className={btnGhost} onClick={restoreOriginal} title="Batalkan semua edit pada objek asli ini">
              <RotateCcw className="h-3.5 w-3.5" /> Kembalikan asli
            </button>
          )}
          <button
            type="button"
            className={`${btnBase} border border-red-200 bg-red-50 text-red-600 hover:bg-red-100`}
            onClick={deleteSelected}
          >
            <Trash2 className="h-3.5 w-3.5" /> Hapus
          </button>
        </div>
      )}

      <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 font-medium leading-relaxed text-slate-500">
        <p className={`${labelCls} mb-1`}>Pintasan</p>
        <p>Ctrl+S simpan · Ctrl+Z undo · Ctrl+Shift+Z redo</p>
        <p>Del hapus · Enter edit teks · ←↑↓→ geser (Shift = 10×) · Esc batal</p>
        <p>Saat mengedit teks: Ctrl+B / I / U</p>
      </div>
    </div>
  );

  /* ======================================================================
     RENDER
     ====================================================================== */
  return (
    <div
      className="relative flex h-[calc(100vh-4rem)] flex-col bg-slate-50"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        void handleFile(e.dataTransfer.files?.[0]);
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: EDITOR_CSS }} />
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          void onPickImage(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          void onReplaceImage(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {/* ---------- TOOLBAR ---------- */}
      <div className="z-20 border-b border-slate-200 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 md:px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 ring-1 ring-indigo-100">
              <FileText className="h-4 w-4 text-indigo-600" />
            </div>
            {pdfDoc ? (
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                placeholder="Judul dokumen"
                className="min-w-0 max-w-xs flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-extrabold text-slate-800 hover:border-slate-200 focus:border-indigo-400 focus:bg-white focus:outline-none"
              />
            ) : (
              <h1 className="text-sm font-extrabold text-slate-800">PDF Editor</h1>
            )}
            {pdfDoc && (
              <span
                className={`hidden shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider sm:inline-block ${
                  dirty
                    ? "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
                    : meta.id
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {dirty ? "Belum disimpan" : meta.id ? `Tersimpan · v${meta.version}` : "Belum pernah disimpan"}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnGhost} onClick={() => fileInputRef.current?.click()} disabled={busy === "open"}>
              <Upload className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Buka PDF</span>
            </button>
            <button type="button" className={btnGhost} onClick={openHistory}>
              <History className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Riwayat</span>
            </button>
            <button type="button" className={btnGhost} onClick={handleSave} disabled={!pdfDoc || !!busy} title="Ctrl+S">
              {busy === "save" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Simpan
            </button>
            <button type="button" className={btnPrimary} onClick={handleExport} disabled={!pdfDoc || !!busy}>
              {busy === "export" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Export PDF
            </button>
          </div>
        </div>

        {pdfDoc && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 px-3 py-2 md:px-4">
            {/* alat */}
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
              {TOOLS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTool(id);
                    if (id !== "select") setSelectedId(null);
                  }}
                  disabled={pageDeleted}
                  title={label}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors disabled:opacity-40 ${
                    tool === id ? "bg-white text-indigo-700 shadow-sm ring-1 ring-indigo-100" : "text-slate-500 hover:text-indigo-600"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="hidden md:inline">{label}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                disabled={pageDeleted}
                title="Sisipkan gambar / tanda tangan"
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-slate-500 transition-colors hover:text-indigo-600 disabled:opacity-40"
              >
                <ImagePlus className="h-4 w-4" />
                <span className="hidden md:inline">Gambar</span>
              </button>
            </div>

            {/* format teks cepat (mirip toolbar editor invoice) */}
            {selected?.type === "text" && (
              <div className="flex items-center gap-1">
                {(
                  [
                    ["bold", Bold, "Tebal"],
                    ["italic", Italic, "Miring"],
                    ["underline", Underline, "Garis bawah"],
                  ] as const
                ).map(([key, Icon, tip]) => (
                  <button
                    key={key}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => toggleTextStyle(key)}
                    title={tip}
                    aria-label={tip}
                    className={`rounded-lg border p-2 ${selected[key] ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>
            )}

            {/* undo / redo */}
            <div className="flex items-center gap-1">
              <button type="button" className={btnGhost} onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button type="button" className={btnGhost} onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)">
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* zoom */}
            <div className="flex items-center gap-1">
              <button type="button" className={btnGhost} onClick={zoomOut} title="Perkecil">
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="w-12 text-center text-xs font-bold text-slate-600">{Math.round(zoom * 100)}%</span>
              <button type="button" className={btnGhost} onClick={zoomIn} title="Perbesar">
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button type="button" className={btnGhost} onClick={fitWidth} title="Sesuaikan lebar">
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {objState === "loading" && (
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Mendeteksi teks &amp; objek…
              </span>
            )}
            {objState === "ready" && !hasTextObjs && !pageDeleted && (
              <span className="text-[11px] font-semibold text-amber-600" title="Halaman ini kemungkinan hasil scan (gambar). Teks asli tidak bisa diedit, tetapi Anda dapat menambah teks baru.">
                Tidak ada teks asli terdeteksi
              </span>
            )}

            {/* navigasi halaman */}
            <div className="ml-auto flex items-center gap-1">
              <button type="button" className={btnGhost} onClick={() => goPage(pageIndex - 1)} disabled={pageIndex === 0}>
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[72px] text-center text-xs font-bold text-slate-600">
                {pageIndex + 1} / {pageSizes.length}
              </span>
              <button
                type="button"
                className={btnGhost}
                onClick={() => goPage(pageIndex + 1)}
                disabled={pageIndex >= pageSizes.length - 1}
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                className={`${btnBase} border ${pageDeleted ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-600"} hover:opacity-80`}
                onClick={() => toggleDeletePage(pageIndex)}
                title={pageDeleted ? "Pulihkan halaman" : "Hapus halaman ini dari hasil export"}
              >
                {pageDeleted ? <RotateCcw className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                <span className="hidden lg:inline">{pageDeleted ? "Pulihkan" : "Hapus hal."}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ---------- BODY ---------- */}
      <div className="flex min-h-0 flex-1">
        {/* thumbnail */}
        {pdfDoc && (
          <aside className="custom-scrollbar hidden w-40 shrink-0 flex-col gap-3 overflow-y-auto border-r border-slate-200 bg-white p-3 md:flex">
            {pageSizes.map((s, i) => {
              const isDel = doc.deleted.includes(i);
              const count = countByPage.get(i) ?? 0;
              return (
                <div key={`${docKey}-${i}`} className="flex flex-col items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => goPage(i)}
                    className={`relative overflow-hidden rounded-md border-2 transition-all ${
                      i === pageIndex ? "border-indigo-500 shadow-md shadow-indigo-100" : "border-slate-200 hover:border-indigo-300"
                    } ${isDel ? "opacity-40" : ""}`}
                  >
                    <PageThumb pdf={pdfDoc} index={i} w={s.w} h={s.h} />
                    {isDel && (
                      <span className="absolute inset-0 flex items-center justify-center bg-white/60 text-[10px] font-bold uppercase text-red-600">
                        Dihapus
                      </span>
                    )}
                  </button>
                  <div className="flex w-full items-center justify-between px-1 text-[10px] font-bold text-slate-500">
                    <span className={i === pageIndex ? "text-indigo-600" : ""}>
                      {i + 1}
                      {count > 0 && <span className="ml-1 rounded-full bg-indigo-100 px-1.5 py-0.5 text-indigo-700">{count}</span>}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleDeletePage(i)}
                      className={isDel ? "text-emerald-600 hover:text-emerald-700" : "text-slate-400 hover:text-red-600"}
                      title={isDel ? "Pulihkan halaman" : "Hapus halaman"}
                    >
                      {isDel ? <RotateCcw className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
            <p className="pt-1 text-center text-[10px] font-semibold text-slate-400">
              {remainingPages} dari {pageSizes.length} hal. akan diexport
            </p>
          </aside>
        )}

        {/* area halaman */}
        <div className="flex min-w-0 flex-1 flex-col">
          {pdfDoc && <div className="border-b border-slate-200 bg-white lg:hidden">{inspector}</div>}
          <div ref={scrollRef} className="custom-scrollbar relative min-h-0 flex-1 overflow-auto bg-slate-100 dark:bg-[#07120d]">
            {!pdfDoc ? (
              <div className="flex h-full items-center justify-center p-6">
                <div
                  className={`flex w-full max-w-lg flex-col items-center gap-4 rounded-3xl border-2 border-dashed bg-white p-10 text-center shadow-sm transition-colors ${
                    dragOver ? "border-indigo-500 bg-indigo-50" : "border-slate-300"
                  }`}
                >
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-200">
                    {busy === "open" ? <Loader2 className="h-7 w-7 animate-spin text-white" /> : <Upload className="h-7 w-7 text-white" />}
                  </div>
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">Upload PDF untuk diedit</h2>
                    <p className="mt-1 text-sm font-medium text-slate-500">
                      Tarik &amp; lepas file di sini, atau pilih dari komputer Anda (maks {MAX_FILE_MB} MB).
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button type="button" className={btnPrimary} onClick={() => fileInputRef.current?.click()}>
                      <Upload className="h-4 w-4" /> Pilih file PDF
                    </button>
                    <button type="button" className={btnGhost} onClick={openHistory}>
                      <History className="h-4 w-4" /> Buka dari riwayat
                    </button>
                  </div>
                  <p className="text-xs font-medium text-slate-400">
                    Edit teks, gambar &amp; objek asli PDF · tambah teks, highlight, kotak, whiteout, coretan · hapus halaman · export &amp; simpan
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex min-h-full min-w-full">
                <div className="m-auto p-6">
                  <div
                    data-print-surface="true"
                    className="print-surface relative bg-white shadow-xl shadow-slate-300/60 dark:shadow-black/50 ring-1 ring-slate-200 dark:ring-emerald-500/20"
                    style={{ width: pw * zoom, height: ph * zoom }}
                  >
                    <canvas ref={canvasRef} className="absolute left-0 top-0" style={{ width: pw * zoom, height: ph * zoom }} />

                    <div
                      ref={overlayRef}
                      className="absolute inset-0 select-none"
                      style={{ cursor, touchAction: tool === "select" ? "auto" : "none" }}
                      onPointerDown={onOverlayPointerDown}
                      onPointerMove={onOverlayPointerMove}
                      onPointerUp={onOverlayPointerUp}
                      onPointerCancel={onOverlayPointerUp}
                      onDoubleClick={onOverlayDoubleClick}
                    >
                      {/* hotspot objek asli yang belum diedit */}
                      {hotspots.map((o) => {
                        const id = repId(o.key);
                        const isSel = selectedId === id;
                        const bw = Math.max(o.w * zoom, 10);
                        const bh = Math.max(o.h * zoom, 10);
                        return (
                          <div
                            key={o.key}
                            data-ann={id}
                            className={`pe-hot pe-hot-${o.kind} ${isSel ? "pe-hot-sel" : ""}`}
                            style={{
                              left: o.x * zoom - (bw - o.w * zoom) / 2,
                              top: o.y * zoom - (bh - o.h * zoom) / 2,
                              width: bw,
                              height: bh,
                              cursor: tool === "text" ? "text" : o.kind === "text" ? "text" : "move",
                            }}
                          >
                            {isSel && o.kind !== "text" && <Handles />}
                          </div>
                        );
                      })}

                      {underDraw.map((a) => (
                        <BoxView key={a.id} a={a} zoom={zoom} selected={a.id === selectedId} />
                      ))}

                      <svg
                        className="pointer-events-none absolute inset-0"
                        width={pw * zoom}
                        height={ph * zoom}
                        viewBox={`0 0 ${pw} ${ph}`}
                        style={{ overflow: "visible" }}
                      >
                        {drawAnns.map((a) => {
                          const d = pathD(a.points);
                          const xs = a.points.map((p) => p[0]);
                          const ys = a.points.map((p) => p[1]);
                          const pad = a.strokeWidth / 2 + 3;
                          return (
                            <g key={a.id}>
                              <path d={d} fill="none" stroke={a.color} strokeWidth={a.strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
                              <path
                                data-ann={a.id}
                                d={d}
                                fill="none"
                                stroke="transparent"
                                strokeWidth={Math.max(a.strokeWidth, 10 / zoom)}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                style={{ pointerEvents: tool === "select" ? "stroke" : "none", cursor: "move" }}
                              />
                              {a.id === selectedId && (
                                <rect
                                  x={Math.min(...xs) - pad}
                                  y={Math.min(...ys) - pad}
                                  width={Math.max(...xs) - Math.min(...xs) + pad * 2}
                                  height={Math.max(...ys) - Math.min(...ys) + pad * 2}
                                  fill="none"
                                  stroke="#6366f1"
                                  strokeWidth={1.5 / zoom}
                                  strokeDasharray={`${4 / zoom} ${3 / zoom}`}
                                />
                              )}
                            </g>
                          );
                        })}
                      </svg>

                      {textAnns.map((a) => (
                        <TextView
                          key={a.id}
                          a={a}
                          zoom={zoom}
                          selected={a.id === selectedId}
                          editing={a.id === editingId}
                          onChange={(v) =>
                            setDoc(
                              (s) => ({
                                ...s,
                                annotations: s.annotations.map((x) => (x.id === a.id ? ({ ...x, text: v } as Annotation) : x)),
                              }),
                              false
                            )
                          }
                          onFinish={() => finishEdit(a.id)}
                          onToggle={toggleTextStyle}
                        />
                      ))}
                    </div>

                    {pageDeleted && (
                      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white/80 backdrop-blur-[1px]">
                        <p className="rounded-full bg-red-50 px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-red-600 ring-1 ring-red-200">
                          Halaman ini tidak ikut diexport
                        </p>
                        <button type="button" className={btnGhost} onClick={() => toggleDeletePage(pageIndex)}>
                          <RotateCcw className="h-3.5 w-3.5" /> Pulihkan halaman
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {busy === "open" && pdfDoc && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/60 backdrop-blur-sm">
                <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
              </div>
            )}
          </div>
        </div>

        {/* inspector desktop */}
        {pdfDoc && (
          <aside className="custom-scrollbar hidden w-64 shrink-0 overflow-y-auto border-l border-slate-200 bg-white lg:block">
            {inspector}
          </aside>
        )}
      </div>

      {/* overlay drag & drop */}
      {dragOver && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-indigo-600/10 backdrop-blur-[2px]">
          <div className="rounded-2xl border-2 border-dashed border-indigo-500 bg-white px-8 py-6 text-sm font-bold text-indigo-700 shadow-xl">
            Lepas file PDF di sini
          </div>
        </div>
      )}

      {/* ---------- PANEL RIWAYAT ---------- */}
      {historyOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setHistoryOpen(false)} />
          <div className="relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <p className={labelCls}>Tersimpan di Supabase</p>
                <h2 className="text-base font-extrabold text-slate-900">Riwayat PDF</h2>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="rounded-lg bg-slate-100 p-2 text-slate-500 hover:text-slate-800"
                aria-label="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="custom-scrollbar flex-1 space-y-3 overflow-y-auto p-4">
              {historyLoading && (
                <div className="flex items-center justify-center gap-2 py-10 text-sm font-semibold text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" /> Memuat…
                </div>
              )}
              {historyError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-600">
                  <AlertCircle className="h-4 w-4 shrink-0" /> {historyError}
                </div>
              )}
              {!historyLoading && !historyError && historyItems.length === 0 && (
                <p className="py-10 text-center text-sm font-medium text-slate-400">Belum ada dokumen yang disimpan.</p>
              )}
              {historyItems.map((it) => (
                <div
                  key={it.id}
                  className={`flex gap-3 rounded-2xl border p-3 ${meta.id === it.id ? "border-indigo-300 bg-indigo-50/50" : "border-slate-200 bg-white"}`}
                >
                  <div className="flex h-24 w-[68px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                    {it.thumbUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={it.thumbUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <FileText className="h-6 w-6 text-slate-300" />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <p className="truncate text-sm font-extrabold text-slate-800">{it.title}</p>
                    <p className="truncate text-[11px] font-medium text-slate-500">{it.fileName}</p>
                    <p className="mt-0.5 text-[11px] font-medium text-slate-400">
                      {it.pageCount} hal. · {fmtBytes(it.fileSize)} · v{it.version}
                    </p>
                    <p className="text-[11px] font-medium text-slate-400">{fmtDate(it.updatedAt)}</p>
                    <div className="mt-auto flex flex-wrap gap-1.5 pt-2">
                      <button
                        type="button"
                        className={`${btnBase} bg-indigo-600 !px-2.5 !py-1.5 text-white hover:bg-indigo-700`}
                        onClick={() => openFromHistory(it.id)}
                        disabled={busy === "open"}
                      >
                        Buka
                      </button>
                      <button type="button" className={`${btnGhost} !px-2.5 !py-1.5`} onClick={() => downloadFromHistory(it.id)}>
                        <Download className="h-3 w-3" /> Unduh
                      </button>
                      <button
                        type="button"
                        className={`${btnBase} border border-red-200 bg-red-50 !px-2.5 !py-1.5 text-red-600 hover:bg-red-100`}
                        onClick={() => deleteFromHistory(it)}
                        aria-label="Hapus"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ---------- NOTIFIKASI ---------- */}
      {notice && (
        <div
          className={`fixed left-1/2 top-20 z-[60] flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold shadow-lg ${
            notice.type === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-600"
          }`}
        >
          {notice.type === "ok" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
          {notice.text}
        </div>
      )}
    </div>
  );
}