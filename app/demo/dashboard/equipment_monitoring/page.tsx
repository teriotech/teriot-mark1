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
const btnDanger = `${btnBase} border-[color:var(--ng-bd)] bg-[color:var(--ng-bg)] text-[color:var(--ng-tx)] hover:brightness-95`;
const btnPrimarySm = `inline-flex h-7 shrink-0 items-center justify-center whitespace-nowrap rounded-md bg-[color:var(--pri)] px-3 text-[11px] font-bold text-[color:var(--pri-on)] transition hover:bg-[color:var(--pri-h)] disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS}`;
const btnMicro = `shrink-0 whitespace-nowrap rounded border border-[color:var(--bd-2)] bg-[color:var(--surface)] px-2 py-1 text-[10px] font-bold text-[color:var(--tx-2)] transition hover:bg-[color:var(--surface-3)] disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS}`;
const segWrap = "inline-flex max-w-full items-center overflow-x-auto rounded-lg bg-[color:var(--surface-3)] p-0.5 custom-scrollbar";
const segBtn = (on: boolean) =>
  cx(
    "inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2.5 sm:px-3 text-[11px] font-bold transition",
    FOCUS,
    on ? "bg-[color:var(--surface-solid)] text-[color:var(--tx)] shadow-sm ring-1 ring-[color:var(--bd-2)]" : "text-[color:var(--tx-3)] hover:text-[color:var(--tx)]"
  );
