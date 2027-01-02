"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  RefreshCw,
  Search,
  UserPlus,
  Pencil,
  Trash2,
  X,
  Eye,
  EyeOff,
  ShieldCheck,
  User as UserIcon,
  Clock,
  Users,
  AlertCircle,
  CheckCircle2,
  Loader2,
} from "lucide-react";

type User = {
  id: string | number;
  name: string;
  username?: string | null;
  email: string;
  phone: string | null;
  password?: string | null;
  authority: string;
  created_at: string;
  updated_at?: string | null;
};

type FormMode = "add" | "edit";

type FormState = {
  id?: string | number;
  name: string;
  email: string;
  phone: string;
  authority: string;
  password: string;
};

type Notice = {
  type: "success" | "error";
  message: string;
};

const getUsernameFromEmail = (email?: string | null) => {
  if (!email) return "-";
  const cleaned = email.trim().toLowerCase();
  const atIndex = cleaned.indexOf("@");
  return atIndex > 0 ? cleaned.slice(0, atIndex) : cleaned;
};

const formatLastLogin = (value?: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const datePart = new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(date);

  const timePart = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(date);

  return { datePart, timePart: `${timePart} WIB` };
};

const emptyForm: FormState = {
  name: "",
  email: "",
  phone: "",
  authority: "User",
  password: "",
};

const inputClass =
  "w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-indigo-500 dark:focus:border-emerald-400 focus:ring-4 focus:ring-indigo-100 dark:focus:ring-emerald-400/20 transition-all";

const labelClass = "text-xs font-semibold text-slate-700 dark:text-slate-300";

