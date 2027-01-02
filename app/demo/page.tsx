"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  ClipboardCheck,
  Cog,
  Cpu,
  Factory,
  HardHat,
  Loader2,
  TrendingUp,
  Wrench,
} from "lucide-react";

type IconType = React.ComponentType<{ className?: string }>;
type ProductId = "iot" | "maintenance" | "production";

type Role = {
  id: string;
  label: string;
  icon: IconType;
  recommended: ProductId;
};

type Product = {
  id: ProductId;
  title: string;
  description: string;
  href: string;
  icon: IconType;
  tone: string;
  iconBg: string;
  border: string;
  glow: string;
  badge: string;
};

const USER_STORAGE_KEY = "currentUser";
const ROLE_STORAGE_KEY = "userRole";

const ROLES: Role[] = [
  { id: "engineering", label: "Engineering", icon: Cog, recommended: "maintenance" },
  { id: "sales", label: "Sales", icon: TrendingUp, recommended: "iot" },
  { id: "production", label: "Production", icon: Factory, recommended: "production" },
  { id: "shee", label: "SHEE", icon: HardHat, recommended: "iot" },
  { id: "quality", label: "Quality Assurance", icon: ClipboardCheck, recommended: "production" },
  { id: "maintenance", label: "Maintenance", icon: Wrench, recommended: "maintenance" },
];

const PRODUCTS: Product[] = [
  {
    id: "iot",
    title: "IoT",
    description: "Pantau dan kendalikan robot lewat SCADA secara real time.",
    href: "/demo/iot/scada_robot",
    icon: Cpu,
    tone: "text-cyan-600 dark:text-cyan-300",
    iconBg: "from-cyan-400 to-sky-500",
    border: "hover:border-cyan-400 dark:hover:border-cyan-400/70",
    glow: "hover:shadow-cyan-400/25",
    badge: "bg-cyan-50 text-cyan-700 dark:bg-cyan-400/15 dark:text-cyan-200",
  },
  {
    id: "maintenance",
    title: "Engineering & Maintenance",
    description: "Lihat kondisi seluruh mesin dan kelola pekerjaan perawatan.",
    href: "/demo/maintenance/new_overview_machine",
    icon: Wrench,
    tone: "text-indigo-600 dark:text-indigo-300",
    iconBg: "from-indigo-500 to-violet-500",
    border: "hover:border-indigo-400 dark:hover:border-indigo-400/70",
    glow: "hover:shadow-indigo-400/25",
    badge: "bg-indigo-50 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-200",
  },
  {
    id: "production",
    title: "Production",
    description: "Buka dashboard monitoring produksi untuk melihat output terkini.",
    href: "/demo/dashboard/production_monitoring",
    icon: Factory,
    tone: "text-emerald-600 dark:text-emerald-300",
    iconBg: "from-emerald-400 to-teal-500",
    border: "hover:border-emerald-400 dark:hover:border-emerald-400/70",
    glow: "hover:shadow-emerald-400/25",
    badge: "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-200",
  },
];

