"use client";

import "../globals.css";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import TransindoChatbot from "../components/TransindoChatbot";
import Intro from "../components/intro";
import {
  Loader2,
  LayoutDashboard,
  Cpu,
  ClipboardCheck,
  Package,
  Wrench,
  ShieldCheck,
  Briefcase,
  ChevronRight,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  LogOut,
  Users,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Check,
  Zap,
  Mail,
  Lock,
  ChevronDown,
  MessageCircle,
  ExternalLink,
  User,
  Sun,
  Moon,
  Clock,
  Globe,
} from "lucide-react";

type DevStatus = "fullstack" | "frontend" | "dummy";

type SubItem = { label: string; href: string; status?: DevStatus; locked?: boolean };

type MenuItem = {
  label: string;
  href?: string;
  subItems?: SubItem[];
  status?: DevStatus;
  locked?: boolean;
};

type AppUser = {
  id: string | number;
  name?: string;
  username?: string;
  email?: string;
  authority?: string;
  phone?: string;
  updated_at?: string | null;
};

type IntroPhase = "idle" | "playing" | "reveal";
type LoginMethod = "email" | "username";
type ThemeMode = "light" | "dark";
type LangCode = "id" | "en" | "ja" | "ko";

type DragState = {
  id: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  rect: DOMRect;
  active: boolean;
};

const PRODUCT_OPTIONS = ["IoT", "Produksi", "ERP", "RPA"] as const;
type ProductOption = (typeof PRODUCT_OPTIONS)[number];

const LANGUAGE_OPTIONS: { code: LangCode; short: string; label: string; targetName: string }[] = [
  { code: "id", short: "ID", label: "Indonesia", targetName: "Indonesian" },
  { code: "en", short: "EN", label: "English", targetName: "English" },
  { code: "ja", short: "JA", label: "日本語", targetName: "Japanese" },
  { code: "ko", short: "KO", label: "한국어", targetName: "Korean" },
];

const WHATSAPP_TARGET = "6285163657641";

const STORAGE_KEYS = {
  loggedIn: "isLoggedIn",
  user: "currentUser",
  activeMenu: "activeMenu",
  sidebarCollapsed: "sidebarCollapsed",
  theme: "theme",
  language: "appLanguage",
  lastActivity: "lastActivityAt",
} as const;

const IDLE_LIMIT_MS = 2 * 60 * 60 * 1000;
const IDLE_CHECK_MS = 15 * 1000;
const ACTIVITY_THROTTLE_MS = 5 * 1000;
const SERVER_REFRESH_MS = 5 * 60 * 1000;
const SESSION_EXPIRED_FLAG = "sessionExpired";
const SESSION_EXPIRED_MESSAGE = "Automatic logout, please login again";
const ACTIVITY_EVENTS = [
  "pointerdown",
  "pointermove",
  "keydown",
  "wheel",
  "touchstart",
  "touchmove",
] as const;

const DOCK_STORAGE_KEY = "chatbotDockOffset";
const DOCK_MARGIN = 8;
const DOCK_MOBILE_QUERY = "(max-width: 768px)";

const DEFAULT_MENU = "Dashboard";
const DEFAULT_ROUTE = "/demo";
const ADMIN_ONLY_MENUS = ["Management", "User"];
const INTRO_DURATION = 12000;
const TRANSLATE_BATCH_CHARS = 3200;
const TRANSLATE_CACHE_PREFIX = "tx_cache_v1_";
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "CODE", "PRE", "SVG", "PATH", "TEXTAREA", "INPUT", "SELECT", "OPTION"]);

const THEME_BOOT_SCRIPT =
  "try{var t=localStorage.getItem('theme');var d=t!=='light';var m=d?'dark':'light';document.documentElement.classList.toggle('dark',d);document.documentElement.classList.toggle('light',!d);document.documentElement.setAttribute('data-theme',m);document.documentElement.style.colorScheme=m;['theme','ui-theme','pm-theme','hmi-theme','press-theme'].forEach(function(k){try{localStorage.setItem(k,m)}catch(e){}})}catch(e){document.documentElement.classList.add('dark')}";

const INTRO_STYLES: Record<IntroPhase, React.CSSProperties | undefined> = {
  idle: undefined,
  playing: {
    opacity: 0,
    transform: "perspective(1400px) translateZ(-280px) scale(0.94)",
    transformOrigin: "50% 40%",
  },
  reveal: {
    opacity: 1,
    transform: "perspective(1400px) translateZ(0px) scale(1)",
    transformOrigin: "50% 40%",
    transition: "transform 1100ms cubic-bezier(0.16, 1, 0.3, 1), opacity 900ms ease",
  },
};

const menuIcons: Record<string, React.ComponentType<{ className?: string }>> = {
  Dashboard: LayoutDashboard,
  IOT: Cpu,
  OQC: ClipboardCheck,
  Stockpile: Package,
  Maintenance: Wrench,
  HSE: ShieldCheck,
  Management: Briefcase,
};

const getMenuTextColor = (status?: DevStatus, isSubMenu: boolean = false) => {
  switch (status) {
    case "fullstack":
      return "text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300 font-bold";
    case "frontend":
      return "text-amber-500 hover:text-amber-600 dark:text-amber-400 dark:hover:text-amber-300 font-bold";
    case "dummy":
      return "text-slate-400 hover:text-slate-500 dark:text-slate-500 dark:hover:text-slate-400 font-medium";
    default:
      return isSubMenu
        ? "text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-cyan-300 font-medium"
        : "text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-cyan-300 font-semibold";
  }
};

const menuData: Record<string, MenuItem[]> = {
  Dashboard: [
    { label: "Production Monitoring", href: "/demo/dashboard/production_monitoring" },
    { label: "Equipment Monitoring", href: "/demo/dashboard/equipment_monitoring" },
    { label: "Quality", href: "/demo/dashboard/quality" },
    { label: "Management", href: "/demo/dashboard/management" },
  ],
  IOT: [
    { label: "OEE Manufacture", href: "/demo/iot/hmi_barcode" },
    { label: "SCADA Robot", href: "/demo/iot/scada_robot" },
    { label: "SCADA Vessel Separator", href: "/demo/iot/hmi_vessel" },
    { label: "SCADA Boiler", href: "/demo/iot/hmi_boiler" },
    { label: "IOT Power Monitoring", href: "/demo/iot/power_monitoring" },
  ],
  Maintenance: [
    { label: "Overview Machine", href: "/demo/maintenance/new_overview_machine" },
    { label: "My Task Today", href: "/demo/maintenance/myjob_today" },
    { label: "Predictive Maintenance", href: "/demo/maintenance/predictive_maintenance", locked: true },
    { label: "Corrective Maintenance", href: "/demo/maintenance/corrective_maintenance", locked: true },
    { label: "Time Based Maintenance", href: "/demo/maintenance/timebased_maintenance", locked: true },
    { label: "Lifetime Monitoring", href: "/demo/maintenance/lifetime_monitoring", locked: true },
    { label: "RTU Device", href: "/demo/maintenance/rtu_device", locked: true },
    { label: "Sparepart", href: "/demo/maintenance/sparepart", locked: true },
    { label: "Maintenance Cost", href: "/maintenance/maintenance_cost", locked: true },
  ],
  OQC: [
    { label: "Gas Chromatography", href: "/demo/quality/gas_chrom" },
    { label: "Quality Control", href: "/demo/quality/quality_control" },
    { label: "Reject Sample", href: "/demo/quality/reject" },
  ],
  Stockpile: [
    { label: "Production Plan", href: "/demo/stockpile/production_plan" },
    { label: "Store", href: "/demo/stockpile/store", locked: true },
    { label: "Warehouse", href: "/demo/stockpile/warehouse", locked: true },
    { label: "Truckscale", href: "/demo/stockpile/truckscale", locked: true },
    { label: "Purchasing", href: "/demo/stockpile/purchasing", locked: true },
    { label: "Stockyard", href: "/demo/stockpile/stockyard", locked: true },
  ],
  HSE: [
    { label: "Create Permit", href: "/demo/hse/create_permit", locked: true },
    { label: "Permit History", href: "/demo/hse/permit_history", locked: true },
    { label: "Genba", href: "/demo/hse/genba", locked: true },
    { label: "Visitor Form", href: "/demo/hse/visitor_form", locked: true },
  ],
};

const normalizePath = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p);

const isHomePath = (p: string) => p === DEFAULT_ROUTE || p === "/";

const menuContainsPath = (items: MenuItem[] = [], path: string) =>
  items.some((i) => i.href === path || i.subItems?.some((s) => s.href === path));

const resolveActiveMenu = (path: string, preferred: string | null, allowed: string[]) => {
  const matches = allowed.filter((m) => menuContainsPath(menuData[m], path));
  if (preferred && matches.includes(preferred)) return preferred;
  if (matches.length > 0) return matches[0];
  if (preferred && allowed.includes(preferred)) return preferred;
  return DEFAULT_MENU;
};

const findParentSubMenu = (items: MenuItem[] = [], path: string) =>
  items.find((i) => i.subItems?.some((s) => s.href === path))?.label ?? null;

const getUsernameFromEmail = (email?: string) => {
  if (!email) return "";
  const cleaned = email.trim().toLowerCase();
  const atIndex = cleaned.indexOf("@");
  return atIndex > 0 ? cleaned.slice(0, atIndex) : cleaned;
};

const buildDirectWhatsAppUrl = () => {
  const template = [
    "Halo Tim Transindo AIOT Studio, saya ingin mendaftar akun baru:",
    "",
    "- Nama: ",
    "- Pekerjaan: ",
    "- Produk yang diminati (IoT / Produksi / ERP / RPA): ",
    "",
    "Mohon informasi lebih lanjut. Terima kasih.",
  ].join("\n");
  return `https://wa.me/${WHATSAPP_TARGET}?text=${encodeURIComponent(template)}`;
};

const getBodyZoom = () => {
  const raw = getComputedStyle(document.body).zoom;
  const value = parseFloat(raw);
  if (!value || Number.isNaN(value)) return 1;
  return raw.includes("%") ? value / 100 : value;
};

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const isSessionExpired = () => {
  const last = Number(localStorage.getItem(STORAGE_KEYS.lastActivity));
  return !last || Date.now() - last >= IDLE_LIMIT_MS;
};

const touchActivity = () => localStorage.setItem(STORAGE_KEYS.lastActivity, String(Date.now()));

const clearSessionCache = async () => {
  const keep: string[] = [
    STORAGE_KEYS.theme,
    STORAGE_KEYS.language,
    STORAGE_KEYS.sidebarCollapsed,
    DOCK_STORAGE_KEY,
  ];
  Object.keys(localStorage)
    .filter((key) => !keep.includes(key))
    .forEach((key) => localStorage.removeItem(key));
  sessionStorage.clear();

  try {
    await fetch("/api/users?action=logout", { method: "DELETE", keepalive: true });
  } catch (error) {
    console.error("Gagal menghapus sesi server:", error);
  }

  if ("caches" in window) {
    try {
      const names = await caches.keys();
      await Promise.all(names.map((name) => caches.delete(name)));
    } catch (error) {
      console.error("Gagal menghapus cache:", error);
    }
  }
};

