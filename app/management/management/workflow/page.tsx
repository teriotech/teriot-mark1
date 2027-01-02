'use client';
// app/demo/workflow/page.tsx

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type ReactNode,
} from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  Handle,
  NodeResizer,
  Position,
  MarkerType,
  ConnectionMode,
  SelectionMode,
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  useNodesState,
  useEdgesState,
  useReactFlow,
  useViewport,
  addEdge,
  type Node,
  type OnNodesChange,
  type Edge,
  type NodeProps,
  type EdgeProps,
  type Connection,
  type NodeTypes,
  type EdgeTypes,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

/* ================================================================
   TYPES & CONFIG
================================================================ */
type NodeKind = 'start' | 'process' | 'decision' | 'api' | 'database' | 'device' | 'end' | 'org';
type ArrowKind = 'one' | 'two' | 'none';
const ARROWS: Record<ArrowKind, string> = { one: 'Panah searah →', two: 'Panah dua arah ↔', none: 'Tanpa panah —' };
const arrowOf = (x: unknown): ArrowKind => x === 'two' || x === 'none' ? x : 'one';
type Template = { id: string; label: string; kind: NodeKind; description: string; color: string };
type AreaKind = 'plc' | 'server' | 'database';
type AreaMark = { kind: AreaKind; color: string; opacity: number };
type AreaPreset = { id: string; label: string; kind: AreaKind; color: string; description: string };
type SimTone = 'active' | 'visited' | 'muted';
type WfData = {
  label: string; kind: NodeKind; description?: string; component?: Template; area?: AreaMark;
  jabatan?: string; // node organisasi: label = Nama, description = Tugas
  /* runtime only (tidak disimpan) */
  simTone?: SimTone; branchIssue?: string;
};
type PdfMode = 'auto' | 'portrait' | 'landscape';
type WfNode = Node<WfData, 'wf' | 'area'>;
type FlowEdgeData = { label?: string; arrow?: ArrowKind; simTone?: SimTone; branch?: 'YES' | 'NO'; motion?: { key: number; ms: number; paused: boolean } };
type WfEdge = Edge<FlowEdgeData, 'flow'>;

type FlowData = {
  nodes: WfNode[];
  edges: WfEdge[];
  customComponents?: Template[];
  viewport?: { x: number; y: number; zoom: number };
  simulation?: { speed?: number; animated?: boolean };
};
type WorkflowItem = { id: string; name: string; created_at: string; updated_at?: string };
type WorkflowDetail = WorkflowItem & { flow_data: FlowData };
type Toast = { kind: 'ok' | 'err' | 'info'; text: string } | null;

