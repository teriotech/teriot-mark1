"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const formatIdr = (v: number) => `Rp ${(v / 1_000_000).toFixed(2)} jt`;

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&display=swap');

.ov {
  --ink: #1e293b;
  --box: #ffffff;
  --live: #0f766e;
  --font-ui: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --font-code: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  font-family: var(--font-ui);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
}
.ov .font-sans { font-family: var(--font-ui); }
.ov .font-mono { font-family: var(--font-code); font-variant-numeric: tabular-nums; }
.ov[data-theme=dark] { --ink: #e2e8f0; --box: #131c2e; --live: #2dd4bf; color-scheme: dark; background-color: #07101f; color: #e2e8f0; }
.ov[data-theme=dark] .bg-slate-200 { background-color: #334155; }
.ov[data-theme=dark] .bg-amber-50 { background-color: #33270d; }
.ov[data-theme=dark] .text-amber-700 { color: #fcd34d; }
.ov[data-theme=dark] .border-amber-200 { border-color: #6b5316; }
.ov[data-theme=dark] .bg-emerald-50 { background-color: #0f3326; }
.ov[data-theme=dark] .text-emerald-700 { color: #6ee7b7; }
.ov[data-theme=dark] .border-emerald-300 { border-color: #1f6b4d; }
.ov[data-theme=dark] .bg-rose-50 { background-color: #3b121c; }
.ov[data-theme=dark] .text-rose-700 { color: #fda4af; }
.ov[data-theme=dark] .border-rose-200 { border-color: #7f1d1d; }
.ov .no-scrollbar::-webkit-scrollbar { display: none; }
.ov .no-scrollbar { scrollbar-width: none; }

@keyframes slideInRight {
  from { opacity: 0.25; transform: translateX(28px) scale(0.99); }
  to { opacity: 1; transform: translateX(0) scale(1); }
}
@keyframes slideInLeft {
  from { opacity: 0.25; transform: translateX(-28px) scale(0.99); }
  to { opacity: 1; transform: translateX(0) scale(1); }
}
@keyframes sheetUp {
  from { opacity: 0.4; transform: translateY(24px); }
  to { opacity: 1; transform: translateY(0); }
}
.ov-slide-next { animation: slideInRight 0.34s cubic-bezier(0.22, 1, 0.36, 1); }
.ov-slide-prev { animation: slideInLeft 0.34s cubic-bezier(0.22, 1, 0.36, 1); }
.ov-sheet-up { animation: sheetUp 0.24s cubic-bezier(0.22, 1, 0.36, 1); }
`;

type DeviceCategory = "SENSOR" | "INSTRUMENT" | "MECHANICAL";
type HealthStatus = "GOOD" | "WARN" | "CRIT";

type CmHistoryItem = {
  date: string;
  issue: string;
  action: string;
  pic: string;
  downtimeHrs: number;
  costIdr: number;
};

type DeviceTag = {
  id: string;
  tag: string;
  name: string;
  category: DeviceCategory;
  reading: string;
  at: [number, number, number];
  floorAt: [number, number, number];
  status: HealthStatus;
  pm: {
    lastDone: string;
    lastPic: string;
    lastTask: string;
    approvedBy: string;
    approvedRole: string;
    approvedAt: string;
    nextDue: string;
    nextPic: string;
    nextTask: string;
  };
  cmHistory: CmHistoryItem[];
  sparepart: {
    partNo: string;
    partName: string;
    stock: number;
    minStock: number;
    unit: string;
  };
  lifetime: {
    installedAt: string;
    replaceAt: string;
    usedPct: number;
    hoursUsed: number;
    hoursMax: number;
  };
  cost: {
    preventiveIdr: number;
    correctiveEstIdr: number;
  };
};

type MachineId = "boiler" | "vessel" | "gc" | "laser" | "power";

type MachineSlide = {
  id: MachineId;
  title: string;
  shortLabel: string;
  subtitle: string;
  area: string;
  status: HealthStatus;
  devices: DeviceTag[];
};

type ChatMessage = {
  role: "user" | "ai";
  text: string;
  time: string;
  source?: "live-ai" | "local-ai";
};

const MACHINES: MachineSlide[] = [
  {
    id: "boiler",
    title: "Steam Boiler #1",
    shortLabel: "Boiler",
    subtitle: "Fire-Tube Package Boiler · 12 Ton/h",
    area: "Utility Plant · Zone A",
    status: "WARN",
    devices: [
      {
        id: "blr-pt101",
        tag: "PT-101",
        name: "Steam Pressure Transmitter",
        category: "INSTRUMENT",
        reading: "9.8 bar",
        at: [-0.8, 3.95, 0.2],
        floorAt: [-0.8, 0.04, 0.2],
        status: "GOOD",
        pm: {
          lastDone: "12 Des 2026",
          lastPic: "Rizki Pratama",
          lastTask: "Zero-span calibration & impulse line purge",
          approvedBy: "Ir. Gunawan Susilo",
          approvedRole: "Maintenance Supervisor",
          approvedAt: "13 Des 2026",
          nextDue: "12 Mar 2027",
          nextPic: "Andi Saputra",
          nextTask: "Loop check & diaphragm inspection",
        },
        cmHistory: [],
        sparepart: { partNo: "SP-PT-420A", partName: "Pressure Sensor Cell 0-16 bar", stock: 2, minStock: 1, unit: "pcs" },
        lifetime: { installedAt: "14 Jan 2024", replaceAt: "14 Jan 2029", usedPct: 58, hoursUsed: 19400, hoursMax: 33600 },
        cost: { preventiveIdr: 3200000, correctiveEstIdr: 18500000 },
      },
      {
        id: "blr-tt102",
        tag: "TT-102",
        name: "Flue Gas Thermocouple",
        category: "SENSOR",
        reading: "218 °C",
        at: [3.2, 4.4, 0.0],
        floorAt: [3.2, 0.04, 0.0],
        status: "WARN",
        pm: {
          lastDone: "05 Nov 2026",
          lastPic: "Dedi Kurniawan",
          lastTask: "Pembersihan thermowell & cek terminal",
          approvedBy: "Ir. Gunawan Susilo",
          approvedRole: "Maintenance Supervisor",
          approvedAt: "06 Nov 2026",
          nextDue: "15 Jan 2027",
          nextPic: "Dedi Kurniawan",
          nextTask: "Penggantian elemen K-Type & re-kalibrasi",
        },
        cmHistory: [
          {
            date: "14 Agu 2026",
            issue: "Pembacaan suhu drift +14 °C akibat korosi terminal",
            action: "Ganti blok terminal keramik & re-crimp kabel kompensasi",
            pic: "Dedi Kurniawan",
            downtimeHrs: 1.5,
            costIdr: 2400000,
          },
        ],
        sparepart: { partNo: "SP-TC-K218", partName: "Thermocouple Type-K 350mm", stock: 1, minStock: 2, unit: "pcs" },
        lifetime: { installedAt: "10 Mei 2024", replaceAt: "10 Feb 2027", usedPct: 86, hoursUsed: 20640, hoursMax: 24000 },
        cost: { preventiveIdr: 1800000, correctiveEstIdr: 9400000 },
      },
      {
        id: "blr-brn",
        tag: "MECH-BRN",
        name: "Modulating Gas Burner",
        category: "MECHANICAL",
        reading: "68% Fire",
        at: [-3.35, 2.3, 0.0],
        floorAt: [-3.35, 0.04, 0.0],
        status: "GOOD",
        pm: {
          lastDone: "20 Des 2026",
          lastPic: "Agus Santoso",
          lastTask: "Cleaning nozzle, flame rod & air damper",
          approvedBy: "Bambang Eko",
          approvedRole: "Utility Manager",
          approvedAt: "21 Des 2026",
          nextDue: "20 Feb 2027",
          nextPic: "Agus Santoso",
          nextTask: "Combustion tuning O₂/CO ratio",
        },
        cmHistory: [
          {
            date: "03 Okt 2026",
            issue: "Flame failure trip saat transisi low-to-high fire",
            action: "Penggantian ignition electrode & adjustment jarak spark",
            pic: "Agus Santoso",
            downtimeHrs: 3.0,
            costIdr: 6800000,
          },
        ],
        sparepart: { partNo: "SP-BRN-IGN", partName: "Ignition Electrode & Gasket Kit", stock: 3, minStock: 2, unit: "set" },
        lifetime: { installedAt: "02 Feb 2023", replaceAt: "02 Feb 2028", usedPct: 72, hoursUsed: 27360, hoursMax: 38000 },
        cost: { preventiveIdr: 8500000, correctiveEstIdr: 42000000 },
      },
      {
        id: "blr-pmp",
        tag: "MECH-P01",
        name: "Boiler Feedwater Pump",
        category: "MECHANICAL",
        reading: "1450 RPM",
        at: [0.8, 1.35, 2.05],
        floorAt: [0.8, 0.04, 2.05],
        status: "GOOD",
        pm: {
          lastDone: "18 Des 2026",
          lastPic: "Budi Hartono",
          lastTask: "Greasing bearing & cek vibrasi RMS",
          approvedBy: "Ir. Gunawan Susilo",
          approvedRole: "Maintenance Supervisor",
          approvedAt: "19 Des 2026",
          nextDue: "18 Mar 2027",
          nextPic: "Budi Hartono",
          nextTask: "Inspeksi mechanical seal & alignment",
        },
        cmHistory: [],
        sparepart: { partNo: "SP-SEAL-32M", partName: "Mechanical Seal SiC 32mm", stock: 2, minStock: 1, unit: "set" },
        lifetime: { installedAt: "21 Agu 2024", replaceAt: "21 Agu 2028", usedPct: 51, hoursUsed: 16320, hoursMax: 32000 },
        cost: { preventiveIdr: 4600000, correctiveEstIdr: 26000000 },
      },
    ],
  },
  {
    id: "vessel",
    title: "Pressurized Vessel V-201",
    shortLabel: "Vessel",
    subtitle: "Vertical Separator Tank · 15 m³",
    area: "Process Area · Zone B",
    status: "GOOD",
    devices: [
      {
        id: "vsl-lt201",
        tag: "LT-201",
        name: "Guided Wave Radar Level",
        category: "INSTRUMENT",
        reading: "64.2 %",
        at: [0.0, 5.55, 0.0],
        floorAt: [0.0, 0.04, 0.0],
        status: "GOOD",
        pm: {
          lastDone: "08 Des 2026",
          lastPic: "Rizki Pratama",
          lastTask: "Echo curve verification & wipe probe",
          approvedBy: "Ir. Gunawan Susilo",
          approvedRole: "Maintenance Supervisor",
          approvedAt: "09 Des 2026",
          nextDue: "08 Jun 2027",
          nextPic: "Rizki Pratama",
          nextTask: "Firmware check & flange torque test",
        },
        cmHistory: [],
        sparepart: { partNo: "SP-GWR-MOD", partName: "Radar Electronics Module", stock: 1, minStock: 1, unit: "pcs" },
        lifetime: { installedAt: "01 Mar 2025", replaceAt: "01 Mar 2031", usedPct: 31, hoursUsed: 13600, hoursMax: 43800 },
        cost: { preventiveIdr: 2900000, correctiveEstIdr: 29500000 },
      },
      {
        id: "vsl-psv",
        tag: "MECH-PSV",
        name: "Pressure Safety Valve",
        category: "MECHANICAL",
        reading: "Set 12 bar",
        at: [1.35, 4.95, 0.0],
        floorAt: [1.35, 0.04, 0.0],
        status: "WARN",
        pm: {
          lastDone: "15 Jan 2026",
          lastPic: "Hendra Wijaya",
          lastTask: "Pop-test bench & reseating spring",
          approvedBy: "Bambang Eko",
          approvedRole: "Utility Manager",
          approvedAt: "16 Jan 2026",
          nextDue: "15 Jan 2027",
          nextPic: "Hendra Wijaya",
          nextTask: "Mandatory annual pop-test & sertifikasi",
        },
        cmHistory: [
          {
            date: "27 Jul 2026",
            issue: "Weeping minor pada flange seat saat tekanan 11.2 bar",
            action: "Lapping ulang disc seat & re-torque baut flange",
            pic: "Hendra Wijaya",
            downtimeHrs: 2.0,
            costIdr: 4200000,
          },
        ],
        sparepart: { partNo: "SP-PSV-LAP", partName: "Soft Seat & Spring Kit 2\"", stock: 1, minStock: 2, unit: "set" },
        lifetime: { installedAt: "15 Jan 2022", replaceAt: "15 Jan 2027", usedPct: 92, hoursUsed: 40300, hoursMax: 43800 },
        cost: { preventiveIdr: 5500000, correctiveEstIdr: 34000000 },
      },
      {
        id: "vsl-cv",
        tag: "MECH-CV201",
        name: "Outlet Control Valve",
        category: "MECHANICAL",
        reading: "48% Open",
        at: [2.75, 1.8, 0.2],
        floorAt: [2.75, 0.04, 0.2],
        status: "GOOD",
        pm: {
          lastDone: "22 Nov 2026",
          lastPic: "Agus Santoso",
          lastTask: "Stroke test & cek packing gland",
          approvedBy: "Ir. Gunawan Susilo",
          approvedRole: "Maintenance Supervisor",
          approvedAt: "23 Nov 2026",
          nextDue: "22 Mei 2027",
          nextPic: "Agus Santoso",
          nextTask: "Kalibrasi smart positioner 4-20mA",
        },
        cmHistory: [],
        sparepart: { partNo: "SP-PCK-PTFE", partName: "PTFE Stem Packing Kit", stock: 4, minStock: 2, unit: "set" },
        lifetime: { installedAt: "11 Sep 2023", replaceAt: "11 Sep 2028", usedPct: 62, hoursUsed: 24800, hoursMax: 40000 },
        cost: { preventiveIdr: 3800000, correctiveEstIdr: 22000000 },
      },
      {
        id: "vsl-pt202",
        tag: "PT-202",
        name: "Vessel Top Pressure Sensor",
        category: "SENSOR",
        reading: "6.4 bar",
        at: [-1.45, 3.85, 0.55],
        floorAt: [-1.45, 0.04, 0.55],
        status: "GOOD",
        pm: {
          lastDone: "29 Nov 2026",
          lastPic: "Andi Saputra",
          lastTask: "Cek kebocoran manifold & zeroing",
          approvedBy: "Ir. Gunawan Susilo",
          approvedRole: "Maintenance Supervisor",
          approvedAt: "30 Nov 2026",
          nextDue: "29 Mei 2027",
          nextPic: "Andi Saputra",
          nextTask: "Re-kalibrasi terhadap deadweight tester",
        },
        cmHistory: [],
        sparepart: { partNo: "SP-MNF-3W", partName: "3-Way Valve Manifold SS316", stock: 2, minStock: 1, unit: "pcs" },
        lifetime: { installedAt: "04 Apr 2024", replaceAt: "04 Apr 2029", usedPct: 49, hoursUsed: 18600, hoursMax: 38000 },
        cost: { preventiveIdr: 2100000, correctiveEstIdr: 14500000 },
      },
    ],
  },
  {
    id: "gc",
    title: "Gas Chromatograph GC-101",
    shortLabel: "Gas Chrom",
    subtitle: "Online Process Analyzer · TCD/FID",
    area: "Analyzer Shelter · Zone C",
    status: "GOOD",
    devices: [
      {
        id: "gc-fc101",
        tag: "FC-101",
        name: "Carrier Gas Mass Flow Ctrl",
        category: "INSTRUMENT",
        reading: "25.0 mL/m",
        at: [-3.4, 3.9, -0.4],
        floorAt: [-3.4, 0.04, -0.4],
        status: "GOOD",
        pm: {
          lastDone: "10 Des 2026",
          lastPic: "Fajar Nugroho",
          lastTask: "Leak test Helium line & flow check",
          approvedBy: "Dewi Lestari",
          approvedRole: "Analyzer Lead Engineer",
          approvedAt: "11 Des 2026",
          nextDue: "10 Mar 2027",
          nextPic: "Fajar Nugroho",
          nextTask: "Ganti filter purifier & cek regulator",
        },
        cmHistory: [],
        sparepart: { partNo: "SP-HE-PUR", partName: "Helium Moisture/O₂ Trap", stock: 3, minStock: 2, unit: "pcs" },
        lifetime: { installedAt: "18 Jun 2024", replaceAt: "18 Jun 2029", usedPct: 47, hoursUsed: 16800, hoursMax: 36000 },
        cost: { preventiveIdr: 4100000, correctiveEstIdr: 24000000 },
      },
      {
        id: "gc-oven",
        tag: "GC-101",
        name: "Capillary Column & Oven",
        category: "INSTRUMENT",
        reading: "85.0 °C",
        at: [0.0, 3.85, 0.0],
        floorAt: [0.0, 0.04, 0.0],
        status: "WARN",
        pm: {
          lastDone: "02 Des 2026",
          lastPic: "Fajar Nugroho",
          lastTask: "Auto-calibration dengan gas standar",
          approvedBy: "Dewi Lestari",
          approvedRole: "Analyzer Lead Engineer",
          approvedAt: "03 Des 2026",
          nextDue: "02 Feb 2027",
          nextPic: "Fajar Nugroho",
          nextTask: "Conditioning / ganti kolom kapiler",
        },
        cmHistory: [
          {
            date: "19 Sep 2026",
            issue: "Puncak retensi CO₂ & CH₄ tumpang tindih (retention shift)",
            action: "Bake-out kolom 220 °C selama 4 jam & trim ujung kolom 15 cm",
            pic: "Fajar Nugroho",
            downtimeHrs: 4.5,
            costIdr: 3600000,
          },
        ],
        sparepart: { partNo: "SP-COL-30M", partName: "Capillary Column 30m HP-5", stock: 1, minStock: 1, unit: "pcs" },
        lifetime: { installedAt: "01 Feb 2025", replaceAt: "01 Mar 2027", usedPct: 84, hoursUsed: 14700, hoursMax: 17500 },
        cost: { preventiveIdr: 9200000, correctiveEstIdr: 55000000 },
      },
      {
        id: "gc-val",
        tag: "MECH-V6P",
        name: "6-Port Rotary Injection Valve",
        category: "MECHANICAL",
        reading: "180k cycles",
        at: [-1.55, 2.25, 0.65],
        floorAt: [-1.55, 0.04, 0.65],
        status: "GOOD",
        pm: {
          lastDone: "20 Nov 2026",
          lastPic: "Dedi Kurniawan",
          lastTask: "Inspeksi rotor seal & aktuator udara",
          approvedBy: "Dewi Lestari",
          approvedRole: "Analyzer Lead Engineer",
          approvedAt: "21 Nov 2026",
          nextDue: "20 Feb 2027",
          nextPic: "Dedi Kurniawan",
          nextTask: "Rebuild rotor seal & torque fitting",
        },
        cmHistory: [],
        sparepart: { partNo: "SP-V6P-RTR", partName: "Vespel Rotor Seal 6-Port", stock: 2, minStock: 2, unit: "pcs" },
        lifetime: { installedAt: "12 Jul 2024", replaceAt: "12 Jul 2027", usedPct: 69, hoursUsed: 180000, hoursMax: 260000 },
        cost: { preventiveIdr: 3400000, correctiveEstIdr: 19500000 },
      },
      {
        id: "gc-det",
        tag: "AT-101",
        name: "TCD / FID Detector Cell",
        category: "SENSOR",
        reading: "142.8 mV",
        at: [2.85, 3.05, 0.0],
        floorAt: [2.85, 0.04, 0.0],
        status: "GOOD",
        pm: {
          lastDone: "02 Des 2026",
          lastPic: "Fajar Nugroho",
          lastTask: "Baseline noise test & cleaning jet",
          approvedBy: "Dewi Lestari",
          approvedRole: "Analyzer Lead Engineer",
          approvedAt: "03 Des 2026",
          nextDue: "02 Mar 2027",
          nextPic: "Fajar Nugroho",
          nextTask: "Filament resistance check",
        },
        cmHistory: [],
        sparepart: { partNo: "SP-TCD-FIL", partName: "Matched TCD Filament Pair", stock: 2, minStock: 1, unit: "set" },
        lifetime: { installedAt: "10 Sep 2024", replaceAt: "10 Sep 2028", usedPct: 55, hoursUsed: 19200, hoursMax: 35000 },
        cost: { preventiveIdr: 4800000, correctiveEstIdr: 31000000 },
      },
    ],
  },
  {
    id: "laser",
    title: "Barcode Laser Marker LM-300",
    shortLabel: "Laser",
    subtitle: "30W Fiber Laser · Inline Conveyor",
    area: "Packaging & Traceability · Line 2",
    status: "CRIT",
    devices: [
      {
        id: "lsr-head",
        tag: "LSR-301",
        name: "Galvo Fiber Laser Head",
        category: "INSTRUMENT",
        reading: "28.4 W",
        at: [0.0, 3.7, 0.0],
        floorAt: [0.0, 0.04, 0.0],
        status: "GOOD",
        pm: {
          lastDone: "26 Des 2026",
          lastPic: "Yoga Mahendra",
          lastTask: "Cleaning F-Theta lens & focal check",
          approvedBy: "Ir. Gunawan Susilo",
          approvedRole: "Maintenance Supervisor",
          approvedAt: "27 Des 2026",
          nextDue: "26 Jan 2027",
          nextPic: "Yoga Mahendra",
          nextTask: "Laser power meter verification",
        },
        cmHistory: [],
        sparepart: { partNo: "SP-LNS-F160", partName: "F-Theta Scan Lens 160mm", stock: 2, minStock: 1, unit: "pcs" },
        lifetime: { installedAt: "01 Mar 2024", replaceAt: "01 Mar 2030", usedPct: 38, hoursUsed: 22800, hoursMax: 60000 },
        cost: { preventiveIdr: 3600000, correctiveEstIdr: 48000000 },
      },
      {
        id: "lsr-cam",
        tag: "CAM-302",
        name: "Vision Code Grading Camera",
        category: "SENSOR",
        reading: "Grade A (98%)",
        at: [2.05, 2.95, 0.7],
        floorAt: [2.05, 0.04, 0.7],
        status: "GOOD",
        pm: {
          lastDone: "26 Des 2026",
          lastPic: "Yoga Mahendra",
          lastTask: "Calibration target card & ring-light",
          approvedBy: "Ir. Gunawan Susilo",
          approvedRole: "Maintenance Supervisor",
          approvedAt: "27 Des 2026",
          nextDue: "26 Feb 2027",
          nextPic: "Yoga Mahendra",
          nextTask: "Exposure tuning & focus lock check",
        },
        cmHistory: [],
        sparepart: { partNo: "SP-CAM-POE", partName: "Industrial Vision Cam 5MP", stock: 1, minStock: 1, unit: "pcs" },
        lifetime: { installedAt: "15 Agu 2024", replaceAt: "15 Agu 2029", usedPct: 44, hoursUsed: 15800, hoursMax: 36000 },
        cost: { preventiveIdr: 1900000, correctiveEstIdr: 16500000 },
      },
      {
        id: "lsr-conv",
        tag: "MECH-CVR",
        name: "Conveyor Belt & Stepper Drive",
        category: "MECHANICAL",
        reading: "18.2 m/min",
        at: [-2.4, 1.5, 0.65],
        floorAt: [-2.4, 0.04, 0.65],
        status: "CRIT",
        pm: {
          lastDone: "02 Okt 2026",
          lastPic: "Budi Hartono",
          lastTask: "Tensioning belt & cek encoder roller",
          approvedBy: "Bambang Eko",
          approvedRole: "Utility Manager",
          approvedAt: "03 Okt 2026",
          nextDue: "05 Jan 2027",
          nextPic: "Budi Hartono",
          nextTask: "Penggantian belt aus & bearing roller",
        },
        cmHistory: [
          {
            date: "18 Nov 2026",
            issue: "Belt slip menyebabkan barcode miring (reject naik 3.2%)",
            action: "Re-tensioning roller & pembersihan residu debu PU",
            pic: "Budi Hartono",
            downtimeHrs: 2.5,
            costIdr: 1900000,
          },
          {
            date: "04 Sep 2026",
            issue: "Bearing drive roller berisik (vibrasi tinggi)",
            action: "Ganti bearing 6204-2RS & pelumasan ulang",
            pic: "Budi Hartono",
            downtimeHrs: 1.8,
            costIdr: 1450000,
          },
        ],
        sparepart: { partNo: "SP-BLT-PU45", partName: "PU Timing Belt 4500mm", stock: 0, minStock: 1, unit: "pcs" },
        lifetime: { installedAt: "10 Jan 2024", replaceAt: "05 Jan 2027", usedPct: 97, hoursUsed: 23280, hoursMax: 24000 },
        cost: { preventiveIdr: 2800000, correctiveEstIdr: 21000000 },
      },
    ],
  },
  {
    id: "power",
    title: "Power Monitoring Panel PM-500",
    shortLabel: "Power",
    subtitle: "LV Main Switchgear · 380V / 1600A",
    area: "Electrical Substation · Room E1",
    status: "GOOD",
    devices: [
      {
        id: "pwr-pm",
        tag: "PM-501",
        name: "Digital Power Quality Meter",
        category: "INSTRUMENT",
        reading: "PF 0.96 · 412 kW",
        at: [-2.0, 3.25, 0.95],
        floorAt: [-2.0, 0.04, 0.95],
        status: "GOOD",
        pm: {
          lastDone: "15 Des 2026",
          lastPic: "Surya Hidayat",
          lastTask: "Audit harmonisa THD & Modbus polling",
          approvedBy: "Ir. Hendro Wibowo",
          approvedRole: "Electrical Manager",
          approvedAt: "16 Des 2026",
          nextDue: "15 Jun 2027",
          nextPic: "Surya Hidayat",
          nextTask: "Cek akurasi CT/PT ratio",
        },
        cmHistory: [],
        sparepart: { partNo: "SP-PM-5350", partName: "Power Meter Class 0.5S", stock: 1, minStock: 1, unit: "pcs" },
        lifetime: { installedAt: "05 Feb 2024", replaceAt: "05 Feb 2032", usedPct: 34, hoursUsed: 23800, hoursMax: 70000 },
        cost: { preventiveIdr: 2200000, correctiveEstIdr: 15500000 },
      },
      {
        id: "pwr-ir",
        tag: "TH-502",
        name: "IR Busbar Thermal Sensor",
        category: "SENSOR",
        reading: "46.3 °C",
        at: [0.0, 3.75, 0.78],
        floorAt: [0.0, 0.04, 0.78],
        status: "GOOD",
        pm: {
          lastDone: "19 Des 2026",
          lastPic: "Surya Hidayat",
          lastTask: "Thermography compare & cleaning lens",
          approvedBy: "Ir. Hendro Wibowo",
          approvedRole: "Electrical Manager",
          approvedAt: "20 Des 2026",
          nextDue: "19 Mar 2027",
          nextPic: "Surya Hidayat",
          nextTask: "Uji alarm over-temp 70°C",
        },
        cmHistory: [],
        sparepart: { partNo: "SP-IR-485", partName: "Wireless IR Busbar Sensor", stock: 4, minStock: 2, unit: "pcs" },
        lifetime: { installedAt: "11 Nov 2024", replaceAt: "11 Nov 2029", usedPct: 42, hoursUsed: 18400, hoursMax: 43800 },
        cost: { preventiveIdr: 1500000, correctiveEstIdr: 11000000 },
      },
      {
        id: "pwr-acb",
        tag: "MECH-ACB",
        name: "Air Circuit Breaker 1600A",
        category: "MECHANICAL",
        reading: "CLOSED · 640A",
        at: [2.05, 2.25, 0.9],
        floorAt: [2.05, 0.04, 0.9],
        status: "WARN",
        pm: {
          lastDone: "14 Jun 2026",
          lastPic: "Hendra Wijaya",
          lastTask: "Contact resistance test & greasing",
          approvedBy: "Ir. Hendro Wibowo",
          approvedRole: "Electrical Manager",
          approvedAt: "15 Jun 2026",
          nextDue: "14 Jan 2027",
          nextPic: "Hendra Wijaya",
          nextTask: "Rack-out inspection & arc chute clean",
        },
        cmHistory: [
          {
            date: "09 Agu 2026",
            issue: "Motor charging spring terlambat reset setelah uji beban",
            action: "Ganti limit switch auxiliary & pelumasan mekanisme",
            pic: "Hendra Wijaya",
            downtimeHrs: 1.2,
            costIdr: 3100000,
          },
        ],
        sparepart: { partNo: "SP-ACB-COIL", partName: "Shunt Trip & Closing Coil", stock: 1, minStock: 1, unit: "set" },
        lifetime: { installedAt: "20 Jan 2021", replaceAt: "20 Jan 2031", usedPct: 68, hoursUsed: 52000, hoursMax: 76000 },
        cost: { preventiveIdr: 6800000, correctiveEstIdr: 62000000 },
      },
    ],
  },
];

function generateSmartFallbackAnswer(question: string, machine: MachineSlide, d: DeviceTag): string {
  const q = question.toLowerCase();
  if (/pm|preventive|jadwal|pic|approve|atasan/.test(q)) {
    return `PM terakhir **${d.tag}** dilakukan pada **${d.pm.lastDone}** oleh **${d.pm.lastPic}** (${d.pm.lastTask}) dan sudah di-approve oleh **${d.pm.approvedBy}** (${d.pm.approvedRole}) pada ${d.pm.approvedAt}. Jadwal berikutnya: **${d.pm.nextDue}** (PIC: **${d.pm.nextPic}** — ${d.pm.nextTask}).`;
  }
  if (/cm|corrective|rusak|histori|history|gangguan|downtime/.test(q)) {
    if (d.cmHistory.length === 0) {
      return `Perangkat **${d.tag} (${d.name})** pada ${machine.title} **belum pernah mengalami Corrective Maintenance (CM)** sejak ${d.lifetime.installedAt}. Performa stabil.`;
    }
    const latest = d.cmHistory[0];
    return `Tercatat **${d.cmHistory.length}x riwayat CM** pada **${d.tag}**. Terakhir **${latest.date}**: "${latest.issue}". Tindakan: ${latest.action} oleh **${latest.pic}** (downtime ${latest.downtimeHrs} jam, biaya ${formatIdr(latest.costIdr)}).`;
  }
  if (/stok|stock|sparepart|part|beli|order|po/.test(q)) {
    const low = d.sparepart.stock <= d.sparepart.minStock;
    return `Sparepart **${d.sparepart.partNo}** (${d.sparepart.partName}) tersisa **${d.sparepart.stock} ${d.sparepart.unit}** (min. safety stock ${d.sparepart.minStock}). Status: **${d.sparepart.stock === 0 ? "HABIS — segera terbitkan PR/PO darurat" : low ? "MENIPIS — disarankan reorder minggu ini" : "AMAN"}**.`;
  }
  if (/umur|life|lifetime|ganti|replace|jam|aus/.test(q)) {
    const left = Math.max(0, 100 - d.lifetime.usedPct);
    return `**${d.tag}** beroperasi sejak **${d.lifetime.installedAt}** dengan pemakaian **${d.lifetime.hoursUsed.toLocaleString("id-ID")} / ${d.lifetime.hoursMax.toLocaleString("id-ID")} jam** (sisa umur **${left}%**). Estimasi penggantian: **${d.lifetime.replaceAt}**.`;
  }
  if (/biaya|cost|harga|budget|rp|hemat|roi/.test(q)) {
    const saving = d.cost.correctiveEstIdr - d.cost.preventiveIdr;
    return `Biaya **Preventive** untuk **${d.tag}**: **${formatIdr(d.cost.preventiveIdr)}** vs estimasi **Corrective**: **${formatIdr(d.cost.correctiveEstIdr)}**. Potensi penghematan dari PM rutin: **${formatIdr(saving)}** (rasio hemat ${((saving / d.cost.correctiveEstIdr) * 100).toFixed(0)}%).`;
  }
  if (/k3|safety|loto|sop|prosedur|izin/.test(q)) {
    return `**Rekomendasi K3 & SOP untuk ${d.tag} (${machine.title})**:\n- Wajib lakukan **LOTO (Lockout Tagout)** & zero energy verification sebelum membuka komponen.\n- Gunakan APD sesuai area (${machine.area}): safety helmet, gloves, ear protection, dan pastikan sistem depressurized & dingin.\n- Dokumentasikan hasil uji fungsi ke work order sebelum menyerahkan ke operasi.`;
  }
  if (/troubleshoot|diagnosa|cek|solusi|kenapa|penyebab|alarm|error|drift/.test(q)) {
    return `**Analisis Troubleshooting ${d.tag} (${d.name})**:\n- Status saat ini **${d.status}** pada pembacaan **${d.reading}** (sisa umur ${Math.max(0, 100 - d.lifetime.usedPct)}%).\n- Periksa koneksi elektrikal/terminal, kebocoran fisik/seal, serta validasi sinyal 4–20 mA / komunikasi PLC.\n- Jika nilai tetap abnormal setelah inspeksi awal, siapkan penggantian **${d.sparepart.partNo}** (stok saat ini: ${d.sparepart.stock} ${d.sparepart.unit}).`;
  }
  return `Terkait pertanyaan **"${question}"** pada konteks **${d.tag} (${d.name}) — ${machine.title}**:\n- Data internal saat ini menunjukkan status **${d.status}** (${d.reading}), sisa lifetime **${Math.max(0, 100 - d.lifetime.usedPct)}%**, dan stok **${d.sparepart.stock}/${d.sparepart.minStock} ${d.sparepart.unit}**.\n- Untuk informasi di luar data halaman ini (standar ISO/ASME, kalkulasi engineering, atau SOP spesifik), pastikan endpoint \`/api/chat\` aktif agar AI menjawab penuh secara dinamis.`;
}

const getSemanticTone = (text: string, dark: boolean): string => {
  const lower = text.toLowerCase();
  if (/🔴|\bcrit\b|\bkritis\b|\bhabis\b|\bsegera\b|\boverdue\b|\balarm\b|\bbreakdown\b/.test(lower)) {
    return dark ? "text-rose-400" : "text-rose-600";
  }
  if (/🟠|\bwarn\b|\bperlu perhatian\b|\bwaspada\b|\brendah\b|\bmenipis\b/.test(lower)) {
    return dark ? "text-amber-300" : "text-amber-600";
  }
  if (/🟢|\bnormal\b|\boptimal\b|\baman\b|\bok\b|\bbaik\b|\bcukup\b|\bstabil\b|\bapproved\b/.test(lower)) {
    return dark ? "text-emerald-400" : "text-emerald-700";
  }
  return "";
};

const aiInline = (text: string, dark: boolean) =>
  text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      const inner = part.slice(2, -2);
      return <strong key={i} className={`font-semibold ${getSemanticTone(inner, dark)}`}>{inner}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return <code key={i} className="font-mono px-1.5 py-0.5 rounded bg-slate-500/15 text-[0.9em]">{part.slice(1, -1)}</code>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });

const renderAiMarkdown = (src: string, dark: boolean) =>
  src.split("\n").map((raw, i) => {
    const line = raw.trim();
    if (!line) return null;
    if (/^[-*•]\s+/.test(line)) {
      const t = line.replace(/^[-*•]\s+/, "");
      return <p key={i} className={`pl-3 leading-relaxed ${getSemanticTone(t, dark)}`}>• {aiInline(t, dark)}</p>;
    }
    return <p key={i} className={`leading-relaxed ${getSemanticTone(line, dark)}`}>{aiInline(line, dark)}</p>;
  });

const makeConcreteTex = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#cfd5dc";
  g.fillRect(0, 0, 512, 512);
  const img = g.getImageData(0, 0, 512, 512);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 16;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = "rgba(0,0,0,0.09)";
  g.lineWidth = 3;
  g.strokeRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
};

function buildMachineMesh(
  id: MachineId,
  mats: Record<string, THREE.Material>
): { group: THREE.Group; spinParts: THREE.Object3D[] } {
  const group = new THREE.Group();
  const spinParts: THREE.Object3D[] = [];

  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const rbox = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, r = 0.04) =>
    add(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w * 0.2, h * 0.2, d * 0.2)), m, x, y, z);
  const cyl = (r: number, h: number, m: THREE.Material, x: number, y: number, z: number, seg = 32) =>
    add(new THREE.CylinderGeometry(r, r, h, seg), m, x, y, z);

  rbox(9.8, 0.24, 5.8, mats.concrete, 0, 0.12, 0, 0.04);
  rbox(9.92, 0.06, 5.92, mats.steelDark, 0, 0.24, 0, 0.02);

  if (id === "boiler") {
    const shell = cyl(1.38, 5.0, mats.tealPaint, 0, 2.08, 0, 40);
    shell.rotation.z = Math.PI / 2;
    [-2.5, 2.5].forEach((x) => {
      const cap = add(new THREE.SphereGeometry(1.38, 32, 20), mats.steelDark, x, 2.08, 0);
      cap.scale.set(0.32, 1, 1);
      const ring = cyl(1.45, 0.14, mats.steel, x, 2.08, 0, 36);
      ring.rotation.z = Math.PI / 2;
    });

    [-1.6, 1.6].forEach((x) => {
      rbox(0.55, 1.25, 2.45, mats.steelDark, x, 0.84, 0, 0.03);
      rbox(0.75, 0.12, 2.75, mats.steel, x, 0.29, 0, 0.02);
    });
    rbox(6.2, 0.18, 2.9, mats.steelDark, 0, 0.34, 0, 0.02);

    const brnBody = cyl(0.76, 1.35, mats.amber, -3.28, 1.98, 0, 28);
    brnBody.rotation.z = Math.PI / 2;
    const brnCone = cyl(0.56, 0.55, mats.steelDark, -4.05, 1.98, 0, 24);
    brnCone.rotation.z = Math.PI / 2;
    rbox(0.7, 0.85, 0.85, mats.steelDark, -3.28, 1.15, 0.55, 0.03);
    const fan = rbox(0.12, 0.72, 0.72, mats.steel, -4.34, 1.98, 0, 0.03);
    spinParts.push(fan);

    cyl(0.46, 3.6, mats.steel, 3.2, 2.65, 0, 32);
    cyl(0.62, 0.12, mats.steelDark, 3.2, 0.9, 0, 28);
    add(new THREE.ConeGeometry(0.62, 0.36, 28), mats.steelDark, 3.2, 4.65, 0);
    cyl(0.08, 0.55, mats.amber, 3.2, 3.9, 0.48, 16).rotation.x = Math.PI / 2;

    cyl(0.52, 0.78, mats.steel, -0.8, 3.5, 0, 24);
    cyl(0.62, 0.1, mats.steelDark, -0.8, 3.88, 0, 24);
    cyl(0.14, 0.34, mats.bluePaint, -0.8, 4.1, 0.2, 18);

    rbox(2.3, 0.18, 1.1, mats.steelDark, 0.8, 0.35, 2.05, 0.02);
    const motor = cyl(0.42, 1.05, mats.bluePaint, 1.35, 0.86, 2.05, 24);
    motor.rotation.z = Math.PI / 2;
    const pumpVol = cyl(0.36, 0.45, mats.steel, 0.28, 0.86, 2.05, 24);
    pumpVol.rotation.z = Math.PI / 2;
    cyl(0.09, 1.1, mats.steel, 0.28, 1.45, 1.75, 16);
    cyl(0.09, 0.75, mats.steel, 0.28, 1.98, 1.4, 16).rotation.x = Math.PI / 2;

    rbox(0.16, 1.1, 0.18, mats.steel, -1.65, 2.1, 1.42, 0.02);
    rbox(0.08, 0.78, 0.08, mats.glass, -1.65, 2.1, 1.5, 0.01);
    rbox(0.85, 1.45, 0.55, mats.cabinet, -2.5, 1.0, 2.05, 0.04);
    rbox(0.48, 0.32, 0.06, mats.screen, -2.5, 1.38, 2.34, 0.01);

    [-3.5, 0, 3.5].forEach((x) => cyl(0.04, 1.05, mats.safetyYellow, x, 0.76, -2.5, 12));
    cyl(0.04, 7.1, mats.safetyYellow, 0, 1.26, -2.5, 12).rotation.z = Math.PI / 2;
    cyl(0.04, 7.1, mats.safetyYellow, 0, 0.76, -2.5, 12).rotation.z = Math.PI / 2;
  }

  if (id === "vessel") {
    cyl(1.22, 1.0, mats.steelDark, 0, 0.72, 0, 36);
    cyl(1.42, 0.12, mats.steelDark, 0, 0.28, 0, 36);

    cyl(1.38, 3.5, mats.cabinet, 0, 2.7, 0, 44);
    const topHead = add(new THREE.SphereGeometry(1.38, 36, 20), mats.cabinet, 0, 4.45, 0);
    topHead.scale.set(1, 0.48, 1);
    const botHead = add(new THREE.SphereGeometry(1.38, 36, 20), mats.cabinet, 0, 0.95, 0);
    botHead.scale.set(1, 0.42, 1);

    [1.65, 2.75, 3.85].forEach((y) => {
      cyl(1.44, 0.09, mats.steel, 0, y, 0, 40);
    });

    cyl(0.46, 0.28, mats.steelDark, 0, 2.15, 1.38, 28).rotation.x = Math.PI / 2;
    cyl(0.52, 0.08, mats.steel, 0, 2.15, 1.54, 28).rotation.x = Math.PI / 2;

    cyl(0.22, 0.75, mats.steel, 0, 5.2, 0, 22);
    rbox(0.32, 0.32, 0.24, mats.bluePaint, 0, 5.65, 0, 0.04);

    cyl(0.16, 0.65, mats.steel, 1.35, 4.6, 0, 18);
    cyl(0.22, 0.58, mats.amber, 1.35, 5.08, 0, 18);

    cyl(0.12, 0.55, mats.steel, -1.45, 3.7, 0.55, 16).rotation.z = Math.PI / 2;
    cyl(0.14, 0.26, mats.bluePaint, -1.72, 3.88, 0.55, 16);

    cyl(0.16, 2.6, mats.steel, 2.0, 1.55, 0.2, 20).rotation.z = Math.PI / 2;
    rbox(0.58, 0.55, 0.58, mats.tealPaint, 2.75, 1.55, 0.2, 0.05);
    cyl(0.08, 0.55, mats.steel, 2.75, 2.05, 0.2, 16);
    cyl(0.32, 0.24, mats.amber, 2.75, 2.38, 0.2, 22);

    [-0.22, 0.22].forEach((z) => rbox(0.06, 4.2, 0.06, mats.safetyYellow, -1.62, 2.35, z, 0.01));
    for (let y = 0.7; y <= 4.3; y += 0.45) {
      rbox(0.05, 0.05, 0.48, mats.safetyYellow, -1.62, y, 0, 0.01);
    }

    cyl(0.08, 2.1, mats.steel, 1.15, 2.7, 1.0, 16);
    cyl(0.05, 1.8, mats.glass, 1.15, 2.7, 1.08, 14);
  }

  if (id === "gc") {
    cyl(0.42, 2.7, mats.purple, -3.4, 1.62, -0.4, 28);
    add(new THREE.SphereGeometry(0.42, 24, 16), mats.purple, -3.4, 2.97, -0.4);
    cyl(0.12, 0.35, mats.steel, -3.4, 3.45, -0.4, 18);
    rbox(1.15, 0.14, 1.15, mats.steelDark, -3.4, 0.31, -0.4, 0.02);
    rbox(1.05, 0.06, 1.05, mats.safetyYellow, -3.4, 1.9, -0.4, 0.02);

    rbox(3.3, 0.28, 2.2, mats.steelDark, 0, 0.38, 0, 0.02);
    rbox(3.15, 3.1, 2.0, mats.cabinet, 0, 2.05, 0, 0.06);
    rbox(2.3, 1.75, 0.1, mats.steelDark, 0, 1.85, 1.0, 0.03);
    rbox(2.05, 1.5, 0.06, mats.ovenGlow, 0, 1.85, 1.04, 0.02);

    const coil = add(new THREE.TorusGeometry(0.56, 0.055, 12, 42), mats.amber, 0, 1.85, 1.09);
    spinParts.push(coil);

    rbox(2.8, 0.72, 0.12, mats.steelDark, 0, 3.12, 1.02, 0.03);
    rbox(1.3, 0.5, 0.06, mats.screen, -0.55, 3.12, 1.09, 0.01);

    rbox(0.52, 0.72, 0.52, mats.steel, -1.62, 2.25, 0.65, 0.04);
    cyl(0.24, 0.16, mats.amber, -1.62, 2.25, 0.96, 20).rotation.x = Math.PI / 2;

    rbox(1.45, 2.35, 1.5, mats.cabinet, 2.85, 1.48, 0, 0.05);
    rbox(1.15, 0.65, 0.08, mats.steelDark, 2.85, 2.15, 0.76, 0.02);
    cyl(0.24, 0.62, mats.steel, 2.85, 2.95, 0, 22);
    cyl(0.04, 2.4, mats.steel, -2.2, 3.45, -0.15, 12).rotation.z = Math.PI / 2;
    cyl(0.04, 1.6, mats.steel, 1.9, 2.8, 0.0, 12).rotation.z = Math.PI / 2;
  }

  if (id === "laser") {
    rbox(8.1, 0.34, 0.16, mats.steelDark, 0, 1.28, 0.92, 0.02);
    rbox(8.1, 0.34, 0.16, mats.steelDark, 0, 1.28, -0.92, 0.02);
    rbox(8.0, 0.12, 1.66, mats.belt, 0, 1.44, 0, 0.02);

    [-4.0, 4.0].forEach((x) => {
      cyl(0.16, 1.72, mats.steel, x, 1.38, 0, 24).rotation.x = Math.PI / 2;
    });

    [-3.2, -1.1, 1.1, 3.2].forEach((x) => {
      [-0.78, 0.78].forEach((z) => {
        rbox(0.2, 1.05, 0.2, mats.steelDark, x, 0.76, z, 0.02);
        cyl(0.16, 0.06, mats.steel, x, 0.27, z, 16);
      });
    });

    cyl(0.28, 0.72, mats.bluePaint, -3.15, 1.05, 1.28, 22).rotation.x = Math.PI / 2;

    rbox(0.45, 3.15, 2.15, mats.cabinet, 0, 2.55, -1.15, 0.05);
    rbox(1.5, 0.88, 1.55, mats.tealPaint, 0, 3.45, 0, 0.05);
    cyl(0.28, 0.36, mats.steelDark, 0, 2.86, 0, 24);
    rbox(2.1, 1.15, 1.75, mats.safetyGlass, 0, 2.08, 0, 0.04);

    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 1.22, 16),
      new THREE.MeshBasicMaterial({ color: "#22d3ee", transparent: true, opacity: 0.5 })
    );
    beam.position.set(0, 2.15, 0);
    beam.rotation.x = Math.PI;
    group.add(beam);

    rbox(0.12, 1.55, 0.12, mats.steel, 2.05, 2.15, 0.85, 0.02);
    rbox(0.68, 0.48, 0.52, mats.bluePaint, 2.05, 2.85, 0.7, 0.04);
    cyl(0.16, 0.18, mats.steelDark, 2.05, 2.55, 0.7, 18);

    const carton = rbox(0.92, 0.46, 0.82, mats.amber, -1.5, 1.73, 0, 0.03);
    spinParts.push(carton);
  }

  if (id === "power") {
    rbox(6.8, 0.32, 1.95, mats.steelDark, 0, 0.4, 0, 0.02);

    [-2.05, 0.0, 2.05].forEach((x, idx) => {
      rbox(1.96, 3.65, 1.58, mats.cabinet, x, 2.38, 0, 0.04);
      rbox(1.82, 3.45, 0.06, mats.cabinet, x, 2.38, 0.8, 0.02);
      rbox(1.86, 0.24, 0.08, idx === 2 ? mats.amber : mats.tealPaint, x, 4.02, 0.81, 0.02);
      rbox(0.08, 0.42, 0.08, mats.steelDark, x + 0.72, 2.15, 0.85, 0.02);
      for (let i = 0; i < 4; i++) {
        rbox(1.15, 0.05, 0.05, mats.steelDark, x, 0.95 + i * 0.14, 0.84, 0.01);
      }
      ["#ef4444", "#eab308", "#22c55e"].forEach((col, li) => {
        const lamp = new THREE.Mesh(
          new THREE.SphereGeometry(0.065, 12, 12),
          new THREE.MeshBasicMaterial({ color: col })
        );
        lamp.position.set(x - 0.55 + li * 0.22, 3.68, 0.85);
        group.add(lamp);
      });
    });

    rbox(6.5, 0.45, 0.85, mats.steel, 0, 4.44, -0.1, 0.03);
    rbox(0.92, 0.64, 0.08, mats.screen, -2.05, 3.05, 0.85, 0.02);
    rbox(0.68, 0.42, 0.12, mats.bluePaint, 0.0, 3.05, 0.85, 0.03);
    rbox(1.12, 1.25, 0.16, mats.steelDark, 2.05, 2.15, 0.86, 0.03);
    rbox(0.62, 0.14, 0.14, mats.amber, 2.05, 2.15, 0.98, 0.02);
  }

  return { group, spinParts };
}

function DeviceAiBody({
  device,
  machine,
  dark,
  aiLoading,
  aiReply,
  aiError,
  onRetry,
  chatHistory,
  chatLoading,
  onAskFollowUp,
  compact,
}: {
  device: DeviceTag;
  machine: MachineSlide;
  dark: boolean;
  aiLoading: boolean;
  aiReply: string;
  aiError: string;
  onRetry: () => void;
  chatHistory: ChatMessage[];
  chatLoading: boolean;
  onAskFollowUp: (q: string) => void;
  compact?: boolean;
}) {
  const [question, setQuestion] = useState("");
  const stockLow = device.sparepart.stock <= device.sparepart.minStock;
  const lifeLeft = Math.max(0, 100 - device.lifetime.usedPct);
  const costData = useMemo(
    () => [
      { name: "Preventive", value: +(device.cost.preventiveIdr / 1_000_000).toFixed(2), color: "#0d9488" },
      { name: "Est. Corrective", value: +(device.cost.correctiveEstIdr / 1_000_000).toFixed(2), color: "#f43f5e" },
    ],
    [device.cost]
  );

  const badgeClass =
    device.status === "CRIT"
      ? "bg-rose-50 border-rose-200 text-rose-700"
      : device.status === "WARN"
      ? "bg-amber-50 border-amber-200 text-amber-700"
      : "bg-emerald-50 border-emerald-300 text-emerald-700";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || chatLoading) return;
    onAskFollowUp(trimmed);
    setQuestion("");
  };

  return (
    <div className={compact ? "space-y-3 text-[12px] leading-relaxed font-sans" : "grid grid-cols-1 lg:grid-cols-12 gap-5 text-[13px] leading-relaxed font-sans"}>
      <div className={compact ? "space-y-2.5" : "lg:col-span-7 space-y-4"}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold text-sm leading-snug">{device.name}</p>
            <p className="opacity-70 text-[11px] font-mono mt-0.5 break-words">
              {machine.title} · {device.category} · {device.reading}
            </p>
          </div>
          <span className={`px-2 py-0.5 text-[10px] font-mono font-semibold border rounded shrink-0 ${badgeClass}`}>
            {device.status}
          </span>
        </div>

        <div className={`rounded-lg border p-3 space-y-2 ${dark ? "bg-slate-950/60 border-cyan-400/20" : "bg-white/95 border-slate-200"}`}>
          <p className={`text-[10px] font-mono font-semibold uppercase tracking-wider ${dark ? "text-cyan-300" : "text-teal-700"}`}>
            a. Preventive Maintenance (PM)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-0.5">
              <p className="text-[10px] font-mono opacity-60">TERAKHIR DILAKUKAN</p>
              <p className="font-semibold">{device.pm.lastDone} · {device.pm.lastPic}</p>
              <p className="opacity-85 text-[11.5px]">{device.pm.lastTask}</p>
              <div className={`mt-1.5 inline-flex flex-wrap items-center gap-1 px-2 py-0.5 rounded border text-[10px] ${dark ? "bg-emerald-950/60 border-emerald-500/40 text-emerald-300" : "bg-emerald-50 border-emerald-300 text-emerald-700"}`}>
                <span className="font-semibold font-mono">✓ APPROVED</span>
                <span>· {device.pm.approvedBy} ({device.pm.approvedRole}) · {device.pm.approvedAt}</span>
              </div>
            </div>
            <div className="space-y-0.5 pt-1 sm:pt-0 border-t sm:border-t-0 border-slate-200/60">
              <p className="text-[10px] font-mono opacity-60">JADWAL BERIKUTNYA</p>
              <p className={`font-semibold ${dark ? "text-amber-300" : "text-amber-700"}`}>{device.pm.nextDue} · {device.pm.nextPic}</p>
              <p className="opacity-85 text-[11.5px]">{device.pm.nextTask}</p>
            </div>
          </div>
        </div>

        <div className={`rounded-lg border p-3 space-y-2 ${dark ? "bg-slate-950/60 border-cyan-400/20" : "bg-white/95 border-slate-200"}`}>
          <div className="flex items-center justify-between gap-2">
            <p className={`text-[10px] font-mono font-semibold uppercase tracking-wider ${dark ? "text-cyan-300" : "text-teal-700"}`}>
              b. Corrective Maintenance (CM)
            </p>
            <span className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border shrink-0 ${
              device.cmHistory.length > 0
                ? "bg-amber-50 border-amber-200 text-amber-700"
                : "bg-emerald-50 border-emerald-300 text-emerald-700"
            }`}>
              {device.cmHistory.length > 0 ? `${device.cmHistory.length} Riwayat` : "0 Riwayat"}
            </span>
          </div>
          {device.cmHistory.length === 0 ? (
            <p className={`text-[11.5px] opacity-85 ${dark ? "text-emerald-300" : "text-emerald-700"}`}>
              Belum pernah dilakukan Corrective Maintenance sejak pemasangan ({device.lifetime.installedAt}).
            </p>
          ) : (
            <div className="space-y-2">
              {device.cmHistory.map((cm, idx) => (
                <div key={`${cm.date}-${idx}`} className={`rounded-md border p-2.5 text-[11.5px] ${dark ? "bg-slate-900/70 border-amber-400/25" : "bg-amber-50/60 border-amber-200"}`}>
                  <div className="flex flex-wrap justify-between gap-1 font-semibold">
                    <span>{cm.date} · {cm.pic}</span>
                    <span className={`font-mono ${dark ? "text-rose-400" : "text-rose-600"}`}>
                      DT {cm.downtimeHrs}j · {formatIdr(cm.costIdr)}
                    </span>
                  </div>
                  <p className="mt-1"><span className="opacity-65">Masalah:</span> {cm.issue}</p>
                  <p className="opacity-90"><span className="opacity-65">Tindakan:</span> {cm.action}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`rounded-lg border p-3 ${dark ? "bg-slate-950/60 border-cyan-400/20" : "bg-white/95 border-slate-200"}`}>
          <div className="flex items-center justify-between gap-2 mb-1">
            <p className={`text-[10px] font-mono font-semibold uppercase tracking-wider ${dark ? "text-cyan-300" : "text-teal-700"}`}>
              c. Sparepart Stock
            </p>
            <span className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border shrink-0 ${stockLow ? "bg-rose-50 border-rose-200 text-rose-700" : "bg-emerald-50 border-emerald-300 text-emerald-700"}`}>
              {device.sparepart.stock === 0 ? "HABIS" : stockLow ? "MENIPIS" : "AMAN"}
            </span>
          </div>
          <p className="font-semibold text-[12px]"><span className="font-mono">{device.sparepart.partNo}</span> — {device.sparepart.partName}</p>
          <p className="opacity-85 mt-0.5 text-[11.5px]">
            Tersedia: <span className="font-mono font-semibold">{device.sparepart.stock} {device.sparepart.unit}</span> (Min: <span className="font-mono">{device.sparepart.minStock} {device.sparepart.unit}</span>)
          </p>
        </div>

        <div className={`rounded-lg border p-3 space-y-2 ${dark ? "bg-slate-950/60 border-cyan-400/20" : "bg-white/95 border-slate-200"}`}>
          <div className="flex items-center justify-between">
            <p className={`text-[10px] font-mono font-semibold uppercase tracking-wider ${dark ? "text-cyan-300" : "text-teal-700"}`}>
              d. Lifetime Monitoring
            </p>
            <span className="font-mono font-semibold tabular-nums">Sisa {lifeLeft}%</span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
            <div
              className={`h-full transition-all ${
                device.lifetime.usedPct >= 85
                  ? "bg-rose-500"
                  : device.lifetime.usedPct >= 70
                  ? "bg-amber-500"
                  : "bg-teal-600"
              }`}
              style={{ width: `${device.lifetime.usedPct}%` }}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 text-[11px] opacity-85">
            <span>Pasang: <strong className="font-mono">{device.lifetime.installedAt}</strong></span>
            <span>Pakai: <strong className="font-mono">{device.lifetime.hoursUsed.toLocaleString("id-ID")} / {device.lifetime.hoursMax.toLocaleString("id-ID")} j</strong></span>
            <span>Est. Ganti: <strong className="font-mono">{device.lifetime.replaceAt}</strong></span>
          </div>
        </div>

        <div className={`rounded-lg border p-3 ${dark ? "bg-slate-950/60 border-cyan-400/20" : "bg-white/95 border-slate-200"}`}>
          <p className={`text-[10px] font-mono font-semibold uppercase tracking-wider mb-1.5 ${dark ? "text-cyan-300" : "text-teal-700"}`}>
            e. Maintenance Cost (Juta Rp)
          </p>
          <div className="flex flex-wrap justify-between gap-2 mb-2 text-[11.5px]">
            <span>PM: <strong className={`font-mono ${dark ? "text-emerald-400" : "text-emerald-700"}`}>{formatIdr(device.cost.preventiveIdr)}</strong></span>
            <span>Est. CM: <strong className={`font-mono ${dark ? "text-rose-400" : "text-rose-600"}`}>{formatIdr(device.cost.correctiveEstIdr)}</strong></span>
          </div>
          <div className={compact ? "w-full h-[84px]" : "w-full h-[140px]"}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={costData} layout="vertical" margin={{ top: 2, right: 12, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={dark ? "#164e63" : "#cbd5e1"} horizontal={false} />
                <XAxis type="number" stroke={dark ? "#67e8f9" : "#64748b"} fontSize={10} fontFamily="JetBrains Mono, monospace" />
                <YAxis type="category" dataKey="name" width={86} stroke={dark ? "#67e8f9" : "#475569"} fontSize={10} fontFamily="Inter, sans-serif" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: dark ? "#050c18" : "#ffffff",
                    borderColor: dark ? "#155e75" : "#cbd5e1",
                    color: dark ? "#cffafe" : "#0f172a",
                    borderRadius: "6px",
                    fontSize: "11px",
                    fontFamily: "JetBrains Mono, monospace",
                  }}
                  formatter={(v) => [`Rp ${v ?? 0} jt`, "Biaya"]}
                />
                <Bar dataKey="value" radius={[0, 3, 3, 0]} maxBarSize={20} isAnimationActive={false}>
                  {costData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className={compact ? `border-t pt-3 space-y-3 ${dark ? "border-cyan-400/25" : "border-slate-200"}` : `lg:col-span-5 border-t lg:border-t-0 lg:border-l pt-3 lg:pt-0 lg:pl-5 flex flex-col gap-3.5 ${dark ? "border-cyan-400/25" : "border-slate-200"}`}>
        <div className="space-y-2 font-sans">
          <p className={`text-[10px] font-mono font-semibold uppercase tracking-wider ${dark ? "text-cyan-300" : "text-teal-700"}`}>
            Ringkasan & Rekomendasi AI · {device.tag}
          </p>
          {aiLoading && (
            <div className="space-y-1.5 animate-pulse" aria-live="polite">
              <div className={`h-2.5 rounded w-3/4 ${dark ? "bg-cyan-400/20" : "bg-teal-600/20"}`} />
              <div className={`h-2.5 rounded w-full ${dark ? "bg-cyan-400/20" : "bg-teal-600/20"}`} />
              <div className={`h-2.5 rounded w-4/5 ${dark ? "bg-cyan-400/20" : "bg-teal-600/20"}`} />
              <p className="text-[11px] opacity-70">Menyusun analisis {device.tag}...</p>
            </div>
          )}
          {!aiLoading && aiError && (
            <div className="space-y-2">
              <p className={dark ? "text-rose-400 font-semibold text-[12px]" : "text-rose-600 font-semibold text-[12px]"}>{aiError}</p>
              <button
                type="button"
                onClick={onRetry}
                className={`border rounded-md px-3 py-1.5 text-[11px] font-semibold ${
                  dark ? "border-cyan-400/40 text-cyan-200" : "border-teal-600/40 text-teal-800"
                }`}
              >
                Coba lagi
              </button>
            </div>
          )}
          {!aiLoading && !aiError && aiReply && (
            <div className="space-y-1.5 text-[12px]">{renderAiMarkdown(aiReply, dark)}</div>
          )}
        </div>

        <div className={`mt-auto rounded-lg border p-3 space-y-2.5 font-sans ${dark ? "bg-slate-950/70 border-cyan-400/30" : "bg-slate-50 border-slate-200"}`}>
          <p className={`text-[10px] font-mono font-semibold uppercase tracking-wider ${dark ? "text-cyan-300" : "text-teal-700"}`}>
            Tanya Lanjutan · AI Assistant
          </p>

          {chatHistory.length > 0 && (
            <div className="space-y-2 max-h-[200px] overflow-y-auto pr-1">
              {chatHistory.map((msg, idx) => (
                <div
                  key={idx}
                  className={`rounded-md px-2.5 py-2 text-[12px] border leading-relaxed ${
                    msg.role === "user"
                      ? dark
                        ? "bg-cyan-950/60 border-cyan-500/30 text-cyan-100 ml-4"
                        : "bg-teal-50 border-teal-200 text-teal-900 ml-4"
                      : dark
                      ? "bg-slate-900/90 border-slate-700 text-slate-200 mr-2"
                      : "bg-white border-slate-200 text-slate-800 mr-2"
                  }`}
                >
                  <p className="text-[9px] font-mono opacity-60 mb-1">
                    {msg.role === "user" ? "Anda" : msg.source === "live-ai" ? "AI · Live" : "AI · Local"} · {msg.time}
                  </p>
                  {msg.role === "ai" ? <div className="space-y-1">{renderAiMarkdown(msg.text, dark)}</div> : <p>{msg.text}</p>}
                </div>
              ))}
              {chatLoading && (
                <p className="text-[11px] opacity-70 animate-pulse pl-1">AI sedang berpikir...</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {["Cek approval PM?", "Ada riwayat CM?", "Tips troubleshooting?", "Prosedur K3 & LOTO?"].map((hint) => (
              <button
                key={hint}
                type="button"
                disabled={chatLoading}
                onClick={() => onAskFollowUp(hint)}
                className={`px-2.5 py-1 rounded-full border text-[11px] transition-colors disabled:opacity-50 ${
                  dark
                    ? "border-cyan-400/30 text-cyan-200 hover:bg-cyan-400/15"
                    : "border-teal-600/30 bg-white text-teal-800 hover:bg-teal-50"
                }`}
              >
                {hint}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex gap-1.5">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={`Tanya tentang ${device.tag}...`}
              className={`flex-1 min-w-0 px-3 py-2 rounded-md border text-[12px] font-sans outline-none ${
                dark
                  ? "bg-slate-900 border-cyan-400/40 text-slate-100 placeholder:text-slate-400 focus:border-cyan-300"
                  : "bg-white border-slate-300 text-slate-800 placeholder:text-slate-400 focus:border-teal-600"
              }`}
            />
            <button
              type="submit"
              disabled={chatLoading}
              className={`px-3.5 py-2 rounded-md text-[11px] font-mono font-semibold uppercase border shrink-0 disabled:opacity-50 ${
                dark
                  ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-100 hover:bg-cyan-500/30"
                  : "bg-teal-700 border-teal-700 text-white hover:bg-teal-800"
              }`}
            >
              {chatLoading ? "..." : "Kirim"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

function MachineOverview3D({
  machine,
  dark,
  running,
  selectedDevice,
  expanded,
  onSelectDevice,
  onToggleExpand,
  onCloseAr,
  aiLoading,
  aiReply,
  aiError,
  onRetryAi,
  chatHistory,
  chatLoading,
  onAskFollowUp,
  slideDir,
  onPrev,
  onNext,
  slideIdx,
  totalSlides,
  onJumpSlide,
  onToggleRunning,
  onToggleTheme,
}: {
  machine: MachineSlide;
  dark: boolean;
  running: boolean;
  selectedDevice: DeviceTag | null;
  expanded: boolean;
  onSelectDevice: (d: DeviceTag) => void;
  onToggleExpand: () => void;
  onCloseAr: () => void;
  aiLoading: boolean;
  aiReply: string;
  aiError: string;
  onRetryAi: () => void;
  chatHistory: ChatMessage[];
  chatLoading: boolean;
  onAskFollowUp: (q: string) => void;
  slideDir: "next" | "prev";
  onPrev: () => void;
  onNext: () => void;
  slideIdx: number;
  totalSlides: number;
  onJumpSlide: (idx: number) => void;
  onToggleRunning: () => void;
  onToggleTheme: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const tagRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const arCardRef = useRef<HTMLDivElement>(null);
  const arLineRef = useRef<SVGLineElement>(null);
  const arDotRef = useRef<SVGCircleElement>(null);
  const resetRef = useRef<() => void>(() => {});
  const [listOpen, setListOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const live = useRef({ machine, dark, running, selectedDevice, expanded, isMobile });
  live.current = { machine, dark, running, selectedDevice, expanded, isMobile };

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => {
      const mobile = mq.matches;
      setIsMobile(mobile);
      setListOpen(!mobile);
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (selectedDevice && isMobile) {
      setListOpen(false);
      setGuideOpen(false);
    }
  }, [selectedDevice, isMobile]);

  const instrumentList = useMemo(
    () => machine.devices.filter((d) => d.category === "INSTRUMENT" || d.category === "SENSOR"),
    [machine.devices]
  );
  const mechanicalList = useMemo(
    () => machine.devices.filter((d) => d.category === "MECHANICAL"),
    [machine.devices]
  );
  const alertCount = useMemo(
    () => machine.devices.filter((d) => d.status !== "GOOD").length,
    [machine.devices]
  );

  useEffect(() => {
    const host = hostRef.current!;
    const scene = new THREE.Scene();
    const bg = new THREE.Color(dark ? "#07101f" : "#e2e8f0");
    scene.background = bg;
    const fog = new THREE.Fog(bg.getHex(), 28, 78);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 180);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envTex = pmrem.fromScene(room, 0.04).texture;
    (room as unknown as { dispose?: () => void }).dispose?.();
    pmrem.dispose();
    scene.environment = envTex;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2.05;
    controls.minDistance = 6.2;
    controls.maxDistance = 38;

    const fitCamera = () => {
      const w = host.clientWidth || 1000;
      const h = host.clientHeight || 600;
      const aspect = w / h;
      const dist = aspect < 0.72 ? 21.5 : aspect < 0.95 ? 18.8 : aspect < 1.25 ? 15.8 : 13.6;
      const targetX = aspect < 1.1 ? 0 : 0.6;
      const targetY = aspect < 0.85 ? 1.65 : 2.0;
      camera.position.set(aspect < 0.85 ? 3.2 : 5.0, aspect < 0.85 ? 6.6 : 6.0, dist);
      controls.target.set(targetX, targetY, 0);
      controls.update();
    };
    resetRef.current = fitCamera;

    const hemi = new THREE.HemisphereLight("#f8fafc", "#475569", 1.15);
    const sun = new THREE.DirectionalLight("#fff7ea", 2.2);
    sun.position.set(10, 18, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 });
    const fill = new THREE.DirectionalLight("#93c5fd", 0.55);
    fill.position.set(-10, 8, -8);
    scene.add(hemi, sun, fill);

    const floorTex = makeConcreteTex();
    const floorMat = new THREE.MeshStandardMaterial({ color: "#c7cfd8", roughness: 0.9, metalness: 0, map: floorTex });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(48, 48, "#22d3ee", "#0e4a66");
    grid.position.y = 0.01;
    (grid.material as THREE.LineBasicMaterial).transparent = true;
    (grid.material as THREE.LineBasicMaterial).opacity = 0.22;
    scene.add(grid);

    const mats: Record<string, THREE.Material> = {
      concrete: new THREE.MeshStandardMaterial({ color: "#94a3b8", roughness: 0.92, metalness: 0.05 }),
      steel: new THREE.MeshStandardMaterial({ color: "#a1aab5", roughness: 0.24, metalness: 0.88 }),
      steelDark: new THREE.MeshStandardMaterial({ color: "#334155", roughness: 0.38, metalness: 0.78 }),
      cabinet: new THREE.MeshPhysicalMaterial({ color: "#e2e8f0", roughness: 0.32, metalness: 0.2, clearcoat: 0.5 }),
      tealPaint: new THREE.MeshPhysicalMaterial({ color: "#0f766e", roughness: 0.32, metalness: 0.25, clearcoat: 0.55 }),
      bluePaint: new THREE.MeshPhysicalMaterial({ color: "#0284c7", roughness: 0.32, metalness: 0.28, clearcoat: 0.5 }),
      amber: new THREE.MeshPhysicalMaterial({ color: "#d97706", roughness: 0.3, metalness: 0.45, clearcoat: 0.4 }),
      purple: new THREE.MeshPhysicalMaterial({ color: "#7c3aed", roughness: 0.3, metalness: 0.3, clearcoat: 0.4 }),
      safetyYellow: new THREE.MeshStandardMaterial({ color: "#eab308", roughness: 0.36, metalness: 0.2 }),
      belt: new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.88, metalness: 0.08 }),
      screen: new THREE.MeshBasicMaterial({ color: "#0d9488" }),
      glass: new THREE.MeshPhysicalMaterial({ color: "#bae6fd", transparent: true, opacity: 0.45, roughness: 0.1, transmission: 0.4 }),
      safetyGlass: new THREE.MeshPhysicalMaterial({ color: "#fb923c", transparent: true, opacity: 0.28, roughness: 0.15 }),
      ovenGlow: new THREE.MeshStandardMaterial({ color: "#7c2d12", emissive: "#f97316", emissiveIntensity: 0.55 }),
    };

    const { group: machineGroup, spinParts } = buildMachineMesh(machine.id, mats);
    scene.add(machineGroup);

    const arGroup = new THREE.Group();
    arGroup.visible = false;
    scene.add(arGroup);

    const arScanRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.12, 42),
      new THREE.MeshBasicMaterial({ color: "#22d3ee", transparent: true, opacity: 0.8, side: THREE.DoubleSide })
    );
    arScanRing.rotation.x = -Math.PI / 2;
    arGroup.add(arScanRing);

    const arBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 1, 10),
      new THREE.MeshBasicMaterial({ color: "#22d3ee", transparent: true, opacity: 0.38, depthWrite: false })
    );
    arGroup.add(arBeam);

    const arOrb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshBasicMaterial({ color: "#22d3ee", wireframe: true })
    );
    arGroup.add(arOrb);

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();
    fitCamera();

    const clock = new THREE.Clock();
    const tmpV = new THREE.Vector3();
    let t = 0;

    renderer.setAnimationLoop(() => {
      const { dark: isDark, running: on, selectedDevice: sel, expanded: exp, isMobile: mob } = live.current;
      const dt = Math.min(clock.getDelta(), 0.05);
      if (on) t += dt;

      const hex = isDark ? "#07101f" : "#e2e8f0";
      bg.set(hex);
      fog.color.set(hex);
      floorMat.color.set(isDark ? "#131d30" : "#c7cfd8");
      grid.visible = isDark;
      hemi.intensity = isDark ? 0.65 : 1.15;
      sun.intensity = isDark ? 1.45 : 2.2;

      if (on) {
        spinParts.forEach((p) => {
          if (machine.id === "laser") {
            p.position.x = ((t * 1.4) % 6.2) - 3.1;
          } else if (machine.id === "boiler") {
            p.rotation.x += dt * 4.5;
          } else if (machine.id === "gc") {
            p.rotation.z += dt * 0.9;
          }
        });
      }

      const showAr = !!sel && !exp;
      arGroup.visible = showAr;
      if (showAr && sel) {
        const [ax, ay, az] = sel.at;
        const [fx, fy, fz] = sel.floorAt;
        const orbY = ay + 0.25 + Math.sin(t * 2.5) * 0.08;
        arScanRing.position.set(fx, fy, fz);
        arScanRing.scale.setScalar(1 + 0.08 * Math.sin(t * 3.5));
        arBeam.position.set((ax + fx) / 2, (fy + orbY) / 2, (az + fz) / 2);
        arBeam.scale.set(1, Math.max(0.2, orbY - fy), 1);
        arOrb.position.set(ax, orbY, az);
        arOrb.rotation.y = t * 1.5;
        arOrb.rotation.x = t * 0.7;
      }

      controls.update();
      renderer.render(scene, camera);

      const cw = host.clientWidth;
      const ch = host.clientHeight;
      tagRefs.current.forEach((el) => {
        if (!el) return;
        const [x, y, z] = el.dataset.at!.split(",").map(Number);
        tmpV.set(x, y, z).project(camera);
        el.style.left = `${(tmpV.x + 1) * 50}%`;
        el.style.top = `${(1 - tmpV.y) * 50}%`;
      });

      if (showAr && sel && arCardRef.current && cw > 0 && ch > 0 && !mob) {
        tmpV.set(sel.at[0], sel.at[1] + 0.25, sel.at[2]).project(camera);
        const axPx = clamp((tmpV.x + 1) * 0.5 * cw, 24, cw - 24);
        const ayPx = clamp((1 - tmpV.y) * 0.5 * ch, 24, ch - 24);

        const cardW = arCardRef.current.offsetWidth || 380;
        const cardH = arCardRef.current.offsetHeight || 420;
        const preferRight = axPx < cw * 0.45;
        const cardX = clamp(preferRight ? axPx + 42 : axPx - cardW - 42, 12, Math.max(12, cw - cardW - 12));
        const cardY = clamp(ayPx - cardH * 0.36, 62, Math.max(62, ch - cardH - 58));

        arCardRef.current.style.transform = `translate3d(${cardX.toFixed(1)}px, ${cardY.toFixed(1)}px, 0)`;

        if (arLineRef.current && arDotRef.current) {
          arLineRef.current.setAttribute("x1", String(axPx));
          arLineRef.current.setAttribute("y1", String(ayPx));
          arLineRef.current.setAttribute("x2", String(preferRight ? cardX : cardX + cardW));
          arLineRef.current.setAttribute("y2", String(cardY + 26));
          arDotRef.current.setAttribute("cx", String(axPx));
          arDotRef.current.setAttribute("cy", String(ayPx));
        }
      }
    });

    return () => {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      controls.dispose();
      envTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [machine.id]);

  const showFloatingAr = !!selectedDevice && !expanded;
  const hidePinsMobile = isMobile && (showFloatingAr || listOpen || guideOpen);
  const glassCls = dark
    ? "bg-[#061224]/85 border-cyan-400/35 text-slate-100 backdrop-blur-md shadow-[0_8px_28px_rgba(0,0,0,0.4)]"
    : "bg-white/90 border-slate-300/90 text-slate-800 backdrop-blur-md shadow-[0_8px_24px_rgba(15,23,42,0.12)]";

  const renderPartBtn = (d: DeviceTag) => {
    const active = selectedDevice?.id === d.id;
    const dot =
      d.status === "CRIT" ? "bg-rose-500" : d.status === "WARN" ? "bg-amber-500" : "bg-emerald-500";
    return (
      <button
        key={d.id}
        type="button"
        onClick={() => {
          if (isMobile) setListOpen(false);
          onSelectDevice(d);
        }}
        className={`w-full text-left px-3 py-2.5 rounded-lg border transition-all ${
          active
            ? dark
              ? "bg-cyan-500/25 border-cyan-300 text-slate-50"
              : "bg-teal-50/95 border-teal-600 text-slate-900"
            : dark
            ? "bg-slate-900/60 border-slate-700/70 hover:bg-slate-800/80 text-slate-100"
            : "bg-white/85 border-slate-200 hover:bg-white text-slate-800"
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className={`text-[10.5px] font-semibold font-mono ${dark ? "text-cyan-300" : "text-teal-700"}`}>
            {d.tag}
          </span>
          <span className="inline-flex items-center gap-1 text-[9.5px] font-mono opacity-90">
            <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
            {d.status}
          </span>
        </div>
        <p className="text-[12px] font-medium leading-snug mt-0.5 font-sans">{d.name}</p>
        <p className="text-[10px] font-mono opacity-75 mt-0.5">
          {d.reading} · CM {d.cmHistory.length}x · Sisa {Math.max(0, 100 - d.lifetime.usedPct)}%
        </p>
      </button>
    );
  };

  return (
    <div className={`relative w-full h-full overflow-hidden font-sans ${slideDir === "next" ? "ov-slide-next" : "ov-slide-prev"}`}>
      <div ref={hostRef} className="absolute inset-0 w-full h-full touch-none cursor-grab active:cursor-grabbing" />

      <div className="absolute top-0 inset-x-0 z-20 p-2.5 sm:p-3 md:p-4 flex items-start justify-between gap-2 pointer-events-none">
        <div className={`pointer-events-auto rounded-lg border px-2.5 py-1.5 sm:px-3 sm:py-2 max-w-[58%] sm:max-w-[55%] ${glassCls}`}>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className={`w-2 h-2 rounded-full shrink-0 ${machine.status === "CRIT" ? "bg-rose-500" : machine.status === "WARN" ? "bg-amber-500" : "bg-emerald-500"}`} />
            <h1 className={`text-xs sm:text-base md:text-lg font-semibold tracking-tight truncate ${dark ? "text-slate-100" : "text-slate-900"}`}>
              {machine.title}
            </h1>
          </div>
          <p className={`text-[9.5px] sm:text-[10.5px] font-mono mt-0.5 truncate opacity-80`}>
            {machine.subtitle}
          </p>
        </div>

        <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 font-mono shrink-0">
          <button
            type="button"
            onClick={onToggleRunning}
            aria-label={running ? "Pause simulasi" : "Jalankan simulasi"}
            className={`px-2 py-1.5 rounded-lg border text-[9.5px] sm:text-[10px] font-semibold uppercase flex items-center gap-1 ${glassCls}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${running ? "bg-emerald-500 animate-pulse" : "bg-slate-400"}`} />
            <span className="hidden sm:inline">{running ? "Live" : "Paused"}</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Ubah tema"
            className={`px-2 py-1.5 rounded-lg border text-[9.5px] sm:text-[10px] font-semibold uppercase ${glassCls}`}
          >
            {dark ? "☀" : "☾"}
            <span className="hidden sm:inline ml-1">{dark ? "Terang" : "Gelap"}</span>
          </button>
          <button
            type="button"
            onClick={() => resetRef.current()}
            aria-label="Reset kamera"
            className={`px-2 py-1.5 rounded-lg border text-[9.5px] sm:text-[10px] font-semibold uppercase ${glassCls}`}
          >
            <span className="sm:hidden">↺</span>
            <span className="hidden sm:inline">Reset</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setListOpen(false);
              setGuideOpen((v) => !v);
            }}
            aria-label="Panduan"
            className={`px-2 py-1.5 rounded-lg border text-[9.5px] sm:text-[10px] font-semibold uppercase ${
              guideOpen
                ? dark
                  ? "bg-cyan-400 text-slate-950 border-cyan-300"
                  : "bg-teal-700 text-white border-teal-700"
                : glassCls
            }`}
          >
            ?
            <span className="hidden sm:inline ml-1">Guide</span>
          </button>
        </div>
      </div>

      {!hidePinsMobile && (
        <div className="pointer-events-none absolute top-[66px] sm:top-[76px] left-1/2 -translate-x-1/2 z-10 px-2.5 py-0.5 rounded-full text-[9.5px] sm:text-[10px] font-medium whitespace-nowrap opacity-80 bg-slate-900/55 text-white backdrop-blur-sm md:hidden">
          Geser putar · Cubit zoom · Ketuk pin
        </div>
      )}

      {!showFloatingAr && !listOpen && !guideOpen && (
        <>
          <button
            type="button"
            aria-label="Mesin sebelumnya"
            onClick={onPrev}
            className={`absolute left-2 md:left-3 top-1/2 -translate-y-1/2 z-20 w-8 h-10 md:w-10 md:h-14 rounded-lg border flex items-center justify-center text-xl md:text-2xl font-semibold transition-transform active:scale-95 md:hover:scale-105 ${glassCls}`}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Mesin berikutnya"
            onClick={onNext}
            className={`absolute right-2 md:right-3 top-1/2 -translate-y-1/2 z-20 w-8 h-10 md:w-10 md:h-14 rounded-lg border flex items-center justify-center text-xl md:text-2xl font-semibold transition-transform active:scale-95 md:hover:scale-105 ${glassCls}`}
          >
            ›
          </button>
        </>
      )}

      {guideOpen && (
        <>
          <div className="fixed inset-0 z-30 bg-slate-950/35 backdrop-blur-[1px]" onClick={() => setGuideOpen(false)} />
          <div
            role="dialog"
            aria-label="Panduan penggunaan"
            className={`absolute z-40 rounded-xl border p-3.5 ov-sheet-up ${glassCls} ${
              isMobile
                ? "inset-x-3 bottom-16 max-h-[62dvh] overflow-y-auto"
                : "right-4 top-16 w-[300px]"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <p className={`text-xs font-semibold font-mono uppercase tracking-wider ${dark ? "text-cyan-300" : "text-teal-700"}`}>
                Panduan Cepat
              </p>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Tutup panduan"
                className="w-6 h-6 rounded-md border border-slate-400/40 text-xs font-bold flex items-center justify-center"
              >
                ✕
              </button>
            </div>
            <div className="space-y-2.5 text-[12px] leading-relaxed">
              <div className="flex items-start gap-2.5">
                <span className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5 ${dark ? "bg-cyan-400 text-slate-950" : "bg-teal-700 text-white"}`}>1</span>
                <p><strong>Putar & Zoom 3D:</strong> Geser layar untuk memutar mesin, cubit dua jari untuk zoom. Ketuk <strong>Reset</strong> jika posisi miring.</p>
              </div>
              <div className="flex items-start gap-2.5">
                <span className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5 ${dark ? "bg-cyan-400 text-slate-950" : "bg-teal-700 text-white"}`}>2</span>
                <p><strong>Pilih Komponen:</strong> Ketuk pin warna di model 3D atau buka tombol <strong>Komponen</strong> di bawah untuk melihat list lengkap.</p>
              </div>
              <div className="flex items-start gap-2.5">
                <span className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5 ${dark ? "bg-cyan-400 text-slate-950" : "bg-teal-700 text-white"}`}>3</span>
                <p><strong>Detail & Tanya AI:</strong> Cek PM, riwayat CM, stok sparepart, biaya, serta tanya lanjutan langsung ke AI Assistant.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className={`mt-3 w-full py-2 rounded-lg text-[11px] font-semibold font-mono uppercase ${
                dark ? "bg-cyan-400 text-slate-950" : "bg-teal-700 text-white"
              }`}
            >
              Mengerti
            </button>
          </div>
        </>
      )}

      {!(isMobile && showFloatingAr) && (
        <div className={`absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-1rem)] overflow-x-auto no-scrollbar flex items-center gap-1 px-1.5 py-1 rounded-full border ${glassCls}`}>
          {MACHINES.map((m, i) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onJumpSlide(i)}
              className={`whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-sans font-medium transition-all ${
                i === slideIdx
                  ? dark
                    ? "bg-cyan-400 text-slate-950 font-semibold"
                    : "bg-teal-700 text-white font-semibold"
                  : "opacity-80 hover:opacity-100"
              }`}
            >
              <span className="font-mono text-[10px] mr-1">{i + 1}.</span>{m.shortLabel}
            </button>
          ))}
          <span className="text-[10px] font-mono opacity-60 px-1.5 hidden lg:inline">
            ({slideIdx + 1}/{totalSlides} · ←/→)
          </span>
        </div>
      )}

      {isMobile ? (
        !showFloatingAr && !guideOpen && (
          <>
            {listOpen && (
              <div
                className="fixed inset-0 z-20 bg-slate-950/35 backdrop-blur-[1px]"
                onClick={() => setListOpen(false)}
              />
            )}
            <aside
              className={`absolute z-30 transition-all ${
                listOpen
                  ? `inset-x-2.5 bottom-14 max-h-[56dvh] flex flex-col rounded-xl border ov-sheet-up ${glassCls}`
                  : "left-1/2 -translate-x-1/2 bottom-14"
              }`}
            >
              {listOpen ? (
                <>
                  <div className={`px-3.5 py-2.5 flex items-center justify-between border-b ${dark ? "border-cyan-400/25" : "border-slate-300/80"}`}>
                    <div>
                      <p className="text-[11px] font-semibold font-mono uppercase tracking-wider">
                        List Maintenance ({machine.devices.length})
                      </p>
                      <p className="text-[10px] opacity-70">Pilih komponen untuk melihat detail & AI Summary</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setListOpen(false)}
                      aria-label="Tutup daftar komponen"
                      className="w-7 h-7 rounded-md border border-slate-400/40 flex items-center justify-center text-xs font-bold shrink-0"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="p-2.5 space-y-3 overflow-y-auto overscroll-contain">
                    <div className="space-y-1.5">
                      <p className={`text-[9.5px] font-semibold font-mono uppercase tracking-wider ${dark ? "text-cyan-300" : "text-teal-700"}`}>
                        Instrument & Sensor ({instrumentList.length})
                      </p>
                      {instrumentList.map(renderPartBtn)}
                    </div>
                    <div className="space-y-1.5">
                      <p className={`text-[9.5px] font-semibold font-mono uppercase tracking-wider ${dark ? "text-amber-300" : "text-amber-700"}`}>
                        Mechanical ({mechanicalList.length})
                      </p>
                      {mechanicalList.map(renderPartBtn)}
                    </div>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setListOpen(true)}
                  className={`px-3.5 py-2 rounded-full border text-[11px] font-mono font-semibold flex items-center gap-2 whitespace-nowrap ${glassCls}`}
                >
                  <span>Komponen ({machine.devices.length})</span>
                  {alertCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-500 text-slate-950">
                      {alertCount} Alert
                    </span>
                  )}
                  <span className="opacity-70">▲</span>
                </button>
              )}
            </aside>
          </>
        )
      ) : (
        <aside className={`absolute z-20 right-14 top-[72px] w-[252px] max-h-[calc(100%-8rem)] flex flex-col rounded-xl border transition-all ${glassCls}`}>
          <button
            type="button"
            onClick={() => setListOpen((v) => !v)}
            className={`px-3 py-2 flex items-center justify-between text-[10px] font-semibold font-mono uppercase tracking-wider ${
              listOpen ? (dark ? "border-b border-cyan-400/25" : "border-b border-slate-300/80") : ""
            }`}
          >
            <span>List Maintenance ({machine.devices.length})</span>
            <span>{listOpen ? "−" : "+"}</span>
          </button>

          {listOpen && (
            <div className="p-2.5 space-y-3 overflow-y-auto">
              <div className="space-y-1.5">
                <p className={`text-[9px] font-semibold font-mono uppercase tracking-wider ${dark ? "text-cyan-300" : "text-teal-700"}`}>
                  Instrument & Sensor ({instrumentList.length})
                </p>
                {instrumentList.map(renderPartBtn)}
              </div>

              <div className="space-y-1.5">
                <p className={`text-[9px] font-semibold font-mono uppercase tracking-wider ${dark ? "text-amber-300" : "text-amber-700"}`}>
                  Mechanical ({mechanicalList.length})
                </p>
                {mechanicalList.map(renderPartBtn)}
              </div>
            </div>
          )}
        </aside>
      )}

      {!hidePinsMobile && machine.devices.map((d, i) => {
        const isActive = selectedDevice?.id === d.id;
        const tone =
          d.status === "CRIT"
            ? "bg-rose-600/95 border-rose-300 text-white"
            : d.status === "WARN"
            ? "bg-amber-600/95 border-amber-300 text-white"
            : "bg-teal-700/95 border-teal-400 text-white";
        return (
          <button
            key={d.id}
            type="button"
            data-at={d.at.join(",")}
            ref={(el) => { tagRefs.current[i] = el; }}
            onClick={() => onSelectDevice(d)}
            className={`absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap px-2 py-1 text-[9.5px] md:text-[10px] font-semibold font-mono border rounded-md shadow-md transition-all cursor-pointer z-[8] ${
              isActive ? "bg-cyan-400 text-slate-950 border-white ring-2 ring-cyan-200/80" : `${tone} hover:brightness-110`
            }`}
          >
            <span className="block">{d.tag}</span>
            <span className="hidden sm:block text-[9px] font-normal opacity-90">{d.reading}</span>
          </button>
        );
      })}

      {showFloatingAr && !isMobile && (
        <svg className="absolute inset-0 w-full h-full pointer-events-none z-20">
          <line
            ref={arLineRef}
            stroke={dark ? "#22d3ee" : "#0d9488"}
            strokeWidth="1.5"
            strokeDasharray="5 4"
            opacity="0.92"
          />
          <circle ref={arDotRef} r="5" fill={dark ? "#22d3ee" : "#0d9488"} stroke="#ffffff" strokeWidth="1.5" />
        </svg>
      )}

      {showFloatingAr && selectedDevice && (
        <>
          {isMobile && (
            <div
              className="fixed inset-0 z-20 bg-slate-950/35 backdrop-blur-[1px]"
              onClick={onCloseAr}
            />
          )}
          <div
            ref={arCardRef}
            style={isMobile ? undefined : { willChange: "transform" }}
            className={`absolute z-30 flex flex-col border backdrop-blur-md ${
              isMobile
                ? "inset-x-0 bottom-0 max-h-[76dvh] rounded-t-2xl ov-sheet-up"
                : "top-0 left-0 w-[min(390px,45vw)] max-h-[calc(100%-6rem)] rounded-lg"
            } ${
              dark
                ? "bg-[#061224]/96 border-cyan-400/60 text-slate-100 shadow-[0_0_28px_rgba(34,211,238,0.25)]"
                : "bg-white/98 border-teal-600/50 text-slate-800 shadow-[0_14px_38px_-10px_rgba(13,148,136,0.35)]"
            }`}
          >
            {isMobile && (
              <div className="pt-2 pb-1 flex justify-center">
                <span className={`w-10 h-1 rounded-full ${dark ? "bg-slate-600" : "bg-slate-300"}`} />
              </div>
            )}
            <div className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 ${dark ? "border-cyan-400/30" : "border-teal-600/25"}`}>
              <div className="min-w-0">
                <p className={`text-[10.5px] font-semibold uppercase tracking-[0.1em] font-mono truncate ${dark ? "text-cyan-300" : "text-teal-700"}`}>
                  AR · AI Summary {selectedDevice.tag}
                </p>
                <p className="text-[11px] font-sans truncate opacity-75">{machine.title}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onToggleExpand}
                  className={`px-2.5 h-7 rounded-md border text-[10px] font-semibold font-mono ${
                    dark ? "border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/20" : "border-teal-600/40 text-teal-800 hover:bg-teal-600/10"
                  }`}
                >
                  ⤢ Wide
                </button>
                <button
                  type="button"
                  onClick={onRetryAi}
                  disabled={aiLoading}
                  aria-label="Muat ulang ringkasan AI"
                  className={`w-7 h-7 rounded-md border text-[12px] font-semibold font-mono disabled:opacity-40 ${
                    dark ? "border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/20" : "border-teal-600/40 text-teal-800 hover:bg-teal-600/10"
                  }`}
                >
                  ↻
                </button>
                <button
                  type="button"
                  onClick={onCloseAr}
                  aria-label="Tutup"
                  className={`w-7 h-7 rounded-md border text-[11px] font-semibold font-mono ${
                    dark ? "border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/20" : "border-teal-600/40 text-teal-800 hover:bg-teal-600/10"
                  }`}
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="p-3.5 overflow-y-auto overscroll-contain">
              <DeviceAiBody
                device={selectedDevice}
                machine={machine}
                dark={dark}
                aiLoading={aiLoading}
                aiReply={aiReply}
                aiError={aiError}
                onRetry={onRetryAi}
                chatHistory={chatHistory}
                chatLoading={chatLoading}
                onAskFollowUp={onAskFollowUp}
                compact
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function OverviewMachinePage() {
  const [dark, setDark] = useState(false);
  const [running, setRunning] = useState(true);
  const [mounted, setMounted] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [slideDir, setSlideDir] = useState<"next" | "prev">("next");

  const [selectedDevice, setSelectedDevice] = useState<DeviceTag | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiReply, setAiReply] = useState("");
  const [aiError, setAiError] = useState("");
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);

  const activeMachine = MACHINES[slideIdx];

  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    try {
      const saved = localStorage.getItem("theme") ?? localStorage.getItem("hmi-theme");
      setDark(saved ? saved === "dark" : document.documentElement.classList.contains("dark"));
    } catch {}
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
  useEffect(() => () => {
    abortRef.current?.abort();
    chatAbortRef.current?.abort();
  }, []);

  const changeSlide = useCallback((targetIdx: number) => {
    const wrapped = (targetIdx + MACHINES.length) % MACHINES.length;
    setSlideDir(targetIdx >= slideIdx ? "next" : "prev");
    abortRef.current?.abort();
    chatAbortRef.current?.abort();
    setSelectedDevice(null);
    setExpanded(false);
    setAiLoading(false);
    setChatLoading(false);
    setAiReply("");
    setAiError("");
    setChatHistory([]);
    setSlideIdx(wrapped);
  }, [slideIdx]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") changeSlide(slideIdx - 1);
      if (e.key === "ArrowRight") changeSlide(slideIdx + 1);
      if (e.key === "Escape" && selectedDevice) {
        abortRef.current?.abort();
        setSelectedDevice(null);
        setExpanded(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slideIdx, selectedDevice, changeSlide]);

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

  const buildSnapshot = (machine: MachineSlide, d: DeviceTag) =>
    [
      `Mesin: ${machine.title} (${machine.area})`,
      `Device/Tag: ${d.tag} - ${d.name} [${d.category}] | Status: ${d.status} | Pembacaan: ${d.reading}`,
      `PM Terakhir: ${d.pm.lastDone} oleh ${d.pm.lastPic} (${d.pm.lastTask}) | APPROVED oleh ${d.pm.approvedBy} (${d.pm.approvedRole}) pada ${d.pm.approvedAt}`,
      `PM Berikutnya: ${d.pm.nextDue} oleh ${d.pm.nextPic} (${d.pm.nextTask})`,
      `CM History: ${d.cmHistory.length > 0 ? d.cmHistory.map((c) => `${c.date} - ${c.issue} (${c.action})`).join("; ") : "Belum pernah"}`,
      `Sparepart: ${d.sparepart.partNo} (${d.sparepart.partName}) Stok ${d.sparepart.stock}/${d.sparepart.minStock} ${d.sparepart.unit}`,
      `Lifetime: Pasang ${d.lifetime.installedAt}, Est. Ganti ${d.lifetime.replaceAt}, Terpakai ${d.lifetime.usedPct}% (${d.lifetime.hoursUsed}/${d.lifetime.hoursMax} jam)`,
      `Biaya: Preventive ${formatIdr(d.cost.preventiveIdr)} vs Est. Corrective ${formatIdr(d.cost.correctiveEstIdr)}`,
    ].join("\n");

  const runAiSummary = useCallback(async (machine: MachineSlide, d: DeviceTag) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setAiLoading(true);
    setAiError("");
    setAiReply("");
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "appverse",
          mode: "summary",
          pageContext: {
            url: window.location.pathname,
            title: `Overview Machine · ${machine.title} · ${d.tag}`,
            content: buildSnapshot(machine, d),
            headings: ["Preventive Maintenance", "Corrective Maintenance", "Sparepart Stock", "Lifetime Monitoring", "Maintenance Cost"],
            components: ["MachineOverview3D", "AR AI Summary"],
            data: { machine: machine.title, device: d },
          },
        }),
        signal: controller.signal,
      });
      const raw = await res.text();
      let json: { reply?: string; error?: string } = {};
      try { json = JSON.parse(raw); } catch { throw new Error(`HTTP ${res.status}: respons server bukan JSON.`); }
      if (!res.ok || !json.reply) throw new Error(json.error || `HTTP ${res.status}: gagal membuat ringkasan.`);
      setAiReply(json.reply);
    } catch (e) {
      if (controller.signal.aborted) return;
      setAiError(e instanceof Error ? e.message : "Gagal memuat AI Summary.");
    } finally {
      if (abortRef.current === controller) setAiLoading(false);
    }
  }, []);

  const handleAskFollowUp = useCallback(
    async (q: string) => {
      if (!selectedDevice) return;
      const now = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
      setChatHistory((prev) => [...prev, { role: "user", text: q, time: now }]);
      setChatLoading(true);
      chatAbortRef.current?.abort();
      const controller = new AbortController();
      chatAbortRef.current = controller;

      try {
        const recentHistory = chatHistory
          .slice(-6)
          .map((m) => `${m.role === "user" ? "User" : "AI"}: ${m.text}`)
          .join("\n");

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: "appverse",
            mode: "chat",
            message: `Pertanyaan user: "${q}"\n\nInstruksi: Jawab secara cerdas, ringkas, dan praktis dalam bahasa Indonesia. Jika data tersedia di konteks halaman, gunakan angka dan fakta tersebut secara akurat. Jika pertanyaan berada DI LUAR data halaman (misalnya standar ISO/ASME, teori teknik, SOP/K3, atau troubleshooting lanjutan), tetap jawab dengan berimprovisasi menggunakan pengetahuan engineering AI tanpa menolak.`,
            pageContext: {
              url: window.location.pathname,
              title: `Overview Machine · ${activeMachine.title} · ${selectedDevice.tag}`,
              content: `${buildSnapshot(activeMachine, selectedDevice)}\n\nRingkasan AI sebelumnya:\n${aiReply}\n\nRiwayat tanya jawab:\n${recentHistory}`,
              headings: ["PM", "CM History", "Sparepart", "Lifetime", "Cost", "Engineering Q&A"],
              components: ["MachineOverview3D", "AR AI Summary"],
              data: { machine: activeMachine.title, device: selectedDevice },
            },
          }),
          signal: controller.signal,
        });

        const raw = await res.text();
        let json: { reply?: string } = {};
        try { json = JSON.parse(raw); } catch {}
        if (!res.ok || !json.reply) throw new Error("Fallback to local AI");

        setChatHistory((prev) => [
          ...prev,
          { role: "ai", text: json.reply!, time: now, source: "live-ai" },
        ]);
      } catch {
        if (controller.signal.aborted) return;
        const fallback = generateSmartFallbackAnswer(q, activeMachine, selectedDevice);
        setChatHistory((prev) => [
          ...prev,
          { role: "ai", text: fallback, time: now, source: "local-ai" },
        ]);
      } finally {
        if (chatAbortRef.current === controller) setChatLoading(false);
      }
    },
    [selectedDevice, activeMachine, aiReply, chatHistory]
  );

  const handleSelectDevice = useCallback(
    (d: DeviceTag) => {
      if (selectedDevice?.id === d.id) {
        abortRef.current?.abort();
        chatAbortRef.current?.abort();
        setSelectedDevice(null);
        setExpanded(false);
        setChatHistory([]);
        return;
      }
      setSelectedDevice(d);
      setExpanded(false);
      setChatHistory([]);
      runAiSummary(activeMachine, d);
    },
    [selectedDevice, activeMachine, runAiSummary]
  );

  const fullWideModal =
    mounted && selectedDevice && expanded
      ? createPortal(
          <>
            <div className="fixed inset-0 z-[9990] bg-slate-950/60 backdrop-blur-[3px]" onClick={() => { setSelectedDevice(null); setExpanded(false); }} />
            <div
              data-theme={dark ? "dark" : "light"}
              className={`ov fixed z-[9995] inset-2 sm:inset-6 flex flex-col border rounded-xl shadow-2xl overflow-hidden ${
                dark ? "bg-[#07111f]/98 border-cyan-400/50 text-slate-200" : "bg-white border-slate-200 text-slate-800"
              }`}
            >
              <div className={`px-3.5 sm:px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${dark ? "border-cyan-400/25" : "border-slate-200"}`}>
                <div className="min-w-0 flex-1">
                  <h3 className={`text-sm font-semibold tracking-tight truncate ${dark ? "text-cyan-300" : "text-teal-700"}`}>
                    AI Summary · <span className="font-mono">{selectedDevice.tag}</span> — {selectedDevice.name}
                  </h3>
                  <p className="text-[11px] font-mono opacity-70 truncate">{activeMachine.title} · {activeMachine.area}</p>
                </div>
                <div className="flex items-center gap-1.5 font-mono text-xs shrink-0">
                  <button
                    type="button"
                    onClick={() => setExpanded(false)}
                    className={`px-2.5 py-1.5 rounded-md border font-semibold ${dark ? "border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/15" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}
                  >
                    ⤡ AR
                  </button>
                  <button
                    type="button"
                    onClick={() => runAiSummary(activeMachine, selectedDevice)}
                    disabled={aiLoading}
                    className={`px-2.5 py-1.5 rounded-md border font-semibold disabled:opacity-40 ${dark ? "border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/15" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}
                  >
                    ↻
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSelectedDevice(null); setExpanded(false); }}
                    className={`px-2.5 py-1.5 rounded-md border font-semibold ${dark ? "border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/15" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}
                  >
                    ✕
                  </button>
                </div>
              </div>
              <div className="p-3.5 sm:p-5 overflow-y-auto overscroll-contain flex-1">
                <DeviceAiBody
                  device={selectedDevice}
                  machine={activeMachine}
                  dark={dark}
                  aiLoading={aiLoading}
                  aiReply={aiReply}
                  aiError={aiError}
                  onRetry={() => runAiSummary(activeMachine, selectedDevice)}
                  chatHistory={chatHistory}
                  chatLoading={chatLoading}
                  onAskFollowUp={handleAskFollowUp}
                />
              </div>
            </div>
          </>,
          document.body
        )
      : null;

  return (
    <div data-theme={dark ? "dark" : "light"} className="ov relative w-full h-[calc(100dvh-4rem)] min-h-[500px] overflow-hidden font-sans antialiased">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {fullWideModal}

      <MachineOverview3D
        key={activeMachine.id}
        machine={activeMachine}
        dark={dark}
        running={running}
        selectedDevice={selectedDevice}
        expanded={expanded}
        onSelectDevice={handleSelectDevice}
        onToggleExpand={() => setExpanded((p) => !p)}
        onCloseAr={() => {
          abortRef.current?.abort();
          chatAbortRef.current?.abort();
          setSelectedDevice(null);
          setExpanded(false);
          setChatHistory([]);
        }}
        aiLoading={aiLoading}
        aiReply={aiReply}
        aiError={aiError}
        onRetryAi={() => selectedDevice && runAiSummary(activeMachine, selectedDevice)}
        chatHistory={chatHistory}
        chatLoading={chatLoading}
        onAskFollowUp={handleAskFollowUp}
        slideDir={slideDir}
        onPrev={() => changeSlide(slideIdx - 1)}
        onNext={() => changeSlide(slideIdx + 1)}
        slideIdx={slideIdx}
        totalSlides={MACHINES.length}
        onJumpSlide={changeSlide}
        onToggleRunning={() => setRunning((r) => !r)}
        onToggleTheme={toggleTheme}
      />
    </div>
  );
}
