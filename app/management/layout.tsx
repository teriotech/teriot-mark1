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

const DEFAULT_MENU = "Management";
const DEFAULT_ROUTE = "/management/management/new_project";
const ADMIN_ONLY_MENUS = ["User"];
const INTRO_DURATION = 12000;
const TRANSLATE_BATCH_CHARS = 3200;
const TRANSLATE_CACHE_PREFIX = "tx_cache_v1_";
const SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "CODE",
  "PRE",
  "SVG",
  "PATH",
  "TEXTAREA",
  "INPUT",
  "SELECT",
  "OPTION",
]);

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
  Management: [
    {
      label: "Material",
      subItems: [{ label: "Master Material", href: "/management/management/material/1_master_material" }],
    },
    {
      label: "Project",
      subItems: [
        { label: "Project Management", href: "/management/management/new_project" },
        { label: "Cost Analysis", href: "/management/management/new_cost" },
      ],
    },
    {
      label: "Tools",
      subItems: [
        { label: "Workflow", href: "/management/management/workflow" },
        { label: "Pdf Editor", href: "/management/management/pdf_editor" },
      ],
    },
    {
      label: "User",
      subItems: [
        { label: "User Register", href: "/management/user/register" },
        { label: "User Management", href: "/management/user/user_management" },
      ],
    },
  ],
};

const normalizePath = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p);

const isHomePath = (p: string) => p === "/management" || p === "/";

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
  "w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 transition-all dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900 dark:focus:border-cyan-400 dark:focus:ring-cyan-400/15";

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
    <div className="absolute inset-0 [background-size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_80%)] bg-[linear-gradient(to_right,rgba(16,185,129,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(16,185,129,0.08)_1px,transparent_1px)] dark:bg-[linear-gradient(to_right,rgba(52,211,153,0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(52,211,153,0.06)_1px,transparent_1px)]" />
    <div className="absolute -top-40 -left-32 h-[28rem] w-[28rem] rounded-full bg-emerald-300/20 blur-3xl dark:bg-emerald-500/12" />
    <div className="absolute -bottom-40 -right-32 h-[28rem] w-[28rem] rounded-full bg-teal-300/20 blur-3xl dark:bg-green-700/15" />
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
    className="relative h-9 w-[4rem] sm:w-[4.5rem] shrink-0 rounded-full border border-slate-200 bg-slate-100/90 backdrop-blur-sm transition-colors hover:border-indigo-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 dark:border-cyan-400/30 dark:bg-slate-800/80 dark:hover:border-cyan-300"
  >
    <span
      className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow ring-1 ring-slate-200 transition-all duration-300 ease-out dark:bg-slate-950 dark:ring-cyan-400/40 dark:shadow-[0_0_12px_rgba(34,211,238,0.35)] ${
        theme === "dark" ? "left-[2rem] sm:left-[2.5rem]" : "left-1"
      }`}
    />
    <Sun className="absolute left-[0.55rem] sm:left-[0.625rem] top-1/2 h-4 w-4 -translate-y-1/2 text-amber-500 dark:text-slate-500" />
    <Moon className="absolute left-[2.375rem] sm:left-[2.875rem] top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-cyan-300" />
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
        className={`flex items-center gap-1 sm:gap-1.5 h-9 px-2.5 sm:px-3 rounded-full border text-xs font-bold tracking-wider backdrop-blur-sm transition-all ${
          open
            ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-cyan-400/50 dark:bg-cyan-400/10 dark:text-cyan-200"
            : "border-slate-200 bg-white/90 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/70 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:border-cyan-400/40 dark:hover:bg-cyan-400/10"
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

const SKY_NATURE_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_NATURE_FRAG = `
  uniform float time;
  uniform float darkMode;
  uniform vec2 moonPos;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float fbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      s += a * noise(p);
      p = mat2(1.6, 1.2, -1.2, 1.6) * p;
      a *= 0.5;
    }
    return s;
  }

  void main() {
    float h = clamp(vUv.y, 0.0, 1.0);
    vec3 darkBottom = vec3(0.05, 0.21, 0.14);
    vec3 darkMid = vec3(0.024, 0.11, 0.075);
    vec3 darkTop = vec3(0.008, 0.04, 0.03);
    vec3 darkSky = mix(darkBottom, darkMid, smoothstep(0.0, 0.44, h));
    darkSky = mix(darkSky, darkTop, smoothstep(0.44, 1.0, h));

    vec3 lightBottom = vec3(0.84, 0.94, 0.88);
    vec3 lightMid = vec3(0.60, 0.82, 0.92);
    vec3 lightTop = vec3(0.28, 0.58, 0.84);
    vec3 lightSky = mix(lightBottom, lightMid, smoothstep(0.0, 0.45, h));
    lightSky = mix(lightSky, lightTop, smoothstep(0.45, 1.0, h));

    vec3 col = mix(lightSky, darkSky, darkMode);

    float clouds = fbm(vec2(vUv.x * 3.4 + time * 0.012, vUv.y * 5.0));
    float cloudMask = smoothstep(0.46, 0.78, clouds) * smoothstep(0.18, 0.48, h) * (1.0 - smoothstep(0.75, 1.0, h));
    vec3 darkCloudCol = vec3(0.11, 0.34, 0.24);
    vec3 lightCloudCol = vec3(0.98, 0.99, 1.0);
    col = mix(col, mix(lightCloudCol, darkCloudCol, darkMode), cloudMask * mix(0.55, 0.28, darkMode));

    float d = length((vUv - moonPos) * vec2(1.45, 1.0));
    float disc = smoothstep(0.055, 0.035, d);
    float glow = exp(-d * 3.8) * 0.45 + exp(-d * 13.0) * 0.75;
    vec3 darkGlow = vec3(0.62, 0.96, 0.80);
    vec3 lightGlow = vec3(1.0, 0.95, 0.80);
    col += mix(lightGlow, darkGlow, darkMode) * glow * mix(0.5, 0.4, darkMode);
    col = mix(col, mix(vec3(1.0, 0.98, 0.90), vec3(0.84, 0.98, 0.91), darkMode), disc * 0.9);

    float haze = exp(-max(h - 0.14, 0.0) * 5.5) * 0.35;
    col += mix(vec3(0.62, 0.86, 0.68), vec3(0.07, 0.32, 0.20), darkMode) * haze;

    gl_FragColor = vec4(col, 1.0);
  }
`;

function createSurfaceTexture(baseHex: string, accentHex: string, darkHex: string, size = 256, seedOffset = 0) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  let s = 1337 + seedOffset * 97;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 3.5;
    ctx.globalAlpha = 0.08 + rand() * 0.16;
    ctx.fillStyle = rand() > 0.45 ? accentHex : darkHex;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return canvas;
}