const parseJsonArray = (raw: string): string[] | null => {
  const cleaned = raw.replace(/```json\s*/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    if (!Array.isArray(parsed)) return null;
    return parsed.map((item) => (typeof item === "string" ? item : String(item ?? "")));
  } catch {
    return null;
  }
};

const isTranslatableText = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (!/[A-Za-z\u00C0-\u024F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(trimmed)) return false;
  if (/^(https?:\/\/|www\.|mailto:)/i.test(trimmed)) return false;
  if (/^[\d\s.,:%+\-*/=()\[\]{}|@#$_]+$/.test(trimmed)) return false;
  return true;
};

const collectTextNodes = (root: HTMLElement): Text[] => {
  const result: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
      if (parent.closest("[data-no-translate='true']")) return NodeFilter.FILTER_REJECT;
      if (!isTranslatableText(node.nodeValue || "")) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let current = walker.nextNode();
  while (current) {
    result.push(current as Text);
    current = walker.nextNode();
  }
  return result;
};

const readTranslationCache = (lang: LangCode): Record<string, string> => {
  try {
    const raw = sessionStorage.getItem(`${TRANSLATE_CACHE_PREFIX}${lang}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const writeTranslationCache = (lang: LangCode, data: Record<string, string>) => {
  try {
    sessionStorage.setItem(`${TRANSLATE_CACHE_PREFIX}${lang}`, JSON.stringify(data));
  } catch {}
};

function usePageAutoTranslate(enabled: boolean, language: LangCode, pathname: string) {
  const [isTranslating, setIsTranslating] = useState(false);
  const originalMapRef = useRef<WeakMap<Text, string>>(new WeakMap());
  const abortRef = useRef<AbortController | null>(null);
  const cacheRef = useRef<Record<string, Record<string, string>>>({});
  const runIdRef = useRef(0);

  const restoreOriginal = useCallback(() => {
    const nodes = collectTextNodes(document.body);
    nodes.forEach((node) => {
      const orig = originalMapRef.current.get(node);
      if (orig !== undefined && node.nodeValue !== orig) {
        node.nodeValue = orig;
      }
    });
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const runId = ++runIdRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    document.documentElement.lang = language;

    if (language === "id") {
      restoreOriginal();
      setIsTranslating(false);
      return;
    }

    const langMeta = LANGUAGE_OPTIONS.find((item) => item.code === language);
    if (!langMeta) return;

    const executeTranslation = async () => {
      if (controller.signal.aborted || runId !== runIdRef.current) return;

      const nodes = collectTextNodes(document.body);
      const originalMap = originalMapRef.current;

      nodes.forEach((node) => {
        if (!originalMap.has(node)) {
          originalMap.set(node, node.nodeValue || "");
        }
      });

      if (!cacheRef.current[language]) {
        cacheRef.current[language] = readTranslationCache(language);
      }
      const cache = cacheRef.current[language];

      const applyCached = () => {
        nodes.forEach((node) => {
          const orig = originalMap.get(node);
          if (!orig) return;
          const leading = orig.match(/^\s*/)?.[0] ?? "";
          const trailing = orig.match(/\s*$/)?.[0] ?? "";
          const key = orig.trim();
          const translated = cache[key];
          if (translated && node.nodeValue !== `${leading}${translated}${trailing}`) {
            node.nodeValue = `${leading}${translated}${trailing}`;
          }
        });
      };

      applyCached();

      const missingSet = new Set<string>();
      nodes.forEach((node) => {
        const orig = originalMap.get(node);
        if (!orig) return;
        const key = orig.trim();
        if (key && !cache[key] && isTranslatableText(key)) {
          missingSet.add(key);
        }
      });

      const missing = Array.from(missingSet);
      if (missing.length === 0) {
        setIsTranslating(false);
        return;
      }

      setIsTranslating(true);

      const batches: string[][] = [];
      let currentBatch: string[] = [];
      let currentLen = 0;

      for (const item of missing) {
        const itemLen = JSON.stringify(item).length + 2;
        if (currentBatch.length > 0 && currentLen + itemLen > TRANSLATE_BATCH_CHARS) {
          batches.push(currentBatch);
          currentBatch = [];
          currentLen = 0;
        }
        currentBatch.push(item);
        currentLen += itemLen;
      }
      if (currentBatch.length > 0) batches.push(currentBatch);

      for (const batch of batches) {
        if (controller.signal.aborted || runId !== runIdRef.current) break;

        try {
          const prompt = [
            `Translate every string in this JSON array into natural, concise ${langMeta.targetName}.`,
            "Return ONLY a valid JSON array of translated strings with the exact same length and order.",
            "Keep technical acronyms, brand names, codes, units, and numbers unchanged.",
            "No markdown, no explanations, no extra text.",
            JSON.stringify(batch),
          ].join("\n");

          const response = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              mode: "chat",
              message: prompt,
            }),
          });

          if (!response.ok) continue;
          const data = await response.json();
          const translatedList = typeof data?.reply === "string" ? parseJsonArray(data.reply) : null;
          if (!translatedList || translatedList.length !== batch.length) continue;

          batch.forEach((sourceText, index) => {
            const targetText = translatedList[index]?.trim();
            if (targetText) cache[sourceText] = targetText;
          });

          writeTranslationCache(language, cache);

          if (!controller.signal.aborted && runId === runIdRef.current) {
            applyCached();
          }
        } catch (err) {
          if ((err as Error)?.name === "AbortError") break;
        }
      }

      if (runId === runIdRef.current) {
        setIsTranslating(false);
      }
    };

    const timer = window.setTimeout(executeTranslation, 450);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, language, pathname, restoreOriginal]);

  return isTranslating;
}

function useIdleLogout(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    let done = false;
    let lastWrite = 0;
    let lastRefresh = 0;

    const leave = () => {
      done = true;
      window.location.replace("/");
    };

    const expire = async () => {
      if (done) return;
      done = true;
      await clearSessionCache();
      sessionStorage.setItem(SESSION_EXPIRED_FLAG, "1");
      leave();
    };

    const refresh = async () => {
      lastRefresh = Date.now();
      try {
        const response = await fetch("/api/users?action=session", { cache: "no-store" });
        if (response.status === 401 && !done) await expire();
      } catch {}
    };

    const check = () => {
      if (done) return;
      if (localStorage.getItem(STORAGE_KEYS.loggedIn) !== "true") leave();
      else if (isSessionExpired()) expire();
    };

    const onActivity = () => {
      if (done || Date.now() - lastWrite < ACTIVITY_THROTTLE_MS) return;
      if (localStorage.getItem(STORAGE_KEYS.loggedIn) !== "true" || isSessionExpired()) {
        check();
        return;
      }
      lastWrite = Date.now();
      touchActivity();
      if (Date.now() - lastRefresh >= SERVER_REFRESH_MS) refresh();
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === null || (e.key === STORAGE_KEYS.loggedIn && e.newValue === null)) leave();
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };

    const options: AddEventListenerOptions = { capture: true, passive: true };
    ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, onActivity, options));
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(check, IDLE_CHECK_MS);
    check();
    if (!done) refresh();

    return () => {
      done = true;
      ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, onActivity, options));
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [enabled]);
}

const LEGACY_THEME_KEYS = ["theme", "ui-theme", "pm-theme", "hmi-theme", "press-theme"] as const;

const syncThemeStorage = (mode: ThemeMode) => {
  try {
    LEGACY_THEME_KEYS.forEach((key) => localStorage.setItem(key, mode));
  } catch {}
};

const applyTheme = (mode: ThemeMode) => {
  const root = document.documentElement;
  root.classList.toggle("dark", mode === "dark");
  root.classList.toggle("light", mode === "light");
  root.setAttribute("data-theme", mode);
  root.style.colorScheme = mode;
  syncThemeStorage(mode);
  window.dispatchEvent(new CustomEvent("themechange", { detail: { theme: mode } }));
};

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 transition-all dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900 dark:focus:border-cyan-400 dark:focus:ring-cyan-400/15";

const labelClass =
  "font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider text-[11px]";

const BrandMark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <path
      d="M5.5 4.8C5.5 3.6 6.8 2.9 7.8 3.5L15.6 8.2C16.5 8.7 16.5 10.1 15.6 10.6L11.4 13.1C10.5 13.6 9.3 13.6 8.4 13.1L6.3 11.8C5.8 11.5 5.5 11 5.5 10.4V4.8Z"
      fill="#5BA4D9"
    />
    <path
      d="M5.5 13.6C5.5 13 5.8 12.5 6.3 12.2L8.4 10.9C9.3 10.4 10.5 10.4 11.4 10.9L15.6 13.4C16.5 13.9 16.5 15.3 15.6 15.8L7.8 20.5C6.8 21.1 5.5 20.4 5.5 19.2V13.6Z"
      fill="#EE3B24"
    />
    <path
      d="M11.4 10.9L15.6 8.2L19.8 10.7C20.8 11.3 20.8 12.7 19.8 13.3L15.6 15.8L11.4 13.1C10.5 12.6 10.5 11.4 11.4 10.9Z"
      fill="#626B9E"
    />
  </svg>
);

const AppBackdrop = () => (
  <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
    <div className="absolute inset-0 [background-size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_80%)] bg-[linear-gradient(to_right,rgba(99,102,241,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(99,102,241,0.08)_1px,transparent_1px)] dark:bg-[linear-gradient(to_right,rgba(34,211,238,0.07)_1px,transparent_1px),linear-gradient(to_bottom,rgba(34,211,238,0.07)_1px,transparent_1px)]" />
    <div className="absolute -top-40 -left-32 h-[28rem] w-[28rem] rounded-full bg-cyan-300/25 blur-3xl dark:bg-cyan-500/15" />
    <div className="absolute -bottom-40 -right-32 h-[28rem] w-[28rem] rounded-full bg-violet-300/25 blur-3xl dark:bg-violet-600/15" />
  </div>
);

