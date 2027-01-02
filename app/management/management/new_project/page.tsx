"use client";

import {
  CSSProperties,
  FormEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowRight,
  BarChart3,
  Bold,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Check,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Edit2,
  FileText,
  FolderKanban,
  Layers3,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Package,
  Paperclip,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingCart,
  Truck,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Underline,
  WalletCards,
  X,
  type LucideIcon,
} from "lucide-react";

import ModalQoPo from "./qo_po";
import ModalBast from "./bast";
import ModalInvoice from "./invoice";
import ModalDeliveryOrder from "./do";
import type {
  BomGroup,
  BomItem,
  PrintType,
} from "./types";
import BomEditor, { BomPrint } from "./bom_editor";
import ProjectWizard, { TimelineEditor, buildTimeline, today as todayPlan, type PlanRow } from "./project_wizard";

const PROJECT_API = "/api/management/project";
const BOM_API = "/api/management/create_bom";
const COST_API = "/api/management/cost_analysist";

async function requestJson(url: string, method = "GET", body?: unknown) {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();
  let result: any = {};
  try {
    result = text ? JSON.parse(text) : {};
  } catch {
    result = { message: text || `HTTP ${response.status}` };
  }

  if (!response.ok) {
    throw new Error(result?.message || result?.error || `HTTP ${response.status}`);
  }
  return result;
}

type ProjectStage =
  | "opportunity_crm"
  | "presales"
  | "inspection"
  | "bom_design"
  | "quotation_po"
  | "project_planning"
  | "project_running"
  | "commissioning"
  | "invoicing"
  | "payment";

type ProjectStatus =
  | "In Progress"
  | "Completed"
  | "On Hold"
  | "Delayed"
  | "Drop";

type StageStatus = "Pending" | "In Progress" | "Completed" | "Issue";
type FinalCategory = "none" | "completed_green" | "closed_red";

type StageHistoryEntry = {
  entered_at?: string | null;
  completed_at?: string | null;
  plan_start_date?: string | null;
  plan_end_date?: string | null;
};

type StageNote = {
  notes?: string;
  stage_status?: StageStatus;
  rich_text?: string;
  contact_person?: string;
  presentation_url?: string;
  images?: string[];
  documents?: string[];
  links?: string[];
  [key: string]: unknown;
};

type ProjectRecord = {
  id: string;
  project_name: string;
  client_company: string;
  current_stage: ProjectStage;
  status: ProjectStatus;
  stage_notes: Partial<Record<ProjectStage, StageNote>>;
  stage_history: Partial<Record<ProjectStage, StageHistoryEntry>>;
  final_category: FinalCategory;
  start_date: string | null;
  target_completion_date: string | null;
  created_at: string;
  updated_at: string;
  synthetic?: boolean;
};

type StageUpdateData = {
  notes: string;
  rich_text: string;
  stage_status: StageStatus;
  plan_start_date?: string;
  plan_end_date?: string;
};

type StageMeta = {
  id: ProjectStage;
  label: string;
  shortLabel: string;
  description: string;
  icon: LucideIcon;
  color: string;
  soft: string;
  border: string;
};