const StepTitle = ({ index, title, done }: { index: number; title: string; done: boolean }) => (
  <div className="flex items-center gap-3">
    <span
      className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold transition-colors ${
        done
          ? "bg-cyan-500 text-white dark:bg-cyan-400 dark:text-slate-950"
          : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
      }`}
    >
      {done ? <Check className="h-3.5 w-3.5" /> : index}
    </span>
    <h2 className="font-display text-base font-semibold text-slate-800 dark:text-slate-100 sm:text-lg">
      {title}
    </h2>
  </div>
);

export default function HomePage() {
  const router = useRouter();
  const [userName, setUserName] = useState("");
  const [roleId, setRoleId] = useState<string | null>(null);
  const [redirectingId, setRedirectingId] = useState<ProductId | null>(null);

  const activeRole = useMemo(() => ROLES.find((r) => r.id === roleId) ?? null, [roleId]);

  useEffect(() => {
    try {
      const rawUser = localStorage.getItem(USER_STORAGE_KEY);
      if (rawUser) {
        const user = JSON.parse(rawUser);
        setUserName(user?.name || user?.username || "");
      }
      const storedRole = localStorage.getItem(ROLE_STORAGE_KEY);
      if (storedRole && ROLES.some((r) => r.id === storedRole)) setRoleId(storedRole);
    } catch {}
  }, []);

  useEffect(() => {
    PRODUCTS.forEach((product) => router.prefetch(product.href));
  }, [router]);

  const handleProductSelect = (product: Product) => {
    if (!activeRole || redirectingId) return;
    try {
      localStorage.setItem(ROLE_STORAGE_KEY, activeRole.id);
    } catch {}
    setRedirectingId(product.id);
    router.push(product.href);
  };

  return (
    <section className="relative flex min-h-[calc(100vh-4rem)] w-full items-center justify-center overflow-hidden px-4 py-10 sm:px-6">
      <style>{`@keyframes aiot-orbit { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

      <div className="relative z-10 w-full max-w-4xl">
        <div className="relative flex flex-col items-center px-2 py-10 text-center sm:py-14">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="absolute h-[17rem] w-[17rem] rounded-full border border-indigo-200/70 dark:border-cyan-400/15 sm:h-[24rem] sm:w-[24rem]" />
            <div className="absolute h-[22rem] w-[22rem] animate-[aiot-orbit_60s_linear_infinite] rounded-full border border-dashed border-cyan-300/60 motion-reduce:animate-none dark:border-cyan-400/25 sm:h-[32rem] sm:w-[32rem]">
              <span className="absolute -top-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-cyan-400 shadow-[0_0_14px_4px_rgba(34,211,238,0.65)]" />
            </div>
            <div className="absolute h-[28rem] w-[28rem] animate-[aiot-orbit_90s_linear_infinite_reverse] rounded-full border border-indigo-200/50 motion-reduce:animate-none dark:border-indigo-400/15 sm:h-[42rem] sm:w-[42rem]">
              <span className="absolute bottom-[12%] left-[6%] h-2 w-2 rounded-full bg-violet-400 shadow-[0_0_12px_3px_rgba(167,139,250,0.6)]" />
            </div>
          </div>

          <div className="relative">
            <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl lg:text-5xl">
              Selamat datang{userName ? `, ${userName}` : ""}
            </h1>
            <p className="font-display mt-2 bg-gradient-to-r from-cyan-600 via-indigo-600 to-violet-600 bg-clip-text text-xl font-medium text-transparent dark:from-cyan-300 dark:via-sky-300 dark:to-violet-300 sm:text-2xl">
              di Transindo AIOT Studio
            </p>
            <p className="mx-auto mt-5 max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
              Pilih role pekerjaan Anda, lalu pilih produk yang ingin dibuka. Anda akan langsung diarahkan ke halamannya.
            </p>
          </div>
        </div>

        <div className="mt-4">
          <StepTitle index={1} title="Pilih role pekerjaan Anda" done={Boolean(activeRole)} />
          <div role="radiogroup" aria-label="Role pekerjaan" className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {ROLES.map((role) => {
              const Icon = role.icon;
              const selected = role.id === roleId;
              return (
                <button
                  key={role.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={Boolean(redirectingId)}
                  onClick={() => setRoleId(role.id)}
                  className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-left text-sm font-semibold backdrop-blur-md transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:cursor-not-allowed ${
                    selected
                      ? "border-indigo-500 bg-indigo-50/90 text-indigo-800 shadow-lg shadow-indigo-200/60 dark:border-cyan-400 dark:bg-cyan-400/10 dark:text-cyan-100 dark:shadow-cyan-500/15"
                      : "border-slate-200 bg-white/70 text-slate-700 hover:border-indigo-300 hover:bg-white dark:border-slate-700/70 dark:bg-slate-900/60 dark:text-slate-200 dark:hover:border-cyan-400/50 dark:hover:bg-slate-900"
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                      selected
                        ? "bg-indigo-600 text-white dark:bg-cyan-400 dark:text-slate-950"
                        : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <span className="leading-tight">{role.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-10">
          <StepTitle index={2} title="Pilih produk yang Anda cari" done={Boolean(redirectingId)} />
          <p
            aria-live="polite"
            className="mt-2 min-h-[1.25rem] text-xs text-slate-500 dark:text-slate-400"
          >
            {activeRole
              ? `Role aktif: ${activeRole.label}. Pilih satu produk untuk membuka halamannya.`
              : "Pilih role terlebih dahulu untuk membuka produk."}
          </p>

          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3">
            {PRODUCTS.map((product) => {
              const Icon = product.icon;
              const isLoading = redirectingId === product.id;
              const isRecommended = activeRole?.recommended === product.id;
              const disabled = !activeRole || Boolean(redirectingId);
              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleProductSelect(product)}
                  className={`group relative flex flex-col items-start gap-4 overflow-hidden rounded-2xl border border-slate-200 bg-white/75 p-5 text-left backdrop-blur-md transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 dark:border-slate-700/70 dark:bg-slate-900/60 ${
                    disabled
                      ? "cursor-not-allowed opacity-55"
                      : `hover:-translate-y-1 hover:shadow-xl ${product.border} ${product.glow}`
                  } ${isLoading ? "border-cyan-400 ring-2 ring-cyan-400/40" : ""}`}
                >
                  <span className={`pointer-events-none absolute left-0 top-0 h-3.5 w-3.5 border-l-2 border-t-2 border-current opacity-70 ${product.tone}`} />
                  <span className={`pointer-events-none absolute bottom-0 right-0 h-3.5 w-3.5 border-b-2 border-r-2 border-current opacity-70 ${product.tone}`} />

                  <div className="flex w-full items-start justify-between gap-2">
                    <span
                      className={`flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md ${product.iconBg}`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    {isRecommended && (
                      <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${product.badge}`}>
                        Cocok untuk {activeRole?.label}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      {product.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {product.description}
                    </p>
                  </div>

                  <span className={`mt-auto inline-flex items-center gap-1.5 text-sm font-semibold ${product.tone}`}>
                    {isLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Membuka halaman
                      </>
                    ) : (
                      <>
                        Buka {product.title}
                        <ArrowRight className="h-4 w-4 transition-transform group-enabled:group-hover:translate-x-1" />
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}