const ThemeToggle = ({ theme, onToggle }: { theme: ThemeMode; onToggle: () => void }) => (
  <button
    type="button"
    role="switch"
    aria-checked={theme === "dark"}
    aria-label={theme === "dark" ? "Aktifkan mode terang" : "Aktifkan mode gelap"}
    title={theme === "dark" ? "Mode terang" : "Mode gelap"}
    onClick={onToggle}
    className="relative h-9 w-[4.5rem] shrink-0 rounded-full border border-slate-200 bg-slate-100 transition-colors hover:border-indigo-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 dark:border-cyan-400/30 dark:bg-slate-800/80 dark:hover:border-cyan-300"
  >
    <span
      className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow ring-1 ring-slate-200 transition-all duration-300 ease-out dark:bg-slate-950 dark:ring-cyan-400/40 dark:shadow-[0_0_12px_rgba(34,211,238,0.35)] ${
        theme === "dark" ? "left-[2.5rem]" : "left-1"
      }`}
    />
    <Sun className="absolute left-[0.625rem] top-1/2 h-4 w-4 -translate-y-1/2 text-amber-500 dark:text-slate-500" />
    <Moon className="absolute left-[2.875rem] top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-cyan-300" />
  </button>
);

const LanguageSwitcher = ({
  language,
  isTranslating,
  onChange,
}: {
  language: LangCode;
  isTranslating: boolean;
  onChange: (lang: LangCode) => void;
}) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = LANGUAGE_OPTIONS.find((item) => item.code === language) ?? LANGUAGE_OPTIONS[0];

  return (
    <div ref={ref} className="relative" data-no-translate="true">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-full border text-xs font-bold tracking-wider transition-all ${
          open
            ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-cyan-400/50 dark:bg-cyan-400/10 dark:text-cyan-200"
            : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/70 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:border-cyan-400/40 dark:hover:bg-cyan-400/10"
        }`}
        aria-label="Language"
      >
        {isTranslating ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600 dark:text-cyan-300" />
        ) : (
          <Globe className="h-3.5 w-3.5 text-slate-500 dark:text-cyan-300" />
        )}
        <span>{current.short}</span>
        <ChevronDown className={`h-3 w-3 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-36 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-cyan-400/20 shadow-xl shadow-slate-200/70 dark:shadow-cyan-500/10 overflow-hidden z-50">
          {LANGUAGE_OPTIONS.map((option) => {
            const active = option.code === language;
            return (
              <button
                key={option.code}
                type="button"
                onClick={() => {
                  onChange(option.code);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-indigo-50 text-indigo-700 dark:bg-cyan-400/10 dark:text-cyan-200"
                    : "text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5"
                }`}
              >
                <span>{option.label}</span>
                {active && <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-cyan-300" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const SKY_FRAG = `
  uniform float time;
  uniform float aspect;
  uniform float flash;
  uniform vec2 flashPos;
  varying vec2 vUv;
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 6; i++) {
      s += a * noise(p);
      p = mat2(1.6, 1.2, -1.2, 1.6) * p;
      a *= 0.5;
    }
    return s;
  }
  void main() {
    vec2 p = vec2(vUv.x * aspect, vUv.y);
    vec2 q = p * vec2(1.7, 2.6) + vec2(time * 0.035, 0.0);
    vec2 warp = vec2(fbm(q + time * 0.02), fbm(q + 4.7 - time * 0.015));
    float cloud = fbm(q + warp * 1.4);
    float shape = fbm(q * 2.1 - warp + time * 0.03);
    float cover = smoothstep(0.34, 0.74, cloud) * smoothstep(0.05, 0.75, vUv.y);

    vec3 color = mix(vec3(0.91, 0.93, 0.97), vec3(0.62, 0.69, 0.82), smoothstep(0.0, 1.0, vUv.y));
    vec3 body = mix(vec3(0.39, 0.44, 0.58), vec3(0.88, 0.90, 0.95), smoothstep(0.32, 0.72, shape));
    color = mix(color, body, cover * 0.92);

    float reach = exp(-length((vUv - flashPos) * vec2(aspect, 1.0)) * 2.6);
    vec3 lit = mix(vec3(0.80, 0.79, 1.0), vec3(1.0), smoothstep(0.35, 0.75, shape));
    color = mix(color, lit, clamp(flash * (reach * 1.1 + cover * 0.18), 0.0, 0.92));

    gl_FragColor = vec4(color, 1.0);
  }
`;

const BOLT_VERT = `
  attribute float side;
  attribute float progress;
  varying float vSide;
  varying float vProgress;
  void main() {
    vSide = side;
    vProgress = progress;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BOLT_FRAG = `
  uniform float intensity;
  uniform float reveal;
  varying float vSide;
  varying float vProgress;
  void main() {
    if (vProgress > reveal) discard;
    float s = abs(vSide);
    float core = 1.0 - smoothstep(0.07, 0.13, s);
    float inner = exp(-s * s * 22.0);
    float halo = exp(-s * 3.5) * (1.0 - s);
    vec3 color = mix(vec3(0.34, 0.27, 0.96), vec3(1.0), core);
    float alpha = max(core, inner * 0.9 + halo * 0.5) * intensity;
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
  }
`;

const UV_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FIBER_FRAG = `
  uniform float time;
  uniform float speed;
  uniform float phase;
  uniform float pulses;
  uniform vec3 color;
  varying vec2 vUv;
  void main() {
    float t = fract(vUv.x * pulses - time * speed + phase);
    float tail = pow(t, 9.0);
    float head = pow(t, 60.0);
    float fade = smoothstep(0.0, 0.08, vUv.x) * (1.0 - 0.55 * smoothstep(0.75, 1.0, vUv.x));
    vec3 glow = color * (0.11 + tail * 1.7) + vec3(1.0) * head * 2.2;
    gl_FragColor = vec4(glow * fade, 1.0);
  }
`;

type Point = { x: number; y: number };

const jaggedPath = (from: Point, to: Point, roughness: number, depth: number) => {
  let points: Point[] = [from, to];
  let offset = Math.hypot(to.x - from.x, to.y - from.y) * roughness;
  for (let level = 0; level < depth; level++) {
    const next: Point[] = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const shift = (Math.random() - 0.5) * offset;
      next.push({
        x: (a.x + b.x) / 2 - ((b.y - a.y) / length) * shift,
        y: (a.y + b.y) / 2 + ((b.x - a.x) / length) * shift,
      });
      next.push(b);
    }
    points = next;
    offset *= 0.54;
  }
  return points;
};