const PROJECT_STAGES: StageMeta[] = [
  { id: "opportunity_crm", label: "Opportunity / CRM", shortLabel: "CRM", description: "Initial opportunity identified in CRM", icon: AlertCircle, color: "bg-blue-600", soft: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300", border: "border-blue-200 dark:border-blue-800/60" },
  { id: "presales", label: "Pre-Sales", shortLabel: "PRE-SALES", description: "Pre-sales activities and presentations", icon: Target, color: "bg-blue-600", soft: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300", border: "border-blue-200 dark:border-blue-800/60" },
  { id: "inspection", label: "Inspection", shortLabel: "INSPECTION", description: "Company visit and site assessment", icon: Search, color: "bg-blue-600", soft: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300", border: "border-blue-200 dark:border-blue-800/60" },
  { id: "bom_design", label: "BOM & Design", shortLabel: "BOM", description: "Bill of Materials and design phase", icon: Package, color: "bg-blue-600", soft: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300", border: "border-blue-200 dark:border-blue-800/60" },
  { id: "quotation_po", label: "Quotation & PO", shortLabel: "QO / PO", description: "Quotation and Purchase Order phase", icon: FileText, color: "bg-blue-600", soft: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300", border: "border-blue-200 dark:border-blue-800/60" },
  { id: "project_planning", label: "Project Planning", shortLabel: "PLANNING", description: "Timeline, materials, and manpower planning", icon: CalendarDays, color: "bg-blue-600", soft: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300", border: "border-blue-200 dark:border-blue-800/60" },
  { id: "project_running", label: "Project Running", shortLabel: "RUNNING", description: "Hardware and software installation", icon: ArrowRight, color: "bg-blue-600", soft: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300", border: "border-blue-200 dark:border-blue-800/60" },
  { id: "commissioning", label: "Commissioning", shortLabel: "COMMISSIONING", description: "FAT and SAT testing", icon: ClipboardCheck, color: "bg-blue-600", soft: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300", border: "border-blue-200 dark:border-blue-800/60" },
  { id: "invoicing", label: "Invoicing", shortLabel: "INVOICE", description: "Invoice, BAST, and tax invoice", icon: Receipt, color: "bg-blue-600", soft: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300", border: "border-blue-200 dark:border-blue-800/60" },
  { id: "payment", label: "Payment", shortLabel: "PAYMENT", description: "Payment processing and project completion", icon: CheckCircle2, color: "bg-blue-600", soft: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300", border: "border-blue-200 dark:border-blue-800/60" },
];

type BomRow = BomItem & {
  bom_code?: string | null;
  qo_number?: string | null;
  project_name?: string | null;
  created_at?: string;
};

type DocumentGroup = BomGroup & {
  group_key: string;
  bom_code: string | null;
  project_name: string | null;
  qo_number?: string;
  date_created: string;
  items: BomRow[];
};

type EntryType = "income" | "expense" | "allocation";
type TransactionType = Exclude<EntryType, "allocation">;
type AllocationGroup = string;

type CostEntry = {
  id: number;
  project_id: string | null;
  project_name: string;
  entry_type: EntryType;
  category: string;
  description: string | null;
  amount: number;
  entry_date: string;
  reference_no: string | null;
  alloc_group: AllocationGroup | null;
  percent: number | null;
  is_auto: boolean | null;
  created_at: string;
};

type CostSummary = {
  project_name: string;
  quotation_total: number;
  bom_cost_total: number;
  bom_count: number;
  allocation_total: number;
  total_income: number;
  total_expense: number;
  entry_count: number;
  net_profit: number;
  net_profit_projected: number;
  income_remaining: number;
  overrun: number;
  cash_balance: number;
};

type TransactionForm = {
  entry_type: TransactionType;
  category: string;
  amount: string;
  entry_date: string;
  description: string;
};

type AllocationRow = {
  key: string;
  id: number | null;
  originalName: string | null;
  group: AllocationGroup;
  name: string;
  auto: boolean;
  percent: string;
  amount: string;
};

const DAY_MS = 86_400_000;

const numberOf = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const idr = (value: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value || 0);

const percentText = (value: number) =>
  `${(Number.isFinite(value) ? value : 0).toFixed(1)}%`;

const normalize = (value: unknown) => String(value ?? "").trim().toLowerCase();

const isDroppedProject = (project: Pick<ProjectRecord, "status" | "final_category">) =>
  project.status === "Drop" || project.final_category === "closed_red";

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

const plainTextToRichText = (value: string) =>
  escapeHtml(value).replace(/\r?\n/g, "<br>");

const sanitizeRichText = (value: string) => {
  if (!value) return "";
  const withoutUnsafeBlocks = value.replace(
    /<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    "",
  );

  const normalized = withoutUnsafeBlocks
    .replace(/<div>\s*<br\s*\/?>\s*<\/div>/gi, "<div></div>")
    .replace(/<div>/gi, (_tag, offset: number, whole: string) =>
      offset === 0 || /<\/(ul|ol|p)>$/i.test(whole.slice(0, offset)) ? "" : "<br>",
    )
    .replace(/<\/div>/gi, "");

  return normalized.replace(/<[^>]*>/g, (tag) => {
    const match = tag.match(
      /^<\s*(\/?)\s*(p|br|strong|b|em|i|u|ul|ol|li)\s*\/?\s*>$/i,
    );
    if (!match) return "";
    const closing = match[1] ? "/" : "";
    const name = match[2].toLowerCase();
    return name === "br" ? "<br>" : `<${closing}${name}>`;
  });
};

const todayInput = () => {
  const date = new Date();
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
};

const parseDate = (value: string) =>
  new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);

const dateValue = (value?: string | null) => {
  if (!value) return null;
  const date = parseDate(value);
  if (Number.isNaN(date.getTime())) return null;
  date.setHours(0, 0, 0, 0);
  return date;
};

const formatDate = (value?: string | null, withTime = false) => {
  if (!value) return "—";
  const date = parseDate(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
};

const stageIndex = (stage: ProjectStage) =>
  PROJECT_STAGES.findIndex((item) => item.id === stage);

const stageMeta = (stage: ProjectStage) =>
  PROJECT_STAGES.find((item) => item.id === stage) ?? PROJECT_STAGES[0];

const stageStatusOf = (project: ProjectRecord, stage: ProjectStage): StageStatus =>
  project.stage_notes?.[stage]?.stage_status || "Pending";

const completedStagesOf = (project: ProjectRecord) =>
  PROJECT_STAGES.filter((stage) => stageStatusOf(project, stage.id) === "Completed").length;

const isProjectCompleted = (project: ProjectRecord) =>
  completedStagesOf(project) === PROJECT_STAGES.length;

type ProjectFilter = "active" | "completed" | "dropped";

const categoryOf = (project: ProjectRecord): ProjectFilter =>
  isDroppedProject(project) ? "dropped" : isProjectCompleted(project) ? "completed" : "active";

const displayStatusOf = (project: ProjectRecord): ProjectStatus => {
  if (isDroppedProject(project)) return "Drop";
  if (isProjectCompleted(project)) return "Completed";
  return project.status === "Completed" ? "In Progress" : project.status;
};

const focusStageOf = (project: ProjectRecord): ProjectStage => {
  if (stageStatusOf(project, project.current_stage) !== "Completed") return project.current_stage;
  const open = PROJECT_STAGES.filter((stage) => stageStatusOf(project, stage.id) !== "Completed");
  const busy = open.find((stage) => stageStatusOf(project, stage.id) !== "Pending");
  return (busy ?? open[0])?.id ?? project.current_stage;
};

const safeHref = (value: string) => (/^(https?:\/\/|\/)/i.test(value.trim()) ? value.trim() : undefined);

const emptyProject = (name: string, customer: string): ProjectRecord => ({
  id: `bom-${encodeURIComponent(name)}`,
  project_name: name,
  client_company: customer,
  current_stage: "bom_design",
  status: "In Progress",
  stage_notes: {
    bom_design: {
      stage_status: "In Progress",
      notes: "Project tersedia dari BOM. Record project management belum ditemukan.",
    },
  },
  stage_history: {},
  final_category: "none",
  start_date: null,
  target_completion_date: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  synthetic: true,
});

const planRange = (history: any) => {
  const pick = (key: string) =>
    Object.values(history ?? {}).map((e: any) => e?.[key]?.slice(0, 10)).filter(Boolean).sort() as string[];
  return { start: pick("plan_start_date")[0] ?? null, end: pick("plan_end_date").reverse()[0] ?? null };
};

const normalizeProject = (raw: any): ProjectRecord => ({
  id: String(raw?.id ?? raw?.project_id ?? raw?.project_name ?? crypto.randomUUID()),
  project_name: String(raw?.project_name ?? raw?.projectName ?? raw?.name ?? "Untitled Project").trim(),
  client_company: String(raw?.client_company ?? raw?.clientCompany ?? raw?.customer ?? "—").trim(),
  current_stage: (raw?.current_stage || "opportunity_crm") as ProjectStage,
  status: (raw?.status || "In Progress") as ProjectStatus,
  stage_notes: raw?.stage_notes && typeof raw.stage_notes === "object" ? raw.stage_notes : {},
  stage_history: raw?.stage_history && typeof raw.stage_history === "object" ? raw.stage_history : {},
  final_category: (raw?.final_category || "none") as FinalCategory,
  start_date: raw?.start_date ?? planRange(raw?.stage_history).start,
  target_completion_date: raw?.target_completion_date ?? planRange(raw?.stage_history).end,
  created_at: raw?.created_at ?? new Date().toISOString(),
  updated_at: raw?.updated_at ?? new Date().toISOString(),
});

const extractArray = (raw: any): any[] => {
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.data)) return raw.data;
  if (Array.isArray(raw?.data?.data)) return raw.data.data;
  if (Array.isArray(raw?.rows)) return raw.rows;
  if (Array.isArray(raw?.projects)) return raw.projects;
  return [];
};

const getBomGroupKey = (item: BomRow) => {
  const bomCode = String(item.bom_code ?? "").trim();
  if (bomCode) return `BOM::${bomCode}`;
  const qoNumber = String(item.qo_number ?? "").trim();
  if (qoNumber) return `QO::${qoNumber}`;
  return `RAW::${item.customer ?? "-"}::${item.project_name ?? "-"}::${item.created_at ?? "no-date"}`;
};

const bomLineTotal = (item: BomRow) => {
  const qty = numberOf(item.qty) || 1;
  const price = numberOf(item.price);
  const margin = numberOf(item.margin);
  return qty * (price + (price * margin) / 100);
};

const groupBomRows = (rows: BomRow[]): DocumentGroup[] => {
  const map = new Map<string, BomRow[]>();
  rows.forEach((row) => {
    const key = getBomGroupKey(row);
    map.set(key, [...(map.get(key) ?? []), row]);
  });

  return Array.from(map.entries())
    .map(([key, items]) => {
      const first = items[0];
      const motherParts = new Set(items.map((item) => item.mother_part).filter(Boolean));
      const dates = items
        .map((item) => item.created_at)
        .filter(Boolean)
        .sort((a, b) => new Date(a as string).getTime() - new Date(b as string).getTime());

      return {
        group_key: key,
        bom_code: items.find((item) => item.bom_code)?.bom_code ?? null,
        qo_number: items.find((item) => item.qo_number)?.qo_number ?? undefined,
        project_name: items.find((item) => item.project_name)?.project_name ?? null,
        customer: String(first?.customer ?? "Unassigned Customer"),
        date_created: dates[0] ?? new Date().toISOString(),
        total_mother_parts: motherParts.size,
        total_items: items.length,
        total_cost: items.reduce((sum, item) => sum + bomLineTotal(item), 0),
        items,
      } as DocumentGroup;
    })
    .sort(
      (a, b) =>
        new Date(b.date_created).getTime() - new Date(a.date_created).getTime(),
    );
};

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400 dark:focus:ring-blue-900/50 dark:disabled:bg-slate-800/60";

const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200 dark:hover:border-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300";

const primaryCardClass =
  "overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/90 dark:backdrop-blur-sm";
const primaryCardHeaderClass =
  "flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-4 dark:border-slate-800 dark:bg-slate-800/50";
const primaryCardIconClass =
  "rounded-xl border border-blue-100 bg-blue-50 p-2.5 text-blue-600 dark:border-blue-800/60 dark:bg-blue-950/60 dark:text-blue-400";

function MoneyStat({
  label,
  value,
  hint,
  tone = "slate",
  icon: Icon,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "slate" | "blue" | "green" | "red";
  icon: LucideIcon;
}) {
  const toneClass = {
    slate: "bg-slate-50 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
    blue: "bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300",
    green: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300",
    red: "bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300",
  }[tone];

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/90">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">
          {label}
        </p>
        <span className={`rounded-lg p-1.5 ${toneClass}`}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-1 break-words text-base font-extrabold tabular-nums text-slate-900 dark:text-slate-100">{value}</p>
      {hint && <p className="mt-0.5 text-[10px] text-slate-400 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

function EmptyState({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="flex min-h-36 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-8 text-center dark:border-slate-700 dark:bg-slate-900/70">
      <Icon className="mb-2 h-9 w-9 text-slate-300 dark:text-slate-600" />
      <p className="font-bold text-slate-600 dark:text-slate-200">{title}</p>
      <p className="mt-1 max-w-xl text-xs text-slate-400 dark:text-slate-400">{text}</p>
    </div>
  );
}

const PROJECT_FILTERS: { id: ProjectFilter; label: string }[] = [
  { id: "active", label: "Aktif" },
  { id: "completed", label: "Selesai" },
  { id: "dropped", label: "Drop" },
];

const stageBarColor: Record<StageStatus, string> = {
  Completed: "bg-emerald-500",
  "In Progress": "bg-blue-600 dark:bg-blue-500",
  Issue: "bg-rose-500",
  Pending: "bg-slate-200 dark:bg-slate-700",
};

const stageChipColor: Record<StageStatus, string> = {
  Completed: "bg-emerald-600 text-white",
  "In Progress": "bg-blue-600 text-white",
  Issue: "bg-rose-600 text-white",
  Pending: "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200",
};

const stageSymbol: Record<StageStatus, string> = {
  Completed: "✓",
  "In Progress": "▶",
  Issue: "!",
  Pending: "○",
};

type ProjectListProps = {
  projects: ProjectRecord[];
  selectedId: string;
  onSelect: (id: string) => void;
  loading: boolean;
  filter: ProjectFilter;
  onFilterChange: (filter: ProjectFilter) => void;
  onCreate: () => void;
};

function ProjectList({
  projects,
  selectedId,
  onSelect,
  loading,
  filter,
  onFilterChange,
  headerAction,
  onCreate,
}: ProjectListProps & { headerAction: ReactNode }) {
  const [search, setSearch] = useState("");
  const keyword = normalize(search);
  const matches = useMemo(
    () =>
      projects.filter((project) =>
        `${project.project_name} ${project.client_company}`.toLowerCase().includes(keyword),
      ),
    [projects, keyword],
  );
  const filtered = matches.filter((project) => categoryOf(project) === filter);
  const elsewhere = keyword
    ? PROJECT_FILTERS.filter((item) => item.id !== filter)
        .map((item) => ({ ...item, count: matches.filter((project) => categoryOf(project) === item.id).length }))
        .filter((item) => item.count > 0)
    : [];

  return (
    <div className="flex h-full min-h-0 flex-col border-r border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-slate-950/95 dark:text-slate-100">
      <div className="border-b border-slate-200 p-4 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-blue-700 dark:text-blue-400">
              Project workspace
            </p>
            <h2 className="mt-0.5 text-lg font-black text-slate-950 dark:text-slate-100">
              {projects.length} Project
            </h2>
          </div>
          {headerAction}
        </div>

        <button type="button" onClick={onCreate} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-2.5 text-sm font-black text-white shadow-md shadow-blue-300 hover:bg-blue-700 dark:shadow-none">
          <Plus className="h-4 w-4" /> Project Baru
        </button>

        <div className="relative mt-3">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600 dark:text-blue-400" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari project / client..."
            aria-label="Cari project atau client"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-9 text-sm text-slate-900 outline-none placeholder:text-slate-500 focus:border-blue-600 focus:ring-2 focus:ring-blue-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400 dark:focus:ring-blue-900/50"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Hapus pencarian"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
          {PROJECT_FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onFilterChange(item.id)}
              aria-pressed={filter === item.id}
              className={`rounded-md px-1 py-1.5 text-[11px] font-bold transition ${
                filter === item.id
                  ? "bg-blue-600 text-white shadow-md shadow-blue-300 dark:shadow-none"
                  : "text-slate-600 hover:bg-white hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-300"
              }`}
            >
              {item.label} ({projects.filter((project) => categoryOf(project) === item.id).length})
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-slate-50 p-2.5 dark:bg-slate-950/60">
        {loading && (
          <div className="flex items-center justify-center gap-2 p-4 text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" /> Memuat project...
          </div>
        )}
        {!loading && filtered.length === 0 && (
          <p className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
            {keyword ? "Project tidak ditemukan di tab ini." : "Belum ada project di tab ini."}
          </p>
        )}
        {filtered.map((project) => {
          const active = selectedId === project.id;
          const dropped = isDroppedProject(project);
          const focus = focusStageOf(project);
          const status = stageStatusOf(project, focus);
          const done = completedStagesOf(project);
          return (
            <button
              key={project.id}
              type="button"
              onClick={() => onSelect(project.id)}
              aria-current={active ? "true" : undefined}
              className={`mb-2 w-full rounded-xl border-2 p-3 text-left transition ${
                active
                  ? "border-blue-600 bg-blue-50 shadow-md shadow-blue-200 dark:border-blue-500 dark:bg-blue-950/60 dark:shadow-none"
                  : "border-slate-200 bg-white hover:border-blue-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700"
              } ${dropped ? "opacity-70" : ""}`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className={`line-clamp-2 min-w-0 break-words text-sm font-extrabold ${dropped ? "text-slate-500 line-through dark:text-slate-400" : "text-slate-950 dark:text-slate-100"}`}>
                  {project.project_name}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  {dropped && (
                    <span className="rounded bg-slate-700 px-1.5 py-0.5 text-[9px] font-bold text-white dark:bg-slate-600">DROP</span>
                  )}
                  {project.synthetic && (
                    <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black text-amber-950">
                      BOM
                    </span>
                  )}
                </div>
              </div>
              <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-400">{project.client_company}</p>

              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-[11px] font-bold text-slate-800 dark:text-slate-200">
                  {done === PROJECT_STAGES.length ? "Semua stage selesai" : stageMeta(focus).label}
                </span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${stageChipColor[status]}`}>
                  <span aria-hidden="true">{stageSymbol[status]} </span>
                  {status}
                </span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <div className="flex flex-1 gap-0.5" aria-hidden="true">
                  {PROJECT_STAGES.map((stage) => (
                    <span
                      key={stage.id}
                      title={`${stage.label}: ${stageStatusOf(project, stage.id)}`}
                      className={`h-1.5 flex-1 rounded-full ${stageBarColor[stageStatusOf(project, stage.id)]}`}
                    />
                  ))}
                </div>
                <span className="text-[10px] font-black tabular-nums text-slate-700 dark:text-slate-300">
                  {done}/{PROJECT_STAGES.length}
                </span>
              </div>
            </button>
          );
        })}
        {elsewhere.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onFilterChange(item.id)}
            className="mb-2 w-full rounded-lg border border-dashed border-blue-400 bg-white px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-600 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-blue-950/60"
          >
            {item.count} hasil di tab {item.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-200 px-4 py-2.5 text-[10px] font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-400">
        {(["Completed", "In Progress", "Issue", "Pending"] as const).map((status) => (
          <span key={status} className="inline-flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${stageBarColor[status]}`} />
            {status}
          </span>
        ))}
      </div>
    </div>
  );
}

function ProjectSidebar({
  collapsed,
  onToggle,
  ...listProps
}: ProjectListProps & { collapsed: boolean; onToggle: () => void }) {
  const { projects, selectedId, onSelect, filter } = listProps;

  return (
    <>
      {collapsed && (
        <aside className="sticky top-0 hidden h-screen w-16 shrink-0 flex-col items-center border-r border-slate-200 bg-white py-3 dark:border-slate-800 dark:bg-slate-950/95 lg:flex">
          <button
            type="button"
            onClick={onToggle}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-300 text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-400 dark:hover:bg-blue-950/60"
            title="Tampilkan project sidebar"
            aria-label="Tampilkan project sidebar"
          >
            <PanelLeftOpen className="h-5 w-5" />
          </button>
          <button type="button" onClick={listProps.onCreate} title="Project baru" aria-label="Project baru" className="mt-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-700">
            <Plus className="h-5 w-5" />
          </button>
          <div className="mt-4 flex min-h-0 w-full flex-1 flex-col items-center gap-2 overflow-y-auto py-1">
            {projects
              .filter((project) => categoryOf(project) === filter)
              .map((project) => (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => onSelect(project.id)}
                  title={`${project.project_name} · ${stageMeta(focusStageOf(project)).label}`}
                  className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-black ${
                    selectedId === project.id
                      ? "bg-blue-600 text-white shadow-md shadow-blue-300 dark:shadow-none"
                      : "bg-slate-100 text-slate-700 hover:bg-blue-100 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {project.project_name.slice(0, 2).toUpperCase()}
                  <span className={`absolute right-0.5 top-0.5 h-2 w-2 rounded-full ${stageBarColor[stageStatusOf(project, focusStageOf(project))]}`} />
                </button>
              ))}
          </div>
        </aside>
      )}
      <aside className={`sticky top-0 hidden h-screen w-[290px] shrink-0 ${collapsed ? "" : "lg:block"}`}>
        <ProjectList
          {...listProps}
          headerAction={
            <button
              type="button"
              onClick={onToggle}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              title="Sembunyikan project sidebar"
              aria-label="Sembunyikan project sidebar"
            >
              <PanelLeftClose className="h-5 w-5" />
            </button>
          }
        />
      </aside>
    </>
  );
}

function DocumentDialog({
  groups,
  projectName,
  onClose,
  onEditBom,
  onPrintBom,
  onDeleteBom,
  onCreateBom,
  onReload,
}: {
  onCreateBom: () => void;
  onReload: () => void;
  onEditBom: (group: DocumentGroup) => void;
  onPrintBom: (group: DocumentGroup) => void;
  onDeleteBom: (group: DocumentGroup) => void;
  groups: DocumentGroup[];
  projectName: string;
  onClose: () => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [printConfig, setPrintConfig] = useState<{ group: BomGroup; type: PrintType } | null>(null);
  const [bastConfig, setBastConfig] = useState<{ group: BomGroup } | null>(null);
  const [invoiceConfig, setInvoiceConfig] = useState<{ group: BomGroup } | null>(null);
  const [deliveryOrderConfig, setDeliveryOrderConfig] = useState<{ group: BomGroup } | null>(null);

  const generatorOpen = !!(printConfig || bastConfig || invoiceConfig || deliveryOrderConfig);

  useEffect(() => {
    if (generatorOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [generatorOpen, onClose]);

  const total = groups.reduce((sum, group) => sum + numberOf(group.total_cost), 0);
  const itemCount = groups.reduce((sum, group) => sum + group.items.length, 0);
  const actions = (group: DocumentGroup) => [
    { label: "Quotation", hint: "QO", icon: FileText, color: "bg-blue-600 hover:bg-blue-700", run: () => setPrintConfig({ group, type: "QO" }) },
    { label: "Purchase Order", hint: "PO", icon: ShoppingCart, color: "bg-violet-600 hover:bg-violet-700", run: () => setPrintConfig({ group, type: "PO" }) },
    { label: "Delivery Order", hint: "DO", icon: Truck, color: "bg-orange-600 hover:bg-orange-700", run: () => setDeliveryOrderConfig({ group }) },
    { label: "BAST", hint: "Serah terima", icon: ClipboardCheck, color: "bg-teal-600 hover:bg-teal-700", run: () => setBastConfig({ group }) },
    { label: "Invoice", hint: "Tagihan", icon: Receipt, color: "bg-rose-600 hover:bg-rose-700", run: () => setInvoiceConfig({ group }) },
  ];
  const createButton = (
    <button type="button" onClick={onCreateBom} className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-black text-white shadow-md hover:bg-emerald-600">
      <Plus className="h-4 w-4" /> Buat BOM
    </button>
  );

  return (
    <>
      <div className={generatorOpen ? "hidden" : "fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:p-6"} onClick={onClose}>
        <section role="dialog" aria-modal="true" aria-label="Project Documents" onClick={(event) => event.stopPropagation()}
          className="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-2xl dark:border-slate-700 dark:bg-slate-950">
          <div className="bg-blue-700 p-4 text-white dark:bg-blue-900 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-xl font-black">Project Documents</h2>
                <p className="truncate text-sm text-blue-100">{projectName}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {createButton}
                <button type="button" onClick={onClose} autoFocus aria-label="Tutup Project Documents" className="rounded-lg p-2 hover:bg-white/20">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_2fr]">
              {[["BOM", String(groups.length)], ["Item", String(itemCount)], ["Total nilai BOM", idr(total)]].map(([label, value], idx) => (
                <div key={label} className={`min-w-0 rounded-xl bg-white px-3 py-2 dark:bg-slate-900/90 dark:ring-1 dark:ring-slate-700 ${idx === 2 ? "col-span-2 sm:col-span-1" : ""}`}>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{label}</p>
                  <p className="break-words text-base font-black tabular-nums text-blue-800 dark:text-blue-300">{value}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 sm:p-5">
            {groups.length === 0 && (
              <div className="rounded-2xl border-2 border-dashed border-emerald-400 bg-white p-8 text-center dark:border-emerald-700 dark:bg-slate-900">
                <Package className="mx-auto h-10 w-10 text-emerald-600 dark:text-emerald-400" />
                <p className="mt-2 font-black text-slate-900 dark:text-slate-100">Project ini belum punya BOM</p>
                <p className="mb-4 mt-1 text-sm text-slate-600 dark:text-slate-400">Buat BOM dulu, lalu QO, PO, DO, BAST, dan Invoice bisa dibuat dari sini.</p>
                {createButton}
              </div>
            )}
            {groups.map((group) => {
              const open = !!expanded[group.group_key];
              const motherParts = new Map<string, BomRow[]>();
              group.items.forEach((item) => {
                const key = String(item.mother_part || "General Part");
                motherParts.set(key, [...(motherParts.get(key) ?? []), item]);
              });
              return (
                <article key={group.group_key} className="overflow-hidden rounded-2xl border border-slate-300 border-l-8 border-l-blue-600 bg-white shadow-sm dark:border-slate-700 dark:border-l-blue-500 dark:bg-slate-900">
                  <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className="break-all font-black text-slate-950 dark:text-slate-100">{group.bom_code || "BOM tanpa kode"}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">{group.customer}, dibuat {formatDate(group.date_created, true)}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">{group.total_mother_parts} mother part, {group.total_items} item</p>
                      {group.qo_number && <span className="mt-1 inline-block rounded-md bg-blue-600 px-2 py-0.5 text-xs font-bold text-white">{group.qo_number}</span>}
                    </div>
                    <p className="shrink-0 whitespace-nowrap text-xl font-black tabular-nums text-emerald-700 dark:text-emerald-400">{idr(numberOf(group.total_cost))}</p>
                  </div>
                  <div className="px-4 pb-4">
                    <p className="mb-2 text-xs font-bold text-slate-700 dark:text-slate-300">Buat dokumen</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                      {actions(group).map((action) => (
                        <button key={action.label} type="button" onClick={action.run} className={`flex flex-col items-center gap-1 rounded-xl px-2 py-3 text-center text-white shadow-sm ${action.color}`}>
                          <action.icon className="h-6 w-6" />
                          <span className="text-xs font-black">{action.label}</span>
                          <span className="text-[11px] text-white/80">{action.hint}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/60">
                    <button type="button" aria-expanded={open} onClick={() => setExpanded((previous) => ({ ...previous, [group.group_key]: !open }))}
                      className="inline-flex items-center gap-1 text-sm font-bold text-blue-700 dark:text-blue-400">
                      {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />} {open ? "Tutup rincian" : "Lihat rincian"}
                    </button>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => onEditBom(group)} className={buttonClass}><Edit2 className="h-4 w-4 text-amber-600 dark:text-amber-400" /> Edit BOM</button>
                      <button type="button" onClick={() => onPrintBom(group)} className={buttonClass}><FileText className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> PDF BOM</button>
                      <button type="button" onClick={() => onDeleteBom(group)} className={buttonClass}><Trash2 className="h-4 w-4 text-rose-600 dark:text-rose-400" /> Hapus</button>
                    </div>
                  </div>
                  {open && (
                    <div className="space-y-3 border-t border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                      {Array.from(motherParts.entries()).map(([name, items]) => (
                        <div key={name} className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                          <div className="flex items-center justify-between bg-slate-100 px-4 py-2.5 dark:bg-slate-800">
                            <p className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                              <Layers3 className="h-4 w-4 text-blue-600 dark:text-blue-400" /> {name}
                            </p>
                            <p className="shrink-0 whitespace-nowrap text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                              {idr(items.reduce((sum, item) => sum + bomLineTotal(item), 0))}
                            </p>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="min-w-full text-left text-xs">
                              <thead className="border-y border-slate-200 bg-white text-[10px] uppercase tracking-wider text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                                <tr>
                                  <th className="px-4 py-2">Part number</th>
                                  <th className="px-4 py-2">Description</th>
                                  <th className="px-4 py-2">Qty</th>
                                  <th className="px-4 py-2 text-right">Price</th>
                                  <th className="px-4 py-2 text-right">Margin</th>
                                  <th className="px-4 py-2 text-right">Total</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {items.map((item) => (
                                  <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                                    <td className="whitespace-nowrap px-4 py-2.5 font-semibold text-slate-800 dark:text-slate-100">
                                      {item.part_number}
                                    </td>
                                    <td className="max-w-xs px-4 py-2.5 text-slate-500 dark:text-slate-400">
                                      {item.description || item.technical_specification || "—"}
                                    </td>
                                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-600 dark:text-slate-300">
                                      {item.qty} {item.unit}
                                    </td>
                                    <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                                      {idr(numberOf(item.price))}
                                    </td>
                                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                                      {numberOf(item.margin)}%
                                    </td>
                                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                                      {idr(bomLineTotal(item))}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      </div>

      <ModalQoPo config={printConfig} onClose={() => { setPrintConfig(null); onReload(); }} />
      <ModalBast config={bastConfig} onClose={() => { setBastConfig(null); onReload(); }} />
      <ModalInvoice config={invoiceConfig} onClose={() => { setInvoiceConfig(null); onReload(); }} />
      <ModalDeliveryOrder config={deliveryOrderConfig} onClose={() => { setDeliveryOrderConfig(null); onReload(); }} />
    </>
  );
}

const allocationMeta: Record<
  AllocationGroup,
  { label: string; color: string; soft: string }
> = {
  RAW_MATERIAL: { label: "Raw Material", color: "bg-sky-500", soft: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300" },
  TRANSPORT: { label: "Transport", color: "bg-amber-500", soft: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300" },
  DIVIDEN: { label: "Dividen", color: "bg-violet-500", soft: "bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300" },
  OTHER: { label: "Lainnya", color: "bg-slate-500", soft: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" },
};

const groupMeta = (group: AllocationGroup) =>
  Object.prototype.hasOwnProperty.call(allocationMeta, group)
    ? allocationMeta[group]
    : { label: group, color: "bg-blue-500", soft: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" };

const incomeOptions = [
  { value: "DOWN_PAYMENT", label: "Down Payment (DP)" },
  { value: "TERMIN_PAYMENT", label: "Pembayaran Termin" },
  { value: "FINAL_PAYMENT", label: "Pelunasan" },
  { value: "OTHER_INCOME", label: "Pemasukan Lain" },
];

let allocationSequence = 0;
const allocationKey = () => `allocation-${Date.now()}-${allocationSequence++}`;

function CostAnalysisWorkspace({
  project,
  refreshSignal,
}: {
  project: ProjectRecord;
  refreshSignal: number;
}) {
  const [entries, setEntries] = useState<CostEntry[]>([]);
  const [summary, setSummary] = useState<CostSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<"all" | EntryType>("all");
  const [modal, setModal] = useState<"transaction" | "allocation" | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [form, setForm] = useState<TransactionForm>({
    entry_type: "expense",
    category: "UNALLOCATED",
    amount: "",
    entry_date: todayInput(),
    description: "",
  });
  const [allocationRows, setAllocationRows] = useState<AllocationRow[]>([]);

  const [draftGroups, setDraftGroups] = useState<string[]>([]);
  const [newGroup, setNewGroup] = useState("");
  const [modalError, setModalError] = useState("");
  const messageTimer = useRef<number | undefined>(undefined);
  const notify = useCallback((type: "ok" | "error", text: string) => {
    window.clearTimeout(messageTimer.current);
    setMessage({ type, text });
    messageTimer.current = window.setTimeout(() => setMessage(null), 4000);
  }, []);

  useEffect(() => {
    return () => {
      window.clearTimeout(messageTimer.current);
    };
  }, []);

  const load = useCallback(async () => {
    if (!project.project_name) return;
    setLoading(true);
    try {
      const result = await requestJson(
        `${COST_API}?project_name=${encodeURIComponent(project.project_name)}`,
      );
      setEntries(Array.isArray(result.entries) ? result.entries : []);
      setSummary(result.summary ?? null);
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Gagal memuat cost analysis");
      setEntries([]);
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, [project.project_name, notify]);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  const allocations = useMemo(
    () => entries.filter((entry) => entry.entry_type === "allocation"),
    [entries],
  );
  const incomes = useMemo(
    () => entries.filter((entry) => entry.entry_type === "income"),
    [entries],
  );
  const expenses = useMemo(
    () => entries.filter((entry) => entry.entry_type === "expense"),
    [entries],
  );

  const quotation = numberOf(summary?.quotation_total);
  const bomCost = numberOf(summary?.bom_cost_total);
  const allocationTotal = allocations.reduce((sum, entry) => sum + numberOf(entry.amount), 0);
  const totalIncome = incomes.reduce((sum, entry) => sum + numberOf(entry.amount), 0);
  const totalExpense = expenses.reduce((sum, entry) => sum + numberOf(entry.amount), 0);
  const remainingAllocation = allocationTotal - totalExpense;
  const incomeRemaining = quotation - totalIncome;
  const cashBalance = totalIncome - totalExpense;

  const budgets = useMemo(() => {
    return allocations.map((allocation) => {
      const actual = expenses
        .filter((expense) => normalize(expense.category) === normalize(allocation.category))
        .reduce((sum, expense) => sum + numberOf(expense.amount), 0);
      return {
        ...allocation,
        actual,
        remaining: numberOf(allocation.amount) - actual,
        group: (allocation.alloc_group || "OTHER") as AllocationGroup,
      };
    });
  }, [allocations, expenses]);

  const unallocatedExpense = expenses
    .filter(
      (expense) =>
        !allocations.some(
          (allocation) => normalize(allocation.category) === normalize(expense.category),
        ),
    )
    .reduce((sum, expense) => sum + numberOf(expense.amount), 0);

  const groups = Array.from(new Set([
    ...Object.keys(allocationMeta),
    ...allocations.map((entry) => entry.alloc_group || "OTHER"),
    ...draftGroups,
  ]));
  const editedEntry = entries.find((entry) => entry.id === editingId);
  const isIncome = form.entry_type === "income";
  const activeBudget = isIncome || form.category === "UNALLOCATED" ? undefined : budgets.find((budget) =>
    normalize(budget.category) === normalize(form.category));
  const previousAmount = numberOf(editedEntry?.amount);
  const availableBefore = isIncome
    ? incomeRemaining + (editedEntry?.entry_type === "income" ? previousAmount : 0)
    : activeBudget ? activeBudget.remaining + (editedEntry?.entry_type === "expense" && normalize(editedEntry.category) === normalize(activeBudget.category) ? previousAmount : 0) : null;
  const availableAfter = availableBefore === null ? null : availableBefore - Math.max(0, numberOf(form.amount));
  const previewTone = availableAfter === null
    ? "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400 focus-within:ring-slate-200 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:border-slate-600 dark:focus-within:ring-slate-700"
    : availableAfter < 0
      ? "border-yellow-300 bg-yellow-50 text-yellow-900 hover:border-yellow-500 focus-within:ring-yellow-200 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:border-amber-500 dark:focus-within:ring-amber-900/50"
      : isIncome
        ? "border-blue-200 bg-blue-50 text-blue-900 hover:border-blue-400 focus-within:ring-blue-200 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-200 dark:hover:border-blue-600 dark:focus-within:ring-blue-900/50"
        : "border-emerald-200 bg-emerald-50 text-emerald-900 hover:border-emerald-400 focus-within:ring-emerald-200 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200 dark:hover:border-emerald-600 dark:focus-within:ring-emerald-900/50";
  const overrun =
    budgets.reduce((sum, budget) => sum + Math.max(0, -budget.remaining), 0) +
    unallocatedExpense;
  const lockedProfit = quotation - allocationTotal;
  const projectedProfit = lockedProfit - overrun;
  const projectedMargin = quotation > 0 ? (projectedProfit / quotation) * 100 : null;
  const billingPercent = quotation > 0 ? Math.min((totalIncome / quotation) * 100, 100) : 0;

  const filteredEntries = useMemo(
    () => (tab === "all" ? entries : entries.filter((entry) => entry.entry_type === tab)),
    [entries, tab],
  );

  const countByType = (type: "all" | EntryType) =>
    type === "all" ? entries.length : entries.filter((entry) => entry.entry_type === type).length;

  const openTransaction = (entry?: CostEntry) => {
    setModalError("");
    if (entry?.entry_type === "allocation") {
      openAllocation();
      return;
    }
    const type = (entry?.entry_type || (allocations.length ? "expense" : "income")) as TransactionType;
    setEditingId(entry?.id ?? null);
    setForm({
      entry_type: type,
      category:
        entry?.category ||
        (type === "income" ? "DOWN_PAYMENT" : budgets[0]?.category || "UNALLOCATED"),
      amount: entry ? String(numberOf(entry.amount)) : "",
      entry_date: entry?.entry_date?.slice(0, 10) || todayInput(),
      description: entry?.description || "",
    });
    setModal("transaction");
  };

  const allocationAmount = (row: AllocationRow) =>
    row.auto
      ? Math.round((quotation * numberOf(row.percent)) / 100)
      : Math.round(numberOf(row.amount));

  const openAllocation = () => {
    setModalError("");
    setDraftGroups([]);
    setNewGroup("");
    setEditingId(null);
    setAllocationRows(
      allocations.length
        ? allocations.map((entry) => ({
            key: allocationKey(),
            id: entry.id,
            originalName: entry.category,
            group: (entry.alloc_group || "OTHER") as AllocationGroup,
            name: entry.category,
            auto: !!entry.is_auto,
            percent:
              entry.percent != null
                ? String(numberOf(entry.percent))
                : quotation > 0
                  ? ((numberOf(entry.amount) / quotation) * 100).toFixed(2)
                  : "",
            amount: String(numberOf(entry.amount)),
          }))
        : [
            {
              key: allocationKey(),
              id: null,
              originalName: null,
              group: "RAW_MATERIAL",
              name: "Raw Material",
              auto: true,
              percent: quotation > 0 && bomCost > 0 ? ((bomCost / quotation) * 100).toFixed(2) : "",
              amount: "",
            },
            {
              key: allocationKey(),
              id: null,
              originalName: null,
              group: "TRANSPORT",
              name: "Transport",
              auto: true,
              percent: "",
              amount: "",
            },
          ],
    );
    setModal("allocation");
  };

  const addAllocation = (group: AllocationGroup = "OTHER") =>
    setAllocationRows((rows) => [...rows, {
      key: allocationKey(), id: null, originalName: null, group, name: "", auto: false, percent: "", amount: "",
    }]);
  const addGroup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const name = newGroup.trim().replace(/\s+/g, " ");
    if (!name) return setModalError("Isi nama group terlebih dahulu.");
    if (groups.some((group) => normalize(group) === normalize(name) || normalize(groupMeta(group).label) === normalize(name))) {
      return setModalError("Group sudah ada. Pilih dari daftar Group.");
    }
    setDraftGroups((current) => [...current, name]);
    addAllocation(name);
    setNewGroup("");
    setModalError("");
  };
  const saveTransaction = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setModalError("");
    const amount = numberOf(form.amount);
    if (amount <= 0) {
      setModalError("Nominal harus lebih dari Rp0.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        project_id: project.synthetic ? null : project.id,
        project_name: project.project_name,
        ...form,
        amount,
        reference_no: editedEntry?.reference_no ?? null,
        alloc_group: null,
        percent: null,
        is_auto: false,
      };
      const result = await requestJson(
        editingId ? `${COST_API}?id=${editingId}` : COST_API,
        editingId ? "PUT" : "POST",
        payload,
      );
      notify("ok", result.message || "Transaksi berhasil disimpan.");
      setModal(null);
      await load();
    } catch (error) {
      setModalError(error instanceof Error ? error.message : "Gagal menyimpan transaksi.");
    } finally {
      setSaving(false);
    }
  };

  const deleteEntry = async (entry: CostEntry) => {
    if (!window.confirm(`Hapus ${entry.entry_type} “${entry.category}”?`)) return;
    try {
      const result = await requestJson(`${COST_API}?id=${entry.id}`, "DELETE");
      notify("ok", result.message || "Data dihapus.");
      await load();
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Gagal menghapus data");
    }
  };

  const saveAllocations = async () => {
    if (saving) return;
    setModalError("");
    if (allocationRows.some((row) => (row.id !== null || draftGroups.includes(row.group)) && allocationAmount(row) <= 0)) {
      return setModalError("Isi nominal positif untuk alokasi lama dan group baru, atau hapus baris yang tidak dipakai.");
    }
    const active = allocationRows
      .map((row) => ({ ...row, name: row.name.trim(), calculated: allocationAmount(row) }))
      .filter((row) => row.calculated > 0);

    if (!active.length) {
      setModalError("Minimal satu alokasi harus memiliki nilai.");
      return;
    }
    if (active.some((row) => !row.name)) {
      setModalError("Nama kategori alokasi wajib diisi.");
      return;
    }
    const names = active.map((row) => normalize(row.name));
    if (names.includes("unallocated")) return setModalError("UNALLOCATED digunakan untuk transaksi di luar alokasi. Pilih nama lain.");
    if (new Set(names).size !== names.length) {
      setModalError("Nama kategori alokasi tidak boleh duplikat.");
      return;
    }

    const keepIds = new Set(active.filter((row) => row.id).map((row) => row.id as number));
    const removed = allocations.filter((entry) => !keepIds.has(entry.id));
    if (removed.length && !window.confirm(`Hapus ${removed.length} alokasi? Transaksi lama tidak ikut dihapus.`)) return;
    setSaving(true);
    try {
      for (const row of active) {
        const existing = row.id ? allocations.find((entry) => entry.id === row.id) : null;
        const payload = {
          project_id: project.synthetic ? null : project.id,
          project_name: project.project_name,
          entry_type: "allocation",
          category: row.name,
          alloc_group: row.group,
          is_auto: row.auto,
          percent:
            row.auto
              ? numberOf(row.percent)
              : quotation > 0
                ? Number(((row.calculated / quotation) * 100).toFixed(3))
                : null,
          amount: row.calculated,
          entry_date: existing?.entry_date?.slice(0, 10) || todayInput(),
          reference_no: existing?.reference_no || null,
          description: existing?.description || null,
        };
        await requestJson(
          row.id ? `${COST_API}?id=${row.id}` : COST_API,
          row.id ? "PUT" : "POST",
          payload,
        );

        if (row.originalName && normalize(row.originalName) !== normalize(row.name)) {
          const affected = expenses.filter(
            (entry) => normalize(entry.category) === normalize(row.originalName),
          );
          for (const expense of affected) {
            await requestJson(`${COST_API}?id=${expense.id}`, "PUT", {
              project_id: expense.project_id,
              project_name: expense.project_name,
              entry_type: expense.entry_type,
              category: row.name,
              description: expense.description,
              amount: expense.amount,
              entry_date: expense.entry_date,
              reference_no: expense.reference_no,
              alloc_group: expense.alloc_group,
              percent: expense.percent,
              is_auto: expense.is_auto,
            });
          }
        }
      }
      for (const entry of removed) {
        await requestJson(`${COST_API}?id=${entry.id}`, "DELETE");
      }
      notify("ok", "Alokasi dan net profit berhasil diperbarui.");
      setModal(null);
      await load();
    } catch (error) {
      setModalError(`${error instanceof Error ? error.message : "Gagal menyimpan alokasi"}. Sebagian perubahan mungkin telah tersimpan. Tutup modal dan klik Refresh sebelum mencoba lagi.`);
    } finally {
      setSaving(false);
    }
  };

  const updateAllocation = (key: string, patch: Partial<AllocationRow>) =>
    setAllocationRows((rows) =>
      rows.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );

  return (
    <section className={primaryCardClass}>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-blue-100 bg-blue-50/60 px-4 py-4 dark:border-slate-800 dark:bg-blue-950/30 sm:px-5">
        <div className="flex items-center gap-3">
          <span className={primaryCardIconClass}>
            <BarChart3 className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-extrabold text-slate-900 dark:text-slate-100">Cost Analysis</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pantau alokasi budget, pengeluaran aktual, penagihan, dan proyeksi profit.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={load} className={buttonClass} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
          <button onClick={openAllocation} className={buttonClass} disabled={loading || saving}>
            <WalletCards className="h-4 w-4 text-blue-600 dark:text-blue-400" /> Atur Alokasi
          </button>
          <button
            onClick={() => openTransaction()} disabled={loading || saving}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" /> Input Transaksi
          </button>
        </div>
      </div>

      {message && (
        <div
          className={`mx-5 mt-4 rounded-lg border px-3 py-2 text-sm font-medium ${
            message.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300"
              : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-300"
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="space-y-5 bg-slate-50/60 p-4 dark:bg-slate-950/30 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MoneyStat
            label="Total quotation"
            value={idr(quotation)}
            hint={`BOM cost ${idr(bomCost)}`}
            tone="blue"
            icon={FileText}
          />
          <MoneyStat
            label="Total alokasi"
            value={idr(allocationTotal)}
            hint={`${percentText(quotation > 0 ? (allocationTotal / quotation) * 100 : 0)} dari quotation`}
            icon={WalletCards}
          />
          <MoneyStat
            label="Pemasukan diterima"
            value={idr(totalIncome)}
            hint={`Sisa tagihan ${idr(incomeRemaining)}`}
            tone="green"
            icon={TrendingUp}
          />
          <MoneyStat
            label="Pengeluaran aktual"
            value={idr(totalExpense)}
            hint={`Cash balance ${idr(cashBalance)}`}
            icon={TrendingDown}
          />
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/60">
            <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Riwayat Input</h3>
            <div className="flex flex-wrap gap-1 rounded-lg bg-slate-200/60 p-1 dark:bg-slate-900">
              {(["all", "income", "expense", "allocation"] as const).map((item) => (
                <button
                  key={item}
                  onClick={() => setTab(item)} aria-pressed={tab === item}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                    tab === item
                      ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                      : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {item === "all"
                    ? "Semua"
                    : item === "income"
                      ? "Pemasukan"
                      : item === "expense"
                        ? "Pengeluaran"
                        : "Alokasi"} ({countByType(item)})
                </button>
              ))}
            </div>
          </div>
          <div className="max-h-80 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center gap-2 p-8 text-sm text-slate-400 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" /> Memuat cost analysis...
              </div>
            ) : filteredEntries.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-400 dark:text-slate-400">
                Belum ada data untuk project ini.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredEntries.map((entry) => {
                  const income = entry.entry_type === "income";
                  const allocation = entry.entry_type === "allocation";
                  return (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              income
                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : allocation
                                  ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                                  : "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                            }`}
                          >
                            {income ? "Pemasukan" : allocation ? "Alokasi" : "Pengeluaran"}
                          </span>
                          <span className="text-sm font-bold text-slate-800 dark:text-slate-100">{entry.category}</span>
                          {allocation && entry.alloc_group && (
                            <span className="text-[10px] text-slate-400 dark:text-slate-400">
                              {groupMeta(entry.alloc_group).label}
                              {entry.is_auto && entry.percent != null
                                ? ` · ${numberOf(entry.percent).toFixed(1)}% AUTO`
                                : ""}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-400">
                          {formatDate(entry.entry_date)}
                          {entry.description ? ` · ${entry.description}` : ""}
                        </p>
                      </div>
                      <p
                        className={`shrink-0 whitespace-nowrap text-sm font-extrabold tabular-nums ${
                          income
                            ? "text-emerald-600 dark:text-emerald-400"
                            : allocation
                              ? "text-indigo-600 dark:text-indigo-400"
                              : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {income ? "+" : allocation ? "•" : "−"} {idr(numberOf(entry.amount))}
                      </p>
                      <div className="flex shrink-0 gap-1">
                        <button
                          onClick={() => openTransaction(entry)}
                          className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          title="Edit"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => deleteEntry(entry)}
                          className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                          title="Hapus"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/60">
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Profit Waterfall</h3>
              <span
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                  projectedProfit >= 0
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "bg-yellow-50 text-yellow-900 dark:bg-amber-950/60 dark:text-amber-300"
                }`}
              >
                {projectedProfit >= 0 ? "PROFIT" : "LOSS"}{projectedMargin === null ? "" : ` · ${percentText(projectedMargin)}`}
              </span>
            </div>
            <div className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
              <div className="flex justify-between gap-2 px-4 py-3 font-bold text-slate-800 dark:text-slate-100">
                <span>Total Quotation (BOM)</span>
                <span className="shrink-0 whitespace-nowrap tabular-nums">{idr(quotation)}</span>
              </div>
              {budgets.map((budget) => (
                <div key={budget.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="flex min-w-0 items-center gap-2 text-slate-600 dark:text-slate-300">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${groupMeta(budget.group).color}`} />
                    <span className="truncate">{budget.category}</span>
                  </span>
                  <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums text-yellow-800 dark:text-amber-300">− {idr(numberOf(budget.amount))}</span>
                </div>
              ))}
              <div
                className={`flex justify-between gap-2 px-4 py-3 font-extrabold ${
                  lockedProfit >= 0
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                    : "bg-yellow-50 text-yellow-900 dark:bg-amber-950/40 dark:text-amber-300"
                }`}
              >
                <span>Net Profit Terkunci</span>
                <span className="shrink-0 whitespace-nowrap tabular-nums">{idr(lockedProfit)}</span>
              </div>
              <div className="flex justify-between gap-2 px-4 py-2.5 text-slate-600 dark:text-slate-300">
                <span>Overrun & di luar alokasi</span>
                <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums text-yellow-800 dark:text-amber-300">− {idr(overrun)}</span>
              </div>
              <div className="flex justify-between gap-2 bg-slate-50 px-4 py-3 font-extrabold text-slate-900 dark:bg-slate-800/60 dark:text-slate-100">
                <span>Proyeksi Net Profit</span>
                <span className={`shrink-0 whitespace-nowrap tabular-nums ${projectedProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-yellow-800 dark:text-amber-300"}`}>
                  {idr(projectedProfit)}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-3 text-sm font-extrabold text-slate-800 dark:text-slate-100">Sisa Alokasi per Kategori</h3>
              <div className="mb-3 grid gap-2 sm:grid-cols-2">
                <div className={`rounded-lg border p-3 ${
                  remainingAllocation < 0
                    ? "border-yellow-200 bg-yellow-50 text-yellow-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
                    : "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
                }`}>
                  <p className="text-xs font-semibold">Sisa Total Alokasi</p>
                  <p className="mt-1 break-words text-base font-extrabold tabular-nums">{idr(remainingAllocation)}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-800 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100">
                  <p className="text-xs font-semibold">Total Pengeluaran</p>
                  <p className="mt-1 break-words text-base font-extrabold tabular-nums">{idr(totalExpense)}</p>
                </div>
              </div>
              <p className="mb-4 text-xs text-slate-600 dark:text-slate-400">Total alokasi dikurangi seluruh pengeluaran.
                {unallocatedExpense > 0 && ` Di luar alokasi: ${idr(unallocatedExpense)}.`}
              </p>
              {budgets.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-slate-400">Belum ada alokasi.</p>
              ) : (
                <div className="space-y-3">
                  {budgets.map((budget) => {
                    const used = numberOf(budget.amount) > 0 ? (budget.actual / numberOf(budget.amount)) * 100 : 0;
                    return (
                      <div key={budget.id} className={`rounded-lg border p-3 transition ${
                        budget.remaining < 0
                          ? "border-yellow-200 hover:border-yellow-400 dark:border-amber-800/60 dark:hover:border-amber-600"
                          : "border-slate-200 hover:border-blue-300 dark:border-slate-700 dark:hover:border-blue-600"
                      }`}>
                        <div className="flex justify-between gap-3 text-xs">
                          <span className="min-w-0 break-words font-bold text-slate-700 dark:text-slate-200">{budget.category}<span className={`mt-1 block w-fit rounded px-1.5 py-0.5 text-[10px] ${groupMeta(budget.group).soft}`}>{groupMeta(budget.group).label}</span></span>
                          <span className={`shrink-0 whitespace-nowrap font-bold tabular-nums ${budget.remaining >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-yellow-800 dark:text-amber-300"}`}>
                            {budget.remaining >= 0 ? "Sisa" : "Over"} {idr(Math.abs(budget.remaining))}
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className={`h-full rounded-full ${
                              budget.remaining < 0 ? "bg-yellow-500" : used > 85 ? "bg-amber-500" : "bg-emerald-500"
                            }`}
                            style={{ width: `${Math.max(0, Math.min(used, 100))}%` }}
                          />
                        </div>
                        <div className="mt-1 flex justify-between gap-2 text-[10px] text-slate-400 dark:text-slate-400">
                          <span>Aktual {idr(budget.actual)} ({used.toFixed(0)}%)</span>
                          <span>Alokasi {idr(numberOf(budget.amount))}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-sm">
                <span className="font-extrabold text-slate-800 dark:text-slate-100">Penagihan</span>
                <span className={quotation <= 0 ? "text-xs font-bold text-slate-400" : incomeRemaining > 0 ? "text-xs font-bold text-amber-600 dark:text-amber-400" : "text-xs font-bold text-emerald-600 dark:text-emerald-400"}>
                  {quotation <= 0 ? "Belum ada quotation" : incomeRemaining > 0 ? "Belum lunas" : incomeRemaining < 0 ? "Lebih bayar" : "Lunas"}
                </span>
              </div>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div className="h-full rounded-full bg-emerald-500" style={{ width: `${billingPercent}%` }} />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/70">
                  <p className="text-[9px] uppercase text-slate-400 dark:text-slate-400">Quotation</p>
                  <p className="mt-1 break-words text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">{idr(quotation)}</p>
                </div>
                <div className="rounded-lg bg-emerald-50 p-2 dark:bg-emerald-950/50">
                  <p className="text-[9px] uppercase text-emerald-500 dark:text-emerald-400">Diterima</p>
                  <p className="mt-1 break-words text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-300">{idr(totalIncome)}</p>
                </div>
                <div className="rounded-lg bg-amber-50 p-2 dark:bg-amber-950/50">
                  <p className="text-[9px] uppercase text-amber-500 dark:text-amber-400">Sisa</p>
                  <p className="mt-1 break-words text-xs font-bold tabular-nums text-amber-700 dark:text-amber-300">{idr(incomeRemaining)}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {modal === "transaction" && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <form onSubmit={saveTransaction} role="dialog" aria-modal="true" aria-label="Transaksi Cost Analysis" className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-slate-100">{editingId ? "Edit Transaksi" : "Input Transaksi"}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{project.project_name}</p>
              </div>
              <button type="button" onClick={() => setModal(null)} disabled={saving} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid min-h-0 gap-4 overflow-y-auto p-5 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Tipe
                <select
                  value={form.entry_type}
                  onChange={(event) => {
                    const type = event.target.value as TransactionType;
                    setForm((current) => ({
                      ...current,
                      entry_type: type,
                      category: type === "income" ? "DOWN_PAYMENT" : budgets[0]?.category || "UNALLOCATED",
                    }));
                  }}
                  className={`${inputClass} mt-1`}
                  disabled={!!editingId}
                >
                  <option value="income">Pemasukan</option>
                  <option value="expense">Pengeluaran</option>
                </select>
              </label>
              <div className={`rounded-xl border p-3 transition focus-within:ring-2 sm:col-span-2 ${previewTone}`}>
                <label htmlFor="cost-category" className="block text-xs font-bold">Kategori</label>
                <select id="cost-category" value={form.category} disabled={saving} className={`${inputClass} mt-1.5`}
                  onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}>
                  {isIncome ? incomeOptions.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  )) : <>
                    {budgets.map((budget) => <option key={budget.id} value={budget.category}>{budget.category}</option>)}
                    <option value="UNALLOCATED">Di luar alokasi</option>
                  </>}
                  {(isIncome ? !incomeOptions.some((item) => item.value === form.category)
                    : form.category !== "UNALLOCATED" && !budgets.some((budget) => budget.category === form.category)) && (
                    <option value={form.category}>{form.category} (kategori lama)</option>
                  )}
                </select>
                <div className="mt-3 rounded-lg bg-white/80 p-3 dark:bg-slate-900/80" aria-live="polite">
                  {availableAfter === null ? (
                    <p className="text-xs">Kategori ini tidak memiliki budget. Nominal masuk ke pengeluaran di luar alokasi.</p>
                  ) : <>
                    <p className="text-xs font-semibold">{isIncome
                      ? availableAfter < 0 ? "Lebih bayar setelah transaksi" : "Sisa tagihan setelah transaksi"
                      : availableAfter < 0 ? "Melebihi alokasi setelah transaksi" : "Sisa alokasi setelah transaksi"}</p>
                    <p className="mt-0.5 text-lg font-extrabold tabular-nums">{idr(Math.abs(availableAfter))}</p>
                    <p className="mt-1 text-xs">{editingId ? "Sisa tanpa transaksi ini" : "Sisa sebelum transaksi"}: {idr(availableBefore ?? 0)}</p>
                  </>}
                </div>
              </div>
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Nominal (Rp)
                <input
                  type="number"
                  min="1"
                  value={form.amount}
                  onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))}
                  className={`${inputClass} mt-1`}
                  required
                />
              </label>
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Tanggal
                <input
                  type="date"
                  value={form.entry_date}
                  onChange={(event) => setForm((current) => ({ ...current, entry_date: event.target.value }))}
                  className={`${inputClass} mt-1`}
                  required
                />
              </label>
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300 sm:col-span-2">
                Catatan
                <textarea
                  value={form.description}
                  onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                  className={`${inputClass} mt-1 min-h-24`}
                  placeholder="Catatan transaksi..."
                />
              </label>
            </div>
            {modalError && <p role="alert" className="border-t border-yellow-200 bg-yellow-50 px-5 py-2 text-sm text-yellow-900 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200">{modalError}</p>}
            <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/90">
              <button type="button" onClick={() => setModal(null)} disabled={saving} className={buttonClass}>Batal</button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {modal === "allocation" && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-label="Atur alokasi" className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-slate-100">Atur Alokasi & Kunci Net Profit</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Quotation {idr(quotation)}</p>
              </div>
              <button onClick={() => setModal(null)} disabled={saving} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              <form onSubmit={addGroup} className="mb-4 rounded-xl border border-blue-200 bg-blue-50/60 p-3 dark:border-blue-800/60 dark:bg-blue-950/30">
                <label htmlFor="cost-group-name" className="text-xs font-bold text-slate-800 dark:text-slate-200">Nama group baru</label>
                <div className="mt-1.5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <input id="cost-group-name" value={newGroup} maxLength={40} disabled={saving}
                    onChange={(event) => setNewGroup(event.target.value)} className={inputClass} placeholder="Contoh: Instalasi" />
                  <button type="submit" disabled={saving} className={buttonClass}><Plus className="h-4 w-4" /> Tambah Group</button>
                </div>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">Isi kategori dan nominal pada baris baru, lalu klik Simpan Alokasi.</p>
              </form>
              <div className="mb-3 hidden grid-cols-[150px_1fr_90px_130px_48px] gap-2 px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400 md:grid">
                <span>Group</span><span>Category</span><span>Mode</span><span>Value</span><span />
              </div>
              <div className="space-y-2">
                {allocationRows.map((row) => (
                  <div key={row.key} className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 transition hover:border-blue-200 focus-within:border-blue-400 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-blue-700 dark:focus-within:border-blue-500 md:grid-cols-[150px_1fr_90px_130px_48px]">
                    <select
                      value={row.group} aria-label="Group alokasi" disabled={saving}
                      onChange={(event) => updateAllocation(row.key, { group: event.target.value as AllocationGroup })}
                      className={inputClass}
                    >
                      {groups.map((group) => (
                        <option key={group} value={group}>{groupMeta(group).label}</option>
                      ))}
                    </select>
                    <input
                      value={row.name} aria-label="Kategori alokasi" disabled={saving}
                      onChange={(event) => updateAllocation(row.key, { name: event.target.value })}
                      className={inputClass}
                      placeholder="Nama alokasi"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const amount = allocationAmount(row);
                        updateAllocation(row.key, row.auto
                          ? { auto: false, amount: String(amount) }
                          : { auto: true, percent: quotation > 0 ? ((amount / quotation) * 100).toFixed(2) : "" });
                      }}
                      className={`rounded-lg border px-2 py-2 text-xs font-bold ${
                        row.auto
                          ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                          : "border-slate-300 bg-white text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {row.auto ? "AUTO %" : "MANUAL"}
                    </button>
                    <div className="relative">
                      <input
                        type="number"
                        min="0"
                        step={row.auto ? "0.01" : "1"}
                        value={row.auto ? row.percent : row.amount} aria-label={row.auto ? "Persentase alokasi" : "Nominal alokasi"} disabled={saving}
                        onChange={(event) => updateAllocation(row.key, row.auto ? { percent: event.target.value } : { amount: event.target.value })}
                        className={`${inputClass} pr-8`}
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 dark:text-slate-400">
                        {row.auto ? "%" : "Rp"}
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label="Hapus baris alokasi" disabled={saving}
                      onClick={() => setAllocationRows((rows) => rows.filter((item) => item.key !== row.key))}
                      className="flex items-center justify-center rounded-lg border border-slate-200 bg-white py-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-rose-950/60 dark:hover:text-rose-400 md:py-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                    <div className="text-xs text-slate-500 dark:text-slate-400 md:col-span-5">
                      Hasil alokasi: <b className="text-slate-800 dark:text-slate-100">{idr(allocationAmount(row))}</b>
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button" onClick={() => addAllocation()} disabled={saving}
                className="mt-3 inline-flex items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" /> Tambah alokasi
              </button>

              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <MoneyStat label="Total allocation" value={idr(allocationRows.reduce((sum, row) => sum + allocationAmount(row), 0))} icon={WalletCards} />
                <MoneyStat label="Locked net profit" value={idr(quotation - allocationRows.reduce((sum, row) => sum + allocationAmount(row), 0))} tone="green" icon={TrendingUp} />
                <MoneyStat label="Quotation" value={idr(quotation)} tone="blue" icon={FileText} />
              </div>
            </div>
            {modalError && <p role="alert" className="border-t border-yellow-200 bg-yellow-50 px-5 py-2 text-sm text-yellow-900 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200">{modalError}</p>}
            <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/90">
              <button onClick={() => setModal(null)} disabled={saving} className={buttonClass}>Batal</button>
              <button
                onClick={saveAllocations}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Simpan Alokasi
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

const STAGE_STATUSES: StageStatus[] = ["Completed", "In Progress", "Issue", "Pending"];

const STATUS_UI: Record<StageStatus, { hex: string; edge: string; icon: LucideIcon; text: string }> = {
  Completed: { hex: "#10b981", edge: "#047857", icon: Check, text: "text-emerald-700 dark:text-emerald-400" },
  "In Progress": { hex: "#2563eb", edge: "#1e40af", icon: Play, text: "text-blue-700 dark:text-blue-400" },
  Issue: { hex: "#f43f5e", edge: "#be123c", icon: AlertTriangle, text: "text-rose-700 dark:text-rose-400" },
  Pending: { hex: "#94a3b8", edge: "#64748b", icon: Clock3, text: "text-slate-600 dark:text-slate-400" },
};

const raised = (status: StageStatus): CSSProperties => ({
  background: `linear-gradient(180deg, ${STATUS_UI[status].hex}d9, ${STATUS_UI[status].hex})`,
  boxShadow: `0 3px 0 ${STATUS_UI[status].edge}, 0 6px 10px ${STATUS_UI[status].hex}40`,
});

type Bar3D = { id: ProjectStage; x: number; y: number; w: number; h: number; status: StageStatus };
type Draw3D = (bars: Bar3D[], left: number, width: number, height: number, hovered: ProjectStage | null, grow: number) => void;

function TimelineCanvas({
  bars,
  left,
  width,
  height,
  hovered,
  onReady,
}: {
  bars: Bar3D[];
  left: number;
  width: number;
  height: number;
  hovered: ProjectStage | null;
  onReady: (ready: boolean) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [draw, setDraw] = useState<Draw3D | null>(null);
  const grown = useRef<Bar3D[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    let cleanup = () => {};

    (async () => {
      try {
        const THREE = await import("three");
        const host = hostRef.current;
        if (cancelled || !host) return;

        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
        const canvas = renderer.domElement;
        canvas.style.display = "block";
        host.appendChild(canvas);

        const scene = new THREE.Scene();
        const camera = new THREE.OrthographicCamera(0, 1, 0, -1, 1, 2000);
        camera.position.z = 1000;

        const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, -0.5);
        const shadeColor = (hex: string, mix: string, amount: number) =>
          new THREE.Color(hex).lerp(new THREE.Color(mix), amount);

        const position = geometry.getAttribute("position");
        const materialsByStatus = {} as Record<StageStatus, InstanceType<typeof THREE.MeshBasicMaterial>[]>;
        const geometries = {} as Record<StageStatus, typeof geometry>;

        STAGE_STATUSES.forEach((status) => {
          const hex = STATUS_UI[status].hex;
          const colored = geometry.clone();
          const top = shadeColor(hex, "#ffffff", 0.03);
          const bottom = new THREE.Color(hex);
          const colors: number[] = [];
          for (let index = 0; index < position.count; index += 1) {
            const color = position.getY(index) > 0 ? top : bottom;
            colors.push(color.r, color.g, color.b);
          }
          colored.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
          geometries[status] = colored;

          const side = new THREE.MeshBasicMaterial({ color: shadeColor(hex, "#000000", 0.5) });
          const lid = new THREE.MeshBasicMaterial({ color: shadeColor(hex, "#ffffff", 0.22) });
          const front = new THREE.MeshBasicMaterial({ vertexColors: true });
          materialsByStatus[status] = [side, side, lid, side, front, side];
        });

        const shadowMaterial = new THREE.MeshBasicMaterial({ color: "#0f172a", transparent: true, opacity: 0.12 });
        const shear = new THREE.Matrix4();
        const scale = new THREE.Matrix4();

        const render: Draw3D = (items, windowLeft, windowWidth, windowHeight, hoveredId, grow) => {
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2, 4096 / Math.max(1, windowWidth)));
          renderer.setSize(windowWidth, windowHeight);
          camera.left = windowLeft;
          camera.right = windowLeft + windowWidth;
          camera.top = 0;
          camera.bottom = -windowHeight;
          camera.updateProjectionMatrix();
          scene.clear();

          const addBox = (
            boxGeometry: typeof geometry,
            material: InstanceType<typeof THREE.MeshBasicMaterial> | InstanceType<typeof THREE.MeshBasicMaterial>[],
            x: number,
            y: number,
            w: number,
            h: number,
            depth: number,
          ) => {
            const mesh = new THREE.Mesh(boxGeometry, material);
            mesh.matrixAutoUpdate = false;
            mesh.frustumCulled = false;
            shear.set(1, 0, -0.7, 0, 0, 1, -0.7, 0, 0, 0, 1, 0, 0, 0, 0, 1);
            scale.makeScale(w, h, depth);
            mesh.matrix.makeTranslation(x + w / 2, -(y + h / 2), 0).multiply(shear).multiply(scale);
            scene.add(mesh);
          };

          items.forEach((bar) => {
            const barWidth = Math.max(2, bar.w * grow);
            const depth = hoveredId === bar.id ? 16 : 9;
            addBox(geometry, shadowMaterial, bar.x + 5, bar.y + 8, barWidth, bar.h, 1);
            addBox(geometries[bar.status], materialsByStatus[bar.status], bar.x, bar.y, barWidth, bar.h, depth);
          });
          renderer.render(scene, camera);
        };

        const onLost = (event: Event) => {
          event.preventDefault();
          onReady(false);
          canvas.style.display = "none";
        };
        canvas.addEventListener("webglcontextlost", onLost);

        cleanup = () => {
          canvas.removeEventListener("webglcontextlost", onLost);
          geometry.dispose();
          STAGE_STATUSES.forEach((status) => {
            geometries[status].dispose();
            materialsByStatus[status].forEach((material) => material.dispose());
          });
          shadowMaterial.dispose();
          renderer.dispose();
          renderer.forceContextLoss();
          canvas.remove();
        };

        setDraw(() => render);
        onReady(true);
      } catch (error) {
        console.warn("Timeline 3D tidak tersedia, memakai tampilan CSS.", error);
      }
    })();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [onReady]);

  useEffect(() => {
    if (!draw || width <= 0) return;
    const isNewData = grown.current !== bars;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!isNewData || reduceMotion) {
      grown.current = bars;
      draw(bars, left, width, height, hovered, 1);
      return;
    }

    let frame = 0;
    const startedAt = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - startedAt) / 450));
      draw(bars, left, width, height, hovered, 1 - (1 - progress) ** 3);
      if (progress < 1) frame = requestAnimationFrame(step);
      else grown.current = bars;
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [draw, bars, left, width, height, hovered]);

  return <div ref={hostRef} aria-hidden="true" className="pointer-events-none absolute top-0 z-[5]" style={{ left }} />;
}

const HEADER_HEIGHT = 44;
const ROW_HEIGHT = 56;
const BAR_HEIGHT = 32;
const WINDOW_STEP = 300;

const shortDate = (date: Date) => date.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });

function ProjectTimeline({
  project,
  activeStage,
  onOpenStage,
}: {
  project: ProjectRecord;
  activeStage: ProjectStage | null;
  onOpenStage: (stage: ProjectStage) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 900, windowStart: 0 });
  const [webglReady, setWebglReady] = useState(false);
  const [hovered, setHovered] = useState<ProjectStage | null>(null);
  const compact = viewport.width < 480;
  const dayWidth = compact ? 18 : 26;
  const labelWidth = compact ? 112 : 184;
  const today = useMemo(() => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    return date;
  }, []);

  const range = useMemo(() => {
    const dates: Date[] = [today];
    PROJECT_STAGES.forEach((stage) => {
      const history = project.stage_history?.[stage.id];
      [history?.plan_start_date, history?.plan_end_date, history?.entered_at, history?.completed_at].forEach((value) => {
        const parsed = dateValue(value);
        if (parsed) dates.push(parsed);
      });
    });
    const projectStart = dateValue(project.start_date);
    const projectEnd = dateValue(project.target_completion_date);
    if (projectStart) dates.push(projectStart);
    if (projectEnd) dates.push(projectEnd);

    const minRaw = new Date(Math.min(...dates.map((date) => date.getTime())));
    const maxRaw = new Date(Math.max(...dates.map((date) => date.getTime())));
    const start = new Date(minRaw.getFullYear(), minRaw.getMonth(), 1);
    start.setDate(start.getDate() - 7);
    const end = new Date(maxRaw.getFullYear(), maxRaw.getMonth() + 2, 0);
    const minimumEnd = new Date(start.getTime() + 150 * DAY_MS);
    return { start, end: end < minimumEnd ? minimumEnd : end };
  }, [project, today]);

  const totalDays = Math.max(1, Math.ceil((range.end.getTime() - range.start.getTime()) / DAY_MS) + 1);
  const fullWidth = labelWidth + totalDays * dayWidth;
  const todayOffset = labelWidth + ((today.getTime() - range.start.getTime()) / DAY_MS) * dayWidth;

  const months = useMemo(() => {
    const result: { key: string; label: string; left: number; width: number }[] = [];
    let cursor = new Date(range.start.getFullYear(), range.start.getMonth(), 1);
    while (cursor <= range.end) {
      const monthStart = cursor < range.start ? range.start : cursor;
      const nextMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
      const monthEnd = nextMonth > range.end ? new Date(range.end.getTime() + DAY_MS) : nextMonth;
      const left = labelWidth + Math.max(0, (monthStart.getTime() - range.start.getTime()) / DAY_MS) * dayWidth;
      const width = Math.max(dayWidth, ((monthEnd.getTime() - monthStart.getTime()) / DAY_MS) * dayWidth);
      result.push({
        key: `${cursor.getFullYear()}-${cursor.getMonth()}`,
        label: cursor.toLocaleDateString("en-US", { month: "short", year: "numeric" }).toUpperCase(),
        left,
        width,
      });
      cursor = nextMonth;
    }
    return result;
  }, [range, labelWidth, dayWidth]);

  const rows = useMemo(
    () =>
      PROJECT_STAGES.map((stage, index) => {
        const history = project.stage_history?.[stage.id];
        const note = project.stage_notes?.[stage.id];
        const status = stageStatusOf(project, stage.id);
        const start = dateValue(history?.plan_start_date || history?.entered_at);
        const end =
          dateValue(history?.plan_end_date || history?.completed_at) ??
          (start && status === "In Progress" ? today : null);
        const duration = start && end ? Math.max(1, Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1) : 0;
        const bar: Bar3D | null =
          start && end
            ? {
                id: stage.id,
                x: labelWidth + ((start.getTime() - range.start.getTime()) / DAY_MS) * dayWidth,
                y: index * ROW_HEIGHT + (ROW_HEIGHT - BAR_HEIGHT) / 2 + 3,
                w: Math.max(dayWidth * 2, duration * dayWidth),
                h: BAR_HEIGHT,
                status,
              }
            : null;
        return { stage, index, status, start, end, duration, bar, note };
      }),
    [project, range, today, labelWidth, dayWidth],
  );

  const bars = useMemo(() => rows.flatMap((row) => (row.bar ? [row.bar] : [])), [rows]);

  const syncViewport = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    const width = element.clientWidth;
    const windowStart = Math.max(0, Math.floor(element.scrollLeft / WINDOW_STEP) * WINDOW_STEP - WINDOW_STEP);
    setViewport((current) =>
      current.width === width && current.windowStart === windowStart ? current : { width, windowStart },
    );
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    syncViewport();
    const observer = new ResizeObserver(syncViewport);
    observer.observe(element);
    return () => observer.disconnect();
  }, [syncViewport]);

  const scrollToToday = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollLeft = Math.max(0, todayOffset - (element.clientWidth + labelWidth) / 2);
    syncViewport();
  }, [todayOffset, labelWidth, syncViewport]);

  useEffect(() => {
    scrollToToday();
  }, [project.id, scrollToToday]);

  const canvasLeft = Math.min(viewport.windowStart, Math.max(0, fullWidth - 1));
  const canvasWidth = Math.max(0, Math.min(fullWidth - canvasLeft, viewport.width + WINDOW_STEP * 3));
  const rowsHeight = PROJECT_STAGES.length * ROW_HEIGHT;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {STAGE_STATUSES.map((status) => {
            const Icon = STATUS_UI[status].icon;
            return (
              <span key={status} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1 pl-1 pr-3 shadow-sm dark:border-slate-700 dark:bg-slate-800/80">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg text-white" style={raised(status)}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <span className="text-sm font-black tabular-nums text-slate-900 dark:text-slate-100">
                  {rows.filter((row) => row.status === status).length}
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{status}</span>
              </span>
            );
          })}
        </div>
        <button type="button" onClick={scrollToToday} className={buttonClass}>
          <CalendarDays className="h-4 w-4" /> Hari ini
        </button>
      </div>

      <div className="flex overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div ref={scrollRef} onScroll={syncViewport} className="min-w-0 flex-1 overflow-x-auto">
          <div className="relative" style={{ width: fullWidth, minWidth: "100%" }}>
            <div className="sticky top-0 z-30 h-11 border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800">
              <div
                className="sticky left-0 z-40 flex h-11 items-center border-r border-slate-200 bg-slate-50 px-3 text-[10px] font-black uppercase tracking-wider text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                style={{ width: labelWidth }}
              >
                Stage
              </div>
              {months.map((month) => (
                <div
                  key={month.key}
                  className="absolute top-0 flex h-11 items-center justify-center border-r border-slate-200 text-[10px] font-black tracking-wider text-slate-600 dark:border-slate-700 dark:text-slate-300"
                  style={{ left: month.left, width: month.width }}
                >
                  {month.label}
                </div>
              ))}
            </div>

            <div
              className="pointer-events-none absolute bottom-0 z-20 border-l-2 border-dashed border-red-500"
              style={{ left: todayOffset, top: HEADER_HEIGHT }}
            >
              <span className="absolute -left-2.5 top-0 rounded bg-red-600 px-1 py-0.5 text-[8px] font-black text-white">
                {today.getDate()}
              </span>
            </div>

            <div className="relative">
              <TimelineCanvas
                bars={bars}
                left={canvasLeft}
                width={canvasWidth}
                height={rowsHeight}
                hovered={hovered ?? activeStage}
                onReady={setWebglReady}
              />

              {rows.map(({ stage, index, status, start, end, duration, bar }) => {
                const selected = activeStage === stage.id;
                const background = selected
                  ? "bg-blue-50 dark:bg-blue-950"
                  : index % 2
                    ? "bg-slate-50 dark:bg-slate-800/70"
                    : "bg-white dark:bg-slate-900";
                const stickyBg = selected
                  ? "bg-blue-50 dark:bg-blue-950"
                  : index % 2
                    ? "bg-slate-50 dark:bg-slate-800"
                    : "bg-white dark:bg-slate-900";
                return (
                  <div
                    key={stage.id}
                    onClick={() => onOpenStage(stage.id)}
                    onMouseEnter={() => setHovered(stage.id)}
                    onMouseLeave={() => setHovered(null)}
                    className={`relative h-14 cursor-pointer border-b border-slate-100 dark:border-slate-800 ${background}`}
                  >
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        onOpenStage(stage.id);
                      }}
                      className={`sticky left-0 z-[25] flex h-full items-center gap-2 border-r border-slate-200 px-2 text-left hover:bg-blue-50 dark:border-slate-700 dark:hover:bg-blue-950/90 sm:px-3 ${stickyBg}`}
                      style={{ width: labelWidth }}
                    >
                      {!compact && (
                        <span className="rounded-lg bg-blue-50 p-1.5 text-blue-700 dark:bg-blue-950/80 dark:text-blue-300">
                          <stage.icon className="h-3.5 w-3.5" />
                        </span>
                      )}
                      <span className="min-w-0 truncate text-xs font-extrabold text-slate-800 dark:text-slate-100">
                        {compact ? stage.shortLabel : stage.label}
                      </span>
                    </button>

                    {bar && start && end ? (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpenStage(stage.id);
                        }}
                        aria-label={`${stage.label}, ${status}, ${shortDate(start)} sampai ${shortDate(end)}`}
                        title={`${stage.label}: ${shortDate(start)} - ${shortDate(end)}`}
                        className="absolute z-10 overflow-clip rounded-[3px] px-2 text-left text-white"
                        style={{
                          left: bar.x,
                          top: (ROW_HEIGHT - BAR_HEIGHT) / 2 + 3,
                          width: bar.w,
                          height: BAR_HEIGHT,
                          ...(webglReady ? {} : raised(status)),
                        }}
                      >
                        <span className="sticky inline-block max-w-full align-middle" style={{ left: labelWidth + 8 }}>
                          <span className="block truncate text-[10px] font-black leading-tight">{stage.shortLabel}</span>
                          <span className="block truncate text-[9px] font-semibold leading-tight">
                            {shortDate(start)} → {shortDate(end)} · {duration}D
                          </span>
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpenStage(stage.id);
                        }}
                        className="absolute top-3 z-10 h-8 whitespace-nowrap rounded-lg border border-dashed border-slate-300 bg-white px-3 text-[10px] font-bold text-slate-500 hover:border-blue-500 hover:text-blue-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-blue-400 dark:hover:text-blue-300"
                        style={{ left: Math.max(todayOffset + 14, labelWidth + 12) }}
                      >
                        + Jadwal
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <aside className="w-12 shrink-0 border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 md:w-48" aria-label="Ringkasan stage">
          <div className="flex h-11 items-center justify-center border-b border-slate-200 bg-slate-50 px-2 text-[10px] font-black uppercase tracking-wider text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300 md:justify-between md:px-3">
            <span className="hidden md:inline">Summary</span>
            <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
              {completedStagesOf(project)}/{PROJECT_STAGES.length}
            </span>
          </div>
          {rows.map(({ stage, status, end, note }) => {
            const Icon = STATUS_UI[status].icon;
            const attachments = (note?.documents?.length ?? 0) + (note?.links?.length ?? 0);
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => onOpenStage(stage.id)}
                onMouseEnter={() => setHovered(stage.id)}
                onMouseLeave={() => setHovered(null)}
                aria-label={`Ringkasan ${stage.label}: ${status}`}
                title={`${stage.label} · ${status}`}
                className={`flex h-14 w-full items-center justify-center gap-2.5 border-b border-slate-100 px-1 text-left hover:bg-blue-50 dark:border-slate-800 dark:hover:bg-blue-950/60 md:justify-start md:px-3 ${
                  activeStage === stage.id ? "bg-blue-50 dark:bg-blue-950/80" : ""
                }`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white" style={raised(status)}>
                  <Icon className="h-4 w-4" />
                </span>
                <span className="hidden min-w-0 flex-1 md:block">
                  <span className={`block truncate text-[11px] font-black ${STATUS_UI[status].text}`}>{status}</span>
                  <span className="block truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {end ? shortDate(end) : "Tanpa jadwal"}
                  </span>
                </span>
                <span className="hidden shrink-0 items-center gap-1 text-slate-400 dark:text-slate-500 md:flex">
                  {(note?.notes || note?.rich_text) && <FileText className="h-3.5 w-3.5" aria-label="Ada catatan" />}
                  {attachments > 0 && <Paperclip className="h-3.5 w-3.5" aria-label={`${attachments} lampiran`} />}
                </span>
              </button>
            );
          })}
        </aside>
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400">Klik baris timeline atau ringkasan untuk mengisi detail stage.</p>
    </div>
  );
}

const QO_PO_KEY = /^(qo|po|quotation|quote|purchase)(_|$|[A-Z])/;
const INVOICE_KEY = /^(invoice|inv|faktur|tax_invoice)(_|$|[A-Z])/;

const savedFields = (items: BomRow[], pattern: RegExp) => {
  const found = new Map<string, Set<string>>();
  const visit = (value: unknown, path: string[]) => {
    if (value === null || value === undefined || value === "" || typeof value === "boolean") return;
    if (typeof value === "string" && /^\s*[\[{]/.test(value)) {
      try { return visit(JSON.parse(value), path); } catch { /* teks biasa */ }
    }
    if (typeof value === "object") {
      Object.entries(value as object).forEach(([key, child]) => visit(child, [...path, key]));
      return;
    }
    if (!path.some((part) => pattern.test(part))) return;
    const label = path.filter((part) => !/^\d+$/.test(part)).join(" ").replace(/_/g, " ");
    const text = /^\d{4}-\d{2}-\d{2}/.test(String(value)) ? formatDate(String(value))
      : /total|amount|price|nominal/i.test(label) ? idr(numberOf(value)) : String(value);
    found.set(label, (found.get(label) ?? new Set<string>()).add(text));
  };
  items.forEach((item) => visit(item, []));
  return Array.from(found, ([label, values]) => [label, Array.from(values).join(", ")]);
};

function InfoRow({ label, value, strong = "text-slate-900 dark:text-slate-100" }: { label: string; value: string; strong?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 text-xs">
      <span className="capitalize text-slate-600 dark:text-slate-400">{label}</span>
      <span className={`break-all text-right font-bold tabular-nums ${strong}`}>{value}</span>
    </div>
  );
}

function PaymentInfo({ projectName }: { projectName: string }) {
  const [state, setState] = useState<{ entries: CostEntry[]; summary: CostSummary | null } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    requestJson(`${COST_API}?project_name=${encodeURIComponent(projectName)}`)
      .then((result) => setState({ entries: Array.isArray(result.entries) ? result.entries : [], summary: result.summary ?? null }))
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat cost analysis"));
  }, [projectName]);
  if (error) return <p role="alert" className="text-xs font-bold text-rose-700 dark:text-rose-400">{error}</p>;
  if (!state) return <p className="text-xs text-slate-500 dark:text-slate-400">Memuat cost analysis...</p>;

  const of = (type: EntryType) => state.entries.filter((entry) => entry.entry_type === type);
  const sum = (type: EntryType) => of(type).reduce((total, entry) => total + numberOf(entry.amount), 0);
  const quotation = numberOf(state.summary?.quotation_total);
  const income = sum("income");
  const expense = sum("expense");

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {[
          ["Quotation", quotation, "bg-blue-600"],
          ["Diterima", income, "bg-emerald-600"],
          [income > quotation ? "Lebih bayar" : "Sisa tagihan", Math.abs(quotation - income), "bg-orange-600"],
          ["Pengeluaran", expense, "bg-rose-600"],
        ].map(([label, value, color]) => (
          <div key={String(label)} className={`rounded-lg p-2.5 text-white ${color}`}>
            <p className="text-[11px] font-bold">{label}</p>
            <p className="break-words text-sm font-black tabular-nums">{idr(Number(value))}</p>
          </div>
        ))}
      </div>
      <InfoRow label="Saldo kas (diterima dikurangi pengeluaran)" value={idr(income - expense)} />
      <InfoRow label="Total alokasi budget" value={idr(sum("allocation"))} />
      {(["income", "expense"] as const).map((type) => (
        <div key={type}>
          <p className={`text-xs font-black ${type === "income" ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}>
            {type === "income" ? "Detail pemasukan" : "Detail pengeluaran"} ({of(type).length})
          </p>
          {of(type).length === 0 && <p className="text-xs text-slate-500 dark:text-slate-400">Belum ada transaksi.</p>}
          <div className="divide-y divide-slate-200 dark:divide-slate-700">
            {of(type).map((entry) => (
              <InfoRow key={entry.id}
                label={`${formatDate(entry.entry_date)}, ${incomeOptions.find((o) => o.value === entry.category)?.label ?? entry.category}${entry.description ? `: ${entry.description}` : ""}`}
                value={idr(numberOf(entry.amount))} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function StageInfo({ stage, projectName, groups, onOpenDocuments }: {
  stage: ProjectStage; projectName: string; groups: DocumentGroup[]; onOpenDocuments: () => void;
}) {
  const config: Partial<Record<ProjectStage, { title: string; bar: string }>> = {
    bom_design: { title: "Informasi BOM", bar: "bg-emerald-600" },
    quotation_po: { title: "QO / PO tersimpan", bar: "bg-violet-600" },
    invoicing: { title: "Invoice tersimpan", bar: "bg-rose-600" },
    payment: { title: "Pembayaran dan cost analysis", bar: "bg-blue-600" },
  };
  const meta = config[stage];
  if (!meta) return null;
  const pattern = stage === "quotation_po" ? QO_PO_KEY : INVOICE_KEY;

  return (
    <section className="overflow-hidden rounded-xl border border-slate-300 dark:border-slate-700">
      <h4 className={`px-3 py-2 text-sm font-black text-white ${meta.bar}`}>{meta.title}</h4>
      <div className="space-y-3 bg-white p-3 dark:bg-slate-900">
        {stage === "payment" ? (
          <PaymentInfo projectName={projectName} />
        ) : (
          <>
            {groups.length === 0 && <p className="text-xs text-slate-600 dark:text-slate-400">Belum ada BOM di project ini. Buat lewat Dokumen.</p>}
            {groups.map((group) => {
              const fields = stage === "bom_design" ? [] : savedFields(group.items, pattern);
              const parts = Array.from(new Set(group.items.map((item) => String(item.mother_part || "General Part"))));
              return (
                <div key={group.group_key} className="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200 dark:bg-slate-800/70 dark:ring-slate-700">
                  <p className="break-all text-xs font-black text-slate-950 dark:text-slate-100">{group.bom_code || "BOM tanpa kode"}</p>
                  <InfoRow label="Nilai" value={idr(numberOf(group.total_cost))} strong="text-emerald-700 dark:text-emerald-400" />
                  {stage === "bom_design" ? (
                    <>
                      <InfoRow label="Dibuat" value={formatDate(group.date_created, true)} />
                      <InfoRow label="Jumlah item" value={String(group.items.length)} />
                      {parts.map((part) => (
                        <InfoRow key={part} label={part} value={idr(group.items.filter((item) => String(item.mother_part || "General Part") === part).reduce((t, item) => t + bomLineTotal(item), 0))} />
                      ))}
                    </>
                  ) : fields.length ? (
                    fields.map(([label, value]) => <InfoRow key={label} label={label} value={value} />)
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400">Belum ada data dokumen tersimpan.</p>
                  )}
                </div>
              );
            })}
          </>
        )}
        <button type="button" onClick={onOpenDocuments} className={`w-full ${buttonClass}`}>
          <FileText className="h-4 w-4" /> Buka Dokumen
        </button>
      </div>
    </section>
  );
}

function StageDrawer({
  stage,
  project,
  saving,
  onClose,
  onSave,
  groups,
  onOpenDocuments,
}: {
  groups: DocumentGroup[];
  onOpenDocuments: () => void;
  stage: ProjectStage;
  project: ProjectRecord;
  saving: boolean;
  onClose: () => void;
  onSave: (data: StageUpdateData) => Promise<void>;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const [initial] = useState<StageUpdateData>(() => {
    const note = project.stage_notes?.[stage];
    const history = project.stage_history?.[stage];
    return {
      notes: note?.notes || "",
      rich_text: sanitizeRichText(note?.rich_text || plainTextToRichText(note?.notes || "")),
      stage_status: note?.stage_status || "Pending",
      plan_start_date: history?.plan_start_date?.slice(0, 10) || "",
      plan_end_date: history?.plan_end_date?.slice(0, 10) || "",
    };
  });
  const [data, setData] = useState<StageUpdateData>(initial);
  const readOnly = !!project.synthetic;
  const meta = stageMeta(stage);
  const note = project.stage_notes?.[stage];
  const history = project.stage_history?.[stage];
  const invalidRange = !!(data.plan_start_date && data.plan_end_date && data.plan_end_date < data.plan_start_date);
  const dirty =
    data.stage_status !== initial.stage_status ||
    data.rich_text !== initial.rich_text ||
    data.plan_start_date !== initial.plan_start_date ||
    data.plan_end_date !== initial.plan_end_date;

  const requestClose = useCallback(() => {
    if (saving) return;
    if (dirty && !window.confirm("Perubahan belum disimpan. Tutup tanpa menyimpan?")) return;
    onClose();
  }, [saving, dirty, onClose]);

  useEffect(() => {
    if (editorRef.current) editorRef.current.innerHTML = initial.rich_text;
  }, [initial]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [requestClose]);

  const syncEditor = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const richText = sanitizeRichText(editor.innerHTML);
    const notes = editor.innerText.trim();
    setData((current) => ({ ...current, notes, rich_text: richText }));
  };

  const formatActions: Array<{
    command: "bold" | "italic" | "underline" | "insertUnorderedList" | "insertOrderedList";
    label: string;
    icon: LucideIcon;
  }> = [
    { command: "bold", label: "Bold", icon: Bold },
    { command: "italic", label: "Italic", icon: Italic },
    { command: "underline", label: "Underline", icon: Underline },
    { command: "insertUnorderedList", label: "Bullet list", icon: List },
    { command: "insertOrderedList", label: "Numbered list", icon: ListOrdered },
  ];

  return (
    <div className="fixed inset-0 z-[80] flex justify-end bg-slate-950/60 backdrop-blur-[2px]" onClick={requestClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Detail stage ${meta.label}`}
        onClick={(event) => event.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="h-1.5 shrink-0" style={{ background: STATUS_UI[data.stage_status].hex }} />
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white" style={raised(data.stage_status)}>
              <meta.icon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-400">
                Stage {stageIndex(stage) + 1} dari {PROJECT_STAGES.length}
              </p>
              <h3 className="font-extrabold text-slate-900 dark:text-slate-100">{meta.label}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{meta.description}</p>
            </div>
          </div>
          <button
            type="button"
            autoFocus
            onClick={requestClose}
            disabled={saving}
            aria-label="Tutup sidebar stage"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {readOnly && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
              Project ini hanya ada di BOM, sehingga stage belum bisa diubah.
            </p>
          )}

          <fieldset disabled={readOnly || saving} className="space-y-4">
            <div>
              <p className="mb-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">Stage Status</p>
              <div className="grid grid-cols-2 gap-2">
                {STAGE_STATUSES.map((status) => {
                  const Icon = STATUS_UI[status].icon;
                  const selected = data.stage_status === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setData((current) => ({ ...current, stage_status: status }))}
                      className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-xs font-bold transition disabled:opacity-60 ${
                        selected
                          ? "text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-slate-500"
                      }`}
                      style={selected ? { ...raised(status), borderColor: STATUS_UI[status].hex } : undefined}
                    >
                      <Icon className="h-4 w-4" style={selected ? undefined : { color: STATUS_UI[status].hex }} />
                      {status === "Issue" ? "Issue / Blocked" : status}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Plan Start
                <input
                  type="date"
                  value={data.plan_start_date || ""}
                  onChange={(event) => setData((current) => ({ ...current, plan_start_date: event.target.value }))}
                  className={`${inputClass} mt-1`}
                />
              </label>
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Plan End
                <input
                  type="date"
                  min={data.plan_start_date || undefined}
                  value={data.plan_end_date || ""}
                  onChange={(event) => setData((current) => ({ ...current, plan_end_date: event.target.value }))}
                  className={`${inputClass} mt-1`}
                />
              </label>
            </div>
          </fieldset>

          {invalidRange && (
            <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
              Plan End tidak boleh lebih awal dari Plan Start.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            {[
              ["Actual Start", history?.entered_at],
              ["Actual End", history?.completed_at],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/70">
                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
                <p className="mt-0.5 text-xs font-extrabold text-slate-800 dark:text-slate-100">{formatDate(value)}</p>
              </div>
            ))}
          </div>

          <div>
            <p className="mb-1 text-xs font-bold text-slate-600 dark:text-slate-300">Notes / Analysis</p>
            <div className="overflow-hidden rounded-xl border border-slate-300 bg-white transition focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:focus-within:border-blue-500 dark:focus-within:ring-blue-900/50">
              {!readOnly && (
                <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-800/70">
                  {formatActions.map(({ command, label, icon: Icon }) => (
                    <button
                      key={command}
                      type="button"
                      title={label}
                      aria-label={label}
                      disabled={saving}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        editorRef.current?.focus();
                        document.execCommand(command, false);
                        syncEditor();
                      }}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-transparent text-slate-600 transition hover:border-slate-200 hover:bg-white hover:text-blue-700 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-700 dark:hover:text-blue-300"
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  ))}
                </div>
              )}
              <div
                ref={editorRef}
                contentEditable={!saving && !readOnly}
                suppressContentEditableWarning
                role="textbox"
                aria-label="Notes / Analysis"
                aria-multiline="true"
                data-placeholder="Analysis, progress, issue, PIC, dan next action..."
                onInput={syncEditor}
                onPaste={(event) => {
                  event.preventDefault();
                  document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
                  syncEditor();
                }}
                className="min-h-40 px-4 py-3 text-sm leading-6 text-slate-800 outline-none empty:before:pointer-events-none empty:before:text-slate-400 empty:before:content-[attr(data-placeholder)] dark:text-slate-100 dark:empty:before:text-slate-500 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:my-1 [&_p]:mb-2"
              />
            </div>
          </div>

          <StageInfo
            stage={stage}
            projectName={project.project_name}
            groups={groups}
            onOpenDocuments={() => {
              if (dirty && !window.confirm("Perubahan belum disimpan. Buka Dokumen tanpa menyimpan?")) return;
              onClose();
              onOpenDocuments();
            }}
          />

          {!!(note?.documents?.length || note?.links?.length) && (
            <div className="flex flex-wrap gap-2">
              {note.documents?.map((document, documentIndex) => (
                <span key={`${document}-${documentIndex}`} className="rounded-md bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  Document {documentIndex + 1}
                </span>
              ))}
              {note.links?.map((link, linkIndex) => (
                <a key={`${link}-${linkIndex}`} href={safeHref(link)} target="_blank" rel="noreferrer" className="rounded-md bg-white px-2 py-1 text-[10px] font-bold text-slate-600 ring-1 ring-slate-200 hover:text-blue-600 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700 dark:hover:text-blue-400">
                  Link {linkIndex + 1}
                </a>
              ))}
            </div>
          )}
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/90">
          <button type="button" onClick={requestClose} disabled={saving} className={buttonClass}>Batal</button>
          {!readOnly && (
            <button
              type="button"
              onClick={() => onSave({ ...data, rich_text: sanitizeRichText(data.rich_text) })}
              disabled={saving || invalidRange}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Stage
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ProjectManagementWorkspace({
  project,
  onProjectUpdated,
  groups,
  onOpenDocuments,
}: {
  groups: DocumentGroup[];
  onOpenDocuments: () => void;
  project: ProjectRecord;
  onProjectUpdated: (project: ProjectRecord) => void;
}) {
  const [editingStage, setEditingStage] = useState<ProjectStage | null>(null);
  const [saving, setSaving] = useState(false);
  const closeDrawer = useCallback(() => setEditingStage(null), []);
  const [plan, setPlan] = useState<PlanRow[] | null>(null);

  const saveTimeline = async () => {
    if (!plan || project.synthetic) return;
    setSaving(true);
    try {
      const history = { ...project.stage_history };
      plan.forEach((row) => {
        const id = row.id as ProjectStage;
        history[id] = { ...history[id], plan_start_date: row.start, plan_end_date: row.end };
      });
      const range = planRange(history);
      await requestJson(PROJECT_API, "PATCH", {
        id: project.id,
        stage_history: history,
        start_date: range.start,
        target_completion_date: range.end,
      });
      onProjectUpdated({ ...project, stage_history: history, start_date: range.start, target_completion_date: range.end });
      setPlan(null);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Gagal menyimpan timeline");
    } finally {
      setSaving(false);
    }
  };

  const saveStage = async (data: StageUpdateData) => {
    if (!editingStage || project.synthetic) return;
    setSaving(true);
    try {
      const notes = { ...project.stage_notes };
      const history = { ...project.stage_history };
      notes[editingStage] = {
        ...(notes[editingStage] || {}),
        notes: data.notes,
        rich_text: sanitizeRichText(data.rich_text),
        stage_status: data.stage_status,
      };
      history[editingStage] = { ...(history[editingStage] || {}) };
      history[editingStage]!.plan_start_date = data.plan_start_date || null;
      history[editingStage]!.plan_end_date = data.plan_end_date || null;

      let currentStage = project.current_stage;
      let projectStatus = project.status;
      const now = new Date().toISOString();

      if (data.stage_status === "In Progress" && !history[editingStage]!.entered_at) {
        history[editingStage]!.entered_at = now;
        currentStage = editingStage;
      }
      if (data.stage_status === "Completed") {
        history[editingStage]!.entered_at = history[editingStage]!.entered_at || now;
        history[editingStage]!.completed_at = history[editingStage]!.completed_at || now;
        if (currentStage === editingStage) {
          const isOpen = (stage: StageMeta) => notes[stage.id]?.stage_status !== "Completed";
          const next =
            PROJECT_STAGES.slice(stageIndex(editingStage) + 1).find(isOpen) ?? PROJECT_STAGES.find(isOpen);
          if (next) {
            currentStage = next.id;
            history[next.id] = { ...history[next.id], entered_at: history[next.id]?.entered_at || now };
          }
        }
      } else {
        history[editingStage]!.completed_at = null;
      }

      if (!isDroppedProject(project)) {
        const allDone = PROJECT_STAGES.every((stage) => notes[stage.id]?.stage_status === "Completed");
        if (allDone) projectStatus = "Completed";
        else if (projectStatus === "Completed") projectStatus = "In Progress";
      }

      const result = await requestJson(PROJECT_API, "PATCH", {
        id: project.id,
        stage_notes: notes,
        stage_history: history,
        current_stage: currentStage,
        status: projectStatus,
      });
      const rawProject = result?.project ?? result?.data ?? result;
      onProjectUpdated(
        rawProject?.id && rawProject?.stage_notes
          ? normalizeProject(rawProject)
          : {
              ...project,
              stage_notes: notes,
              stage_history: history,
              current_stage: currentStage,
              status: projectStatus,
              updated_at: now,
            },
      );
      setEditingStage(null);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Gagal menyimpan stage");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={primaryCardClass}>
      <div className={primaryCardHeaderClass}>
        <div className="flex items-center gap-3">
          <span className={primaryCardIconClass}>
            <CalendarDays className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-extrabold text-slate-900 dark:text-slate-100">Timeline & Project Management</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Jadwal 3D per stage dengan ringkasan status.</p>
          </div>
        </div>
        <button
          type="button"
          disabled={project.synthetic}
          onClick={() => setPlan(buildTimeline(PROJECT_STAGES, project.start_date?.slice(0, 10) || todayPlan(), project.stage_history))}
          className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50"
        >
          <CalendarDays className="h-4 w-4" /> Atur Timeline
        </button>
      </div>

      <div className="space-y-4 p-3 sm:p-5">
        {project.synthetic && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
            Project ini ditemukan dari BOM, tetapi record Project Management belum tersedia. Sinkronkan/create project pada API project agar stage dapat diedit.
          </div>
        )}

        <ProjectTimeline project={project} activeStage={editingStage} onOpenStage={setEditingStage} />
      </div>

      {plan && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-label="Atur timeline" className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="min-h-0 overflow-y-auto p-4 text-slate-900 dark:text-slate-100">
              <TimelineEditor stages={PROJECT_STAGES} rows={plan} onChange={setPlan} />
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900/90">
              <button type="button" onClick={() => setPlan(null)} disabled={saving} className={buttonClass}>Batal</button>
              <button type="button" onClick={saveTimeline} disabled={saving} className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50">
                {saving ? "Menyimpan..." : "Simpan Timeline"}
              </button>
            </div>
          </div>
        </div>
      )}

      {editingStage && (
        <StageDrawer
          key={editingStage}
          stage={editingStage}
          project={project}
          saving={saving}
          onClose={closeDrawer}
          onSave={saveStage}
          groups={groups}
          onOpenDocuments={onOpenDocuments}
        />
      )}
    </section>
  );
}

export default function IntegratedProjectWorkspacePage() {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [bomRows, setBomRows] = useState<BomRow[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [workspaceMessage, setWorkspaceMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileProjectsOpen, setMobileProjectsOpen] = useState(false);
  const [projectFilter, setProjectFilter] = useState<ProjectFilter>("active");
  const [documentsOpen, setDocumentsOpen] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [statusActionBusy, setStatusActionBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProjectRecord | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deletingProject, setDeletingProject] = useState(false);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [bomEditor, setBomEditor] = useState<{ items?: BomRow[] } | null>(null);
  const [printBom, setPrintBom] = useState<DocumentGroup | null>(null);
  const closePrint = useCallback(() => setPrintBom(null), []);

  const workspaceTimer = useRef<number | undefined>(undefined);
  const notifyWorkspace = useCallback((type: "ok" | "error", text: string) => {
    window.clearTimeout(workspaceTimer.current);
    setWorkspaceMessage({ type, text });
    workspaceTimer.current = window.setTimeout(() => setWorkspaceMessage(null), 6000);
  }, []);
  const closeDocuments = useCallback(() => setDocumentsOpen(false), []);

  useEffect(() => {
    return () => {
      window.clearTimeout(workspaceTimer.current);
    };
  }, []);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [projectResult, bomResult] = await Promise.all([
        requestJson(PROJECT_API),
        requestJson(BOM_API),
      ]);
      const serverProjects = extractArray(projectResult)
        .map(normalizeProject)
        .filter((project) => project.project_name);
      const rows = extractArray(bomResult) as BomRow[];
      setBomRows(rows);

      const byName = new Map<string, ProjectRecord>();
      serverProjects.forEach((project) => byName.set(normalize(project.project_name), project));
      rows.forEach((row) => {
        const projectName = String(row.project_name ?? "").trim();
        if (!projectName || byName.has(normalize(projectName))) return;
        byName.set(normalize(projectName), emptyProject(projectName, String(row.customer ?? "—")));
      });

      const merged = Array.from(byName.values()).sort((a, b) => {
        const stageDifference = stageIndex(b.current_stage) - stageIndex(a.current_stage);
        if (stageDifference !== 0) return stageDifference;
        return a.project_name.localeCompare(b.project_name);
      });
      setProjects(merged);

      setSelectedId((current) => {
        if (current && merged.some((project) => project.id === current)) return current;
        const queryName = typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("project")
          : null;
        const fromQuery = queryName
          ? merged.find((project) => normalize(project.project_name) === normalize(queryName))
          : null;
        const firstActive = merged.find((project) => categoryOf(project) === "active");
        return fromQuery?.id || firstActive?.id || merged[0]?.id || "";
      });
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Gagal memuat workspace");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const selectedProject = useMemo(
    () => projects.find((project) => project.id === selectedId) ?? null,
    [projects, selectedId],
  );

  const selectedCategory = selectedProject ? categoryOf(selectedProject) : null;
  useEffect(() => {
    if (selectedCategory) setProjectFilter(selectedCategory);
  }, [selectedId, selectedCategory]);

  const allDocumentGroups = useMemo(() => groupBomRows(bomRows), [bomRows]);
  const selectedDocuments = useMemo(() => {
    if (!selectedProject) return [];
    return allDocumentGroups.filter(
      (group) => normalize(group.project_name) === normalize(selectedProject.project_name),
    );
  }, [allDocumentGroups, selectedProject]);

  useEffect(() => {
    if (!selectedProject || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("project", selectedProject.project_name);
    window.history.replaceState({}, "", url.toString());
  }, [selectedProject]);

  const updateProject = (updated: ProjectRecord) => {
    setProjects((current) =>
      current.map((project) => (project.id === updated.id ? updated : project)),
    );
  };

  const toggleProjectDrop = async () => {
    if (!selectedProject || selectedProject.synthetic || statusActionBusy) return;
    const dropping = !isDroppedProject(selectedProject);
    const nextStatus: ProjectStatus = dropping ? "On Hold" : "In Progress";
    const nextFinalCategory: FinalCategory = dropping ? "closed_red" : "none";
    setStatusActionBusy(true);
    try {
      const result = await requestJson(PROJECT_API, "PATCH", {
        id: selectedProject.id,
        status: nextStatus,
        final_category: nextFinalCategory,
      });
      const rawProject = result?.project ?? result?.data ?? result;
      const updated = rawProject?.id
        ? {
            ...normalizeProject(rawProject),
            final_category: (rawProject.final_category || nextFinalCategory) as FinalCategory,
          }
        : {
            ...selectedProject,
            status: nextStatus,
            final_category: nextFinalCategory,
            updated_at: new Date().toISOString(),
          };
      updateProject(updated);
      notifyWorkspace(
        "ok",
        dropping
          ? `Project “${selectedProject.project_name}” di-drop dan dipindah ke tab Drop.`
          : `Project “${selectedProject.project_name}” diaktifkan kembali.`,
      );
    } catch (actionError) {
      notifyWorkspace(
        "error",
        actionError instanceof Error ? actionError.message : "Gagal mengubah status project",
      );
    } finally {
      setStatusActionBusy(false);
    }
  };

  const openDeleteProject = () => {
    if (!selectedProject) return;
    setDeleteConfirm("");
    setDeleteTarget(selectedProject);
  };

  const closeDeleteProject = () => {
    if (deletingProject) return;
    setDeleteTarget(null);
    setDeleteConfirm("");
  };

  const deleteProjectCascade = async (event: FormEvent) => {
    event.preventDefault();
    if (!deleteTarget || deletingProject) return;
    if (deleteConfirm.trim() !== deleteTarget.project_name.trim()) {
      notifyWorkspace("error", "Nama project yang diketik tidak sama.");
      return;
    }

    const projectName = deleteTarget.project_name;
    const costQuery = new URLSearchParams({ project_name: projectName });
    if (!deleteTarget.synthetic && deleteTarget.id) {
      costQuery.set("project_id", deleteTarget.id);
    }
    const bomQuery = new URLSearchParams({ project_name: projectName });

    setDeletingProject(true);
    try {
      const [costResult, bomResult] = await Promise.allSettled([
        requestJson(`${COST_API}?${costQuery.toString()}`, "DELETE"),
        requestJson(`${BOM_API}?${bomQuery.toString()}`, "DELETE"),
      ]);

      const failures: string[] = [];
      if (costResult.status === "rejected") {
        failures.push(`Project/Cost Analysis: ${costResult.reason instanceof Error ? costResult.reason.message : "gagal"}`);
      }
      if (bomResult.status === "rejected") {
        failures.push(`BOM/QO: ${bomResult.reason instanceof Error ? bomResult.reason.message : "gagal"}`);
      }

      if (failures.length) {
        await loadWorkspace();
        notifyWorkspace(
          "error",
          `Penghapusan belum lengkap. ${failures.join(" · ")}. Periksa data sebelum mencoba lagi.`,
        );
        return;
      }

      setProjects((current) =>
        current.filter((project) => normalize(project.project_name) !== normalize(projectName)),
      );
      setBomRows((current) =>
        current.filter((row) => normalize(row.project_name) !== normalize(projectName)),
      );
      setDeleteTarget(null);
      setDeleteConfirm("");
      notifyWorkspace(
        "ok",
        `Project “${projectName}” beserta Cost Analysis, data QO, dan seluruh BOM berhasil dihapus.`,
      );
      await loadWorkspace();
    } catch (deleteError) {
      notifyWorkspace(
        "error",
        deleteError instanceof Error ? deleteError.message : "Gagal menghapus project dan data terkait",
      );
    } finally {
      setDeletingProject(false);
    }
  };

  const createProject = async ({ name, client, rows, withBom }: { name: string; client: string; rows: PlanRow[]; withBom: boolean }) => {
    const current: ProjectStage = withBom ? "bom_design" : "opportunity_crm";
    const history = Object.fromEntries(
      rows.map((row) => [
        row.id,
        { plan_start_date: row.start, plan_end_date: row.end, ...(row.id === current ? { entered_at: new Date().toISOString() } : {}) },
      ]),
    );
    const range = planRange(history);
    const body = {
      project_name: name,
      client_company: client,
      current_stage: current,
      status: "In Progress",
      stage_notes: { [current]: { stage_status: "In Progress", notes: "Dibuat dari registrasi project." } },
      stage_history: history,
      start_date: range.start,
      target_completion_date: range.end,
    };
    const result = await requestJson(PROJECT_API, "POST", body);
    try {
      let id = (result?.project ?? result?.data ?? result)?.id;
      if (!id) {
        const list = extractArray(await requestJson(PROJECT_API)).map(normalizeProject);
        id = list.find((item) => normalize(item.project_name) === normalize(name))?.id;
      }
      if (!id) throw new Error("ID project tidak ditemukan");
      await requestJson(PROJECT_API, "PATCH", { id, ...body });
    } catch {
      window.alert("Project dibuat, tetapi timeline belum tersimpan. Buka Atur Timeline untuk menyimpannya.");
    }
  };

  const finishWizard = (name: string) => {
    setWizardOpen(false);
    const url = new URL(window.location.href);
    url.searchParams.set("project", name);
    window.history.replaceState({}, "", url.toString());
    setSelectedId("");
    refreshAll();
    notifyWorkspace("ok", `Project “${name}” berhasil disimpan.`);
  };

  const editBom = (group: DocumentGroup) => {
    if (group.qo_number && !window.confirm(`BOM ini punya nomor ${group.qo_number}. Menyimpan ulang dapat menghapus metadata QO/PO. Lanjutkan?`)) return;
    setDocumentsOpen(false);
    setBomEditor({ items: group.items });
  };

  const deleteBom = async (group: DocumentGroup) => {
    if (!window.confirm(`Hapus BOM ${group.bom_code || ""} (${group.items.length} item)?`)) return;
    try {
      await Promise.all(group.items.map((item) => requestJson(`${BOM_API}?id=${item.id}`, "DELETE")));
      notifyWorkspace("ok", "BOM berhasil dihapus.");
    } catch (deleteError) {
      notifyWorkspace("error", deleteError instanceof Error ? deleteError.message : "Gagal menghapus BOM");
    }
    refreshAll();
  };

  const selectedStatus = selectedProject ? displayStatusOf(selectedProject) : null;
  const selectedStatusClass =
    selectedStatus === "Drop"
      ? "bg-slate-200 text-slate-700 ring-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-600"
      : selectedStatus === "Completed"
        ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70"
        : selectedStatus === "Delayed"
          ? "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800/70"
          : selectedStatus === "On Hold"
            ? "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/70"
            : "bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-800/70";

  const refreshAll = () => {
    loadWorkspace();
    setRefreshSignal((current) => current + 1);
  };

  const listProps: ProjectListProps = {
    projects,
    selectedId,
    onSelect: setSelectedId,
    loading,
    filter: projectFilter,
    onFilterChange: setProjectFilter,
    onCreate: () => {
      setMobileProjectsOpen(false);
      setWizardOpen(true);
    },
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-[#f6f8fb] text-slate-900 dark:bg-transparent dark:text-slate-100">
      <div className="flex min-h-screen">
        <ProjectSidebar
          {...listProps}
          collapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed((current) => !current)}
        />

        <main className="min-w-0 flex-1">
          <header className="z-40 border-b border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90 md:sticky md:top-0 md:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  onClick={() => setMobileProjectsOpen(true)}
                  className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
                  aria-label="Buka daftar project"
                >
                  <PanelLeftOpen className="h-5 w-5" />
                </button>
                <span className="hidden rounded-xl bg-blue-600 p-2.5 text-white shadow-lg shadow-blue-200 dark:shadow-none sm:block">
                  <FolderKanban className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-[9px] font-black uppercase tracking-[0.2em] text-blue-600 dark:text-blue-400">
                    Integrated project control
                  </p>
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h1 className="truncate text-lg font-black text-slate-900 dark:text-slate-100 md:text-xl">
                      {selectedProject?.project_name || "Project Workspace"}
                    </h1>
                    {selectedProject && (
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ring-1 ${selectedStatusClass}`}>
                        {selectedStatus}
                      </span>
                    )}
                    {selectedProject?.synthetic && (
                      <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/70">
                        BOM ONLY
                      </span>
                    )}
                  </div>
                  {selectedProject && (
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">{selectedProject.client_company}</p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                {selectedProject && (
                  <>
                    <button
                      type="button"
                      onClick={() => setDocumentsOpen(true)}
                      aria-haspopup="dialog"
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700"
                    >
                      <FileText className="h-4 w-4" />
                      Dokumen
                      <span className="rounded-full bg-white/20 px-1.5 text-[11px] tabular-nums">
                        {selectedDocuments.length}
                      </span>
                    </button>
                    <button
                      onClick={toggleProjectDrop}
                      disabled={statusActionBusy || selectedProject.synthetic}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        isDroppedProject(selectedProject)
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                          : "border-slate-300 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      }`}
                      title={
                        selectedProject.synthetic
                          ? "Project BOM-only harus disinkronkan ke Project Management sebelum bisa di-drop"
                          : isDroppedProject(selectedProject)
                            ? "Undrop dan aktifkan project kembali"
                            : "Drop project tanpa menghapus data"
                      }
                    >
                      {statusActionBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : isDroppedProject(selectedProject) ? (
                        <ArchiveRestore className="h-4 w-4" />
                      ) : (
                        <Archive className="h-4 w-4" />
                      )}
                      {isDroppedProject(selectedProject) ? "Undrop" : "Drop"}
                    </button>
                    <button
                      onClick={openDeleteProject}
                      className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-900/60"
                      title="Hapus permanen project dan seluruh data terkait"
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete
                    </button>
                  </>
                )}
                <button onClick={refreshAll} className={buttonClass} disabled={loading} title="Refresh All" aria-label="Refresh All">
                  <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                  <span className="hidden sm:inline">Refresh All</span>
                </button>
              </div>
            </div>

            {selectedProject && (
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 dark:border-slate-800 sm:grid-cols-4">
                <div className="min-w-0 rounded-lg bg-blue-50 px-3 py-2 ring-1 ring-blue-200 dark:bg-blue-950/50 dark:ring-blue-800/70">
                  <p className="text-[9px] font-black uppercase tracking-wider text-blue-500 dark:text-blue-400">Current stage</p>
                  <p className="mt-0.5 truncate text-xs font-black text-blue-800 dark:text-blue-200">
                    {isProjectCompleted(selectedProject) ? "Semua stage selesai" : stageMeta(focusStageOf(selectedProject)).label}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
                  <p className="text-[9px] font-bold uppercase text-slate-400 dark:text-slate-400">Progress</p>
                  <p className="mt-0.5 text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    {completedStagesOf(selectedProject)}/{PROJECT_STAGES.length} stage selesai
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
                  <p className="text-[9px] font-bold uppercase text-slate-400 dark:text-slate-400">Start date</p>
                  <p className="mt-0.5 text-xs font-extrabold text-slate-800 dark:text-slate-100">{formatDate(selectedProject.start_date)}</p>
                </div>
                <div className="rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
                  <p className="text-[9px] font-bold uppercase text-slate-400 dark:text-slate-400">Target finish</p>
                  <p className="mt-0.5 text-xs font-extrabold text-slate-800 dark:text-slate-100">{formatDate(selectedProject.target_completion_date)}</p>
                </div>
              </div>
            )}
          </header>

          {error && (
            <div className="m-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300 md:m-6">
              {error}
            </div>
          )}
          {workspaceMessage && (
            <div
              role="status"
              className={`fixed bottom-4 right-4 z-[110] max-w-sm rounded-xl border p-4 text-sm font-semibold shadow-lg ${
                workspaceMessage.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/95 dark:text-emerald-300"
                  : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/95 dark:text-rose-300"
              }`}
            >
              {workspaceMessage.text}
            </div>
          )}

          <div className="space-y-5 p-4 md:p-6">
            {loading && !selectedProject ? (
              <div className="flex min-h-[60vh] items-center justify-center gap-3 text-slate-400 dark:text-slate-400">
                <Loader2 className="h-6 w-6 animate-spin text-blue-600 dark:text-blue-400" />
                Memuat project, BOM, document, cost, dan timeline...
              </div>
            ) : !selectedProject ? (
              <EmptyState
                icon={FolderKanban}
                title="Belum ada project"
                text="Project akan tampil di sini setelah tersedia di Project Management atau BOM."
              />
            ) : (
              <>
                <ProjectManagementWorkspace
                  key={`project-${selectedProject.id}`}
                  project={selectedProject}
                  onProjectUpdated={updateProject}
                  groups={selectedDocuments}
                  onOpenDocuments={() => setDocumentsOpen(true)}
                />
                <CostAnalysisWorkspace
                  key={`cost-${selectedProject.id}`}
                  project={selectedProject}
                  refreshSignal={refreshSignal}
                />
              </>
            )}
          </div>
        </main>
      </div>

      {documentsOpen && selectedProject && (
        <DocumentDialog
          key={selectedProject.id}
          groups={selectedDocuments}
          projectName={selectedProject.project_name}
          onClose={closeDocuments}
          onEditBom={editBom}
          onPrintBom={setPrintBom}
          onDeleteBom={deleteBom}
          onCreateBom={() => {
            setDocumentsOpen(false);
            setBomEditor({});
          }}
          onReload={refreshAll}
        />
      )}

      {bomEditor && selectedProject && (
        <BomEditor
          projectName={selectedProject.project_name}
          customer={selectedProject.client_company}
          editItems={bomEditor.items}
          onClose={() => setBomEditor(null)}
          onSaved={(code) => {
            setBomEditor(null);
            refreshAll();
            notifyWorkspace("ok", `BOM ${code} berhasil disimpan.`);
          }}
        />
      )}
      {printBom && <BomPrint group={printBom} onDone={closePrint} />}

      {wizardOpen && (
        <ProjectWizard
          stages={PROJECT_STAGES}
          existingNames={projects.filter((project) => !project.synthetic).map((project) => project.project_name)}
          clients={Array.from(new Set(projects.map((project) => project.client_company))).filter((c) => c !== "—")}
          onCreate={createProject}
          onClose={() => setWizardOpen(false)}
          onDone={finishWizard}
        />
      )}

      {mobileProjectsOpen && (
        <div className="fixed inset-0 z-[90] bg-slate-950/60 backdrop-blur-[2px] lg:hidden" onClick={() => setMobileProjectsOpen(false)}>
          <div
            className="h-full w-[88%] max-w-sm shadow-2xl"
            onClick={(event: ReactMouseEvent<HTMLDivElement>) => event.stopPropagation()}
          >
            <ProjectList
              {...listProps}
              onSelect={(id) => {
                setSelectedId(id);
                setMobileProjectsOpen(false);
              }}
              headerAction={
                <button
                  type="button"
                  onClick={() => setMobileProjectsOpen(false)}
                  aria-label="Tutup daftar project"
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              }
            />
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm" onClick={closeDeleteProject}>
          <form
            onSubmit={deleteProjectCascade}
            onClick={(event) => event.stopPropagation()}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-rose-100 bg-rose-50 px-5 py-4 dark:border-rose-900/60 dark:bg-rose-950/50">
              <div className="flex items-center gap-3">
                <span className="rounded-xl bg-rose-100 p-2.5 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300">
                  <Trash2 className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">Permanent delete</p>
                  <h3 className="font-black text-slate-900 dark:text-slate-100">Hapus project dan seluruh data terkait</h3>
                </div>
              </div>
              <button type="button" onClick={closeDeleteProject} disabled={deletingProject} className="rounded-lg p-2 text-slate-400 hover:bg-white dark:hover:bg-slate-800 dark:hover:text-slate-200">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 px-5 py-5 text-sm text-slate-700 dark:text-slate-300">
              <p>
                Project <b className="text-slate-950 dark:text-white">{deleteTarget.project_name}</b> akan dihapus permanen.
                Tindakan ini tidak sama dengan Drop dan tidak dapat di-undrop.
              </p>
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-800/70 dark:bg-rose-950/40">
                <p className="font-bold text-rose-800 dark:text-rose-300">Data yang ikut dihapus:</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-rose-700 dark:text-rose-300/90">
                  <li>Project Management, stage, notes, dan timeline history</li>
                  <li>Seluruh entry Cost Analysis: allocation, income, dan expense</li>
                  <li>Seluruh row BOM untuk project ini</li>
                  <li>Data QO/PO, BAST, Invoice, Delivery Order, dan metadata dokumen yang tersimpan pada BOM</li>
                </ul>
              </div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                Ketik <span className="text-rose-700 dark:text-rose-400">{deleteTarget.project_name}</span> untuk konfirmasi
                <input
                  autoFocus
                  value={deleteConfirm}
                  onChange={(event) => setDeleteConfirm(event.target.value)}
                  placeholder={deleteTarget.project_name}
                  className={`${inputClass} mt-1.5`}
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/90">
              <button type="button" onClick={closeDeleteProject} disabled={deletingProject} className={buttonClass}>
                Batal
              </button>
              <button
                type="submit"
                disabled={deletingProject || deleteConfirm.trim() !== deleteTarget.project_name.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {deletingProject ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                Hapus Semua Data
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
