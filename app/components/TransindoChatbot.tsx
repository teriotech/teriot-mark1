'use client';

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Activity,
  AppWindow,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  Copy,
  Cpu,
  Download,
  Factory,
  Globe,
  GripVertical,
  ListChecks,
  Maximize2,
  Minimize2,
  Moon,
  PanelRight,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Table2,
  Trash2,
  TrendingUp,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';

type Provider = 'appverse' | 'sumopod';
type ViewMode = 'floating' | 'sidebar';
type ThemeMode = 'light' | 'dark';
type LangCode = 'id' | 'en' | 'ja' | 'ko';
type MessageRole = 'user' | 'assistant';
type DragTarget = 'button' | 'panel';
type Align = 'left' | 'center' | 'right';
type SortDir = 'asc' | 'desc';
type Tone = 'good' | 'bad' | 'warn' | 'info';

interface Message {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: number;
  isError?: boolean;
}

interface Position {
  x: number;
  y: number;
}

interface PageContext {
  url: string;
  title: string;
  content: string;
  headings: string[];
  components: string[];
}

interface QuickAction {
  label: string;
  icon: LucideIcon;
  prompt: string;
}

interface LocaleCopy {
  welcome: string;
  launcherSub: string;
  launcherUnread: string;
  online: string;
  analyzing: string;
  analyzingBubble: string;
  placeholder: string;
  hint: string;
  copy: string;
  copied: string;
  retry: string;
  latest: string;
  filter: string;
  rows: string;
  cols: string;
  noMatch: string;
  aborted: string;
  connError: string;
  aiError: string;
  responseLang: string;
  quickActions: QuickAction[];
  suggestions: QuickAction[];
  titles: {
    engineShow: string;
    engineHide: string;
    light: string;
    dark: string;
    expand: string;
    shrink: string;
    sidebar: string;
    floating: string;
    clear: string;
    close: string;
    lang: string;
  };
}

type Block =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; lines: string[] }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[]; start: number }
  | { type: 'code'; lang: string; content: string }
  | { type: 'table'; headers: string[]; aligns: Align[]; rows: string[][] }
  | { type: 'hr' };

const STORAGE_KEY = 'transai-preferences-v2';
const LANG_STORAGE_KEY = 'appLanguage';
const THEME_STORAGE_KEY = 'theme';
const LOGO_SRC = '/terra.svg';

const LANGUAGE_OPTIONS: { code: LangCode; short: string; label: string }[] = [
  { code: 'id', short: 'ID', label: 'Indonesia' },
  { code: 'en', short: 'EN', label: 'English' },
  { code: 'ja', short: 'JA', label: '日本語' },
  { code: 'ko', short: 'KO', label: '한국어' },
];

const PROVIDERS: { value: Provider; label: string }[] = [
  { value: 'appverse', label: 'Appverse' },
  { value: 'sumopod', label: 'Sumopod' },
];

const SUMOPOD_MODELS = [
  'glm-5.3-flash',
  'deepseek-v4-flash',
  'deepseek-v4.1-flash:netra',
  'qwen4-max',
  'text-embedding-3-small',
];