const KINDS: Record<NodeKind, { label: string; color: string; icon: ReactNode }> = {
  start: { label: 'Start', color: '#16a34a', icon: <Ico d="M8 5v14l11-7z" fill /> },
  process: { label: 'Process', color: '#2563eb', icon: <Ico d="M4 6h16M4 12h16M4 18h10" /> },
  decision: { label: 'Decision', color: '#d97706', icon: <Ico d="M12 3l9 9-9 9-9-9z" /> },
  api: { label: 'API', color: '#7c3aed', icon: <Ico d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16" /> },
  database: {
    label: 'Database',
    color: '#0891b2',
    icon: <Ico d="M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zm0 0v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />,
  },
  device: { label: 'Device / PLC', color: '#475569', icon: <Ico d="M4 5h16v10H4zM8 19h8M12 15v4" /> },
  end: { label: 'End', color: '#dc2626', icon: <Ico d="M6 6h12v12H6z" fill /> },
  org: { label: 'Organisasi', color: '#0f766e', icon: <Ico d="M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4" /> },
};
const KIND_KEYS = Object.keys(KINDS) as NodeKind[];
const AREA_PRESETS: AreaPreset[] = [
  { id: 'area-plc', label: 'PLC Area', kind: 'plc', color: '#16a34a', description: 'Area perangkat, PLC, HMI, dan industrial I/O' },
  { id: 'area-server', label: 'Server Area', kind: 'server', color: '#2563eb', description: 'Area service, API, worker, dan aplikasi server' },
  { id: 'area-database', label: 'Database Area', kind: 'database', color: '#9333ea', description: 'Area database, storage, cache, dan data pipeline' },
];

const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const makeTemplate = (id: string, label: string, kind: NodeKind, description = '', color = KINDS[kind].color): Template =>
  ({ id, label, kind, description, color });
const group = (name: string, prefix: string, rows: [string, NodeKind, string][]) => ({ name,
  entries: rows.map(([label, kind, desc], i) => makeTemplate(`${prefix}-${i}`, label, kind, desc)) });
const LIBRARY = [
  { name: 'General', entries: KIND_KEYS.filter(k => k !== 'org').map(k => makeTemplate(`base-${k}`, KINDS[k].label, k)) },
  group('PLC / POU', 'pou', [ ['Program (PRG)', 'process', 'Cyclic program / task'], ['Function (FUN)', 'process', 'Inputs and return value'], ['Function Block (FB)', 'process', 'Stateful instance and I/O'] ]),
  group('PLC / Ethernet Device', 'eth', [ ['PLC Ethernet Port', 'device', 'IP / subnet / gateway'], ['Remote I/O', 'device', 'Adapter IP and I/O map'], ['HMI / SCADA', 'device', 'Endpoint and tag map'], ['Industrial Switch', 'device', 'Ports / VLAN / topology'] ]),
  group('PLC / Modbus', 'mb', [ ['Modbus TCP Client', 'api', 'Server IP / port / unit ID'], ['Modbus TCP Server', 'device', 'Unit ID and register map'], ['Read Registers', 'process', 'FC03 / FC04; address and quantity'], ['Write Registers', 'process', 'FC06 / FC16; address and value'] ]),
  group('PLC / Function Block', 'fb', [ ['TON', 'process', 'On-delay: IN, PT, Q, ET'], ['TOF', 'process', 'Off-delay: IN, PT, Q, ET'], ['CTU', 'process', 'Counter: CU, R, PV, Q, CV'], ['R_TRIG', 'process', 'Rising edge: CLK, Q'] ]),
  group('PLC / Ladder', 'ld', [ ['Ladder Rung', 'process', 'Rung number and logic'], ['NO Contact', 'decision', 'Normally open contact / tag'], ['NC Contact', 'decision', 'Normally closed contact / tag'], ['Output Coil', 'device', 'Coil address / tag'], ['Set / Reset Coil', 'device', 'Latch / unlatch output'] ]),
  group('Node-RED / General', 'nr', [ ['Inject', 'start', 'Manual or scheduled trigger'], ['Debug', 'end', 'Inspect msg.payload'], ['Function', 'process', 'Transform a message'], ['Change', 'process', 'Set / change / move / delete properties'], ['Switch', 'decision', 'Route by message property'], ['Delay', 'process', 'Delay or rate-limit'], ['HTTP In', 'api', 'HTTP method and route'], ['HTTP Request', 'api', 'Call an HTTP endpoint'], ['HTTP Response', 'api', 'Return status and payload'], ['MQTT In', 'api', 'Subscribe to a topic'], ['MQTT Out', 'api', 'Publish to a topic'], ['Catch', 'decision', 'Handle node errors'], ['Status', 'device', 'Observe node status'] ]),
];
const ORG_TEMPLATES = group('Organisasi', 'org', [
  ['Direktur', 'org', 'Menetapkan strategi perusahaan\nMengambil keputusan utama'],
  ['Manager', 'org', 'Mengelola departemen\nMelapor ke Direktur'],
  ['Supervisor', 'org', 'Mengawasi operasional tim\nEvaluasi kinerja staff'],
  ['Staff', 'org', 'Menjalankan tugas harian\nMembuat laporan'],
]).entries.map((t, i) => ({ ...t, color: ['#7c3aed', '#2563eb', '#0f766e', '#475569'][i] }));
const MAX_CUSTOM = 100;
const obj = (x: unknown): Record<string, unknown> | undefined => x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : undefined;
const txt = (x: unknown, max: number, fallback = '') => typeof x === 'string' ? x.slice(0, max) : fallback;
const num = (x: unknown, fallback: number) => typeof x === 'number' && Number.isFinite(x) ? x : fallback;
const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));
const kindOf = (x: unknown): NodeKind => KIND_KEYS.includes(x as NodeKind) ? x as NodeKind : 'process';
const handles = { t: Position.Top, l: Position.Left, r: Position.Right, b: Position.Bottom } as const;
const HANDLE_LABEL: Record<keyof typeof handles, string> = { t: 'Atas', r: 'Kanan', b: 'Bawah', l: 'Kiri' };
const HANDLE_KEYS = Object.keys(handles) as (keyof typeof handles)[];
const readHandle = (x: unknown) => typeof x === 'string' && Object.prototype.hasOwnProperty.call(handles, x) ? x as keyof typeof handles : null;
const areaKindOf = (x: unknown): AreaKind => x === 'server' || x === 'database' ? x : 'plc';
const validColor = (x: unknown, fallback: string) => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : fallback;
function readArea(x: unknown): AreaMark | undefined {
  const a = obj(x);
  if (!a) return;
  const kind = areaKindOf(a.kind);
  const preset = AREA_PRESETS.find(p => p.kind === kind) ?? AREA_PRESETS[0];
  return { kind, color: validColor(a.color, preset.color), opacity: clamp(num(a.opacity, 12), 4, 35) };
}
function readTemplate(x: unknown): Template | undefined {
  const t = obj(x), id = txt(t?.id, 128).trim(), label = txt(t?.label, 80).trim();
  if (!id || !label) return;
  const kind = kindOf(t?.kind), color = txt(t?.color, 16);
  return makeTemplate(id, label, kind, txt(t?.description, 1000), /^#[0-9a-f]{6}$/i.test(color) ? color : KINDS[kind].color);
}
function readTemplates(x: unknown): Template[] {
  const map = new Map<string, Template>();
  if (Array.isArray(x)) for (const raw of x.slice(0, MAX_CUSTOM)) { const t = readTemplate(raw); if (t && t.id.startsWith('custom-')) map.set(t.id, t); }
  return [...map.values()];
}
function visual(data: WfData) {
  const base = KINDS[data.kind] ?? KINDS.process;
  return data.component ? { ...base, label: data.component.label, color: data.component.color } : base;
}
const nodeColor = (data: WfData) => data.area?.color ?? visual(data).color;
const nodeDimension = (node: WfNode, axis: 'width' | 'height', fallback: number) => {
  // Prioritas: node.width/height (diisi NodeResizer) > style > measured.
  const raw = node[axis] ?? node.style?.[axis] ?? node.measured?.[axis];
  const value = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number.parseFloat(raw) : NaN;
  return Number.isFinite(value) ? clamp(value, 80, 4000) : fallback;
};
const safeFilename = (name: string) => name.trim().replace(/[^\w-]+/g, '_').slice(0, 100) || 'workflow';

/* ---------- Starter templates (dipilih dari pop up saat page dibuka) ---------- */
type StarterKind = 'blank' | 'iot';
const AREA_W = 420, AREA_H = 240;
const AREA_MIN_W = 220, AREA_MAX_W = 2000;
const AREA_MIN_H = 140, AREA_MAX_H = 1600;
const areaNode = (id: string, label: string, kind: AreaKind, color: string, description: string,
  x: number, y: number, width: number, height: number): WfNode => ({
  id, type: 'area', position: { x, y }, width, height, style: { width, height }, connectable: false, zIndex: -1,
  data: { label, kind: 'process', description, area: { kind, color, opacity: 12 } },
});
const wfNode = (id: string, label: string, kind: NodeKind, description: string, x: number, y: number): WfNode =>
  ({ id, type: 'wf', position: { x, y }, data: { label, kind, description } });
const flowEdge = (id: string, source: string, target: string, sourceHandle: keyof typeof handles,
  targetHandle: keyof typeof handles, label = ''): WfEdge =>
  ({ id, source, target, sourceHandle, targetHandle, type: 'flow', data: { label } });

/** IoT Architecture default: PLC, Node-RED, API, Server, Database, Dashboard, SCADA, ChatBot */
function iotArchitectureFlow(): FlowData {
  const nodes: WfNode[] = [
    areaNode('area-iot-plc', 'PLC / Field Area', 'plc', '#16a34a', 'PLC, SCADA/HMI, dan industrial I/O', -60, 60, 300, 360),
    areaNode('area-iot-server', 'Server Area', 'server', '#2563eb', 'Integrasi data, API, backend service, dan ChatBot', 300, 60, 800, 360),
    areaNode('area-iot-db', 'Database Area', 'database', '#9333ea', 'Penyimpanan data produksi', 1160, 60, 300, 360),
    areaNode('area-iot-app', 'Visualization Area', 'server', '#ea580c', 'Dashboard monitoring untuk user', 1520, 60, 300, 360),
    wfNode('iot-start', 'Start', 'start', 'Trigger produksi / scan barcode', -190, 293),
    wfNode('iot-scada', 'SCADA', 'device', 'Monitoring & kontrol (HMI / supervisory)', -10, 130),
    wfNode('iot-plc', 'PLC', 'device', 'Kontrol mesin, tag & register (Modbus / OPC UA)', -10, 290),
    wfNode('iot-nodered', 'Node-RED', 'process', 'Collector: read PLC, transform, buffer', 340, 290),
    wfNode('iot-chatbot', 'ChatBot', 'api', 'Query status & data produksi', 600, 130),
    wfNode('iot-api', 'API', 'api', 'REST endpoint: POST /api/data', 600, 290),
    wfNode('iot-server', 'Server', 'process', 'Backend service / worker & business logic', 860, 290),
    wfNode('iot-db', 'Database', 'database', 'SQL Server / PostgreSQL + indexing', 1210, 290),
    wfNode('iot-dashboard', 'Dashboard', 'process', 'Visualisasi realtime & report', 1570, 290),
    wfNode('iot-end', 'End', 'end', 'Data tampil ke user', 1890, 293),
  ];
  const edges: WfEdge[] = [
    flowEdge('iot-e1', 'iot-start', 'iot-plc', 'r', 'l', 'trigger'),
    flowEdge('iot-e2', 'iot-scada', 'iot-plc', 'b', 't', 'setpoint'),
    flowEdge('iot-e3', 'iot-plc', 'iot-nodered', 'r', 'l', 'Modbus / OPC UA'),
    flowEdge('iot-e4', 'iot-nodered', 'iot-api', 'r', 'l', 'HTTP POST'),
    flowEdge('iot-e5', 'iot-chatbot', 'iot-api', 'b', 't', 'query'),
    flowEdge('iot-e6', 'iot-api', 'iot-server', 'r', 'l', 'process'),
    flowEdge('iot-e7', 'iot-server', 'iot-db', 'r', 'l', 'insert'),
    flowEdge('iot-e8', 'iot-db', 'iot-dashboard', 'r', 'l', 'read'),
    flowEdge('iot-e9', 'iot-dashboard', 'iot-end', 'r', 'l', 'display'),
  ];
  return { nodes, edges, customComponents: [], simulation: { speed: 1, animated: true } };
}

/* ================================================================
   HELPERS
================================================================ */
function Ico({ d, fill }: { d: string; fill?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"
      fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={fill ? 0 : 2}
      strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', ...init });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((body as { error?: string }).error || `HTTP ${r.status}`);
  return body as T;
}

function normalizeFlow(raw: unknown, strict = false): FlowData {
  const f = obj(raw);
  if (!f || !Array.isArray(f.nodes) || !Array.isArray(f.edges)) throw new Error('JSON harus berisi nodes dan edges.');
  const ids = new Set<string>(), edgeIds = new Set<string>();
  const idOf = (v: unknown, fallback: string) => typeof v === 'string' && v.trim() ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : fallback;
  const nodes: WfNode[] = [], edges: WfEdge[] = [];
  f.nodes.forEach((value, i) => {
    const n = obj(value), p = obj(n?.position), d = obj(n?.data), style = obj(n?.style);
    const id = idOf(n?.id, strict ? '' : `n${i}`), x = num(p?.x, strict ? NaN : i * 260), y = num(p?.y, strict ? NaN : 100);
    if (!n || !id || ids.has(id) || !Number.isFinite(x) || !Number.isFinite(y)) {
      if (strict) throw new Error(`Node #${i + 1}: ID atau posisi tidak valid, atau ID duplikat.`);
      return;
    }
    ids.add(id);
    const component = readTemplate(d?.component);
    const area = readArea(d?.area);
    const isArea = n.type === 'area' || Boolean(area);
    const areaPreset = AREA_PRESETS.find(a => a.kind === area?.kind) ?? AREA_PRESETS[0];
    // Baca width/height node dulu (hasil resize), fallback ke style (data lama).
    const width = Math.round(clamp(num(n.width, num(style?.width, AREA_W)), AREA_MIN_W, AREA_MAX_W));
    const height = Math.round(clamp(num(n.height, num(style?.height, AREA_H)), AREA_MIN_H, AREA_MAX_H));
    nodes.push({ id, type: isArea ? 'area' : 'wf', position: { x: clamp(x, -1e6, 1e6), y: clamp(y, -1e6, 1e6) },
      ...(isArea ? { connectable: false, zIndex: -1, width, height, style: { width, height } } : {}),
      data: { label: txt(d?.label, 120, isArea ? areaPreset.label : 'Node'), kind: isArea ? 'process' : kindOf(d?.kind),
        description: txt(d?.description, 1000), ...(!isArea && d?.kind === 'org' ? { jabatan: txt(d?.jabatan, 120) } : {}), ...(component && !isArea ? { component } : {}),
        ...(isArea ? { area: area ?? { kind: areaPreset.kind, color: areaPreset.color, opacity: 12 } } : {}) } });
  });
  const connectableIds = new Set(nodes.filter(n => n.type !== 'area').map(n => n.id));
  f.edges.forEach((value, i) => {
    const e = obj(value), d = obj(e?.data), id = idOf(e?.id, `e${i}`), source = idOf(e?.source, ''), target = idOf(e?.target, '');
    if (!e || edgeIds.has(id) || !connectableIds.has(source) || !connectableIds.has(target)) {
      if (strict) throw new Error(`Koneksi #${i + 1}: endpoint tidak ditemukan atau ID duplikat.`);
      return;
    }
    edgeIds.add(id);
    edges.push({ id, source, target, type: 'flow', sourceHandle: readHandle(e.sourceHandle), targetHandle: readHandle(e.targetHandle), data: { label: txt(d?.label ?? e.label, 120), arrow: arrowOf(d?.arrow) } });
  });
  const v = obj(f.viewport), sim = obj(f.simulation);
  const x = num(v?.x, NaN), y = num(v?.y, NaN), zoom = num(v?.zoom, NaN);
  return { nodes, edges, customComponents: readTemplates(f.customComponents),
    ...(Number.isFinite(x) && Number.isFinite(y) && zoom > 0 ? { viewport: { x, y, zoom: clamp(zoom, 0.2, 2) } } : {}),
    simulation: { speed: clamp(num(sim?.speed, 1), 0.25, 3), animated: typeof sim?.animated === 'boolean' ? sim.animated : true } };
}
/** Buang properti runtime (selected, measured, dragging) sebelum disimpan */
function serialize(nodes: WfNode[], edges: WfEdge[]) {
  return {
    nodes: nodes.map(n => n.type === 'area' ? ({
      id: n.id, type: 'area' as const,
      position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      width: Math.round(nodeDimension(n, 'width', AREA_W)),
      height: Math.round(nodeDimension(n, 'height', AREA_H)),
      style: { width: Math.round(nodeDimension(n, 'width', AREA_W)), height: Math.round(nodeDimension(n, 'height', AREA_H)) },
      zIndex: -1,
      data: { label: n.data.label, kind: 'process' as const, description: n.data.description ?? '',
        area: n.data.area ?? { kind: 'plc' as const, color: AREA_PRESETS[0].color, opacity: 12 } },
    }) : ({
      id: n.id, type: 'wf' as const,
      position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      data: { label: n.data.label, kind: n.data.kind, description: n.data.description ?? '', ...(n.data.kind === 'org' ? { jabatan: n.data.jabatan ?? '' } : {}), ...(n.data.component ? { component: n.data.component } : {}) },
    })),
    edges: edges.map(e => ({
      id: e.id, source: e.source, target: e.target,
      sourceHandle: e.sourceHandle ?? null, targetHandle: e.targetHandle ?? null,
      type: 'flow' as const, data: { label: e.data?.label ?? '', arrow: e.data?.arrow ?? 'one' },
    })),
  };
}

const snapshotOf = (name: string, nodes: WfNode[], edges: WfEdge[], customComponents: Template[], speed: number, legacyAnimated: boolean) =>
  JSON.stringify({ name, ...serialize(nodes, edges), customComponents, speed, legacyAnimated });

/** Render the graph from its data, not from a browser screenshot. */
function renderWorkflowPdfCanvas(nodes: WfNode[], edges: WfEdge[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Browser tidak dapat membuat canvas untuk PDF.');

  const font = (size: number, weight = 400) => `${weight} ${size}px system-ui, sans-serif`;
  const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
  const fitText = (value: string, width: number) => {
    const text = clean(value);
    if (ctx.measureText(text).width <= width) return text;
    const chars = Array.from(text);
    while (chars.length && ctx.measureText(`${chars.join('')}…`).width > width) chars.pop();
    return `${chars.join('')}…`;
  };
  const wrapText = (value: string, width: number, maxLines: number) => {
    const lines: string[] = [];
    let rest = clean(value);
    while (rest && lines.length < maxLines) {
      if (lines.length === maxLines - 1 || ctx.measureText(rest).width <= width) {
        lines.push(fitText(rest, width));
        break;
      }
      let line = '';
      for (const char of rest) {
        if (line && ctx.measureText(line + char).width > width) break;
        line += char;
      }
      const space = line.lastIndexOf(' ');
      if (space > 0) line = line.slice(0, space);
      lines.push(line);
      rest = rest.slice(line.length).trimStart();
    }
    return lines;
  };
  const boxes = nodes.filter(node => !node.hidden).map(node => {
    const { x, y } = node.position;
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Posisi node tidak valid.');
    const isArea = node.type === 'area';
    const kind = node.data.kind;
    const symbol = !isArea && (kind === 'start' || kind === 'end' || kind === 'decision');
    const width = isArea ? nodeDimension(node, 'width', AREA_W) : symbol ? 56 : 196;
    ctx.font = font(13, 650);
    const title = wrapText(node.data.label || 'Untitled', width - 24, 3);
    ctx.font = font(11);
    const desc = wrapText(node.data.description ?? '', width - 24, kind === 'org' ? 6 : 2);
    const height = isArea ? nodeDimension(node, 'height', AREA_H) : symbol ? 56
      : Math.max(62, 33 + title.length * 17 + desc.length * 14);
    return { node, x, y, width, height, isArea, symbol, title, desc };
  });
  if (!boxes.length) throw new Error('Tambahkan minimal satu node atau Area Marker sebelum export.');

  type Box = (typeof boxes)[number];
  const byId = new Map(boxes.map(box => [box.node.id, box] as const));
  const anchor = (box: Box, side: keyof typeof handles) => ({
    x: box.x + (side === 'l' ? 0 : side === 'r' ? box.width : box.width / 2),
    y: box.y + (side === 't' ? 0 : side === 'b' ? box.height : box.height / 2),
  });
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  const include = (x: number, y: number) => {
    left = Math.min(left, x); top = Math.min(top, y);
    right = Math.max(right, x); bottom = Math.max(bottom, y);
  };
  for (const box of boxes) {
    include(box.x, box.y);
    include(box.x + box.width, box.y + box.height);
    if (box.symbol) {
      include(box.x + box.width / 2 - 75, box.y + box.height + 22);
      include(box.x + box.width / 2 + 75, box.y + box.height + 22);
    }
  }
  const routes = edges.flatMap(edge => {
    if (edge.hidden) return [];
    const source = byId.get(edge.source), target = byId.get(edge.target);
    if (!source || !target || source.isArea || target.isArea) return [];
    // All four handles in the editor are source handles in ConnectionMode.Loose.
    const sourceSide = readHandle(edge.sourceHandle) ?? 't';
    const targetSide = readHandle(edge.targetHandle) ?? 't';
    const a = anchor(source, sourceSide), b = anchor(target, targetSide);
    const [path, x, y] = getSmoothStepPath({
      sourceX: a.x, sourceY: a.y, targetX: b.x, targetY: b.y,
      sourcePosition: handles[sourceSide], targetPosition: handles[targetSide], borderRadius: 8,
    });
    // Smooth-step paths use absolute M/L/Q coordinates. Including their control
    // points bounds the whole curve, even when it extends beyond the nodes.
    const coords = path.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/gi) ?? [];
    for (let i = 0; i + 1 < coords.length; i += 2) include(Number(coords[i]), Number(coords[i + 1]));
    const label = clean(edge.data?.label ?? '');
    const branch = source.node.data.kind === 'decision' ? branchOf(label) : undefined;
    ctx.font = font(11, branch ? 700 : 500);
    const text = fitText(label, 170);
    const width = Math.ceil(ctx.measureText(text).width) + 14;
    if (text) { include(x - width / 2, y - 10); include(x + width / 2, y + 10); }
    return [{ path, x, y, a, sourceSide, arrow: edge.data?.arrow ?? 'one', b, targetSide, text, width, branch }];
  });

  const pad = 24;
  const width = right - left + 2 * pad, height = bottom - top + 2 * pad;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Ukuran diagram tidak valid.');
  }
  // Cap both side length and pixel count to avoid large canvas allocations.
  const scale = Math.min(2, 3600 / Math.max(width, height), Math.sqrt(4_000_000 / (width * height)));
  if (scale < 0.02) throw new Error('Jarak antar-node terlalu jauh untuk PDF A4. Dekatkan node lalu coba lagi.');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, (pad - left) * scale, (pad - top) * scale);
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const rect = (x: number, y: number, w: number, h: number, fill: string, stroke: string) => {
    ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = stroke; ctx.lineWidth = 1.4; ctx.strokeRect(x, y, w, h);
  };
  const text = (value: string, x: number, y: number, color: string, size: number, weight = 400,
    align: CanvasTextAlign = 'left') => {
    ctx.font = font(size, weight); ctx.fillStyle = color; ctx.textAlign = align;
    ctx.fillText(value, x, y);
  };

  for (const { node, x, y, width: w, height: h, isArea } of boxes) {
    if (!isArea) continue;
    const area = node.data.area;
    const color = validColor(area?.color, '#16a34a');
    ctx.save();
    ctx.fillStyle = color; ctx.globalAlpha = clamp(num(area?.opacity, 12), 4, 35) / 100;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1; ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.setLineDash([7, 5]);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
    ctx.font = font(12, 700);
    text(fitText(node.data.label || 'Area', w - 24), x + 12, y + 16, '#0f172a', 12, 700);
    ctx.font = font(10);
    text(fitText(node.data.description ?? '', w - 24), x + 12, y + h - 15, '#475569', 10);
  }
  for (const route of routes) {
    ctx.strokeStyle = EDGE_COLORS.normal; ctx.lineWidth = 1.8;
    ctx.stroke(new Path2D(route.path));
    const head = ({ x, y }: { x: number; y: number }, side: keyof typeof handles) => {
      const dx = side === 'l' ? -1 : side === 'r' ? 1 : 0;
      const dy = side === 't' ? -1 : side === 'b' ? 1 : 0;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.lineTo(x + dx * 9 - dy * 4, y + dy * 9 + dx * 4);
      ctx.lineTo(x + dx * 9 + dy * 4, y + dy * 9 - dx * 4);
      ctx.closePath(); ctx.fillStyle = EDGE_COLORS.normal; ctx.fill();
    };
    if (route.arrow !== 'none') head(route.b, route.targetSide);
    if (route.arrow === 'two') head(route.a, route.sourceSide);
  }
  for (const { node, x, y, width: w, height: h, isArea, symbol, title, desc } of boxes) {
    if (isArea) continue;
    const cfg = visual(node.data);
    const kind = node.data.kind;
    if (symbol) {
      const cx = x + w / 2, cy = y + h / 2;
      ctx.beginPath();
      if (kind === 'decision') {
        ctx.moveTo(cx, y + 2); ctx.lineTo(x + w - 2, cy);
        ctx.lineTo(cx, y + h - 2); ctx.lineTo(x + 2, cy); ctx.closePath();
      } else ctx.arc(cx, cy, kind === 'end' ? 24 : 25, 0, 2 * Math.PI);
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = kind === 'end' ? 4 : 2; ctx.stroke();
      if (kind === 'decision') {
        ctx.beginPath(); ctx.moveTo(cx - 7, cy - 7); ctx.lineTo(cx + 7, cy + 7);
        ctx.moveTo(cx + 7, cy - 7); ctx.lineTo(cx - 7, cy + 7); ctx.stroke();
      }
      ctx.font = font(11, 650);
      const label = fitText(node.data.label || cfg.label, 142);
      const labelWidth = ctx.measureText(label).width + 8;
      ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - labelWidth / 2, y + h + 4, labelWidth, 16);
      text(label, cx, y + h + 12, '#0f172a', 11, 650, 'center');
    } else {
      rect(x, y, w, h, '#ffffff', '#64748b');
      ctx.fillStyle = cfg.color; ctx.fillRect(x + 1, y + 1, 3, h - 2);
      ctx.font = font(9, 700);
      text(fitText((node.data.jabatan || cfg.label).toUpperCase(), w - 24), x + 12, y + 13, '#475569', 9, 700);
      title.forEach((line, i) => text(line, x + 12, y + 29 + i * 17, '#0f172a', 13, 650));
      desc.forEach((line, i) => text(line, x + 12, y + 30 + title.length * 17 + i * 14, '#475569', 11));
    }
  }
  for (const { x, y, width: w, text: label, branch } of routes) {
    if (!label) continue;
    const color = branch === 'YES' ? '#15803d' : branch === 'NO' ? '#b91c1c' : '#334155';
    rect(x - w / 2, y - 9, w, 18, '#ffffff', branch ? color : '#cbd5e1');
    text(label, x, y, color, 11, branch ? 700 : 500, 'center');
  }
  return canvas;
}
async function downloadWorkflowPdf(
  name: string, nodes: WfNode[], edges: WfEdge[], mode: PdfMode,
) {
  const image = renderWorkflowPdfCanvas(nodes, edges);
  const context = image.getContext('2d');
  if (!context) throw new Error('Browser tidak dapat membaca gambar diagram.');
  const pixels = context.getImageData(0, 0, image.width, image.height).data;
  let hasContent = false;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] && (pixels[i] < 250 || pixels[i + 1] < 250 || pixels[i + 2] < 250)) {
      hasContent = true;
      break;
    }
  }
  if (!hasContent) throw new Error('Gambar diagram kosong. PDF tidak dibuat.');
  const png = image.toDataURL('image/png');
  if (!png.startsWith('data:image/png;base64,') || png.length < 64) {
    throw new Error('Browser gagal menghasilkan gambar diagram.');
  }
  const { jsPDF } = await import('jspdf');
  const M = 12, diagramTop = 34, footerSpace = 17;
  const fit = (w: number, h: number) =>
    Math.min((w - 2 * M - 2) / image.width, (h - diagramTop - footerSpace - 2) / image.height);
  const orientation = mode === 'auto'
    ? (fit(297, 210) > fit(210, 297) ? 'landscape' : 'portrait')
    : mode;
  const pdf = new jsPDF({ orientation, unit: 'mm', format: 'a4', compress: true });
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight();
  const inner = W - 2 * M, diagramH = H - diagramTop - footerSpace;
  const title = name.replace(/\s+/g, ' ').trim() || 'Untitled Workflow';
  const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date());
  const areaCount = nodes.filter(node => node.type === 'area').length;

  pdf.setProperties({ title, subject: 'Workflow diagram', creator: 'Workflow Designer' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8); pdf.setTextColor('#4f46e5');
  pdf.text('WORKFLOW DESIGNER', M, 12);
  pdf.setFontSize(16); pdf.setTextColor('#0f172a');
  let displayTitle = title;
  if (pdf.getTextWidth(title) > inner) {
    while (displayTitle.length && pdf.getTextWidth(`${displayTitle}...`) > inner) displayTitle = displayTitle.slice(0, -1);
    displayTitle = `${displayTitle.trimEnd()}...`;
  }
  pdf.text(displayTitle, M, 21);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8); pdf.setTextColor('#64748b');
  pdf.text(`${nodes.length - areaCount} node  |  ${areaCount} area  |  ${edges.length} koneksi`, M, 27);
  pdf.text(date, W - M, 27, { align: 'right' });

  pdf.setDrawColor('#e2e8f0'); pdf.setFillColor('#f8fafc'); pdf.setLineWidth(0.25);
  pdf.roundedRect(M, diagramTop, inner, diagramH, 2, 2, 'FD');
  const ratio = fit(W, H);
  const w = image.width * ratio, h = image.height * ratio;
  pdf.addImage(png, 'PNG', (W - w) / 2, diagramTop + (diagramH - h) / 2, w, h, undefined, 'FAST');
  pdf.text(`A4 ${orientation}`, M, H - 9);
  pdf.text('1 / 1', W - M, H - 9, { align: 'right' });
  pdf.save(`${safeFilename(name)}.pdf`);
}

const fmtDate = (s?: string) =>
  s ? new Date(s).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-';

