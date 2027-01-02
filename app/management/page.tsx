import React from "react";

export default function HomePage() {
  return (
    <div className="flex flex-col items-center justify-center w-full h-full min-h-[calc(100vh-5rem)] p-4 sm:p-6 text-center animate-in fade-in zoom-in-95 duration-500">
      <div className="w-20 h-20 sm:w-24 sm:h-24 mb-6 sm:mb-8 rounded-full bg-gradient-to-br from-emerald-100 to-teal-50 dark:from-emerald-500/20 dark:to-teal-500/10 flex items-center justify-center border border-emerald-200 dark:border-emerald-400/30 shadow-xl shadow-emerald-100/50 dark:shadow-emerald-950/50">
        <span className="text-4xl sm:text-5xl">👋</span>
      </div>

      <h1 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-800 dark:text-slate-100 mb-4 sm:mb-5 px-2">
        Selamat Datang di <br className="md:hidden" />
        <span className="bg-gradient-to-r from-emerald-600 to-teal-600 dark:from-emerald-300 dark:to-teal-300 bg-clip-text text-transparent drop-shadow-sm">
          TRANSINDO AIOT STUDIO
        </span>
      </h1>

      <p className="text-slate-500 dark:text-slate-400 max-w-lg mx-auto text-sm md:text-base leading-relaxed mb-8 sm:mb-10 font-medium px-2">
        Sistem monitoring produksi dan manajemen terintegrasi. Silakan pilih menu pada navigasi di atas atau sidebar untuk memulai aktivitas Anda.
      </p>

      <div className="flex gap-4">
        <div className="px-5 sm:px-6 py-2.5 sm:py-3 rounded-full bg-white dark:bg-[#0d1d16] border border-slate-200 dark:border-emerald-400/25 shadow-sm text-[11px] sm:text-xs font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-widest animate-pulse">
          Pilih Menu Untuk Memulai
        </div>
      </div>
    </div>
  );
}