function SceneBackground({ theme }: { theme: ThemeMode }) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let cancelled = false;
    let cleanup = () => {};

    const start = async () => {
      const [THREE, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
        import("three"),
        import("three/examples/jsm/postprocessing/EffectComposer.js"),
        import("three/examples/jsm/postprocessing/RenderPass.js"),
        import("three/examples/jsm/postprocessing/UnrealBloomPass.js"),
        import("three/examples/jsm/postprocessing/OutputPass.js"),
      ]);
      if (cancelled) return;

      const dark = theme === "dark";
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const lowPower = window.innerWidth < 768;

      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
      } catch {
        return;
      }
      renderer.domElement.style.cssText = "display:block;width:100%;height:100%";
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const disposables: { dispose: () => void }[] = [];
      const track = <T extends { dispose: () => void }>(item: T): T => {
        disposables.push(item);
        return item;
      };

      let width = 1;
      let height = 1;
      let ratio = 1;
      let render: (time: number, dt: number) => void;
      let onSize: () => void;
      let camera: InstanceType<typeof THREE.PerspectiveCamera> | InstanceType<typeof THREE.OrthographicCamera>;
      const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

      if (dark) {
        const perspective = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
        camera = perspective;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        scene.background = new THREE.Color(0x01030a);

        const bundle = new THREE.Group();
        scene.add(bundle);
        const uTime = { value: 0 };
        const palette = [0x00d9ff, 0x1e7bff, 0x22d3ee, 0x7c4dff, 0xe040fb, 0x19f5b0];
        const strands = lowPower ? 56 : 110;

        for (let i = 0; i < strands; i++) {
          const direction = i % 2 === 0 ? -1 : 1;
          const spread = Math.random() - 0.5;
          const depth = Math.random() - 0.5;
          const curve = new THREE.CubicBezierCurve3(
            new THREE.Vector3(direction * 13, spread * 13, depth * 8),
            new THREE.Vector3(direction * 6.5, spread * 11 + (Math.random() - 0.5) * 2, depth * 6),
            new THREE.Vector3(direction * 4.5, spread * 0.9, depth * 1.5),
            new THREE.Vector3(0, spread * 0.5, depth * 0.6 - 0.5)
          );
          const geometry = track(
            new THREE.TubeGeometry(curve, lowPower ? 80 : 140, 0.008 + Math.random() * 0.012, 5, false)
          );
          const material = track(
            new THREE.ShaderMaterial({
              vertexShader: UV_VERT,
              fragmentShader: FIBER_FRAG,
              uniforms: {
                time: uTime,
                speed: { value: 0.18 + Math.random() * 0.42 },
                phase: { value: Math.random() },
                pulses: { value: 1 + Math.random() * 1.6 },
                color: { value: new THREE.Color(palette[Math.floor(Math.random() * palette.length)]) },
              },
              transparent: true,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            })
          );
          bundle.add(new THREE.Mesh(geometry, material));
        }

        const dustCount = lowPower ? 250 : 600;
        const dust = new Float32Array(dustCount * 3);
        for (let i = 0; i < dustCount; i++) {
          dust.set([(Math.random() - 0.5) * 26, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 10], i * 3);
        }
        const dustGeometry = track(new THREE.BufferGeometry());
        dustGeometry.setAttribute("position", new THREE.BufferAttribute(dust, 3));
        const dustMaterial = track(
          new THREE.PointsMaterial({
            color: 0x67e8f9,
            size: 0.03,
            transparent: true,
            opacity: 0.55,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        );
        const particles = new THREE.Points(dustGeometry, dustMaterial);
        scene.add(particles);

        const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: lowPower ? 2 : 4 });
        const composer = track(new EffectComposer(renderer, target));
        composer.addPass(new RenderPass(scene, camera));
        composer.addPass(track(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.9, 0.55, 0.2)));
        composer.addPass(track(new OutputPass()));

        onSize = () => {
          perspective.aspect = width / height;
          perspective.updateProjectionMatrix();
          const portrait = perspective.aspect < 0.9;
          bundle.rotation.z = portrait ? Math.PI / 2 : 0;
          composer.setPixelRatio(ratio);
          composer.setSize(width, height);
        };

        render = (time, dt) => {
          uTime.value = time;
          perspective.position.set(pointer.x * 1.2, -pointer.y * 0.8, 10);
          perspective.lookAt(0, 0, 0);
          bundle.rotation.x = Math.sin(time * 0.12) * 0.12;
          particles.rotation.y = time * 0.02;
          composer.render(dt);
        };
      } else {
        const ortho = new THREE.OrthographicCamera(0, 1, 1, 0, -10, 10);
        camera = ortho;

        const sky = new THREE.ShaderMaterial({
          vertexShader: UV_VERT,
          fragmentShader: SKY_FRAG,
          uniforms: {
            time: { value: 0 },
            aspect: { value: 1 },
            flash: { value: 0 },
            flashPos: { value: new THREE.Vector2(0.2, 0.8) },
          },
          depthTest: false,
          depthWrite: false,
        });
        track(sky);
        const skyMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1)), sky);
        skyMesh.renderOrder = 0;
        scene.add(skyMesh);

        const drops = lowPower ? 160 : 380;
        const rain = Array.from({ length: drops }, () => ({
          x: Math.random(),
          y: Math.random(),
          speed: 0.7 + Math.random() * 0.8,
          length: 10 + Math.random() * 18,
        }));
        const rainGeometry = track(new THREE.BufferGeometry());
        const rainPositions = new Float32Array(drops * 6);
        rainGeometry.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
        const rainLines = new THREE.LineSegments(
          rainGeometry,
          track(
            new THREE.LineBasicMaterial({
              color: 0x475569,
              transparent: true,
              opacity: 0.28,
              depthTest: false,
              depthWrite: false,
            })
          )
        );
        rainLines.frustumCulled = false;
        rainLines.renderOrder = 2;
        scene.add(rainLines);

        type Bolt = {
          meshes: InstanceType<typeof THREE.Mesh>[];
          material: InstanceType<typeof THREE.ShaderMaterial>;
          age: number;
          origin: Point;
        };
        const bolts: Bolt[] = [];
        let wait = 0.5;
        let side = -1;

        const ribbon = (points: Point[], thickness: number, from: number, to: number) => {
          const count = points.length;
          const position = new Float32Array(count * 6);
          const edge = new Float32Array(count * 2);
          const progress = new Float32Array(count * 2);
          const index: number[] = [];
          for (let i = 0; i < count; i++) {
            const prev = points[Math.max(0, i - 1)];
            const next = points[Math.min(count - 1, i + 1)];
            const length = Math.hypot(next.x - prev.x, next.y - prev.y) || 1;
            const t = i / (count - 1);
            const half = thickness * (1 - t * 0.6);
            const nx = (-(next.y - prev.y) / length) * half;
            const ny = ((next.x - prev.x) / length) * half;
            position.set([points[i].x + nx, points[i].y + ny, 0, points[i].x - nx, points[i].y - ny, 0], i * 6);
            edge.set([1, -1], i * 2);
            const along = from + (to - from) * t;
            progress.set([along, along], i * 2);
            if (i < count - 1) {
              const k = i * 2;
              index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
            }
          }
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
          geometry.setAttribute("side", new THREE.BufferAttribute(edge, 1));
          geometry.setAttribute("progress", new THREE.BufferAttribute(progress, 1));
          geometry.setIndex(index);
          return geometry;
        };

        const removeBolt = (bolt: Bolt) => {
          bolt.meshes.forEach((mesh) => {
            scene.remove(mesh);
            mesh.geometry.dispose();
          });
          bolt.material.dispose();
        };

        const strike = () => {
          side = -side;
          const small = width < 700;
          const band = small ? Math.random() * 0.4 : Math.random() * 0.24;
          const startX = width * (side < 0 ? 0.04 + band : 0.96 - band);
          const origin = { x: startX, y: height * 1.02 };
          const end = {
            x: startX + (Math.random() - 0.5) * width * 0.16,
            y: height * (0.06 + Math.random() * 0.32),
          };
          const material = new THREE.ShaderMaterial({
            vertexShader: BOLT_VERT,
            fragmentShader: BOLT_FRAG,
            uniforms: { intensity: { value: 0 }, reveal: { value: 0 } },
            side: THREE.DoubleSide,
            transparent: true,
            depthTest: false,
            depthWrite: false,
          });
          const meshes: InstanceType<typeof THREE.Mesh>[] = [];
          const add = (points: Point[], thickness: number, from: number, to: number) => {
            const mesh = new THREE.Mesh(ribbon(points, thickness, from, to), material);
            mesh.renderOrder = 1;
            mesh.frustumCulled = false;
            scene.add(mesh);
            meshes.push(mesh);
          };

          const trunk = jaggedPath(origin, end, 0.26, 7);
          const size = Math.max(14, Math.min(width, height) * 0.032);
          add(trunk, size, 0, 1);

          const branches = 5 + Math.floor(Math.random() * 4);
          for (let i = 0; i < branches; i++) {
            const at = Math.floor(trunk.length * (0.08 + Math.random() * 0.72));
            const root = trunk[at];
            const angle = -Math.PI / 2 + (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.6);
            const reach = height * (0.07 + Math.random() * 0.2);
            const tip = { x: root.x + Math.cos(angle) * reach, y: root.y + Math.sin(angle) * reach };
            const from = at / trunk.length;
            const branch = jaggedPath(root, tip, 0.32, 5);
            add(branch, size * 0.5, from, Math.min(1, from + 0.3));
          }
          bolts.push({ meshes, material, age: 0, origin: { x: startX / width, y: 0.82 } });
        };

        const brightness = (age: number) => {
          if (age < 0.14) return 0.55;
          const stroke = (start: number, power: number, decay: number) =>
            age >= start ? power * Math.exp(-(age - start) * decay) : 0;
          return Math.min(1, stroke(0.14, 1, 9) + stroke(0.36, 0.8, 11) + stroke(0.62, 0.55, 8));
        };

        onSize = () => {
          ortho.right = width;
          ortho.top = height;
          ortho.updateProjectionMatrix();
          skyMesh.position.set(width / 2, height / 2, -1);
          skyMesh.scale.set(width, height, 1);
          sky.uniforms.aspect.value = width / height;
          bolts.splice(0).forEach(removeBolt);
        };

        render = (time, dt) => {
          sky.uniforms.time.value = time;

          wait -= dt;
          if (wait <= 0) {
            strike();
            wait = 1.6 + Math.random() * 2.8;
          }

          let flash = 0;
          for (let i = bolts.length - 1; i >= 0; i--) {
            const bolt = bolts[i];
            bolt.age += dt;
            if (bolt.age > 1.1) {
              removeBolt(bolt);
              bolts.splice(i, 1);
              continue;
            }
            const level = brightness(bolt.age);
            bolt.material.uniforms.intensity.value = level;
            bolt.material.uniforms.reveal.value = Math.min(1, bolt.age / 0.14);
            const light = bolt.age < 0.14 ? 0.1 : level * 0.85;
            if (light > flash) {
              flash = light;
              sky.uniforms.flashPos.value.set(bolt.origin.x + pointer.x * 0.01, bolt.origin.y);
            }
          }
          sky.uniforms.flash.value = reduceMotion ? flash * 0.3 : flash;

          rain.forEach((drop, i) => {
            drop.y -= drop.speed * dt;
            drop.x -= drop.speed * dt * 0.12;
            if (drop.y < 0) {
              drop.y += 1;
              drop.x = Math.random() * 1.15;
            }
            const x = drop.x * width;
            const y = drop.y * height;
            rainPositions.set([x, y, 0, x + drop.length * 0.16, y + drop.length, 0], i * 6);
          });
          rainGeometry.attributes.position.needsUpdate = true;
          renderer.render(scene, ortho);
        };

        cleanup = () => bolts.splice(0).forEach(removeBolt);
      }

      const removeExtras = cleanup;
      let time = 6;
      let last = performance.now();
      let raf = 0;

      const resize = () => {
        const nextW = mount.clientWidth;
        const nextH = mount.clientHeight;
        if (!nextW || !nextH) return;
        width = nextW;
        height = nextH;
        ratio = Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2) * getBodyZoom();
        renderer.setPixelRatio(ratio);
        renderer.setSize(width, height, false);
        onSize();
      };

      const frame = (now: number) => {
        raf = requestAnimationFrame(frame);
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        time += dt;
        const ease = Math.min(1, dt * 2.5);
        pointer.x += (pointer.tx - pointer.x) * ease;
        pointer.y += (pointer.ty - pointer.y) * ease;
        render(time, dt);
      };

      const onPointerMove = (e: PointerEvent) => {
        pointer.tx = (e.clientX / window.innerWidth - 0.5) * 2;
        pointer.ty = (e.clientY / window.innerHeight - 0.5) * 2;
      };

      const observer = new ResizeObserver(resize);
      observer.observe(mount);
      resize();

      if (!reduceMotion) window.addEventListener("pointermove", onPointerMove, { passive: true });
      raf = requestAnimationFrame(frame);

      cleanup = () => {
        cancelAnimationFrame(raf);
        observer.disconnect();
        window.removeEventListener("pointermove", onPointerMove);
        removeExtras();
        disposables.forEach((item) => item.dispose());
        renderer.dispose();
        renderer.forceContextLoss();
        renderer.domElement.remove();
      };
    };

    start().catch((error) => console.error("Gagal memuat animasi:", error));

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [theme]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ background: theme === "dark" ? "#01030a" : "linear-gradient(180deg,#9eafd1 0%,#e8edf7 100%)" }}
    >
      <div ref={mountRef} className="absolute inset-0" />
    </div>
  );
}