export default function UserManagementPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [authorityFilter, setAuthorityFilter] = useState<"ALL" | "Admin" | "User">("ALL");
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formMode, setFormMode] = useState<FormMode>("edit");
  const [formState, setFormState] = useState<FormState>(emptyForm);
  const [showPassword, setShowPassword] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const showNotice = (type: Notice["type"], message: string) => {
    setNotice({ type, message });
    setTimeout(() => {
      setNotice((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  };

  const fetchUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/users", { cache: "no-store" });
      if (!response.ok) throw new Error("Gagal mengambil data pengguna");
      const data = await response.json();
      setUsers(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const stats = useMemo(() => {
    const total = users.length;
    const admins = users.filter((u) => u.authority === "Admin").length;
    const regularUsers = total - admins;
    return { total, admins, regularUsers };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((user) => {
      const matchesRole =
        authorityFilter === "ALL" ? true : (user.authority || "User") === authorityFilter;

      if (!matchesRole) return false;
      if (!q) return true;

      const username = (user.username || getUsernameFromEmail(user.email)).toLowerCase();
      return (
        user.name?.toLowerCase().includes(q) ||
        username.includes(q) ||
        user.email?.toLowerCase().includes(q) ||
        (user.phone || "").toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, authorityFilter]);

  const usersWithPassword = useMemo(
    () => filteredUsers.filter((user) => Boolean(user.password)),
    [filteredUsers]
  );

  const allPasswordsVisible = useMemo(
    () =>
      usersWithPassword.length > 0 &&
      usersWithPassword.every((user) => visiblePasswords[String(user.id)]),
    [usersWithPassword, visiblePasswords]
  );

  const togglePasswordVisibility = (id: string | number) => {
    const key = String(id);
    setVisiblePasswords((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const toggleAllPasswords = () => {
    if (usersWithPassword.length === 0) return;
    setVisiblePasswords((prev) => {
      const next = { ...prev };
      const shouldShow = !allPasswordsVisible;
      for (const user of usersWithPassword) {
        next[String(user.id)] = shouldShow;
      }
      return next;
    });
  };

  const openAddModal = () => {
    setFormMode("add");
    setFormState(emptyForm);
    setFormError(null);
    setShowPassword(false);
    setIsModalOpen(true);
  };

  const openEditModal = (user: User) => {
    setFormMode("edit");
    setFormState({
      id: user.id,
      name: user.name || "",
      email: user.email || "",
      phone: user.phone || "",
      authority: user.authority || "User",
      password: "",
    });
    setFormError(null);
    setShowPassword(false);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setFormError(null);
    setShowPassword(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formState.name.trim() || !formState.email.trim()) {
      setFormError("Nama lengkap dan email wajib diisi.");
      return;
    }

    if (formMode === "add" && !formState.password) {
      setFormError("Kata sandi wajib diisi untuk pengguna baru.");
      return;
    }

    setIsSaving(true);
    try {
      const isEdit = formMode === "edit";
      const response = await fetch("/api/users", {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEdit ? { id: formState.id } : {}),
          name: formState.name.trim(),
          email: formState.email.trim().toLowerCase(),
          phone: formState.phone.trim(),
          authority: formState.authority,
          password: formState.password,
        }),
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(
          result?.error || (isEdit ? "Gagal memperbarui pengguna" : "Gagal menambahkan pengguna")
        );
      }

      await fetchUsers();
      closeModal();
      showNotice(
        "success",
        isEdit ? "Data pengguna berhasil diperbarui." : "Pengguna baru berhasil ditambahkan."
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Gagal menyimpan data");
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const response = await fetch(`/api/users?id=${encodeURIComponent(String(deleteTarget.id))}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Gagal menghapus pengguna");

      const deletedKey = String(deleteTarget.id);
      setUsers((prev) => prev.filter((u) => String(u.id) !== deletedKey));
      setVisiblePasswords((prev) => {
        const next = { ...prev };
        delete next[deletedKey];
        return next;
      });
      showNotice("success", `Pengguna "${deleteTarget.name}" berhasil dihapus.`);
      setDeleteTarget(null);
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Gagal menghapus data");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">User Management</h1>
          <p className="text-sm text-slate-500 mt-1">
            Kelola akun pengguna, username, password, hak akses, dan riwayat login terakhir.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchUsers}
            disabled={loading}
            className="inline-flex items-center gap-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 px-3.5 py-2.5 rounded-xl text-sm font-medium shadow-sm transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 text-slate-500 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-sm shadow-indigo-200 transition-colors"
          >
            <UserPlus className="h-4 w-4" />
            Tambah User
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium ${
            notice.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-700"
              : "bg-rose-50 border-rose-200 text-rose-700"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {notice.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{notice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-1 rounded-lg hover:bg-black/5 transition-colors"
            aria-label="Tutup notifikasi"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center gap-4">
          <div className="h-11 w-11 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
            <Users className="h-5 w-5 text-indigo-600" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Total Pengguna</p>
            <p className="text-2xl font-bold text-slate-900 mt-0.5">{stats.total}</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center gap-4">
          <div className="h-11 w-11 rounded-xl bg-violet-50 border border-violet-100 flex items-center justify-center shrink-0">
            <ShieldCheck className="h-5 w-5 text-violet-600" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Admin</p>
            <p className="text-2xl font-bold text-slate-900 mt-0.5">{stats.admins}</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center gap-4">
          <div className="h-11 w-11 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center shrink-0">
            <UserIcon className="h-5 w-5 text-emerald-600" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">User</p>
            <p className="text-2xl font-bold text-slate-900 mt-0.5">{stats.regularUsers}</p>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, username, email, atau nomor telepon..."
              className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 transition-all"
            />
          </div>

          <div className="flex items-center gap-3">
            <select
              value={authorityFilter}
              onChange={(e) => setAuthorityFilter(e.target.value as "ALL" | "Admin" | "User")}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 font-medium focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 transition-all"
            >
              <option value="ALL">Semua Authority</option>
              <option value="Admin">Admin</option>
              <option value="User">User</option>
            </select>
            <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
              {filteredUsers.length} data
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-700">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-5 py-3.5 whitespace-nowrap">Nama Lengkap</th>
                <th className="px-5 py-3.5 whitespace-nowrap">Username</th>
                <th className="px-5 py-3.5 whitespace-nowrap">Email</th>
                <th className="px-5 py-3.5 whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5">
                    <span>Password</span>
                    {usersWithPassword.length > 0 && (
                      <button
                        type="button"
                        onClick={toggleAllPasswords}
                        className="p-1 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors normal-case"
                        title={
                          allPasswordsVisible
                            ? "Sembunyikan semua password"
                            : "Tampilkan semua password"
                        }
                        aria-label={
                          allPasswordsVisible
                            ? "Sembunyikan semua password"
                            : "Tampilkan semua password"
                        }
                      >
                        {allPasswordsVisible ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </th>
                <th className="px-5 py-3.5 whitespace-nowrap">No. Telepon</th>
                <th className="px-5 py-3.5 whitespace-nowrap">Authority</th>
                <th className="px-5 py-3.5 whitespace-nowrap">Login Terakhir</th>
                <th className="px-5 py-3.5 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-slate-500">
                    <div className="inline-flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                      <span>Memuat data pengguna...</span>
                    </div>
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-rose-600 font-medium">
                    {error}
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-slate-500">
                    Tidak ada data pengguna yang sesuai.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const userIdKey = String(user.id);
                  const username = user.username || getUsernameFromEmail(user.email);
                  const lastLogin = formatLastLogin(user.updated_at);
                  const initial = (user.name || username || "U").charAt(0).toUpperCase();
                  const isAdmin = user.authority === "Admin";
                  const isPasswordVisible = Boolean(visiblePasswords[userIdKey]);

                  return (
                    <tr key={userIdKey} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <div
                            className={`h-9 w-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                              isAdmin
                                ? "bg-indigo-100 text-indigo-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {initial}
                          </div>
                          <span className="font-semibold text-slate-900">{user.name}</span>
                        </div>
                      </td>

                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span className="inline-flex items-center rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-1 font-mono text-xs font-medium text-slate-700">
                          {username}
                        </span>
                      </td>

                      <td className="px-5 py-3.5 whitespace-nowrap text-slate-600">{user.email}</td>

                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {user.password ? (
                          <div className="inline-flex items-center gap-2 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1">
                            <span
                              className={`font-mono text-xs min-w-[76px] ${
                                isPasswordVisible
                                  ? "text-slate-800 select-all"
                                  : "text-slate-400 tracking-widest select-none"
                              }`}
                            >
                              {isPasswordVisible ? user.password : "••••••••"}
                            </span>
                            <button
                              type="button"
                              onClick={() => togglePasswordVisibility(userIdKey)}
                              className="p-0.5 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                              title={
                                isPasswordVisible ? "Sembunyikan password" : "Tampilkan password"
                              }
                              aria-label={
                                isPasswordVisible
                                  ? `Sembunyikan password ${user.name}`
                                  : `Tampilkan password ${user.name}`
                              }
                            >
                              {isPasswordVisible ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 italic">-</span>
                        )}
                      </td>

                      <td className="px-5 py-3.5 whitespace-nowrap text-slate-600">
                        {user.phone || <span className="text-slate-400">-</span>}
                      </td>

                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                            isAdmin
                              ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                              : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          }`}
                        >
                          {user.authority || "User"}
                        </span>
                      </td>

                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {lastLogin ? (
                          <div className="flex items-center gap-2 text-xs">
                            <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <div className="flex flex-col leading-tight">
                              <span className="font-medium text-slate-800">
                                {lastLogin.datePart}
                              </span>
                              <span className="text-slate-400">{lastLogin.timePart}</span>
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 italic">Belum login</span>
                        )}
                      </td>

                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(user)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(user)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm"
          onClick={closeModal}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {formMode === "edit" ? "Edit Pengguna" : "Tambah Pengguna Baru"}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Username otomatis dibuat dari alamat email tanpa domain.
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
                aria-label="Tutup modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 flex flex-col gap-4">
              {formError && (
                <div className="flex items-start gap-2.5 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <label className="flex flex-col gap-1.5">
                <span className={labelClass}>
                  Nama Lengkap <span className="text-rose-500">*</span>
                </span>
                <input
                  type="text"
                  required
                  value={formState.name}
                  onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                  placeholder="Contoh: Budi Santoso"
                  className={inputClass}
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className={labelClass}>
                  Email <span className="text-rose-500">*</span>
                </span>
                <input
                  type="email"
                  required
                  value={formState.email}
                  onChange={(e) => setFormState({ ...formState, email: e.target.value })}
                  placeholder="contoh@perusahaan.com"
                  className={inputClass}
                />
              </label>

              <div className="flex flex-col gap-1.5">
                <span className={labelClass}>Username (Otomatis)</span>
                <input
                  type="text"
                  readOnly
                  value={formState.email ? getUsernameFromEmail(formState.email) : ""}
                  placeholder="Terisi otomatis dari email"
                  className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-sm font-mono text-slate-600 cursor-not-allowed"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className={labelClass}>No. Telepon</span>
                  <input
                    type="tel"
                    value={formState.phone}
                    onChange={(e) => setFormState({ ...formState, phone: e.target.value })}
                    placeholder="08xxxxxxxxxx"
                    className={inputClass}
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className={labelClass}>Authority</span>
                  <select
                    value={formState.authority}
                    onChange={(e) => setFormState({ ...formState, authority: e.target.value })}
                    className={inputClass}
                  >
                    <option value="User">User</option>
                    <option value="Admin">Admin</option>
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className={labelClass}>
                  {formMode === "edit" ? "Kata Sandi Baru (Opsional)" : "Kata Sandi *"}
                </span>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required={formMode === "add"}
                    value={formState.password}
                    onChange={(e) => setFormState({ ...formState, password: e.target.value })}
                    placeholder={
                      formMode === "edit"
                        ? "Kosongkan jika tidak ingin mengubah"
                        : "Masukkan kata sandi"
                    }
                    className={`${inputClass} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700"
                    title={showPassword ? "Sembunyikan" : "Tampilkan"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100 mt-1">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-sm transition-colors disabled:opacity-60"
                >
                  {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {isSaving
                    ? "Menyimpan..."
                    : formMode === "edit"
                    ? "Simpan Perubahan"
                    : "Tambah Pengguna"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm"
          onClick={() => !isDeleting && setDeleteTarget(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-11 w-11 rounded-full bg-rose-50 border border-rose-100 flex items-center justify-center mb-4">
              <Trash2 className="h-5 w-5 text-rose-600" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">Hapus Pengguna?</h3>
            <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
              Anda yakin ingin menghapus akun{" "}
              <span className="font-semibold text-slate-800">{deleteTarget.name}</span> (
              {deleteTarget.email})? Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="flex justify-end gap-2.5 mt-6">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 transition-colors disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold shadow-sm transition-colors disabled:opacity-60"
              >
                {isDeleting && <Loader2 className="h-4 w-4 animate-spin" />}
                {isDeleting ? "Menghapus..." : "Hapus"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