/* ================================================================
   CUSTOM NODE
================================================================ */
function WfNodeView({ data, selected }: NodeProps<WfNode>) {
  const cfg = visual(data);
  const symbol = data.kind === 'start' || data.kind === 'end' || data.kind === 'decision';
  return (
    <div className={`wf-node wf-kind-${data.kind}${selected ? ' is-sel' : ''}`}
      data-tone={data.simTone} style={{ '--c': cfg.color } as CSSProperties}
      title={[data.label, data.description].filter(Boolean).join(' / ')}>
      <Handle type="source" position={Position.Top} id="t" />
      <Handle type="source" position={Position.Left} id="l" />
      {data.kind === 'org' ? (
        <div className="wf-org">
          <div className="wf-org-role">{data.jabatan || 'Jabatan'}</div>
          <div className="wf-org-name">{data.label || 'Nama'}</div>
          {data.description ? <ul>{data.description.split('\n').filter(t => t.trim()).map((t, i) => <li key={i}>{t}</li>)}</ul> : null}
        </div>
      ) : symbol ? (
        <>
          <svg className="wf-symbol" viewBox="0 0 56 56" aria-hidden="true">
            {data.kind === 'decision' ? (
              <><path className="wf-symbol-outline" d="M28 2 54 28 28 54 2 28Z" />
                <path className="wf-symbol-mark" d="m21 21 14 14m0-14L21 35" /></>
            ) : (
              <circle className="wf-symbol-outline" cx="28" cy="28" r={data.kind === 'end' ? 24 : 25}
                style={{ strokeWidth: data.kind === 'end' ? 4 : 2 }} />
            )}
          </svg>
          <div className="wf-symbol-label">{data.label || cfg.label}</div>
          {data.kind === 'decision' && data.branchIssue
            ? <span className="wf-node-warn" title={data.branchIssue} aria-label={data.branchIssue}>!</span> : null}
        </>
      ) : (
        <>
          <div className="wf-node-icon">{cfg.icon}</div>
          <div className="wf-node-body">
            <div className="wf-node-kind">{cfg.label}</div>
            <div className="wf-node-title">{data.label || 'Untitled'}</div>
            {data.description ? <div className="wf-node-desc">{data.description}</div> : null}
          </div>
        </>
      )}
      <Handle type="source" position={Position.Right} id="r" />
      <Handle type="source" position={Position.Bottom} id="b" />
    </div>
  );
}

function AreaNodeView({ data, selected }: NodeProps<WfNode>) {
  const area = data.area ?? { kind: 'plc' as const, color: AREA_PRESETS[0].color, opacity: 12 };
  const preset = AREA_PRESETS.find(p => p.kind === area.kind) ?? AREA_PRESETS[0];
  return (
    <>
      <NodeResizer color={area.color} isVisible={selected}
        minWidth={AREA_MIN_W} maxWidth={AREA_MAX_W}
        minHeight={AREA_MIN_H} maxHeight={AREA_MAX_H} />
      <div className={`wf-area${selected ? ' is-sel' : ''}`}
        style={{ '--area-color': area.color, '--area-opacity': `${area.opacity}%` } as CSSProperties}
        title={[data.label, data.description || preset.description].filter(Boolean).join(' / ')}>
        <div className="wf-area-label">
          <span className="wf-area-swatch" />
          <strong>{data.label || preset.label}</strong>
          <span>{preset.kind.toUpperCase()}</span>
        </div>
        {data.description ? <div className="wf-area-description">{data.description}</div> : null}
      </div>
    </>
  );
}

