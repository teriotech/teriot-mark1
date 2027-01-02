import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { createServerSupabaseClient } from "@/app/lib/supabase";

/* ================= Sesi & password ================= */

const SESSION_COOKIE = "session";
const DEV_USER_ID = "999-DEV";
const SESSION_TABLE = "app_sessions";

// 2 jam + 5 menit toleransi (browser memperpanjang sesi paling sering tiap 5 menit)
const SESSION_TTL_SECONDS = 2 * 60 * 60 + 5 * 60;

type Session = { id: string; authority: string; tokenHash: string };

// Cookie berisi token acak; database hanya menyimpan hash-nya. Tidak perlu kunci rahasia.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const newExpiry = () => new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();

const isHttps = (request: NextRequest) =>
  (request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol).startsWith("https");

const setCookie = (request: NextRequest, response: NextResponse, token: string) => {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps(request),
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
};

async function createSession(request: NextRequest, response: NextResponse, userId: string | number) {
  const supabase = createServerSupabaseClient();
  const token = randomBytes(32).toString("base64url");

  await supabase.from(SESSION_TABLE).delete().lt("expires_at", new Date().toISOString());
  const { error } = await supabase
    .from(SESSION_TABLE)
    .insert([{ token_hash: hashToken(token), user_id: String(userId), expires_at: newExpiry() }]);
  if (error) throw error;

  setCookie(request, response, token);
}

// Hak akses dibaca dari tabel users setiap kali, jadi perubahan langsung berlaku
async function getSession(request: NextRequest): Promise<Session | null> {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const tokenHash = hashToken(token);

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.from(SESSION_TABLE).select("*").eq("token_hash", tokenHash).limit(1);
  if (error) throw error;

  const row = data?.[0];
  if (!row || new Date(row.expires_at).getTime() <= Date.now()) return null;

  const id = String(row.user_id);
  if (id === DEV_USER_ID) {
    return process.env.NODE_ENV === "development" ? { id, authority: "Admin", tokenHash } : null;
  }

  const user = await supabase.from("users").select("*").eq("id", id).limit(1);
  if (user.error) throw user.error;
  if (!user.data?.length) return null;

  return { id, authority: String(user.data[0].authority ?? "User"), tokenHash };
}

async function extendSession(request: NextRequest, response: NextResponse, session: Session) {
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from(SESSION_TABLE)
    .update({ expires_at: newExpiry() })
    .eq("token_hash", session.tokenHash);
  if (error) throw error;

  setCookie(request, response, request.cookies.get(SESSION_COOKIE)!.value);
}

async function destroySession(request: NextRequest, response: NextResponse) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token) {
    const supabase = createServerSupabaseClient();
    await supabase.from(SESSION_TABLE).delete().eq("token_hash", hashToken(token));
  }
  response.cookies.delete(SESSION_COOKIE);
}

/* ---------- Password ---------- */

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// Hash aktif hanya jika PASSWORD_HASHING=on. Password lama (teks biasa) tetap bisa dipakai.
const hashingEnabled = () => process.env.PASSWORD_HASHING === "on";

