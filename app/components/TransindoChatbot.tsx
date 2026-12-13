'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  MessageSquare,
  X,
  Send,
  Sparkles,
  Bot,
  Loader2,
  PanelRight,
  AppWindow,
  GripVertical,
  Cpu,
  Sun,
  Moon,
} from 'lucide-react';

type ModelOption =
  | 'glm-5.3-flash'
  | 'deepseek-v4-flash'
  | 'deepseek-v4.1-flash:netra'
  | 'qwen4-max'
  | 'text-embedding-3-small';

type ViewMode = 'floating' | 'sidebar';
type ThemeMode = 'light' | 'dark';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface Position {
  x: number;
  y: number;
}

const AVAILABLE_MODELS: { value: ModelOption; label: string }[] = [
  { value: 'glm-5.3-flash', label: 'glm-5.3-flash' },
  { value: 'deepseek-v4-flash', label: 'deepseek-v4-flash' },
  { value: 'deepseek-v4.1-flash:netra', label: 'deepseek-v4.1-flash:netra' },
  { value: 'qwen4-max', label: 'qwen4-max' },
  { value: 'text-embedding-3-small', label: 'text-embedding-3-small' },
];

function FormattedMessage({
  text,
  theme,
}: {
  text: string;
  theme: ThemeMode;
}) {
  const parts = text.split(/(\*\*.*?\*\*)/g);
  return (
    <div className="space-y-1 whitespace-pre-wrap">
      {parts.map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return (
            <strong
              key={i}
              className={
                theme === 'light'
                  ? 'font-semibold text-slate-900'
                  : 'font-semibold text-cyan-200'
              }
            >
              {part.slice(2, -2)}
            </strong>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </div>
  );
}

export default function TransindoChatbot() {
  const [isOpen, setIsOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('floating');
  // Default Light Theme
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [selectedModel, setSelectedModel] = useState<ModelOption>('glm-5.3-flash');
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      content:
        'Halo! Selamat datang di **TransAI** — asisten cerdas Transindo.\n• **Summary Page:** Ringkasan instan halaman aktif\n• **Management Data:** Cost Analysis, BOM, Master Material, Material QO & Project',
    },
  ]);

  const [buttonPos, setButtonPos] = useState<Position>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const dragStateRef = useRef({
    pointerDown: false,
    moved: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  const buttonRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const updateDefaultPos = () => {
      setButtonPos((prev) => {
        if (prev.x === 0 && prev.y === 0) {
          return {
            x: Math.max(16, window.innerWidth - 165),
            y: Math.max(16, window.innerHeight - 72),
          };
        }
        return {
          x: Math.min(Math.max(12, prev.x), Math.max(12, window.innerWidth - 160)),
          y: Math.min(Math.max(12, prev.y), Math.max(12, window.innerHeight - 60)),
        };
      });
    };

    updateDefaultPos();
    window.addEventListener('resize', updateDefaultPos);
    return () => window.removeEventListener('resize', updateDefaultPos);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);

    dragStateRef.current = {
      pointerDown: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      originX: buttonPos.x,
      originY: buttonPos.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.pointerDown) return;

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;

    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      if (!state.moved) {
        state.moved = true;
        setIsDragging(true);
      }
    }

    if (state.moved) {
      const elWidth = buttonRef.current?.offsetWidth || 150;
      const elHeight = buttonRef.current?.offsetHeight || 46;
      const maxX = Math.max(12, window.innerWidth - elWidth - 12);
      const maxY = Math.max(12, window.innerHeight - elHeight - 12);

      setButtonPos({
        x: Math.min(Math.max(12, state.originX + dx), maxX),
        y: Math.min(Math.max(12, state.originY + dy), maxY),
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.pointerDown) return;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const wasMoved = state.moved;
    state.pointerDown = false;
    state.moved = false;
    setIsDragging(false);

    if (!wasMoved) {
      setIsOpen(true);
    }
  };

  const getActivePageCache = () => {
    if (typeof window === 'undefined') return null;

    const mainElement = document.querySelector('main') || document.body;
    const rawText = mainElement?.innerText || '';
    const cleanedText = rawText.replace(/\s+/g, ' ').trim().slice(0, 3500);

    return {
      url: window.location.pathname,
      title: document.title,
      content: cleanedText,
    };
  };

  const handleSend = useCallback(
    async (customPrompt?: string) => {
      const textToSend = customPrompt ?? input;
      if (!textToSend.trim() || isLoading) return;

      const userMessage: Message = { role: 'user', content: textToSend };
      const updatedMessages = [...messages, userMessage];

      setMessages(updatedMessages);
      if (!customPrompt) setInput('');
      setIsLoading(true);

      try {
        const pageContext = getActivePageCache();

        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: updatedMessages,
            pageContext,
            model: selectedModel,
          }),
        });

        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.error || 'Gagal mendapatkan respons.');
        }

        setMessages((prev) => [...prev, { role: 'assistant', content: data.reply }]);
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : 'Terjadi kesalahan koneksi.';
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: `• **System Alert:** ${msg}` },
        ]);
      } finally {
        setIsLoading(false);
      }
    },
    [input, isLoading, messages, selectedModel]
  );

  const isLight = theme === 'light';

  const containerSurface = isLight
    ? 'border-sky-200/90 bg-white/95 text-slate-800 shadow-[0_20px_50px_rgba(14,116,144,0.14)]'
    : 'border-cyan-400/25 bg-slate-950/95 text-slate-100 shadow-[0_20px_60px_rgba(6,182,212,0.18)]';

  const layoutClasses =
    viewMode === 'sidebar'
      ? `fixed top-0 right-0 z-50 flex h-screen w-full max-w-[440px] flex-col border-l ${containerSurface} backdrop-blur-xl transition-all duration-300`
      : `fixed bottom-5 right-5 z-50 flex h-[560px] w-[400px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border ${containerSurface} backdrop-blur-xl transition-all duration-300`;

  return (
    <>
      {/* Tombol Floating yang Bisa Digeser Bebas */}
      {!isOpen && (
        <div
          ref={buttonRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          style={{
            transform: `translate3d(${buttonPos.x}px, ${buttonPos.y}px, 0)`,
            touchAction: 'none',
          }}
          title="Geser untuk memindahkan • Klik untuk membuka TransAI"
          className={`fixed left-0 top-0 z-50 flex select-none items-center gap-2 rounded-full border px-3.5 py-2.5 backdrop-blur-md transition-shadow ${
            isLight
              ? 'border-sky-300/90 bg-white/95 text-slate-800 shadow-[0_10px_28px_rgba(2,132,199,0.2)] hover:border-sky-400'
              : 'border-cyan-400/40 bg-slate-900/95 text-white shadow-[0_0_24px_rgba(34,211,238,0.28)] hover:border-cyan-300/70'
          } ${isDragging ? 'cursor-grabbing scale-105' : 'cursor-grab'}`}
        >
          <GripVertical
            className={`h-3.5 w-3.5 ${isLight ? 'text-sky-500' : 'text-cyan-400/80'}`}
          />
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-tr from-sky-500 to-indigo-600 text-white">
            <Bot className="h-3.5 w-3.5" />
          </span>
          <span className="text-xs font-semibold tracking-wide">TransAI</span>
          <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]" />
        </div>
      )}

      {/* Panel Utama Chatbot */}
      {isOpen && (
        <aside className={layoutClasses} aria-label="TransAI Assistant">
          {/* Header */}
          <div
            className={`flex items-center justify-between border-b px-4 py-3 ${
              isLight
                ? 'border-slate-200/80 bg-gradient-to-r from-sky-50 via-indigo-50/70 to-white'
                : 'border-white/10 bg-gradient-to-r from-cyan-500/15 via-indigo-500/10 to-transparent'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-xl border ${
                  isLight
                    ? 'border-sky-200 bg-sky-500/10 text-sky-600'
                    : 'border-cyan-400/30 bg-cyan-500/15 text-cyan-300'
                }`}
              >
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h3
                    className={`text-sm font-semibold tracking-wide ${
                      isLight ? 'text-slate-900' : 'text-white'
                    }`}
                  >
                    TransAI
                  </h3>
                  <span
                    className={`rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${
                      isLight
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-cyan-400/30 bg-cyan-400/10 text-cyan-300'
                    }`}
                  >
                    LIVE
                  </span>
                </div>
                
                <p
                  className={`text-[11px] ${
                    isLight ? 'text-slate-500' : 'text-slate-400'
                  }`}
                >
                  Transindo Assistant • {isLight ? 'Light Mode' : 'Dark Mode'}
                </p>
              </div>
            </div>

            {/* Theme Toggle, View Mode Toggle & Close */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
                title={isLight ? 'Aktifkan Dark Theme' : 'Aktifkan Light Theme'}
                aria-label="Ganti Tema"
                className={`rounded-lg border p-1.5 transition ${
                  isLight
                    ? 'border-slate-200 bg-white text-slate-600 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-600'
                    : 'border-white/10 bg-white/5 text-amber-300 hover:border-cyan-400/40 hover:bg-white/10'
                }`}
              >
                {isLight ? (
                  <Moon className="h-3.5 w-3.5" />
                ) : (
                  <Sun className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  setViewMode((prev) => (prev === 'floating' ? 'sidebar' : 'floating'))
                }
                title={
                  viewMode === 'floating'
                    ? 'Ubah ke Full Sidebar Kanan'
                    : 'Ubah ke Floating Window'
                }
                className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                  isLight
                    ? 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:border-cyan-400/40 hover:bg-cyan-500/15 hover:text-cyan-200'
                }`}
              >
                {viewMode === 'floating' ? (
                  <>
                    <PanelRight
                      className={`h-3.5 w-3.5 ${
                        isLight ? 'text-sky-600' : 'text-cyan-400'
                      }`}
                    />
                    <span className="hidden sm:inline">Sidebar</span>
                  </>
                ) : (
                  <>
                    <AppWindow
                      className={`h-3.5 w-3.5 ${
                        isLight ? 'text-sky-600' : 'text-cyan-400'
                      }`}
                    />
                    <span className="hidden sm:inline">Float</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Tutup TransAI"
                className={`rounded-lg p-1.5 transition ${
                  isLight
                    ? 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                    : 'text-slate-400 hover:bg-white/10 hover:text-white'
                }`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Control Bar: Model Selector & Quick Summary */}
          <div
            className={`flex items-center justify-between gap-2 border-b px-3 py-2 text-xs ${
              isLight
                ? 'border-slate-200/80 bg-slate-50/90'
                : 'border-white/10 bg-slate-900/70'
            }`}
          >
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <Cpu
                className={`h-3.5 w-3.5 shrink-0 ${
                  isLight ? 'text-sky-600' : 'text-cyan-400'
                }`}
              />
              <select
                id="model-select"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value as ModelOption)}
                className={`w-full truncate rounded-lg border px-2 py-1 text-[11px] font-medium focus:outline-none ${
                  isLight
                    ? 'border-slate-200 bg-white text-slate-700 focus:border-sky-400'
                    : 'border-white/10 bg-slate-950/90 text-slate-200 focus:border-cyan-400/60'
                }`}
              >
                {AVAILABLE_MODELS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() =>
                handleSend(
                  'Buatkan summary poin-poin penting dari halaman yang sedang dibuka ini.'
                )
              }
              disabled={isLoading}
              className={`flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-50 ${
                isLight
                  ? 'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100'
                  : 'border-cyan-400/30 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
              }`}
            >
              <Sparkles
                className={`h-3 w-3 ${isLight ? 'text-sky-600' : 'text-cyan-300'}`}
              />
              Summary
            </button>
          </div>

          {/* Area Percakapan */}
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5 text-[13px]">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                    msg.role === 'user'
                      ? isLight
                        ? 'rounded-br-sm bg-gradient-to-br from-sky-500 to-indigo-600 font-medium text-white shadow-[0_4px_14px_rgba(2,132,199,0.22)]'
                        : 'rounded-br-sm bg-gradient-to-br from-cyan-500 to-indigo-600 font-medium text-white shadow-[0_4px_16px_rgba(6,182,212,0.25)]'
                      : isLight
                        ? 'rounded-bl-sm border border-slate-200/90 bg-slate-100/90 text-slate-800'
                        : 'rounded-bl-sm border border-white/10 bg-slate-900/90 text-slate-200'
                  }`}
                >
                  {msg.role === 'assistant' ? (
                    <FormattedMessage text={msg.content} theme={theme} />
                  ) : (
                    msg.content
                  )}
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex justify-start">
                <div
                  className={`flex items-center gap-2 rounded-2xl rounded-bl-sm border px-3.5 py-2.5 text-xs ${
                    isLight
                      ? 'border-sky-200 bg-sky-50/80 text-sky-700'
                      : 'border-cyan-400/20 bg-slate-900/90 text-cyan-300'
                  }`}
                >
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>TransAI sedang menganalisis...</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className={`border-t p-3 ${
              isLight
                ? 'border-slate-200/80 bg-slate-50/80'
                : 'border-white/10 bg-slate-900/80'
            }`}
          >
            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 transition ${
                isLight
                  ? 'border-slate-200 bg-white focus-within:border-sky-400'
                  : 'border-white/10 bg-slate-950/90 focus-within:border-cyan-400/50'
              }`}
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Tanya TransAI soal data / halaman..."
                className={`flex-1 bg-transparent py-1 text-xs focus:outline-none ${
                  isLight
                    ? 'text-slate-800 placeholder-slate-400'
                    : 'text-slate-100 placeholder-slate-500'
                }`}
              />
              <button
                type="submit"
                disabled={isLoading || !input.trim()}
                aria-label="Kirim pesan"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white transition hover:brightness-110 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>
        </aside>
      )}
    </>
  );
}