const EDGE_COLORS = { active: '#2563eb', visited: '#0f766e', muted: '#94a3b8', normal: '#64748b' };
const edgeColor = (tone?: SimTone, selected?: boolean) => selected ? EDGE_COLORS.active : EDGE_COLORS[tone ?? 'normal'];
/** Token bergerak di sepanjang edge; dikontrol JS agar bisa di-pause / resume. */
function EdgeToken({ path, ms, paused }: { path: string; ms: number; paused: boolean }) {
  const pathRef = useRef<SVGPathElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  const elapsed = useRef(0);
  useEffect(() => {
    const el = pathRef.current, dot = dotRef.current;
    if (!el || !dot) return;
    const place = () => {
      const len = el.getTotalLength();
      const pt = el.getPointAtLength(len * Math.min(1, elapsed.current / Math.max(1, ms)));
      dot.setAttribute('cx', String(pt.x)); dot.setAttribute('cy', String(pt.y)); dot.style.opacity = '1';
    };
    place();
    if (paused) return;
    let raf = 0, last = performance.now();
    const tick = (t: number) => {
      elapsed.current += t - last; last = t; place();
      if (elapsed.current < ms) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [path, ms, paused]);
  return (
    <g pointerEvents="none">
      <path ref={pathRef} d={path} fill="none" stroke="none" />
      <circle ref={dotRef} className="wf-token" r="5" fill="#2563eb" stroke="white" strokeWidth="1.5" style={{ opacity: 0 }} />
    </g>
  );
}
function FlowEdge(props: EdgeProps<WfEdge>) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerStart, markerEnd, data, selected } = props;
  const [path, lx, ly] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 8 });
  const tone = data?.simTone;
  const motion = data?.motion;
  return (
    <>
      <BaseEdge id={id} path={path} markerStart={markerStart} markerEnd={markerEnd} interactionWidth={18}
        style={{ stroke: edgeColor(tone, selected), strokeWidth: selected || tone === 'active' ? 2.8 : 1.8,
          opacity: tone === 'muted' ? 0.4 : 1, strokeDasharray: tone === 'muted' ? '5 5' : undefined }} />
      {motion && <EdgeToken key={motion.key} path={path} ms={motion.ms} paused={motion.paused} />}
      {data?.label ? (
        <EdgeLabelRenderer>
          <div className={`wf-edge-label nodrag nopan${selected ? ' is-sel' : ''}`} data-tone={tone} data-branch={data.branch}
            style={{ transform: `translate(-50%,-50%) translate(${lx}px,${ly}px)` }}>
            {data.label}
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}
// WAJIB di luar komponen agar referensi stabil (hindari warning React Flow)
const nodeTypes: NodeTypes = { wf: WfNodeView, area: AreaNodeView };
const edgeTypes: EdgeTypes = { flow: FlowEdge };

/* ================================================================
   SIMULATION: runtime state only, never persisted with the graph
================================================================ */
type Branch = 'YES' | 'NO';
type SimPhase = 'node' | 'decision' | 'edge' | 'done' | 'error';
type Run = {
  phase: SimPhase; startId: string; nodeId: string; edgeId?: string; message?: string;
  steps: number; visitedNodes: Set<string>; visitedEdges: Set<string>; choices: Map<string, string>;
};
const MAX_STEPS = 250;
const branchOf = (label?: string): Branch | undefined => {
  const key = label?.trim().toUpperCase();
  if (key === 'YES' || key === 'YA' || key === 'TRUE' || key === 'OK') return 'YES';
  if (key === 'NO' || key === 'TIDAK' || key === 'FALSE' || key === 'NG') return 'NO';
};
function buildGraph(nodes: WfNode[], edges: WfEdge[]) {
  const functionNodes = nodes.filter(n => n.type !== 'area');
  const byNode = new Map(functionNodes.map(n => [n.id, n] as const));
  const byEdge = new Map<string, WfEdge>();
  const outgoing = new Map<string, WfEdge[]>();
  const incoming = new Set<string>();
  for (const e of edges) {
    if (!byNode.has(e.source) || !byNode.has(e.target)) continue;
    byEdge.set(e.id, e);
    const list = outgoing.get(e.source);
    if (list) list.push(e); else outgoing.set(e.source, [e]);
    incoming.add(e.target);
  }
  const starts = functionNodes.filter(n => n.data.kind === 'start');
  const roots = functionNodes.filter(n => !incoming.has(n.id) && n.data.kind !== 'end' && n.data.kind !== 'org');
  return { byNode, byEdge, outgoing, starts, roots };
}
type Graph = ReturnType<typeof buildGraph>;
function startCandidates(graph: Graph) {
  return graph.starts.length ? graph.starts : graph.roots.length === 1 ? graph.roots : [];
}
function beginRun(id: string): Run {
  return { phase: 'node', startId: id, nodeId: id, steps: 0,
    visitedNodes: new Set([id]), visitedEdges: new Set(), choices: new Map() };
}
function decisionBranches(graph: Graph, nodeId: string) {
  const list = graph.outgoing.get(nodeId) ?? [];
  const yes = list.filter(e => branchOf(e.data?.label) === 'YES');
  const no = list.filter(e => branchOf(e.data?.label) === 'NO');
  return list.length === 2 && yes.length === 1 && no.length === 1 ? { YES: yes[0], NO: no[0] } : null;
}
const failRun = (run: Run, message: string): Run => ({ ...run, phase: 'error', message });
function followEdge(run: Run, edge: WfEdge): Run {
  if (run.steps >= MAX_STEPS) return failRun(run, `Simulasi dihentikan setelah ${MAX_STEPS} koneksi. Periksa loop pada diagram.`);
  return { ...run, phase: 'edge', edgeId: edge.id, steps: run.steps + 1 };
}
function advanceRun(run: Run, graph: Graph): Run {
  if (run.phase === 'edge') {
    const edge = run.edgeId ? graph.byEdge.get(run.edgeId) : undefined;
    if (!edge) return failRun(run, 'Koneksi tidak ditemukan.');
    return { ...run, phase: 'node', nodeId: edge.target, edgeId: undefined,
      visitedNodes: new Set([...run.visitedNodes, edge.target]), visitedEdges: new Set([...run.visitedEdges, edge.id]) };
  }
  if (run.phase !== 'node') return run;
  const node = graph.byNode.get(run.nodeId);
  if (!node) return failRun(run, 'Node tidak ditemukan.');
  if (node.data.kind === 'end') return { ...run, phase: 'done', message: `End tercapai: ${node.data.label || 'End'}.` };
  if (node.data.kind === 'decision') {
    if (!decisionBranches(graph, node.id)) return failRun(run, `Decision "${node.data.label}" harus memiliki tepat dua koneksi keluar: satu YES dan satu NO.`);
    return { ...run, phase: 'decision' };
  }
  const outgoing = graph.outgoing.get(node.id) ?? [];
  if (outgoing.length === 0) return { ...run, phase: 'done', message: `Jalur berakhir di "${node.data.label}" tanpa node End.` };
  if (outgoing.length > 1) return failRun(run, `Node "${node.data.label}" memiliki lebih dari satu koneksi keluar. Gunakan Decision untuk percabangan.`);
  return followEdge(run, outgoing[0]);
}
function chooseBranch(run: Run, graph: Graph, branch: Branch): Run {
  if (run.phase !== 'decision') return run;
  const edge = decisionBranches(graph, run.nodeId)?.[branch];
  if (!edge) return failRun(run, 'Koneksi Decision tidak valid.');
  const next = followEdge(run, edge);
  return next.phase === 'edge' ? { ...next, choices: new Map(run.choices).set(run.nodeId, edge.id) } : next;
}
function reachable(graph: Graph, startId: string, choices?: Run['choices']) {
  const nodes = new Set<string>(), edges = new Set<string>(), pending = [startId];
  while (pending.length) {
    const id = pending.pop()!;
    if (nodes.has(id)) continue;
    nodes.add(id);
    if (graph.byNode.get(id)?.data.kind === 'end') continue;
    const chosen = choices?.get(id);
    for (const e of graph.outgoing.get(id) ?? []) {
      if (chosen && chosen !== e.id) continue;
      edges.add(e.id);
      if (!nodes.has(e.target)) pending.push(e.target);
    }
  }
  return { nodes, edges };
}
/* ================================================================
   FLOATING POPUPS (animate mode): menempel ke node & ikut pan/zoom
================================================================ */
function AnchoredCard({
  node,
  width,
  className,
  label,
  children,
}: {
  node: WfNode;
  width: number;
  className?: string;
  label: string;
  children: ReactNode;
}) {
  const { x, y, zoom } = useViewport();

  const [paneSize, setPaneSize] = useState({
    width: 800,
    height: 600,
  });

  useEffect(() => {
    const pane = document.querySelector<HTMLElement>('.wf-canvas');

    if (!pane) return;

    const updateSize = () => {
      const rect = pane.getBoundingClientRect();

      setPaneSize({
        width: Math.max(0, rect.width),
        height: Math.max(0, rect.height),
      });
    };

    updateSize();

    const observer = new ResizeObserver(() => {
      updateSize();
    });

    observer.observe(pane);

    return () => {
      observer.disconnect();
    };
  }, []);

  const paneW = paneSize.width;
  const paneH = paneSize.height;

  const cardW = Math.max(
    0,
    Math.min(width, paneW - 16)
  );

  const nodeW = (node.measured?.width ?? 196) * zoom;

  const sx = node.position.x * zoom + x;
  const sy = node.position.y * zoom + y;

  let left = sx + nodeW + 14;

  if (left + cardW > paneW - 8) {
    left = sx - cardW - 14;
  }

  left = clamp(
    left,
    8,
    Math.max(8, paneW - cardW - 8)
  );

  const top = clamp(
    sy - 8,
    8,
    Math.max(8, paneH - 160)
  );

  return (
    <div
      role="dialog"
      aria-label={label}
      className={`wf-float nodrag nopan ${className ?? ''}`}
      style={{
        left,
        top,
        width: cardW,
        maxHeight: Math.max(0, paneH - top - 8),
      }}
    >
      {children}
    </div>
  );
}

type NodeInfo = {
  node: WfNode; status: string; tone?: SimTone; area?: string;
  incoming: { id: string; peer: string; label: string }[];
  outgoing: { id: string; peer: string; label: string; side: string }[];
};
const STATUS_TEXT: Record<SimTone | 'idle', string> = {
  active: 'Sedang aktif', visited: 'Sudah dilewati', muted: 'Tidak dilewati (cabang lain)', idle: 'Belum dilewati',
};

function NodeInfoCard({ info, paused, canResume, onResume, onClose }: {
  info: NodeInfo; paused: boolean; canResume: boolean; onResume: () => void; onClose: () => void;
}) {
  const { node } = info, cfg = visual(node.data);
  return (
    <AnchoredCard node={node} width={300} className="wf-info" label={`Informasi ${node.data.label}`}>
      <div className="wf-float-head">
        <span className="wf-info-kind" style={{ '--c': cfg.color } as CSSProperties}>{cfg.icon}{node.data.jabatan || cfg.label}</span>
        <button type="button" className="wf-icon-btn" aria-label="Tutup informasi" onClick={onClose}>
          <Ico d="M6 6l12 12M18 6 6 18" />
        </button>
      </div>
      <h4 className="wf-info-title">{node.data.label || 'Untitled'}</h4>
      {node.data.description ? <p className="wf-info-desc">{node.data.description}</p>
        : <p className="wf-info-desc wf-muted">Tidak ada deskripsi.</p>}
      <dl className="wf-info-grid">
        <dt>Status</dt><dd><span className="wf-status-dot" data-tone={info.tone ?? 'idle'} />{info.status}</dd>
        {info.area && <><dt>Area</dt><dd>{info.area}</dd></>}
        <dt>Masuk</dt>
        <dd>{info.incoming.length ? info.incoming.map(c => <div key={c.id}>{c.peer}{c.label ? <em> · {c.label}</em> : null}</div>) : '—'}</dd>
        <dt>Keluar</dt>
        <dd>{info.outgoing.length ? info.outgoing.map(c => <div key={c.id}>
          {c.label ? <b className="wf-branch-pill" data-branch={branchOf(c.label)}>{c.label}</b> : null} {c.peer}
          <em> · {c.side}</em></div>) : '—'}</dd>
        <dt>ID</dt><dd className="wf-mono">{node.id}</dd>
      </dl>
      {paused && canResume && (
        <button type="button" className="wf-btn sm primary wf-block" onClick={onResume}>Lanjutkan simulasi</button>
      )}
    </AnchoredCard>
  );
}

function DecisionPopup({ node, yesTarget, noTarget, onChoose, onStop }: {
  node: WfNode; yesTarget: string; noTarget: string;
  onChoose: (branch: Branch) => void; onStop: () => void;
}) {
  return (
    <AnchoredCard node={node} width={290} className="wf-decision-pop" label={`Decision ${node.data.label}`}>
      <div className="wf-decision-kicker">Decision · pilih jalur</div>
      <h4 className="wf-info-title">{node.data.label || 'Decision'}</h4>
      {node.data.description && <p className="wf-info-desc">{node.data.description}</p>}
      <div className="wf-branch-options">
        <button type="button" className="wf-btn wf-yes" onClick={() => onChoose('YES')}>
          <strong>YES</strong><span>→ {yesTarget}</span>
        </button>
        <button type="button" className="wf-btn wf-no" onClick={() => onChoose('NO')}>
          <strong>NO</strong><span>→ {noTarget}</span>
        </button>
      </div>
      <div className="wf-float-foot">
        <span className="wf-muted">Shortcut: <kbd>Y</kbd> / <kbd>N</kbd></span>
        <button type="button" className="wf-btn ghost sm" onClick={onStop}>Stop</button>
      </div>
    </AnchoredCard>
  );
}

function WorkflowEditor() {
  const rf = useReactFlow<WfNode, WfEdge>();
  const canvasRef = useRef<HTMLElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [customComponents, setCustomComponents] = useState<Template[]>([]);
  const [componentQuery, setComponentQuery] = useState('');
  const [componentsOpen, setComponentsOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState({ areas: false, General: true, Organisasi: true, Others: false });
  const searchingComponents = Boolean(componentQuery.trim());
  const [draft, setDraft] = useState<Template | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [arrowMode, setArrowMode] = useState<ArrowKind | 'auto'>('auto');
  const [pdfMode, setPdfMode] = useState<PdfMode>('auto');
  const [pdfBusy, setPdfBusy] = useState(false);
  const pdfLock = useRef(false);
  const [mobilePanel, setMobilePanel] = useState<'library' | 'inspector' | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [nodes, setNodes, applyWorkflowNodeChanges] = useNodesState<WfNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<WfEdge>([]);
  /** Pop up pilih Blank Page / IoT Architecture: tampil otomatis saat load/reload page */
  const [starter, setStarter] = useState<'boot' | 'new' | null>('boot');

  /* Simpan dimensi resize Area tanpa mengubah handling drag, select, dan delete. */
  const onNodesChange = useCallback<OnNodesChange<WfNode>>((changes) => {
    const resized = new Map<string, { width: number; height: number }>();
    for (const change of changes) {
      if (change.type !== 'dimensions' || change.resizing === undefined || !change.dimensions) continue;
      const { width, height } = change.dimensions;
      if (!Number.isFinite(width) || !Number.isFinite(height)) continue;
      resized.set(change.id, {
        width: Math.round(clamp(width, AREA_MIN_W, AREA_MAX_W)),
        height: Math.round(clamp(height, AREA_MIN_H, AREA_MAX_H)),
      });
    }

    applyWorkflowNodeChanges(changes);
    if (!resized.size) return;

    setNodes((previous: WfNode[]) => {
      return previous.map((node: WfNode) => {
        if (node.type !== 'area') return node;
        const size = resized.get(node.id);
        if (!size) return node;
        const { width, height } = size;
        if (node.width === width && node.height === height &&
            node.style?.width === width && node.style?.height === height) return node;
        return { ...node, width, height, style: { ...node.style, width, height } };
      });
    });
  }, [applyWorkflowNodeChanges, setNodes]);
  const [name, setName] = useState('PCB Workflow');
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [items, setItems] = useState<WorkflowItem[]>([]);
  const [query, setQuery] = useState('');
  const [legacyAnimated, setLegacyAnimated] = useState(true); // kompatibilitas JSON lama
  const [mode, setMode] = useState<'edit' | 'animate'>('edit');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [run, setRun] = useState<Run | null>(null);
  const [startChoice, setStartChoice] = useState('');
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [paused, setPaused] = useState(false);
  const [infoId, setInfoId] = useState<string | null>(null);
  const animating = mode === 'animate';
  const [speed, setSpeed] = useState(1);
  const [busy, setBusy] = useState(false);
  const [listLoading, setListLoading] = useState(false);
  const [toast, setToast] = useState<Toast>(null);
  const [savedSnap, setSavedSnap] = useState('');

  /* ---------- toast ---------- */
  const notify = useCallback((kind: 'ok' | 'err' | 'info', text: string) => setToast({ kind, text }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  /* ---------- dirty tracking ---------- */
  const snapshot = useMemo(() => snapshotOf(name, nodes, edges, customComponents, speed, legacyAnimated), [name, nodes, edges, customComponents, speed, legacyAnimated]);
  useEffect(() => { setSavedSnap(s => s || snapshot); }, [snapshot]); // baseline awal
  const dirty = savedSnap !== '' && snapshot !== savedSnap;

  /* ---------- list ---------- */
  const refresh = useCallback(async () => {
    setListLoading(true);
    try {
      setItems(await api<WorkflowItem[]>('/api/workflows'));
    } catch (e) {
      notify('err', `Gagal memuat list: ${(e as Error).message}`);
    } finally {
      setListLoading(false);
    }
  }, [notify]);
  useEffect(() => { void refresh(); }, [refresh]);

  const filtered = useMemo(
    () => items.filter(i => i.name.toLowerCase().includes(query.trim().toLowerCase())),
    [items, query],
  );

  const confirmDiscard = () => !dirty || window.confirm('Ada perubahan yang belum disimpan. Lanjutkan?');

  /* ---------- connect ---------- */
  const isDecision = useCallback((id: string) => nodes.some(n => n.id === id && n.type !== 'area' && n.data.kind === 'decision'), [nodes]);
  const isValidConnection = useCallback((c: WfEdge | Connection) => {
    if (c.source === c.target || nodes.some(n => (n.id === c.source || n.id === c.target) && n.type === 'area')) return false;
    // Decision maksimal 2 cabang keluar (YES & NO)
    return !isDecision(c.source) || edges.filter(e => e.source === c.source).length < 2;
  }, [nodes, edges, isDecision]);
  const onConnect = useCallback(
    (c: Connection) => {
      if (c.source === c.target || nodes.some(n => (n.id === c.source || n.id === c.target) && n.type === 'area')) return;
      let label = '';
      if (isDecision(c.source)) {
        const out = edges.filter(e => e.source === c.source);
        if (out.length >= 2) { notify('err', 'Decision hanya boleh memiliki 2 cabang: YES dan NO.'); return; }
        label = out.some(e => branchOf(e.data?.label) === 'YES') ? 'NO' : 'YES';
      }
      const isOrg = (id: string) => nodes.some(n => n.id === id && n.data.kind === 'org');
      const arrow: ArrowKind = arrowMode !== 'auto' ? arrowMode : isOrg(c.source) && isOrg(c.target) ? 'none' : 'one';
      setEdges(es => addEdge<WfEdge>({ ...c, id: `e-${uid()}`, type: 'flow', data: { label, arrow } }, es));
    },
    [nodes, edges, isDecision, setEdges, notify, arrowMode],
  );

  /* ---------- decision branches (maks. 2: YES / NO) ---------- */
  const setDecisionBranch = useCallback((edgeId: string, branch: Branch) => {
    setEdges(es => {
      const edge = es.find(e => e.id === edgeId);
      if (!edge) return es;
      const sibling = es.filter(e => e.source === edge.source && e.id !== edgeId);
      const other = sibling.length === 1 ? sibling[0].id : null;
      const opposite: Branch = branch === 'YES' ? 'NO' : 'YES';
      return es.map(e => e.id === edgeId ? { ...e, data: { ...e.data, label: branch } }
        : e.id === other ? { ...e, data: { ...e.data, label: opposite } } : e);
    });
  }, [setEdges]);
  const swapDecision = useCallback((nodeId: string) => {
    setEdges(es => es.map(e => {
      if (e.source !== nodeId) return e;
      const b = branchOf(e.data?.label);
      return b ? { ...e, data: { ...e.data, label: b === 'YES' ? 'NO' : 'YES' } } : e;
    }));
  }, [setEdges]);
  const setEdgeSide = useCallback((edgeId: string, side: keyof typeof handles) => {
    setEdges(es => es.map(e => e.id === edgeId ? { ...e, sourceHandle: side } : e));
  }, [setEdges]);
  /** Saat node diubah menjadi Decision: beri label YES/NO otomatis bila memungkinkan. */
  const autoLabelDecision = useCallback((nodeId: string) => {
    const out = edges.filter(e => e.source === nodeId);
    if (out.length > 2) { notify('err', `Decision memiliki ${out.length} koneksi keluar. Hapus hingga tersisa 2.`); return; }
    setEdges(es => {
      const list = es.filter(e => e.source === nodeId);
      const yes = list.find(e => branchOf(e.data?.label) === 'YES');
      const no = list.find(e => branchOf(e.data?.label) === 'NO' && e.id !== yes?.id);
      if (list.length === 2 && yes && no) return es;
      const yesId = yes?.id ?? list.find(e => e.id !== no?.id)?.id;
      return es.map(e => e.source !== nodeId ? e
        : { ...e, data: { ...e.data, label: e.id === yesId ? 'YES' : 'NO' } });
    });
  }, [edges, setEdges, notify]);

  /* ---------- add node ---------- */
  const addNode = useCallback(
    (entry: Template, position?: { x: number; y: number }) => {
      const pos = position ?? (() => {
        const el = canvasRef.current?.getBoundingClientRect();
        const center = el ? { x: el.left + el.width / 2, y: el.top + el.height / 2 } : { x: 400, y: 300 };
        const p = rf.screenToFlowPosition(center);
        return { x: p.x - 90 + Math.random() * 40, y: p.y - 30 + Math.random() * 40 };
      })();
      const id = `n-${uid()}`;
      setEdges(es => es.map(e => e.selected ? { ...e, selected: false } : e));
      setNodes(ns => [
        ...ns.map(n => ({ ...n, selected: false })),
        { id, type: 'wf', position: pos, selected: true, data: { label: entry.kind === 'org' ? 'Nama Karyawan' : entry.label, ...(entry.kind === 'org' ? { jabatan: entry.label } : {}), kind: entry.kind, description: entry.description, ...(!entry.id.startsWith('base-') ? { component: entry } : {}) } },
      ]);
    },
    [rf, setNodes, setEdges],
  );

  const addArea = useCallback(
    (preset: AreaPreset, position?: { x: number; y: number }) => {
      const pos = position ?? (() => {
        const el = canvasRef.current?.getBoundingClientRect();
        const center = el ? { x: el.left + el.width / 2, y: el.top + el.height / 2 } : { x: 400, y: 300 };
        const p = rf.screenToFlowPosition(center);
        return { x: p.x - 210 + Math.random() * 30, y: p.y - 120 + Math.random() * 30 };
      })();
      const id = `area-${uid()}`;
      setEdges(es => es.map(e => e.selected ? { ...e, selected: false } : e));
      setNodes(ns => [
        ...ns.map(n => ({ ...n, selected: false })),
        { id, type: 'area', position: pos, selected: true, connectable: false, zIndex: -1,
          width: AREA_W, height: AREA_H, style: { width: AREA_W, height: AREA_H },
          data: { label: preset.label, kind: 'process', description: preset.description,
            area: { kind: preset.kind, color: preset.color, opacity: 12 } } },
      ]);
    },
    [rf, setNodes, setEdges],
  );

  const groups = useMemo(() => [
    { name: 'General' as const, entries: [...LIBRARY[0].entries, ...customComponents] },
    { name: 'Organisasi' as const, entries: ORG_TEMPLATES },
    { name: 'Others' as const, entries: LIBRARY.slice(1).flatMap(g => g.entries) },
  ], [customComponents]);
  const templateCategories = useMemo(() => new Map(
    LIBRARY.flatMap(g => g.entries.map(t => [t.id, g.name] as const)),
  ), []);
  const filteredAreaPresets = useMemo(() => {
    const q = componentQuery.trim().toLowerCase();
    return AREA_PRESETS.filter(p => `${p.label} ${p.kind} ${p.description}`.toLowerCase().includes(q));
  }, [componentQuery]);
  const templates = useMemo(() => new Map(groups.flatMap(g => g.entries.map(t => [t.id, t] as const))), [groups]);
  const onDragOver = useCallback((e: DragEvent) => {
    if (!e.dataTransfer.types.includes('application/wf-template') && !e.dataTransfer.types.includes('application/wf-area')) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
  }, []);
  const onDrop = useCallback((e: DragEvent) => {
    const area = AREA_PRESETS.find(p => p.id === e.dataTransfer.getData('application/wf-area'));
    if (area) {
      e.preventDefault();
      const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addArea(area, { x: p.x - 210, y: p.y - 120 });
      return;
    }
    const entry = templates.get(e.dataTransfer.getData('application/wf-template'));
    if (!entry) return;
    e.preventDefault();
    const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    addNode(entry, { x: p.x - 90, y: p.y - 28 });
  }, [rf, addArea, addNode, templates]);
  const saveTemplate = () => {
    if (!draft?.label.trim()) return notify('err', 'Nama komponen wajib diisi');
    const exists = customComponents.some(t => t.id === draft.id);
    if (!exists && customComponents.length >= MAX_CUSTOM) return notify('err', 'Maksimal 100 template custom per workflow.');
    const entry = { ...draft, label: draft.label.trim(), description: draft.description.trim() };
    setCustomComponents(prev => exists ? prev.map(t => t.id === entry.id ? entry : t) : [...prev, entry]);
    setDraft(null);
    notify('ok', 'Template tersedia di library workflow.');
  };
  const selectAll = useCallback(() => {
    setNodes(ns => ns.map(n => ({ ...n, selected: true })));
    setEdges(es => es.map(e => ({ ...e, selected: true })));
  }, [setNodes, setEdges]);
  const selectedNodes = nodes.filter(n => n.selected);
  const selectedEdges = edges.filter(e => e.selected);
  const selectionCount = selectedNodes.length + selectedEdges.length;
  const selNode = selectedNodes.length === 1 && !selectedEdges.length ? selectedNodes[0] : undefined;
  const selEdge = selectedEdges.length === 1 && !selectedNodes.length ? selectedEdges[0] : undefined;
  const selectedArea = selNode?.type === 'area'
    ? selNode.data.area ?? { kind: 'plc' as const, color: AREA_PRESETS[0].color, opacity: 12 }
    : undefined;
  const patchNode = (id: string, patch: Partial<WfData>) =>
    setNodes(ns => ns.map(n => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)));
  const patchEdge = (id: string, patch: Partial<FlowEdgeData>) =>
    setEdges(es => es.map(e => (e.id === id ? { ...e, data: { ...e.data, ...patch } } : e)));

  const deleteSelected = () => {
    const nodeIds = new Set(nodes.filter(n => n.selected).map(n => n.id));
    setNodes(ns => ns.filter(n => !n.selected));
    setEdges(es => es.filter(e => !e.selected && !nodeIds.has(e.source) && !nodeIds.has(e.target)));
  };
  const duplicateNode = (n: WfNode) => {
    const id = `${n.type === 'area' ? 'area' : 'n'}-${uid()}`;
    setEdges(es => es.map(e => e.selected ? { ...e, selected: false } : e));
    setNodes(ns => [
      ...ns.map(x => ({ ...x, selected: false })),
      { ...n, id, selected: true, position: { x: n.position.x + 40, y: n.position.y + 40 },
        ...(n.type === 'area' ? (() => {
          const width = Math.round(nodeDimension(n, 'width', AREA_W)), height = Math.round(nodeDimension(n, 'height', AREA_H));
          return { width, height, style: { ...n.style, width, height } };
        })() : { style: n.style ? { ...n.style } : undefined }),
        data: { ...n.data, ...(n.data.area ? { area: { ...n.data.area } } : {}) } },
    ]);
  };

  /* ---------- simulation and derived canvas ---------- */
  const graph = useMemo(() => buildGraph(nodes, edges), [nodes, edges]);
  const starts = useMemo(() => startCandidates(graph), [graph]);
  const startId = starts.length === 1 ? starts[0].id : starts.some(n => n.id === startChoice) ? startChoice : '';
  const running = run?.phase === 'node' || run?.phase === 'edge' || run?.phase === 'decision';
  const runStart = run?.startId;
  const choices = run?.choices;
  const basePath = useMemo(() => runStart ? reachable(graph, runStart) : null, [graph, runStart]);
  const allowedPath = useMemo(() => runStart && choices?.size ? reachable(graph, runStart, choices) : null, [graph, runStart, choices]);
  const activeNode = run ? graph.byNode.get(run.nodeId) : undefined;
  const activeEdge = run?.phase === 'edge' && run.edgeId ? graph.byEdge.get(run.edgeId) : undefined;
  const branches = run?.phase === 'decision' ? decisionBranches(graph, run.nodeId) : null;
  const edgeMs = Math.round(850 / playbackSpeed);
  const nodeMs = Math.round(450 / playbackSpeed);
  /* Timer per langkah; sisa waktu disimpan agar Pause → Resume melanjutkan (bukan mengulang) */
  const stepClock = useRef<{ run: Run | null; elapsed: number }>({ run: null, elapsed: 0 });
  useEffect(() => {
    if (!animating || paused || !run || (run.phase !== 'node' && run.phase !== 'edge')) return;
    if (stepClock.current.run !== run) stepClock.current = { run, elapsed: 0 };
    const duration = run.phase === 'edge' ? edgeMs : nodeMs;
    const started = performance.now();
    const timer = window.setTimeout(() => setRun(current => current === run ? advanceRun(current, graph) : current),
      Math.max(0, duration - stepClock.current.elapsed));
    return () => {
      window.clearTimeout(timer);
      if (stepClock.current.run === run) stepClock.current.elapsed += performance.now() - started;
    };
  }, [animating, paused, run, graph, edgeMs, nodeMs]);
  const canPause = run?.phase === 'node' || run?.phase === 'edge';
  const startRun = () => { if (startId) { setPaused(false); setRun(beginRun(startId)); } };
  const stopRun = () => { setPaused(false); setRun(null); };
  const togglePause = useCallback(() => { if (canPause) setPaused(p => !p); }, [canPause]);
  const chooseDecision = useCallback((branch: Branch) => {
    setPaused(false);
    setRun(current => current ? chooseBranch(current, graph, branch) : current);
  }, [graph]);
  const changeMode = (next: 'edit' | 'animate') => {
    if (busy || next === mode) return;
    setRun(null);
    setPaused(false);
    setInfoId(null);
    setMobilePanel(null);
    if (next === 'animate') {
      setPlaybackSpeed(speed);
      if (startId) setRun(beginRun(startId));
    }
    setMode(next);
  };
  const decisionIssues = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of graph.byNode.values()) {
      if (n.data.kind !== 'decision') continue;
      const out = graph.outgoing.get(n.id) ?? [];
      if (out.length !== 2) map.set(n.id, `Decision butuh tepat 2 cabang (saat ini ${out.length}).`);
      else if (!decisionBranches(graph, n.id)) map.set(n.id, 'Tentukan cabang mana YES dan mana NO.');
    }
    return map;
  }, [graph]);
  const renderNodes = useMemo<WfNode[]>(() => {
    if (!animating) return nodes.map(n => {
      const issue = decisionIssues.get(n.id);
      return issue || n.data.branchIssue ? { ...n, data: { ...n.data, branchIssue: issue } } : n;
    });
    return nodes.map(n => {
      if (n.type === 'area') return { ...n, selected: false, data: { ...n.data, simTone: undefined } };
      const tone: SimTone | undefined = run?.nodeId === n.id ? 'active'
        : allowedPath && basePath?.nodes.has(n.id) && !allowedPath.nodes.has(n.id) ? 'muted'
        : run?.visitedNodes.has(n.id) ? 'visited' : undefined;
      return { ...n, selected: false, data: { ...n.data, simTone: tone } };
    });
  }, [nodes, animating, run, basePath, allowedPath, decisionIssues]);
  const areaCount = nodes.filter(n => n.type === 'area').length;
  const functionNodeCount = nodes.length - areaCount;
  const renderEdges = useMemo<WfEdge[]>(() => edges.map(e => {
    const active = animating && run?.phase === 'edge' && run.edgeId === e.id;
    const tone: SimTone | undefined = !animating ? undefined : active ? 'active'
      : allowedPath && basePath?.edges.has(e.id) && !allowedPath.edges.has(e.id) ? 'muted'
      : run?.visitedEdges.has(e.id) ? 'visited' : undefined;
    const selected = !animating && e.selected;
    const branch = graph.byNode.get(e.source)?.data.kind === 'decision' ? branchOf(e.data?.label) : undefined;
    return { ...e, type: 'flow', selected,
      markerStart: e.data?.arrow === 'two' ? { type: MarkerType.ArrowClosed, width: 18, height: 18, color: edgeColor(tone, selected) } : undefined,
      markerEnd: e.data?.arrow === 'none' ? undefined : { type: MarkerType.ArrowClosed, width: 18, height: 18, color: edgeColor(tone, selected) },
      data: { ...e.data, simTone: tone, branch, motion: active && run ? { key: run.steps, ms: edgeMs, paused } : undefined } };
  }), [edges, animating, run, basePath, allowedPath, edgeMs, paused, graph]);

  /* ---------- node info popup (animate mode) ---------- */
  const nodeInfo = useMemo<NodeInfo | null>(() => {
    if (!animating || !infoId) return null;
    const node = nodes.find(n => n.id === infoId && n.type !== 'area');
    if (!node) return null;
    const tone = renderNodes.find(n => n.id === infoId)?.data.simTone;
    const w = node.measured?.width ?? 196, h = node.measured?.height ?? 62;
    const cx = node.position.x + w / 2, cy = node.position.y + h / 2;
    const area = nodes.find(a => a.type === 'area' && cx >= a.position.x && cy >= a.position.y
      && cx <= a.position.x + nodeDimension(a, 'width', 420) && cy <= a.position.y + nodeDimension(a, 'height', 240));
    const labelOf = (id: string) => graph.byNode.get(id)?.data.label || 'Node';
    return {
      node, tone, status: STATUS_TEXT[tone ?? 'idle'], area: area?.data.label,
      incoming: edges.filter(e => e.target === node.id).map(e => ({ id: e.id, peer: labelOf(e.source), label: e.data?.label ?? '' })),
      outgoing: edges.filter(e => e.source === node.id).map(e => ({ id: e.id, peer: labelOf(e.target), label: e.data?.label ?? '',
        side: HANDLE_LABEL[readHandle(e.sourceHandle) ?? 'r'] })),
    };
  }, [animating, infoId, nodes, edges, renderNodes, graph]);
  const openNodeInfo = useCallback((_: unknown, node: WfNode) => {
    if (node.type === 'area') return;
    setInfoId(id => id === node.id ? null : node.id);
    if (run?.phase === 'node' || run?.phase === 'edge') setPaused(true); // auto-pause agar mudah dijelaskan
  }, [run]);
  const simulationMessage = run?.message ?? (paused && canPause ? 'Dijeda — klik Resume atau tekan Space.'
    : run?.phase === 'decision' ? 'Menunggu pilihan YES / NO.'
    : activeEdge ? `${activeNode?.data.label ?? 'Node'} → ${graph.byNode.get(activeEdge.target)?.data.label ?? 'Node'}`
    : activeNode ? `Aktif: ${activeNode.data.label || 'Node'}`
    : !starts.length ? 'Tambahkan node Start di mode Edit.'
    : starts.length > 1 && !startId ? 'Pilih node Start, lalu klik Run.'
    : 'Klik Run untuk memulai dari awal.');
  /* ---------- save / update ---------- */
  const save = useCallback(
    async (asNew = false) => {
      const trimmed = name.trim();
      if (!trimmed) return notify('err', 'Nama workflow wajib diisi');
      setBusy(true);
      try {
        const flow_data: FlowData = {
          ...serialize(nodes, edges),
          customComponents,
          viewport: rf.getViewport(),
          simulation: { speed, animated: legacyAnimated },
        };
        const body = JSON.stringify({ name: trimmed, flow_data });
        const headers = { 'Content-Type': 'application/json' };
        const res =
          currentId && !asNew
            ? await api<WorkflowItem>(`/api/workflows?id=${encodeURIComponent(currentId)}`, { method: 'PUT', headers, body })
            : await api<WorkflowItem>('/api/workflows', { method: 'POST', headers, body });
        setCurrentId(res.id);
        setSavedSnap(snapshotOf(trimmed, nodes, edges, customComponents, speed, legacyAnimated));
        if (trimmed !== name) setName(latest => latest === name ? trimmed : latest);
        notify('ok', currentId && !asNew ? 'Workflow diperbarui' : 'Workflow tersimpan');
        await refresh();
      } catch (e) {
        notify('err', (e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [name, nodes, edges, rf, speed, legacyAnimated, currentId, customComponents, notify, refresh],
  );

  /* ---------- load ---------- */
  const applyFlow = (flow: FlowData, title: string, id: string | null, imported = false) => {
    const custom = flow.customComponents ?? [], nextSpeed = flow.simulation?.speed ?? 1, nextPlaying = flow.simulation?.animated ?? true;
    setRun(null); setPaused(false); setInfoId(null); setStartChoice(''); setMode('edit');
    setNodes(flow.nodes); setEdges(flow.edges); setName(title); setCurrentId(id);
    setCustomComponents(custom); setDraft(null); setSpeed(nextSpeed); setLegacyAnimated(nextPlaying);
    setSavedSnap(imported ? 'import-pending' : snapshotOf(title, flow.nodes, flow.edges, custom, nextSpeed, nextPlaying));
    window.setTimeout(() => {
      if (flow.viewport) void rf.setViewport(flow.viewport);
      else void rf.fitView({ padding: 0.2, duration: 250 });
    }, 60);
  };
  const load = async (id: string, edit = false) => {
    if (busy) return;
    if (id === currentId) { if (edit) { nameRef.current?.focus(); nameRef.current?.select(); } return; }
    if (!confirmDiscard()) return;
    setBusy(true);
    try {
      const row = await api<WorkflowDetail>(`/api/workflows?id=${encodeURIComponent(id)}`);
      applyFlow(normalizeFlow(row.flow_data), row.name, row.id);
      if (edit) { nameRef.current?.focus(); nameRef.current?.select(); }
      notify('info', edit ? 'Edit workflow, lalu klik Update.' : `Loaded: ${row.name}`);
    } catch (e) { notify('err', (e as Error).message); }
    finally { setBusy(false); }
  };
  const remove = async (item: WorkflowItem) => {
    if (busy || !window.confirm(`Hapus workflow "${item.name}"? File JSON di bucket juga akan dihapus.`)) return;
    try {
      await api(`/api/workflows?id=${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      if (item.id === currentId) setCurrentId(null);
      notify('ok', 'Workflow dihapus');
      await refresh();
    } catch (e) {
      notify('err', (e as Error).message);
    }
  };

  const newFlow = () => {
    if (busy || !confirmDiscard()) return;
    setStarter('new');
  };
  const chooseStarter = (kind: StarterKind) => {
    if (kind === 'iot') {
      applyFlow(iotArchitectureFlow(), 'IoT Architecture', null);
      notify('info', 'Template IoT Architecture dimuat. Klik Save untuk menyimpan.');
    } else {
      applyFlow({ nodes: [], edges: [], customComponents: starter === 'new' ? customComponents : [] }, 'Untitled Workflow', null);
    }
    setStarter(null);
  };
  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ version: 2, name, flow_data: { ...serialize(nodes, edges), customComponents,
      viewport: rf.getViewport(), simulation: { speed, animated: legacyAnimated } } }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url; a.download = `${safeFilename(name)}.json`;
    document.body.append(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importJson = async (file: File) => {
    if (busy) return;
    setBusy(true);
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran JSON maksimal 5 MB.');
      const parsed = obj(JSON.parse((await file.text()).replace(/^\uFEFF/, '')));
      if (!parsed) throw new Error('Format JSON tidak valid.');
      const flow = normalizeFlow(parsed.flow_data ?? parsed, true);
      if (!confirmDiscard()) return;
      applyFlow(flow, txt(parsed.name, 120).trim() || file.name.replace(/\.json$/i, '').slice(0, 120) || 'Imported Workflow', null, true);
      notify('info', 'Workflow diimpor sebagai draft baru. Klik Save untuk menyimpan.');
    } catch (e) { notify('err', (e as Error).message); }
    finally { setBusy(false); }
  };
  const exportPdf = async () => {
    if (pdfLock.current) return;
    pdfLock.current = true;
    setPdfBusy(true);
    try {
      await downloadWorkflowPdf(name, nodes, edges, pdfMode);
      notify('ok', 'PDF diunduh.');
    }
    catch (e) { notify('err', `PDF gagal: ${e instanceof Error ? e.message : 'Kesalahan tidak diketahui.'}`); }
    finally { pdfLock.current = false; setPdfBusy(false); }
  };
  /* ---------- keyboard: Ctrl/Cmd + S ---------- */
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (animating || starter) return;
      const target = e.target instanceof Element ? e.target : null;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && canvasRef.current?.contains(target)
        && !target?.closest('input,textarea,select,[contenteditable]:not([contenteditable=false])')) {
        e.preventDefault(); selectAll();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!busy) void save(false);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [save, busy, selectAll, animating, starter]);

  /* ---------- keyboard (animate): Space = pause/resume, Y/N = decision, Esc = tutup info ---------- */
  const branchesForKeys = run?.phase === 'decision' ? decisionBranches(graph, run.nodeId) : null;
  useEffect(() => {
    if (!animating) return;
    const h = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (e.ctrlKey || e.metaKey || e.altKey || target?.closest('input,textarea,select,button,[contenteditable]:not([contenteditable=false])')) return;
      const key = e.key.toLowerCase();
      if (key === ' ' && canPause) { e.preventDefault(); togglePause(); }
      else if (branchesForKeys && (key === 'y' || key === 'n')) { e.preventDefault(); chooseDecision(key === 'y' ? 'YES' : 'NO'); }
      else if (key === 'escape' && infoId) setInfoId(null);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [animating, canPause, togglePause, branchesForKeys, chooseDecision, infoId]);

  /* ---------- starter popup: Esc = batal (hanya saat dibuka dari tombol New) ---------- */
  useEffect(() => {
    if (starter !== 'new') return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setStarter(null); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [starter]);

  /* ---------- warn on unload ---------- */
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  /* ================================================================
     RENDER
  ================================================================ */
  return (
    <div className="wf-app" data-mode={mode} data-theme={animating ? theme : 'light'}>
      <style>{CSS}</style>

      {/* ---------- HEADER ---------- */}
      <header className="wf-header">
        <div className="wf-brand">
          <span className="wf-logo"><Ico d="M5 5h5v5H5zM14 14h5v5h-5zM10 7.5h4a2 2 0 0 1 2 2V14" /></span>
          <div>
            <div className="wf-brand-title">Workflow Designer</div>
            <div className="wf-brand-sub">{currentId ? `ID ${currentId.slice(0, 8)}` : 'Belum disimpan'}</div>
          </div>
        </div>

        <div className="wf-name">
          <input ref={nameRef} aria-label="Workflow name" value={name} maxLength={120} readOnly={animating}
            onChange={e => setName(e.target.value)} placeholder="Nama workflow" />
          <span className={`wf-badge ${dirty ? 'warn' : 'ok'}`}>{dirty ? 'Unsaved' : currentId ? 'Saved' : 'Draft'}</span>
        </div>

        <div className="wf-mode-switch" role="group" aria-label="Mode workflow">
          <button type="button" className="wf-btn sm" aria-pressed={!animating} onClick={() => changeMode('edit')}>Edit</button>
          <button type="button" className="wf-btn sm" aria-pressed={animating} disabled={busy} onClick={() => changeMode('animate')}>Animate</button>
        </div>
        <div className="wf-actions">
          <button type="button" className="wf-btn ghost" disabled={busy} onClick={newFlow}>New</button>
          <button type="button" className="wf-btn ghost" disabled={busy} onClick={() => fileRef.current?.click()}>Import JSON</button>
          <button type="button" className="wf-btn ghost" onClick={exportJson}>Export JSON</button>
          <div className="wf-pdf-actions">
            <select aria-label="Orientasi PDF A4" value={pdfMode} onChange={e => setPdfMode(e.target.value as PdfMode)}>
              <option value="auto">A4 Auto</option><option value="portrait">A4 Portrait</option><option value="landscape">A4 Landscape</option>
            </select>
            <button type="button" className="wf-btn" disabled={pdfBusy} onClick={() => void exportPdf()}>{pdfBusy ? 'Exporting…' : 'Export PDF'}</button>
          </div>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden
            onChange={e => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ''; }} />
          {currentId && (
            <button type="button" className="wf-btn" disabled={busy} onClick={() => void save(true)}>Save as new</button>
          )}
          <button type="button" className="wf-btn primary" disabled={busy} onClick={() => void save(false)}>
            {busy ? 'Saving…' : currentId ? 'Update' : 'Save'}
          </button>
        </div>
      </header>

      <nav className="wf-mobile-nav" aria-label="Editor panels">
        <button type="button" className="wf-btn sm" aria-expanded={mobilePanel === 'library' && componentsOpen}
          onClick={() => {
            const close = mobilePanel === 'library' && componentsOpen;
            setComponentsOpen(!close); setMobilePanel(close ? null : 'library');
          }}>Components</button>
        <button type="button" className="wf-btn sm" aria-expanded={mobilePanel === 'library' && !componentsOpen}
          onClick={() => {
            const close = mobilePanel === 'library' && !componentsOpen;
            setComponentsOpen(false); setMobilePanel(close ? null : 'library');
          }}>Saved Workflows</button>
        <button type="button" className="wf-btn sm" aria-expanded={mobilePanel === 'inspector'} onClick={() => setMobilePanel(p => p === 'inspector' ? null : 'inspector')}>Inspector</button>
      </nav>
      <div className="wf-body">
        {/* ---------- LEFT SIDEBAR ---------- */}
        <aside className={`wf-side${mobilePanel === 'library' ? ' wf-open' : ''}`}>
          <section>
            <div className="wf-list-head"><h3>Components</h3>
              <button type="button" className="wf-btn sm" aria-controls="wf-component-library" aria-expanded={componentsOpen}
                onClick={() => setComponentsOpen(v => !v)}>{componentsOpen ? 'Hide' : 'Show'}</button>
            </div>
            <div id="wf-component-library" hidden={!componentsOpen}>
              <div className="wf-library-tools">
                <button type="button" className="wf-btn sm" onClick={() => {
                  setComponentQuery(''); setOpenGroups(g => ({ ...g, General: true }));
                  setDraft(makeTemplate(`custom-${uid()}`, '', 'process'));
                }}>+ Custom</button>
              </div>
              <input className="wf-search" aria-label="Cari komponen" placeholder="Cari komponen…" value={componentQuery} onChange={e => setComponentQuery(e.target.value)} />
              {draft && <form className="wf-custom-form" onSubmit={e => { e.preventDefault(); saveTemplate(); }}>
                <label className="wf-field">Nama template<input required maxLength={80} value={draft.label} onChange={e => setDraft({ ...draft, label: e.target.value })} /></label>
                <label className="wf-field">Tipe dasar<select value={draft.kind} onChange={e => setDraft({ ...draft, kind: kindOf(e.target.value) })}>
                  {KIND_KEYS.map(k => <option key={k} value={k}>{KINDS[k].label}</option>)}
                </select></label>
                <label className="wf-field">Deskripsi default<textarea rows={2} maxLength={1000} value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} /></label>
                <label className="wf-field">Warna<input type="color" value={draft.color} onChange={e => setDraft({ ...draft, color: e.target.value })} /></label>
                <div className="wf-row"><button type="submit" className="wf-btn primary sm">Save template</button><button type="button" className="wf-btn sm" onClick={() => setDraft(null)}>Batal</button></div>
              </form>}
              <p className="wf-hint">Klik atau drag komponen ke canvas.</p>
              <details className="wf-group" open={searchingComponents ? filteredAreaPresets.length > 0 : openGroups.areas}>
                <summary onClick={e => {
                  e.preventDefault();
                  if (!searchingComponents) setOpenGroups(g => ({ ...g, areas: !g.areas }));
                }}>Area Markers <span>{filteredAreaPresets.length}</span></summary>
                {filteredAreaPresets.map(area => <div key={area.id} className="wf-template-row">
                  <button type="button" className="wf-pal-item wf-area-palette" draggable title={area.description}
                    style={{ '--c': area.color } as CSSProperties}
                    onDragStart={e => { e.dataTransfer.setData('application/wf-area', area.id); e.dataTransfer.effectAllowed = 'copy'; }}
                    onClick={() => { addArea(area); setMobilePanel(null); }}>
                    <span className="wf-pal-icon"><Ico d="M4 5h16v14H4z" /></span>
                    <span className="wf-pal-text">{area.label}</span>
                  </button>
                </div>)}
              </details>
              {groups.map(g => {
                const q = componentQuery.trim().toLowerCase();
                const entries = g.entries.filter(t => `${g.name} ${templateCategories.get(t.id) ?? 'Custom'} ${t.label} ${t.description}`.toLowerCase().includes(q));
                return <details key={g.name} className="wf-group" open={searchingComponents ? entries.length > 0 : openGroups[g.name]}>
                  <summary onClick={e => {
                    e.preventDefault();
                    if (!searchingComponents) setOpenGroups(state => ({ ...state, [g.name]: !state[g.name] }));
                  }}>{g.name} <span>{entries.length}</span></summary>
                  {entries.map(t => <div key={t.id} className="wf-template-row">
                    <button type="button" className="wf-pal-item" draggable title={t.description || t.label}
                      style={{ '--c': t.color } as CSSProperties}
                      onDragStart={e => { e.dataTransfer.setData('application/wf-template', t.id); e.dataTransfer.effectAllowed = 'copy'; }}
                      onClick={() => { addNode(t); setMobilePanel(null); }}>
                      <span className={`wf-pal-icon wf-pal-${t.kind}`}>{KINDS[t.kind].icon}</span><span className="wf-pal-text">{t.label}</span>
                    </button>
                    {t.id.startsWith('custom-') && <><button type="button" className="wf-btn sm" aria-label={`Edit ${t.label}`} onClick={() => setDraft(t)}>Edit</button>
                      <button type="button" className="wf-btn sm danger" aria-label={`Hapus template ${t.label}`} onClick={() => { setCustomComponents(prev => prev.filter(x => x.id !== t.id)); if (draft?.id === t.id) setDraft(null); }}>×</button></>}
                  </div>)}
                </details>;
              })}
              {searchingComponents && !filteredAreaPresets.length && !groups.some(g => g.entries.some(t =>
                `${g.name} ${templateCategories.get(t.id) ?? 'Custom'} ${t.label} ${t.description}`.toLowerCase().includes(componentQuery.trim().toLowerCase())
              )) && <p className="wf-hint" role="status">Komponen tidak ditemukan.</p>}
            </div>
          </section>
          <section className="wf-list-sec">
            <div className="wf-list-head">
              <h3>Saved Workflows <span className="wf-count">{items.length}</span></h3>
              <button type="button" className="wf-icon-btn" title="Refresh" onClick={() => void refresh()}>
                <Ico d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
              </button>
            </div>
            <input className="wf-search" placeholder="Cari workflow…" value={query} onChange={e => setQuery(e.target.value)} />
            <div className="wf-list">
              {listLoading && <div className="wf-empty">Loading…</div>}
              {!listLoading && filtered.length === 0 && <div className="wf-empty">Belum ada workflow</div>}
              {!listLoading && filtered.map(i => (
                <div key={i.id} className={`wf-item${i.id === currentId ? ' active' : ''}`}>
                  <button type="button" className="wf-item-main" disabled={busy} onClick={() => { void load(i.id); setMobilePanel(null); }}>
                    <span className="wf-item-name">{i.name}</span>
                    <span className="wf-item-date">{fmtDate(i.updated_at ?? i.created_at)}</span>
                  </button>
                  <button type="button" className="wf-btn sm ghost" disabled={busy} onClick={() => { void load(i.id, true); setMobilePanel(null); }}>Edit</button>
                  <button type="button" className="wf-icon-btn danger" disabled={busy} aria-label={`Hapus ${i.name}`} title="Hapus" onClick={() => void remove(i)}>
                    <Ico d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </aside>

        {/* ---------- CANVAS ---------- */}
        <main ref={canvasRef} tabIndex={0} aria-label="Workflow canvas" className="wf-canvas" onDrop={animating ? undefined : onDrop} onDragOver={animating ? undefined : onDragOver}>
          <ReactFlow<WfNode, WfEdge>
            nodes={renderNodes}
            edges={renderEdges}
            onNodesChange={onNodesChange}
            onEdgesChange={animating ? undefined : onEdgesChange}
            onConnect={animating ? undefined : onConnect}
            isValidConnection={isValidConnection}
            onNodeClick={animating ? openNodeInfo : undefined}
            onPaneClick={() => { canvasRef.current?.focus({ preventScroll: true }); if (animating) setInfoId(null); }}
            nodesDraggable={!animating}
            nodesConnectable={!animating}
            elementsSelectable={!animating}
            nodesFocusable={!animating}
            edgesFocusable={!animating}
            className={animating && theme === 'dark' ? 'dark' : undefined}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            connectionMode={ConnectionMode.Loose}
            selectionOnDrag={!animating && selectMode}
            selectionMode={SelectionMode.Partial}
            panOnDrag={!animating && selectMode ? [1, 2] : true}
            connectionLineStyle={{ stroke: '#6366f1', strokeWidth: 2 }}
            deleteKeyCode={animating ? null : ['Backspace', 'Delete']}
            snapToGrid
            snapGrid={[10, 10]}
            fitView
            fitViewOptions={{ padding: 0.25 }}
            onlyRenderVisibleElements={false}
            minZoom={0.2}
            maxZoom={2}
            proOptions={{ hideAttribution: true }}
          >
            {!animating && <Background variant={BackgroundVariant.Dots} gap={18} size={1.2} color="#cbd5e1" />}
            <Controls position="bottom-left" showInteractive={!animating} />
            {!animating && <MiniMap pannable zoomable position="bottom-right"
              nodeColor={n => nodeColor(n.data as WfData)}
              maskColor="rgba(241,245,249,0.7)" />}
            <Panel position="top-center">
              <div className="wf-sim">
                {animating ? <>
                  {starts.length > 1 && <label className="wf-start-select">Start
                    <select value={startId} disabled={running} onChange={e => { setStartChoice(e.target.value); setRun(null); }}>
                      <option value="">Pilih node</option>
                      {starts.map(n => <option key={n.id} value={n.id}>{n.data.label || 'Start'} ({n.id.slice(-6)})</option>)}
                    </select>
                  </label>}
                  <button type="button" className="wf-btn sm primary" disabled={!startId || running}
                    onClick={startRun}>{run ? 'Replay' : 'Run'}</button>
                  <button type="button" className={`wf-btn sm wf-pause${paused && canPause ? ' is-paused' : ''}`} disabled={!canPause}
                    aria-pressed={paused && canPause} title="Space" onClick={togglePause}>
                    <Ico d={paused && canPause ? 'M8 5v14l11-7z' : 'M8 5h3v14H8zM13 5h3v14h-3z'} fill />
                    {paused && canPause ? 'Resume' : 'Pause'}
                  </button>
                  <button type="button" className="wf-btn sm" disabled={!run} onClick={stopRun}>{running ? 'Stop' : 'Reset'}</button>
                  <label className="wf-speed">Speed
                    <input type="range" min={0.25} max={3} step={0.25} value={playbackSpeed} disabled={running}
                      onChange={e => setPlaybackSpeed(Number(e.target.value))} />
                    <b>{playbackSpeed.toFixed(2)}×</b>
                  </label>
                  <button type="button" className="wf-btn sm" aria-pressed={theme === 'dark'}
                    onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')}>Dark mode</button>
                </> : <>
                  <button type="button" className={`wf-btn sm ${selectMode ? 'primary' : ''}`} aria-pressed={selectMode}
                    onClick={() => setSelectMode(v => !v)}>{selectMode ? 'Select mode' : 'Pan mode'}</button>
                  <button type="button" className="wf-btn sm" onClick={selectAll} disabled={!nodes.length && !edges.length}>Select all</button>
                  <label className="wf-start-select">Konektor
                    <select value={arrowMode} onChange={e => setArrowMode(e.target.value as ArrowKind | 'auto')}>
                      <option value="auto">Otomatis</option>
                      {Object.entries(ARROWS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </label>
                  <span className="wf-stat">{functionNodeCount} functions · {areaCount} areas · {edges.length} edges</span>
                </>}
                <button type="button" className="wf-btn sm ghost" onClick={() => void rf.fitView({ padding: 0.25, duration: 300 })}>Fit</button>
              </div>
              {animating && <div className="wf-sim-status" data-error={run?.phase === 'error'} data-paused={paused && canPause} role="status">
                {simulationMessage}<span className="wf-sim-hint"> · Klik node untuk detail</span></div>}
            </Panel>
          </ReactFlow>
          {animating && nodeInfo && !(branches && activeNode?.id === nodeInfo.node.id) && (
            <NodeInfoCard info={nodeInfo} paused={paused} canResume={canPause}
              onResume={() => setPaused(false)} onClose={() => setInfoId(null)} />
          )}
          {animating && branches && activeNode && <DecisionPopup key={activeNode.id} node={activeNode}
            yesTarget={graph.byNode.get(branches.YES.target)?.data.label || 'Node'}
            noTarget={graph.byNode.get(branches.NO.target)?.data.label || 'Node'}
            onChoose={chooseDecision} onStop={stopRun} />}
        </main>

        {/* ---------- RIGHT INSPECTOR ---------- */}
        <aside className={`wf-inspector${mobilePanel === 'inspector' ? ' wf-open' : ''}`}>
          {selectionCount > 1 ? <>
            <h3>Selection</h3><div className="wf-meta">{selectedNodes.length} nodes · {selectedEdges.length} connections</div>
            <button type="button" className="wf-btn danger" onClick={() => { if (window.confirm(`Hapus ${selectionCount} item terpilih?`)) deleteSelected(); }}>Delete selected</button>
          </> : selNode ? (
            <>
              <h3>{selectedArea ? 'Area Marker' : 'Node'}</h3>
              <label className="wf-field">{selNode.data.kind === 'org' ? 'Nama' : 'Label'}
                <input maxLength={120} value={selNode.data.label} onChange={e => patchNode(selNode.id, { label: e.target.value })} />
              </label>
              {selectedArea ? <>
                <label className="wf-field">Area type
                  <select value={selectedArea.kind} onChange={e => {
                    const kind = areaKindOf(e.target.value);
                    const preset = AREA_PRESETS.find(p => p.kind === kind) ?? AREA_PRESETS[0];
                    patchNode(selNode.id, { area: { ...selectedArea, kind, color: preset.color } });
                  }}>
                    {AREA_PRESETS.map(p => <option key={p.kind} value={p.kind}>{p.label}</option>)}
                  </select>
                </label>
                <label className="wf-field">Background color
                  <input type="color" value={selectedArea.color}
                    onChange={e => patchNode(selNode.id, { area: { ...selectedArea, color: e.target.value } })} />
                </label>
                <label className="wf-field">Background intensity: {selectedArea.opacity}%
                  <input type="range" min={4} max={35} step={1} value={selectedArea.opacity}
                    onChange={e => patchNode(selNode.id, { area: { ...selectedArea, opacity: Number(e.target.value) } })} />
                </label>
              </> : <label className="wf-field">Type
                <select value={selNode.data.kind} onChange={e => {
                  const kind = kindOf(e.target.value);
                  patchNode(selNode.id, { kind });
                  if (kind === 'decision') autoLabelDecision(selNode.id);
                }}>
                  {KIND_KEYS.map(k => <option key={k} value={k}>{KINDS[k].label}</option>)}
                </select>
              </label>}
              {!selectedArea && selNode.data.kind === 'decision' && (() => {
                const out = edges.filter(e => e.source === selNode.id);
                const yesEdge = out.find(e => branchOf(e.data?.label) === 'YES');
                const noEdge = out.find(e => branchOf(e.data?.label) === 'NO');
                const issue = decisionIssues.get(selNode.id);
                const targetOf = (e: WfEdge) => nodes.find(n => n.id === e.target)?.data.label || 'Node';
                const optionText = (e: WfEdge) => `${HANDLE_LABEL[readHandle(e.sourceHandle) ?? 'r']} → ${targetOf(e)}`;
                return (
                  <div className="wf-decision-box">
                    <div className="wf-list-head"><h3>Cabang Decision <span className="wf-count">{out.length}/2</span></h3>
                      <button type="button" className="wf-btn sm" disabled={out.length !== 2} onClick={() => swapDecision(selNode.id)}>Tukar ⇄</button>
                    </div>
                    <div className={`wf-decision-state${issue ? ' bad' : ' good'}`}>{issue ?? 'Valid: 1 cabang YES dan 1 cabang NO.'}</div>
                    {out.length === 0 && <p className="wf-hint">Tarik koneksi dari titik Decision ke node tujuan. Koneksi pertama otomatis YES, kedua NO.</p>}
                    {out.length > 0 && out.length <= 2 && <>
                      <label className="wf-field"><span><b className="wf-branch-pill" data-branch="YES">YES</b> diarahkan ke</span>
                        <select value={yesEdge?.id ?? ''} onChange={e => e.target.value && setDecisionBranch(e.target.value, 'YES')}>
                          {!yesEdge && <option value="">— pilih koneksi —</option>}
                          {out.map(e => <option key={e.id} value={e.id}>{optionText(e)}</option>)}
                        </select>
                      </label>
                      <label className="wf-field"><span><b className="wf-branch-pill" data-branch="NO">NO</b> diarahkan ke</span>
                        <select value={noEdge?.id ?? ''} onChange={e => e.target.value && setDecisionBranch(e.target.value, 'NO')}>
                          {!noEdge && <option value="">— pilih koneksi —</option>}
                          {out.map(e => <option key={e.id} value={e.id}>{optionText(e)}</option>)}
                        </select>
                      </label>
                    </>}
                    {out.map(e => {
                      const b = branchOf(e.data?.label);
                      return (
                        <div key={e.id} className="wf-branch-row">
                          <b className="wf-branch-pill" data-branch={b}>{b ?? '?'}</b>
                          <span className="wf-branch-target" title={targetOf(e)}>{targetOf(e)}</span>
                          <select aria-label={`Sisi keluar cabang ${b ?? ''}`} value={readHandle(e.sourceHandle) ?? 'r'}
                            onChange={ev => setEdgeSide(e.id, ev.target.value as keyof typeof handles)}>
                            {HANDLE_KEYS.map(h => <option key={h} value={h}>{HANDLE_LABEL[h]}</option>)}
                          </select>
                          <button type="button" className="wf-icon-btn danger" aria-label="Hapus cabang" title="Hapus cabang"
                            onClick={() => setEdges(es => es.filter(x => x.id !== e.id))}>
                            <Ico d="M6 6l12 12M18 6 6 18" />
                          </button>
                        </div>
                      );
                    })}
                    {out.length > 2 && <p className="wf-hint">Hapus koneksi hingga tersisa 2 cabang.</p>}
                  </div>
                );
              })()}
              {selNode.data.kind === 'org' && <label className="wf-field">Jabatan
                <input maxLength={120} value={selNode.data.jabatan ?? ''} onChange={e => patchNode(selNode.id, { jabatan: e.target.value })} />
              </label>}
              <label className="wf-field">{selNode.data.kind === 'org' ? 'Tugas (satu per baris)' : 'Description'}
                <textarea rows={4} maxLength={1000} value={selNode.data.description ?? ''}
                  onChange={e => patchNode(selNode.id, { description: e.target.value })} />
              </label>
              <div className="wf-meta">ID: {selNode.id}<br />X: {Math.round(selNode.position.x)} · Y: {Math.round(selNode.position.y)}
                {selectedArea && <><br />W: {Math.round(nodeDimension(selNode, 'width', 420))} · H: {Math.round(nodeDimension(selNode, 'height', 240))}</>}
              </div>
              {selectedArea && <p className="wf-hint">Tarik handle di tepi area untuk mengubah ukuran. Area tidak dapat dihubungkan dengan edge.</p>}
              <div className="wf-row">
                <button type="button" className="wf-btn" onClick={() => duplicateNode(selNode)}>Duplicate</button>
                <button type="button" className="wf-btn danger" onClick={deleteSelected}>Delete</button>
              </div>
            </>
          ) : selEdge ? (
            <>
              <h3>Connection</h3>
              <label className="wf-field">Jenis konektor
                <select value={selEdge.data?.arrow ?? 'one'} onChange={e => patchEdge(selEdge.id, { arrow: arrowOf(e.target.value) })}>
                  {Object.entries(ARROWS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              {graph.byNode.get(selEdge.source)?.data.kind === 'decision' ? <>
                <label className="wf-field">Cabang Decision
                  <select value={branchOf(selEdge.data?.label) ?? ''}
                    onChange={e => e.target.value && setDecisionBranch(selEdge.id, e.target.value as Branch)}>
                    {!branchOf(selEdge.data?.label) && <option value="">— pilih —</option>}
                    <option value="YES">YES</option><option value="NO">NO</option>
                  </select>
                </label>
                <label className="wf-field">Sisi keluar dari Decision
                  <select value={readHandle(selEdge.sourceHandle) ?? 'r'} onChange={e => setEdgeSide(selEdge.id, e.target.value as keyof typeof handles)}>
                    {HANDLE_KEYS.map(h => <option key={h} value={h}>{HANDLE_LABEL[h]}</option>)}
                  </select>
                </label>
                <p className="wf-hint">Cabang lain otomatis menjadi kebalikannya (YES ⇄ NO).</p>
              </> : <label className="wf-field">Label
                <input maxLength={120} value={selEdge.data?.label ?? ''} placeholder="contoh: scan / insert"
                  onChange={e => patchEdge(selEdge.id, { label: e.target.value })} />
              </label>}
              <div className="wf-meta">
                {nodes.find(n => n.id === selEdge.source)?.data.label} → {nodes.find(n => n.id === selEdge.target)?.data.label}
              </div>
              <button type="button" className="wf-btn danger" onClick={deleteSelected}>Delete connection</button>
            </>
          ) : (
            <div className="wf-guide">
              <h3>Inspector</h3>
              <p>Pilih node atau garis untuk mengedit.</p>
              <ul>
                <li>Tarik dari titik node ke node lain untuk koneksi</li>
                <li><kbd>Delete</kbd> hapus item terpilih</li>
                <li>Aktifkan Select mode, lalu drag di area kosong</li>
                  <li><kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>A</kbd> saat canvas fokus untuk memilih semua</li>
                <li><kbd>Ctrl</kbd> + <kbd>S</kbd> simpan</li>
              </ul>
            </div>
          )}
        </aside>
      </div>

      {starter && (
        <div className="wf-starter-backdrop">
          <div className="wf-starter" role="dialog" aria-modal="true" aria-labelledby="wf-starter-title">
            <div className="wf-starter-head">
              <div>
                <h2 id="wf-starter-title">Mulai Workflow Baru</h2>
                <p>Pilih kanvas kosong atau template arsitektur IoT default.</p>
              </div>
              {starter === 'new' && (
                <button type="button" className="wf-icon-btn" aria-label="Tutup" title="Tutup (Esc)" onClick={() => setStarter(null)}>
                  <Ico d="M6 6l12 12M18 6 6 18" />
                </button>
              )}
            </div>
            <div className="wf-starter-grid">
              <button type="button" className="wf-starter-card" autoFocus onClick={() => chooseStarter('blank')}>
                <span className="wf-starter-preview blank" aria-hidden="true"><Ico d="M12 5v14M5 12h14" /></span>
                <strong>Blank Page</strong>
                <span>Kanvas kosong. Tambahkan komponen dan Area Marker sendiri.</span>
              </button>
              <button type="button" className="wf-starter-card iot" onClick={() => chooseStarter('iot')}>
                <span className="wf-starter-preview iot" aria-hidden="true">
                  <i style={{ '--c': '#16a34a' } as CSSProperties} /><i style={{ '--c': '#2563eb' } as CSSProperties} />
                  <i style={{ '--c': '#9333ea' } as CSSProperties} /><i style={{ '--c': '#ea580c' } as CSSProperties} />
                </span>
                <strong>IoT Architecture Default</strong>
                <span className="wf-starter-tags">
                  {['PLC', 'Node-RED', 'API', 'Server', 'Database', 'Dashboard', 'SCADA', 'ChatBot'].map(t => <em key={t}>{t}</em>)}
                </span>
              </button>
            </div>
            <p className="wf-starter-foot">Workflow tersimpan tetap bisa dibuka dari panel <b>Saved Workflows</b>.</p>
          </div>
        </div>
      )}

      {toast && <div className={`wf-toast ${toast.kind}`} role="status">{toast.text}</div>}
    </div>
  );
}

export default function WorkflowPage() {
  return (
    <ReactFlowProvider>
      <WorkflowEditor />
    </ReactFlowProvider>
  );
}

/* ================================================================
   STYLES (light, clean)
================================================================ */
const CSS = `
.wf-app{--bg:#f8fafc;--panel:#fff;--line:#e2e8f0;--text:#0f172a;--muted:#64748b;--pri:#4f46e5;--pri-h:#4338ca;
  height:100dvh;display:flex;flex-direction:column;background:var(--bg);color:var(--text);
  font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:13px}
.wf-app *{box-sizing:border-box}
.wf-header{display:flex;align-items:center;gap:16px;padding:10px 16px;background:var(--panel);border-bottom:1px solid var(--line)}
.wf-brand{display:flex;align-items:center;gap:10px;min-width:190px}
.wf-logo{width:34px;height:34px;border-radius:9px;display:grid;place-items:center;color:#fff;background:linear-gradient(135deg,#6366f1,#2563eb)}
.wf-brand-title{font-weight:600;font-size:14px}
.wf-brand-sub{color:var(--muted);font-size:11px}
.wf-name{flex:1;display:flex;align-items:center;gap:8px;max-width:460px}
.wf-name input{flex:1;border:1px solid var(--line);border-radius:8px;padding:8px 10px;font-size:14px;font-weight:500;background:#fff;color:var(--text)}
.wf-name input:focus,.wf-field input:focus,.wf-field select:focus,.wf-field textarea:focus,.wf-search:focus{outline:2px solid #c7d2fe;border-color:var(--pri)}
.wf-badge{font-size:11px;padding:3px 8px;border-radius:99px;font-weight:600;white-space:nowrap}
.wf-badge.ok{background:#ecfdf5;color:#047857}
.wf-badge.warn{background:#fffbeb;color:#b45309}
.wf-actions{margin-left:auto;display:flex;gap:6px;flex-wrap:wrap}
.wf-btn{border:1px solid var(--line);background:#fff;color:var(--text);padding:7px 12px;border-radius:8px;font-weight:500;cursor:pointer;transition:.15s;font-size:13px}
.wf-btn:hover{border-color:#cbd5e1;background:#f1f5f9}
.wf-btn:disabled{opacity:.55;cursor:not-allowed}
.wf-btn.primary{background:var(--pri);border-color:var(--pri);color:#fff}
.wf-btn.primary:hover{background:var(--pri-h)}
.wf-btn.ghost{border-color:transparent;background:transparent}
.wf-btn.ghost:hover{background:#f1f5f9}
.wf-btn.danger{color:#dc2626;border-color:#fecaca}
.wf-btn.danger:hover{background:#fef2f2}
.wf-btn.sm{padding:5px 10px;font-size:12px}
.wf-body{flex:1;display:grid;grid-template-columns:250px 1fr 270px;min-height:0}
.wf-side,.wf-inspector{background:var(--panel);padding:14px;overflow:auto;display:flex;flex-direction:column;gap:18px}
.wf-side{border-right:1px solid var(--line)}
.wf-inspector{border-left:1px solid var(--line);gap:12px}
.wf-app h3{margin:0;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:600;display:flex;align-items:center;gap:6px}
.wf-hint{margin:4px 0 10px;color:var(--muted);font-size:12px}
.wf-palette{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.wf-pal-item{display:flex;align-items:center;gap:6px;padding:8px;border:1px solid var(--line);border-radius:8px;background:#fff;cursor:grab;font-size:12px;color:var(--text);text-align:left;transition:.15s}
.wf-pal-item:hover{border-color:var(--c);box-shadow:0 2px 8px rgba(15,23,42,.06)}
.wf-pal-icon{width:22px;height:22px;border-radius:6px;display:grid;place-items:center;color:var(--c);background:color-mix(in srgb,var(--c) 12%,white);flex-shrink:0}
.wf-list-sec{flex:1;display:flex;flex-direction:column;min-height:0}
.wf-list-head{display:flex;justify-content:space-between;align-items:center}
.wf-count{background:#eef2ff;color:var(--pri);border-radius:99px;padding:1px 7px;font-size:10px;letter-spacing:0}
.wf-search{margin:8px 0;border:1px solid var(--line);border-radius:8px;padding:7px 10px;width:100%;font-size:12px}
.wf-list{display:flex;flex-direction:column;gap:4px;overflow:auto}
.wf-item{display:flex;align-items:center;border:1px solid transparent;border-radius:8px;transition:.15s}
.wf-item:hover{background:#f8fafc;border-color:var(--line)}
.wf-item.active{background:#eef2ff;border-color:#c7d2fe}
.wf-item-main{flex:1;display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:7px 8px;background:none;border:0;cursor:pointer;text-align:left;min-width:0}
.wf-item-name{font-weight:500;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.wf-item-date{font-size:11px;color:var(--muted)}
.wf-icon-btn{border:0;background:none;color:var(--muted);padding:6px;border-radius:6px;cursor:pointer;display:grid;place-items:center}
.wf-icon-btn:hover{background:#f1f5f9;color:var(--text)}
.wf-icon-btn.danger{opacity:0}
.wf-item:hover .wf-icon-btn.danger,.wf-item.active .wf-icon-btn.danger{opacity:1}
.wf-icon-btn.danger:hover{color:#dc2626;background:#fef2f2}
.wf-empty{color:var(--muted);font-size:12px;padding:10px 4px}
.wf-canvas{position:relative;min-width:0;min-height:0}
.wf-sim{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.95);border:1px solid var(--line);border-radius:10px;padding:6px 10px;box-shadow:0 4px 14px rgba(15,23,42,.06)}
.wf-speed{display:flex;align-items:center;gap:6px;color:var(--muted);font-size:12px}
.wf-speed input{width:90px;accent-color:var(--pri)}
.wf-speed b{color:var(--text);font-weight:600;min-width:36px}
.wf-sep{width:1px;height:18px;background:var(--line)}
.wf-stat{color:var(--muted);font-size:12px;white-space:nowrap}
.wf-area{--area-color:#16a34a;--area-opacity:12%;position:relative;width:100%;height:100%;min-width:220px;min-height:140px;
  border:2px dashed var(--area-color);border-radius:14px;background:color-mix(in srgb,var(--area-color) var(--area-opacity),transparent);
  box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--area-color) 9%,transparent);transition:background .15s,border-color .15s}
.wf-area.is-sel{box-shadow:0 0 0 3px color-mix(in srgb,var(--area-color) 22%,transparent),inset 0 0 0 1px color-mix(in srgb,var(--area-color) 15%,transparent)}
.wf-area-label{position:absolute;top:10px;left:10px;display:flex;align-items:center;gap:7px;max-width:calc(100% - 20px);padding:5px 9px;
  border:1px solid color-mix(in srgb,var(--area-color) 55%,#fff);border-radius:7px;background:color-mix(in srgb,var(--area-color) 10%,#fff);
  color:#0f172a;font-size:11px;line-height:1;box-shadow:0 1px 3px #0f172a12}
.wf-area-label strong{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.wf-area-label>span:last-child{color:var(--area-color);font-size:9px;font-weight:750;letter-spacing:.08em}
.wf-area-swatch{width:9px;height:9px;border-radius:3px;background:var(--area-color);flex:0 0 auto}
.wf-area-description{position:absolute;left:12px;bottom:10px;max-width:calc(100% - 24px);padding:3px 6px;border-radius:5px;
  background:color-mix(in srgb,var(--panel) 88%,transparent);color:#475569;font-size:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wf-area-palette .wf-pal-icon{border-style:dashed;color:var(--c)}
.react-flow__node-area{min-width:220px;min-height:140px}
.wf-node{--c:#2563eb;display:flex;gap:10px;align-items:flex-start;min-width:180px;max-width:240px;padding:10px 12px;background:#fff;border:1px solid var(--line);border-left:4px solid var(--c);border-radius:10px;box-shadow:0 1px 3px rgba(15,23,42,.08);transition:box-shadow .15s,border-color .15s}
.wf-node:hover{box-shadow:0 6px 18px rgba(15,23,42,.1)}
.wf-node.is-sel{border-color:var(--c);box-shadow:0 0 0 3px color-mix(in srgb,var(--c) 22%,transparent)}
.wf-node-icon{width:30px;height:30px;border-radius:8px;display:grid;place-items:center;color:var(--c);background:color-mix(in srgb,var(--c) 12%,white);flex-shrink:0}
.wf-node-body{min-width:0}
.wf-node-kind{font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:var(--c)}
.wf-node-title{font-size:13px;font-weight:600;color:#0f172a;word-break:break-word}
.wf-node-desc{font-size:11px;color:#64748b;margin-top:2px;word-break:break-word}
.wf-node .react-flow__handle{width:9px;height:9px;background:#fff;border:2px solid var(--c);opacity:0;transition:opacity .15s}
.wf-node:hover .react-flow__handle,.wf-node.is-sel .react-flow__handle,.react-flow__handle.connectingfrom,.react-flow__handle.connectingto{opacity:1}
.wf-edge-label{position:absolute;pointer-events:all;background:#fff;border:1px solid var(--line);border-radius:6px;padding:2px 7px;font-size:11px;font-weight:500;color:#334155;box-shadow:0 1px 2px rgba(15,23,42,.06)}
.wf-edge-label.is-sel{border-color:#2563eb;color:#2563eb}
.wf-field{display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--muted);font-weight:500}
.wf-field input,.wf-field select,.wf-field textarea{border:1px solid var(--line);border-radius:8px;padding:8px 10px;font-size:13px;color:var(--text);background:#fff;font-family:inherit;resize:vertical}
.wf-meta{font-size:11px;color:var(--muted);background:#f8fafc;border:1px solid var(--line);border-radius:8px;padding:8px 10px;line-height:1.6;font-family:ui-monospace,Consolas,monospace}
.wf-row{display:flex;gap:6px}
.wf-row .wf-btn{flex:1}
.wf-guide p{color:var(--muted);margin:8px 0}
.wf-guide ul{margin:0;padding-left:16px;color:#475569;line-height:1.9;font-size:12px}
.wf-app kbd{background:#f1f5f9;border:1px solid var(--line);border-bottom-width:2px;border-radius:4px;padding:0 5px;font-size:11px;font-family:inherit}
.wf-toast{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);padding:10px 16px;border-radius:10px;color:#fff;font-weight:500;box-shadow:0 10px 30px rgba(15,23,42,.2);z-index:50;animation:wfIn .2s ease}
.wf-toast.ok{background:#059669}.wf-toast.err{background:#dc2626}.wf-toast.info{background:#334155}
@keyframes wfIn{from{opacity:0;transform:translate(-50%,8px)}to{opacity:1;transform:translate(-50%,0)}}
.react-flow__controls{box-shadow:0 2px 8px rgba(15,23,42,.08);border-radius:8px;overflow:hidden}
.react-flow__minimap{border:1px solid var(--line);border-radius:8px;overflow:hidden}
.wf-header{flex-wrap:wrap}.wf-name{min-width:180px}.wf-name input{min-width:0}
.wf-pdf-actions{display:flex;gap:4px}.wf-pdf-actions select{border:1px solid var(--line);border-radius:8px;background:#fff;color:var(--text);padding:4px}
.wf-group{border:1px solid var(--line);border-radius:8px;padding:6px;margin-bottom:6px}.wf-group summary{cursor:pointer;font-weight:600;padding:4px}.wf-group summary span{color:var(--muted);font-weight:400}
.wf-template-row{display:flex;gap:3px;margin-top:4px}.wf-template-row .wf-pal-item{flex:1;min-width:0;overflow-wrap:anywhere}.wf-template-row .wf-btn{padding:3px 5px}
.wf-library-tools{display:flex;justify-content:flex-end;margin-top:8px}
.wf-custom-form{display:grid;gap:7px;padding:8px;background:#f8fafc;border:1px solid var(--line);border-radius:8px}
.wf-list-sec{flex:0 0 auto}.wf-list{max-height:320px}.wf-icon-btn.danger{opacity:1}.wf-canvas:focus-visible{outline:2px solid #6366f1;outline-offset:-2px}
.wf-mobile-nav{display:none}.wf-sim{flex-wrap:wrap;justify-content:center}.wf-canvas .react-flow__panel.top.center{max-width:calc(100% - 12px);width:max-content}
@media (max-width:1100px){.wf-mobile-nav{display:flex;gap:6px;padding:5px 10px;background:#fff;border-bottom:1px solid var(--line)}.wf-body{grid-template-columns:1fr;position:relative}.wf-side,.wf-inspector{display:none;position:absolute;z-index:10;inset:0 auto 0 0;width:min(300px,92%);box-shadow:0 8px 22px #0f172a24}.wf-inspector{inset:0 0 0 auto}.wf-side.wf-open,.wf-inspector.wf-open{display:flex}}
@media (max-width:760px){.wf-header{gap:7px;padding:7px}.wf-brand{min-width:0}.wf-brand-sub{display:none}.wf-actions{margin-left:0}.wf-sim{gap:4px;padding:4px}.wf-stat,.wf-sep{display:none}.wf-speed input{width:50px}.wf-canvas .react-flow__minimap{display:none}}

/* BPMN-inspired canvas and read-only simulation */
.wf-app{--surface-soft:#f1f5f9;--node-border:#64748b;--active:#2563eb;--visited:#0f766e;--canvas:#fff;--error:#b91c1c}
html.dark .wf-app,.wf-app[data-theme=dark]{color-scheme:dark;--bg:#091711;--panel:#0d1d16;--line:#1e3a2d;--text:#e7f3ec;--muted:#9eb3a8;--surface-soft:#12281e;--node-border:#7fa392;--active:#34d399;--visited:#5eead4;--canvas:#07120d;--error:#fca5a5;--pri:#059669;--pri-h:#047857}
html.dark .wf-app .wf-btn:not(.primary),html.dark .wf-app .wf-name input,html.dark .wf-app .wf-field input,html.dark .wf-app .wf-field select,html.dark .wf-app .wf-field textarea,html.dark .wf-app .wf-search,html.dark .wf-app .wf-pdf-actions select,html.dark .wf-app .wf-mobile-nav,html.dark .wf-app .wf-custom-form,html.dark .wf-app .wf-starter-preview,html.dark .wf-app .wf-meta{background:var(--surface-soft);color:var(--text);border-color:var(--line)}
html.dark .wf-app .wf-area-label{background:color-mix(in srgb,var(--area-color) 22%,var(--panel));color:var(--text);border-color:var(--area-color)}
html.dark .wf-app .wf-area-description{background:color-mix(in srgb,var(--panel) 88%,transparent);color:var(--muted)}
html.dark .wf-app .react-flow{background:var(--canvas)}
html.dark .wf-app .react-flow__controls-button{background:var(--panel);border-color:var(--line);color:var(--text);fill:var(--text)}
html.dark .wf-app .react-flow__controls-button:hover{background:var(--surface-soft)}
html.dark .wf-app .react-flow__controls-button svg{fill:var(--text)}
html.dark .wf-app .react-flow__minimap{background:var(--panel);border-color:var(--line)}
html.dark .wf-app .wf-decision-box{background:rgba(245,158,11,0.1);border-color:rgba(245,158,11,0.4)}
html.dark .wf-app .wf-branch-row select{background:var(--surface-soft);color:var(--text);border-color:var(--line)}
html.dark .wf-app kbd{background:var(--surface-soft);border-color:var(--line);color:var(--text)}
html.dark .wf-app .wf-item:hover{background:var(--surface-soft)}
html.dark .wf-app .wf-item.active{background:rgba(52,211,153,0.14);border-color:rgba(52,211,153,0.35)}
html.dark .wf-app .wf-count{background:rgba(52,211,153,0.16);color:#6ee7b7}
html.dark .wf-app .wf-badge.ok{background:rgba(16,185,129,0.18);color:#6ee7b7}
html.dark .wf-app .wf-badge.warn{background:rgba(245,158,11,0.18);color:#fcd34d}
html.dark .wf-app .wf-decision-state.good{background:rgba(16,185,129,0.18);color:#6ee7b7}
html.dark .wf-app .wf-decision-state.bad{background:rgba(244,63,94,0.18);color:#fda4af}
@media (max-width:768px){.wf-app{height:calc(100dvh - 4rem)}}
.wf-mode-switch{display:inline-flex;gap:3px;padding:3px;border:1px solid var(--line);border-radius:9px;background:var(--surface-soft)}
.wf-mode-switch .wf-btn{border-color:transparent;background:transparent}
.wf-app .wf-btn[aria-pressed=true]{background:var(--panel);border-color:var(--active);color:var(--active);font-weight:650}
.wf-app .wf-btn:focus-visible,.wf-start-select select:focus-visible{outline:2px solid var(--active);outline-offset:2px}
.wf-app[data-mode=animate] .wf-body{grid-template-columns:minmax(0,1fr)}
.wf-app[data-mode=animate] :is(.wf-side,.wf-inspector,.wf-mobile-nav,.wf-actions){display:none}
.wf-app[data-mode=animate] .wf-mode-switch{margin-left:auto}
.wf-app[data-mode=animate] .wf-canvas,.wf-app[data-mode=animate] .react-flow{background:var(--canvas)}
.wf-app[data-mode=animate] .react-flow__handle{visibility:hidden;pointer-events:none}
.wf-app[data-mode=animate] .wf-edge-label{pointer-events:none}
.wf-app[data-mode=animate] .wf-name input{background:var(--panel)}
.wf-app[data-theme=dark] .wf-btn:not(.primary){background:var(--panel)}
.wf-app[data-theme=dark] .wf-btn:not(.primary):hover{background:var(--surface-soft);border-color:var(--node-border)}
.wf-app[data-theme=dark] .wf-area-label{background:color-mix(in srgb,var(--area-color) 22%,var(--panel));color:var(--text);border-color:var(--area-color)}
.wf-app[data-theme=dark] .wf-area-description{background:color-mix(in srgb,var(--panel) 85%,transparent);color:var(--muted)}
.wf-app[data-theme=dark] .react-flow__controls-button{background:var(--panel);border-color:var(--line);color:var(--text);fill:var(--text)}
.wf-app[data-theme=dark] .react-flow__controls-button:hover{background:var(--surface-soft)}
.wf-app[data-theme=dark] .react-flow__controls-button svg{fill:var(--text)}
.wf-sim{background:var(--panel);gap:7px}
.wf-start-select{display:flex;align-items:center;gap:5px;color:var(--muted);font-size:12px;min-width:0}
.wf-start-select select{min-width:0;max-width:min(160px,42vw);padding:4px 6px;border:1px solid var(--line);border-radius:6px;background:var(--panel);color:var(--text);font:inherit}
.wf-sim-status{width:fit-content;max-width:100%;margin:6px auto 0;padding:5px 10px;border:1px solid var(--line);border-radius:7px;background:var(--panel);color:var(--text);font-size:12px;text-align:center;overflow-wrap:anywhere}
.wf-sim-status[data-error=true]{color:var(--error)}
.wf-node{position:relative;width:196px;min-height:62px;padding:9px 11px;gap:8px;border:1.5px solid var(--node-border);border-radius:10px;background:var(--panel);box-shadow:none}
.wf-node:hover{box-shadow:0 2px 6px #0f172a18}
.wf-node-icon{width:25px;height:25px;border-radius:5px;background:var(--surface-soft);color:var(--c)}
.wf-node-kind{color:var(--muted);font-size:9px;letter-spacing:.08em}
.wf-node-title{color:var(--text);font-weight:650;line-height:1.3}
.wf-node-desc{color:var(--muted);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.wf-node .react-flow__handle{background:var(--panel);border-color:var(--node-border)}
.wf-node:is(.wf-kind-start,.wf-kind-end,.wf-kind-decision){display:block;width:56px;height:56px;min-width:0;min-height:0;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none}
.wf-symbol{display:block;width:100%;height:100%;overflow:visible}
.wf-symbol-outline{fill:var(--panel);stroke:var(--node-border);stroke-width:2;stroke-linejoin:round}
.wf-symbol-mark{fill:none;stroke:var(--node-border);stroke-width:2.5;stroke-linecap:round}
.wf-symbol-label{position:absolute;top:calc(100% + 4px);left:50%;transform:translateX(-50%);width:max-content;max-width:150px;padding:1px 4px;border-radius:3px;background:var(--panel);color:var(--text);font-size:11px;font-weight:650;text-align:center;line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;pointer-events:none}
.wf-node.is-sel .wf-symbol-outline,.wf-node[data-tone=active] .wf-symbol-outline{stroke:var(--active);filter:drop-shadow(0 0 3px var(--active))}
.wf-node[data-tone=active]{border-color:var(--active);box-shadow:0 0 0 3px color-mix(in srgb,var(--active) 28%,transparent)}
.wf-node[data-tone=active]:is(.wf-kind-start,.wf-kind-end,.wf-kind-decision){box-shadow:none}
.wf-node[data-tone=visited],.wf-node[data-tone=visited] .wf-symbol-outline{border-color:var(--visited);stroke:var(--visited)}
.wf-node[data-tone=muted]{opacity:.38;filter:grayscale(1)}
.wf-edge-label{background:var(--panel);color:var(--text);border-radius:4px;box-shadow:none}
.wf-edge-label[data-tone=active]{border-color:var(--active);color:var(--active)}
.wf-edge-label[data-tone=visited]{color:var(--visited)}
.wf-edge-label[data-tone=muted]{color:var(--muted);opacity:.55}
.wf-pal-item{gap:8px;border-color:transparent;background:var(--surface-soft);border-radius:6px;padding:6px 7px}
.wf-pal-item:hover{background:var(--panel);box-shadow:none}
.wf-pal-icon{width:23px;height:23px;background:var(--panel);border:1px solid var(--line);border-radius:4px}
.wf-pal-start,.wf-pal-end{border-radius:50%}.wf-pal-end{border-width:2px}
.wf-pal-text{min-width:0;font-weight:550}
.wf-group{padding:5px 6px;border-radius:7px}.wf-group summary{padding:5px 4px}
@media (max-width:480px){.wf-app[data-mode=animate] .wf-name{order:3;max-width:none;flex-basis:100%}.wf-sim{gap:4px}.wf-start-select select{max-width:105px}}

/* Animate: pause, popups, decision branches */
.wf-app[data-mode=animate] .react-flow__node-wf{cursor:pointer}
.wf-app[data-mode=animate] .wf-node:hover{box-shadow:0 0 0 3px color-mix(in srgb,var(--active) 18%,transparent)}
.wf-app[data-mode=animate] .wf-node:is(.wf-kind-start,.wf-kind-end,.wf-kind-decision):hover{box-shadow:none}
.wf-pause{display:inline-flex;align-items:center;gap:5px}
.wf-app .wf-pause.is-paused{background:#fef3c7;border-color:#f59e0b;color:#92400e}
.wf-app[data-theme=dark] .wf-pause.is-paused{background:#3b2f12;border-color:#f59e0b;color:#fcd34d}
.wf-sim-status[data-paused=true]{border-color:#f59e0b}
.wf-sim-hint{color:var(--muted)}
.wf-float{position:absolute;z-index:20;overflow:auto;padding:12px 13px;border:1px solid var(--line);border-radius:12px;background:var(--panel);color:var(--text);
  box-shadow:0 14px 40px #0f172a2e;animation:wfPop .14s ease}
@keyframes wfPop{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.wf-float-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.wf-float-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:2px;font-size:11px}
.wf-info-kind{--c:#2563eb;display:inline-flex;align-items:center;gap:5px;padding:2px 8px 2px 5px;border-radius:99px;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;
  color:var(--c);background:color-mix(in srgb,var(--c) 13%,transparent)}
.wf-info-kind svg{width:13px;height:13px}
.wf-info-title{margin:7px 0 4px;font-size:15px;font-weight:700;overflow-wrap:anywhere}
.wf-info-desc{margin:0 0 9px;color:var(--text);font-size:12px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
.wf-muted{color:var(--muted)}
.wf-info-grid{display:grid;grid-template-columns:62px 1fr;gap:5px 8px;margin:0 0 8px;padding-top:8px;border-top:1px solid var(--line);font-size:12px}
.wf-info-grid dt{color:var(--muted);font-weight:600}
.wf-info-grid dd{margin:0;min-width:0;overflow-wrap:anywhere}
.wf-info-grid em{color:var(--muted);font-style:normal}
.wf-mono{font-family:ui-monospace,Consolas,monospace;font-size:10.5px;color:var(--muted)}
.wf-status-dot{display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:50%;background:var(--muted)}
.wf-status-dot[data-tone=active]{background:var(--active)}.wf-status-dot[data-tone=visited]{background:var(--visited)}.wf-status-dot[data-tone=muted]{background:transparent;border:1.5px solid var(--muted)}
.wf-block{width:100%}
.wf-decision-pop{border-color:#d97706;border-width:1.5px}
.wf-decision-kicker{color:#d97706;font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase}
.wf-branch-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}
.wf-branch-options .wf-btn{display:flex;flex-direction:column;align-items:flex-start;gap:3px;min-width:0;padding:9px 10px;text-align:left;overflow-wrap:anywhere}
.wf-branch-options strong{font-size:14px}
.wf-branch-options span{font-size:11px;color:var(--muted)}
.wf-app .wf-btn.wf-yes{border-color:#16a34a;background:color-mix(in srgb,#16a34a 10%,var(--panel))}.wf-app .wf-btn.wf-yes strong{color:#16a34a}
.wf-app .wf-btn.wf-no{border-color:#dc2626;background:color-mix(in srgb,#dc2626 9%,var(--panel))}.wf-app .wf-btn.wf-no strong{color:#dc2626}
.wf-app .wf-btn.wf-yes:hover{background:color-mix(in srgb,#16a34a 20%,var(--panel))}.wf-app .wf-btn.wf-no:hover{background:color-mix(in srgb,#dc2626 18%,var(--panel))}
.wf-branch-pill{display:inline-block;padding:0 6px;border-radius:4px;font-size:10px;font-weight:800;letter-spacing:.04em;color:#fff;background:#94a3b8}
.wf-branch-pill[data-branch=YES]{background:#16a34a}.wf-branch-pill[data-branch=NO]{background:#dc2626}
.wf-edge-label[data-branch=YES]{border-color:#16a34a;color:#15803d;font-weight:700}
.wf-edge-label[data-branch=NO]{border-color:#dc2626;color:#b91c1c;font-weight:700}
.wf-app[data-theme=dark] .wf-edge-label[data-branch=YES]{color:#4ade80}.wf-app[data-theme=dark] .wf-edge-label[data-branch=NO]{color:#f87171}
.wf-node-warn{position:absolute;top:-6px;right:-6px;width:17px;height:17px;display:grid;place-items:center;border-radius:50%;background:#dc2626;color:#fff;font-size:11px;font-weight:800;border:2px solid var(--panel)}
.wf-decision-box{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid #fcd34d;border-radius:9px;background:#fffbeb}
.wf-decision-box .wf-field span{display:flex;align-items:center;gap:6px}
.wf-decision-state{font-size:11.5px;padding:6px 8px;border-radius:6px}
.wf-decision-state.good{background:#ecfdf5;color:#047857}.wf-decision-state.bad{background:#fef2f2;color:#b91c1c}
.wf-branch-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;align-items:center;gap:6px;font-size:12px}
.wf-branch-target{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wf-branch-row select{border:1px solid var(--line);border-radius:6px;padding:3px 4px;font-size:11.5px;background:#fff;color:var(--text)}
.wf-branch-row .wf-icon-btn{padding:4px}
@media (max-width:760px){.wf-sim-hint{display:none}}
/* Starter popup: Blank Page / IoT Architecture */
.wf-starter-backdrop{position:fixed;inset:0;z-index:60;display:grid;place-items:center;padding:16px;background:rgba(15,23,42,.45);backdrop-filter:blur(3px);animation:wfFade .15s ease}
@keyframes wfFade{from{opacity:0}to{opacity:1}}
.wf-starter{width:min(640px,100%);max-height:calc(100dvh - 32px);overflow:auto;padding:20px;border:1px solid var(--line);border-radius:14px;background:var(--panel);color:var(--text);box-shadow:0 24px 60px rgba(15,23,42,.3);animation:wfPop .16s ease}
.wf-starter-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:14px}
.wf-starter-head h2{margin:0 0 4px;font-size:17px;font-weight:700}
.wf-starter-head p{margin:0;color:var(--muted);font-size:12.5px}
.wf-starter-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.wf-starter-card{display:flex;flex-direction:column;align-items:flex-start;gap:8px;min-width:0;padding:14px;border:1.5px solid var(--line);border-radius:12px;background:var(--panel);color:var(--text);text-align:left;cursor:pointer;font:inherit;transition:border-color .15s,box-shadow .15s,transform .15s}
.wf-starter-card:hover,.wf-starter-card:focus-visible{border-color:var(--pri);box-shadow:0 0 0 3px #c7d2fe;outline:none;transform:translateY(-1px)}
.wf-starter-card strong{font-size:14px}
.wf-starter-card>span:last-child{color:var(--muted);font-size:12px;line-height:1.45}
.wf-starter-preview{width:100%;height:84px;border-radius:9px;border:1.5px dashed var(--line);background:#f8fafc}
.wf-starter-preview.blank{display:grid;place-items:center;color:var(--muted)}
.wf-starter-preview.iot{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:8px;border-style:solid}
.wf-starter-preview.iot i{border:1.5px dashed var(--c);border-radius:6px;background:color-mix(in srgb,var(--c) 12%,transparent)}
.wf-starter-tags{display:flex;flex-wrap:wrap;gap:4px}
.wf-starter-tags em{font-style:normal;font-size:10.5px;font-weight:600;padding:2px 7px;border-radius:99px;background:#eef2ff;color:#4338ca}
.wf-starter-foot{margin:14px 0 0;color:var(--muted);font-size:11.5px}
@media (max-width:520px){.wf-starter-grid{grid-template-columns:1fr}}
/* Struktur organisasi */
.wf-node.wf-kind-org{display:block;width:196px;padding:0;overflow:visible;text-align:center;border-top:4px solid var(--c)}
.wf-org{padding:8px 10px}
.wf-org-role{color:var(--c);font-size:11px;font-weight:700}
.wf-org-name{font-size:14px;font-weight:700;color:var(--text);overflow-wrap:anywhere}
.wf-org ul{margin:6px 0 0;padding:6px 0 0 14px;border-top:1px solid var(--line);text-align:left;color:var(--muted);font-size:11px;line-height:1.45;overflow-wrap:anywhere}
@media (prefers-reduced-motion:reduce){.wf-float{animation:none}.wf-token{display:none}.wf-app .wf-node,.wf-app .wf-btn{transition:none}}
`;