const LOCALES: Record<LangCode, LocaleCopy> = {
  id: {
    welcome:
      'Halo! Selamat datang di **Terra AI**, asisten cerdas Transindo.\n\n- **Summary Page:** Ringkasan instan halaman aktif\n- **Operasional:** Production Monitoring, IoT & SCADA, Maintenance, HSE\n\nPilih aksi cepat atau ketik pertanyaan Anda.',
    launcherSub: 'Smart Assistant',
    launcherUnread: 'Ada balasan baru',
    online: 'Online',
    analyzing: 'Menganalisis',
    analyzingBubble: 'Terra AI sedang menganalisis...',
    placeholder: 'Tanya Terra AI soal data atau halaman...',
    hint: 'Enter kirim • Shift+Enter baris baru • Esc tutup',
    copy: 'Salin',
    copied: 'Tersalin',
    retry: 'Coba lagi',
    latest: 'Pesan terbaru',
    filter: 'Filter...',
    rows: 'baris',
    cols: 'kolom',
    noMatch: 'Tidak ada data yang cocok dengan filter',
    aborted: 'Permintaan dihentikan. Silakan kirim ulang jika diperlukan.',
    connError: 'Terjadi kesalahan koneksi.',
    aiError: 'Gagal mendapatkan respons.',
    responseLang: 'Bahasa Indonesia',
    quickActions: [
      {
        label: 'Summary',
        icon: Sparkles,
        prompt:
          'Buatkan summary poin-poin penting dari halaman yang sedang saya buka. Jelaskan fungsi halaman, informasi utama, angka, tabel, dan komponen penting berdasarkan konteks halaman aktif.',
      },
      {
        label: 'Tabel Data',
        icon: Table2,
        prompt:
          'Tampilkan data utama dari halaman yang sedang saya buka dalam bentuk tabel markdown yang rapi dengan kolom yang relevan. Gunakan status seperti OK, NG, PASS, FAIL, atau Pending jika ada.',
      },
      {
        label: 'Angka Penting',
        icon: TrendingUp,
        prompt:
          'Sebutkan angka, KPI, dan metrik penting dari halaman yang sedang saya buka dalam bentuk tabel markdown (Metrik, Nilai, Keterangan), lalu jelaskan artinya secara singkat.',
      },
      {
        label: 'Cek Anomali',
        icon: Activity,
        prompt:
          'Analisis halaman yang sedang saya buka dan temukan anomali, data tidak wajar, atau potensi masalah. Sertakan tingkat risiko dan rekomendasi tindak lanjut.',
      },
      {
        label: 'Action Items',
        icon: ListChecks,
        prompt:
          'Buatkan daftar action items dari halaman yang sedang saya buka dalam bentuk tabel markdown (No, Item, Prioritas, Status).',
      },
    ],
    suggestions: [
      {
        label: 'Production Monitoring',
        icon: Factory,
        prompt:
          'Bantu saya memantau produksi: ringkas output, target, dan kendala dari data halaman yang sedang dibuka. Jika datanya tidak ada, sebutkan data apa yang dibutuhkan.',
      },
      {
        label: 'IoT & SCADA',
        icon: Cpu,
        prompt:
          'Bantu saya soal IoT dan SCADA: periksa status mesin, sensor, dan koneksi dari data halaman yang sedang dibuka. Jika datanya tidak ada, jelaskan hal yang perlu dipantau.',
      },
      {
        label: 'Maintenance',
        icon: Wrench,
        prompt:
          'Bantu saya soal maintenance: temukan mesin yang perlu ditindaklanjuti dari data halaman yang sedang dibuka dan sarankan prioritasnya. Jika datanya tidak ada, berikan checklist preventive maintenance.',
      },
      {
        label: 'HSE',
        icon: ShieldCheck,
        prompt:
          'Bantu saya soal HSE (Health, Safety, Environment): identifikasi potensi bahaya atau temuan dari data halaman yang sedang dibuka. Jika datanya tidak ada, berikan checklist inspeksi K3.',
      },
    ],
    titles: {
      engineShow: 'Tampilkan mode AI',
      engineHide: 'Sembunyikan mode AI',
      light: 'Mode terang',
      dark: 'Mode gelap',
      expand: 'Perbesar panel',
      shrink: 'Perkecil panel',
      sidebar: 'Mode sidebar',
      floating: 'Mode floating',
      clear: 'Hapus percakapan',
      close: 'Tutup (Esc)',
      lang: 'Bahasa',
    },
  },
  en: {
    welcome:
      'Hello! Welcome to **Terra AI**, Transindo’s smart assistant.\n\n- **Page Summary:** Instant overview of the active page\n- **Operations:** Production Monitoring, IoT & SCADA, Maintenance, HSE\n\nPick a quick action or type your question.',
    launcherSub: 'Smart Assistant',
    launcherUnread: 'New reply available',
    online: 'Online',
    analyzing: 'Analyzing',
    analyzingBubble: 'Terra AI is analyzing...',
    placeholder: 'Ask Terra AI about data or this page...',
    hint: 'Enter to send • Shift+Enter new line • Esc to close',
    copy: 'Copy',
    copied: 'Copied',
    retry: 'Retry',
    latest: 'Latest message',
    filter: 'Filter...',
    rows: 'rows',
    cols: 'cols',
    noMatch: 'No data matches the filter',
    aborted: 'Request stopped. Please resend if needed.',
    connError: 'Connection error occurred.',
    aiError: 'Failed to get response.',
    responseLang: 'English',
    quickActions: [
      {
        label: 'Summary',
        icon: Sparkles,
        prompt:
          'Summarize the key points of the page I am currently viewing in English. Explain the page purpose, main info, figures, tables, and important components based on the active page context.',
      },
      {
        label: 'Data Table',
        icon: Table2,
        prompt:
          'Display the main data from the active page in a clean markdown table with relevant columns. Use status values like OK, NG, PASS, FAIL, or Pending where applicable. Reply in English.',
      },
      {
        label: 'Key Metrics',
        icon: TrendingUp,
        prompt:
          'List key numbers, KPIs, and metrics from the active page in a markdown table (Metric, Value, Notes), then briefly explain their meaning. Reply in English.',
      },
      {
        label: 'Anomalies',
        icon: Activity,
        prompt:
          'Analyze the active page and identify anomalies, abnormal data, or potential issues. Include risk level and follow-up recommendations. Reply in English.',
      },
      {
        label: 'Action Items',
        icon: ListChecks,
        prompt:
          'Create an action items list from the active page as a markdown table (No, Item, Priority, Status). Reply in English.',
      },
    ],
    suggestions: [
      {
        label: 'Production Monitoring',
        icon: Factory,
        prompt:
          'Help me monitor production: summarize output, target, and issues from the active page data. If unavailable, list the required data. Reply in English.',
      },
      {
        label: 'IoT & SCADA',
        icon: Cpu,
        prompt:
          'Help me with IoT and SCADA: check machine, sensor, and connection status from the active page data. If unavailable, explain what to monitor. Reply in English.',
      },
      {
        label: 'Maintenance',
        icon: Wrench,
        prompt:
          'Help me with maintenance: find machines needing attention from the active page data and prioritize them. If unavailable, provide a preventive maintenance checklist. Reply in English.',
      },
      {
        label: 'HSE',
        icon: ShieldCheck,
        prompt:
          'Help me with HSE (Health, Safety, Environment): identify potential hazards or findings from the active page data. If unavailable, provide a safety inspection checklist. Reply in English.',
      },
    ],
    titles: {
      engineShow: 'Show AI mode',
      engineHide: 'Hide AI mode',
      light: 'Light mode',
      dark: 'Dark mode',
      expand: 'Expand panel',
      shrink: 'Minimize panel',
      sidebar: 'Sidebar mode',
      floating: 'Floating mode',
      clear: 'Clear chat',
      close: 'Close (Esc)',
      lang: 'Language',
    },
  },
  ja: {
    welcome:
      'こんにちは！Transindoのスマートアシスタント **Terra AI** へようこそ。\n\n- **ページ要約:** 現在のページを即座に要約\n- **運用支援:** 生産監視、IoT & SCADA、保全、HSE\n\nクイックアクションを選ぶか、質問を入力してください。',
    launcherSub: 'スマートアシスタント',
    launcherUnread: '新しい返信があります',
    online: 'オンライン',
    analyzing: '分析中',
    analyzingBubble: 'Terra AI が分析しています...',
    placeholder: 'データやページについてTerra AIに質問...',
    hint: 'Enterで送信 • Shift+Enterで改行 • Escで閉じる',
    copy: 'コピー',
    copied: 'コピー済み',
    retry: '再試行',
    latest: '最新メッセージ',
    filter: '絞り込み...',
    rows: '行',
    cols: '列',
    noMatch: '条件に一致するデータがありません',
    aborted: 'リクエストを停止しました。必要に応じて再送信してください。',
    connError: '接続エラーが発生しました。',
    aiError: '応答を取得できませんでした。',
    responseLang: 'Japanese',
    quickActions: [
      {
        label: '要約',
        icon: Sparkles,
        prompt:
          '現在開いているページの重要ポイントを日本語で要約してください。ページの役割、主な情報、数値、表、主要コンポーネントを説明してください。',
      },
      {
        label: 'データ表',
        icon: Table2,
        prompt:
          '現在開いているページの主要データを整理されたMarkdown表で表示してください。必要に応じて OK、NG、PASS、FAIL、Pending のステータスを使ってください。日本語で回答してください。',
      },
      {
        label: '主要指標',
        icon: TrendingUp,
        prompt:
          '現在開いているページの重要な数値・KPI・指標をMarkdown表（指標、値、備考）で示し、意味を簡潔に日本語で説明してください。',
      },
      {
        label: '異常確認',
        icon: Activity,
        prompt:
          '現在開いているページを分析し、異常値や潜在的な問題を特定してください。リスクレベルと対応策を日本語で提案してください。',
      },
      {
        label: 'アクション',
        icon: ListChecks,
        prompt:
          '現在開いているページからアクションアイテムを作成し、Markdown表（No、項目、優先度、ステータス）で日本語にて回答してください。',
      },
    ],
    suggestions: [
      {
        label: '生産監視',
        icon: Factory,
        prompt:
          '生産監視を支援してください。現在のページデータから実績、目標、課題を要約してください。データがない場合は必要なデータを挙げてください。日本語で回答してください。',
      },
      {
        label: 'IoT & SCADA',
        icon: Cpu,
        prompt:
          'IoTとSCADAの観点から、設備・センサー・通信状態を確認してください。データがない場合は監視すべき項目を説明してください。日本語で回答してください。',
      },
      {
        label: '保全',
        icon: Wrench,
        prompt:
          '保全の観点で対応が必要な設備と優先度を示してください。データがない場合は予防保全チェックリストを提示してください。日本語で回答してください。',
      },
      {
        label: 'HSE',
        icon: ShieldCheck,
        prompt:
          'HSE（安全衛生環境）の観点からリスクや指摘事項を抽出してください。データがない場合は安全点検チェックリストを提示してください。日本語で回答してください。',
      },
    ],
    titles: {
      engineShow: 'AIモードを表示',
      engineHide: 'AIモードを非表示',
      light: 'ライトモード',
      dark: 'ダークモード',
      expand: '拡大',
      shrink: '縮小',
      sidebar: 'サイドバー',
      floating: 'フローティング',
      clear: '会話をクリア',
      close: '閉じる (Esc)',
      lang: '言語',
    },
  },
  ko: {
    welcome:
      '안녕하세요! Transindo의 스마트 어시스턴트 **Terra AI**입니다.\n\n- **페이지 요약:** 현재 페이지 즉시 요약\n- **운영 지원:** 생산 모니터링, IoT & SCADA, 설비 보전, HSE\n\n빠른 작업을 선택하거나 질문을 입력해 주세요.',
    launcherSub: '스마트 어시스턴트',
    launcherUnread: '새 답변이 있습니다',
    online: '온라인',
    analyzing: '분석 중',
    analyzingBubble: 'Terra AI가 분석하고 있습니다...',
    placeholder: '데이터나 페이지에 대해 Terra AI에게 질문...',
    hint: 'Enter 전송 • Shift+Enter 줄바꿈 • Esc 닫기',
    copy: '복사',
    copied: '복사됨',
    retry: '다시 시도',
    latest: '최신 메시지',
    filter: '필터...',
    rows: '행',
    cols: '열',
    noMatch: '필터와 일치하는 데이터가 없습니다',
    aborted: '요청이 중지되었습니다. 필요하면 다시 전송해 주세요.',
    connError: '연결 오류가 발생했습니다.',
    aiError: '응답을 받지 못했습니다.',
    responseLang: 'Korean',
    quickActions: [
      {
        label: '요약',
        icon: Sparkles,
        prompt:
          '현재 열려 있는 페이지의 핵심 내용을 한국어로 요약해 주세요. 페이지 기능, 주요 정보, 수치, 표, 중요 구성 요소를 설명해 주세요.',
      },
      {
        label: '데이터 표',
        icon: Table2,
        prompt:
          '현재 페이지의 주요 데이터를 깔끔한 마크다운 표로 정리해 주세요. 해당 시 OK, NG, PASS, FAIL, Pending 상태를 사용하고 한국어로 답변해 주세요.',
      },
      {
        label: '핵심 지표',
        icon: TrendingUp,
        prompt:
          '현재 페이지의 주요 수치, KPI, 지표를 마크다운 표(지표, 값, 비고)로 정리하고 의미를 한국어로 간단히 설명해 주세요.',
      },
      {
        label: '이상 감지',
        icon: Activity,
        prompt:
          '현재 페이지를 분석하여 이상 데이터나 잠재적 문제를 찾아 주세요. 위험도와 후속 조치를 한국어로 제안해 주세요.',
      },
      {
        label: '실행 항목',
        icon: ListChecks,
        prompt:
          '현재 페이지에서 실행 항목(Action Items)을 마크다운 표(No, 항목, 우선순위, 상태)로 정리해 한국어로 답변해 주세요.',
      },
    ],
    suggestions: [
      {
        label: '생산 모니터링',
        icon: Factory,
        prompt:
          '생산 모니터링을 도와주세요. 현재 페이지 데이터에서 실적, 목표, 이슈를 요약하고 데이터가 없으면 필요한 데이터를 알려 주세요. 한국어로 답변해 주세요.',
      },
      {
        label: 'IoT & SCADA',
        icon: Cpu,
        prompt:
          'IoT 및 SCADA 관점에서 설비, 센서, 연결 상태를 확인해 주세요. 데이터가 없으면 모니터링해야 할 항목을 설명해 주세요. 한국어로 답변해 주세요.',
      },
      {
        label: '설비 보전',
        icon: Wrench,
        prompt:
          '설비 보전 관점에서 조치가 필요한 장비와 우선순위를 제안해 주세요. 데이터가 없으면 예방 보전 체크리스트를 제공해 주세요. 한국어로 답변해 주세요.',
      },
      {
        label: 'HSE',
        icon: ShieldCheck,
        prompt:
          'HSE(보건·안전·환경) 관점에서 잠재 위험 요소를 찾아 주세요. 데이터가 없으면 안전 점검 체크리스트를 제공해 주세요. 한국어로 답변해 주세요.',
      },
    ],
    titles: {
      engineShow: 'AI 모드 표시',
      engineHide: 'AI 모드 숨기기',
      light: '라이트 모드',
      dark: '다크 모드',
      expand: '확대',
      shrink: '축소',
      sidebar: '사이드바 모드',
      floating: '플로팅 모드',
      clear: '대화 지우기',
      close: '닫기 (Esc)',
      lang: '언어',
    },
  },
};

