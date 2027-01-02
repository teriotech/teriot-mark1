"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Theme = "light" | "dark";
type Level = "KRITIS" | "WASPADA" | "NORMAL";
type Tone = "bad" | "good" | "warn" | "info" | "plain";
type Tn = "ok" | "wn" | "ng" | "na" | "in";

interface AiChip {
  label: string;
  value: string;
  tone: Tone;
}

interface AiState {
  open: boolean;
  loading: boolean;
  text: string;
  source: "ai" | "fallback" | null;
  note: string;
  stamp: string;
  level: Level;
  chips: AiChip[];
}

interface AiPayload {
  content: string;
  local: string;
  level: Level;
  chips: AiChip[];
}

interface AiConfig {
  model: string;
  title: string;
  prompt: string;
  headings: string[];
  components: string[];
  loadSteps: string[];
}

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface GuideStep {
  target: string;
  title: string;
  body: string;
}

const THEME_KEY = "ui-theme";
const AI_INITIAL: AiState = { open: false, loading: false, text: "", source: null, note: "", stamp: "", level: "NORMAL", chips: [] };

const GUIDE_STEPS: GuideStep[] = [
  { target: "ai-open", title: "Buka AI Summary", body: "Klik tombol AI Summary untuk membuat ringkasan kondisi terbaru dari data dashboard." },
  { target: "ai-body", title: "Baca ringkasannya", body: "Baca ringkasan eksekutif, sorotan data, risiko prioritas dan rekomendasi. Scroll jika isinya panjang." },
  { target: "ai-close", title: "Tutup jendela", body: "Klik tombol Close untuk kembali ke dashboard. Panduan ini bisa dibuka lagi lewat tombol Guide." },
];

const UI_CSS = `
.ui-root{--canvas:#f8fafc;--surface:#ffffff;--surface-solid:#ffffff;--surface-2:#f8fafc;--surface-3:#f1f5f9;--bd:#e2e8f0;--bd-2:#cbd5e1;--dv:#f1f5f9;--tx:#1e293b;--tx-2:#475569;--tx-3:#64748b;--tx-4:#94a3b8;--pri:#2563eb;--pri-h:#1d4ed8;--pri-on:#ffffff;--pri-soft:#eff6ff;--pri-bd:#bfdbfe;--pri-tx:#1d4ed8;--strong:#334155;--ok-bg:#ecfdf5;--ok-tx:#047857;--ok-bd:#a7f3d0;--ok:#10b981;--wn-bg:#fffbeb;--wn-tx:#b45309;--wn-bd:#fde68a;--wn:#fbbf24;--ng-bg:#fff1f2;--ng-tx:#be123c;--ng-bd:#fecdd3;--ng:#f43f5e;--na-bg:#f8fafc;--na-tx:#64748b;--na-bd:#e2e8f0;--na:#94a3b8;--in-bg:#eff6ff;--in-tx:#1d4ed8;--in-bd:#bfdbfe;--in:#3b82f6;--overlay:rgba(2,6,23,.7);--shadow:0 1px 2px rgba(15,23,42,.06);--shadow-pop:0 20px 50px -12px rgba(15,23,42,.35);--sb:#cbd5e1;--grid:transparent;color-scheme:light}
.ui-root[data-theme="dark"]{--canvas:#060912;--surface:rgba(12,18,34,.86);--surface-solid:#0b1220;--surface-2:rgba(18,28,52,.78);--surface-3:rgba(30,44,78,.6);--bd:rgba(56,189,248,.16);--bd-2:rgba(56,189,248,.32);--dv:rgba(148,163,184,.1);--tx:#e6edf7;--tx-2:#b4c0d4;--tx-3:#8a9ab3;--tx-4:#61718c;--pri:#22d3ee;--pri-h:#67e8f9;--pri-on:#04121c;--pri-soft:rgba(34,211,238,.1);--pri-bd:rgba(34,211,238,.38);--pri-tx:#67e8f9;--strong:#155e75;--ok-bg:rgba(16,185,129,.12);--ok-tx:#6ee7b7;--ok-bd:rgba(16,185,129,.35);--ok:#34d399;--wn-bg:rgba(245,158,11,.12);--wn-tx:#fcd34d;--wn-bd:rgba(245,158,11,.35);--wn:#fbbf24;--ng-bg:rgba(244,63,94,.12);--ng-tx:#fda4af;--ng-bd:rgba(244,63,94,.4);--ng:#fb7185;--na-bg:rgba(148,163,184,.08);--na-tx:#94a3b8;--na-bd:rgba(148,163,184,.22);--na:#64748b;--in-bg:rgba(99,102,241,.14);--in-tx:#a5b4fc;--in-bd:rgba(129,140,248,.4);--in:#818cf8;--overlay:rgba(2,6,16,.78);--shadow:0 0 0 1px rgba(34,211,238,.04),0 10px 30px -14px rgba(34,211,238,.28);--shadow-pop:0 0 0 1px rgba(34,211,238,.28),0 24px 70px -10px rgba(34,211,238,.35);--sb:rgba(56,189,248,.35);--grid:rgba(56,189,248,.05);color-scheme:dark}
.ui-root[data-theme="dark"]{background-image:radial-gradient(900px 420px at 88% -10%,rgba(124,58,237,.2),transparent 60%),radial-gradient(800px 420px at -5% 0%,rgba(34,211,238,.14),transparent 60%),linear-gradient(var(--grid) 1px,transparent 1px),linear-gradient(90deg,var(--grid) 1px,transparent 1px);background-size:auto,auto,30px 30px,30px 30px}
.ui-card{position:relative;box-shadow:var(--shadow)}
.ui-root[data-theme="dark"] .ui-card{backdrop-filter:blur(8px)}
.ui-root[data-theme="dark"] .ui-card::before{content:"";position:absolute;top:0;left:14px;right:14px;height:1px;pointer-events:none;background:linear-gradient(90deg,transparent,rgba(34,211,238,.7),rgba(167,139,250,.6),transparent)}
.ui-pop{box-shadow:var(--shadow-pop)}
.ui-cta{background-image:linear-gradient(90deg,#2563eb,#6366f1)}
.ui-root[data-theme="dark"] .ui-cta{background-image:linear-gradient(90deg,#0891b2,#7c3aed);box-shadow:0 0 20px -2px rgba(34,211,238,.55)}
.ui-root[data-theme="dark"] .ui-glow{text-shadow:0 0 14px rgba(34,211,238,.45)}
.custom-scrollbar{scrollbar-width:thin;scrollbar-color:var(--sb) transparent}
.custom-scrollbar::-webkit-scrollbar{width:6px;height:6px}
.custom-scrollbar::-webkit-scrollbar-thumb{background:var(--sb);border-radius:9999px}
.custom-scrollbar::-webkit-scrollbar-track{background:transparent}
@keyframes ui-slide{0%{transform:translateX(-100%)}100%{transform:translateX(400%)}}
@media (prefers-reduced-motion:reduce){.ui-root *{animation-duration:.01ms!important;animation-iteration-count:1!important}}
`;

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");
const limit = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function readStore(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStore(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    return;
  }
}

