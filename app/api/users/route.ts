import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/app/lib/supabase";

const extractUsername = (email: string) => {
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.indexOf("@");
  return atIndex > 0 ? normalized.slice(0, atIndex) : normalized;
};

const formatUser = (user: Record<string, unknown>) => {
  const email = typeof user.email === "string" ? user.email : "";
  const storedUsername = typeof user.username === "string" ? user.username.trim() : "";

  return {
    ...user,
    username: storedUsername || extractUsername(email),
  };
};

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

export async function GET(request: NextRequest) {
  try {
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
  try {
    const supabase = createServerSupabaseClient();
    const body = await request.json();
    const payload = sanitizeUserPayload(body);

    if (!payload.name || !payload.email || !payload.password) {
      return NextResponse.json({ error: "Name, email, and password are required" }, { status: 400 });
    }

    const { data, error } = await supabase.from("users").insert([payload]).select();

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
    const supabase = createServerSupabaseClient();
    const body = await request.json();
    const { id, ...rest } = body;

    if (!id) {
      return NextResponse.json({ error: "ID is required" }, { status: 400 });
    }

    const sanitized = sanitizeUserPayload(rest);
    const { password, ...otherData } = sanitized;

    if (!otherData.name || !otherData.email) {
      return NextResponse.json({ error: "Name and email are required" }, { status: 400 });
    }

    const updateData: typeof otherData & { password?: string } = { ...otherData };

    if (password) {
      updateData.password = password;
    }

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
    const supabase = createServerSupabaseClient();
    const body = await request.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ error: "ID is required" }, { status: 400 });
    }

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