const STATUS_TONE: Record<string, Tone> = {
  ok: 'good',
  good: 'good',
  pass: 'good',
  passed: 'good',
  success: 'good',
  done: 'good',
  complete: 'good',
  completed: 'good',
  normal: 'good',
  online: 'good',
  connected: 'good',
  active: 'good',
  selesai: 'good',
  ng: 'bad',
  fail: 'bad',
  failed: 'bad',
  error: 'bad',
  duplicate: 'bad',
  reject: 'bad',
  rejected: 'bad',
  offline: 'bad',
  drop: 'bad',
  critical: 'bad',
  high: 'bad',
  gagal: 'bad',
  warning: 'warn',
  warn: 'warn',
  pending: 'warn',
  hold: 'warn',
  delay: 'warn',
  delayed: 'warn',
  medium: 'warn',
  'on progress': 'warn',
  'in progress': 'warn',
  progress: 'warn',
  running: 'info',
  open: 'info',
  new: 'info',
  low: 'info',
  info: 'info',
};

const TRANSAI_CSS = `
.tx-root{--bg:#ffffff;--bg-soft:#f8fafc;--bg-elev:#ffffff;--bg-hover:#f1f5f9;--line:#e2e8f0;--text:#334155;--strong:#0f172a;--muted:#64748b;--accent:#2563eb;--accent-soft:#eff6ff;--grad:linear-gradient(135deg,#2563eb,#4f46e5);--bubble:#f8fafc;--code:#0f172a;--shadow:0 20px 56px rgba(15,23,42,.18);font-family:inherit;color:var(--text)}
.tx-root[data-theme='dark']{--bg:#050816;--bg-soft:#0a1024;--bg-elev:#0d1530;--bg-hover:#131d40;--line:rgba(103,232,249,.18);--text:#c7d2fe;--strong:#ecfeff;--muted:#7c8ab8;--accent:#22d3ee;--accent-soft:rgba(34,211,238,.12);--grad:linear-gradient(135deg,#06b6d4,#6366f1 55%,#c026d3);--bubble:rgba(13,21,48,.88);--code:#02040c;--shadow:0 0 0 1px rgba(34,211,238,.14),0 0 42px rgba(99,102,241,.28),0 24px 64px rgba(0,0,0,.62)}
.tx-root *{box-sizing:border-box}
.tx-root button{font:inherit;cursor:pointer}
.tx-root button:disabled{cursor:not-allowed;opacity:.45}
.tx-root button:focus-visible,.tx-launcher:focus-visible{outline:2px solid var(--accent);outline-offset:2px}

.tx-launcher{position:fixed;left:0;top:0;z-index:9999;display:flex;align-items:center;gap:10px;padding:7px 14px 7px 8px;border-radius:999px;border:1px solid var(--line);background:color-mix(in srgb,var(--bg-elev) 92%,transparent);backdrop-filter:blur(14px);box-shadow:var(--shadow);user-select:none;touch-action:none;cursor:grab;transition:box-shadow .2s ease,border-color .2s ease,transform .08s linear}
.tx-launcher:hover{border-color:var(--accent);box-shadow:0 12px 32px rgba(37,99,235,.2)}
.tx-root[data-theme='dark'].tx-launcher:hover{box-shadow:0 0 0 1px rgba(34,211,238,.3),0 0 28px rgba(34,211,238,.32)}
.tx-launcher:active{cursor:grabbing}
.tx-launcher-copy{display:flex;flex-direction:column;min-width:0}
.tx-launcher-name{font-size:13px;font-weight:700;color:var(--strong);line-height:1.15;white-space:nowrap}
.tx-launcher-sub{font-size:10px;color:var(--muted);line-height:1.2;white-space:nowrap}
.tx-grip{color:var(--muted);flex-shrink:0}

.tx-orb{position:relative;display:flex;flex-shrink:0;align-items:center;justify-content:center;width:36px;height:36px;border-radius:12px;background:#fff;border:1px solid var(--line)}
.tx-orb img{width:72%;height:72%;object-fit:contain;pointer-events:none}
.tx-orb-sm{width:28px;height:28px;border-radius:9px}
.tx-orb-lg{width:44px;height:44px;border-radius:14px}
.tx-root[data-theme='dark'] .tx-orb{box-shadow:0 0 16px rgba(34,211,238,.4)}
.tx-root[data-theme='dark'] .tx-orb::after{content:'';position:absolute;inset:-4px;border-radius:inherit;border:1px solid rgba(34,211,238,.4);animation:tx-pulse 2.4s ease-out infinite}
.tx-unread{position:absolute;top:-3px;right:-3px;width:10px;height:10px;border-radius:999px;background:#f43f5e;border:2px solid var(--bg-elev)}

.tx-panel{position:fixed;z-index:9999;display:flex;flex-direction:column;overflow:hidden;background:var(--bg);border:1px solid var(--line);box-shadow:var(--shadow);isolation:isolate}
.tx-floating{width:min(420px,calc(100vw - 24px));height:min(640px,calc(100dvh - 24px));border-radius:20px}
.tx-floating.tx-expanded{width:min(780px,calc(100vw - 24px));height:min(780px,calc(100dvh - 24px))}
.tx-sidebar{top:0;right:0;height:100dvh;width:min(440px,100vw);border-width:0 0 0 1px}
.tx-sidebar.tx-expanded{width:min(780px,100vw)}
.tx-root[data-theme='dark'].tx-panel::before{content:'';position:absolute;inset:0;z-index:-1;pointer-events:none;background-image:radial-gradient(circle at 15% 0%,rgba(34,211,238,.18),transparent 42%),radial-gradient(circle at 100% 100%,rgba(192,38,211,.16),transparent 45%),linear-gradient(rgba(99,102,241,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(99,102,241,.08) 1px,transparent 1px);background-size:100% 100%,100% 100%,28px 28px,28px 28px}
.tx-root[data-theme='dark'] .tx-beam{height:2px;flex-shrink:0;background:linear-gradient(90deg,transparent,#22d3ee,#818cf8,#e879f9,transparent);background-size:200% 100%;animation:tx-beam 4s linear infinite}

.tx-header{position:relative;z-index:30;display:flex;flex-shrink:0;align-items:center;justify-content:space-between;gap:6px;padding:10px 10px 10px 14px;border-bottom:1px solid var(--line);background:color-mix(in srgb,var(--bg) 90%,transparent);backdrop-filter:blur(10px)}
.tx-drag{cursor:grab;touch-action:none}
.tx-drag:active{cursor:grabbing}
.tx-brand{display:flex;align-items:center;gap:10px;min-width:0;pointer-events:none}
.tx-title{margin:0;font-size:14.5px;font-weight:800;letter-spacing:.01em;color:var(--strong);line-height:1.2}
.tx-root[data-theme='dark'] .tx-title{background:linear-gradient(90deg,#67e8f9,#a5b4fc,#f0abfc);-webkit-background-clip:text;background-clip:text;color:transparent}
.tx-status{display:flex;align-items:center;gap:5px;font-size:10.5px;color:var(--muted)}
.tx-led{width:7px;height:7px;flex-shrink:0;border-radius:999px;background:#10b981;box-shadow:0 0 8px #10b981}
.tx-led.tx-busy{background:#f59e0b;box-shadow:0 0 8px #f59e0b;animation:tx-blink 1s infinite}
.tx-actions{display:flex;flex-shrink:0;align-items:center;gap:2px}
.tx-icon-btn{display:flex;align-items:center;justify-content:center;width:29px;height:29px;border-radius:9px;border:1px solid transparent;background:transparent;color:var(--muted);transition:.15s}
.tx-icon-btn:hover{background:var(--bg-hover);border-color:var(--line);color:var(--accent)}

.tx-lang-wrap{position:relative;flex-shrink:0}
.tx-lang-btn{display:flex;align-items:center;gap:4px;height:28px;padding:0 8px;border-radius:9px;border:1px solid var(--line);background:var(--bg-elev);color:var(--strong);font-size:10.5px;font-weight:700;letter-spacing:.03em;transition:.15s}
.tx-lang-btn:hover{border-color:var(--accent);color:var(--accent);background:var(--accent-soft)}
.tx-lang-menu{position:absolute;top:calc(100% + 6px);right:0;z-index:40;min-width:128px;padding:4px;border-radius:12px;border:1px solid var(--line);background:var(--bg-elev);box-shadow:0 16px 36px rgba(15,23,42,.22)}
.tx-lang-item{display:flex;width:100%;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border:0;border-radius:8px;background:transparent;color:var(--text);font-size:11.5px;font-weight:600;transition:.12s}
.tx-lang-item:hover{background:var(--bg-hover);color:var(--strong)}
.tx-lang-item.tx-active{background:var(--accent-soft);color:var(--accent)}

.tx-engine{display:flex;flex-shrink:0;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--line);background:var(--bg-soft)}
.tx-segment{display:flex;gap:2px;padding:3px;border-radius:11px;border:1px solid var(--line);background:var(--bg-elev)}
.tx-segment button{padding:4px 12px;border:0;border-radius:8px;background:transparent;color:var(--muted);font-size:11.5px;font-weight:600}
.tx-segment button[aria-pressed='true']{background:var(--grad);color:#fff}
.tx-select{flex:1;min-width:0;height:32px;padding:0 8px;border-radius:10px;border:1px solid var(--line);background:var(--bg-elev);color:var(--strong);font:inherit;font-size:11.5px;outline:0}
.tx-select:focus{border-color:var(--accent)}
.tx-chips{display:flex;flex-shrink:0;gap:6px;overflow-x:auto;padding:8px 12px;border-bottom:1px solid var(--line);background:var(--bg-soft);scrollbar-width:none;-webkit-overflow-scrolling:touch}
.tx-chips::-webkit-scrollbar{display:none}
.tx-chip{display:flex;flex-shrink:0;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;border:1px solid var(--line);background:var(--bg-elev);color:var(--text);font-size:11.5px!important;font-weight:600!important;transition:.15s}
.tx-chip svg{color:var(--accent)}
.tx-chip:hover:not(:disabled){border-color:var(--accent);background:var(--accent-soft)}

.tx-body{position:relative;z-index:1;flex:1;min-height:0}
.tx-scroll{scrollbar-width:thin;scrollbar-color:var(--line) transparent}
.tx-messages{height:100%;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:14px;font-size:13px;-webkit-overflow-scrolling:touch}
.tx-msg{display:flex;flex-shrink:0;gap:8px;animation:tx-in .22s ease-out}
.tx-msg.tx-user{justify-content:flex-end}
.tx-col{display:flex;flex-direction:column;align-items:flex-start;min-width:0;max-width:calc(100% - 36px)}
.tx-user .tx-col{align-items:flex-end;max-width:85%}
.tx-col.tx-wide{width:100%}
.tx-bubble{min-width:0;max-width:100%;padding:11px 14px;border-radius:4px 16px 16px 16px;border:1px solid var(--line);background:var(--bubble);line-height:1.58}
.tx-wide .tx-bubble{width:100%}
.tx-user .tx-bubble{border:0;border-radius:16px 4px 16px 16px;background:var(--grad);color:#fff;white-space:pre-wrap;overflow-wrap:anywhere}
.tx-bubble.tx-error{border-color:rgba(244,63,94,.4);background:rgba(244,63,94,.08)}
.tx-meta{display:flex;align-items:center;gap:6px;margin-top:4px;padding:0 4px;font-size:10px;color:var(--muted)}
.tx-link{display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border:0;border-radius:6px;background:transparent;color:var(--muted);font-size:10px!important}
.tx-link:hover{color:var(--accent);background:var(--bg-hover)}

.tx-idle-hero{display:flex;flex-direction:column;gap:12px;padding:16px;border-radius:18px;border:1px solid var(--line);background:linear-gradient(180deg,color-mix(in srgb,var(--accent-soft) 75%,var(--bg-elev)),var(--bg-elev));animation:tx-in .24s ease-out}
.tx-idle-top{display:flex;align-items:center;gap:12px}
.tx-idle-head{min-width:0}
.tx-idle-title{margin:0;font-size:15px;font-weight:800;color:var(--strong)}
.tx-idle-sub{margin:2px 0 0;font-size:11.5px;color:var(--muted)}
.tx-suggest{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;flex-shrink:0}
.tx-card{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:12px;text-align:left;border-radius:14px;border:1px solid var(--line);background:var(--bg-elev);color:var(--strong);font-size:12px!important;font-weight:600!important;line-height:1.3;transition:.18s}
.tx-card svg{color:var(--accent);flex-shrink:0}
.tx-card:hover:not(:disabled){transform:translateY(-2px);border-color:var(--accent);background:var(--accent-soft)}

.tx-typing{display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:4px 16px 16px 16px;border:1px solid var(--line);background:var(--bubble);font-size:12px;color:var(--accent)}
.tx-dot{display:inline-block;width:6px;height:6px;margin-right:3px;border-radius:999px;background:currentColor;animation:tx-bounce 1.2s infinite ease-in-out}
.tx-dot:nth-child(2){animation-delay:.15s}
.tx-dot:nth-child(3){animation-delay:.3s}
.tx-down{position:absolute;bottom:10px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:4px;padding:6px 12px;border-radius:999px;border:1px solid var(--line);background:var(--bg-elev);color:var(--text);font-size:11px!important;box-shadow:0 8px 20px rgba(0,0,0,.2)}

.tx-footer{flex-shrink:0;padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--line);background:var(--bg-soft)}
.tx-composer{display:flex;align-items:flex-end;gap:8px;padding:5px 6px 5px 12px;border-radius:16px;border:1px solid var(--line);background:var(--bg-elev);transition:.15s}
.tx-composer:focus-within{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.tx-root[data-theme='dark'] .tx-composer:focus-within{box-shadow:0 0 22px rgba(34,211,238,.28)}
.tx-composer textarea{flex:1;min-width:0;max-height:132px;resize:none;border:0;outline:0;background:transparent;padding:8px 0;font:inherit;font-size:13px;line-height:20px;color:var(--strong)}
.tx-composer textarea::placeholder{color:var(--muted)}
.tx-send{display:flex;flex-shrink:0;align-items:center;justify-content:center;width:36px;height:36px;border:0;border-radius:11px;background:var(--grad);color:#fff}
.tx-stop{background:#f43f5e}
.tx-hint{display:flex;justify-content:space-between;gap:8px;margin-top:7px;padding:0 4px;font-size:10px;color:var(--muted)}

.tx-md{display:flex;flex-direction:column;gap:8px;min-width:0;overflow-wrap:anywhere}
.tx-md p{margin:0}
.tx-md h1,.tx-md h2,.tx-md h3,.tx-md h4{margin:2px 0 0;color:var(--strong);font-weight:700;line-height:1.35}
.tx-md h1{font-size:15px}
.tx-md h2{font-size:14px}
.tx-md h3,.tx-md h4{font-size:13px}
.tx-md ul,.tx-md ol{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:4px}
.tx-md ul{list-style:disc}
.tx-md ol{list-style:decimal}
.tx-md li::marker{color:var(--accent);font-weight:700}
.tx-md hr{width:100%;margin:2px 0;border:0;border-top:1px dashed var(--line)}
.tx-strong{font-weight:700;color:var(--strong)}
.tx-inline-code{padding:1px 5px;border-radius:5px;background:var(--accent-soft);color:var(--accent);font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.88em}
.tx-code{border-radius:12px;overflow:hidden;border:1px solid var(--line);background:var(--code)}
.tx-code-head{display:flex;justify-content:space-between;align-items:center;padding:4px 6px 4px 12px;font-size:10px;text-transform:uppercase;color:#94a3b8;border-bottom:1px solid rgba(255,255,255,.08)}
.tx-code pre{margin:0;padding:12px;overflow-x:auto;color:#e2e8f0;font-size:11.5px;line-height:1.6;font-family:ui-monospace,Menlo,Consolas,monospace}

.tx-table-card{width:100%;overflow:hidden;border:1px solid var(--line);border-radius:12px;background:var(--bg-elev)}
.tx-table-toolbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;padding:6px 8px;border-bottom:1px solid var(--line);background:var(--bg-soft);font-size:10.5px}
.tx-table-meta,.tx-table-actions,.tx-table-search,.tx-table-btn{display:flex;align-items:center;gap:5px}
.tx-table-actions{margin-left:auto}
.tx-table-search,.tx-table-btn{height:26px;padding:0 8px;border:1px solid var(--line);border-radius:8px;background:var(--bg-elev);color:var(--text);font-size:10.5px!important}
.tx-table-search input{width:90px;border:0;outline:0;background:transparent;color:var(--text);font-size:11px}
.tx-table-search button{display:flex;padding:0;border:0;background:transparent;color:var(--muted)}
.tx-table-btn:hover{border-color:var(--accent);color:var(--accent)}
.tx-table-scroll{max-height:360px;overflow:auto}
.tx-table{width:100%;border-collapse:separate;border-spacing:0;font-size:11.5px;color:var(--text)}
.tx-table th{position:sticky;top:0;z-index:1;padding:0;background:var(--bg-soft);color:var(--strong);border-bottom:1px solid var(--line);font-size:10px;text-transform:uppercase;white-space:nowrap}
.tx-th-btn{display:flex;width:100%;align-items:center;gap:5px;padding:8px 10px;border:0;background:transparent;color:inherit;text-transform:inherit;font-weight:700!important}
.tx-sort{opacity:.35;flex-shrink:0}
.tx-sort.tx-on{opacity:1;color:var(--accent)}
.tx-table td{min-width:64px;padding:7px 10px;vertical-align:top;border-bottom:1px solid var(--line)}
.tx-table tbody tr:hover td{background:var(--bg-hover)}
.tx-table tbody tr:last-child td{border-bottom:0}
.tx-table .tx-index{width:34px;min-width:34px;text-align:center;color:var(--muted);font-size:10px}
.tx-num{white-space:nowrap;font-variant-numeric:tabular-nums}
.tx-muted{color:var(--muted)}
.tx-badge{display:inline-flex;align-items:center;gap:5px;padding:1px 8px;border-radius:999px;border:1px solid currentColor;font-size:10px;font-weight:700;white-space:nowrap}
.tx-badge::before{content:'';width:6px;height:6px;border-radius:999px;background:currentColor}
.tx-good{color:#059669}
.tx-bad{color:#dc2626}
.tx-warn{color:#d97706}
.tx-info{color:#0284c7}
.tx-root[data-theme='dark'] .tx-good{color:#6ee7b7}
.tx-root[data-theme='dark'] .tx-bad{color:#fca5a5}
.tx-root[data-theme='dark'] .tx-warn{color:#fcd34d}
.tx-root[data-theme='dark'] .tx-info{color:#7dd3fc}

@keyframes tx-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
@keyframes tx-bounce{0%,80%,100%{transform:translateY(0);opacity:.4}40%{transform:translateY(-4px);opacity:1}}
@keyframes tx-pulse{0%{opacity:.9;transform:scale(.92)}100%{opacity:0;transform:scale(1.25)}}
@keyframes tx-beam{from{background-position:200% 0}to{background-position:-200% 0}}
@keyframes tx-blink{50%{opacity:.35}}

@media (max-width:640px){
  .tx-launcher{padding:6px;gap:0;border-radius:18px}
  .tx-launcher .tx-grip,.tx-launcher .tx-launcher-copy,.tx-launcher .tx-led{display:none}
  .tx-orb{width:40px;height:40px;border-radius:13px}
  .tx-floating,.tx-floating.tx-expanded,.tx-sidebar,.tx-sidebar.tx-expanded{left:0!important;right:0!important;bottom:0!important;top:auto!important;width:100vw!important;height:min(88dvh,760px)!important;border-radius:20px 20px 0 0;border-width:1px 0 0 0}
  .tx-header{padding:10px 10px 10px 12px}
  .tx-drag{cursor:default}
  .tx-icon-btn.tx-desktop-only{display:none}
  .tx-idle-hero{padding:14px}
  .tx-suggest{grid-template-columns:1fr 1fr;gap:8px}
  .tx-card{padding:10px;font-size:11.5px!important}
  .tx-hint{display:none}
}
@media (max-width:360px){
  .tx-suggest{grid-template-columns:1fr}
}
@media (prefers-reduced-motion:reduce){.tx-root,.tx-root *,.tx-root *::before,.tx-root *::after{animation:none!important;transition:none!important}}
`;