const tabBtn = (on: boolean) =>
  cx(
    "inline-flex h-8 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 sm:px-3 text-[11px] font-bold transition",
    FOCUS,
    on
      ? "border-[color:var(--pri)] bg-[color:var(--pri)] text-[color:var(--pri-on)] shadow-sm"
      : "border-[color:var(--bd)] bg-[color:var(--surface)] text-[color:var(--tx-3)] hover:bg-[color:var(--surface-2)]"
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

function StatCard({ title, tn, rows }: { title: string; tn: Tn; rows: [string, string, Tn][] }) {
  return (
    <section className={T.card}>
      <div className={T.cardHeadRow}>
        <h3 className={cx("truncate", T.label)}>{title}</h3>
        <span className={cx("h-2 w-2 shrink-0 rounded-full", DOT[tn])} />
      </div>
      <dl className="space-y-1 p-2.5 sm:p-3">
        {rows.map(([label, value, rowTn]) => (
          <div key={label} className="flex items-baseline justify-between gap-2 text-[10px]">
            <dt className="min-w-0 truncate font-semibold text-[color:var(--tx-3)]" title={label}>
              {label}
            </dt>
            <dd className={cx("shrink-0 font-extrabold tabular-nums", TXT[rowTn])}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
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

        <div className="flex gap-2 overflow-x-auto border-b border-[color:var(--bd)] bg-[color:var(--surface)] px-3 py-2 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-4 sm:py-2.5 custom-scrollbar">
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

type MStatus = "active" | "idle" | "maintenance" | "breakdown";
type Kind = "electrical" | "mechanical";
type Cat = "electrical" | "mechanical" | "production" | "safety";
type Cond = "normal" | "warning" | "critical" | "breakdown" | "offline";
type AlertType = "error" | "warning" | "success" | "info";

interface Machine {
  code: string;
  tag: string;
  name: string;
  area: string;
  kind: Kind;
  status: MStatus;
  health: number;
  vib: number;
  temp: number;
  load: number;
  hours: number;
  vibBase: number;
  tempBase: number;
  baseLoad: number;
  downSince: number | null;
  fault: string;
}

interface LogEntry {
  id: number;
  tag: string;
  machine: string;
  tech: string;
  task: string;
  date: string;
  status: "Selesai" | "Proses";
}

interface HistEntry {
  id: number;
  tag: string;
  machine: string;
  tech: string;
  desc: string;
  action: string;
  date: string;
  detail: string;
}

interface AlertItem {
  id: number;
  time: string;
  msg: string;
  type: AlertType;
}

interface Down {
  hours: number;
  count: number;
}

interface Progress {
  done: number;
  planned: number;
}

interface Sim {
  tick: number;
  nextId: number;
  machines: Machine[];
  maintLogs: LogEntry[];
  history: HistEntry[];
  alerts: AlertItem[];
  customJobs: number;
  pmToday: number;
  pmDone: number;
  approvals: number;
  spare: { electrical: number; mechanical: number; rtu: number };
  permit: { approved: number; pending: number };
  abn: Record<Kind, number>;
  tools: number;
  down: Record<Kind, Down>;
  cats: Record<Cat, Progress>;
}

interface Metrics {
  total: number;
  active: number;
  idle: number;
  maint: number;
  broken: number;
  avgHealth: number;
  availability: number;
  dtAll: number;
  dtMech: number;
  dtElec: number;
  spareTotal: number;
  abnTotal: number;
  permitTotal: number;
  critical: number;
  warning: number;
  issues: Machine[];
  level: Level;
}

const TICK_MS = 2500;
const TICK_HOURS = 0.25;
const AI_MODEL = "glm-5.3-flash";
const VIB_WARN = 4.5;
const VIB_ALARM = 7.1;

const TECHS = ["Nurvandy", "Sigit Setiyono", "Koko Abdul Kohar", "Rahmat Hidayat", "Dedi Prasetyo", "Agus Salim"];

const DEFS: { code: string; name: string; area: string; kind: Kind; vib: number; temp: number; load: number }[] = [
  { code: "WGH-01", name: "LIME WEIGHING", area: "Mixing", kind: "electrical", vib: 1.1, temp: 48, load: 62 },
  { code: "WGH-02", name: "CEMENT WEIGHING", area: "Mixing", kind: "electrical", vib: 1.2, temp: 46, load: 60 },
  { code: "MIX-01", name: "SLURRY MIXER", area: "Mixing", kind: "mechanical", vib: 2.6, temp: 68, load: 78 },
  { code: "MLL-01", name: "BALL MILL", area: "Raw Material", kind: "mechanical", vib: 3.1, temp: 74, load: 82 },
  { code: "CNV-01", name: "BELT CONVEYOR", area: "Raw Material", kind: "mechanical", vib: 1.8, temp: 52, load: 65 },
  { code: "CUT-01", name: "CUTTING BOARD REFEEDING", area: "Cutting", kind: "electrical", vib: 1.9, temp: 58, load: 70 },
  { code: "CRN-01", name: "AUTOMATIC CRANE CAKE DIVIDER", area: "Cutting", kind: "mechanical", vib: 2.2, temp: 56, load: 72 },
  { code: "TRC-01", name: "TRANSFER CAR CUTTING", area: "Cutting", kind: "electrical", vib: 1.7, temp: 54, load: 66 },
  { code: "TRC-02", name: "TRANSFER CAR AUTOCLAVE", area: "Autoclave", kind: "electrical", vib: 1.7, temp: 55, load: 64 },
  { code: "ATC-01", name: "AUTOCLAVE 1", area: "Autoclave", kind: "mechanical", vib: 1.4, temp: 72, load: 88 },
  { code: "ATC-02", name: "AUTOCLAVE 2", area: "Autoclave", kind: "mechanical", vib: 1.4, temp: 72, load: 88 },
  { code: "ATC-03", name: "AUTOCLAVE 3", area: "Autoclave", kind: "mechanical", vib: 1.4, temp: 72, load: 88 },
  { code: "BLR-01", name: "STEAM BOILER", area: "Utility", kind: "mechanical", vib: 2.4, temp: 78, load: 85 },
  { code: "CMP-01", name: "AIR COMPRESSOR", area: "Utility", kind: "mechanical", vib: 3.0, temp: 80, load: 76 },
  { code: "PSU-01", name: "POWER SUPPLY 24 VDC", area: "Utility", kind: "electrical", vib: 0.4, temp: 44, load: 58 },
  { code: "STK-01", name: "STACKER CRANE", area: "Packing", kind: "electrical", vib: 2.0, temp: 57, load: 68 },
];

const FAULTS: Record<Kind, { fault: string; fix: string; action: string }[]> = {
  electrical: [
    { fault: "motor overload trip", fix: "Penggantian thermal overload relay", action: "penggantian" },
    { fault: "inverter fault", fix: "Reset dan penggantian kapasitor inverter", action: "perbaikan" },
    { fault: "sensor proximity failure", fix: "Penggantian sensor proximity", action: "penggantian" },
    { fault: "PLC I/O module error", fix: "Penggantian modul I/O PLC", action: "penggantian" },
    { fault: "power supply 24 VDC drop", fix: "Penggantian power supply 24 VDC", action: "penggantian" },
  ],
  mechanical: [
    { fault: "bearing seized", fix: "Penggantian bearing", action: "penggantian" },
    { fault: "hydraulic leak", fix: "Penggantian seal hydraulic cylinder", action: "penggantian" },
    { fault: "belt slip/putus", fix: "Penggantian belt", action: "penggantian" },
    { fault: "gearbox abnormal noise", fix: "Penggantian oli dan pengecekan gearbox", action: "perbaikan" },
    { fault: "coupling misalignment", fix: "Alignment ulang coupling", action: "penyetelan" },
  ],
};

const PM_TASKS: Record<Kind, string[]> = {
  electrical: ["Kalibrasi loadcell", "Pengecekan panel dan terminal", "Pengecekan inverter", "Pengecekan power supply 24 VDC"],
  mechanical: ["Pelumasan bearing", "Pengecekan belt dan coupling", "Penggantian oli gearbox", "Pengecekan sistem hydraulic"],
};

const COND_LABEL: Record<Cond, string> = {
  normal: "ACTIVE",
  warning: "WARNING",
  critical: "CRITICAL",
  breakdown: "BREAKDOWN",
  offline: "OFFLINE",
};

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
const p2 = (n: number) => String(n).padStart(2, "0");
const fmtD = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const fmtT = (d: Date) => `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
const fmtDT = (d: Date) => `${fmtD(d)} ${fmtT(d)}`;
const n0 = (n: number) => Math.round(n).toLocaleString("en-US");

const tempWarn = (m: Machine) => m.tempBase + 18;
const tempAlarm = (m: Machine) => m.tempBase + 30;

function condition(m: Machine): Cond {
  if (m.status === "breakdown") return "breakdown";
  if (m.status !== "active") return "offline";
  if (m.vib >= VIB_ALARM || m.temp >= tempAlarm(m)) return "critical";
  if (m.vib >= VIB_WARN || m.temp >= tempWarn(m) || m.health < 50) return "warning";
  return "normal";
}

function reason(m: Machine): string {
  if (m.status === "breakdown") return m.fault;
  if (m.vib >= VIB_ALARM) return `vibrasi ${m.vib.toFixed(1)} mm/s melewati batas alarm ${VIB_ALARM}`;
  if (m.temp >= tempAlarm(m)) return `suhu ${Math.round(m.temp)}°C melewati batas ${Math.round(tempAlarm(m))}°C`;
  if (m.vib >= VIB_WARN) return `vibrasi ${m.vib.toFixed(1)} mm/s di atas batas waspada ${VIB_WARN}`;
  if (m.temp >= tempWarn(m)) return `suhu ${Math.round(m.temp)}°C di atas batas waspada ${tempWarn(m)}°C`;
  if (m.health < 50) return `health index turun ke ${Math.round(m.health)}%`;
  return "normal";
}

function severity(m: Machine): number {
  const c = condition(m);
  return c === "breakdown" ? 4 : c === "critical" ? 3 : c === "warning" ? 2 : 0;
}

const pickFault = (kind: Kind) => pick(FAULTS[kind]);
const faultInfo = (kind: Kind, fault: string) => FAULTS[kind].find((f) => f.fault === fault) ?? FAULTS[kind][0];

function sensorTarget(m: Pick<Machine, "status" | "health" | "vibBase" | "tempBase" | "baseLoad">) {
  if (m.status === "active") {
    return {
      vib: m.vibBase + (100 - m.health) * 0.055,
      temp: m.tempBase + (100 - m.health) * 0.22 + (m.baseLoad - 70) * 0.1,
    };
  }
  if (m.status === "breakdown") return { vib: 0.1, temp: 34 };
  return { vib: 0.2, temp: 36 };
}

function createInitialSim(): Sim {
  const rnd = mulberry32(13122026);
  const between = (a: number, b: number) => a + rnd() * (b - a);
  const IDLE = new Set(["ATC-03", "CNV-01", "STK-01"]);
  const MAINT = new Set(["CMP-01"]);
  const LOW: Record<string, number> = { "CUT-01": 46, "ATC-02": 49, "BLR-01": 58 };

  const machines: Machine[] = DEFS.map((d, i) => {
    const status: MStatus = MAINT.has(d.code) ? "maintenance" : IDLE.has(d.code) ? "idle" : "active";
    const health = LOW[d.code] ?? between(72, 96);
    const base = { status, health, vibBase: d.vib, tempBase: d.temp, baseLoad: d.load };
    const t = sensorTarget(base);
    return {
      code: d.code,
      tag: String(9001 + i * 7),
      name: d.name,
      area: d.area,
      kind: d.kind,
      status,
      health,
      vib: Math.max(0, t.vib + between(-0.15, 0.15)),
      temp: t.temp + between(-1, 1),
      load: status === "active" ? d.load + between(-4, 4) : 0,
      hours: Math.round(between(1800, 9200)),
      vibBase: d.vib,
      tempBase: d.temp,
      baseLoad: d.load,
      downSince: null,
      fault: "",
    };
  });

  const maintLogs: LogEntry[] = [
    { id: 3, tag: "9072", machine: "WGH-01", tech: "Nurvandy", task: "Kalibrasi Loadcell Lime Weighing dengan tag 0 telah", date: "2026-03-17 14:52:05", status: "Selesai" },
    { id: 2, tag: "9072", machine: "WGH-02", tech: "Nurvandy", task: "Kalibrasi Loadcell Cement Weighing dengan tag 0 telah", date: "2026-03-17 12:23:51", status: "Selesai" },
    { id: 1, tag: "9031", machine: "PSU-01", tech: "Sigit Setiyono", task: "Power Supply 24 VDC dengan tag psu telah", date: "2026-02-12 17:10:30", status: "Selesai" },
  ];

  const history: HistEntry[] = [
    { id: 3, tag: "9005", machine: "CUT-01", tech: "Koko Abdul Kohar", desc: "Mesin CUTTING BOARD REFEEDING telah dilakukan", action: "penggantian", date: "2022-12-10", detail: "dengan keterangan Penggantian sensor AS80" },
    { id: 2, tag: "9005", machine: "CRN-01", tech: "Koko Abdul Kohar", desc: "Mesin AUTOMATIC CRANE CAKE DIVIDER telah dilakukan", action: "penggantian", date: "2022-11-02", detail: "dengan keterangan Penggantian sensor slow 2 pos tilting 1" },
    { id: 1, tag: "9005", machine: "TRC-01", tech: "Koko Abdul Kohar", desc: "Mesin TRANSFER CAR CUTTING telah dilakukan", action: "penggantian", date: "2022-10-22", detail: "dengan keterangan Penggantian sensor slow 2 pos tilting up" },
  ];

  const alerts: AlertItem[] = [
    { id: 3, time: "08:12", msg: "PM Approval menunggu persetujuan supervisor", type: "info" },
    { id: 2, time: "07:40", msg: "Permit kerja panas area Autoclave disetujui", type: "success" },
    { id: 1, time: "07:00", msg: "Sinkronisasi sensor IoT dan CMMS selesai", type: "info" },
  ];

  return {
    tick: 0,
    nextId: 100,
    machines,
    maintLogs,
    history,
    alerts,
    customJobs: 3,
    pmToday: 5,
    pmDone: 0,
    approvals: 2,
    spare: { electrical: 249, mechanical: 431, rtu: 17 },
    permit: { approved: 3, pending: 1 },
    abn: { electrical: 218, mechanical: 248 },
    tools: 2,
    down: { electrical: { hours: 5.4, count: 3 }, mechanical: { hours: 9.8, count: 4 } },
    cats: {
      electrical: { done: 7, planned: 12 },
      mechanical: { done: 9, planned: 15 },
      production: { done: 6, planned: 8 },
      safety: { done: 4, planned: 6 },
    },
  };
}

function step(prev: Sim): Sim {
  const now = new Date();
  const hhmm = `${p2(now.getHours())}:${p2(now.getMinutes())}`;
  let nextId = prev.nextId;
  const newAlerts: AlertItem[] = [];
  const newLogs: LogEntry[] = [];
  const newHist: HistEntry[] = [];
  const notify = (type: AlertType, msg: string) => {
    newAlerts.push({ id: nextId++, time: hhmm, msg, type });
  };

  let customJobs = prev.customJobs;
  let pmToday = prev.pmToday;
  let pmDone = prev.pmDone;
  let approvals = prev.approvals;
  let tools = prev.tools;
  const spare = { ...prev.spare };
  const permit = { ...prev.permit };
  const abn: Record<Kind, number> = { ...prev.abn };
  const down: Record<Kind, Down> = { electrical: { ...prev.down.electrical }, mechanical: { ...prev.down.mechanical } };
  const cats: Record<Cat, Progress> = {
    electrical: { ...prev.cats.electrical },
    mechanical: { ...prev.cats.mechanical },
    production: { ...prev.cats.production },
    safety: { ...prev.cats.safety },
  };
  const bump = (c: Cat, planned: number, done: number) => {
    cats[c] = { planned: cats[c].planned + planned, done: cats[c].done + done };
  };

  const machines = prev.machines.map((m) => {
    const n: Machine = { ...m };
    const before = condition(m);
    let changed = false;

    if (m.status === "active") {
      n.health = Math.max(5, m.health - (0.08 + Math.random() * 0.12));
      n.hours = m.hours + TICK_HOURS;
      const p = 0.003 + (m.health < 50 ? ((50 - m.health) / 50) * 0.03 : 0) + (before === "critical" ? 0.05 : 0);
      if (Math.random() < p) {
        const f = pickFault(m.kind);
        n.status = "breakdown";
        n.downSince = prev.tick;
        n.fault = f.fault;
        n.load = 0;
        customJobs += 1;
        bump(m.kind, 1, 0);
        notify("error", `${m.code} ${m.name} BREAKDOWN: ${f.fault}`);
        changed = true;
      } else if (m.health < 55 && Math.random() < 0.012) {
        n.status = "maintenance";
        notify("info", `${m.code} ${m.name} masuk jadwal maintenance (health ${Math.round(m.health)}%)`);
        changed = true;
      } else if (Math.random() < 0.012) {
        n.status = "idle";
        bump("production", 1, 0);
        notify("info", `${m.code} ${m.name} standby (menunggu material)`);
        changed = true;
      }
    } else if (m.status === "idle") {
      n.health = Math.max(5, m.health - 0.01);
      if (Math.random() < 0.05) {
        n.status = "active";
        bump("production", 0, 1);
        changed = true;
      }
    } else if (m.status === "breakdown") {
      if (Math.random() < 0.12) {
        const hours = Math.max(TICK_HOURS, (prev.tick - (m.downSince ?? prev.tick) + 1) * TICK_HOURS);
        const info = faultInfo(m.kind, m.fault);
        down[m.kind] = { hours: down[m.kind].hours + hours, count: down[m.kind].count + 1 };
        customJobs = Math.max(0, customJobs - 1);
        bump(m.kind, 0, 1);
        if (m.kind === "electrical") spare.electrical = Math.max(0, spare.electrical - 1);
        else spare.mechanical = Math.max(0, spare.mechanical - 1);
        n.status = "active";
        n.downSince = null;
        n.fault = "";
        n.health = 80 + Math.random() * 15;
        n.load = m.baseLoad;
        newHist.push({
          id: nextId++,
          tag: m.tag,
          machine: m.code,
          tech: pick(TECHS),
          desc: `Mesin ${m.name} telah dilakukan`,
          action: info.action,
          date: fmtD(now),
          detail: `dengan keterangan ${info.fix}`,
        });
        notify("success", `${m.code} ${m.name} kembali RUN setelah ${hours.toFixed(1)} jam downtime`);
        changed = true;
      }
    } else if (m.status === "maintenance") {
      if (Math.random() < 0.06) {
        n.status = "active";
        n.health = 92 + Math.random() * 7;
        n.load = m.baseLoad;
        pmDone += 1;
        pmToday = Math.max(0, pmToday - 1);
        approvals += 1;
        if (abn[m.kind] > 0) abn[m.kind] -= 1;
        bump(m.kind, 0, 1);
        newLogs.push({
          id: nextId++,
          tag: m.tag,
          machine: m.code,
          tech: pick(TECHS),
          task: `${pick(PM_TASKS[m.kind])} ${m.name} dengan tag ${m.code} telah selesai`,
          date: fmtDT(now),
          status: "Selesai",
        });
        notify("success", `Maintenance ${m.code} ${m.name} selesai, menunggu PM approval`);
        changed = true;
      }
    }

    const target = sensorTarget(n);
    let vib = m.vib + (target.vib - m.vib) * 0.25 + (Math.random() - 0.5) * 0.25;
    let temp = m.temp + (target.temp - m.temp) * 0.15 + (Math.random() - 0.5) * 1.2;
    if (n.status === "active" && Math.random() < 0.004) vib += 2.5 + Math.random() * 2;
    if (n.status === "active" && Math.random() < 0.003) temp += 14;
    n.vib = Math.max(0, vib);
    n.temp = temp;
    n.load = n.status === "active" ? clamp((changed ? n.load : m.load) + (Math.random() - 0.5) * 3, 40, 98) : 0;

    if (!changed) {
      const after = condition(n);
      if ((after === "warning" || after === "critical") && before !== after && !(before === "critical" && after === "warning")) {
        notify(after === "critical" ? "error" : "warning", `${m.code} ${m.name}: ${reason(n)}`);
      }
    }
    return n;
  });

  if (Math.random() < 0.05) abn[Math.random() < 0.5 ? "electrical" : "mechanical"] += 1;
  if (Math.random() < 0.02) pmToday += 1;
  if (approvals > 0 && Math.random() < 0.05) approvals -= 1;
  if (Math.random() < 0.06) {
    permit.pending += 1;
    bump("safety", 1, 0);
  }
  if (permit.pending > 0 && Math.random() < 0.07) {
    permit.pending -= 1;
    permit.approved += 1;
    bump("safety", 0, 1);
  }
  if (Math.random() < 0.03) tools = Math.max(0, tools + (Math.random() < 0.6 ? 1 : -1));
  if (Math.random() < 0.01) spare.rtu = Math.max(0, spare.rtu + (Math.random() < 0.5 ? 1 : -1));
  if (Math.random() < 0.05) bump("production", 1, 0);
  if (Math.random() < 0.05 && cats.production.done < cats.production.planned) bump("production", 0, 1);

  return {
    ...prev,
    tick: prev.tick + 1,
    nextId,
    machines,
    maintLogs: [...newLogs.reverse(), ...prev.maintLogs].slice(0, 30),
    history: [...newHist.reverse(), ...prev.history].slice(0, 30),
    alerts: [...newAlerts.reverse(), ...prev.alerts].slice(0, 40),
    customJobs,
    pmToday,
    pmDone,
    approvals,
    spare,
    permit,
    abn,
    tools,
    down,
    cats,
  };
}

function forceBreakdown(cur: Sim): Sim {
  const idxs = cur.machines.map((m, i) => (m.status === "active" ? i : -1)).filter((i) => i >= 0);
  if (!idxs.length) return cur;
  const i = idxs[Math.floor(Math.random() * idxs.length)];
  const m = cur.machines[i];
  const f = pickFault(m.kind);
  const machines = [...cur.machines];
  machines[i] = { ...m, status: "breakdown", downSince: cur.tick, fault: f.fault, load: 0, vib: m.kind === "mechanical" ? 8.4 : m.vib };
  const alert: AlertItem = {
    id: cur.nextId,
    time: `${p2(new Date().getHours())}:${p2(new Date().getMinutes())}`,
    msg: `${m.code} ${m.name} BREAKDOWN: ${f.fault}`,
    type: "error",
  };
  return {
    ...cur,
    machines,
    nextId: cur.nextId + 1,
    alerts: [alert, ...cur.alerts].slice(0, 40),
    customJobs: cur.customJobs + 1,
    cats: { ...cur.cats, [m.kind]: { ...cur.cats[m.kind], planned: cur.cats[m.kind].planned + 1 } },
  };
}

function computeMetrics(sim: Sim): Metrics {
  const ms = sim.machines;
  const total = ms.length;
  const count = (s: MStatus) => ms.filter((m) => m.status === s).length;
  const active = count("active");
  const maint = count("maintenance");
  const issues = ms.filter((m) => severity(m) > 0).sort((a, b) => severity(b) - severity(a));
  const broken = count("breakdown");
  const critical = ms.filter((m) => condition(m) === "critical").length;
  const warning = ms.filter((m) => condition(m) === "warning").length;
  const e = sim.down.electrical;
  const c = sim.down.mechanical;
  const avg = (h: number, n: number) => (n > 0 ? h / n : 0);
  const abnTotal = sim.abn.electrical + sim.abn.mechanical;
  const level: Level = broken >= 2 || critical >= 1 ? "KRITIS" : broken >= 1 || warning >= 1 || abnTotal > 300 ? "WASPADA" : "NORMAL";

  return {
    total,
    active,
    idle: count("idle"),
    maint,
    broken,
    avgHealth: ms.reduce((s, m) => s + m.health, 0) / total,
    availability: total - maint > 0 ? active / (total - maint) : 0,
    dtAll: avg(e.hours + c.hours, e.count + c.count),
    dtMech: avg(c.hours, c.count),
    dtElec: avg(e.hours, e.count),
    spareTotal: sim.spare.electrical + sim.spare.mechanical + sim.spare.rtu,
    abnTotal,
    permitTotal: sim.permit.approved + sim.permit.pending,
    critical,
    warning,
    issues,
    level,
  };
}

function buildSnapshot(sim: Sim, mt: Metrics, stamp: string): string {
  const lines = [
    `SNAPSHOT EQUIPMENT MONITORING (simulasi IoT + CMMS, ${stamp}, ${mt.total} mesin pabrik AAC)`,
    `STATUS KESELURUHAN: ${mt.level} | Rata-rata health index ${Math.round(mt.avgHealth)}% | Availability ${Math.round(mt.availability * 100)}%`,
    `MY JOB TODAY: Custom Job ${sim.customJobs} Task | PM ${sim.pmToday} Task (selesai hari ini ${sim.pmDone}) | Request Job: coming soon`,
    `MY MACHINE: Active ${mt.active} | Idle ${mt.idle} | Maintenance ${mt.maint} | Breakdown ${mt.broken} (total ${mt.total})`,
    `DOWNTIME DATA (rata-rata per kejadian): All category ${mt.dtAll.toFixed(2)} Hour | Mechanic ${mt.dtMech.toFixed(2)} Hour | Electric ${mt.dtElec.toFixed(2)} Hour`,
    `MY APPROVAL: PM Approval ${sim.approvals} PM`,
    `MY SPAREPARTS: Non-Store Electrical ${sim.spare.electrical} | Non-Store Mechanical ${sim.spare.mechanical} | RTU Device/Parts ${sim.spare.rtu}`,
    `MY PERMIT TODAY: Approved ${sim.permit.approved} | Not Approved ${sim.permit.pending} | Total ${mt.permitTotal}`,
    `MY ABNORMALITY: PM Electrical ${sim.abn.electrical} PM | PM Mechanical ${sim.abn.mechanical} PM | Total Abnormal ${mt.abnTotal} PM`,
    `MY ORDERED TOOLS: Total ${sim.tools} Tools`,
    `CATEGORY (selesai/rencana): ELECTRICAL ${sim.cats.electrical.done}/${sim.cats.electrical.planned} | MECHANICAL ${sim.cats.mechanical.done}/${sim.cats.mechanical.planned} | PRODUCTION ${sim.cats.production.done}/${sim.cats.production.planned} | SAFETY ${sim.cats.safety.done}/${sim.cats.safety.planned}`,
    `KONDISI SENSOR (batas vibrasi waspada ${VIB_WARN} / alarm ${VIB_ALARM} mm/s):`,
    ...(mt.issues.length
      ? mt.issues
          .slice(0, 8)
          .map((m) => `- ${m.code} ${m.name} [${COND_LABEL[condition(m)]}] health ${Math.round(m.health)}%, vib ${m.vib.toFixed(1)} mm/s, suhu ${Math.round(m.temp)}°C, penyebab: ${reason(m)}`)
      : ["- semua mesin aktif dalam batas normal"]),
    `MESIN MAINTENANCE/IDLE: ${
      sim.machines
        .filter((m) => m.status === "maintenance" || m.status === "idle")
        .map((m) => `${m.code} (${m.status})`)
        .join(", ") || "-"
    }`,
    `ALERT TERBARU:`,
    ...sim.alerts.slice(0, 6).map((a) => `- [${a.time}] ${a.type}: ${a.msg}`),
  ];
  return lines.join("\n").slice(0, 3900);
}

function buildLocalSummary(sim: Sim, mt: Metrics): string {
  const broken = mt.issues.filter((m) => condition(m) === "breakdown");
  const crit = mt.issues.filter((m) => condition(m) === "critical");
  const warn = mt.issues.filter((m) => condition(m) === "warning");
  const out: string[] = [
    `## Ringkasan Eksekutif`,
    `Kondisi peralatan **${mt.level}**: **${mt.active}/${mt.total}** mesin aktif, **${mt.broken}** breakdown, dan backlog PM abnormal **${mt.abnTotal} PM** masih tinggi.`,
    `## Sorotan Data`,
    `• **My Machine:** **${mt.active}** aktif · **${mt.idle}** idle · **${mt.maint}** maintenance · **${mt.broken}** breakdown`,
    `• **Downtime:** rata-rata **${mt.dtAll.toFixed(2)} jam** (Mechanic **${mt.dtMech.toFixed(2)}** jam, Electric **${mt.dtElec.toFixed(2)}** jam)`,
    `• **Abnormality:** **${sim.abn.electrical} PM** electrical + **${sim.abn.mechanical} PM** mechanical = **${mt.abnTotal} PM** overdue`,
    `• **Job Hari Ini:** **${sim.customJobs}** custom job · **${sim.pmToday}** PM terjadwal · **${sim.approvals}** PM menunggu approval`,
    `• **Permit:** **${sim.permit.approved}** approved · **${sim.permit.pending}** not approved (total **${mt.permitTotal}**)`,
    `• **Spareparts & Tools:** **${sim.spare.electrical}** electrical · **${sim.spare.mechanical}** mechanical · **${sim.spare.rtu}** RTU · **${sim.tools}** tools dipesan`,
    `## Risiko Prioritas`,
  ];
  const risks = [...broken, ...crit, ...warn].slice(0, 3);
  if (risks.length) risks.forEach((m) => out.push(`• **${m.code}** ${m.name}: ${reason(m)}`));
  else out.push(`• Tidak ada mesin di luar batas normal saat ini`);
  out.push(`## Rekomendasi`);
  const recs: string[] = [];
  if (broken.length) recs.push(`Prioritaskan perbaikan **${broken.map((m) => m.code).join(", ")}** untuk menekan downtime`);
  if (crit.length || warn.length) recs.push(`Inspeksi vibrasi dan suhu **${[...crit, ...warn].slice(0, 3).map((m) => m.code).join(", ")}** sebelum berubah menjadi breakdown`);
  if (mt.abnTotal > 300) recs.push(`Kurangi backlog **${mt.abnTotal} PM** overdue, mulai dari mesin dengan health terendah`);
  if (sim.permit.pending > 0) recs.push(`Percepat approval **${sim.permit.pending} permit** yang masih menunggu`);
  if (sim.approvals > 0) recs.push(`Selesaikan **${sim.approvals} PM approval** yang tertunda`);
  if (!recs.length) recs.push(`Pertahankan jadwal PM dan lanjutkan monitoring rutin`);
  recs.slice(0, 3).forEach((r, i) => out.push(`${i + 1}. ${r}`));
  return out.join("\n");
}

const COND_TN: Record<Cond, Tn> = { normal: "ok", warning: "wn", critical: "ng", breakdown: "ng", offline: "na" };
const ALERT_TN: Record<AlertType, Tn> = { error: "ng", warning: "wn", success: "ok", info: "in" };

const CATEGORIES: { key: Cat; name: string; tn: Tn }[] = [
  { key: "electrical", name: "Electrical", tn: "wn" },
  { key: "mechanical", name: "Mechanical", tn: "in" },
  { key: "production", name: "Production", tn: "ok" },
  { key: "safety", name: "Safety", tn: "ng" },
];

type MachineFilter = "all" | "issues" | "electrical" | "mechanical";
const MACHINE_FILTERS: { key: MachineFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "issues", label: "Issues" },
  { key: "electrical", label: "Electrical" },
  { key: "mechanical", label: "Mechanical" },
];

const AI_CFG: AiConfig = {
  model: AI_MODEL,
  title: "Equipment Monitoring",
  headings: ["Equipment Monitoring", "My Job Today", "My Machine", "Downtime Data", "My Approval", "My Spareparts", "My Permit Today", "My Abnormality", "My Ordered Tools", "Machine Condition (IoT)", "Time Base Maintenance Log", "Machine History", "Category Breakdown"],
  components: ["AI Summary", "Pause/Resume Simulation", "Simulate Breakdown", "Time Base Maintenance Log tab", "Machine History tab"],
  loadSteps: ["Membaca data sensor IoT dan CMMS…", "Menganalisis downtime dan abnormalitas PM…", "Menyusun key point dan rekomendasi…"],
  prompt: makePrompt("kondisi equipment/maintenance pabrik", ["My Machine", "Downtime", "Abnormality", "Job Hari Ini", "Permit", "Spareparts & Tools"], "sebut kode mesin, kondisi sensor, dan penyebab"),
};

function MachineTile({ m }: { m: Machine }) {
  const c = condition(m);
  const tn = COND_TN[c];
  const label = c === "offline" ? m.status.toUpperCase() : COND_LABEL[c];
  const healthTn: Tn = m.health >= 70 ? "ok" : m.health >= 50 ? "wn" : "ng";
  const vibTn: Tn = m.status !== "active" ? "na" : m.vib >= VIB_ALARM ? "ng" : m.vib >= VIB_WARN ? "wn" : "ok";
  const tempTn: Tn = m.status !== "active" ? "na" : m.temp >= tempAlarm(m) ? "ng" : m.temp >= tempWarn(m) ? "wn" : "ok";
  const border = c === "breakdown" || c === "critical" ? "border-[color:var(--ng-bd)]" : c === "warning" ? "border-[color:var(--wn-bd)]" : "border-[color:var(--bd)]";
  return (
    <div className={cx("rounded-lg border bg-[color:var(--surface)] px-2.5 py-2 transition-colors hover:bg-[color:var(--surface-2)]", border)}>
      <div className="flex min-w-0 items-center gap-2">
        <span className={cx("h-2 w-2 shrink-0 rounded-full", DOT[tn], c === "critical" && "animate-pulse")} />
        <span className="min-w-0 flex-1 truncate text-[11px] font-extrabold text-[color:var(--tx)]" title={m.name}>
          {m.code}
        </span>
        <span className="shrink-0 rounded bg-[color:var(--surface-3)] px-1 text-[9px] font-bold text-[color:var(--tx-2)]">{m.kind === "electrical" ? "ELEC" : "MECH"}</span>
        <span className={cx(T.pill, BADGE[tn])}>{label}</span>
      </div>
      <p className="mt-0.5 truncate pl-4 text-[9px] text-[color:var(--tx-3)]" title={`${m.name} · ${m.area}`}>
        {m.name} · {m.area}
      </p>
      <div className="mt-1 flex flex-wrap gap-1 pl-4">
        <span className={cx(T.chip, BADGE[vibTn])} title="Vibrasi (mm/s)">
          VIB {m.vib.toFixed(1)}
        </span>
        <span className={cx(T.chip, BADGE[tempTn])} title="Suhu (°C)">
          TEMP {Math.round(m.temp)}°
        </span>
        <span className={cx(T.chip, BADGE.na)} title="Beban motor">
          LOAD {m.status === "active" ? `${Math.round(m.load)}%` : "-"}
        </span>
      </div>
      <div className="mt-1.5 flex items-center gap-2 pl-4">
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-[color:var(--surface-3)]" title={`Health index ${Math.round(m.health)}%`}>
          <div className={cx("h-full transition-all duration-700", DOT[healthTn])} style={{ width: `${m.health}%` }} />
        </div>
        <span className={cx("text-[9px] font-extrabold tabular-nums", TXT[healthTn])}>{Math.round(m.health)}%</span>
      </div>
      {m.status === "breakdown" && <p className={cx("mt-1 pl-4 text-[9px] font-semibold", TXT.ng)}>× {m.fault}</p>}
    </div>
  );
}

export default function EquipmentMonitoring() {
  const { theme, toggle } = useTheme();
  const guide = useGuide("equipment-monitoring");
  const now = useClock();
  const [activeTab, setActiveTab] = useState<"maintenance" | "history">("maintenance");
  const [machineFilter, setMachineFilter] = useState<MachineFilter>("all");
  const [sim, setSim] = useState<Sim>(createInitialSim);
  const simRef = useRef<Sim>(sim);
  const [live, setLive] = useState(true);

  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => {
      const next = step(simRef.current);
      simRef.current = next;
      setSim(next);
    }, TICK_MS);
    return () => clearInterval(t);
  }, [live]);

  const mt = useMemo(() => computeMetrics(sim), [sim]);

  const machines = useMemo(() => {
    if (machineFilter === "issues") return sim.machines.filter((m) => severity(m) > 0 || m.status !== "active");
    if (machineFilter === "electrical" || machineFilter === "mechanical") return sim.machines.filter((m) => m.kind === machineFilter);
    return sim.machines;
  }, [sim.machines, machineFilter]);

  const ai = useAiSummary(
    AI_CFG,
    (stamp) => {
      const snap = simRef.current;
      const m = computeMetrics(snap);
      return {
        content: buildSnapshot(snap, m, stamp),
        local: buildLocalSummary(snap, m),
        level: m.level,
        chips: [
          { label: "Mesin Aktif", value: `${m.active}/${m.total}`, tone: m.broken > 0 ? "bad" : "good" },
          { label: "Breakdown", value: String(m.broken), tone: m.broken > 0 ? "bad" : "good" },
          { label: "Avg Downtime", value: `${m.dtAll.toFixed(1)} jam`, tone: m.dtAll > 4 ? "warn" : "good" },
          { label: "PM Abnormal", value: n0(m.abnTotal), tone: m.abnTotal > 300 ? "bad" : "warn" },
          { label: "Permit Pending", value: String(snap.permit.pending), tone: snap.permit.pending > 2 ? "warn" : "good" },
        ],
      };
    },
    { onStart: () => guide.move(0, 1), onClose: () => guide.complete(1) }
  );

  const injectBreakdown = () => {
    const next = forceBreakdown(simRef.current);
    simRef.current = next;
    setSim(next);
  };

  const guideNext = () => {
    if (guide.step === 0) ai.generate();
    else if (guide.step === 1) guide.goto(2);
    else ai.close();
  };

  const levelTn = LEVEL_TN[mt.level];

  return (
    <div data-theme={theme} className="ui-root flex h-[100dvh] w-full flex-col overflow-hidden bg-[color:var(--canvas)] font-sans text-sm text-[color:var(--tx)] antialiased">
      <style>{UI_CSS}</style>

      <header className="flex flex-col gap-2 border-b border-[color:var(--bd)] bg-[color:var(--surface)] px-3 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:px-4 sm:py-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <h1 className="ui-glow text-lg font-extrabold leading-tight text-[color:var(--tx)] sm:text-xl">Equipment Monitoring</h1>
            <span className={cx(T.pill, BADGE[live ? "ok" : "na"])}>
              <span className={cx("h-1.5 w-1.5 rounded-full", DOT[live ? "ok" : "na"], live && "animate-pulse")} />
              {live ? "IoT LIVE" : "PAUSED"}
            </span>
            <span className={cx(T.pill, BADGE[levelTn])}>
              <span className={cx("h-1.5 w-1.5 rounded-full", DOT[levelTn])} />
              {mt.level}
            </span>
          </div>
          <p className={cx("mt-0.5 truncate sm:whitespace-normal", T.meta)}>
            Pantau status peralatan dan mesin produksi · {mt.total} mesin · health rata-rata {Math.round(mt.avgHealth)}%
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <div className="mr-1 hidden text-right md:block">
            <p className="text-sm font-extrabold leading-none tabular-nums text-[color:var(--tx)]">{now ? now.toLocaleTimeString("en-GB") : "--:--:--"}</p>
            <p className={cx("mt-1 tabular-nums", T.hint)}>tick #{sim.tick}</p>
          </div>
          <button type="button" onClick={() => setLive((v) => !v)} className={btnGhost} aria-pressed={!live}>
            {live ? "Pause" : "Resume"}
          </button>
          <button type="button" onClick={injectBreakdown} className={btnDanger} title="Memicu breakdown pada satu mesin aktif secara acak untuk menguji alert dan AI Summary">
            Simulate Breakdown
          </button>
          <span className="hidden h-5 w-px bg-[color:var(--bd-2)] lg:block" />
          <HeaderActions theme={theme} onTheme={toggle} onGuide={guide.restart} onAi={ai.generate} />
        </div>
      </header>

      <main className="custom-scrollbar min-h-0 flex-1 space-y-2.5 overflow-auto p-2.5 sm:space-y-3 sm:p-4">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
          <Tile label="Plant Status" value={mt.level} tn={levelTn} hint={`${mt.warning} warning · ${mt.critical + mt.broken} critical/down`} />
          <Tile label="Machines Active" value={`${mt.active}/${mt.total}`} tn={mt.broken > 0 ? "wn" : "ok"} hint={`${mt.idle} idle · ${mt.maint} maintenance`} />
          <Tile label="Availability" value={`${Math.round(mt.availability * 100)}%`} tn={mt.availability >= 0.8 ? "ok" : "wn"} hint="Active / (Total − Maintenance)" />
          <Tile label="Avg Health" value={`${Math.round(mt.avgHealth)}%`} tn={mt.avgHealth >= 70 ? "ok" : mt.avgHealth >= 50 ? "wn" : "ng"} hint="Rata-rata health index" />
          <Tile label="Avg Downtime" value={`${mt.dtAll.toFixed(1)} h`} tn={mt.dtAll > 4 ? "ng" : "ok"} hint="Per kejadian, semua kategori" />
          <Tile label="PM Abnormal" value={n0(mt.abnTotal)} tn={mt.abnTotal > 300 ? "ng" : "wn"} hint="Backlog PM overdue" />
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4 2xl:grid-cols-8">
          <StatCard
            title="My Job Today"
            tn={sim.customJobs > 0 ? "wn" : "ok"}
            rows={[
              ["Custom Job", `${sim.customJobs} Task`, sim.customJobs > 0 ? "wn" : "ok"],
              ["PM", `${sim.pmToday} Task`, "ok"],
              ["Request Job", "(coming soon)", "wn"],
            ]}
          />
          <StatCard
            title="My Machine"
            tn={mt.broken > 0 ? "ng" : "ok"}
            rows={[
              ["Active Machines", String(mt.active), "ok"],
              ["Idle Machines", String(mt.idle), "wn"],
              ["Maintenance", String(mt.maint), "ng"],
              ["Breakdown", String(mt.broken), mt.broken > 0 ? "ng" : "ok"],
            ]}
          />
          <StatCard
            title="Downtime Data (avg)"
            tn={mt.dtAll > 4 ? "ng" : "ok"}
            rows={[
              ["All category", `${mt.dtAll.toFixed(2)} Hour`, mt.dtAll > 4 ? "ng" : "ok"],
              ["Mechanic", `${mt.dtMech.toFixed(2)} Hour`, mt.dtMech > 4 ? "ng" : "ok"],
              ["Electric", `${mt.dtElec.toFixed(2)} Hour`, mt.dtElec > 4 ? "ng" : "ok"],
            ]}
          />
          <StatCard title="My Approval" tn={sim.approvals > 0 ? "wn" : "ok"} rows={[["PM Approval", `${sim.approvals} PM`, sim.approvals > 0 ? "wn" : "ok"]]} />
          <StatCard
            title="My Spareparts"
            tn="ok"
            rows={[
              ["Non-Store Electrical", String(sim.spare.electrical), "ok"],
              ["Non-Store Mechanical", String(sim.spare.mechanical), "ok"],
              ["RTU Device/Parts", String(sim.spare.rtu), "ok"],
            ]}
          />
          <StatCard
            title="My Permit Today"
            tn={sim.permit.pending > 0 ? "wn" : "ok"}
            rows={[
              ["Approved Permit", `${sim.permit.approved} Permit`, "ok"],
              ["Not Approved", `${sim.permit.pending} Permit`, "ng"],
              ["Total Permit", `${mt.permitTotal} Permit`, "na"],
            ]}
          />
          <StatCard
            title="My Abnormality"
            tn="ng"
            rows={[
              ["PM Electrical", `${sim.abn.electrical} PM`, "ng"],
              ["PM Mechanical", `${sim.abn.mechanical} PM`, "ng"],
              ["Total Abnormal", `${mt.abnTotal} PM`, "ng"],
            ]}
          />
          <StatCard title="My Ordered Tools" tn="ok" rows={[["Total", `${sim.tools} Tools`, "ok"]]} />
        </div>

        <section className={T.card}>
          <div className={T.cardHead}>
            <div className="min-w-0">
              <h3 className={T.cardTitle}>Machine Condition Monitoring (IoT)</h3>
              <p className={T.hint}>
                Vib mm/s (waspada {VIB_WARN} · alarm {VIB_ALARM}) · Temp °C · Load %
              </p>
            </div>
            <div className={segWrap} role="group" aria-label="Filter machines">
              {MACHINE_FILTERS.map((f) => (
                <button key={f.key} type="button" aria-pressed={machineFilter === f.key} onClick={() => setMachineFilter(f.key)} className={segBtn(machineFilter === f.key)}>
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[color:var(--dv)] px-3 py-1.5">
            {(
              [
                ["ok", "Normal"],
                ["wn", "Warning"],
                ["ng", "Critical / Breakdown"],
                ["na", "Idle / Maintenance"],
              ] as [Tn, string][]
            ).map(([tn, label]) => (
              <span key={label} className="inline-flex items-center gap-1.5 text-[9px] font-bold text-[color:var(--tx-3)]">
                <span className={cx("h-2 w-2 rounded-full", DOT[tn])} />
                {label}
              </span>
            ))}
            <span className={cx("ml-auto", T.hint)}>{machines.length} mesin</span>
          </div>
          {machines.length === 0 ? (
            <p className={T.empty}>Tidak ada mesin yang cocok dengan filter.</p>
          ) : (
            <div className="grid grid-cols-1 gap-2 p-2.5 sm:grid-cols-2 sm:p-3 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
              {machines.map((m) => (
                <MachineTile key={m.code} m={m} />
              ))}
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 gap-2.5 sm:gap-3 lg:grid-cols-3">
          <section className={cx("flex min-h-0 flex-col overflow-hidden lg:col-span-2", T.card)}>
            <div className="custom-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-[color:var(--bd)] bg-[color:var(--surface-2)] px-3 py-2" role="tablist">
              <button type="button" role="tab" aria-selected={activeTab === "maintenance"} onClick={() => setActiveTab("maintenance")} className={tabBtn(activeTab === "maintenance")}>
                Time Base Maintenance Log
              </button>
              <button type="button" role="tab" aria-selected={activeTab === "history"} onClick={() => setActiveTab("history")} className={tabBtn(activeTab === "history")}>
                Machine History
              </button>
            </div>
            <div className="custom-scrollbar max-h-[360px] flex-1 divide-y divide-[color:var(--dv)] overflow-y-auto">
              {activeTab === "maintenance"
                ? sim.maintLogs.map((log) => (
                    <div key={log.id} className="flex gap-2.5 px-3 py-2.5 transition-colors hover:bg-[color:var(--surface-2)] sm:gap-3">
                      <div className={cx("flex h-8 w-8 flex-none items-center justify-center rounded-lg border text-[9px] font-extrabold", BADGE.ok)}>{log.machine.split("-")[0]}</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-[11px] font-extrabold text-[color:var(--tx)]" title={log.tech}>
                            {log.tech}
                          </p>
                          <span className={cx(T.pill, BADGE[log.status === "Selesai" ? "ok" : "wn"])}>{log.status}</span>
                        </div>
                        <p className={cx("mt-0.5 break-words", T.body)}>{log.task}</p>
                        <p className={cx("mt-1 tabular-nums", T.meta)}>
                          {log.date} · {log.machine} · tag {log.tag}
                        </p>
                      </div>
                    </div>
                  ))
                : sim.history.map((h) => (
                    <div key={h.id} className="flex gap-2.5 px-3 py-2.5 transition-colors hover:bg-[color:var(--surface-2)] sm:gap-3">
                      <div className={cx("flex h-8 w-8 flex-none items-center justify-center rounded-lg border text-[9px] font-extrabold", BADGE.in)}>{h.machine.split("-")[0]}</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-[11px] font-extrabold text-[color:var(--tx)]" title={h.tech}>
                            {h.tech}
                          </p>
                          <span className={cx(T.pill, "uppercase", BADGE.in)}>{h.action}</span>
                        </div>
                        <p className={cx("mt-0.5 break-words", T.body)}>{h.desc}</p>
                        <p className={cx("mt-0.5 break-words italic", T.meta)}>{h.detail}</p>
                        <p className={cx("mt-1 tabular-nums", T.meta)}>
                          {h.date} · {h.machine} · tag {h.tag}
                        </p>
                      </div>
                    </div>
                  ))}
            </div>
          </section>

          <div className="space-y-2.5 sm:space-y-3">
            <section className={T.card}>
              <div className={T.cardHeadRow}>
                <h3 className={T.cardTitle}>Category Breakdown</h3>
                <span className={T.hint}>selesai / rencana</span>
              </div>
              <div className="space-y-2 p-2.5 sm:p-3">
                {CATEGORIES.map((c) => {
                  const p = sim.cats[c.key];
                  const pct = p.planned > 0 ? Math.min(100, (p.done / p.planned) * 100) : 0;
                  return (
                    <div key={c.key} className={cx("flex items-center gap-3", T.inner)}>
                      <div className={cx("flex h-9 w-9 flex-none items-center justify-center rounded-lg border text-[11px] font-black tabular-nums", BADGE[c.tn])}>{Math.round(pct)}%</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className={cx(T.label)}>{c.name}</p>
                          <p className="text-[11px] font-extrabold tabular-nums text-[color:var(--tx)]">
                            {p.done}/{p.planned} item(s)
                          </p>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[color:var(--surface-3)]">
                          <div className={cx("h-full transition-all duration-700", DOT[c.tn])} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className={T.card}>
              <div className={T.cardHeadRow}>
                <h3 className={cx("flex items-center gap-2", T.cardTitle)}>
                  <span className="relative flex h-2 w-2">
                    <span className={cx("absolute inline-flex h-full w-full animate-ping rounded-full opacity-70", DOT.ng)} />
                    <span className={cx("relative inline-flex h-2 w-2 rounded-full", DOT.ng)} />
                  </span>
                  Live Alerts
                </h3>
                <span className={T.hint}>{Math.min(8, sim.alerts.length)} terbaru</span>
              </div>
              <div className="custom-scrollbar max-h-[300px] divide-y divide-[color:var(--dv)] overflow-y-auto">
                {sim.alerts.slice(0, 8).map((a) => (
                  <div key={a.id} className="flex items-start gap-2.5 px-3 py-2">
                    <span className={cx("mt-1 h-1.5 w-1.5 shrink-0 rounded-full", DOT[ALERT_TN[a.type]])} />
                    <div className="min-w-0">
                      <p className="break-words text-[11px] font-semibold leading-snug text-[color:var(--tx)]">{a.msg}</p>
                      <p className={cx("mt-0.5 tabular-nums", T.meta)}>{a.time}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </main>

      {ai.state.open && (
        <AiModal
          ai={ai.state}
          title="AI Equipment Summary"
          subtitle="Snapshot sensor & CMMS"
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
