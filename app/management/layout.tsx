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
  password?: string;
  updated_at?: string | null;
};

type IntroPhase = "idle" | "playing" | "reveal";
type LoginMethod = "email" | "username";

type StarParticle = {
  angle: number;
  radius: number;
  speed: number;
  size: number;
  arm: number;
  zOffset: number;
  color: string;
  alpha: number;
  twinkleSpeed: number;
  twinkleOffset: number;
};

type BoltPoint = { x: number; y: number };

type LightningBolt = {
  segments: BoltPoint[][];
  life: number;
  maxLife: number;
  color: string;
  width: number;
};

const PRODUCT_OPTIONS = ["IoT", "Produksi", "ERP", "RPA"] as const;
type ProductOption = (typeof PRODUCT_OPTIONS)[number];

const WHATSAPP_TARGET = "6285163657641";

const STORAGE_KEYS = {
  loggedIn: "isLoggedIn",
  user: "currentUser",
  activeMenu: "activeMenu",
  sidebarCollapsed: "sidebarCollapsed",
} as const;

const DEFAULT_MENU = "Dashboard";
const DEFAULT_ROUTE = "/demo/dashboard/production_monitoring";
const ADMIN_ONLY_MENUS = ["Management", "User"];
const INTRO_DURATION = 15000;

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
      return "text-emerald-400 hover:text-emerald-300 font-bold";
    case "frontend":
      return "text-amber-400 hover:text-amber-300 font-bold";
    case "dummy":
      return "text-slate-500 hover:text-slate-400 font-medium";
    default:
      return isSubMenu
        ? "text-slate-400 hover:text-cyan-300 font-medium"
        : "text-slate-300 hover:text-cyan-300 font-semibold";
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
        { label: "Project Management", href: "/management/management/project/new_project" },
        { label: "Cost Analysis", href: "/management/management/project/new_cost" },
      ],
    },
    {
      label: "Tools",
      subItems: [
        { label: "Workflow", href: "/management/management/tools/workflow" },
        { label: "Pdf Editor", href: "/management/management/tools/pdf_editor" },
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

const inputClass =
  "w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:bg-slate-900 focus:border-cyan-400 focus:ring-4 focus:ring-cyan-500/20 transition-all";

const labelClass = "font-bold text-slate-300 uppercase tracking-wider text-[11px]";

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

const ArtificialLightningGalaxy = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const starColors = ["#38bdf8", "#818cf8", "#c084fc", "#e0f2fe", "#67e8f9", "#a78bfa"];
    const starCount = 320;
    const bgStarCount = 140;

    const galaxyStars: StarParticle[] = Array.from({ length: starCount }, (_, i) => {
      const arm = i % 4;
      const radiusRatio = Math.pow(Math.random(), 0.72);
      return {
        angle: Math.random() * Math.PI * 2,
        radius: 0.04 + radiusRatio * 0.56,
        speed: 0.0005 + (1 - radiusRatio) * 0.0014,
        size: 0.8 + Math.random() * 2.2,
        arm,
        zOffset: (Math.random() - 0.5) * 0.28,
        color: starColors[Math.floor(Math.random() * starColors.length)],
        alpha: 0.4 + Math.random() * 0.6,
        twinkleSpeed: 0.015 + Math.random() * 0.035,
        twinkleOffset: Math.random() * Math.PI * 2,
      };
    });

    const bgStars = Array.from({ length: bgStarCount }, () => ({
      x: Math.random(),
      y: Math.random(),
      size: 0.4 + Math.random() * 1.4,
      alpha: 0.15 + Math.random() * 0.55,
      phase: Math.random() * Math.PI * 2,
      speed: 0.008 + Math.random() * 0.02,
    }));

    const bolts: LightningBolt[] = [];

    const createBoltPath = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      displace: number,
      depth: number
    ): BoltPoint[] => {
      if (depth <= 0) {
        return [
          { x: x1, y: y1 },
          { x: x2, y: y2 },
        ];
      }
      const midX = (x1 + x2) / 2 + (Math.random() - 0.5) * displace;
      const midY = (y1 + y2) / 2 + (Math.random() - 0.5) * displace;
      const left = createBoltPath(x1, y1, midX, midY, displace * 0.52, depth - 1);
      const right = createBoltPath(midX, midY, x2, y2, displace * 0.52, depth - 1);
      return [...left.slice(0, -1), ...right];
    };

    const spawnLightning = (cx: number, cy: number, maxR: number) => {
      const startAngle = Math.random() * Math.PI * 2;
      const startR = maxR * (0.04 + Math.random() * 0.18);
      const endAngle = startAngle + (Math.random() - 0.5) * 2.1;
      const endR = maxR * (0.45 + Math.random() * 0.55);

      const x1 = cx + Math.cos(startAngle) * startR;
      const y1 = cy + Math.sin(startAngle) * startR * 0.55;
      const x2 = cx + Math.cos(endAngle) * endR;
      const y2 = cy + Math.sin(endAngle) * endR * 0.62;

      const mainPath = createBoltPath(x1, y1, x2, y2, 70, 5);
      const segments: BoltPoint[][] = [mainPath];

      const branchCount = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < branchCount; i++) {
        const idx = Math.floor(mainPath.length * (0.25 + Math.random() * 0.5));
        const origin = mainPath[idx];
        const bAngle = endAngle + (Math.random() - 0.5) * 1.4;
        const bLen = maxR * (0.14 + Math.random() * 0.24);
        const bx = origin.x + Math.cos(bAngle) * bLen;
        const by = origin.y + Math.sin(bAngle) * bLen * 0.7;
        segments.push(createBoltPath(origin.x, origin.y, bx, by, 35, 3));
      }

      const boltColors = ["#38bdf8", "#818cf8", "#22d3ee", "#c084fc"];
      bolts.push({
        segments,
        life: 0,
        maxLife: 16 + Math.floor(Math.random() * 18),
        color: boltColors[Math.floor(Math.random() * boltColors.length)],
        width: 1.2 + Math.random() * 1.4,
      });
    };

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };

    window.addEventListener("resize", handleResize);

    let tick = 0;
    let nextBoltIn = 18;

    const render = () => {
      tick += 1;
      const cx = width * 0.5;
      const cy = height * 0.5;
      const maxR = Math.max(width, height) * 0.62;

      ctx.fillStyle = "#030712";
      ctx.fillRect(0, 0, width, height);

      const nebula1 = ctx.createRadialGradient(cx, cy, 10, cx, cy, maxR * 0.72);
      nebula1.addColorStop(0, "rgba(56, 189, 248, 0.22)");
      nebula1.addColorStop(0.28, "rgba(99, 102, 241, 0.16)");
      nebula1.addColorStop(0.62, "rgba(126, 34, 206, 0.09)");
      nebula1.addColorStop(1, "rgba(3, 7, 18, 0)");
      ctx.fillStyle = nebula1;
      ctx.fillRect(0, 0, width, height);

      const nebula2 = ctx.createRadialGradient(
        cx + Math.cos(tick * 0.004) * width * 0.18,
        cy + Math.sin(tick * 0.003) * height * 0.14,
        10,
        cx,
        cy,
        maxR * 0.55
      );
      nebula2.addColorStop(0, "rgba(34, 211, 238, 0.14)");
      nebula2.addColorStop(0.5, "rgba(79, 70, 229, 0.08)");
      nebula2.addColorStop(1, "rgba(3, 7, 18, 0)");
      ctx.fillStyle = nebula2;
      ctx.fillRect(0, 0, width, height);

      for (let i = 0; i < bgStars.length; i++) {
        const s = bgStars[i];
        const a = s.alpha * (0.55 + 0.45 * Math.sin(tick * s.speed + s.phase));
        ctx.fillStyle = `rgba(226, 232, 240, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x * width, s.y * height, s.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.18);

      const ringNodes: BoltPoint[] = [];

      for (let i = 0; i < galaxyStars.length; i++) {
        const p = galaxyStars[i];
        p.angle += p.speed;
        const armAngle = p.arm * ((Math.PI * 2) / 4);
        const spiralTwist = p.radius * 4.4;
        const theta = p.angle + armAngle + spiralTwist;
        const rx = Math.cos(theta) * p.radius * maxR;
        const ry = Math.sin(theta) * p.radius * maxR * 0.42 + p.zOffset * maxR * 0.15;

        const twinkle = 0.6 + 0.4 * Math.sin(tick * p.twinkleSpeed + p.twinkleOffset);
        const alpha = p.alpha * twinkle;

        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(rx, ry, p.size, 0, Math.PI * 2);
        ctx.fill();

        if (i % 18 === 0 && p.radius > 0.12 && p.radius < 0.46) {
          ringNodes.push({ x: rx, y: ry });
        }
      }

      ctx.lineWidth = 0.7;
      for (let i = 0; i < ringNodes.length; i++) {
        for (let j = i + 1; j < ringNodes.length; j++) {
          const dx = ringNodes[i].x - ringNodes[j].x;
          const dy = ringNodes[i].y - ringNodes[j].y;
          const dist = Math.hypot(dx, dy);
          if (dist < 145) {
            ctx.globalAlpha = (1 - dist / 145) * 0.18;
            ctx.strokeStyle = "#38bdf8";
            ctx.beginPath();
            ctx.moveTo(ringNodes[i].x, ringNodes[i].y);
            ctx.lineTo(ringNodes[j].x, ringNodes[j].y);
            ctx.stroke();
          }
        }
      }

      ctx.globalAlpha = 1;
      const coreGlow = ctx.createRadialGradient(0, 0, 2, 0, 0, 95);
      coreGlow.addColorStop(0, "rgba(224, 242, 254, 0.95)");
      coreGlow.addColorStop(0.22, "rgba(56, 189, 248, 0.65)");
      coreGlow.addColorStop(0.55, "rgba(129, 140, 248, 0.2)");
      coreGlow.addColorStop(1, "rgba(3, 7, 18, 0)");
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(0, 0, 95, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      nextBoltIn -= 1;
      if (nextBoltIn <= 0) {
        spawnLightning(cx, cy, maxR);
        if (Math.random() > 0.6) {
          spawnLightning(cx, cy, maxR);
        }
        nextBoltIn = 22 + Math.floor(Math.random() * 44);
      }

      for (let i = bolts.length - 1; i >= 0; i--) {
        const bolt = bolts[i];
        bolt.life += 1;
        const progress = bolt.life / bolt.maxLife;
        if (progress >= 1) {
          bolts.splice(i, 1);
          continue;
        }

        const flicker = Math.random() > 0.25 ? 1 : 0.45;
        const fade = (1 - progress) * flicker;

        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        for (let s = 0; s < bolt.segments.length; s++) {
          const pts = bolt.segments[s];
          if (pts.length < 2) continue;

          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let p = 1; p < pts.length; p++) {
            ctx.lineTo(pts[p].x, pts[p].y);
          }

          ctx.shadowBlur = 22;
          ctx.shadowColor = bolt.color;
          ctx.strokeStyle = bolt.color;
          ctx.globalAlpha = fade * (s === 0 ? 0.9 : 0.6);
          ctx.lineWidth = s === 0 ? bolt.width * 2.2 : bolt.width * 1.1;
          ctx.stroke();

          ctx.shadowBlur = 8;
          ctx.shadowColor = "#ffffff";
          ctx.strokeStyle = "#f0f9ff";
          ctx.globalAlpha = fade * (s === 0 ? 0.95 : 0.65);
          ctx.lineWidth = s === 0 ? bolt.width * 0.75 : bolt.width * 0.4;
          ctx.stroke();
        }

        ctx.restore();
      }

      animationFrameId = window.requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener("resize", handleResize);
      window.cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
      aria-hidden="true"
    />
  );
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = normalizePath(usePathname() || "/");

  const [isMounted, setIsMounted] = useState(false);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [expandedMenu, setExpandedMenu] = useState<string | null>(null);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [introPhase, setIntroPhase] = useState<IntroPhase>("idle");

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
      const storedLoginStatus = localStorage.getItem(STORAGE_KEYS.loggedIn);
      const storedUserData = localStorage.getItem(STORAGE_KEYS.user);
      if (storedLoginStatus === "true" && storedUserData) {
        setCurrentUser(JSON.parse(storedUserData));
        setIsLoggedIn(true);
      }
      setIsSidebarCollapsed(localStorage.getItem(STORAGE_KEYS.sidebarCollapsed) === "true");
    } catch {
      localStorage.removeItem(STORAGE_KEYS.loggedIn);
      localStorage.removeItem(STORAGE_KEYS.user);
    } finally {
      setIsMounted(true);
    }
  }, []);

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

  const handleHeaderMenuClick = (menu: string) => {
    setActiveMenu(menu);
    if (isSidebarCollapsed) {
      setIsSidebarCollapsed(false);
      localStorage.setItem(STORAGE_KEYS.sidebarCollapsed, "false");
    }
    if (window.innerWidth < 768) setIsSidebarOpen(true);
  };

  const toggleSidebarCollapse = () => {
    setIsSidebarCollapsed((prev) => {
      localStorage.setItem(STORAGE_KEYS.sidebarCollapsed, String(!prev));
      return !prev;
    });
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
      const response = await fetch("/api/users", { cache: "no-store" });
      const users = await response.json();
      if (!response.ok) throw new Error(users.error || "Gagal terhubung ke server.");

      const userList: AppUser[] = Array.isArray(users) ? users : [];
      const foundUser = userList.find((u) => {
        if (u.password !== password) return false;

        if (loginMethod === "email") {
          return u.email?.trim().toLowerCase() === identifier;
        }

        const resolvedUsername = u.username?.trim()
          ? u.username.trim().toLowerCase()
          : getUsernameFromEmail(u.email);

        return Boolean(resolvedUsername) && resolvedUsername === identifier;
      });

      if (foundUser) {
        let loggedInUser: AppUser = {
          ...foundUser,
          username: foundUser.username?.trim() || getUsernameFromEmail(foundUser.email),
        };

        try {
          const patchResponse = await fetch("/api/users", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: foundUser.id }),
          });
          if (patchResponse.ok) {
            const updatedData = await patchResponse.json();
            const updatedRow = Array.isArray(updatedData) ? updatedData[0] : updatedData;
            if (updatedRow?.updated_at) {
              loggedInUser = { ...loggedInUser, updated_at: updatedRow.updated_at };
            }
          }
        } catch (patchError) {
          console.error("Gagal memperbarui updated_at login:", patchError);
        }

        persistLogin(loggedInUser);
        setTotalUsers(userList.length);
        router.push(DEFAULT_ROUTE);
      } else {
        setLoginError(
          loginMethod === "email"
            ? "Email atau kata sandi yang Anda masukkan salah."
            : "Username atau kata sandi yang Anda masukkan salah."
        );
      }
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Terjadi kesalahan pada sistem.");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleBypassLogin = () => {
    const mockDevAdmin: AppUser = {
      id: "999-DEV",
      name: "Developer Admin",
      username: "dev.admin",
      email: "dev.admin@teriothq.local",
      authority: "Admin",
      phone: "0812-DEV-MODE",
      updated_at: new Date().toISOString(),
    };
    persistLogin(mockDevAdmin);
    setTotalUsers(1);
    router.push(DEFAULT_ROUTE);
  };

  const handleLogout = () => {
    setIntroPhase("idle");
    setIsLoggedIn(false);
    setCurrentUser(null);
    localStorage.removeItem(STORAGE_KEYS.loggedIn);
    localStorage.removeItem(STORAGE_KEYS.user);
    localStorage.removeItem(STORAGE_KEYS.activeMenu);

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
    <html lang="en" className="dark">
      <head>
        <title>TRANSINDO AIOT STUDIO</title>
        <link
          rel="icon"
          type="image/svg+xml"
          href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none'%3E%3Cpath d='M5.5 4.8C5.5 3.6 6.8 2.9 7.8 3.5L15.6 8.2C16.5 8.7 16.5 10.1 15.6 10.6L11.4 13.1C10.5 13.6 9.3 13.6 8.4 13.1L6.3 11.8C5.8 11.5 5.5 11 5.5 10.4V4.8Z' fill='%235BA4D9'/%3E%3Cpath d='M5.5 13.6C5.5 13 5.8 12.5 6.3 12.2L8.4 10.9C9.3 10.4 10.5 10.4 11.4 10.9L15.6 13.4C16.5 13.9 16.5 15.3 15.6 15.8L7.8 20.5C6.8 21.1 5.5 20.4 5.5 19.2V13.6Z' fill='%23EE3B24'/%3E%3Cpath d='M11.4 10.9L15.6 8.2L19.8 10.7C20.8 11.3 20.8 12.7 19.8 13.3L15.6 15.8L11.4 13.1C10.5 12.6 10.5 11.4 11.4 10.9Z' fill='%23626B9E'/%3E%3C/svg%3E"
        />
        <style>{`
          @media screen and (max-width: 768px) {
            .mobile-zoom { zoom: 0.75; }
          }
          .custom-scrollbar::-webkit-scrollbar { width: 6px; height: 6px; }
          .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
          .custom-scrollbar::-webkit-scrollbar-thumb { background: #334155; border-radius: 9999px; }
          .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #475569; }
          .no-scrollbar::-webkit-scrollbar { display: none; }
          .no-scrollbar { scrollbar-width: none; }
        `}</style>
      </head>

      <body className="bg-slate-950 text-slate-100 font-sans antialiased mobile-zoom selection:bg-cyan-500/30 selection:text-cyan-200">
        {!isMounted ? (
          <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-slate-950">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/25">
              <Loader2 className="h-6 w-6 text-white animate-spin" />
            </div>
            <span className="text-cyan-400 text-xs font-bold tracking-[0.3em] uppercase animate-pulse">
              Memuat Sistem...
            </span>
          </div>
        ) : !isLoggedIn ? (
          <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 relative overflow-hidden bg-[#030712]">
            <ArtificialLightningGalaxy />
            <div className="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full bg-cyan-500/15 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-violet-600/20 blur-3xl" />

            <div className="relative z-10 w-full max-w-md">
              <div className="bg-slate-950/65 backdrop-blur-xl border border-cyan-400/20 ring-1 ring-white/5 p-8 sm:p-10 rounded-3xl shadow-2xl shadow-cyan-950/60">
                <div className="flex flex-col items-center text-center mb-8 select-none">
                  <div className="h-16 w-16 mb-4 rounded-2xl bg-slate-900/90 border border-cyan-500/30 flex items-center justify-center shadow-lg shadow-cyan-500/20">
                    <BrandMark className="w-10 h-10 drop-shadow-[0_4px_14px_rgba(56,189,248,0.45)]" />
                  </div>

                  <h1 className="flex flex-col items-center leading-none">
                    <span className="text-2xl sm:text-3xl font-extrabold tracking-wider bg-gradient-to-r from-cyan-300 via-blue-400 to-violet-400 bg-clip-text text-transparent">
                      TRANSINDO
                    </span>
                    <span className="mt-1.5 text-xs sm:text-sm font-bold tracking-[0.26em] bg-gradient-to-r from-slate-300 via-cyan-300 to-indigo-400 bg-clip-text text-transparent uppercase">
                      AIOT STUDIO
                    </span>
                  </h1>

                  <p className="mt-3 text-sm text-slate-400 font-medium">
                    Silakan masuk menggunakan email atau username.
                  </p>
                </div>

                {loginError && (
                  <div className="mb-6 flex items-start gap-3 rounded-xl bg-red-950/60 border border-red-500/40 p-4 text-sm text-red-300 animate-in fade-in slide-in-from-top-2 duration-300">
                    <AlertCircle className="h-5 w-5 shrink-0 text-red-400" />
                    <p className="font-semibold">{loginError}</p>
                  </div>
                )}

                <form onSubmit={handleLogin} className="flex flex-col gap-5">
                  <div className="flex flex-col gap-2">
                    <span className={labelClass}>Masuk Dengan</span>
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-900/90 p-1 border border-slate-800">
                      <button
                        type="button"
                        onClick={() => handleLoginMethodChange("email")}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-all ${
                          loginMethod === "email"
                            ? "bg-slate-800 text-cyan-300 shadow-sm ring-1 ring-cyan-500/30"
                            : "text-slate-400 hover:text-slate-200"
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
                            ? "bg-slate-800 text-cyan-300 shadow-sm ring-1 ring-cyan-500/30"
                            : "text-slate-400 hover:text-slate-200"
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
                        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                      ) : (
                        <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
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
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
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
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-800 transition-colors"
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
                      className="w-full rounded-xl bg-gradient-to-r from-cyan-500 via-blue-600 to-violet-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-cyan-500/25 hover:shadow-xl hover:shadow-cyan-400/35 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-70 disabled:cursor-not-allowed disabled:hover:translate-y-0 transition-all flex justify-center items-center uppercase tracking-wider"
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
                        className="w-full rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-2.5 text-xs font-bold text-amber-300 hover:bg-amber-500/20 transition-all flex justify-center items-center gap-2 uppercase tracking-wider"
                      >
                        <Zap className="h-3.5 w-3.5" /> Bypass Dev Login (Admin)
                      </button>
                    )}

                    <div className="flex items-center gap-3 my-1">
                      <div className="h-px flex-1 bg-slate-800" />
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">atau</span>
                      <div className="h-px flex-1 bg-slate-800" />
                    </div>

                    <button
                      type="button"
                      onClick={openRegisterModal}
                      className="w-full rounded-xl bg-slate-900/80 border border-slate-700/80 px-3 py-2.5 text-xs font-bold text-slate-200 hover:border-emerald-500/50 hover:text-emerald-300 hover:bg-emerald-950/40 transition-all flex justify-center items-center gap-2 shadow-sm"
                    >
                      <MessageCircle className="h-4 w-4 text-emerald-400" />
                      Belum punya akun? Daftar Sekarang
                    </button>
                  </div>
                </form>
              </div>
              <p className="mt-6 text-center text-[11px] font-medium text-slate-400/80">
                © {new Date().getFullYear()} TRANSINDO · All rights reserved
              </p>
            </div>

            {isRegisterModalOpen && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200"
                onClick={closeRegisterModal}
              >
                <div
                  className="w-full max-w-md relative max-h-[90vh] overflow-y-auto custom-scrollbar rounded-3xl bg-slate-900 border border-slate-700/80 shadow-2xl shadow-black/60"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={closeRegisterModal}
                    className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-100 transition-colors rounded-full hover:bg-slate-800 z-10"
                    aria-label="Tutup modal"
                  >
                    <X className="h-5 w-5" />
                  </button>

                  {registerSuccess ? (
                    <div className="p-8 text-center flex flex-col items-center gap-5 animate-in zoom-in-95 duration-300">
                      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-500/30 mt-2">
                        <CheckCircle2 className="h-8 w-8 text-emerald-400" />
                      </div>
                      <div className="space-y-2">
                        <h2 className="text-xl font-extrabold tracking-tight text-slate-100">
                          Formulir Siap Dikirim ke WhatsApp
                        </h2>
                        <p className="text-slate-400 text-sm font-medium">
                          WhatsApp ke nomor <span className="font-semibold text-slate-200">085163657641</span> telah dibuka dengan data Anda. Silakan tekan tombol Kirim di aplikasi WhatsApp.
                        </p>
                      </div>

                      <div className="w-full flex flex-col gap-2.5 mt-1">
                        <a
                          href={generatedWaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white px-4 py-3 text-sm font-bold hover:bg-emerald-500 transition-colors shadow-md shadow-emerald-950/60"
                        >
                          <MessageCircle className="h-4 w-4" />
                          Buka WhatsApp Sekarang
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={closeRegisterModal}
                          className="w-full rounded-xl bg-slate-800 text-slate-200 px-4 py-2.5 text-sm font-semibold hover:bg-slate-700 transition-colors"
                        >
                          Tutup
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-7 sm:p-8 flex flex-col gap-5 animate-in zoom-in-95 duration-300">
                      <div className="flex flex-col gap-1.5 text-center mt-1">
                        <div className="mx-auto mb-1 h-12 w-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                          <MessageCircle className="h-6 w-6 text-emerald-400" />
                        </div>
                        <h2 className="text-xl font-extrabold tracking-tight text-slate-100">
                          Daftar Akun Baru
                        </h2>
                        <p className="text-sm text-slate-400">
                          Isi formulir singkat di bawah, data akan diteruskan otomatis ke WhatsApp admin (<span className="font-semibold text-slate-200">085163657641</span>).
                        </p>
                      </div>

                      {registerError && (
                        <div className="flex items-start gap-2.5 rounded-xl bg-red-950/60 border border-red-500/40 p-3.5 text-xs text-red-300 font-semibold">
                          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
                          <span>{registerError}</span>
                        </div>
                      )}

                      <form onSubmit={handleRegisterSubmit} className="flex flex-col gap-4">
                        <label className="flex flex-col gap-1.5 text-sm">
                          <span className={labelClass}>
                            Nama Lengkap <span className="text-red-400">*</span>
                          </span>
                          <div className="relative">
                            <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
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
                            Pekerjaan / Jabatan <span className="text-red-400">*</span>
                          </span>
                          <div className="relative">
                            <Briefcase className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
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
                            Produk yang Diminati <span className="text-red-400">*</span>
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
                                      ? "bg-cyan-500/15 border-cyan-400 text-cyan-200 ring-2 ring-cyan-500/20"
                                      : "bg-slate-800/70 border-slate-700 text-slate-300 hover:bg-slate-800 hover:border-slate-600"
                                  }`}
                                >
                                  <span>{product}</span>
                                  <span
                                    className={`h-4 w-4 rounded-md border flex items-center justify-center ${
                                      selected
                                        ? "bg-cyan-500 border-cyan-400 text-slate-950"
                                        : "border-slate-600 bg-slate-900"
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
                          className="mt-2 w-full rounded-xl bg-emerald-600 text-white px-4 py-3 text-sm font-bold hover:bg-emerald-500 shadow-md shadow-emerald-950/60 transition-all flex justify-center items-center gap-2"
                        >
                          <MessageCircle className="h-4 w-4" />
                          Kirim Formulir ke WhatsApp
                        </button>

                        <div className="flex items-center gap-3">
                          <div className="h-px flex-1 bg-slate-800" />
                          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                            atau
                          </span>
                          <div className="h-px flex-1 bg-slate-800" />
                        </div>

                        <a
                          href={directWaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full rounded-xl border border-slate-700 bg-slate-800/70 hover:bg-slate-800 text-slate-200 px-4 py-2.5 text-xs font-semibold transition-all flex justify-center items-center gap-1.5"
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
            <div className="min-h-screen bg-slate-950 flex flex-col" style={INTRO_STYLES[introPhase]}>
              <header className="sticky top-0 z-40 w-full border-b border-slate-800/90 bg-slate-900/85 backdrop-blur-md shadow-[0_1px_12px_rgba(0,0,0,0.45)]">
                <div className="w-full px-3 md:px-6 h-16 flex items-center justify-between gap-3 md:gap-6">
                  <div className="flex items-center gap-2 md:gap-3 shrink-0">
                    <button
                      className="md:hidden text-slate-400 hover:text-cyan-300 transition-colors p-2 rounded-lg hover:bg-slate-800"
                      onClick={() => setIsSidebarOpen(true)}
                      aria-label="Buka menu"
                    >
                      <Menu className="w-5 h-5" />
                    </button>

                    <button
                      className="hidden md:flex items-center justify-center text-slate-400 hover:text-cyan-300 hover:bg-slate-800 transition-colors p-2 rounded-lg border border-slate-800 hover:border-cyan-500/40"
                      onClick={toggleSidebarCollapse}
                      title={isSidebarCollapsed ? "Tampilkan Sidebar" : "Sembunyikan Sidebar"}
                    >
                      {isSidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
                    </button>

                    <Link href={DEFAULT_ROUTE} className="flex items-center gap-3 group select-none">
                      <div className="relative h-9 w-9 flex items-center justify-center group-hover:scale-105 transition-transform duration-300">
                        <BrandMark className="w-8 h-8 drop-shadow-[0_2px_10px_rgba(56,189,248,0.4)]" />
                      </div>

                      <div className="hidden sm:flex flex-col leading-none">
                        <span className="text-base md:text-lg font-extrabold tracking-wider bg-gradient-to-r from-cyan-300 via-blue-400 to-violet-400 bg-clip-text text-transparent">
                          TRANSINDO
                        </span>
                        <span className="mt-0.5 text-[10px] md:text-[11px] font-bold tracking-[0.22em] bg-gradient-to-r from-slate-300 via-cyan-300 to-indigo-400 bg-clip-text text-transparent uppercase">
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
                              ? "bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/30"
                              : "text-slate-400 hover:text-cyan-300 hover:bg-slate-800/70"
                          }`}
                        >
                          <Icon className={`h-4 w-4 ${isActive ? "text-cyan-300" : "text-slate-500"}`} />
                          {menu}
                        </button>
                      );
                    })}
                  </nav>

                  <div className="flex items-center gap-2 md:gap-3 shrink-0">
                    <div className="hidden lg:flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 px-3 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-wider">
                      <span className="relative flex h-2 w-2">
                        <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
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
                              ? "border-cyan-500/50 bg-slate-800"
                              : "border-slate-700/80 bg-slate-900 hover:border-cyan-500/40 hover:bg-slate-800"
                          }`}
                        >
                          <div className="w-8 h-8 flex items-center justify-center rounded-full bg-gradient-to-br from-cyan-500 to-violet-600 text-white font-bold text-xs uppercase">
                            {activeUser.NickName.charAt(0)}
                          </div>
                          <div className="text-left leading-tight hidden sm:block">
                            <div className="text-xs font-bold text-slate-100 capitalize">{activeUser.NickName}</div>
                            <div className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">{activeUser.Level}</div>
                          </div>
                          <ChevronDown
                            className={`h-3.5 w-3.5 text-slate-400 transition-transform ${isProfileOpen ? "rotate-180" : ""}`}
                          />
                        </button>

                        {isProfileOpen && (
                          <div className="absolute right-0 mt-2 w-64 bg-slate-900 rounded-2xl shadow-2xl shadow-black/60 border border-slate-700/80 z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
                            <div className="flex items-center gap-3 p-4 bg-gradient-to-br from-slate-800/90 to-indigo-950/60 border-b border-slate-800">
                              <div className="w-10 h-10 flex items-center justify-center rounded-full bg-gradient-to-br from-cyan-500 to-violet-600 text-white font-bold text-sm uppercase shadow">
                                {activeUser.NickName.charAt(0)}
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-slate-100 truncate">{activeUser.Full_Name}</div>
                                <span className="inline-block mt-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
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
                                  <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">{k}</span>
                                  <span className="text-slate-200 font-semibold truncate">{v}</span>
                                </div>
                              ))}
                            </div>
                            <div className="border-t border-slate-800 p-2">
                              <button
                                onClick={handleLogout}
                                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors"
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
                    className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden animate-in fade-in duration-200"
                    onClick={() => setIsSidebarOpen(false)}
                  />
                )}

                <aside
                  className={`fixed inset-y-0 left-0 z-50 w-72 bg-slate-900 border-r border-slate-800 shadow-2xl shadow-black/50 md:shadow-none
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
                            <div className="h-8 w-8 rounded-lg bg-cyan-500/15 ring-1 ring-cyan-500/30 flex items-center justify-center">
                              <Icon className="h-4 w-4 text-cyan-300" />
                            </div>
                          );
                        })()}
                        <div className="leading-tight">
                          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Menu</p>
                          <h2 className="text-sm font-extrabold text-slate-100">{currentMenu}</h2>
                        </div>
                      </div>
                      <button
                        className="md:hidden text-slate-400 hover:text-slate-100 p-1.5 bg-slate-800 rounded-lg"
                        onClick={() => setIsSidebarOpen(false)}
                        aria-label="Tutup menu"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="mx-4 mb-3 h-px bg-slate-800" />

                    <nav className="flex-1 overflow-y-auto space-y-1 px-3 pb-6 custom-scrollbar">
                      {menuData[currentMenu]?.map((item, index) => {
                        if (item.locked) {
                          return (
                            <div
                              key={`${item.label}-${index}`}
                              aria-disabled="true"
                              title="Fitur terkunci"
                              className="flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium text-slate-500 opacity-60 cursor-not-allowed select-none"
                            >
                              <span>{item.label}</span>
                              <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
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
                                    ? "text-cyan-300 font-bold bg-cyan-500/10"
                                    : `hover:bg-slate-800/70 ${getMenuTextColor(item.status, false)}`
                                }`}
                              >
                                <span>{item.label}</span>
                                <ChevronRight
                                  className={`h-4 w-4 transition-transform duration-200 ${
                                    isExpanded ? "rotate-90 text-cyan-300" : "text-slate-500"
                                  }`}
                                />
                              </button>

                              <div
                                className={`grid transition-all duration-200 ease-in-out ${
                                  isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                                }`}
                              >
                                <div className="overflow-hidden">
                                  <div className="ml-4 mt-1 mb-2 space-y-0.5 border-l-2 border-slate-800 pl-2">
                                    {item.subItems.map((sub, subIdx) => {
                                      if (sub.locked) {
                                        return (
                                          <div
                                            key={`${sub.label}-${subIdx}`}
                                            aria-disabled="true"
                                            title="Fitur terkunci"
                                            className="flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium text-slate-500 opacity-60 cursor-not-allowed select-none"
                                          >
                                            <span>{sub.label}</span>
                                            <Lock className="h-3 w-3 shrink-0 text-slate-500" />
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
                                              ? "bg-gradient-to-r from-cyan-600 to-indigo-600 text-white font-bold shadow-sm shadow-cyan-950/60"
                                              : `hover:bg-slate-800 ${getMenuTextColor(sub.status, true)}`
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
                                ? "bg-cyan-500/15 text-cyan-300 font-bold ring-1 ring-cyan-500/30"
                                : `hover:bg-slate-800/70 ${getMenuTextColor(item.status, false)}`
                            }`}
                          >
                            {isActive && (
                              <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r-full bg-cyan-400" />
                            )}
                            <span>{item.label}</span>
                            <ChevronRight
                              className={`h-4 w-4 transition-all ${
                                isActive
                                  ? "text-cyan-300 opacity-100"
                                  : "text-cyan-400 opacity-0 group-hover:opacity-100 group-hover:translate-x-1"
                              }`}
                            />
                          </Link>
                        );
                      })}
                    </nav>

                    <div className="border-t border-slate-800 px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                      Transindo AIOT Studio &copy; {new Date().getFullYear()}
                    </div>
                  </div>
                </aside>

                <main className="flex-1 min-w-0 bg-slate-950 text-slate-100">{children}</main>
              </div>
            </div>

            {introPhase !== "idle" && (
              <Intro duration={INTRO_DURATION} onReveal={handleIntroReveal} onFinish={handleIntroFinish} />
            )}

            {introPhase !== "playing" && <TransindoChatbot />}
          </>
        )}
      </body>
    </html>
  );
}