const createId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const createWelcome = (lang: LangCode): Message => ({
  id: 'welcome',
  role: 'assistant',
  content: LOCALES[lang].welcome,
  createdAt: Date.now(),
});

const isValidLang = (value: unknown): value is LangCode =>
  value === 'id' || value === 'en' || value === 'ja' || value === 'ko';

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

const formatTime = (timestamp: number, lang: LangCode) => {
  const localeMap: Record<LangCode, string> = {
    id: 'id-ID',
    en: 'en-US',
    ja: 'ja-JP',
    ko: 'ko-KR',
  };
  return new Date(timestamp).toLocaleTimeString(localeMap[lang], {
    hour: '2-digit',
    minute: '2-digit',
  });
};

const cleanCell = (value: string | undefined) =>
  (value ?? '').replace(/\*\*/g, '').replace(/`/g, '').trim();

const isNumericValue = (value: string) =>
  /\d/.test(value) && /^[-+]?[\d.,]+\s*[%a-zA-Z°]{0,4}$/.test(value);

const toNumber = (value: string) => {
  const parsed = parseFloat(value.replace(/,/g, '').replace(/[^\d.-]/g, ''));
  return Number.isNaN(parsed) ? 0 : parsed;
};

const getTone = (value: string): Tone | null => {
  const key = cleanCell(value).toLowerCase().replace(/[✅❌⚠️]/g, '').trim();
  return STATUS_TONE[key] ?? null;
};

const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  }
};

const splitRow = (line: string): string[] => {
  let text = line.trim();
  if (text.startsWith('|')) text = text.slice(1);
  if (text.endsWith('|') && !text.endsWith('\\|')) text = text.slice(0, -1);
  return text.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
};

const isSeparatorRow = (line: string) =>
  line.includes('|') &&
  line.includes('-') &&
  /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line);

const isTableStart = (lines: string[], index: number) =>
  lines[index].includes('|') &&
  index + 1 < lines.length &&
  isSeparatorRow(lines[index + 1]);

const parseAlign = (cell: string): Align => {
  const value = cell.trim();
  if (value.startsWith(':') && value.endsWith(':')) return 'center';
  if (value.endsWith(':')) return 'right';
  return 'left';
};

const UL_RE = /^[-*•]\s+/;
const OL_RE = /^(\d+)[.)]\s+/;
const HEADING_RE = /^(#{1,4})\s+(.*)$/;
const HR_RE = /^(-{3,}|\*{3,}|_{3,})$/;

function parseBlocks(text: string): Block[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const content: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        content.push(lines[i]);
        i++;
      }
      i++;
      blocks.push({ type: 'code', lang, content: content.join('\n') });
      continue;
    }

    if (isTableStart(lines, i)) {
      const headers = splitRow(line);
      const aligns = splitRow(lines[i + 1]).map(parseAlign);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        const cells = splitRow(lines[i]);
        rows.push(headers.map((_, idx) => cells[idx] ?? ''));
        i++;
      }
      blocks.push({
        type: 'table',
        headers,
        aligns: headers.map((_, idx) => aligns[idx] ?? 'left'),
        rows,
      });
      continue;
    }

    const heading = trimmed.match(HEADING_RE);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] });
      i++;
      continue;
    }

    if (HR_RE.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    if (UL_RE.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && UL_RE.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(UL_RE, ''));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    const ordered = trimmed.match(OL_RE);
    if (ordered) {
      const items: string[] = [];
      while (i < lines.length && OL_RE.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(OL_RE, ''));
        i++;
      }
      blocks.push({ type: 'ol', items, start: Number(ordered[1]) });
      continue;
    }

    const paragraph: string[] = [];
    while (i < lines.length) {
      const current = lines[i].trim();
      if (
        !current ||
        current.startsWith('```') ||
        HEADING_RE.test(current) ||
        UL_RE.test(current) ||
        OL_RE.test(current) ||
        HR_RE.test(current) ||
        isTableStart(lines, i)
      ) {
        break;
      }
      paragraph.push(current);
      i++;
    }

    if (paragraph.length === 0) {
      paragraph.push(trimmed);
      i++;
    }

    blocks.push({ type: 'paragraph', lines: paragraph });
  }

  return blocks;
}

