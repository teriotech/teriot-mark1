"use client";

import React, { useState, useEffect, useMemo } from "react";

type JobCategory =
  | "Custom Job"
  | "Routine Job"
  | "PM (Weekly & Monthly)"
  | "Overhaul Yearly";

type JobStatus = "Pending" | "In Progress" | "Submitted";
type JobPriority = "Low" | "Medium" | "High" | "Critical";
type SortField = "no" | "waktu" | "jobTitle" | "team" | "status";

interface TaskEntry {
  no: number;
  code: string;
  waktu: string;
  category: JobCategory;
  priority: JobPriority;
  machine: string;
  jobTitle: string;
  jobDescription: string;
  team: string;
  status: JobStatus;
  reportNote?: string;
  submittedAt?: string;
}

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&display=swap');

.mjt {
  --font-ui: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --font-code: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  font-family: var(--font-ui);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
}
.mjt .font-sans { font-family: var(--font-ui); }
.mjt .font-mono { font-family: var(--font-code); font-variant-numeric: tabular-nums; }
`;

const INITIAL_TASKS: TaskEntry[] = [
  {
    no: 1,
    code: "WO-2701-01",
    waktu: "07:30",
    category: "Routine Job",
    priority: "Medium",
    machine: "Steam Boiler #1",
    jobTitle: "Inspeksi Tekanan & Level Drum",
    jobDescription: "Cek visual sight glass, validasi pembacaan PT-101 (9.8 bar), dan buang kondensat jalur impulse.",
    team: "Utility Team A",
    status: "Submitted",
    reportNote: "Tekanan normal 9.8 bar, tidak ditemukan kebocoran flange.",
    submittedAt: "08:05",
  },
  {
    no: 2,
    code: "WO-2701-02",
    waktu: "08:15",
    category: "PM (Weekly & Monthly)",
    priority: "High",
    machine: "Steam Boiler #1",
    jobTitle: "Kalibrasi Thermocouple TT-102",
    jobDescription: "Pembersihan thermowell, cek terminal keramik, dan verifikasi drift suhu flue gas.",
    team: "Instrumentation",
    status: "In Progress",
  },
  {
    no: 3,
    code: "WO-2701-03",
    waktu: "09:00",
    category: "Custom Job",
    priority: "Critical",
    machine: "Barcode Laser LM-300",
    jobTitle: "Penggantian Timing Belt Conveyor",
    jobDescription: "Ganti PU timing belt aus (SP-BLT-PU45), cek bearing roller 6204-2RS, dan alignment jalur.",
    team: "Mechanical Line 2",
    status: "Pending",
  },
  {
    no: 4,
    code: "WO-2701-04",
    waktu: "09:45",
    category: "Routine Job",
    priority: "Low",
    machine: "Power Panel PM-500",
    jobTitle: "Pencatatan Power Quality & Suhu Busbar",
    jobDescription: "Log beban fasa R/S/T, power factor (PF 0.96), dan suhu IR sensor TH-502 pada switchgear.",
    team: "Electrical Team",
    status: "Submitted",
    reportNote: "Suhu busbar stabil di 46.3°C, THD masih di bawah batas 5%.",
    submittedAt: "10:12",
  },
  {
    no: 5,
    code: "WO-2701-05",
    waktu: "10:30",
    category: "PM (Weekly & Monthly)",
    priority: "High",
    machine: "Pressurized Vessel V-201",
    jobTitle: "Uji Pop-Test Pressure Safety Valve",
    jobDescription: "Verifikasi setpoint relief 12 bar, inspeksi spring, dan pengecekan weeping pada flange seat.",
    team: "Safety & Mechanical",
    status: "Pending",
  },
  {
    no: 6,
    code: "WO-2701-06",
    waktu: "11:00",
    category: "Routine Job",
    priority: "Medium",
    machine: "Gas Chromatograph GC-101",
    jobTitle: "Cek Tekanan Carrier Gas Helium",
    jobDescription: "Pastikan mass flow controller FC-101 stabil di 25.0 mL/m dan cek indikator moisture trap.",
    team: "Analyzer Team",
    status: "Pending",
  },
  {
    no: 7,
    code: "WO-2701-07",
    waktu: "13:00",
    category: "Custom Job",
    priority: "Medium",
    machine: "Gas Chromatograph GC-101",
    jobTitle: "Bake-Out & Trim Kolom Kapiler",
    jobDescription: "Conditioning kolom HP-5 pada 220°C untuk memperbaiki pergeseran puncak retensi CO₂/CH₄.",
    team: "Analyzer Team",
    status: "In Progress",
  },
  {
    no: 8,
    code: "WO-2701-08",
    waktu: "13:30",
    category: "PM (Weekly & Monthly)",
    priority: "Medium",
    machine: "Power Panel PM-500",
    jobTitle: "Inspeksi Rack-Out ACB 1600A",
    jobDescription: "Pembersihan arc chute, pengecekan resistansi kontak, dan uji fungsi shunt trip coil.",
    team: "Electrical Team",
    status: "Pending",
  },
  {
    no: 9,
    code: "WO-2701-09",
    waktu: "14:15",
    category: "Overhaul Yearly",
    priority: "High",
    machine: "Steam Boiler #1",
    jobTitle: "Persiapan Overhaul Burner & Furnace",
    jobDescription: "Inspeksi awal refractory, pemesanan gasket kit SP-BRN-IGN, dan penyusunan jadwal LOTO tahunan.",
    team: "Utility Team A",
    status: "Pending",
  },
  {
    no: 10,
    code: "WO-2701-10",
    waktu: "15:00",
    category: "Overhaul Yearly",
    priority: "Medium",
    machine: "Pressurized Vessel V-201",
    jobTitle: "NDT Thickness Check Dinding Bejana",
    jobDescription: "Pengukuran ketebalan pelat ultrasonik untuk dokumen sertifikasi tahunan bejana tekan.",
    team: "QA / Inspection",
    status: "Pending",
  },
];

const CATEGORY_ORDER: JobCategory[] = [
  "Custom Job",
  "Routine Job",
  "PM (Weekly & Monthly)",
  "Overhaul Yearly",
];

function categoryStyles(category: JobCategory, dark: boolean) {
  switch (category) {
    case "Custom Job":
      return {
        badge: dark
          ? "bg-cyan-950/60 text-cyan-300 border-cyan-500/35"
          : "bg-teal-50 text-teal-700 border-teal-200",
        ring: dark ? "ring-cyan-400/50 border-cyan-400" : "ring-teal-500/30 border-teal-500",
        dot: "bg-teal-500",
      };
    case "Routine Job":
      return {
        badge: dark
          ? "bg-emerald-950/60 text-emerald-300 border-emerald-500/35"
          : "bg-emerald-50 text-emerald-700 border-emerald-200",
        ring: dark ? "ring-emerald-400/50 border-emerald-400" : "ring-emerald-500/30 border-emerald-500",
        dot: "bg-emerald-500",
      };
    case "PM (Weekly & Monthly)":
      return {
        badge: dark
          ? "bg-amber-950/60 text-amber-300 border-amber-500/35"
          : "bg-amber-50 text-amber-700 border-amber-200",
        ring: dark ? "ring-amber-400/50 border-amber-400" : "ring-amber-500/30 border-amber-500",
        dot: "bg-amber-500",
      };
    case "Overhaul Yearly":
      return {
        badge: dark
          ? "bg-rose-950/60 text-rose-300 border-rose-500/35"
          : "bg-rose-50 text-rose-700 border-rose-200",
        ring: dark ? "ring-rose-400/50 border-rose-400" : "ring-rose-500/30 border-rose-500",
        dot: "bg-rose-500",
      };
  }
}

function priorityStyle(priority: JobPriority, dark: boolean) {
  switch (priority) {
    case "Critical":
      return dark ? "bg-rose-950/70 text-rose-300 border-rose-500/40" : "bg-rose-50 text-rose-700 border-rose-200";
    case "High":
      return dark ? "bg-amber-950/70 text-amber-300 border-amber-500/40" : "bg-amber-50 text-amber-700 border-amber-200";
    case "Medium":
      return dark ? "bg-sky-950/70 text-sky-300 border-sky-500/40" : "bg-sky-50 text-sky-700 border-sky-200";
    default:
      return dark ? "bg-slate-800 text-slate-300 border-slate-600" : "bg-slate-100 text-slate-600 border-slate-200";
  }
}

function statusStyle(status: JobStatus, dark: boolean) {
  switch (status) {
    case "Submitted":
      return dark ? "bg-emerald-950/60 text-emerald-300 border-emerald-500/40" : "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "In Progress":
      return dark ? "bg-amber-950/60 text-amber-300 border-amber-500/40" : "bg-amber-50 text-amber-700 border-amber-200";
    default:
      return dark ? "bg-slate-800/80 text-slate-300 border-slate-600" : "bg-slate-100 text-slate-600 border-slate-200";
  }
}

export default function MyTaskTodayPage() {
  const [dark, setDark] = useState(false);
  const [entriesPerPage, setEntriesPerPage] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [activeCategory, setActiveCategory] = useState<JobCategory | "ALL">("ALL");
  const [sortField, setSortField] = useState<SortField>("no");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const [userName, setUserName] = useState<string>("Memuat...");
  const [userRole, setUserRole] = useState<string>("Memuat...");
  const [tasks, setTasks] = useState<TaskEntry[]>(INITIAL_TASKS);

  const [activeTask, setActiveTask] = useState<TaskEntry | null>(null);
  const [reportNote, setReportNote] = useState<string>("");
  const [reportStatus, setReportStatus] = useState<JobStatus>("Submitted");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("theme") ?? localStorage.getItem("hmi-theme");
      setDark(saved ? saved === "dark" : document.documentElement.classList.contains("dark"));
    } catch {}

    try {
      const storedUser = localStorage.getItem("currentUser");
      if (storedUser) {
        const parsedUser = JSON.parse(storedUser);
        setUserName(parsedUser?.name || "Maintenance Engineer");
        setUserRole(parsedUser?.authority || "Maintenance");
      } else {
        setUserName("Maintenance Engineer");
        setUserRole("Maintenance");
      }
    } catch {
      setUserName("Maintenance Engineer");
      setUserRole("Maintenance");
    }

    const onThemeEvent = (e: Event) => {
      const next = (e as CustomEvent<{ theme?: "light" | "dark" }>).detail?.theme;
      if (next === "dark" || next === "light") setDark(next === "dark");
    };
    const onStorage = (e: StorageEvent) => {
      if ((e.key === "theme" || e.key === "hmi-theme") && (e.newValue === "dark" || e.newValue === "light")) setDark(e.newValue === "dark");
    };
    window.addEventListener("themechange", onThemeEvent);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("themechange", onThemeEvent);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    const mode = next ? "dark" : "light";
    setDark(next);
    try {
      localStorage.setItem("hmi-theme", mode);
      localStorage.setItem("theme", mode);
    } catch {}
    window.dispatchEvent(new CustomEvent("themechange", { detail: { theme: mode } }));
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<JobCategory, number> = {
      "Custom Job": 0,
      "Routine Job": 0,
      "PM (Weekly & Monthly)": 0,
      "Overhaul Yearly": 0,
    };
    tasks.forEach((t) => {
      counts[t.category] += 1;
    });
    return counts;
  }, [tasks]);

  const submittedCount = useMemo(
    () => tasks.filter((t) => t.status === "Submitted").length,
    [tasks]
  );

  const completionPct = tasks.length > 0 ? Math.round((submittedCount / tasks.length) * 100) : 0;

  const filteredAndSortedTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = tasks.filter((task) => {
      const matchesCategory = activeCategory === "ALL" || task.category === activeCategory;
      if (!matchesCategory) return false;
      if (!q) return true;
      return (
        task.code.toLowerCase().includes(q) ||
        task.jobTitle.toLowerCase().includes(q) ||
        task.jobDescription.toLowerCase().includes(q) ||
        task.machine.toLowerCase().includes(q) ||
        task.team.toLowerCase().includes(q) ||
        task.category.toLowerCase().includes(q) ||
        task.status.toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === "no") {
        cmp = a.no - b.no;
      } else {
        cmp = String(a[sortField]).localeCompare(String(b[sortField]), "id");
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [tasks, searchQuery, activeCategory, sortField, sortDir]);

  const totalEntries = filteredAndSortedTasks.length;
  const totalPages = Math.max(1, Math.ceil(totalEntries / entriesPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * entriesPerPage;
  const paginatedTasks = filteredAndSortedTasks.slice(startIdx, startIdx + entriesPerPage);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, activeCategory, entriesPerPage]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return <span className="opacity-40">⇅</span>;
    return <span className={dark ? "text-cyan-300" : "text-teal-600"}>{sortDir === "asc" ? "↑" : "↓"}</span>;
  };

  const openReportModal = (task: TaskEntry) => {
    setActiveTask(task);
    setReportNote(task.reportNote || "");
    setReportStatus(task.status === "Pending" ? "Submitted" : task.status);
  };

  const handleSaveReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTask) return;
    const nowTime = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });
    setTasks((prev) =>
      prev.map((item) =>
        item.no === activeTask.no
          ? {
              ...item,
              status: reportStatus,
              reportNote: reportNote.trim() || item.reportNote,
              submittedAt: reportStatus === "Submitted" ? nowTime : item.submittedAt,
            }
          : item
      )
    );
    setActiveTask(null);
  };

  return (
    <div
      className={`mjt w-full min-h-screen p-4 sm:p-6 lg:p-8 transition-colors font-sans ${
        dark ? "bg-[#07101f] text-slate-200" : "bg-slate-50 text-slate-800"
      }`}
    >
      <style dangerouslySetInnerHTML={{ __html: CSS }} />

      <div
        className={`w-full border-b pb-4 mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
          dark ? "border-slate-800" : "border-slate-200"
        }`}
      >
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            My Task{" "}
            <span className={`font-mono font-semibold text-lg sm:text-xl ${dark ? "text-cyan-400" : "text-teal-600"}`}>
              ({tasks.length})
            </span>
          </h1>
          <span className={`text-xs sm:text-sm font-sans ${dark ? "text-slate-400" : "text-slate-500"}`}>
            User: <strong className={dark ? "text-cyan-300 font-semibold" : "text-teal-700 font-semibold"}>{userName}</strong>
            <span className="mx-1.5 opacity-40">|</span>
            Role: <strong className={dark ? "text-cyan-300 font-semibold" : "text-teal-700 font-semibold"}>{userRole}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-mono font-medium border ${
              dark
                ? "bg-slate-900 border-slate-700 text-slate-300"
                : "bg-white border-slate-200 text-slate-600"
            }`}
          >
            Selesai: {submittedCount}/{tasks.length} ({completionPct}%)
          </span>
          <button
            type="button"
            onClick={toggleTheme}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
              dark
                ? "bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800"
                : "bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
            }`}
          >
            {dark ? "Mode Terang" : "Mode Gelap"}
          </button>
        </div>
      </div>

      <div
        className={`w-full border rounded-2xl p-5 sm:p-6 shadow-sm relative overflow-hidden ${
          dark ? "bg-[#0d1729] border-slate-800" : "bg-white border-slate-200"
        }`}
      >
        <div className="mb-7">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight">My JOB Today</h2>
              <p className={`text-xs sm:text-sm ${dark ? "text-slate-400" : "text-slate-500"}`}>
                Klik salah satu kartu kategori untuk memfilter daftar pekerjaan.
              </p>
            </div>
            {activeCategory !== "ALL" && (
              <button
                type="button"
                onClick={() => setActiveCategory("ALL")}
                className={`text-xs font-medium px-2.5 py-1 rounded-md border self-start sm:self-auto ${
                  dark
                    ? "border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/10"
                    : "border-teal-300 text-teal-700 hover:bg-teal-50"
                }`}
              >
                Tampilkan Semua Kategori
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {CATEGORY_ORDER.map((cat) => {
              const st = categoryStyles(cat, dark);
              const selected = activeCategory === cat;
              const doneInCat = tasks.filter((t) => t.category === cat && t.status === "Submitted").length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory((prev) => (prev === cat ? "ALL" : cat))}
                  className={`text-left p-4 rounded-xl border transition-all ${
                    dark
                      ? "bg-slate-900/70 border-slate-700/80 hover:border-slate-500"
                      : "bg-slate-50/70 border-slate-200 hover:border-slate-300"
                  } ${selected ? `ring-2 ${st.ring}` : ""}`}
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className={`px-2 py-0.5 border rounded-md text-[11px] font-semibold leading-tight ${st.badge}`}>
                      {cat}
                    </span>
                    <span className={`w-2 h-2 rounded-full shrink-0 ${st.dot}`} />
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-bold font-mono tracking-tight">{categoryCounts[cat]}</span>
                    <span className={`text-xs font-mono ${dark ? "text-slate-400" : "text-slate-500"}`}>
                      {doneInCat} done
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 text-xs sm:text-sm">
          <div className="flex items-center gap-2">
            <span className={dark ? "text-slate-400" : "text-slate-500"}>Show</span>
            <select
              value={entriesPerPage}
              onChange={(e) => setEntriesPerPage(Number(e.target.value))}
              className={`border rounded-lg px-2.5 py-1.5 font-mono text-xs focus:outline-none transition-colors ${
                dark
                  ? "bg-slate-900 border-slate-700 text-slate-200 focus:border-cyan-400"
                  : "bg-white border-slate-300 text-slate-800 focus:border-teal-500"
              }`}
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span className={dark ? "text-slate-400" : "text-slate-500"}>entries</span>
          </div>

          <div className="flex items-center gap-2">
            <span className={dark ? "text-slate-400" : "text-slate-500"}>Search:</span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kode, mesin, tugas, team..."
              className={`border rounded-lg px-3 py-1.5 text-xs sm:text-sm focus:outline-none transition-colors w-full sm:w-64 ${
                dark
                  ? "bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-cyan-400"
                  : "bg-white border-slate-300 text-slate-800 placeholder:text-slate-400 focus:border-teal-500"
              }`}
            />
          </div>
        </div>

        <div
          className={`w-full overflow-x-auto border rounded-xl ${
            dark ? "border-slate-800 bg-slate-900/40" : "border-slate-200 bg-white"
          }`}
        >
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr
                className={`text-[11px] font-semibold uppercase tracking-wider select-none border-b ${
                  dark
                    ? "bg-slate-900/90 text-slate-300 border-slate-800"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                <th className="p-3.5 w-16 text-center">
                  <button type="button" onClick={() => handleSort("no")} className="inline-flex items-center gap-1 hover:opacity-100">
                    No. {renderSortIcon("no")}
                  </button>
                </th>
                <th className="p-3.5 w-28">
                  <button type="button" onClick={() => handleSort("waktu")} className="inline-flex items-center gap-1 hover:opacity-100">
                    Waktu {renderSortIcon("waktu")}
                  </button>
                </th>
                <th className="p-3.5">
                  <button type="button" onClick={() => handleSort("jobTitle")} className="inline-flex items-center gap-1 hover:opacity-100">
                    Job & Description {renderSortIcon("jobTitle")}
                  </button>
                </th>
                <th className="p-3.5 w-44">
                  <button type="button" onClick={() => handleSort("team")} className="inline-flex items-center gap-1 hover:opacity-100">
                    Team {renderSortIcon("team")}
                  </button>
                </th>
                <th className="p-3.5 w-44 text-center">
                  <button type="button" onClick={() => handleSort("status")} className="inline-flex items-center gap-1 hover:opacity-100">
                    Submit Report {renderSortIcon("status")}
                  </button>
                </th>
              </tr>
            </thead>

            <tbody className={`text-[13px] leading-relaxed divide-y ${dark ? "divide-slate-800/80" : "divide-slate-100"}`}>
              {paginatedTasks.length > 0 ? (
                paginatedTasks.map((task) => {
                  const catStyle = categoryStyles(task.category, dark);
                  return (
                    <tr
                      key={task.code}
                      className={`transition-colors ${dark ? "hover:bg-slate-800/45" : "hover:bg-slate-50/90"}`}
                    >
                      <td className={`p-3.5 text-center font-mono text-xs ${dark ? "text-slate-400" : "text-slate-500"}`}>
                        {task.no}
                      </td>
                      <td className="p-3.5 align-top">
                        <div className="font-mono font-semibold text-xs">{task.waktu}</div>
                        <div className={`font-mono text-[10px] mt-0.5 ${dark ? "text-slate-500" : "text-slate-400"}`}>
                          {task.code}
                        </div>
                      </td>
                      <td className="p-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${catStyle.badge}`}>
                            {task.category}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold ${priorityStyle(task.priority, dark)}`}>
                            {task.priority}
                          </span>
                          <span className={`text-[11px] font-medium ${dark ? "text-cyan-300/90" : "text-teal-700"}`}>
                            {task.machine}
                          </span>
                        </div>
                        <p className="font-semibold text-[13px] leading-snug">{task.jobTitle}</p>
                        <p className={`text-xs mt-0.5 leading-relaxed ${dark ? "text-slate-400" : "text-slate-600"}`}>
                          {task.jobDescription}
                        </p>
                        {task.reportNote && (
                          <p className={`text-[11px] mt-1.5 px-2.5 py-1 rounded border ${dark ? "bg-emerald-950/35 border-emerald-500/25 text-emerald-300" : "bg-emerald-50 border-emerald-200 text-emerald-800"}`}>
                            Catatan: {task.reportNote}
                            {task.submittedAt ? ` (${task.submittedAt})` : ""}
                          </p>
                        )}
                      </td>
                      <td className="p-3.5 align-top font-medium text-xs sm:text-[13px]">
                        {task.team}
                      </td>
                      <td className="p-3.5 align-top text-center">
                        <div className="flex flex-col items-center gap-1.5">
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-semibold ${statusStyle(task.status, dark)}`}>
                            {task.status}
                          </span>
                          <button
                            type="button"
                            onClick={() => openReportModal(task)}
                            className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${
                              task.status === "Submitted"
                                ? dark
                                  ? "border-slate-700 text-slate-300 hover:bg-slate-800"
                                  : "border-slate-300 text-slate-700 hover:bg-slate-100"
                                : dark
                                ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-200 hover:bg-cyan-500/30"
                                : "bg-teal-700 border-teal-700 text-white hover:bg-teal-800"
                            }`}
                          >
                            {task.status === "Submitted" ? "Edit Report" : "Submit Report"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5} className={`p-10 text-center text-sm ${dark ? "text-slate-400" : "text-slate-500"}`}>
                    Tidak ada tugas yang cocok dengan filter atau pencarian saat ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className={`mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs ${dark ? "text-slate-400" : "text-slate-500"}`}>
          <div className="font-mono">
            Showing {totalEntries === 0 ? 0 : startIdx + 1} to {Math.min(startIdx + entriesPerPage, totalEntries)} of {totalEntries} entries
          </div>

          <div className="flex items-center gap-1 self-end sm:self-auto">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className={`px-3.5 py-1.5 border rounded-l-lg font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                dark
                  ? "bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800"
                  : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
              }`}
            >
              Previous
            </button>
            <span className={`px-3 py-1.5 border-y font-mono ${dark ? "border-slate-700 text-slate-300" : "border-slate-300 text-slate-700"}`}>
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className={`px-3.5 py-1.5 border rounded-r-lg font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                dark
                  ? "bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800"
                  : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
              }`}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {activeTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]">
          <div
            className={`w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden ${
              dark ? "bg-[#0d1729] border-slate-700 text-slate-200" : "bg-white border-slate-200 text-slate-800"
            }`}
          >
            <div className={`px-5 py-3.5 border-b flex items-center justify-between ${dark ? "border-slate-800" : "border-slate-200"}`}>
              <div>
                <h3 className="text-sm font-bold">Submit Report · <span className="font-mono">{activeTask.code}</span></h3>
                <p className={`text-xs ${dark ? "text-slate-400" : "text-slate-500"}`}>{activeTask.machine} — {activeTask.jobTitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTask(null)}
                className={`w-7 h-7 rounded-md border text-xs font-mono ${dark ? "border-slate-700 hover:bg-slate-800" : "border-slate-300 hover:bg-slate-100"}`}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveReport} className="p-5 space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Status Pekerjaan</label>
                <select
                  value={reportStatus}
                  onChange={(e) => setReportStatus(e.target.value as JobStatus)}
                  className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                    dark
                      ? "bg-slate-900 border-slate-700 text-slate-100 focus:border-cyan-400"
                      : "bg-white border-slate-300 text-slate-800 focus:border-teal-500"
                  }`}
                >
                  <option value="Pending">Pending</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Submitted">Submitted</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">Catatan Hasil Pekerjaan</label>
                <textarea
                  rows={3}
                  value={reportNote}
                  onChange={(e) => setReportNote(e.target.value)}
                  placeholder="Tuliskan hasil inspeksi, nilai pembacaan, atau tindakan perbaikan..."
                  className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                    dark
                      ? "bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-cyan-400"
                      : "bg-white border-slate-300 text-slate-800 placeholder:text-slate-400 focus:border-teal-500"
                  }`}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTask(null)}
                  className={`px-4 py-2 rounded-lg border text-xs font-medium ${
                    dark ? "border-slate-700 text-slate-300 hover:bg-slate-800" : "border-slate-300 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className={`px-4 py-2 rounded-lg border text-xs font-semibold ${
                    dark
                      ? "bg-cyan-500/25 border-cyan-400/50 text-cyan-100 hover:bg-cyan-500/35"
                      : "bg-teal-700 border-teal-700 text-white hover:bg-teal-800"
                  }`}
                >
                  Simpan Report
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
