"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  User,
  AtSign,
  Mail,
  Phone,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
} from "lucide-react";

type RegisterForm = {
  name: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
};

const emptyForm: RegisterForm = {
  name: "",
  email: "",
  phone: "",
  password: "",
  confirmPassword: "",
};

const getUsernameFromEmail = (email: string) => {
  const cleaned = email.trim().toLowerCase();
  const atIndex = cleaned.indexOf("@");
  return atIndex > 0 ? cleaned.slice(0, atIndex) : cleaned;
};

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 transition-all";

const labelClass = "text-xs font-bold uppercase tracking-wider text-slate-600";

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

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState<RegisterForm>(emptyForm);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const [registeredInfo, setRegisteredInfo] = useState<{ email: string; username: string } | null>(null);

  const generatedUsername = useMemo(() => getUsernameFromEmail(form.email), [form.email]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const trimmedName = form.name.trim();
    const normalizedEmail = form.email.trim().toLowerCase();
    const trimmedPhone = form.phone.trim();

    if (!trimmedName || !normalizedEmail || !form.password) {
      setError("Nama lengkap, email, dan kata sandi wajib diisi.");
      return;
    }

    if (form.password !== form.confirmPassword) {
      setError("Kata sandi dan konfirmasi kata sandi tidak cocok.");
      return;
    }

    const username = getUsernameFromEmail(normalizedEmail);

    setLoading(true);
    try {
      const payload = {
        name: trimmedName,
        username,
        email: normalizedEmail,
        phone: trimmedPhone || null,
        password: form.password,
        authority: "User",
      };

      const response = await fetch("/api/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.error || "Gagal melakukan registrasi.");
      }

      setRegisteredInfo({
        email: normalizedEmail,
        username,
      });
      setIsSuccess(true);
      setForm(emptyForm);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan pada server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans relative overflow-hidden">
      <div className="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full bg-indigo-200/40 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-violet-200/40 blur-3xl" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:22px_22px] opacity-60" />

      <header className="relative z-10 w-full border-b border-slate-200 bg-white/85 backdrop-blur-md sticky top-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3 select-none">
            <div className="h-9 w-9 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center shadow-sm">
              <BrandMark className="w-6 h-6" />
            </div>
            <div className="flex flex-col leading-none">
              <span className="text-base font-extrabold tracking-wider bg-gradient-to-r from-cyan-500 via-blue-600 to-indigo-600 bg-clip-text text-transparent">
                TRANSINDO
              </span>
              <span className="mt-0.5 text-[10px] font-bold tracking-[0.22em] text-slate-500 uppercase">
                AIOT STUDIO
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-2 text-sm font-semibold">
            <Link
              href="/"
              className="px-3.5 py-2 rounded-xl text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
            >
              Masuk
            </Link>
          </nav>
        </div>
      </header>

      <main className="relative z-10 flex-1 w-full flex items-center justify-center py-10 px-4 sm:px-6">
        <div className="w-full max-w-md">
          {isSuccess ? (
            <div className="rounded-3xl border border-slate-200 bg-white/95 backdrop-blur-sm p-8 shadow-xl shadow-slate-200/60 text-center flex flex-col items-center gap-5 animate-in fade-in zoom-in-95 duration-300">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 border border-emerald-200">
                <CheckCircle2 className="h-8 w-8 text-emerald-600" />
              </div>

              <div className="space-y-1.5">
                <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
                  Registrasi Berhasil!
                </h2>
                <p className="text-slate-500 text-sm">
                  Akun Anda telah aktif sebagai <span className="font-semibold text-slate-700">User</span>. Anda dapat masuk menggunakan email atau username berikut:
                </p>
              </div>

              {registeredInfo && (
                <div className="w-full rounded-2xl bg-slate-50 border border-slate-200 p-4 text-left space-y-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Username</span>
                    <span className="font-mono font-semibold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-0.5 rounded-lg text-xs">
                      {registeredInfo.username}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Email</span>
                    <span className="font-medium text-slate-800 truncate">{registeredInfo.email}</span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => router.push("/")}
                className="mt-2 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-200 hover:shadow-xl hover:-translate-y-0.5 active:translate-y-0 transition-all"
              >
                Menuju Halaman Masuk
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="rounded-3xl border border-slate-200 bg-white/90 backdrop-blur-sm p-7 sm:p-9 shadow-xl shadow-slate-200/60 flex flex-col gap-6">
              <div className="flex flex-col gap-1.5 text-center">
                <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                  Buat Akun Baru
                </h1>
                <p className="text-sm text-slate-500">
                  Lengkapi data di bawah ini untuk mendaftar ke sistem.
                </p>
              </div>

              {error && (
                <div className="flex items-start gap-2.5 rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-sm text-rose-700 font-medium">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className={labelClass}>
                    Nama Lengkap <span className="text-rose-500">*</span>
                  </span>
                  <div className="relative">
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className={inputClass}
                      placeholder="Contoh: Budi Santoso"
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className={labelClass}>
                    Alamat Email <span className="text-rose-500">*</span>
                  </span>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className={inputClass}
                      placeholder="contoh@perusahaan.com"
                    />
                  </div>
                </label>

                <div className="flex flex-col gap-1.5">
                  <span className={labelClass}>Username (Otomatis)</span>
                  <div className="relative">
                    <AtSign className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      readOnly
                      value={generatedUsername}
                      placeholder="Terisi otomatis dari email"
                      className="w-full rounded-xl border border-slate-200 bg-slate-100 pl-10 pr-4 py-2.5 text-sm font-mono text-slate-600 cursor-not-allowed"
                    />
                  </div>
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className={labelClass}>Nomor Telepon</span>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="tel"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className={inputClass}
                      placeholder="0812xxxxxxxx"
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className={labelClass}>
                    Kata Sandi <span className="text-rose-500">*</span>
                  </span>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="new-password"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      className={`${inputClass} pr-11`}
                      placeholder="••••••••"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                      title={showPassword ? "Sembunyikan" : "Tampilkan"}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className={labelClass}>
                    Konfirmasi Kata Sandi <span className="text-rose-500">*</span>
                  </span>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      required
                      autoComplete="new-password"
                      value={form.confirmPassword}
                      onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                      className={`${inputClass} pr-11`}
                      placeholder="••••••••"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                      title={showConfirmPassword ? "Sembunyikan" : "Tampilkan"}
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-200 hover:shadow-xl hover:shadow-indigo-300 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-70 disabled:cursor-not-allowed disabled:hover:translate-y-0 transition-all flex justify-center items-center gap-2 uppercase tracking-wider"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Memproses...
                    </>
                  ) : (
                    "Daftar Sekarang"
                  )}
                </button>
              </form>

              <p className="text-center text-sm text-slate-500 pt-2 border-t border-slate-100">
                Sudah punya akun?{" "}
                <Link href="/" className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline">
                  Masuk di sini
                </Link>
              </p>
            </div>
          )}
        </div>
      </main>

      <footer className="relative z-10 w-full border-t border-slate-200 bg-white/80 backdrop-blur-sm py-5 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-medium text-slate-500">
          <p>© {new Date().getFullYear()} TRANSINDO AIOT STUDIO. Hak cipta dilindungi undang-undang.</p>
          <div className="flex items-center gap-5">
            <a href="#" className="hover:text-indigo-600 transition-colors">Kebijakan Privasi</a>
            <a href="#" className="hover:text-indigo-600 transition-colors">Syarat &amp; Ketentuan</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