function renderInline(text: string, keyPrefix = 'i'): React.ReactNode[] {
  return text
    .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
    .filter(Boolean)
    .map((part, index) => {
      const key = `${keyPrefix}-${index}`;
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={key} className="tx-strong">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return (
          <code key={key} className="tx-inline-code">
            {part.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={key}>{part}</React.Fragment>;
    });
}

function CodeBlock({
  lang,
  content,
  copyLabel,
  copiedLabel,
}: {
  lang: string;
  content: string;
  copyLabel: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await copyText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="tx-code">
      <div className="tx-code-head">
        <span>{lang || 'code'}</span>
        <button type="button" className="tx-link" onClick={handleCopy}>
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? copiedLabel : copyLabel}
        </button>
      </div>
      <pre className="tx-scroll">
        <code>{content}</code>
      </pre>
    </div>
  );
}

function DataTable({
  headers,
  aligns,
  rows,
  copy,
}: {
  headers: string[];
  aligns: Align[];
  rows: string[][];
  copy: LocaleCopy;
}) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ col: number; dir: SortDir } | null>(null);
  const [copied, setCopied] = useState(false);

  const numericCols = useMemo(
    () =>
      headers.map((_, col) => {
        const values = rows.map((row) => cleanCell(row[col])).filter(Boolean);
        return values.length > 0 && values.every(isNumericValue);
      }),
    [headers, rows]
  );

  const viewRows = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const filtered = keyword
      ? rows.filter((row) =>
          row.some((cell) => cleanCell(cell).toLowerCase().includes(keyword))
        )
      : rows;

    if (!sort) return filtered;

    return [...filtered].sort((a, b) => {
      const av = cleanCell(a[sort.col]);
      const bv = cleanCell(b[sort.col]);
      const result = numericCols[sort.col]
        ? toNumber(av) - toNumber(bv)
        : av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
      return sort.dir === 'asc' ? result : -result;
    });
  }, [rows, query, sort, numericCols]);

  const toggleSort = (col: number) => {
    setSort((prev) => {
      if (!prev || prev.col !== col) return { col, dir: 'asc' };
      if (prev.dir === 'asc') return { col, dir: 'desc' };
      return null;
    });
  };

  const handleCopy = async () => {
    const tsv = [headers, ...viewRows]
      .map((row) => row.map(cleanCell).join('\t'))
      .join('\n');
    await copyText(tsv);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownload = () => {
    const csv = [headers, ...viewRows]
      .map((row) =>
        row.map((cell) => `"${cleanCell(cell).replace(/"/g, '""')}"`).join(',')
      )
      .join('\n');
    const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `transai-table-${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const resolveAlign = (col: number): Align =>
    numericCols[col] && aligns[col] === 'left' ? 'right' : aligns[col];

  const justifyMap: Record<Align, string> = {
    left: 'flex-start',
    center: 'center',
    right: 'flex-end',
  };

  const renderCell = (cell: string, key: string) => {
    const value = cleanCell(cell);
    if (!value || value === '-' || value === '—') {
      return <span className="tx-muted">—</span>;
    }
    const tone = getTone(cell);
    if (tone) {
      return <span className={`tx-badge tx-${tone}`}>{value}</span>;
    }
    return renderInline(cell, key);
  };

  return (
    <div className="tx-table-card">
      <div className="tx-table-toolbar">
        <div className="tx-table-meta">
          <Table2 size={14} />
          <span>
            {viewRows.length}
            {query.trim() ? ` / ${rows.length}` : ''} {copy.rows}
          </span>
          <span className="tx-muted">
            • {headers.length} {copy.cols}
          </span>
        </div>
        <div className="tx-table-actions">
          {rows.length > 5 && (
            <label className="tx-table-search">
              <Search size={12} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={copy.filter}
                aria-label={copy.filter}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Reset"
                  className="tx-muted"
                >
                  <X size={12} />
                </button>
              )}
            </label>
          )}
          <button type="button" className="tx-table-btn" onClick={handleCopy}>
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? copy.copied : copy.copy}
          </button>
          <button type="button" className="tx-table-btn" onClick={handleDownload}>
            <Download size={12} />
            CSV
          </button>
        </div>
      </div>
      <div className="tx-table-scroll tx-scroll">
        <table className="tx-table">
          <thead>
            <tr>
              <th className="tx-index">#</th>
              {headers.map((header, col) => {
                const active = sort?.col === col;
                const SortIcon = !active ? ArrowUpDown : sort?.dir === 'asc' ? ArrowUp : ArrowDown;
                return (
                  <th
                    key={`h-${col}`}
                    aria-sort={
                      active ? (sort?.dir === 'asc' ? 'ascending' : 'descending') : 'none'
                    }
                  >
                    <button
                      type="button"
                      className="tx-th-btn"
                      style={{ justifyContent: justifyMap[resolveAlign(col)] }}
                      onClick={() => toggleSort(col)}
                    >
                      <span>{renderInline(header, `h-${col}`)}</span>
                      <SortIcon size={12} className={`tx-sort ${active ? 'tx-on' : ''}`} />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {viewRows.length === 0 ? (
              <tr>
                <td colSpan={headers.length + 1} className="tx-muted">
                  {copy.noMatch}
                </td>
              </tr>
            ) : (
              viewRows.map((row, rowIndex) => (
                <tr key={`r-${rowIndex}`}>
                  <td className="tx-index">{rowIndex + 1}</td>
                  {row.map((cell, col) => (
                    <td
                      key={`c-${rowIndex}-${col}`}
                      className={numericCols[col] ? 'tx-num' : ''}
                      style={{ textAlign: resolveAlign(col) }}
                    >
                      {renderCell(cell, `c-${rowIndex}-${col}`)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MessageContent({ text, copy }: { text: string; copy: LocaleCopy }) {
  const blocks = useMemo(() => parseBlocks(text), [text]);

  return (
    <div className="tx-md">
      {blocks.map((block, index) => {
        const key = `b-${index}`;
        switch (block.type) {
          case 'heading': {
            const Tag = `h${Math.min(block.level, 4)}` as 'h1' | 'h2' | 'h3' | 'h4';
            return <Tag key={key}>{renderInline(block.text, key)}</Tag>;
          }
          case 'paragraph':
            return (
              <p key={key}>
                {block.lines.map((line, li) => (
                  <React.Fragment key={`${key}-${li}`}>
                    {li > 0 && <br />}
                    {renderInline(line, `${key}-${li}`)}
                  </React.Fragment>
                ))}
              </p>
            );
          case 'ul':
            return (
              <ul key={key}>
                {block.items.map((item, li) => (
                  <li key={`${key}-${li}`}>{renderInline(item, `${key}-${li}`)}</li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={key} start={block.start}>
                {block.items.map((item, li) => (
                  <li key={`${key}-${li}`}>{renderInline(item, `${key}-${li}`)}</li>
                ))}
              </ol>
            );
          case 'code':
            return (
              <CodeBlock key={key} lang={block.lang} content={block.content} copyLabel={copy.copy} copiedLabel={copy.copied} />
            );
          case 'table':
            return (
              <DataTable key={key} headers={block.headers} aligns={block.aligns} rows={block.rows} copy={copy} />
            );
          case 'hr':
            return <hr key={key} />;
          default:
            return null;
        }
      })}
    </div>
  );
}

export default function TransindoChatbot() {
  const [isOpen, setIsOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('floating');
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [language, setLanguage] = useState<LangCode>('id');
  const [isLangOpen, setIsLangOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [provider, setProvider] = useState<Provider>('appverse');
  const [sumopodModel, setSumopodModel] = useState(SUMOPOD_MODELS[0]);
  const [showEngine, setShowEngine] = useState(false);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>(() => [createWelcome('id')]);
  const [buttonPos, setButtonPos] = useState<Position | null>(null);
  const [panelPos, setPanelPos] = useState<Position>({ x: 12, y: 12 });

  const copy = LOCALES[language];

  const dragRef = useRef({
    active: false,
    moved: false,
    target: 'button' as DragTarget,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  const buttonRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const langRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const isOpenRef = useRef(false);
  const stickToBottomRef = useRef(true);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    try {
      const prefs = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      const rootTheme = localStorage.getItem(THEME_STORAGE_KEY);
      if (rootTheme === 'light' || rootTheme === 'dark') setTheme(rootTheme);
      else if (prefs.theme === 'light' || prefs.theme === 'dark') setTheme(prefs.theme);
      if (prefs.viewMode === 'floating' || prefs.viewMode === 'sidebar') setViewMode(prefs.viewMode);
      if (typeof prefs.isExpanded === 'boolean') setIsExpanded(prefs.isExpanded);

      const savedLang = localStorage.getItem(LANG_STORAGE_KEY);
      if (isValidLang(savedLang)) setLanguage(savedLang);
      else if (isValidLang(prefs.language)) setLanguage(prefs.language);
    } catch {}
    setPrefsLoaded(true);
  }, []);

  useEffect(() => {
    if (!prefsLoaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ theme, viewMode, isExpanded, language }));
      localStorage.setItem(LANG_STORAGE_KEY, language);
    } catch {}
  }, [theme, viewMode, isExpanded, language, prefsLoaded]);

  useEffect(() => {
    setMessages((prev) =>
      prev.map((m) => (m.id === 'welcome' ? { ...m, content: LOCALES[language].welcome } : m))
    );
  }, [language]);

  useEffect(() => {
    const onThemeEvent = (e: Event) => {
      const next = (e as CustomEvent<{ theme?: ThemeMode }>).detail?.theme;
      if (next === 'light' || next === 'dark') setTheme(next);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY && (e.newValue === 'light' || e.newValue === 'dark')) {
        setTheme(e.newValue);
      }
      if (e.key === LANG_STORAGE_KEY && isValidLang(e.newValue)) {
        setLanguage(e.newValue);
      }
    };
    window.addEventListener('themechange', onThemeEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('themechange', onThemeEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    if (!isLangOpen) return;
    const onDown = (e: MouseEvent) => {
      if (langRef.current && !langRef.current.contains(e.target as Node)) setIsLangOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [isLangOpen]);

  useEffect(() => {
    const syncPositions = () => {
      const isMobile = window.innerWidth <= 640;
      const btnW = buttonRef.current?.offsetWidth ?? (isMobile ? 54 : 186);
      const btnH = buttonRef.current?.offsetHeight ?? (isMobile ? 54 : 52);
      const margin = isMobile ? 14 : 20;
      const maxButtonX = Math.max(12, window.innerWidth - btnW - margin);
      const maxButtonY = Math.max(12, window.innerHeight - btnH - margin);

      setButtonPos((prev) =>
        prev
          ? { x: clamp(prev.x, 12, maxButtonX), y: clamp(prev.y, 12, maxButtonY) }
          : { x: maxButtonX, y: maxButtonY }
      );

      const panel = panelRef.current;
      if (!panel || isMobile) return;
      setPanelPos((prev) => ({
        x: clamp(prev.x, 12, Math.max(12, window.innerWidth - panel.offsetWidth - 12)),
        y: clamp(prev.y, 12, Math.max(12, window.innerHeight - panel.offsetHeight - 12)),
      }));
    };

    syncPositions();
    window.addEventListener('resize', syncPositions);
    return () => window.removeEventListener('resize', syncPositions);
  }, [language, isOpen]);

  useEffect(() => {
    if (!isOpen || viewMode !== 'floating' || window.innerWidth <= 640) return;
    const panel = panelRef.current;
    if (!panel) return;
    setPanelPos((prev) => ({
      x: clamp(prev.x, 12, Math.max(12, window.innerWidth - panel.offsetWidth - 12)),
      y: clamp(prev.y, 12, Math.max(12, window.innerHeight - panel.offsetHeight - 12)),
    }));
  }, [isOpen, viewMode, isExpanded]);

  useEffect(() => {
    if (isOpen && stickToBottomRef.current && messages.length > 1) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages, isLoading, isOpen]);

  useEffect(() => {
    const element = inputRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 132)}px`;
  }, [input, isOpen]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const openChat = useCallback(() => {
    if (window.innerWidth > 640) {
      setPanelPos({
        x: Math.max(12, window.innerWidth - Math.min(isExpanded ? 780 : 420, window.innerWidth - 24) - 20),
        y: Math.max(12, window.innerHeight - Math.min(isExpanded ? 780 : 640, window.innerHeight - 24) - 20),
      });
    }
    setIsOpen(true);
    setHasUnread(false);
    stickToBottomRef.current = true;
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [isExpanded]);

  const startDrag = (e: React.PointerEvent<HTMLDivElement>, target: DragTarget) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (target === 'panel' && window.innerWidth <= 640) return;
    if (target === 'panel' && (e.target as HTMLElement).closest('button, .tx-lang-wrap')) return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    const origin = target === 'button' ? buttonPos ?? { x: 0, y: 0 } : panelPos;
    dragRef.current = {
      active: true,
      moved: false,
      target,
      startX: e.clientX,
      startY: e.clientY,
      originX: origin.x,
      originY: origin.y,
    };
  };

  const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state.active) return;

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) state.moved = true;
    if (!state.moved) return;

    const element = state.target === 'button' ? buttonRef.current : panelRef.current;
    const position = {
      x: clamp(state.originX + dx, 12, Math.max(12, window.innerWidth - (element?.offsetWidth ?? 56) - 12)),
      y: clamp(state.originY + dy, 12, Math.max(12, window.innerHeight - (element?.offsetHeight ?? 56) - 12)),
    };

    if (state.target === 'button') setButtonPos(position);
    else setPanelPos(position);
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state.active) return;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    state.active = false;
    if (state.target === 'button' && !state.moved && e.type === 'pointerup') openChat();
  };

  const getActivePageContext = useCallback((): PageContext => {
    const main = document.querySelector<HTMLElement>('main') || document.body;
    const panelText = panelRef.current && main.contains(panelRef.current) ? panelRef.current.innerText : '';

    const collect = (selector: string) =>
      Array.from(main.querySelectorAll<HTMLElement>(selector))
        .filter((element) => !element.closest('.tx-root'))
        .map((element) =>
          (element.innerText || element.getAttribute('aria-label') || element.getAttribute('placeholder') || '').trim()
        )
        .filter(Boolean)
        .slice(0, 30);

    return {
      url: window.location.pathname,
      title: document.title,
      content: main.innerText
        .replace(panelText, '')
        .replace(/\t/g, ' | ')
        .replace(/ {2,}/g, ' ')
        .replace(/\n{2,}/g, '\n')
        .trim()
        .slice(0, 5000),
      headings: collect('h1, h2, h3'),
      components: collect('button, select, input:not([type="password"]):not([type="hidden"])'),
    };
  }, []);

  const sendMessage = useCallback(
    async (text: string, history: Message[]) => {
      const content = text.trim();
      if (!content || abortRef.current) return;

      const controller = new AbortController();
      abortRef.current = controller;

      const nextMessages: Message[] = [
        ...history,
        { id: createId(), role: 'user', content, createdAt: Date.now() },
      ];

      setMessages(nextMessages);
      setIsLoading(true);
      setShowScrollDown(false);
      stickToBottomRef.current = true;

      const reply = (body: string, isError = false) => {
        if (abortRef.current !== controller) return;
        setMessages((prev) => [
          ...prev,
          { id: createId(), role: 'assistant', content: body, createdAt: Date.now(), isError },
        ]);
        if (!isOpenRef.current) setHasUnread(true);
      };

      try {
        const historyPayload = nextMessages
          .filter((message) => !message.isError && message.id !== 'welcome')
          .map((message, idx, arr) => ({
            role: message.role,
            content:
              idx === arr.length - 1 && message.role === 'user' && language !== 'id'
                ? `${message.content}\n\n(Please reply strictly in ${LOCALES[language].responseLang}.)`
                : message.content,
          }));

        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: historyPayload,
            pageContext: getActivePageContext(),
            provider,
            model: provider === 'sumopod' ? sumopodModel : undefined,
          }),
          signal: controller.signal,
        });

        const data: { reply?: string; error?: string } = await response.json().catch(() => ({}));

        if (!response.ok || !data.reply) {
          throw new Error(data.error || copy.aiError);
        }

        reply(data.reply);
      } catch (error) {
        const message = error instanceof Error ? error.message : copy.connError;
        reply(
          controller.signal.aborted ? copy.aborted : `**System Alert:** ${message}`,
          true
        );
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setIsLoading(false);
        }
      }
    },
    [getActivePageContext, provider, sumopodModel, language, copy.aiError, copy.connError, copy.aborted]
  );

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input.trim() || isLoading) return;
    sendMessage(input, messages);
    setInput('');
  };

  const handleRetry = () => {
    const index = messages.map((message) => message.role).lastIndexOf('user');
    if (index < 0) return;
    sendMessage(messages[index].content, messages.slice(0, index));
  };

  const handleClear = () => {
    const controller = abortRef.current;
    abortRef.current = null;
    controller?.abort();
    setIsLoading(false);
    setShowScrollDown(false);
    setMessages([createWelcome(language)]);
    setInput('');
    inputRef.current?.focus();
  };

  const handleCopyMessage = async (message: Message) => {
    await copyText(message.content);
    setCopiedId(message.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const element = e.currentTarget;
    const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
    stickToBottomRef.current = distance < 80;
    setShowScrollDown(distance > 160);
  };

  const handleLanguageSelect = (next: LangCode) => {
    setLanguage(next);
    setIsLangOpen(false);
  };

  const isFloating = viewMode === 'floating';
  const isDark = theme === 'dark';
  const lastMessageId = messages[messages.length - 1]?.id;
  const currentLang = LANGUAGE_OPTIONS.find((item) => item.code === language) ?? LANGUAGE_OPTIONS[0];

  const headerActions: { title: string; icon: LucideIcon; desktopOnly?: boolean; onClick: () => void }[] = [
    {
      title: showEngine ? copy.titles.engineHide : copy.titles.engineShow,
      icon: SlidersHorizontal,
      onClick: () => setShowEngine((prev) => !prev),
    },
    {
      title: isDark ? copy.titles.light : copy.titles.dark,
      icon: isDark ? Sun : Moon,
      onClick: () => setTheme(isDark ? 'light' : 'dark'),
    },
    {
      title: isExpanded ? copy.titles.shrink : copy.titles.expand,
      icon: isExpanded ? Minimize2 : Maximize2,
      desktopOnly: true,
      onClick: () => setIsExpanded((prev) => !prev),
    },
    {
      title: isFloating ? copy.titles.sidebar : copy.titles.floating,
      icon: isFloating ? PanelRight : AppWindow,
      desktopOnly: true,
      onClick: () => setViewMode(isFloating ? 'sidebar' : 'floating'),
    },
    { title: copy.titles.clear, icon: Trash2, onClick: handleClear },
    { title: copy.titles.close, icon: X, onClick: () => setIsOpen(false) },
  ];

  return (
    <>
      <style>{TRANSAI_CSS}</style>

      {!isOpen && buttonPos && (
        <div
          ref={buttonRef}
          role="button"
          tabIndex={0}
          aria-label="Terra AI"
          data-no-translate="true"
          data-theme={theme}
          className="tx-root tx-launcher"
          style={{ transform: `translate3d(${buttonPos.x}px, ${buttonPos.y}px, 0)` }}
          onPointerDown={(e) => startDrag(e, 'button')}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openChat();
            }
          }}
        >
          <GripVertical className="tx-grip" size={14} />
          <span className="tx-orb">
            <img src={LOGO_SRC} alt="" draggable={false} />
            {hasUnread && <span className="tx-unread" />}
          </span>
          <span className="tx-launcher-copy">
            <span className="tx-launcher-name">Terra AI</span>
            <span className="tx-launcher-sub">{hasUnread ? copy.launcherUnread : copy.launcherSub}</span>
          </span>
          <span className={`tx-led ${isLoading ? 'tx-busy' : ''}`} />
        </div>
      )}

      {isOpen && (
        <aside
          ref={panelRef}
          aria-label="Terra AI Assistant"
          data-no-translate="true"
          data-theme={theme}
          className={`tx-root tx-panel ${isFloating ? 'tx-floating' : 'tx-sidebar'} ${isExpanded ? 'tx-expanded' : ''}`}
          style={isFloating ? { left: panelPos.x, top: panelPos.y } : undefined}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              if (isLangOpen) setIsLangOpen(false);
              else setIsOpen(false);
            }
          }}
        >
          <div className="tx-beam" />

          <div
            className={`tx-header ${isFloating ? 'tx-drag' : ''}`}
            onPointerDown={(e) => {
              if (isFloating) startDrag(e, 'panel');
            }}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <div className="tx-brand">
              <span className="tx-orb">
                <img src={LOGO_SRC} alt="" draggable={false} />
              </span>
              <div>
                <h3 className="tx-title">Terra AI</h3>
                <div className="tx-status">
                  <span className={`tx-led ${isLoading ? 'tx-busy' : ''}`} />
                  {isLoading ? copy.analyzing : copy.online}
                </div>
              </div>
            </div>

            <div className="tx-actions">
              <div ref={langRef} className="tx-lang-wrap">
                <button
                  type="button"
                  className="tx-lang-btn"
                  title={copy.titles.lang}
                  aria-label={copy.titles.lang}
                  onClick={() => setIsLangOpen((prev) => !prev)}
                >
                  <Globe size={13} />
                  <span>{currentLang.short}</span>
                </button>
                {isLangOpen && (
                  <div className="tx-lang-menu">
                    {LANGUAGE_OPTIONS.map((option) => {
                      const active = option.code === language;
                      return (
                        <button
                          key={option.code}
                          type="button"
                          className={`tx-lang-item ${active ? 'tx-active' : ''}`}
                          onClick={() => handleLanguageSelect(option.code)}
                        >
                          <span>{option.label}</span>
                          {active && <Check size={13} />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {headerActions.map(({ title, icon: Icon, desktopOnly, onClick }) => (
                <button
                  key={title}
                  type="button"
                  className={`tx-icon-btn ${desktopOnly ? 'tx-desktop-only' : ''}`}
                  title={title}
                  aria-label={title}
                  onClick={onClick}
                >
                  <Icon size={16} />
                </button>
              ))}
            </div>
          </div>

          {showEngine && (
            <div className="tx-engine">
              <div className="tx-segment" role="group" aria-label="AI Mode">
                {PROVIDERS.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={provider === value}
                    disabled={isLoading}
                    onClick={() => setProvider(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {provider === 'sumopod' && (
                <select
                  className="tx-select"
                  aria-label="Sumopod Model"
                  value={sumopodModel}
                  disabled={isLoading}
                  onChange={(e) => setSumopodModel(e.target.value)}
                >
                  {SUMOPOD_MODELS.map((model) => (
                    <option key={model} value={model}>
                      {model}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="tx-chips">
            {copy.quickActions.map(({ label, icon: Icon, prompt }) => (
              <button
                key={label}
                type="button"
                className="tx-chip"
                disabled={isLoading}
                onClick={() => sendMessage(prompt, messages)}
              >
                <Icon size={13} />
                {label}
              </button>
            ))}
          </div>

          <div className="tx-body">
            <div className="tx-messages tx-scroll" onScroll={handleScroll} aria-live="polite">
              {messages.length === 1 && messages[0].id === 'welcome' ? (
                <div className="tx-idle-hero">
                  <div className="tx-idle-top">
                    <span className="tx-orb tx-orb-lg">
                      <img src={LOGO_SRC} alt="" draggable={false} />
                    </span>
                    <div className="tx-idle-head">
                      <h4 className="tx-idle-title">Terra AI</h4>
                      <p className="tx-idle-sub">{copy.launcherSub}</p>
                    </div>
                  </div>
                  <MessageContent text={messages[0].content} copy={copy} />
                  <div className="tx-suggest">
                    {copy.suggestions.map(({ label, icon: Icon, prompt }) => (
                      <button
                        key={label}
                        type="button"
                        className="tx-card"
                        onClick={() => sendMessage(prompt, messages)}
                      >
                        <Icon size={18} />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((message) => {
                  const isUser = message.role === 'user';
                  const isWide = !isUser && /\|\s*:?-{2,}/.test(message.content);

                  return (
                    <div key={message.id} className={`tx-msg ${isUser ? 'tx-user' : ''}`}>
                      {!isUser && (
                        <span className="tx-orb tx-orb-sm">
                          <img src={LOGO_SRC} alt="" draggable={false} />
                        </span>
                      )}
                      <div className={`tx-col ${isWide ? 'tx-wide' : ''}`}>
                        <div className={`tx-bubble ${message.isError ? 'tx-error' : ''}`}>
                          {isUser ? message.content : <MessageContent text={message.content} copy={copy} />}
                        </div>
                        <div className="tx-meta">
                          <span suppressHydrationWarning>{formatTime(message.createdAt, language)}</span>
                          {!isUser && !message.isError && message.id !== 'welcome' && (
                            <button type="button" className="tx-link" onClick={() => handleCopyMessage(message)}>
                              {copiedId === message.id ? <Check size={12} /> : <Copy size={12} />}
                              {copiedId === message.id ? copy.copied : copy.copy}
                            </button>
                          )}
                          {message.isError && message.id === lastMessageId && !isLoading && (
                            <button type="button" className="tx-link" onClick={handleRetry}>
                              <RotateCcw size={12} />
                              {copy.retry}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}

              {isLoading && (
                <div className="tx-msg">
                  <span className="tx-orb tx-orb-sm">
                    <img src={LOGO_SRC} alt="" draggable={false} />
                  </span>
                  <div className="tx-typing">
                    <span>
                      <span className="tx-dot" />
                      <span className="tx-dot" />
                      <span className="tx-dot" />
                    </span>
                    {copy.analyzingBubble}
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {showScrollDown && (
              <button
                type="button"
                className="tx-down"
                onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })}
              >
                <ChevronDown size={14} />
                {copy.latest}
              </button>
            )}
          </div>

          <div className="tx-footer">
            <form className="tx-composer" onSubmit={handleSubmit}>
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                className="tx-scroll"
                placeholder={copy.placeholder}
                aria-label={copy.placeholder}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
              />
              {isLoading ? (
                <button
                  key="stop"
                  type="button"
                  className="tx-send tx-stop"
                  aria-label="Stop"
                  onClick={() => abortRef.current?.abort()}
                >
                  <Square fill="currentColor" size={13} />
                </button>
              ) : (
                <button
                  key="send"
                  type="submit"
                  className="tx-send"
                  aria-label="Send"
                  disabled={!input.trim()}
                >
                  <Send size={15} />
                </button>
              )}
            </form>
            <div className="tx-hint">
              <span>{copy.hint}</span>
              <span>Transindo AI</span>
            </div>
          </div>
        </aside>
      )}
    </>
  );
}