const BADGE: Record<Tn, string> = {
  ok: "border-[color:var(--ok-bd)] bg-[color:var(--ok-bg)] text-[color:var(--ok-tx)]",
  wn: "border-[color:var(--wn-bd)] bg-[color:var(--wn-bg)] text-[color:var(--wn-tx)]",
  ng: "border-[color:var(--ng-bd)] bg-[color:var(--ng-bg)] text-[color:var(--ng-tx)]",
  na: "border-[color:var(--na-bd)] bg-[color:var(--na-bg)] text-[color:var(--na-tx)]",
  in: "border-[color:var(--in-bd)] bg-[color:var(--in-bg)] text-[color:var(--in-tx)]",
};
const DOT: Record<Tn, string> = {
  ok: "bg-[color:var(--ok)]",
  wn: "bg-[color:var(--wn)]",
  ng: "bg-[color:var(--ng)]",
  na: "bg-[color:var(--na)]",
  in: "bg-[color:var(--in)]",
};
const TXT: Record<Tn, string> = {
  ok: "text-[color:var(--ok-tx)]",
  wn: "text-[color:var(--wn-tx)]",
  ng: "text-[color:var(--ng-tx)]",
  na: "text-[color:var(--na-tx)]",
  in: "text-[color:var(--in-tx)]",
};
const SOFT: Record<Tn, string> = {
  ok: "bg-[color:var(--ok-bg)]",
  wn: "bg-[color:var(--wn-bg)]",
  ng: "bg-[color:var(--ng-bg)]",
  na: "bg-[color:var(--na-bg)]",
  in: "bg-[color:var(--in-bg)]",
};
const BAR: Record<Tn, string> = {
  ok: "border-l-[color:var(--ok)]",
  wn: "border-l-[color:var(--wn)]",
  ng: "border-l-[color:var(--ng)]",
  na: "border-l-[color:var(--na)]",
  in: "border-l-[color:var(--in)]",
};
const TONE_TN: Record<Tone, Tn> = { bad: "ng", good: "ok", warn: "wn", info: "in", plain: "na" };
const LEVEL_TN: Record<Level, Tn> = { KRITIS: "ng", WASPADA: "wn", NORMAL: "ok" };

const FOCUS = "focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--pri)]";

const T = {
  card: "rounded-xl border border-[color:var(--bd)] bg-[color:var(--surface)] ui-card",
  cardHead: "flex flex-col gap-2 border-b border-[color:var(--bd)] bg-[color:var(--surface-2)] px-3 py-2 sm:flex-row sm:items-center sm:justify-between",
  cardHeadRow: "flex items-center justify-between gap-2 border-b border-[color:var(--bd)] bg-[color:var(--surface-2)] px-3 py-2",
  cardTitle: "text-xs font-extrabold text-[color:var(--tx)]",
  tile: "rounded-lg border border-[color:var(--bd)] bg-[color:var(--surface)] px-2.5 py-1.5 ui-card",
  inner: "rounded-lg border border-[color:var(--bd)] bg-[color:var(--surface-2)] p-2.5",
  labelBase: "text-[9px] font-extrabold uppercase tracking-wide",
  label: "text-[9px] font-extrabold uppercase tracking-wide text-[color:var(--tx-3)]",
  micro: "text-[8px] font-extrabold uppercase tracking-wider text-[color:var(--tx-4)]",
  body: "text-[11px] text-[color:var(--tx-2)]",
  meta: "text-[10px] text-[color:var(--tx-3)]",
  hint: "text-[10px] font-medium text-[color:var(--tx-4)]",
  th: "whitespace-nowrap border-b border-[color:var(--bd)] px-2.5 py-2.5 text-[10px] font-extrabold uppercase tracking-wide",
  td: "whitespace-nowrap px-2.5 py-2",
  chip: "inline-flex items-center gap-0.5 rounded border px-1 py-px text-[8px] font-extrabold leading-none",
  pill: "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[9px] font-extrabold",
  empty: "px-4 py-10 text-center text-xs font-medium text-[color:var(--tx-4)]",
};

const btnBase = `inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 sm:px-3 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS}`;
const btnGhost = `${btnBase} border-[color:var(--bd-2)] bg-[color:var(--surface)] text-[color:var(--tx-2)] hover:bg-[color:var(--surface-3)]`;
const btnStrong = `${btnBase} border-[color:var(--strong)] bg-[color:var(--strong)] text-white shadow-sm hover:brightness-110`;
const btnSoft = `${btnBase} border-[color:var(--pri-bd)] bg-[color:var(--pri-soft)] text-[color:var(--pri-tx)] hover:brightness-95`;
const btnPrimarySm = `inline-flex h-7 shrink-0 items-center justify-center whitespace-nowrap rounded-md bg-[color:var(--pri)] px-3 text-[11px] font-bold text-[color:var(--pri-on)] transition hover:bg-[color:var(--pri-h)] disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS}`;
const btnMicro = `shrink-0 whitespace-nowrap rounded border border-[color:var(--bd-2)] bg-[color:var(--surface)] px-2 py-1 text-[10px] font-bold text-[color:var(--tx-2)] transition hover:bg-[color:var(--surface-3)] disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS}`;
const segWrap = "inline-flex max-w-full items-center overflow-x-auto rounded-lg bg-[color:var(--surface-3)] p-0.5 custom-scrollbar";
const segBtn = (on: boolean) =>
  cx(
    "inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2.5 sm:px-3 text-[11px] font-bold transition",
    FOCUS,
    on ? "bg-[color:var(--surface-solid)] text-[color:var(--tx)] shadow-sm ring-1 ring-[color:var(--bd-2)]" : "text-[color:var(--tx-3)] hover:text-[color:var(--tx)]"
  );

function useTheme() {
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => {
    const saved = readStore("theme") ?? readStore(THEME_KEY);
    if (saved === "dark" || saved === "light") setTheme(saved);
    else setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
    const onThemeEvent = (e: Event) => {
      const next = (e as CustomEvent<{ theme?: Theme }>).detail?.theme;
      if (next === "dark" || next === "light") setTheme(next);
    };
    const onStorage = (e: StorageEvent) => {
      if ((e.key === "theme" || e.key === THEME_KEY) && (e.newValue === "dark" || e.newValue === "light")) setTheme(e.newValue);
    };
    window.addEventListener("themechange", onThemeEvent);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("themechange", onThemeEvent);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === "light" ? "dark" : "light";
      writeStore(THEME_KEY, next);
      writeStore("theme", next);
      window.dispatchEvent(new CustomEvent("themechange", { detail: { theme: next } }));
      return next;
    });
  }, []);
  return { theme, toggle };
}

function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function useGuide(pageKey: string) {
  const storeKey = `ai-guide-done:${pageKey}`;
  const [step, setStep] = useState(-1);
  const stepRef = useRef(-1);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);
  useEffect(() => {
    if (readStore(storeKey) === "1") return;
    const t = setTimeout(() => setStep(0), 600);
    return () => clearTimeout(t);
  }, [storeKey]);
  const finish = useCallback(() => {
    writeStore(storeKey, "1");
    setStep(-1);
  }, [storeKey]);
  const restart = useCallback(() => setStep(0), []);
  const goto = useCallback((n: number) => setStep(n), []);
  const move = useCallback((from: number, to: number) => {
    if (stepRef.current === from) setStep(to);
  }, []);
  const complete = useCallback(
    (min: number) => {
      if (stepRef.current >= min) finish();
    },
    [finish]
  );
  return { step, finish, restart, goto, move, complete };
}