function DraggableDock({ children }: { children: React.ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef({ x: 0, y: 0 });
  const openRef = useRef(false);
  const movedRef = useRef(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const media = window.matchMedia(DOCK_MOBILE_QUERY);
    let zoom = getBodyZoom();
    let lastWidth = window.innerWidth;
    let raf = 0;
    let timer: number | undefined;
    let drag: DragState | null = null;

    try {
      const raw = localStorage.getItem(DOCK_STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (
          typeof saved?.x === "number" &&
          typeof saved?.y === "number" &&
          Math.abs(saved.x) < window.innerWidth &&
          Math.abs(saved.y) < window.innerHeight
        ) {
          offsetRef.current = { x: saved.x, y: saved.y };
        }
      }
    } catch {
      localStorage.removeItem(DOCK_STORAGE_KEY);
    }

    const save = () => {
      try {
        localStorage.setItem(DOCK_STORAGE_KEY, JSON.stringify(offsetRef.current));
      } catch {}
    };

    const render = (animate: boolean) => {
      const active = media.matches && !openRef.current;
      const { x, y } = active ? offsetRef.current : { x: 0, y: 0 };
      root.style.transition = animate ? "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)" : "none";
      root.style.transform = x || y ? `translate3d(${x / zoom}px, ${y / zoom}px, 0)` : "none";
    };

    const isPanelOpen = () => {
      const nodes = Array.from(root.querySelectorAll("*"));
      for (const node of nodes) {
        const r = node.getBoundingClientRect();
        if (r.width < 200 || r.height < 200) continue;
        if (r.right <= 0 || r.bottom <= 0 || r.left >= window.innerWidth || r.top >= window.innerHeight) continue;
        const s = getComputedStyle(node);
        if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity) < 0.05) continue;
        return true;
      }
      return false;
    };

    const sync = () => {
      if (drag?.active) return;
      if (!media.matches) {
        openRef.current = false;
        render(false);
        return;
      }
      const open = isPanelOpen();
      if (open !== openRef.current) {
        openRef.current = open;
        render(true);
      }
    };

    const schedule = () => {
      if (drag?.active) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(sync);
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, 420);
    };

    const findLauncher = (target: Element) => {
      let el: Element | null = target;
      let found: Element | null = null;
      while (el && el !== root) {
        const r = el.getBoundingClientRect();
        if (r.width > 110 || r.height > 110) break;
        if (r.width >= 24 && r.height >= 24) found = el;
        el = el.parentElement;
      }
      return found;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (!media.matches || e.touches.length !== 1 || openRef.current) return;
      const target = e.target as Element | null;
      if (!target) return;
      if (isPanelOpen()) {
        openRef.current = true;
        render(true);
        return;
      }
      const launcher = findLauncher(target);
      if (!launcher) return;
      zoom = getBodyZoom();
      const touch = e.touches[0];
      drag = {
        id: touch.identifier,
        startX: touch.clientX,
        startY: touch.clientY,
        originX: offsetRef.current.x,
        originY: offsetRef.current.y,
        rect: launcher.getBoundingClientRect(),
        active: false,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const current = drag;
      if (!current) return;
      const touch = Array.from(e.touches).find((t) => t.identifier === current.id);
      if (!touch) return;
      const dx = touch.clientX - current.startX;
      const dy = touch.clientY - current.startY;
      if (!current.active) {
        if (Math.hypot(dx, dy) < 8) return;
        current.active = true;
        movedRef.current = true;
        root.style.willChange = "transform";
      }
      if (e.cancelable) e.preventDefault();
      const { rect } = current;
      const nextX = clamp(dx, DOCK_MARGIN - rect.left, window.innerWidth - DOCK_MARGIN - rect.right);
      const nextY = clamp(dy, DOCK_MARGIN - rect.top, window.innerHeight - DOCK_MARGIN - rect.bottom);
      offsetRef.current = { x: current.originX + nextX, y: current.originY + nextY };
      render(false);
    };

    const onTouchEnd = (e: TouchEvent) => {
      const current = drag;
      if (!current) return;
      drag = null;
      root.style.willChange = "";
      if (!current.active) return;
      if (e.cancelable) e.preventDefault();

      const shiftX = offsetRef.current.x - current.originX;
      const left = current.rect.left + shiftX;
      const centerX = left + current.rect.width / 2;
      const snapLeft = centerX < window.innerWidth / 2;
      const targetLeft = snapLeft
        ? DOCK_MARGIN
        : window.innerWidth - DOCK_MARGIN - current.rect.width;

      offsetRef.current = { x: offsetRef.current.x + (targetLeft - left), y: offsetRef.current.y };
      render(true);
      save();
      window.setTimeout(() => {
        movedRef.current = false;
      }, 350);
    };

    const onResize = () => {
      zoom = getBodyZoom();
      if (window.innerWidth !== lastWidth) {
        lastWidth = window.innerWidth;
        offsetRef.current = { x: 0, y: 0 };
        localStorage.removeItem(DOCK_STORAGE_KEY);
        render(true);
      }
      schedule();
    };

    const onMediaChange = () => {
      render(false);
      schedule();
    };

    const onTransition = (e: Event) => {
      if (e.target !== root) schedule();
    };

    const observer = new MutationObserver((records) => {
      if (records.every((r) => r.type === "attributes" && r.target === root)) return;
      schedule();
    });

    root.addEventListener("touchstart", onTouchStart, { passive: true });
    root.addEventListener("touchmove", onTouchMove, { passive: false });
    root.addEventListener("touchend", onTouchEnd, { passive: false });
    root.addEventListener("touchcancel", onTouchEnd, { passive: false });
    root.addEventListener("transitionend", onTransition);
    root.addEventListener("animationend", onTransition);
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    media.addEventListener("change", onMediaChange);
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style"],
    });

    render(false);
    schedule();

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      observer.disconnect();
      root.removeEventListener("touchstart", onTouchStart);
      root.removeEventListener("touchmove", onTouchMove);
      root.removeEventListener("touchend", onTouchEnd);
      root.removeEventListener("touchcancel", onTouchEnd);
      root.removeEventListener("transitionend", onTransition);
      root.removeEventListener("animationend", onTransition);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      media.removeEventListener("change", onMediaChange);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className="chatbot-dock pointer-events-none fixed inset-0"
      style={{ zIndex: 9990 }}
      onClickCapture={(e) => {
        if (movedRef.current) {
          e.preventDefault();
          e.stopPropagation();
          movedRef.current = false;
        }
      }}
    >
      {children}
    </div>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = normalizePath(usePathname() || "/");

  const [isMounted, setIsMounted] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [language, setLanguage] = useState<LangCode>("id");
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [expandedMenu, setExpandedMenu] = useState<string | null>(null);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const autoCollapsedRef = useRef(false);

  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [introPhase, setIntroPhase] = useState<IntroPhase>("idle");
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  useIdleLogout(isMounted && isLoggedIn);
  const isTranslating = usePageAutoTranslate(isMounted, language, pathname);

  const [loginMethod, setLoginMethod] = useState<LoginMethod>("email");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [registerForm, setRegisterForm] = useState<{
    name: string;
    job: string;
    products: ProductOption[];
  }>({
    name: "",
    job: "",
    products: [],
  });
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [registerSuccess, setRegisterSuccess] = useState(false);
  const [generatedWaUrl, setGeneratedWaUrl] = useState<string>("");

  const [usersLoading, setUsersLoading] = useState(false);
  const [totalUsers, setTotalUsers] = useState(0);

  const isAdmin = currentUser?.authority === "Admin";
  const currentMenu = activeMenu ?? DEFAULT_MENU;
  const directWaUrl = useMemo(() => buildDirectWhatsAppUrl(), []);

  const allowedMenus = useMemo(
    () => Object.keys(menuData).filter((m) => !ADMIN_ONLY_MENUS.includes(m) || isAdmin),
    [isAdmin]
  );

  useEffect(() => {
    try {
      let storedLoginStatus = localStorage.getItem(STORAGE_KEYS.loggedIn);
      let storedUserData = localStorage.getItem(STORAGE_KEYS.user);

      if (storedLoginStatus === "true" && isSessionExpired()) {
        clearSessionCache();
        storedLoginStatus = null;
        storedUserData = null;
        setSessionNotice(SESSION_EXPIRED_MESSAGE);
      } else if (sessionStorage.getItem(SESSION_EXPIRED_FLAG)) {
        sessionStorage.removeItem(SESSION_EXPIRED_FLAG);
        setSessionNotice(SESSION_EXPIRED_MESSAGE);
      }

      if (storedLoginStatus === "true" && storedUserData) {
        setCurrentUser(JSON.parse(storedUserData));
        setIsLoggedIn(true);
      }
      const preferCollapsed = localStorage.getItem(STORAGE_KEYS.sidebarCollapsed) === "true";
      const landingOnHome = isHomePath(normalizePath(window.location.pathname));
      if (storedLoginStatus === "true" && storedUserData && landingOnHome && !preferCollapsed) {
        autoCollapsedRef.current = true;
        setIsSidebarCollapsed(true);
      } else {
        setIsSidebarCollapsed(preferCollapsed);
      }
      if (localStorage.getItem(STORAGE_KEYS.theme) === "light") setTheme("light");

      const savedLang = localStorage.getItem(STORAGE_KEYS.language);
      if (savedLang === "id" || savedLang === "en" || savedLang === "ja" || savedLang === "ko") {
        setLanguage(savedLang);
      }
    } catch {
      localStorage.removeItem(STORAGE_KEYS.loggedIn);
      localStorage.removeItem(STORAGE_KEYS.user);
    } finally {
      setIsMounted(true);
    }
  }, []);

  useEffect(() => {
    if (!isMounted) return;
    applyTheme(theme);
  }, [theme, isMounted]);

  useEffect(() => {
    const onThemeEvent = (e: Event) => {
      const next = (e as CustomEvent<{ theme?: ThemeMode }>).detail?.theme;
      if (next === "light" || next === "dark") {
        setTheme((prev) => (prev === next ? prev : next));
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (
        e.key &&
        (LEGACY_THEME_KEYS as readonly string[]).includes(e.key) &&
        (e.newValue === "light" || e.newValue === "dark")
      ) {
        setTheme(e.newValue);
      }
      if (
        e.key === STORAGE_KEYS.language &&
        (e.newValue === "id" || e.newValue === "en" || e.newValue === "ja" || e.newValue === "ko")
      ) {
        setLanguage(e.newValue);
      }
    };
    window.addEventListener("themechange", onThemeEvent);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("themechange", onThemeEvent);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (!isMounted || !isLoggedIn) return;
    if (isHomePath(pathname)) {
      setIsSidebarCollapsed((prev) => {
        if (!prev) autoCollapsedRef.current = true;
        return true;
      });
    } else if (autoCollapsedRef.current) {
      autoCollapsedRef.current = false;
      setIsSidebarCollapsed(localStorage.getItem(STORAGE_KEYS.sidebarCollapsed) === "true");
    }
  }, [pathname, isMounted, isLoggedIn]);

  useEffect(() => {
    if (!isMounted || !isLoggedIn) return;
    setActiveMenu((prev) =>
      resolveActiveMenu(pathname, prev ?? localStorage.getItem(STORAGE_KEYS.activeMenu), allowedMenus)
    );
  }, [pathname, isMounted, isLoggedIn, allowedMenus]);

  useEffect(() => {
    if (activeMenu) localStorage.setItem(STORAGE_KEYS.activeMenu, activeMenu);
  }, [activeMenu]);

  useEffect(() => {
    setExpandedMenu(findParentSubMenu(menuData[currentMenu], pathname));
  }, [currentMenu, pathname]);

  useEffect(() => {
    setIsSidebarOpen(false);
    setIsProfileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (isMounted && isLoggedIn && pathname === "/") router.replace(DEFAULT_ROUTE);
  }, [isMounted, isLoggedIn, pathname, router]);

  useEffect(() => {
    if (!isProfileOpen) return;
    const onClick = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setIsProfileOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setIsProfileOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [isProfileOpen]);

  useEffect(() => {
    if (!isRegisterModalOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRegisterModal();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isRegisterModalOpen]);

  useEffect(() => {
    if (!isLoggedIn) return;
    const controller = new AbortController();
    (async () => {
      setUsersLoading(true);
      try {
        const response = await fetch("/api/users", { signal: controller.signal });
        if (response.ok) {
          const users = await response.json();
          setTotalUsers(Array.isArray(users) ? users.length : 0);
        }
      } catch (error) {
        if ((error as Error).name !== "AbortError") console.error("Gagal mengambil data user:", error);
      } finally {
        setUsersLoading(false);
      }
    })();
    return () => controller.abort();
  }, [isLoggedIn]);

  const toggleTheme = () => {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
    applyTheme(next);
    try {
      localStorage.setItem(STORAGE_KEYS.theme, next);
    } catch {}
  };

  const handleLanguageChange = (next: LangCode) => {
    setLanguage(next);
    try {
      localStorage.setItem(STORAGE_KEYS.language, next);
    } catch {}
  };

  const handleHeaderMenuClick = (menu: string) => {
    setActiveMenu(menu);
    if (isSidebarCollapsed) {
      autoCollapsedRef.current = false;
      setIsSidebarCollapsed(false);
      localStorage.setItem(STORAGE_KEYS.sidebarCollapsed, "false");
    }
    if (window.innerWidth < 768) setIsSidebarOpen(true);
  };

  const toggleSidebarCollapse = () => {
    const next = !isSidebarCollapsed;
    autoCollapsedRef.current = false;
    localStorage.setItem(STORAGE_KEYS.sidebarCollapsed, String(next));
    setIsSidebarCollapsed(next);
  };

  const toggleSubMenu = (label: string) => {
    setExpandedMenu((prev) => (prev === label ? null : label));
  };

  const activeUser = useMemo(
    () =>
      currentUser
        ? {
            NickName: currentUser.name ? currentUser.name.split(" ")[0] : "User",
            Full_Name: currentUser.name || "-",
            Username: currentUser.username || getUsernameFromEmail(currentUser.email) || "-",
            Level: currentUser.authority || "User",
            Phone: currentUser.phone || "-",
            Email: currentUser.email || "-",
            ID_no: `UID-${currentUser.id}`,
          }
        : null,
    [currentUser]
  );

  const persistLogin = useCallback((user: AppUser) => {
    touchActivity();
    setSessionNotice(null);
    setIntroPhase("playing");
    setIsLoggedIn(true);
    setCurrentUser(user);
    localStorage.setItem(STORAGE_KEYS.loggedIn, "true");
    localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
    localStorage.setItem(STORAGE_KEYS.activeMenu, DEFAULT_MENU);
    setActiveMenu(DEFAULT_MENU);
  }, []);

  const handleIntroReveal = useCallback(() => {
    setIntroPhase((phase) => (phase === "playing" ? "reveal" : phase));
  }, []);

  const handleIntroFinish = useCallback(() => {
    setIntroPhase("idle");
  }, []);

  const handleLoginMethodChange = (method: LoginMethod) => {
    setLoginMethod(method);
    setLoginError(null);
  };

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoginError(null);

    const identifier = (loginMethod === "email" ? email : username).trim().toLowerCase();

    if (!identifier || !password) {
      setLoginError(
        loginMethod === "email"
          ? "Email dan kata sandi wajib diisi."
          : "Username dan kata sandi wajib diisi."
      );
      return;
    }

    setLoginLoading(true);
    try {
      const response = await fetch("/api/users?action=login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: loginMethod, identifier, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Gagal terhubung ke server.");

      persistLogin(result as AppUser);
      setPassword("");
      router.push(DEFAULT_ROUTE);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Terjadi kesalahan pada sistem.");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleBypassLogin = async () => {
    const response = await fetch("/api/users?action=login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ devBypass: true }),
    });
    if (!response.ok) {
      setLoginError("Bypass gagal. Pastikan tabel app_sessions sudah dibuat.");
      return;
    }
    persistLogin((await response.json()) as AppUser);
    router.push(DEFAULT_ROUTE);
  };

  const handleLogout = () => {
    setIntroPhase("idle");
    setIsLoggedIn(false);
    setCurrentUser(null);
    localStorage.removeItem(STORAGE_KEYS.loggedIn);
    localStorage.removeItem(STORAGE_KEYS.user);
    localStorage.removeItem(STORAGE_KEYS.activeMenu);
    clearSessionCache();

    setLoginMethod("email");
    setEmail("");
    setUsername("");
    setPassword("");
    setLoginError(null);
    setActiveMenu(null);
    setIsSidebarOpen(false);
    setIsProfileOpen(false);
    router.push("/");
  };

  const openRegisterModal = () => {
    setRegisterError(null);
    setRegisterSuccess(false);
    setGeneratedWaUrl("");
    setIsRegisterModalOpen(true);
  };

  const closeRegisterModal = () => {
    setIsRegisterModalOpen(false);
    setRegisterSuccess(false);
    setRegisterError(null);
    setGeneratedWaUrl("");
    setRegisterForm({ name: "", job: "", products: [] });
  };

  const toggleProductSelection = (product: ProductOption) => {
    setRegisterForm((prev) => ({
      ...prev,
      products: prev.products.includes(product)
        ? prev.products.filter((item) => item !== product)
        : [...prev.products, product],
    }));
  };

  const handleRegisterSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setRegisterError(null);

    const trimmedName = registerForm.name.trim();
    const trimmedJob = registerForm.job.trim();

    if (!trimmedName || !trimmedJob) {
      setRegisterError("Nama lengkap dan pekerjaan wajib diisi.");
      return;
    }

    if (registerForm.products.length === 0) {
      setRegisterError("Pilih minimal satu produk yang diminati.");
      return;
    }

    const message = [
      "Halo Tim Transindo AIOT Studio, saya ingin mendaftar akun baru:",
      "",
      `- Nama: ${trimmedName}`,
      `- Pekerjaan: ${trimmedJob}`,
      `- Produk yang diminati: ${registerForm.products.join(", ")}`,
      "",
      "Mohon informasi lebih lanjut. Terima kasih.",
    ].join("\n");

    const waUrl = `https://wa.me/${WHATSAPP_TARGET}?text=${encodeURIComponent(message)}`;
    setGeneratedWaUrl(waUrl);
    setRegisterSuccess(true);
    window.open(waUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <html lang={language} data-theme={theme} suppressHydrationWarning>
      <head>
        <title>TRANSINDO AIOT STUDIO</title>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&display=swap"
        />
        <link
          rel="icon"
          type="image/svg+xml"
          href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none'%3E%3Cpath d='M5.5 4.8C5.5 3.6 6.8 2.9 7.8 3.5L15.6 8.2C16.5 8.7 16.5 10.1 15.6 10.6L11.4 13.1C10.5 13.6 9.3 13.6 8.4 13.1L6.3 11.8C5.8 11.5 5.5 11 5.5 10.4V4.8Z' fill='%235BA4D9'/%3E%3Cpath d='M5.5 13.6C5.5 13 5.8 12.5 6.3 12.2L8.4 10.9C9.3 10.4 10.5 10.4 11.4 10.9L15.6 13.4C16.5 13.9 16.5 15.3 15.6 15.8L7.8 20.5C6.8 21.1 5.5 20.4 5.5 19.2V13.6Z' fill='%23EE3B24'/%3E%3Cpath d='M11.4 10.9L15.6 8.2L19.8 10.7C20.8 11.3 20.8 12.7 19.8 13.3L15.6 15.8L11.4 13.1C10.5 12.6 10.5 11.4 11.4 10.9Z' fill='%23626B9E'/%3E%3C/svg%3E"
        />
        <style>{`
          :root, html.light {
            --app-bg: #f4f7fb;
            --app-surface: #ffffff;
            --app-text: #0f172a;
            --app-muted: #475569;
            --app-border: #e2e8f0;
            color-scheme: light;
          }
          html.dark {
            --app-bg: #05080f;
            --app-surface: #0b1220;
            --app-text: #f1f5f9;
            --app-muted: #94a3b8;
            --app-border: #1e293b;
            color-scheme: dark;
          }
          @media screen and (max-width: 768px) {
            .mobile-zoom { zoom: 0.75; }
          }
          .font-display { font-family: "Space Grotesk", ui-sans-serif, system-ui, sans-serif; }
          :where(.chatbot-dock) > * { pointer-events: auto; }
          .custom-scrollbar::-webkit-scrollbar { width: 6px; height: 6px; }
          .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
          .custom-scrollbar::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 9999px; }
          .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
          .dark .custom-scrollbar::-webkit-scrollbar-thumb { background: #1e3a4a; }
          .dark .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #22d3ee; }
          .no-scrollbar::-webkit-scrollbar { display: none; }
          .no-scrollbar { scrollbar-width: none; }
          .app-page-root {
            color: var(--app-text);
          }
          html.dark .app-page-root {
            color: var(--app-text);
          }
          html.dark .app-page-root .bg-white {
            background-color: var(--app-surface) !important;
          }
          html.dark .app-page-root .bg-slate-50,
          html.dark .app-page-root .bg-gray-50 {
            background-color: #080f1d !important;
          }
          html.dark .app-page-root .bg-slate-200,
          html.dark .app-page-root .bg-gray-200 {
            background-color: #1e293b !important;
          }
          html.dark .app-page-root .bg-slate-100,
          html.dark .app-page-root .bg-gray-100 {
            background-color: #111b2e !important;
          }
          html.dark .app-page-root .text-slate-900,
          html.dark .app-page-root .text-gray-900,
          html.dark .app-page-root .text-slate-800,
          html.dark .app-page-root .text-gray-800 {
            color: #f1f5f9 !important;
          }
          html.dark .app-page-root .text-slate-700,
          html.dark .app-page-root .text-gray-700,
          html.dark .app-page-root .text-slate-600,
          html.dark .app-page-root .text-gray-600 {
            color: #cbd5e1 !important;
          }
          html.dark .app-page-root .text-slate-500,
          html.dark .app-page-root .text-gray-500 {
            color: #94a3b8 !important;
          }
          html.dark .app-page-root .border-slate-200,
          html.dark .app-page-root .border-gray-200,
          html.dark .app-page-root .border-slate-100,
          html.dark .app-page-root .border-gray-100 {
            border-color: var(--app-border) !important;
          }
          html.dark .app-page-root input,
          html.dark .app-page-root select,
          html.dark .app-page-root textarea {
            background-color: #0f172a;
            color: #f1f5f9;
            border-color: #334155;
          }
        `}</style>
      </head>

      <body className="bg-[#f4f7fb] text-slate-900 dark:bg-[#05080f] dark:text-slate-100 font-sans antialiased mobile-zoom transition-colors duration-300">
        {!isMounted ? (
          <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#f4f7fb] dark:bg-[#05080f]">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-200 dark:shadow-cyan-500/20">
              <Loader2 className="h-6 w-6 text-white animate-spin" />
            </div>
            <span className="text-indigo-600 dark:text-cyan-300 text-xs font-bold tracking-[0.3em] uppercase animate-pulse">
              Memuat Sistem...
            </span>
          </div>
        ) : !isLoggedIn ? (
          <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 relative overflow-hidden">
            <SceneBackground theme={theme} />

            <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
              <LanguageSwitcher language={language} isTranslating={isTranslating} onChange={handleLanguageChange} />
              <ThemeToggle theme={theme} onToggle={toggleTheme} />
            </div>

            <div className="relative z-10 w-full max-w-md">
              <div className="relative overflow-hidden bg-white/75 dark:bg-slate-900/70 backdrop-blur-xl border border-white/70 dark:border-cyan-400/20 ring-1 ring-slate-200/70 dark:ring-white/5 p-8 sm:p-10 rounded-3xl shadow-2xl shadow-indigo-200/40 dark:shadow-cyan-500/10">
                <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400 to-transparent" />

                <div className="flex flex-col items-center text-center mb-8 select-none">
                  <div className="h-16 w-16 mb-4 rounded-2xl bg-slate-900/5 dark:bg-white/5 border border-slate-200/80 dark:border-cyan-400/20 flex items-center justify-center shadow-lg shadow-cyan-500/10">
                    <BrandMark className="w-10 h-10 drop-shadow-[0_4px_12px_rgba(56,189,248,0.3)]" />
                  </div>

                  <h1 className="flex flex-col items-center leading-none">
                    <span className="font-display text-2xl sm:text-3xl font-bold tracking-wider bg-gradient-to-r from-cyan-500 via-blue-600 to-indigo-600 dark:from-cyan-300 dark:via-sky-400 dark:to-indigo-400 bg-clip-text text-transparent">
                      TRANSINDO
                    </span>
                    <span className="font-display mt-1.5 text-xs sm:text-sm font-bold tracking-[0.26em] bg-gradient-to-r from-slate-500 via-cyan-600 to-blue-600 dark:from-slate-400 dark:via-cyan-400 dark:to-blue-400 bg-clip-text text-transparent uppercase">
                      AIOT STUDIO
                    </span>
                  </h1>

                  <p className="mt-3 text-sm text-slate-500 dark:text-slate-400 font-medium">
                    Silakan masuk menggunakan email atau username.
                  </p>
                </div>

                {sessionNotice && !loginError && (
                  <div
                    role="status"
                    className="mb-6 flex items-start gap-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-4 text-sm text-amber-700 dark:text-amber-300"
                  >
                    <Clock className="h-5 w-5 shrink-0" />
                    <p className="font-semibold">{sessionNotice}</p>
                  </div>
                )}

                {loginError && (
                  <div className="mb-6 flex items-start gap-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 p-4 text-sm text-red-600 dark:text-red-300 animate-in fade-in slide-in-from-top-2 duration-300">
                    <AlertCircle className="h-5 w-5 shrink-0" />
                    <p className="font-semibold">{loginError}</p>
                  </div>
                )}

                <form onSubmit={handleLogin} className="flex flex-col gap-5">
                  <div className="flex flex-col gap-2">
                    <span className={labelClass}>Masuk Dengan</span>
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/70 p-1 border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => handleLoginMethodChange("email")}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-all ${
                          loginMethod === "email"
                            ? "bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-950 dark:text-cyan-300 dark:ring-cyan-400/30"
                            : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                        }`}
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Email
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLoginMethodChange("username")}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-all ${
                          loginMethod === "username"
                            ? "bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-950 dark:text-cyan-300 dark:ring-cyan-400/30"
                            : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                        }`}
                      >
                        <User className="h-3.5 w-3.5" />
                        Username
                      </button>
                    </div>
                  </div>

                  <label className="flex flex-col gap-2 text-sm">
                    <span className={labelClass}>
                      {loginMethod === "email" ? "Alamat Email" : "Username"}
                    </span>
                    <div className="relative">
                      {loginMethod === "email" ? (
                        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      ) : (
                        <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      )}
                      <input
                        type={loginMethod === "email" ? "email" : "text"}
                        required
                        autoComplete={loginMethod === "email" ? "email" : "username"}
                        value={loginMethod === "email" ? email : username}
                        onChange={(e) =>
                          loginMethod === "email"
                            ? setEmail(e.target.value)
                            : setUsername(e.target.value)
                        }
                        className={`${inputClass} pl-10 py-3`}
                        placeholder={
                          loginMethod === "email" ? "contoh@email.com" : "contoh: budi.santoso"
                        }
                      />
                    </div>
                  </label>

                  <label className="flex flex-col gap-2 text-sm">
                    <span className={labelClass}>Kata Sandi</span>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className={`${inputClass} pl-10 pr-11 py-3`}
                        placeholder="••••••••"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:text-cyan-300 dark:hover:bg-cyan-400/10 transition-colors"
                        title={showPassword ? "Sembunyikan" : "Tampilkan"}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </label>

                  <div className="flex flex-col gap-3 mt-3">
                    <button
                      type="submit"
                      disabled={loginLoading}
                      className="w-full rounded-xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-violet-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-200 dark:shadow-cyan-500/20 hover:shadow-xl hover:shadow-indigo-300 dark:hover:shadow-cyan-400/30 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-70 disabled:cursor-not-allowed disabled:hover:translate-y-0 transition-all flex justify-center items-center uppercase tracking-wider"
                    >
                      {loginLoading ? (
                        <span className="flex items-center gap-2">
                          <Loader2 className="animate-spin h-4 w-4" /> Memeriksa...
                        </span>
                      ) : (
                        "Masuk"
                      )}
                    </button>

                    {process.env.NODE_ENV === "development" && (
                      <button
                        type="button"
                        onClick={handleBypassLogin}
                        className="w-full rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-4 py-2.5 text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/20 transition-all flex justify-center items-center gap-2 uppercase tracking-wider"
                      >
                        <Zap className="h-3.5 w-3.5" /> Bypass Dev Login (Admin)
                      </button>
                    )}

                    <div className="flex items-center gap-3 my-1">
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">atau</span>
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                    </div>

                    <button
                      type="button"
                      onClick={openRegisterModal}
                      className="w-full rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-300 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:border-emerald-400/50 dark:hover:text-emerald-300 dark:hover:bg-emerald-400/10 transition-all flex justify-center items-center gap-2 shadow-sm"
                    >
                      <MessageCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      Belum punya akun? Daftar Sekarang
                    </button>
                  </div>
                </form>
              </div>
              <p className="mt-6 text-center text-[11px] font-medium text-slate-400 dark:text-slate-500">
                © {new Date().getFullYear()} TRANSINDO · All rights reserved
              </p>
            </div>

            {isRegisterModalOpen && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-black/70 backdrop-blur-sm animate-in fade-in duration-200"
                onClick={closeRegisterModal}
              >
                <div
                  className="w-full max-w-md relative max-h-[90vh] overflow-y-auto custom-scrollbar rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-cyan-400/20 shadow-2xl dark:shadow-cyan-500/10"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={closeRegisterModal}
                    className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 transition-colors rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 z-10"
                    aria-label="Tutup modal"
                  >
                    <X className="h-5 w-5" />
                  </button>

                  {registerSuccess ? (
                    <div className="p-8 text-center flex flex-col items-center gap-5 animate-in zoom-in-95 duration-300">
                      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-400/30 mt-2">
                        <CheckCircle2 className="h-8 w-8 text-emerald-600 dark:text-emerald-400" />
                      </div>
                      <div className="space-y-2">
                        <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                          Formulir Siap Dikirim ke WhatsApp
                        </h2>
                        <p className="text-slate-500 dark:text-slate-400 text-sm font-medium">
                          WhatsApp ke nomor <span className="font-semibold text-slate-800 dark:text-slate-200">085163657641</span> telah dibuka dengan data Anda. Silakan tekan tombol Kirim di aplikasi WhatsApp.
                        </p>
                      </div>

                      <div className="w-full flex flex-col gap-2.5 mt-1">
                        <a
                          href={generatedWaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white px-4 py-3 text-sm font-bold hover:bg-emerald-700 transition-colors shadow-md"
                        >
                          <MessageCircle className="h-4 w-4" />
                          Buka WhatsApp Sekarang
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={closeRegisterModal}
                          className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-4 py-2.5 text-sm font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                        >
                          Tutup
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-7 sm:p-8 flex flex-col gap-5 animate-in zoom-in-95 duration-300">
                      <div className="flex flex-col gap-1.5 text-center mt-1">
                        <div className="mx-auto mb-1 h-12 w-12 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-400/30 flex items-center justify-center">
                          <MessageCircle className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                        </div>
                        <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                          Daftar Akun Baru
                        </h2>
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                          Isi formulir singkat di bawah, data akan diteruskan otomatis ke WhatsApp admin (<span className="font-semibold text-slate-700 dark:text-slate-200">085163657641</span>).
                        </p>
                      </div>

                      {registerError && (
                        <div className="flex items-start gap-2.5 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 p-3.5 text-xs text-red-600 dark:text-red-300 font-semibold">
                          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                          <span>{registerError}</span>
                        </div>
                      )}

                      <form onSubmit={handleRegisterSubmit} className="flex flex-col gap-4">
                        <label className="flex flex-col gap-1.5 text-sm">
                          <span className={labelClass}>
                            Nama Lengkap <span className="text-red-500">*</span>
                          </span>
                          <div className="relative">
                            <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                            <input
                              type="text"
                              required
                              value={registerForm.name}
                              onChange={(e) => setRegisterForm({ ...registerForm, name: e.target.value })}
                              placeholder="Masukkan nama Anda"
                              className={`${inputClass} pl-10`}
                            />
                          </div>
                        </label>

                        <label className="flex flex-col gap-1.5 text-sm">
                          <span className={labelClass}>
                            Pekerjaan / Jabatan <span className="text-red-500">*</span>
                          </span>
                          <div className="relative">
                            <Briefcase className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                            <input
                              type="text"
                              required
                              value={registerForm.job}
                              onChange={(e) => setRegisterForm({ ...registerForm, job: e.target.value })}
                              placeholder="Contoh: Engineering Manager / Staff Produksi"
                              className={`${inputClass} pl-10`}
                            />
                          </div>
                        </label>

                        <div className="flex flex-col gap-2 text-sm">
                          <span className={labelClass}>
                            Produk yang Diminati <span className="text-red-500">*</span>
                          </span>
                          <div className="grid grid-cols-2 gap-2.5">
                            {PRODUCT_OPTIONS.map((product) => {
                              const selected = registerForm.products.includes(product);
                              return (
                                <button
                                  key={product}
                                  type="button"
                                  onClick={() => toggleProductSelection(product)}
                                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-sm font-semibold transition-all ${
                                    selected
                                      ? "bg-indigo-50 border-indigo-500 text-indigo-700 ring-2 ring-indigo-100 dark:bg-cyan-400/10 dark:border-cyan-400 dark:text-cyan-200 dark:ring-cyan-400/15"
                                      : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-white hover:border-slate-300 dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:border-slate-600"
                                  }`}
                                >
                                  <span>{product}</span>
                                  <span
                                    className={`h-4 w-4 rounded-md border flex items-center justify-center ${
                                      selected
                                        ? "bg-indigo-600 border-indigo-600 text-white dark:bg-cyan-400 dark:border-cyan-400 dark:text-slate-950"
                                        : "border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900"
                                    }`}
                                  >
                                    {selected && <Check className="h-3 w-3" />}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <button
                          type="submit"
                          className="mt-2 w-full rounded-xl bg-emerald-600 text-white px-4 py-3 text-sm font-bold hover:bg-emerald-700 shadow-md shadow-emerald-200 dark:shadow-emerald-500/20 transition-all flex justify-center items-center gap-2"
                        >
                          <MessageCircle className="h-4 w-4" />
                          Kirim Formulir ke WhatsApp
                        </button>

                        <div className="flex items-center gap-3">
                          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                            atau
                          </span>
                          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                        </div>

                        <a
                          href={directWaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 px-4 py-2.5 text-xs font-semibold transition-all flex justify-center items-center gap-1.5"
                        >
                          Langsung Buka WhatsApp &amp; Isi Format di Chat
                          <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                        </a>
                      </form>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            <AppBackdrop />

            <div className="relative z-10 min-h-screen flex flex-col" style={INTRO_STYLES[introPhase]}>
              <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 dark:border-cyan-400/10 bg-white/80 dark:bg-[#070b14]/80 backdrop-blur-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-cyan-400/60 to-transparent" />
                <div className="w-full px-3 md:px-6 h-16 flex items-center justify-between gap-2 md:gap-4">
                  <div className="flex items-center gap-2 md:gap-3 shrink-0">
                    <button
                      className="md:hidden text-slate-500 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-cyan-300 transition-colors p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                      onClick={() => setIsSidebarOpen(true)}
                      aria-label="Buka menu"
                    >
                      <Menu className="w-5 h-5" />
                    </button>

                    <button
                      className="hidden md:flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-cyan-300 hover:bg-indigo-50 dark:hover:bg-cyan-400/10 transition-colors p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-indigo-200 dark:hover:border-cyan-400/40"
                      onClick={toggleSidebarCollapse}
                      title={isSidebarCollapsed ? "Tampilkan Sidebar" : "Sembunyikan Sidebar"}
                    >
                      {isSidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
                    </button>

                    <Link href={DEFAULT_ROUTE} className="flex items-center gap-3 group select-none">
                      <div className="relative h-9 w-9 flex items-center justify-center group-hover:scale-105 transition-transform duration-300">
                        <BrandMark className="w-8 h-8 drop-shadow-[0_2px_8px_rgba(56,189,248,0.28)]" />
                      </div>

                      <div className="hidden sm:flex flex-col leading-none">
                        <span className="font-display text-base md:text-lg font-bold tracking-wider bg-gradient-to-r from-cyan-500 via-blue-500 to-indigo-500 dark:from-cyan-300 dark:via-sky-400 dark:to-indigo-400 bg-clip-text text-transparent">
                          TRANSINDO
                        </span>
                        <span className="font-display mt-0.5 text-[10px] md:text-[11px] font-bold tracking-[0.22em] bg-gradient-to-r from-slate-500 via-cyan-500 to-blue-500 dark:from-slate-400 dark:via-cyan-400 dark:to-blue-400 bg-clip-text text-transparent uppercase">
                          AIOT STUDIO
                        </span>
                      </div>
                    </Link>
                  </div>

                  <nav className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar">
                    {allowedMenus.map((menu) => {
                      const Icon = menuIcons[menu] ?? LayoutDashboard;
                      const isActive = currentMenu === menu;
                      return (
                        <button
                          key={menu}
                          type="button"
                          onClick={() => handleHeaderMenuClick(menu)}
                          className={`relative flex items-center gap-1.5 whitespace-nowrap py-2 px-3 rounded-lg text-[11px] md:text-xs font-bold uppercase tracking-wider transition-all duration-200 ${
                            isActive
                              ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100 dark:bg-cyan-400/10 dark:text-cyan-200 dark:ring-cyan-400/30 dark:shadow-[0_0_18px_-6px_rgba(34,211,238,0.7)]"
                              : "text-slate-500 hover:text-indigo-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:text-cyan-300 dark:hover:bg-white/5"
                          }`}
                        >
                          <Icon className={`h-4 w-4 ${isActive ? "text-indigo-600 dark:text-cyan-300" : "text-slate-400 dark:text-slate-500"}`} />
                          {menu}
                        </button>
                      );
                    })}
                  </nav>

                  <div className="flex items-center gap-2 md:gap-2.5 shrink-0">
                    <LanguageSwitcher language={language} isTranslating={isTranslating} onChange={handleLanguageChange} />

                    <ThemeToggle theme={theme} onToggle={toggleTheme} />

                    <div className="hidden lg:flex items-center gap-2 bg-emerald-50 dark:bg-emerald-400/10 border border-emerald-200 dark:border-emerald-400/30 text-emerald-700 dark:text-emerald-300 px-3 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-wider">
                      <span className="relative flex h-2 w-2">
                        <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                      </span>
                      <Users className="h-3.5 w-3.5" />
                      <span>{usersLoading ? "..." : `${totalUsers} Users`}</span>
                    </div>

                    {activeUser && (
                      <div className="relative" ref={profileRef}>
                        <button
                          type="button"
                          onClick={() => setIsProfileOpen((v) => !v)}
                          className={`flex items-center gap-2 border transition-all duration-200 pl-1 pr-2 md:pr-3 py-1 rounded-full shadow-sm ${
                            isProfileOpen
                              ? "border-indigo-300 bg-indigo-50 dark:border-cyan-400/50 dark:bg-cyan-400/10"
                              : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900/70 dark:hover:border-cyan-400/50 dark:hover:bg-cyan-400/10"
                          }`}
                        >
                          <div className="w-8 h-8 flex items-center justify-center rounded-full bg-gradient-to-br from-cyan-500 to-indigo-600 text-white font-bold text-xs uppercase">
                            {activeUser.NickName.charAt(0)}
                          </div>
                          <div className="text-left leading-tight hidden sm:block">
                            <div className="text-xs font-bold text-slate-800 dark:text-slate-100 capitalize">{activeUser.NickName}</div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">{activeUser.Level}</div>
                          </div>
                          <ChevronDown
                            className={`h-3.5 w-3.5 text-slate-400 transition-transform ${isProfileOpen ? "rotate-180" : ""}`}
                          />
                        </button>

                        {isProfileOpen && (
                          <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 rounded-2xl shadow-xl shadow-slate-200/80 dark:shadow-cyan-500/10 border border-slate-200 dark:border-cyan-400/20 z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
                            <div className="flex items-center gap-3 p-4 bg-gradient-to-br from-cyan-50 to-indigo-50 dark:from-cyan-400/10 dark:to-indigo-500/10 border-b border-slate-100 dark:border-slate-800">
                              <div className="w-10 h-10 flex items-center justify-center rounded-full bg-gradient-to-br from-cyan-500 to-indigo-600 text-white font-bold text-sm uppercase shadow">
                                {activeUser.NickName.charAt(0)}
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-slate-900 dark:text-white truncate">{activeUser.Full_Name}</div>
                                <span className="inline-block mt-0.5 rounded-full bg-indigo-100 dark:bg-cyan-400/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-cyan-300">
                                  {activeUser.Level}
                                </span>
                              </div>
                            </div>
                            <div className="p-4 space-y-3 text-xs">
                              {[
                                ["Username", activeUser.Username],
                                ["Email", activeUser.Email],
                                ["Phone", activeUser.Phone],
                                ["ID", activeUser.ID_no],
                              ].map(([k, v]) => (
                                <div key={k} className="flex flex-col gap-0.5">
                                  <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-wider">{k}</span>
                                  <span className="text-slate-800 dark:text-slate-200 font-semibold truncate">{v}</span>
                                </div>
                              ))}
                            </div>
                            <div className="border-t border-slate-100 dark:border-slate-800 p-2">
                              <button
                                onClick={handleLogout}
                                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                              >
                                <LogOut className="h-4 w-4" /> Logout
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </header>

              <div className="flex flex-1 relative">
                {isSidebarOpen && (
                  <div
                    className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-sm z-40 md:hidden animate-in fade-in duration-200"
                    onClick={() => setIsSidebarOpen(false)}
                  />
                )}

                <aside
                  className={`fixed inset-y-0 left-0 z-50 w-72 bg-white/90 dark:bg-[#070b14]/95 backdrop-blur-xl border-r border-slate-200/80 dark:border-cyan-400/10 shadow-xl md:shadow-none
                    md:sticky md:top-16 md:bottom-auto md:z-30 md:h-[calc(100vh-4rem)] md:translate-x-0 shrink-0 overflow-hidden
                    transition-all duration-300 ease-in-out
                    ${isSidebarCollapsed ? "md:w-0 md:border-r-0" : "md:w-64"}
                    ${isSidebarOpen ? "translate-x-0" : "-translate-x-full"}
                  `}
                >
                  <div className="w-72 md:w-64 h-full flex flex-col">
                    <div className="flex items-center justify-between px-4 pt-5 pb-3">
                      <div className="flex items-center gap-2">
                        {(() => {
                          const Icon = menuIcons[currentMenu] ?? LayoutDashboard;
                          return (
                            <div className="h-8 w-8 rounded-lg bg-indigo-50 dark:bg-cyan-400/10 ring-1 ring-indigo-100 dark:ring-cyan-400/25 flex items-center justify-center">
                              <Icon className="h-4 w-4 text-indigo-600 dark:text-cyan-300" />
                            </div>
                          );
                        })()}
                        <div className="leading-tight">
                          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">Menu</p>
                          <h2 className="font-display text-sm font-bold text-slate-800 dark:text-slate-100">{currentMenu}</h2>
                        </div>
                      </div>
                      <button
                        className="md:hidden text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 p-1.5 bg-slate-100 dark:bg-slate-800 rounded-lg"
                        onClick={() => setIsSidebarOpen(false)}
                        aria-label="Tutup menu"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="mx-4 mb-3 h-px bg-gradient-to-r from-slate-200 via-slate-100 to-transparent dark:from-cyan-400/25 dark:via-slate-800 dark:to-transparent" />

                    <nav className="flex-1 overflow-y-auto space-y-1 px-3 pb-6 custom-scrollbar">
                      {menuData[currentMenu]?.map((item, index) => {
                        if (item.locked) {
                          return (
                            <div
                              key={`${item.label}-${index}`}
                              aria-disabled="true"
                              title="Fitur terkunci"
                              className="flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium text-slate-400 dark:text-slate-500 opacity-60 cursor-not-allowed select-none"
                            >
                              <span>{item.label}</span>
                              <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                            </div>
                          );
                        }

                        if (item.subItems) {
                          const isExpanded = expandedMenu === item.label;
                          const hasActiveChild = item.subItems.some((s) => s.href === pathname);
                          return (
                            <div key={`${item.label}-${index}`}>
                              <button
                                onClick={() => toggleSubMenu(item.label)}
                                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg transition-all duration-200 text-sm ${
                                  hasActiveChild
                                    ? "text-indigo-700 dark:text-cyan-200 font-bold bg-indigo-50/60 dark:bg-cyan-400/10"
                                    : `hover:bg-slate-50 dark:hover:bg-white/5 ${getMenuTextColor(item.status, false)}`
                                }`}
                              >
                                <span>{item.label}</span>
                                <ChevronRight
                                  className={`h-4 w-4 transition-transform duration-200 ${
                                    isExpanded ? "rotate-90 text-indigo-600 dark:text-cyan-300" : "text-slate-400"
                                  }`}
                                />
                              </button>

                              <div
                                className={`grid transition-all duration-200 ease-in-out ${
                                  isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                                }`}
                              >
                                <div className="overflow-hidden">
                                  <div className="ml-4 mt-1 mb-2 space-y-0.5 border-l-2 border-slate-100 dark:border-slate-800 pl-2">
                                    {item.subItems.map((sub, subIdx) => {
                                      if (sub.locked) {
                                        return (
                                          <div
                                            key={`${sub.label}-${subIdx}`}
                                            aria-disabled="true"
                                            title="Fitur terkunci"
                                            className="flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium text-slate-400 dark:text-slate-500 opacity-60 cursor-not-allowed select-none"
                                          >
                                            <span>{sub.label}</span>
                                            <Lock className="h-3 w-3 shrink-0 text-slate-400 dark:text-slate-500" />
                                          </div>
                                        );
                                      }
                                      const isActive = pathname === sub.href;
                                      return (
                                        <Link
                                          key={`${sub.label}-${subIdx}`}
                                          href={sub.href}
                                          onClick={() => setIsSidebarOpen(false)}
                                          className={`relative block px-3 py-2 rounded-md transition-all duration-200 text-xs ${
                                            isActive
                                              ? "bg-indigo-600 text-white font-bold shadow-sm shadow-indigo-200 dark:bg-cyan-400 dark:text-slate-950 dark:shadow-cyan-500/30"
                                              : `hover:bg-slate-100 dark:hover:bg-white/5 ${getMenuTextColor(sub.status, true)}`
                                          }`}
                                        >
                                          {sub.label}
                                        </Link>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        }

                        const isActive = pathname === item.href;
                        return (
                          <Link
                            key={`${item.label}-${index}`}
                            href={item.href!}
                            onClick={() => setIsSidebarOpen(false)}
                            className={`group relative flex items-center justify-between px-3 py-2.5 rounded-lg transition-all duration-200 text-sm ${
                              isActive
                                ? "bg-indigo-50 text-indigo-700 font-bold ring-1 ring-indigo-100 dark:bg-cyan-400/10 dark:text-cyan-200 dark:ring-cyan-400/25"
                                : `hover:bg-slate-50 dark:hover:bg-white/5 ${getMenuTextColor(item.status, false)}`
                            }`}
                          >
                            {isActive && (
                              <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r-full bg-indigo-600 dark:bg-cyan-400 dark:shadow-[0_0_10px_rgba(34,211,238,0.9)]" />
                            )}
                            <span>{item.label}</span>
                            <ChevronRight
                              className={`h-4 w-4 transition-all ${
                                isActive
                                  ? "text-indigo-600 dark:text-cyan-300 opacity-100"
                                  : "text-indigo-500 dark:text-cyan-300 opacity-0 group-hover:opacity-100 group-hover:translate-x-1"
                              }`}
                            />
                          </Link>
                        );
                      })}
                    </nav>

                    <div className="border-t border-slate-100 dark:border-slate-800 px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                      Transindo AIOT Studio &copy; {new Date().getFullYear()}
                    </div>
                  </div>
                </aside>

                <main className="app-page-root flex-1 min-w-0 bg-transparent text-slate-900 dark:text-slate-100 transition-colors duration-300">
                  {children}
                </main>
              </div>
            </div>

            {introPhase !== "idle" && (
              <Intro duration={INTRO_DURATION} onReveal={handleIntroReveal} onFinish={handleIntroFinish} />
            )}

            {introPhase !== "playing" && (
              <DraggableDock>
                <TransindoChatbot />
              </DraggableDock>
            )}
          </>
        )}
      </body>
    </html>
  );
}