function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$${salt}$${scryptSync(password, salt, 64).toString("hex")}`;
}

const isHashed = (stored: string) => /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/.test(stored);

function verifyPassword(password: string, stored: unknown) {
  if (typeof stored !== "string" || !stored) return false;
  if (!isHashed(stored)) return safeEqual(password, stored);
  const [, salt, hash] = stored.split("$");
  return safeEqual(scryptSync(password, salt, 64).toString("hex"), hash);
}

const preparePassword = (password: string) =>
  hashingEnabled() ? hashPassword(password) : password;

/* ---------- Data user ---------- */

const extractUsername = (email: string) => {
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.indexOf("@");
  return atIndex > 0 ? normalized.slice(0, atIndex) : normalized;
};

// Password TIDAK PERNAH dikirim ke browser
const formatUser = (row: Record<string, unknown>) => {
  const { password: _password, ...user } = row;
  const email = typeof user.email === "string" ? user.email : "";
  const storedUsername = typeof user.username === "string" ? user.username.trim() : "";
  return { ...user, username: storedUsername || extractUsername(email) };
};
/* ================= Login ================= */

// Batasi percobaan salah (disimpan di memori server)
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
const fails = new Map<string, { count: number; until: number }>();

async function handleLogin(request: NextRequest) {
  try {
    const body = await request.json();

    // Bypass khusus `next dev`
    if (body.devBypass === true && process.env.NODE_ENV === "development") {
      const user = {
        id: DEV_USER_ID,
        name: "Developer Admin",
        username: "dev.admin",
        email: "dev.admin@teriothq.local",
        authority: "Admin",
        phone: "0812-DEV-MODE",
      };
      const response = NextResponse.json(user);
      await createSession(request, response, user.id);
      return response;
    }

    const method = body.method === "username" ? "username" : "email";
    const identifier = typeof body.identifier === "string" ? body.identifier.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!identifier || !password) {
      return NextResponse.json({ error: "Data login belum lengkap." }, { status: 400 });
    }

    const key = `${request.headers.get("x-forwarded-for") ?? "local"}|${identifier}`;
    const record = fails.get(key);
    if (record && record.count >= MAX_FAILS && record.until > Date.now()) {
      return NextResponse.json(
        { error: "Terlalu banyak percobaan. Coba lagi dalam 15 menit." },
        { status: 429 }
      );
    }

    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase.from("users").select("*");
    if (error) throw error;

    const found = ((data ?? []) as Record<string, unknown>[]).find((row) => {
      const email = typeof row.email === "string" ? row.email.trim().toLowerCase() : "";
      const username =
        typeof row.username === "string" && row.username.trim()
          ? row.username.trim().toLowerCase()
          : extractUsername(email);
      const matches = method === "email" ? email === identifier : username === identifier;
      return matches && verifyPassword(password, row.password);
    });

    if (!found) {
      const count = record && record.until > Date.now() ? record.count + 1 : 1;
      fails.set(key, { count, until: Date.now() + LOCK_MS });
      return NextResponse.json(
        {
          error:
            method === "email"
              ? "Email atau kata sandi yang Anda masukkan salah."
              : "Username atau kata sandi yang Anda masukkan salah.",
        },
        { status: 401 }
      );
    }
    fails.delete(key);

    const id = found.id as string | number;
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (hashingEnabled() && !isHashed(String(found.password))) {
      update.password = hashPassword(password);
    }
    const { error: updateError } = await supabase.from("users").update(update).eq("id", id);
    if (updateError) console.error("Gagal memperbarui data login:", updateError);

    const user = formatUser({ ...found, updated_at: update.updated_at });
    const response = NextResponse.json(user);
    await createSession(request, response, id);
    return response;
  } catch (error) {
    console.error("LOGIN Error:", error);
    return NextResponse.json({ error: "Gagal terhubung ke server." }, { status: 500 });
  }
}

/* ================= Users ================= */

const sanitizeUserPayload = (body: Record<string, unknown>) => {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const username = extractUsername(email);
  const phone = typeof body.phone === "string" && body.phone.trim() ? body.phone.trim() : null;
  const password = typeof body.password === "string" ? body.password : "";
  const authority = typeof body.authority === "string" && body.authority.trim() ? body.authority.trim() : "User";

  return {
    name,
    username,
    email,
    phone,
    password,
    authority,
  };
};

const unauthorized = () => NextResponse.json({ error: "Silakan login" }, { status: 401 });
const forbidden = () => NextResponse.json({ error: "Akses ditolak" }, { status: 403 });

export async function GET(request: NextRequest) {
  try {
    const session = await getSession(request);

    // Periksa & perpanjang sesi (dipakai layout.tsx)
    if (new URL(request.url).searchParams.get("action") === "session") {
      if (!session) return unauthorized();
      const response = NextResponse.json({ ok: true });
      await extendSession(request, response, session);
      return response;
    }
    if (!session) return unauthorized();

    const supabase = createServerSupabaseClient();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    let query = supabase.from("users").select("*").order("created_at", { ascending: false });

    if (id) {
      query = query.eq("id", id).limit(1);
    }

    const { data, error } = await query;

    if (error) throw error;

    const formatted = (data ?? []).map((row) => formatUser(row as Record<string, unknown>));

    return NextResponse.json(id ? formatted[0] ?? null : formatted);
  } catch (error) {
    console.error("GET Error:", error);
    return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (new URL(request.url).searchParams.get("action") === "login") return handleLogin(request);

  try {
    const session = await getSession(request);
    if (!session) return unauthorized();
    if (session.authority !== "Admin") return forbidden();

    const supabase = createServerSupabaseClient();
    const body = await request.json();
    const payload = sanitizeUserPayload(body);

    if (!payload.name || !payload.email || !payload.password) {
      return NextResponse.json({ error: "Name, email, and password are required" }, { status: 400 });
    }

    const { data, error } = await supabase.from("users").insert([{ ...payload, password: preparePassword(payload.password) }]).select();

    if (error) throw error;

    const formatted = (data ?? []).map((row) => formatUser(row as Record<string, unknown>));
    return NextResponse.json(formatted, { status: 201 });
  } catch (error) {
    console.error("POST Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create user" },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getSession(request);
    if (!session) return unauthorized();

    const supabase = createServerSupabaseClient();
    const body = await request.json();
    const { id, ...rest } = body;

    if (!id) {
      return NextResponse.json({ error: "ID is required" }, { status: 400 });
    }

    // Selain Admin hanya boleh mengubah datanya sendiri
    const isAdmin = session.authority === "Admin";
    if (!isAdmin && String(id) !== String(session.id)) return forbidden();

    const sanitized = sanitizeUserPayload(rest);
    const { password, ...otherData } = sanitized;

    if (!otherData.name || !otherData.email) {
      return NextResponse.json({ error: "Name and email are required" }, { status: 400 });
    }

    const updateData: Partial<typeof sanitized> = { ...otherData };

    if (password) {
      updateData.password = preparePassword(password);
    }
    if (!isAdmin) delete updateData.authority; // tidak bisa menaikkan hak akses sendiri

    const { data, error } = await supabase.from("users").update(updateData).eq("id", id).select();

    if (error) throw error;

    const formatted = (data ?? []).map((row) => formatUser(row as Record<string, unknown>));
    return NextResponse.json(formatted);
  } catch (error) {
    console.error("PUT Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update user" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await getSession(request);
    if (!session) return unauthorized();

    const supabase = createServerSupabaseClient();
    const body = await request.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ error: "ID is required" }, { status: 400 });
    }

    if (String(id) !== String(session.id)) return forbidden();

    const loginTimestamp = new Date().toISOString();

    const { data, error } = await supabase
      .from("users")
      .update({ updated_at: loginTimestamp })
      .eq("id", id)
      .select();

    if (error) throw error;

    const formatted = (data ?? []).map((row) => formatUser(row as Record<string, unknown>));
    return NextResponse.json(formatted);
  } catch (error) {
    console.error("PATCH Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update last login" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    if (new URL(request.url).searchParams.get("action") === "logout") {
      const response = NextResponse.json({ ok: true });
      await destroySession(request, response);
      return response;
    }

    const session = await getSession(request);
    if (!session) return unauthorized();
    if (session.authority !== "Admin") return forbidden();

    const supabase = createServerSupabaseClient();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "ID is required" }, { status: 400 });
    }

    const { error } = await supabase.from("users").delete().eq("id", id);

    if (error) throw error;

    return NextResponse.json({ message: "User deleted" });
  } catch (error) {
    console.error("DELETE Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to delete user" },
      { status: 500 }
    );
  }
}