function makePrompt(subject: string, bullets: string[], riskHint: string): string {
  return [
    `Buat AI Summary ${subject} berdasarkan data poin-poin yang tampil di dashboard (lihat KONTEN & TEKS HALAMAN).`,
    "ATURAN: tanpa sapaan, pembuka, atau penutup. Gunakan PERSIS struktur markdown berikut, tiap bullet maksimal 1 baris (±20 kata), angka persis dari data, jangan mengarang.",
    "Beri **bold** pada angka penting, kode/ID, dan kata status (KRITIS, WASPADA, NORMAL, BREAKDOWN, OVERDUE).",
    "",
    "## Ringkasan Eksekutif",
    "(1-2 kalimat: status KRITIS/WASPADA/NORMAL dan alasan utama)",
    "## Sorotan Data",
    ...bullets.map((b) => `• **${b}:** ...`),
    "## Risiko Prioritas",
    `(maks 3 bullet; ${riskHint})`,
    "## Rekomendasi",
    "1. ... 2. ... 3. ... (tiga aksi singkat, sebut ID atau jumlah)",
  ].join("\n");
}

function useAiSummary(cfg: AiConfig, build: (stamp: string) => AiPayload, hooks: { onStart: () => void; onClose: () => void }) {
  const [state, setState] = useState<AiState>(AI_INITIAL);
  const [copied, setCopied] = useState(false);
  const reqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const liveRef = useRef({ cfg, build, hooks });

  useEffect(() => {
    liveRef.current = { cfg, build, hooks };
  });

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const close = useCallback(() => {
    reqRef.current++;
    abortRef.current?.abort();
    setState((p) => ({ ...p, open: false, loading: false }));
    liveRef.current.hooks.onClose();
  }, []);

  const generate = useCallback(async () => {
    const { cfg: c, build: b, hooks: h } = liveRef.current;
    const stamp = new Date().toLocaleTimeString("en-GB");
    const payload = b(stamp);
    const reqId = ++reqRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const timeout = setTimeout(() => controller.abort(), 45000);

    setCopied(false);
    setState({ open: true, loading: true, text: "", source: null, note: "", stamp, level: payload.level, chips: payload.chips });
    h.onStart();

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model: c.model,
          messages: [{ role: "user", content: c.prompt }],
          pageContext: {
            url: window.location.pathname,
            title: document.title || c.title,
            headings: c.headings,
            components: c.components,
            content: payload.content,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (reqId !== reqRef.current) return;
      if (!res.ok || data.error || !data.reply) throw new Error(data.error || `HTTP ${res.status}`);
      setState((p) => ({ ...p, loading: false, text: data.reply as string, source: "ai", note: "Generated by Terra AI (By Teriot Technology)" }));
    } catch (err) {
      if (reqId !== reqRef.current) return;
      const why = err instanceof Error ? err.message : "unknown error";
      setState((p) => ({
        ...p,
        loading: false,
        text: payload.local,
        source: "fallback",
        note: `AI server unavailable (${why}). Menampilkan ringkasan yang dihitung lokal dari data dashboard.`,
      }));
    } finally {
      clearTimeout(timeout);
    }
  }, []);

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(state.text.replace(/\*\*/g, ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      return;
    }
  }, [state.text]);

  return { state, copied, generate, close, copy };
}

const SparkIcon = ({ className = "h-4 w-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8L12 2zM19 14l.9 2.6L22.5 17.5l-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9L19 14zM5 15l.7 2 2 .7-2 .7L5 20.5l-.7-2-2-.7 2-.7L5 15z" />
  </svg>
);

const SunIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);

const MoonIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" />
  </svg>
);

const HelpIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9.5a2.5 2.5 0 115 0c0 1.5-2.5 2-2.5 3.5M12 17h.01" />
  </svg>
);

const CloseIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

function ThemeToggle({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  return (
    <div className={segWrap} role="group" aria-label="Theme">
      {(["light", "dark"] as Theme[]).map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={theme === t}
          onClick={() => {
            if (theme !== t) onToggle();
          }}
          title={t === "light" ? "Light theme" : "Dark theme futuristic"}
          className={segBtn(theme === t)}
        >
          {t === "light" ? <SunIcon /> : <MoonIcon />}
          <span className="hidden xs:inline sm:inline">{t === "light" ? "Light" : "Dark"}</span>
        </button>
      ))}
    </div>
  );
}

function HeaderActions({ theme, onTheme, onGuide, onAi }: { theme: Theme; onTheme: () => void; onGuide: () => void; onAi: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
      <ThemeToggle theme={theme} onToggle={onTheme} />
      <button type="button" onClick={onGuide} className={btnGhost} title="Tampilkan panduan langkah demi langkah">
        <HelpIcon />
        <span>Guide</span>
      </button>
      <button
        type="button"
        data-guide="ai-open"
        onClick={onAi}
        title="Buat ringkasan AI dari data dashboard"
        className={`ui-cta inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[11px] font-bold text-white shadow-md transition hover:brightness-110 sm:px-4 sm:text-xs ${FOCUS}`}
      >
        <SparkIcon className="h-3.5 w-3.5" />
        <span>AI Summary</span>
      </button>
    </div>
  );
}

function Tile({ label, value, tn, hint, delta }: { label: string; value: string; tn: Tn; hint?: string; delta?: { text: string; tn: Tn } }) {
  return (
    <div className={T.tile}>
      <div className="flex items-center justify-between gap-2">
        <div className={cx("flex min-w-0 items-center gap-1.5", T.label)}>
          <span className={cx("h-2 w-2 shrink-0 rounded-full", DOT[tn])} />
          <span className="truncate">{label}</span>
        </div>
        {delta && <span className={cx(T.pill, BADGE[delta.tn])}>{delta.text}</span>}
      </div>
      <div className={cx("mt-0.5 text-base font-black leading-tight tabular-nums sm:text-lg", TXT[tn])}>{value}</div>
      {hint && (
        <div className={cx("truncate", T.meta)} title={hint}>
          {hint}
        </div>
      )}
    </div>
  );
}

function toneOf(t: string): Tone {
  const s = t.toLowerCase();
  if (/(kritis|critical|breakdown|\bdown\b|overdue|terlambat|gagal|abnormal|bahaya|not approved|tidak disetujui|alarm|melewati|melebihi|tinggi|reject|defect)/.test(s)) return "bad";
  if (/(waspada|warning|perhatian|menunggu|pending|idle|maintenance|rendah|menurun|turun|menipis|standby)/.test(s)) return "warn";
  if (/(normal|aman|selesai|terkendali|baik|approved|disetujui|pulih|stabil|sehat|\brun\b|aktif|naik)/.test(s)) return "good";
  if (/\d/.test(s)) return "info";
  return "plain";
}

const AUTO =
  /(\b[A-Z]{2,4}-\d{2,4}\b)|(\bRp\s?\d+(?:[.,]\d+)?(?:\s?(?:M|Jt)\b)?|\b\d+(?:[.,]\d+)?\s?(?:%|°C|mm\/s|jam\b|hours?\b|PM\b|[Tt]asks?\b|items?\b|[Pp]ermit\b|unit\b|mesin\b|kejadian\b|[Tt]ools?\b|pcs\b|kW\b|produk\b)|\b\d+\/\d+\b)|(\b(?:KRITIS|BREAKDOWN|DOWN|OVERDUE|ABNORMAL|WASPADA|NORMAL|IDLE|MAINTENANCE|SELESAI|RENDAH|REJECT)\b)/g;