function SceneBackground({ theme }: { theme: ThemeMode }) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let cancelled = false;
    let cleanup = () => {};

    const start = async () => {
      const THREE = await import("three");
      if (cancelled) return;

      const dark = theme === "dark";
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const lowPower = window.innerWidth < 768;

      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: true,
          powerPreference: "high-performance",
          alpha: false,
        });
      } catch {
        return;
      }

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = dark ? 1.05 : 1.02;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.cssText = "display:block;width:100%;height:100%";
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(dark ? 0x061f14 : 0xc6e2d2, dark ? 0.024 : 0.017);

      const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 160);
      camera.position.set(0, 3.8, 17.5);

      const disposables: { dispose: () => void }[] = [];
      const track = <T extends { dispose: () => void }>(item: T): T => {
        disposables.push(item);
        return item;
      };

      const makeCanvasTex = (
        base: string,
        accent: string,
        shadow: string,
        repeatX: number,
        repeatY: number,
        seed: number
      ) => {
        const canvas = createSurfaceTexture(base, accent, shadow, 256, seed);
        if (!canvas) return null;
        const tex = track(new THREE.CanvasTexture(canvas));
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
      };

      const grassTex = makeCanvasTex(
        dark ? "#13472c" : "#4b9452",
        dark ? "#227147" : "#6ab865",
        dark ? "#092617" : "#2f6b36",
        10,
        6,
        1
      );
      const barkTex = makeCanvasTex(
        dark ? "#3a2d24" : "#6b4e38",
        dark ? "#544134" : "#8a684d",
        dark ? "#1f1712" : "#3f2d20",
        2,
        4,
        2
      );
      const rockTex = makeCanvasTex(
        dark ? "#36453f" : "#75807b",
        dark ? "#4d5f57" : "#95a19b",
        dark ? "#1e2925" : "#4e5753",
        2,
        2,
        3
      );

      const skyMat = track(
        new THREE.ShaderMaterial({
          vertexShader: SKY_NATURE_VERT,
          fragmentShader: SKY_NATURE_FRAG,
          uniforms: {
            time: { value: 0 },
            darkMode: { value: dark ? 1.0 : 0.0 },
            moonPos: { value: new THREE.Vector2(dark ? 0.74 : 0.76, dark ? 0.79 : 0.80) },
          },
          depthWrite: false,
        })
      );
      const skyMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(160, 84)), skyMat);
      skyMesh.position.set(0, 12, -52);
      scene.add(skyMesh);

      const hemi = new THREE.HemisphereLight(
        dark ? 0x6ee7b7 : 0xe0f2fe,
        dark ? 0x052113 : 0x3b5920,
        dark ? 0.85 : 1.05
      );
      scene.add(hemi);

      const sunLight = new THREE.DirectionalLight(dark ? 0x99f6c8 : 0xfff7dc, dark ? 1.25 : 2.1);
      sunLight.position.set(18, 26, 14);
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.width = lowPower ? 1024 : 2048;
      sunLight.shadow.mapSize.height = lowPower ? 1024 : 2048;
      sunLight.shadow.camera.near = 4;
      sunLight.shadow.camera.far = 75;
      const shadowExtent = 26;
      sunLight.shadow.camera.left = -shadowExtent;
      sunLight.shadow.camera.right = shadowExtent;
      sunLight.shadow.camera.top = shadowExtent;
      sunLight.shadow.camera.bottom = -shadowExtent;
      sunLight.shadow.bias = -0.0006;
      sunLight.shadow.normalBias = 0.04;
      scene.add(sunLight);

      const rimLight = new THREE.DirectionalLight(dark ? 0x10b981 : 0x7dd3fc, dark ? 0.65 : 0.5);
      rimLight.position.set(-16, 12, -14);
      scene.add(rimLight);

      const hillHeight = (x: number, z: number) =>
        Math.sin(x * 0.11) * 2.0 +
        Math.cos(z * 0.15 + 0.4) * 1.45 +
        Math.sin((x + z) * 0.085) * 1.1 -
        Math.abs(x) * 0.012;

      const applyHillColors = (
        geo: InstanceType<typeof THREE.PlaneGeometry>,
        lowColHex: number,
        midColHex: number,
        highColHex: number
      ) => {
        const pos = geo.attributes.position;
        const colors = new Float32Array(pos.count * 3);
        const lowCol = new THREE.Color(lowColHex);
        const midCol = new THREE.Color(midColHex);
        const highCol = new THREE.Color(highColHex);
        const tmp = new THREE.Color();

        let minY = Infinity;
        let maxY = -Infinity;
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i);
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        const span = Math.max(0.001, maxY - minY);

        for (let i = 0; i < pos.count; i++) {
          const t = (pos.getY(i) - minY) / span;
          if (t < 0.5) tmp.copy(lowCol).lerp(midCol, t * 2);
          else tmp.copy(midCol).lerp(highCol, (t - 0.5) * 2);
          colors[i * 3] = tmp.r;
          colors[i * 3 + 1] = tmp.g;
          colors[i * 3 + 2] = tmp.b;
        }
        geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      };

      const mainHillGeo = track(new THREE.PlaneGeometry(76, 44, lowPower ? 56 : 96, lowPower ? 32 : 56));
      mainHillGeo.rotateX(-Math.PI / 2);
      const mhPos = mainHillGeo.attributes.position;
      for (let i = 0; i < mhPos.count; i++) {
        mhPos.setY(i, hillHeight(mhPos.getX(i), mhPos.getZ(i)));
      }
      mainHillGeo.computeVertexNormals();
      applyHillColors(
        mainHillGeo,
        dark ? 0x0a2e1c : 0x3b7a3e,
        dark ? 0x134a2d : 0x529c4c,
        dark ? 0x1d6840 : 0x76b858
      );

      const mainHill = new THREE.Mesh(
        mainHillGeo,
        track(
          new THREE.MeshStandardMaterial({
            vertexColors: true,
            map: grassTex || undefined,
            bumpMap: grassTex || undefined,
            bumpScale: 0.08,
            roughness: 0.9,
            metalness: 0.02,
          })
        )
      );
      mainHill.position.set(0, -1.6, 2);
      mainHill.receiveShadow = true;
      scene.add(mainHill);

      const createHillLayer = (
        w: number,
        d: number,
        segX: number,
        segZ: number,
        yBase: number,
        zPos: number,
        amp: number,
        freq: number,
        phase: number,
        lowHex: number,
        midHex: number,
        highHex: number
      ) => {
        const geo = track(new THREE.PlaneGeometry(w, d, segX, segZ));
        geo.rotateX(-Math.PI / 2);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          const h =
            (Math.sin(x * freq + phase) * 1.15 +
              Math.cos(z * freq * 1.12 + phase * 0.6) * 0.7 +
              Math.sin((x - z) * freq * 0.72) * 0.52) *
            amp;
          pos.setY(i, h);
        }
        geo.computeVertexNormals();
        applyHillColors(geo, lowHex, midHex, highHex);
        const mat = track(
          new THREE.MeshStandardMaterial({
            vertexColors: true,
            map: grassTex || undefined,
            roughness: 0.94,
            metalness: 0.01,
          })
        );
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(0, yBase, zPos);
        mesh.receiveShadow = true;
        scene.add(mesh);
        return mesh;
      };

      createHillLayer(
        96,
        28,
        lowPower ? 40 : 68,
        18,
        1.5,
        -15,
        2.5,
        0.09,
        1.3,
        dark ? 0x072416 : 0x30693e,
        dark ? 0x0d3a24 : 0x45854f,
        dark ? 0x165235 : 0x5ea361
      );
      createHillLayer(
        124,
        26,
        lowPower ? 36 : 56,
        14,
        3.5,
        -29,
        3.4,
        0.072,
        2.6,
        dark ? 0x051a11 : 0x3c7557,
        dark ? 0x092c1c : 0x538f6e,
        dark ? 0x11422b : 0x6ea884
      );

     const displaceGeometry = <T extends InstanceType<typeof THREE.BufferGeometry>>(
  geo: T,
  amount: number,
  seed: number
): T => {
  const pos = geo.attributes.position as InstanceType<typeof THREE.BufferAttribute>;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      Math.sin(x * 3.1 + seed) * Math.cos(y * 2.7 - seed) * Math.sin(z * 2.9 + seed * 0.5);
    const scale = 1 + n * amount;
    pos.setXYZ(i, x * scale, y * scale, z * scale);
  }
  geo.computeVertexNormals();
  return geo;
};


      const trunkMat = track(
        new THREE.MeshStandardMaterial({
          color: dark ? 0x423328 : 0x70533c,
          map: barkTex || undefined,
          bumpMap: barkTex || undefined,
          bumpScale: 0.06,
          roughness: 0.96,
          metalness: 0.01,
        })
      );

      const foliagePalette = dark
        ? [0x0f4c2f, 0x14633c, 0x1b7a4b, 0x12402b, 0x246b45]
        : [0x266e3c, 0x318749, 0x3fa154, 0x2d7a3e, 0x559e40];

      const foliageMats = foliagePalette.map((color) =>
        track(
          new THREE.MeshStandardMaterial({
            color,
            map: grassTex || undefined,
            bumpMap: grassTex || undefined,
            bumpScale: 0.04,
            roughness: 0.82,
            metalness: 0.02,
          })
        )
      );

      const trunkGeo = track(new THREE.CylinderGeometry(0.11, 0.24, 2.2, 10));
      const branchGeo = track(new THREE.CylinderGeometry(0.05, 0.1, 1.0, 8));
      const canopyGeoA = track(displaceGeometry(new THREE.IcosahedronGeometry(1.08, 2), 0.14, 1.2));
      const canopyGeoB = track(displaceGeometry(new THREE.IcosahedronGeometry(0.82, 2), 0.16, 2.7));
      const pineGeo1 = track(displaceGeometry(new THREE.ConeGeometry(1.22, 2.2, 12, 3), 0.1, 0.8));
      const pineGeo2 = track(displaceGeometry(new THREE.ConeGeometry(0.96, 1.95, 12, 3), 0.1, 2.1));
      const pineGeo3 = track(displaceGeometry(new THREE.ConeGeometry(0.68, 1.5, 10, 2), 0.08, 3.4));

      type TreeEntry = {
        group: InstanceType<typeof THREE.Group>;
        phase: number;
        amp: number;
        speed: number;
      };
      const trees: TreeEntry[] = [];

      const treeSpots: [number, number, number, boolean][] = [
        [-13.5, -2.5, 1.38, false],
        [-10.2, -4.5, 1.15, true],
        [-7.6, -1.8, 0.98, false],
        [-15.2, 2.8, 1.28, true],
        [-11.8, 4.6, 0.92, false],
        [-6.2, -6.2, 1.22, true],
        [-2.8, -8.5, 1.08, false],
        [1.8, -9.2, 1.28, true],
        [5.6, -6.0, 1.18, false],
        [8.4, -2.4, 1.05, true],
        [11.4, -4.8, 1.32, false],
        [14.2, -0.8, 1.22, true],
        [10.8, 4.2, 0.95, false],
        [15.4, 3.6, 1.4, false],
        [-18.0, -5.5, 1.42, true],
        [18.2, -5.0, 1.48, false],
      ];

      const visibleSpots = lowPower ? treeSpots.slice(0, 12) : treeSpots;
      visibleSpots.forEach(([x, z, scale, isRound], i) => {
        const group = new THREE.Group();
        const yGround = hillHeight(x, z - 2) - 1.6;
        group.position.set(x, yGround - 0.18, z);
        group.scale.setScalar(scale);

        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = 1.05;
        trunk.castShadow = true;
        trunk.receiveShadow = true;
        group.add(trunk);

        const matA = foliageMats[i % foliageMats.length];
        const matB = foliageMats[(i + 2) % foliageMats.length];

        if (isRound) {
          const b1 = new THREE.Mesh(branchGeo, trunkMat);
          b1.position.set(0.28, 1.65, 0.1);
          b1.rotation.z = -0.62;
          b1.castShadow = true;
          group.add(b1);

          const c1 = new THREE.Mesh(canopyGeoA, matA);
          c1.position.set(0, 2.75, 0);
          c1.scale.set(1.22, 1.0, 1.15);
          c1.castShadow = true;
          c1.receiveShadow = true;
          group.add(c1);

          const c2 = new THREE.Mesh(canopyGeoB, matB);
          c2.position.set(0.68, 2.4, 0.28);
          c2.scale.set(0.95, 0.85, 0.9);
          c2.castShadow = true;
          c2.receiveShadow = true;
          group.add(c2);

          const c3 = new THREE.Mesh(canopyGeoB, matB);
          c3.position.set(-0.62, 2.5, -0.22);
          c3.scale.set(0.92, 0.82, 0.88);
          c3.castShadow = true;
          c3.receiveShadow = true;
          group.add(c3);

          const c4 = new THREE.Mesh(canopyGeoB, matA);
          c4.position.set(0.1, 3.25, -0.15);
          c4.scale.set(0.85, 0.72, 0.82);
          c4.castShadow = true;
          c4.receiveShadow = true;
          group.add(c4);
        } else {
          const layer1 = new THREE.Mesh(pineGeo1, matA);
          layer1.position.y = 2.05;
          layer1.castShadow = true;
          layer1.receiveShadow = true;
          group.add(layer1);

          const layer2 = new THREE.Mesh(pineGeo2, matB);
          layer2.position.y = 3.1;
          layer2.castShadow = true;
          layer2.receiveShadow = true;
          group.add(layer2);

          const layer3 = new THREE.Mesh(pineGeo3, matA);
          layer3.position.y = 4.0;
          layer3.castShadow = true;
          layer3.receiveShadow = true;
          group.add(layer3);
        }

        scene.add(group);
        trees.push({
          group,
          phase: i * 1.17,
          amp: 0.015 + (i % 4) * 0.005,
          speed: 0.78 + (i % 3) * 0.2,
        });
      });

      const rockGeo = track(displaceGeometry(new THREE.IcosahedronGeometry(0.65, 2), 0.24, 4.3));
      const rockMat = track(
        new THREE.MeshStandardMaterial({
          color: dark ? 0x3b4d46 : 0x7b857e,
          map: rockTex || undefined,
          bumpMap: rockTex || undefined,
          bumpScale: 0.08,
          roughness: 0.92,
          metalness: 0.04,
        })
      );
      const rockSpots: [number, number, number, number, number][] = [
        [-9.2, 1.2, 1.1, 0.65, 0.9],
        [-5.4, 3.8, 0.75, 0.5, 0.7],
        [4.8, 2.9, 1.25, 0.72, 1.0],
        [9.5, 0.8, 0.85, 0.58, 0.8],
        [-12.2, -0.5, 1.4, 0.8, 1.2],
        [12.6, 2.2, 0.95, 0.62, 0.85],
        [-1.8, -3.5, 0.82, 0.48, 0.72],
        [3.1, -2.1, 0.68, 0.42, 0.65],
      ];
      rockSpots.forEach(([x, z, sx, sy, sz], i) => {
        const rock = new THREE.Mesh(rockGeo, rockMat);
        const yGround = hillHeight(x, z - 2) - 1.6;
        rock.position.set(x, yGround + sy * 0.22, z);
        rock.scale.set(sx, sy, sz);
        rock.rotation.set(i * 0.4, i * 1.1, i * 0.25);
        rock.castShadow = true;
        rock.receiveShadow = true;
        scene.add(rock);
      });

      const bladeGeo = track(new THREE.ConeGeometry(0.055, 0.48, 4));
      bladeGeo.translate(0, 0.24, 0);
      const bladeMat = track(
        new THREE.MeshStandardMaterial({
          color: dark ? 0x227a4d : 0x5ea84d,
          roughness: 0.88,
          metalness: 0.01,
        })
      );
      const grassCount = lowPower ? 180 : 380;
      const grassInst = new THREE.InstancedMesh(bladeGeo, bladeMat, grassCount);
      const grassDummy = new THREE.Object3D();
      for (let i = 0; i < grassCount; i++) {
        const gx = (Math.random() - 0.5) * 34;
        const gz = (Math.random() - 0.5) * 18 + 2;
        const gy = hillHeight(gx, gz - 2) - 1.6;
        grassDummy.position.set(gx, gy - 0.04, gz);
        grassDummy.rotation.set((Math.random() - 0.5) * 0.25, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.25);
        const gs = 0.65 + Math.random() * 0.95;
        grassDummy.scale.set(gs, gs * (0.8 + Math.random() * 0.6), gs);
        grassDummy.updateMatrix();
        grassInst.setMatrixAt(i, grassDummy.matrix);
      }
      grassInst.instanceMatrix.needsUpdate = true;
      grassInst.receiveShadow = true;
      scene.add(grassInst);

      const leafShape = new THREE.Shape();
      leafShape.moveTo(0, -0.18);
      leafShape.quadraticCurveTo(0.16, -0.02, 0.06, 0.16);
      leafShape.quadraticCurveTo(0, 0.24, 0, 0.26);
      leafShape.quadraticCurveTo(0, 0.24, -0.06, 0.16);
      leafShape.quadraticCurveTo(-0.16, -0.02, 0, -0.18);

      const leafGeo = track(new THREE.ShapeGeometry(leafShape, 6));
      const leafMat = track(
        new THREE.MeshStandardMaterial({
          side: THREE.DoubleSide,
          roughness: 0.65,
          metalness: 0.05,
        })
      );

      const leafCount = lowPower ? 65 : 135;
      const leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
      const leafColors = dark
        ? [0x22c55e, 0x34d399, 0x4ade80, 0x86efac, 0x16a34a, 0xa3e635]
        : [0x16a34a, 0x22c55e, 0x4ade80, 0x65a30d, 0x84cc16, 0x15803d];

      const tempColor = new THREE.Color();
      const leaves = Array.from({ length: leafCount }, (_, i) => {
        tempColor.setHex(leafColors[i % leafColors.length]);
        leafMesh.setColorAt(i, tempColor);
        return {
          x: (Math.random() - 0.5) * 34,
          y: Math.random() * 18 - 1,
          z: (Math.random() - 0.5) * 20 + 2,
          fallSpeed: 0.7 + Math.random() * 1.1,
          swayAmp: 0.5 + Math.random() * 1.25,
          swayFreq: 0.65 + Math.random() * 1.05,
          driftX: 0.18 + Math.random() * 0.3,
          rotX: Math.random() * Math.PI * 2,
          rotY: Math.random() * Math.PI * 2,
          rotZ: Math.random() * Math.PI * 2,
          rotSpeedX: (Math.random() - 0.5) * 2.1,
          rotSpeedY: (Math.random() - 0.5) * 2.1,
          rotSpeedZ: (Math.random() - 0.5) * 1.9,
          scale: 0.6 + Math.random() * 0.85,
          phase: Math.random() * Math.PI * 2,
        };
      });
      if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true;
      leafMesh.castShadow = true;
      scene.add(leafMesh);

      const moteCount = lowPower ? 38 : 80;
      const motePositions = new Float32Array(moteCount * 3);
      const moteSeeds = Array.from({ length: moteCount }, (_, i) => {
        const x = (Math.random() - 0.5) * 28;
        const y = Math.random() * 9 + 0.5;
        const z = (Math.random() - 0.5) * 18 + 2;
        motePositions.set([x, y, z], i * 3);
        return { x, y, z, phase: Math.random() * Math.PI * 2, speed: 0.45 + Math.random() * 0.8 };
      });
      const moteGeo = track(new THREE.BufferGeometry());
      moteGeo.setAttribute("position", new THREE.BufferAttribute(motePositions, 3));
      const moteMat = track(
        new THREE.PointsMaterial({
          color: dark ? 0x86efac : 0xfef08a,
          size: dark ? 0.15 : 0.1,
          transparent: true,
          opacity: dark ? 0.62 : 0.38,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      const motes = new THREE.Points(moteGeo, moteMat);
      scene.add(motes);

      const dummy = new THREE.Object3D();
      const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
      let time = 0;
      let last = performance.now();
      let raf = 0;

      const resize = () => {
        const w = mount.clientWidth;
        const h = mount.clientHeight;
        if (!w || !h) return;
        const ratio = Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2);
        renderer.setPixelRatio(ratio);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      };

      const frame = (now: number) => {
        raf = requestAnimationFrame(frame);
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        time += reduceMotion ? dt * 0.15 : dt;

        skyMat.uniforms.time.value = time;

        const ease = Math.min(1, dt * 2.2);
        pointer.x += (pointer.tx - pointer.x) * ease;
        pointer.y += (pointer.ty - pointer.y) * ease;
        camera.position.x = pointer.x * 1.45 + Math.sin(time * 0.12) * 0.42;
        camera.position.y = 3.7 - pointer.y * 0.68 + Math.cos(time * 0.1) * 0.16;
        camera.lookAt(0, 2.1, -3);

        for (let i = 0; i < trees.length; i++) {
          const t = trees[i];
          t.group.rotation.z = Math.sin(time * t.speed + t.phase) * t.amp;
          t.group.rotation.x = Math.cos(time * t.speed * 0.7 + t.phase) * t.amp * 0.55;
        }

        const step = reduceMotion ? dt * 0.2 : dt;
        for (let i = 0; i < leafCount; i++) {
          const l = leaves[i];
          l.y -= l.fallSpeed * step;
          l.x += (l.driftX + Math.sin(time * l.swayFreq + l.phase) * l.swayAmp * 0.35) * step;
          if (l.y < -2.2 || l.x > 20) {
            l.y = 14 + Math.random() * 5;
            l.x = -18 + Math.random() * 30;
            l.z = (Math.random() - 0.5) * 20 + 2;
          }
          l.rotX += l.rotSpeedX * step;
          l.rotY += l.rotSpeedY * step;
          l.rotZ += l.rotSpeedZ * step;

          dummy.position.set(l.x, l.y, l.z);
          dummy.rotation.set(l.rotX, l.rotY, l.rotZ);
          dummy.scale.setScalar(l.scale);
          dummy.updateMatrix();
          leafMesh.setMatrixAt(i, dummy.matrix);
        }
        leafMesh.instanceMatrix.needsUpdate = true;

        const mp = moteGeo.attributes.position as InstanceType<typeof THREE.BufferAttribute>;
        for (let i = 0; i < moteCount; i++) {
          const m = moteSeeds[i];
          mp.setXYZ(
            i,
            m.x + Math.sin(time * m.speed * 0.7 + m.phase) * 0.72,
            m.y + Math.cos(time * m.speed + m.phase) * 0.52,
            m.z
          );
        }
        mp.needsUpdate = true;

        renderer.render(scene, camera);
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
        disposables.forEach((item) => item.dispose());
        renderer.dispose();
        renderer.forceContextLoss();
        renderer.domElement.remove();
      };
    };

    start().catch((error) => console.error("Gagal memuat animasi nature:", error));

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [theme]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{
        background:
          theme === "dark"
            ? "linear-gradient(180deg,#03120b 0%,#082d1c 58%,#0e4429 100%)"
            : "linear-gradient(180deg,#68a8d8 0%,#cdebd9 62%,#4b9452 100%)",
      }}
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
      root.style.transform = x || y ? `translate3d(${x}px, ${y}px, 0)` : "none";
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
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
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
            --app-bg: #07120d;
            --app-surface: #0d1d16;
            --app-surface-2: #12281e;
            --app-text: #f1f5f9;
            --app-muted: #9eb3a8;
            --app-border: #1e3a2d;
            color-scheme: dark;
          }
          @media screen and (max-width: 768px) {
            .app-page-root table { font-size: 12px; }
          }
          html, body {
            width: 100%;
            max-width: 100vw;
            overflow-x: clip;
            -webkit-text-size-adjust: 100%;
          }
          .font-display { font-family: "Space Grotesk", ui-sans-serif, system-ui, sans-serif; }
          :where(.chatbot-dock) > * { pointer-events: auto; }
          .custom-scrollbar::-webkit-scrollbar { width: 6px; height: 6px; }
          .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
          .custom-scrollbar::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 9999px; }
          .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
          .dark .custom-scrollbar::-webkit-scrollbar-thumb { background: #1e4232; }
          .dark .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #34d399; }
          .no-scrollbar::-webkit-scrollbar { display: none; }
          .no-scrollbar { scrollbar-width: none; }

          .app-page-root {
            color: var(--app-text);
            overflow-x: clip;
          }
          .app-page-root .overflow-x-auto {
            -webkit-overflow-scrolling: touch;
          }
          html.dark .app-page-root {
            color: var(--app-text);
          }
          html.dark .app-page-root .bg-white {
            background-color: var(--app-surface) !important;
          }
          html.dark .app-page-root .bg-slate-50,
          html.dark .app-page-root .bg-gray-50,
          html.dark .app-page-root .bg-zinc-50 {
            background-color: #091711 !important;
          }
          html.dark .app-page-root .bg-slate-100,
          html.dark .app-page-root .bg-gray-100,
          html.dark .app-page-root .bg-zinc-100 {
            background-color: var(--app-surface-2) !important;
          }
          html.dark .app-page-root .bg-slate-200,
          html.dark .app-page-root .bg-gray-200,
          html.dark .app-page-root .bg-zinc-200 {
            background-color: #1c352a !important;
          }
          html.dark .app-page-root .hover\\:bg-slate-50:hover,
          html.dark .app-page-root .hover\\:bg-gray-50:hover,
          html.dark .app-page-root .hover\\:bg-slate-100:hover,
          html.dark .app-page-root .hover\\:bg-gray-100:hover,
          html.dark .app-page-root .hover\\:bg-white:hover {
            background-color: #173025 !important;
          }
          html.dark .app-page-root .bg-emerald-50 { background-color: rgba(16, 185, 129, 0.14) !important; }
          html.dark .app-page-root .bg-amber-50 { background-color: rgba(245, 158, 11, 0.14) !important; }
          html.dark .app-page-root .bg-rose-50,
          html.dark .app-page-root .bg-red-50 { background-color: rgba(244, 63, 94, 0.14) !important; }
          html.dark .app-page-root .bg-indigo-50 { background-color: rgba(99, 102, 241, 0.16) !important; }
          html.dark .app-page-root .bg-sky-50,
          html.dark .app-page-root .bg-blue-50 { background-color: rgba(14, 165, 233, 0.15) !important; }
          html.dark .app-page-root .bg-violet-50 { background-color: rgba(139, 92, 246, 0.15) !important; }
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
            color: #9eb3a8 !important;
          }
          html.dark .app-page-root .text-indigo-700,
          html.dark .app-page-root .text-indigo-600 {
            color: #a5b4fc !important;
          }
          html.dark .app-page-root .text-emerald-700,
          html.dark .app-page-root .text-emerald-600 {
            color: #6ee7b7 !important;
          }
          html.dark .app-page-root .text-amber-700,
          html.dark .app-page-root .text-amber-600 {
            color: #fcd34d !important;
          }
          html.dark .app-page-root .text-rose-700,
          html.dark .app-page-root .text-rose-600,
          html.dark .app-page-root .text-red-700,
          html.dark .app-page-root .text-red-600 {
            color: #fda4af !important;
          }
          html.dark .app-page-root .border-slate-300,
          html.dark .app-page-root .border-slate-200,
          html.dark .app-page-root .border-gray-200,
          html.dark .app-page-root .border-slate-100,
          html.dark .app-page-root .border-gray-100 {
            border-color: var(--app-border) !important;
          }
          html.dark .app-page-root .divide-slate-200 > :not([hidden]) ~ :not([hidden]),
          html.dark .app-page-root .divide-slate-100 > :not([hidden]) ~ :not([hidden]),
          html.dark .app-page-root .divide-gray-200 > :not([hidden]) ~ :not([hidden]) {
            border-color: var(--app-border) !important;
          }
          html.dark .app-page-root .ring-slate-200,
          html.dark .app-page-root .ring-slate-100,
          html.dark .app-page-root .ring-indigo-100 {
            --tw-ring-color: var(--app-border) !important;
          }
          html.dark .app-page-root input,
          html.dark .app-page-root select,
          html.dark .app-page-root textarea {
            background-color: #091711;
            color: #f1f5f9;
            border-color: #244737;
          }
          html.dark .app-page-root input::placeholder,
          html.dark .app-page-root textarea::placeholder {
            color: #6b8779;
          }
          html.dark .app-page-root .print-surface,
          html.dark .app-page-root [data-print-surface="true"] {
            background-color: #ffffff !important;
            color: #0f172a !important;
          }
        `}</style>
      </head>

      <body className="bg-[#f4f7fb] text-slate-900 dark:bg-[#07120d] dark:text-slate-100 font-sans antialiased transition-colors duration-300">
        {!isMounted ? (
          <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center gap-4 bg-[#f4f7fb] dark:bg-[#07120d]">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-200 dark:shadow-emerald-500/20">
              <Loader2 className="h-6 w-6 text-white animate-spin" />
            </div>
            <span className="text-emerald-700 dark:text-emerald-300 text-xs font-bold tracking-[0.3em] uppercase animate-pulse">
              Memuat Sistem...
            </span>
          </div>
        ) : !isLoggedIn ? (
          <div
            className="min-h-[100dvh] w-full flex flex-col items-center justify-center px-4 pt-16 pb-8 sm:p-6 relative overflow-x-clip"
            style={{
              paddingTop: "max(4rem, calc(env(safe-area-inset-top) + 3.5rem))",
              paddingBottom: "max(1.5rem, calc(env(safe-area-inset-bottom) + 1rem))",
            }}
          >
            <SceneBackground theme={theme} />

            <div
              className="fixed right-3 sm:right-4 z-20 flex items-center gap-2"
              style={{ top: "max(0.75rem, env(safe-area-inset-top))" }}
            >
              <LanguageSwitcher language={language} isTranslating={isTranslating} onChange={handleLanguageChange} />
              <ThemeToggle theme={theme} onToggle={toggleTheme} />
            </div>

            <div className="relative z-10 w-full max-w-md mx-auto my-auto">
              <div className="relative overflow-hidden bg-white/82 dark:bg-[#091c13]/78 backdrop-blur-xl border border-white/70 dark:border-emerald-400/25 ring-1 ring-emerald-200/70 dark:ring-white/5 p-5 sm:p-9 rounded-3xl shadow-2xl shadow-emerald-950/20 dark:shadow-emerald-950/65">
                <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400 to-transparent" />

                <div className="flex flex-col items-center text-center mb-6 sm:mb-8 select-none">
                  <div className="h-14 w-14 sm:h-16 sm:w-16 mb-3 sm:mb-4 rounded-2xl bg-slate-900/5 dark:bg-white/5 border border-slate-200/80 dark:border-cyan-400/20 flex items-center justify-center shadow-lg shadow-cyan-500/10">
                    <BrandMark className="w-9 h-9 sm:w-10 sm:h-10 drop-shadow-[0_4px_12px_rgba(56,189,248,0.3)]" />
                  </div>

                  <h1 className="flex flex-col items-center leading-none">
                    <span className="font-display text-2xl sm:text-3xl font-bold tracking-wider bg-gradient-to-r from-cyan-500 via-blue-600 to-indigo-600 dark:from-cyan-300 dark:via-sky-400 dark:to-indigo-400 bg-clip-text text-transparent">
                      TRANSINDO
                    </span>
                    <span className="font-display mt-1.5 text-xs sm:text-sm font-bold tracking-[0.26em] bg-gradient-to-r from-slate-500 via-cyan-600 to-blue-600 dark:from-slate-400 dark:via-cyan-400 dark:to-blue-400 bg-clip-text text-transparent uppercase">
                      AIOT STUDIO
                    </span>
                  </h1>

                  <p className="mt-2.5 sm:mt-3 text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium">
                    Silakan masuk menggunakan email atau username.
                  </p>
                </div>

                {sessionNotice && !loginError && (
                  <div
                    role="status"
                    className="mb-5 flex items-start gap-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-3.5 text-xs sm:text-sm text-amber-700 dark:text-amber-300"
                  >
                    <Clock className="h-5 w-5 shrink-0" />
                    <p className="font-semibold">{sessionNotice}</p>
                  </div>
                )}

                {loginError && (
                  <div className="mb-5 flex items-start gap-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 p-3.5 text-xs sm:text-sm text-red-600 dark:text-red-300 animate-in fade-in slide-in-from-top-2 duration-300">
                    <AlertCircle className="h-5 w-5 shrink-0" />
                    <p className="font-semibold">{loginError}</p>
                  </div>
                )}

                <form onSubmit={handleLogin} className="flex flex-col gap-4 sm:gap-5">
                  <div className="flex flex-col gap-2">
                    <span className={labelClass}>Masuk Dengan</span>
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/70 p-1 border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => handleLoginMethodChange("email")}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 sm:py-2 text-xs font-bold transition-all ${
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
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 sm:py-2 text-xs font-bold transition-all ${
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

                  <label className="flex flex-col gap-1.5 sm:gap-2 text-sm">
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

                  <label className="flex flex-col gap-1.5 sm:gap-2 text-sm">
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

                  <div className="flex flex-col gap-2.5 sm:gap-3 mt-2 sm:mt-3">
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

                    <div className="flex items-center gap-3 my-0.5">
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                        atau
                      </span>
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
              <p className="mt-5 text-center text-[11px] font-medium text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)] dark:text-slate-300">
                © {new Date().getFullYear()} TRANSINDO · All rights reserved
              </p>
            </div>

            {isRegisterModalOpen && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-black/70 backdrop-blur-sm animate-in fade-in duration-200"
                onClick={closeRegisterModal}
              >
                <div
                  className="w-full max-w-md relative max-h-[90dvh] overflow-y-auto custom-scrollbar rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-cyan-400/20 shadow-2xl dark:shadow-cyan-500/10"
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
                    <div className="p-6 sm:p-8 text-center flex flex-col items-center gap-5 animate-in zoom-in-95 duration-300">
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
                    <div className="p-6 sm:p-8 flex flex-col gap-5 animate-in zoom-in-95 duration-300">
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

            <div className="relative z-10 min-h-[100dvh] flex flex-col" style={INTRO_STYLES[introPhase]}>
              <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 dark:border-cyan-400/10 bg-white/85 dark:bg-[#070b14]/85 backdrop-blur-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-cyan-400/60 to-transparent" />
                <div className="w-full px-2.5 sm:px-3 md:px-6 h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-2 md:gap-4">
                  <div className="flex items-center gap-1.5 sm:gap-2 md:gap-3 shrink-0">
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

                    <Link href={DEFAULT_ROUTE} className="flex items-center gap-2 sm:gap-3 group select-none">
                      <div className="relative h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center group-hover:scale-105 transition-transform duration-300">
                        <BrandMark className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-[0_2px_8px_rgba(56,189,248,0.28)]" />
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
                          className={`relative flex items-center gap-1.5 whitespace-nowrap py-2 px-2.5 sm:px-3 rounded-lg text-[11px] md:text-xs font-bold uppercase tracking-wider transition-all duration-200 ${
                            isActive
                              ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100 dark:bg-cyan-400/10 dark:text-cyan-200 dark:ring-cyan-400/30 dark:shadow-[0_0_18px_-6px_rgba(34,211,238,0.7)]"
                              : "text-slate-500 hover:text-indigo-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:text-cyan-300 dark:hover:bg-white/5"
                          }`}
                        >
                          <Icon className={`h-4 w-4 ${isActive ? "text-indigo-600 dark:text-cyan-300" : "text-slate-400 dark:text-slate-500"}`} />
                          <span className="hidden xs:inline sm:inline">{menu}</span>
                        </button>
                      );
                    })}
                  </nav>

                  <div className="flex items-center gap-1.5 sm:gap-2 md:gap-2.5 shrink-0">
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
                          className={`flex items-center gap-1.5 sm:gap-2 border transition-all duration-200 pl-1 pr-1.5 md:pr-3 py-1 rounded-full shadow-sm ${
                            isProfileOpen
                              ? "border-indigo-300 bg-indigo-50 dark:border-cyan-400/50 dark:bg-cyan-400/10"
                              : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900/70 dark:hover:border-cyan-400/50 dark:hover:bg-cyan-400/10"
                          }`}
                        >
                          <div className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center rounded-full bg-gradient-to-br from-cyan-500 to-indigo-600 text-white font-bold text-xs uppercase">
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
                          <div className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] bg-white dark:bg-slate-900 rounded-2xl shadow-xl shadow-slate-200/80 dark:shadow-cyan-500/10 border border-slate-200 dark:border-cyan-400/20 z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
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
                  className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-white/95 dark:bg-[#070b14]/95 backdrop-blur-xl border-r border-slate-200/80 dark:border-cyan-400/10 shadow-xl md:shadow-none
                    md:sticky md:top-16 md:bottom-auto md:z-30 md:h-[calc(100dvh-4rem)] md:translate-x-0 shrink-0 overflow-hidden
                    transition-all duration-300 ease-in-out
                    ${isSidebarCollapsed ? "md:w-0 md:border-r-0" : "md:w-64"}
                    ${isSidebarOpen ? "translate-x-0" : "-translate-x-full"}
                  `}
                >
                  <div className="w-full md:w-64 h-full flex flex-col">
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