function Auto({ text }: { text: string }) {
  const out: React.ReactNode[] = [];
  let last = 0;
  Array.from(text.matchAll(AUTO)).forEach((m, i) => {
    const idx = m.index ?? 0;
    if (idx > last) out.push(text.slice(last, idx));
    const tok = m[0];
    if (m[1]) {
      out.push(
        <code key={i} className="rounded border border-[color:var(--bd-2)] bg-[color:var(--surface-3)] px-1 py-px text-[10px] font-extrabold text-[color:var(--tx)]">
          {tok}
        </code>
      );
    } else if (m[2]) {
      out.push(
        <span key={i} className="font-extrabold text-[color:var(--pri-tx)]">
          {tok}
        </span>
      );
    } else {
      out.push(
        <span key={i} className={cx("rounded px-1 py-px font-extrabold", TXT[TONE_TN[toneOf(tok)]], SOFT[TONE_TN[toneOf(tok)]])}>
          {tok}
        </span>
      );
    }
    last = idx + tok.length;
  });
  if (last < text.length) out.push(text.slice(last));
  return (
    <>
      {out.map((n, i) => (
        <React.Fragment key={i}>{n}</React.Fragment>
      ))}
    </>
  );
}

function RichInline({ text }: { text: string }) {
  const clean = text.replace(/\*\*\s*$/, "").replace(/`/g, "");
  const parts = clean.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return (
    <>
      {parts.map((p, i) => {
        if (p.length > 4 && p.startsWith("**") && p.endsWith("**")) {
          const inner = p.slice(2, -2);
          const tn = TONE_TN[toneOf(inner)];
          return (
            <strong key={i} className={cx("rounded px-1 py-px font-extrabold", TXT[tn], SOFT[tn])}>
              {inner}
            </strong>
          );
        }
        return <Auto key={i} text={p.replace(/\*\*/g, "")} />;
      })}
    </>
  );
}

interface AiBlock {
  kind: "p" | "bullet" | "sub" | "num";
  text: string;
  n?: number;
}

interface AiSect {
  title: string | null;
  blocks: AiBlock[];
}

function parseAi(text: string): AiSect[] {
  const sects: AiSect[] = [];
  let cur: AiSect | null = null;
  const ensure = (): AiSect => {
    if (!cur) {
      cur = { title: null, blocks: [] };
      sects.push(cur);
    }
    return cur;
  };
  text
    .replace(/\r/g, "")
    .split("\n")
    .forEach((raw) => {
      if (!raw.trim()) return;
      const h = raw.match(/^\s*#{1,4}\s+(.*)$/);
      if (h) {
        cur = { title: h[1].replace(/\*\*/g, "").replace(/:\s*$/, "").trim(), blocks: [] };
        sects.push(cur);
        return;
      }
      const num = raw.match(/^\s*(?:[•\-*]\s+)?(\d+)[.)]\s+(.*)$/);
      if (num) {
        ensure().blocks.push({ kind: "num", text: num[2], n: Number(num[1]) });
        return;
      }
      const b = raw.match(/^(\s*)[•\-*]\s+(.*)$/);
      if (b) {
        ensure().blocks.push({ kind: b[1].length >= 2 ? "sub" : "bullet", text: b[2] });
        return;
      }
      ensure().blocks.push({ kind: "p", text: raw.trim() });
    });
  return sects;
}

type ThemeKey = "summary" | "data" | "risk" | "action" | "plain";
const SECT_TN: Record<ThemeKey, Tn> = { summary: "in", data: "ok", risk: "ng", action: "wn", plain: "na" };

function themeOf(title: string | null): ThemeKey {
  const t = (title || "").toLowerCase();
  if (/ringkas|eksekutif|summary|status|kesimpulan/.test(t)) return "summary";
  if (/risiko|anomali|masalah|alert|bermasalah|peringatan/.test(t)) return "risk";
  if (/rekomendasi|aksi|tindakan|saran|langkah/.test(t)) return "action";
  if (/sorot|data|highlight|poin|produksi|key/.test(t)) return "data";
  return "plain";
}

function SectIcon({ k }: { k: ThemeKey }) {
  const common = { viewBox: "0 0 24 24", className: "h-3.5 w-3.5 shrink-0", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (k === "summary")
    return (
      <svg {...common} aria-hidden="true">
        <path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3" />
      </svg>
    );
  if (k === "data")
    return (
      <svg {...common} aria-hidden="true">
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </svg>
    );
  if (k === "risk")
    return (
      <svg {...common} aria-hidden="true">
        <path d="M12 3l10 18H2L12 3zM12 10v5M12 18h.01" />
      </svg>
    );
  if (k === "action")
    return (
      <svg {...common} aria-hidden="true">
        <path d="M5 12l5 5L20 7" />
      </svg>
    );
  return (
    <svg {...common} aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function AiRich({ text }: { text: string }) {
  const sects = parseAi(text);
  return (
    <div className="space-y-2.5">
      {sects.map((s, si) => {
        const key = themeOf(s.title);
        const tn = SECT_TN[key];
        return (
          <section key={si} className={cx("rounded-lg border border-l-4 border-[color:var(--bd)] px-3 py-2.5", BAR[tn], SOFT[tn])}>
            {s.title && (
              <h4 className={cx("mb-1.5 flex items-center gap-1.5", T.labelBase, TXT[tn])}>
                <SectIcon k={key} />
                {s.title}
              </h4>
            )}
            <div className="space-y-1.5 text-[11px] leading-relaxed text-[color:var(--tx-2)]">
              {s.blocks.map((b, bi) => {
                if (b.kind === "num") {
                  return (
                    <div key={bi} className="flex items-start gap-2.5">
                      <span className={cx("mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-black text-white", DOT[tn])}>{b.n}</span>
                      <span className="min-w-0 flex-1 break-words">
                        <RichInline text={b.text} />
                      </span>
                    </div>
                  );
                }
                if (b.kind === "sub") {
                  return (
                    <div key={bi} className="ml-4 flex gap-2 text-[10px] sm:ml-5">
                      <span className="shrink-0 text-[color:var(--tx-4)]">–</span>
                      <span className="min-w-0 flex-1 break-words">
                        <RichInline text={b.text} />
                      </span>
                    </div>
                  );
                }
                if (b.kind === "bullet") {
                  const lab = b.text.match(/^\*\*([^*]+?)\s*:\s*\*\*\s*(.*)$/) || b.text.match(/^\*\*([^*]+?)\*\*\s*:\s*(.*)$/);
                  if (lab && lab[2]) {
                    return (
                      <div key={bi} className="flex flex-col sm:flex-row sm:gap-3">
                        <span className={cx("shrink-0 pt-0.5 sm:w-32", T.labelBase, TXT[tn])}>{lab[1]}</span>
                        <span className="min-w-0 flex-1 break-words">
                          <RichInline text={lab[2]} />
                        </span>
                      </div>
                    );
                  }
                  return (
                    <div key={bi} className="flex gap-2">
                      <span className={cx("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", DOT[tn])} />
                      <span className="min-w-0 flex-1 break-words">
                        <RichInline text={b.text} />
                      </span>
                    </div>
                  );
                }
                return (
                  <p key={bi} className="break-words">
                    <RichInline text={b.text} />
                  </p>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function LoadingSteps({ steps }: { steps: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((v) => Math.min(v + 1, steps.length - 1)), 1400);
    return () => clearInterval(t);
  }, [steps.length]);
  return (
    <div className="space-y-4 rounded-xl border border-[color:var(--pri-bd)] bg-[color:var(--surface)] p-3 sm:p-4" aria-live="polite">
      <div className="space-y-2">
        {steps.map((s, idx) => (
          <div key={s} className={cx("flex items-center gap-2 text-[11px] transition-opacity", idx <= i ? "opacity-100" : "opacity-30")}>
            {idx < i ? (
              <span className={cx("flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-black text-white", DOT.ok)}>✓</span>
            ) : idx === i ? (
              <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-[color:var(--pri)] border-t-transparent" />
            ) : (
              <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-[color:var(--bd-2)]" />
            )}
            <span className={idx === i ? "font-bold text-[color:var(--pri-tx)]" : "text-[color:var(--tx-3)]"}>{s}</span>
          </div>
        ))}
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[color:var(--pri-soft)]" role="progressbar" aria-label="Menyusun ringkasan">
        <div className="h-full w-1/4 rounded-full bg-[color:var(--pri)]" style={{ animation: "ui-slide 1.4s ease-in-out infinite" }} />
      </div>
      {[92, 78, 86, 60].map((w, k) => (
        <div key={k} className="h-2.5 animate-pulse rounded bg-[color:var(--surface-3)]" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}

function AiModal({
  ai,
  title,
  subtitle,
  guideOn,
  copied,
  loadSteps,
  onClose,
  onCopy,
  onRegenerate,
}: {
  ai: AiState;
  title: string;
  subtitle: string;
  guideOn: boolean;
  copied: boolean;
  loadSteps: string[];
  onClose: () => void;
  onCopy: () => void;
  onRegenerate: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const ltn = LEVEL_TN[ai.level];

  return (
    <div
      className={cx("fixed inset-0 z-[70] flex justify-center bg-[color:var(--overlay)] p-2 backdrop-blur-sm sm:p-4", guideOn ? "items-start pt-2 sm:pt-4" : "items-center")}
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-title"
        onClick={(e) => e.stopPropagation()}
        className={cx(
          "ui-pop flex w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[color:var(--bd-2)] bg-[color:var(--canvas)]",
          guideOn ? "max-h-[calc(100dvh-13.5rem)] sm:max-h-[calc(100dvh-13rem)]" : "max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)]"
        )}
      >
        <div className="flex items-center gap-2 border-b border-[color:var(--bd)] bg-[color:var(--surface-2)] px-3 py-2 sm:gap-3 sm:px-4 sm:py-2.5">
          <div className="ui-cta flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white shadow-md sm:h-9 sm:w-9">
            <SparkIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 id="ai-title" className="ui-glow truncate text-xs font-black tracking-tight text-[color:var(--tx)] sm:text-sm">
              {title}
            </h3>
            <p className={cx("truncate", T.meta)}>
              {subtitle} · {ai.stamp}
            </p>
          </div>
          <span className={cx("inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-extrabold sm:gap-1.5 sm:px-2.5 sm:py-1 sm:text-[10px]", BADGE[ltn])}>
            <span className={cx("h-1.5 w-1.5 animate-pulse rounded-full sm:h-2 sm:w-2", DOT[ltn])} />
            {ai.level}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            title="Tutup (Esc)"
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[color:var(--bd)] bg-[color:var(--surface)] text-[color:var(--tx-3)] hover:bg-[color:var(--surface-3)] ${FOCUS}`}
          >
            <CloseIcon />
          </button>
        </div>

        <div className="custom-scrollbar flex gap-2 overflow-x-auto border-b border-[color:var(--bd)] bg-[color:var(--surface)] px-3 py-2 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-4 sm:py-2.5">
          {ai.chips.map((c) => (
            <div key={c.label} className="min-w-[100px] shrink-0 rounded-lg border border-[color:var(--bd)] bg-[color:var(--surface-2)] px-2.5 py-1.5 sm:min-w-0">
              <p className={cx("truncate", T.micro)}>{c.label}</p>
              <p className={cx("text-xs font-black tabular-nums sm:text-sm", TXT[TONE_TN[c.tone]])}>{c.value}</p>
            </div>
          ))}
        </div>

        <div data-guide="ai-body" className="custom-scrollbar min-h-[120px] flex-1 overflow-y-auto px-3 py-2.5 sm:min-h-[180px] sm:px-4 sm:py-3">
          {ai.loading ? (
            <LoadingSteps steps={loadSteps} />
          ) : (
            <>
              <AiRich text={ai.text} />
              {ai.source && (
                <p role="status" className={cx("mt-3 rounded-md border px-2.5 py-1.5 text-[10px] font-semibold", BADGE[ai.source === "ai" ? "ok" : "wn"])}>
                  {ai.note}
                </p>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[color:var(--bd)] bg-[color:var(--surface-2)] px-3 py-2 sm:px-4 sm:py-2.5">
          <p className={cx("hidden sm:block", T.hint)}>Ringkasan dibuat dari data dashboard saat ini · tekan Esc untuk menutup</p>
          <div className="ml-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button type="button" onClick={onCopy} disabled={ai.loading || !ai.text} className={btnGhost}>
              {copied ? "Copied" : "Copy"}
            </button>
            <button type="button" onClick={onRegenerate} disabled={ai.loading} className={btnSoft}>
              Regenerate
            </button>
            <button type="button" data-guide="ai-close" onClick={onClose} className={btnStrong}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function GuideLayer({ step, loading, onBack, onNext, onSkip }: { step: number; loading: boolean; onBack: () => void; onNext: () => void; onSkip: () => void }) {
  const cfg = GUIDE_STEPS[step];
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [cardSize, setCardSize] = useState({ w: 288, h: 176 });
  const [vp, setVp] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));

  useEffect(() => {
    const el = document.querySelector<HTMLElement>(`[data-guide="${cfg.target}"]`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
    }
  }, [cfg.target]);

  useEffect(() => {
    const measure = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setVp((p) => (p.w === w && p.h === h ? p : { w, h }));

      if (cardRef.current) {
        const cr = cardRef.current.getBoundingClientRect();
        setCardSize((p) => (Math.abs(p.w - cr.width) < 1 && Math.abs(p.h - cr.height) < 1 ? p : { w: cr.width, h: cr.height }));
      }

      const el = document.querySelector<HTMLElement>(`[data-guide="${cfg.target}"]`);
      if (!el) {
        setRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      setRect((p) => (p && p.top === r.top && p.left === r.left && p.width === r.width && p.height === r.height ? p : { top: r.top, left: r.left, width: r.width, height: r.height }));
    };
    measure();
    const timer = window.setInterval(measure, 180);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [cfg.target]);

  const PAD = 12;
  const GAP = 16;
  const maxW = Math.min(320, Math.max(240, vp.w - PAD * 2));
  const bw = Math.min(cardSize.w || maxW, maxW);
  const bh = cardSize.h || 176;

  let top = Math.max(PAD, vp.h - bh - PAD);
  let left = Math.max(PAD, (vp.w - bw) / 2);
  let arrowX = bw / 2;
  let dir: "up" | "down" | "none" = "none";

  if (rect) {
    const visibleTop = Math.max(0, rect.top);
    const visibleBottom = Math.min(vp.h, rect.top + rect.height);
    const below = visibleBottom + GAP;
    const above = visibleTop - GAP - bh;

    if (below + bh <= vp.h - PAD) {
      top = below;
      dir = "up";
    } else if (above >= PAD) {
      top = above;
      dir = "down";
    } else {
      top = Math.max(PAD, vp.h - bh - PAD);
      dir = "none";
    }

    const targetCenterX = rect.left + rect.width / 2;
    left = limit(targetCenterX - bw / 2, PAD, Math.max(PAD, vp.w - bw - PAD));
    arrowX = limit(targetCenterX - left, 18, bw - 18);
  }

  const last = step === GUIDE_STEPS.length - 1;
  const nextDisabled = step === 1 && loading;
  const nextLabel = last ? "Selesai" : step === 1 && loading ? "Memuat…" : "Lanjut";

  const clampedBox = rect
    ? {
        top: Math.max(4, rect.top - 4),
        left: Math.max(4, rect.left - 4),
        width: Math.min(vp.w - 8, Math.max(12, rect.width + 8)),
        height: Math.min(vp.h - 8, Math.max(12, rect.height + 8)),
        borderRadius: 12,
      }
    : null;

  return (
    <>
      <div
        className="pointer-events-none fixed z-[88]"
        style={clampedBox ? { ...clampedBox, boxShadow: "0 0 0 9999px rgba(2,6,23,0.62)" } : { inset: 0, background: "rgba(2,6,23,0.62)" }}
      />
      {clampedBox && (
        <div
          className="pointer-events-none fixed z-[89] animate-pulse border-2 border-[color:var(--pri)]"
          style={{ ...clampedBox, boxShadow: "0 0 0 4px var(--pri-soft)" }}
        />
      )}
      <div
        ref={cardRef}
        role="dialog"
        aria-live="polite"
        aria-label={`Panduan langkah ${step + 1}`}
        className="ui-pop fixed z-[90] w-[calc(100vw-24px)] max-w-[320px] rounded-xl border border-[color:var(--pri-bd)] bg-[color:var(--surface-solid)] p-3 ring-1 ring-[color:var(--pri-soft)]"
        style={{ top, left }}
      >
        {dir !== "none" && (
          <span className="pointer-events-none absolute" style={{ left: arrowX - 6, top: dir === "up" ? -16 : undefined, bottom: dir === "down" ? -16 : undefined }}>
            <span className="block animate-bounce text-[13px] leading-none text-[color:var(--pri)]">{dir === "up" ? "▲" : "▼"}</span>
          </span>
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full border border-[color:var(--pri-bd)] bg-[color:var(--pri-soft)] px-2 py-0.5 text-[9px] font-extrabold text-[color:var(--pri-tx)]">
            Step {step + 1} / {GUIDE_STEPS.length}
          </span>
          <div className="flex items-center gap-1" aria-hidden="true">
            {GUIDE_STEPS.map((g, i) => (
              <span key={g.target} className={cx("h-1.5 rounded-full transition-all", i === step ? "w-4 bg-[color:var(--pri)]" : "w-1.5 bg-[color:var(--bd-2)]")} />
            ))}
          </div>
        </div>
        <h4 className="mt-2 text-xs font-extrabold text-[color:var(--tx)]">{cfg.title}</h4>
        <p className="mt-1 text-[11px] leading-relaxed text-[color:var(--tx-2)]">{cfg.body}</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={onSkip} className="text-[10px] font-bold text-[color:var(--tx-3)] hover:text-[color:var(--tx)] hover:underline">
            Lewati panduan
          </button>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={onBack} disabled={step !== 2} className={btnMicro}>
              Kembali
            </button>
            <button type="button" onClick={onNext} disabled={nextDisabled} className={btnPrimarySm}>
              {nextLabel}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

interface StockAlert {
  id: string;
  name: string;
  stock: number;
  minStock: number;
  status: "Kritis" | "Rendah";
}

type FinRange = "year" | "quarter" | "month";

const STOCK_ALERTS: StockAlert[] = [
  { id: "PRD-001", name: "Compressor Unit X", stock: 12, minStock: 50, status: "Kritis" },
  { id: "PRD-042", name: "Evaporator Coil", stock: 45, minStock: 100, status: "Rendah" },
  { id: "PRD-088", name: "Thermostat Sensor", stock: 8, minStock: 30, status: "Kritis" },
  { id: "PRD-102", name: "Copper Tube 1/4", stock: 120, minStock: 150, status: "Rendah" },
];

const FIN_RANGES: { key: FinRange; label: string }[] = [
  { key: "year", label: "Tahun Ini" },
  { key: "quarter", label: "Kuartal Ini" },
  { key: "month", label: "Bulan Ini" },
];

const FIN_SERIES: Record<FinRange, { labels: string[]; revenue: number[]; cost: number[] }> = {
  year: {
    labels: ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"],
    revenue: [8.9, 9.4, 10.1, 9.8, 10.6, 11.2, 11.0, 11.9, 12.2, 12.0, 12.62, 14.2],
    cost: [4.4, 4.6, 4.9, 4.7, 5.0, 5.2, 5.1, 5.3, 5.2, 5.1, 4.96, 4.8],
  },
  quarter: { labels: ["Okt", "Nov", "Des"], revenue: [12.0, 12.62, 14.2], cost: [5.1, 4.96, 4.8] },
  month: { labels: ["Minggu 1", "Minggu 2", "Minggu 3", "Minggu 4"], revenue: [3.1, 3.4, 3.7, 4.0], cost: [1.3, 1.2, 1.2, 1.1] },
};

const REVENUE_NOW = 14.2;
const COST_NOW = 4.8;
const OEE_NOW = 89.4;
const INVENTORY_NOW = 8.5;
const fmtM = (n: number) => `Rp ${n.toFixed(1)} M`;
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
const CRITICAL_COUNT = STOCK_ALERTS.filter((s) => s.status === "Kritis").length;
const MGMT_LEVEL: Level = CRITICAL_COUNT >= 3 ? "KRITIS" : CRITICAL_COUNT >= 1 ? "WASPADA" : "NORMAL";
const PROFIT_NOW = REVENUE_NOW - COST_NOW;
const MARGIN_NOW = (PROFIT_NOW / REVENUE_NOW) * 100;

const AI_CFG: AiConfig = {
  model: "glm-5.3-flash",
  title: "Management Overview",
  headings: ["Management Overview", "Total Pendapatan", "Biaya Operasional", "Efisiensi Produksi (OEE)", "Nilai Total Stok Gudang", "Financial Overview", "Stock Alerts"],
  components: ["AI Summary", "Financial Overview chart", "Stock Alerts list", "Buat Purchase Order"],
  loadSteps: ["Membaca data finansial dan inventaris…", "Menganalisis margin, OEE, dan stok kritis…", "Menyusun key point dan rekomendasi…"],
  prompt: makePrompt("kinerja bisnis, finansial, dan inventaris", ["Pendapatan", "Biaya", "Margin", "OEE", "Inventaris", "Stok Kritis"], "sebut ID produk, stok saat ini, dan batas minimum"),
};

function buildMgmtPayload(stamp: string): AiPayload {
  const content = [
    `SNAPSHOT MANAGEMENT OVERVIEW (${stamp})`,
    `STATUS KESELURUHAN: ${MGMT_LEVEL}`,
    `TOTAL PENDAPATAN BULAN INI: ${fmtM(REVENUE_NOW)} (naik 12.5%)`,
    `BIAYA OPERASIONAL: ${fmtM(COST_NOW)} (turun 3.2%)`,
    `LABA KOTOR: ${fmtM(PROFIT_NOW)} | MARGIN ${MARGIN_NOW.toFixed(1)}%`,
    `EFISIENSI PRODUKSI (OEE): ${OEE_NOW}% (naik 1.8%)`,
    `NILAI TOTAL STOK GUDANG: ${fmtM(INVENTORY_NOW)}`,
    `STOCK ALERTS (${STOCK_ALERTS.length} produk, ${CRITICAL_COUNT} kritis):`,
    ...STOCK_ALERTS.map((s) => `- ${s.id} ${s.name} [${s.status.toUpperCase()}] stok ${s.stock} dari minimum ${s.minStock}`),
  ]
    .join("\n")
    .slice(0, 3900);

  const low = STOCK_ALERTS.filter((s) => s.status === "Rendah");
  const crit = STOCK_ALERTS.filter((s) => s.status === "Kritis");
  const local = [
    "## Ringkasan Eksekutif",
    `Bisnis **${MGMT_LEVEL}**: pendapatan **${fmtM(REVENUE_NOW)}** naik **12.5%** dengan margin **${MARGIN_NOW.toFixed(1)}%**, namun **${crit.length} produk** berstatus stok **KRITIS**.`,
    "## Sorotan Data",
    `• **Pendapatan:** **${fmtM(REVENUE_NOW)}** atau naik **12.5%** bulan ini`,
    `• **Biaya:** **${fmtM(COST_NOW)}** atau turun **3.2%**`,
    `• **Margin:** laba kotor **${fmtM(PROFIT_NOW)}** atau **${MARGIN_NOW.toFixed(1)}%**`,
    `• **OEE:** **${OEE_NOW}%** atau naik **1.8%**`,
    `• **Inventaris:** nilai stok gudang **${fmtM(INVENTORY_NOW)}**`,
    `• **Stok Kritis:** **${crit.length}** kritis dan **${low.length}** rendah dari **${STOCK_ALERTS.length} produk**`,
    "## Risiko Prioritas",
    ...crit.map((s) => `• **${s.id}** ${s.name}: stok **${s.stock}** jauh di bawah minimum **${s.minStock}**`),
    "## Rekomendasi",
    `1. Buat purchase order untuk **${crit.map((s) => s.id).join(", ")}** terlebih dahulu`,
    `2. Jadwalkan restock **${low.map((s) => s.id).join(", ")}** sebelum turun ke level kritis`,
    "3. Pertahankan efisiensi biaya dan OEE agar margin tetap terjaga",
  ].join("\n");

  return {
    content,
    local,
    level: MGMT_LEVEL,
    chips: [
      { label: "Pendapatan", value: fmtM(REVENUE_NOW), tone: "good" },
      { label: "Biaya", value: fmtM(COST_NOW), tone: "info" },
      { label: "Margin", value: `${MARGIN_NOW.toFixed(1)}%`, tone: "good" },
      { label: "OEE", value: `${OEE_NOW}%`, tone: "good" },
      { label: "Stok Kritis", value: String(CRITICAL_COUNT), tone: CRITICAL_COUNT > 0 ? "bad" : "good" },
    ],
  };
}

function FinanceChart({ labels, revenue, cost }: { labels: string[]; revenue: number[]; cost: number[] }) {
  const W = 560;
  const H = 230;
  const L = 34;
  const R = 10;
  const TP = 12;
  const B = 24;
  const top = Math.ceil(Math.max(...revenue, ...cost) / 2) * 2;
  const n = labels.length;
  const slot = (W - L - R) / n;
  const bw = Math.min(22, slot * 0.34);
  const y = (v: number) => TP + ((top - v) * (H - TP - B)) / top;
  const ticks = [0, top / 2, top];
  return (
    <div className="custom-scrollbar w-full overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[340px]" role="img" aria-label="Grafik pendapatan dan biaya operasional">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} style={{ stroke: "var(--bd)" }} strokeDasharray="3 3" />
            <text x={L - 6} y={y(t) + 3} textAnchor="end" fontSize="9" fontWeight="700" style={{ fill: "var(--tx-4)" }}>
              {t}
            </text>
          </g>
        ))}
        {labels.map((l, i) => {
          const cx0 = L + slot * i + slot / 2;
          return (
            <g key={l}>
              <rect x={cx0 - bw - 1} y={y(revenue[i])} width={bw} height={H - B - y(revenue[i])} rx="3" style={{ fill: "var(--pri)" }}>
                <title>{`${l} · Pendapatan ${fmtM(revenue[i])}`}</title>
              </rect>
              <rect x={cx0 + 1} y={y(cost[i])} width={bw} height={H - B - y(cost[i])} rx="3" style={{ fill: "var(--wn)" }}>
                <title>{`${l} · Biaya ${fmtM(cost[i])}`}</title>
              </rect>
              <text x={cx0} y={H - 8} textAnchor="middle" fontSize="9" fontWeight="700" style={{ fill: "var(--tx-4)" }}>
                {l}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function ManagementDashboardPage() {
  const { theme, toggle } = useTheme();
  const guide = useGuide("management-overview");
  const now = useClock();
  const [range, setRange] = useState<FinRange>("year");
  const [selected, setSelected] = useState<string[]>([]);
  const [notice, setNotice] = useState("");

  const series = FIN_SERIES[range];
  const totals = useMemo(() => {
    const revenue = sum(series.revenue);
    const cost = sum(series.cost);
    return { revenue, cost, profit: revenue - cost, margin: ((revenue - cost) / revenue) * 100 };
  }, [series]);

  const ai = useAiSummary(AI_CFG, buildMgmtPayload, { onStart: () => guide.move(0, 1), onClose: () => guide.complete(1) });

  const guideNext = () => {
    if (guide.step === 0) ai.generate();
    else if (guide.step === 1) guide.goto(2);
    else ai.close();
  };

  const toggleItem = (id: string) => {
    setNotice("");
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const createPo = () => {
    setNotice(`Draft purchase order untuk ${selected.length} item siap ditinjau: ${selected.join(", ")}.`);
    setSelected([]);
  };

  const levelTn = LEVEL_TN[MGMT_LEVEL];

  return (
    <div data-theme={theme} className="ui-root flex h-[100dvh] w-full flex-col overflow-hidden bg-[color:var(--canvas)] font-sans text-sm text-[color:var(--tx)] antialiased">
      <style>{UI_CSS}</style>

      <header className="flex flex-col gap-2 border-b border-[color:var(--bd)] bg-[color:var(--surface)] px-3 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:px-4 sm:py-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <h1 className="ui-glow text-lg font-extrabold leading-tight text-[color:var(--tx)] sm:text-xl">Management Overview</h1>
            <span className={cx(T.pill, BADGE[levelTn])}>
              <span className={cx("h-1.5 w-1.5 rounded-full", DOT[levelTn])} />
              {MGMT_LEVEL}
            </span>
          </div>
          <p className={cx("mt-0.5 truncate sm:whitespace-normal", T.meta)}>Ringkasan eksekutif performa bisnis, finansial, dan status inventaris secara real-time.</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <div className="mr-1 hidden text-right md:block">
            <p className="text-sm font-extrabold leading-none tabular-nums text-[color:var(--tx)]">{now ? now.toLocaleTimeString("en-GB") : "--:--:--"}</p>
            <p className={cx("mt-1", T.hint)}>Periode bulan ini</p>
          </div>
          <span className="hidden h-5 w-px bg-[color:var(--bd-2)] lg:block" />
          <HeaderActions theme={theme} onTheme={toggle} onGuide={guide.restart} onAi={ai.generate} />
        </div>
      </header>

      <main className="custom-scrollbar min-h-0 flex-1 space-y-2.5 overflow-auto p-2.5 sm:space-y-3 sm:p-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Tile label="Total Pendapatan" value={fmtM(REVENUE_NOW)} tn="ok" delta={{ text: "↑ 12.5%", tn: "ok" }} hint="Bulan ini" />
          <Tile label="Biaya Operasional" value={fmtM(COST_NOW)} tn="wn" delta={{ text: "↓ 3.2%", tn: "ok" }} hint="Cost bulan ini" />
          <Tile label="Efisiensi Produksi (OEE)" value={`${OEE_NOW}%`} tn="in" delta={{ text: "↑ 1.8%", tn: "ok" }} hint="Overall Equipment Effectiveness" />
          <Tile label="Nilai Total Stok Gudang" value={fmtM(INVENTORY_NOW)} tn="ok" hint={`${STOCK_ALERTS.length} produk perlu perhatian`} />
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:gap-3 lg:grid-cols-3">
          <section className={cx("flex flex-col overflow-hidden lg:col-span-2", T.card)}>
            <div className={T.cardHead}>
              <div className="min-w-0">
                <h3 className={T.cardTitle}>Financial Overview</h3>
                <p className={T.hint}>Perbandingan pendapatan vs biaya operasional (Rp miliar)</p>
              </div>
              <div className={segWrap} role="group" aria-label="Rentang finansial">
                {FIN_RANGES.map((r) => (
                  <button key={r.key} type="button" aria-pressed={range === r.key} onClick={() => setRange(r.key)} className={segBtn(range === r.key)}>
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 border-b border-[color:var(--dv)] p-2.5 sm:grid-cols-4 sm:p-3">
              <div className={T.inner}>
                <p className={T.micro}>Pendapatan</p>
                <p className={cx("text-xs font-black tabular-nums", TXT.in)}>{fmtM(totals.revenue)}</p>
              </div>
              <div className={T.inner}>
                <p className={T.micro}>Biaya</p>
                <p className={cx("text-xs font-black tabular-nums", TXT.wn)}>{fmtM(totals.cost)}</p>
              </div>
              <div className={T.inner}>
                <p className={T.micro}>Laba Kotor</p>
                <p className={cx("text-xs font-black tabular-nums", TXT.ok)}>{fmtM(totals.profit)}</p>
              </div>
              <div className={T.inner}>
                <p className={T.micro}>Margin</p>
                <p className={cx("text-xs font-black tabular-nums", TXT.ok)}>{totals.margin.toFixed(1)}%</p>
              </div>
            </div>
            <div className="p-2.5 sm:p-3">
              <div className="mb-1 flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5 text-[9px] font-bold text-[color:var(--tx-3)]">
                  <span className="h-2 w-2 rounded-sm bg-[color:var(--pri)]" />
                  Pendapatan
                </span>
                <span className="inline-flex items-center gap-1.5 text-[9px] font-bold text-[color:var(--tx-3)]">
                  <span className="h-2 w-2 rounded-sm bg-[color:var(--wn)]" />
                  Biaya Operasional
                </span>
              </div>
              <FinanceChart labels={series.labels} revenue={series.revenue} cost={series.cost} />
            </div>
          </section>

          <section className={cx("flex flex-col overflow-hidden", T.card)}>
            <div className={T.cardHeadRow}>
              <h3 className={cx("flex items-center gap-2", T.cardTitle)}>
                <span className="relative flex h-2 w-2">
                  <span className={cx("absolute inline-flex h-full w-full animate-ping rounded-full opacity-70", DOT.ng)} />
                  <span className={cx("relative inline-flex h-2 w-2 rounded-full", DOT.ng)} />
                </span>
                Stock Alerts
              </h3>
              <button type="button" onClick={() => setSelected(STOCK_ALERTS.filter((s) => s.status === "Kritis").map((s) => s.id))} className={btnMicro} title="Pilih semua produk berstatus Kritis">
                Pilih Kritis
              </button>
            </div>
            <div className="custom-scrollbar flex-1 divide-y divide-[color:var(--dv)] overflow-y-auto">
              {STOCK_ALERTS.map((item) => {
                const tn: Tn = item.status === "Kritis" ? "ng" : "wn";
                const on = selected.includes(item.id);
                const pct = limit((item.stock / item.minStock) * 100, 0, 100);
                return (
                  <label key={item.id} className={cx("flex cursor-pointer items-start gap-2.5 px-3 py-2.5 transition-colors hover:bg-[color:var(--surface-2)]", on && "bg-[color:var(--pri-soft)]")}>
                    <input type="checkbox" checked={on} onChange={() => toggleItem(item.id)} className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded accent-[color:var(--pri)]" aria-label={`Pilih ${item.name}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={cx("h-2 w-2 shrink-0 rounded-full", DOT[tn])} />
                        <span className="min-w-0 flex-1 truncate text-[11px] font-extrabold text-[color:var(--tx)]" title={item.name}>
                          {item.name}
                        </span>
                        <span className={cx(T.pill, "uppercase", BADGE[tn])}>{item.status}</span>
                      </div>
                      <p className="mt-0.5 pl-4 text-[9px] text-[color:var(--tx-3)]">{item.id}</p>
                      <div className="mt-1.5 flex items-center gap-2 pl-4">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[color:var(--surface-3)]" title={`Stok ${item.stock} dari minimum ${item.minStock}`}>
                          <div className={cx("h-full rounded-full transition-all duration-700", DOT[tn])} style={{ width: `${pct}%` }} />
                        </div>
                        <span className="whitespace-nowrap text-[10px] font-extrabold tabular-nums text-[color:var(--tx-3)]">
                          {item.stock} / {item.minStock}
                        </span>
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
            <div className="space-y-2 border-t border-[color:var(--bd)] bg-[color:var(--surface-2)] px-3 py-2.5">
              {notice && (
                <p role="status" className={cx("break-words rounded-md border px-2 py-1.5 text-[10px] font-semibold", BADGE.ok)}>
                  {notice}
                </p>
              )}
              <button type="button" disabled={selected.length === 0} onClick={createPo} className={cx(btnPrimarySm, "h-8 w-full rounded-lg")}>
                Buat Purchase Order
                <span className="ml-1.5 rounded-full bg-white/25 px-1.5 text-[10px] font-extrabold">{selected.length}</span>
              </button>
            </div>
          </section>
        </div>
      </main>

      {ai.state.open && (
        <AiModal
          ai={ai.state}
          title="AI Management Summary"
          subtitle="Snapshot finansial dan inventaris"
          guideOn={guide.step >= 1}
          copied={ai.copied}
          loadSteps={AI_CFG.loadSteps}
          onClose={ai.close}
          onCopy={ai.copy}
          onRegenerate={ai.generate}
        />
      )}
      {guide.step >= 0 && <GuideLayer step={guide.step} loading={ai.state.loading} onBack={() => guide.goto(1)} onNext={guideNext} onSkip={guide.finish} />}
    </div>
  );
}
