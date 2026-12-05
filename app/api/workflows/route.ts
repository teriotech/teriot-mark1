// app/api/workflows/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/app/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BUCKET = 'workflow-json';
const MAX_BYTES = 1_048_576; // 1 MB
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// SECURITY: Endpoint memakai service-role dan bypass RLS.
// WAJIB lindungi route dengan autentikasi/otorisasi aplikasi
// (misalnya validasi Supabase Auth JWT dan ownership) sebelum deploy publik.

type FlowData = {
  nodes: unknown[];
  edges: unknown[];
  viewport?: { x: number; y: number; zoom: number };
  simulation?: { speed?: number; animated?: boolean };
};

type Parsed =
  | { ok: true; name: string; flow: FlowData; json: string }
  | { ok: false; status: number; error: string };

function errMsg(e: unknown) {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return 'Unknown error';
}

async function parseBody(req: NextRequest): Promise<Parsed> {
  let body: { name?: unknown; flow_data?: unknown };
  try {
    body = await req.json();
  } catch {
    return { ok: false, status: 400, error: 'Body bukan JSON valid' };
  }
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 120) {
    return { ok: false, status: 400, error: 'Nama workflow wajib diisi (maks 120 karakter)' };
  }
  const flow = body.flow_data as FlowData | undefined;
  if (!flow || typeof flow !== 'object' || !Array.isArray(flow.nodes) || !Array.isArray(flow.edges)) {
    return { ok: false, status: 400, error: 'flow_data harus berisi array nodes dan edges' };
  }
  if (flow.nodes.length > 500 || flow.edges.length > 1000) {
    return { ok: false, status: 413, error: 'Maks 500 node dan 1000 edge' };
  }
  const json = JSON.stringify(flow);
  if (Buffer.byteLength(json, 'utf8') > MAX_BYTES) {
    return { ok: false, status: 413, error: 'Ukuran workflow maks 1 MB' };
  }
  return { ok: true, name, flow, json };
}

function jsonBlob(json: string) {
  return new Blob([json], { type: 'application/json' });
}

/* ---------------- GET: list / detail ---------------- */
export async function GET(req: NextRequest) {
  try {
    const supabase = createServerSupabaseClient();
    const id = req.nextUrl.searchParams.get('id');

    // List
    if (!id) {
      const { data, error } = await supabase
        .from('workflows')
        .select('id,name,created_at,updated_at')
        .order('updated_at', { ascending: false })
        .limit(100);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json(data ?? []);
    }

    // Detail
    if (!UUID_RE.test(id)) return NextResponse.json({ error: 'ID tidak valid' }, { status: 400 });

    const { data, error } = await supabase
      .from('workflows')
      .select('id,name,flow_data,storage_path,created_at,updated_at')
      .eq('id', id)
      .single();
    if (error || !data) return NextResponse.json({ error: error?.message ?? 'Tidak ditemukan' }, { status: 404 });

    // Fallback: kalau flow_data kosong, ambil dari bucket
    let flow = data.flow_data as FlowData | null;
    if ((!flow || !Array.isArray(flow.nodes)) && data.storage_path) {
      const dl = await supabase.storage.from(BUCKET).download(data.storage_path);
      if (dl.error) return NextResponse.json({ error: dl.error.message }, { status: 500 });
      flow = JSON.parse(await dl.data.text()) as FlowData;
    }

    return NextResponse.json({ ...data, flow_data: flow ?? { nodes: [], edges: [] } });
  } catch (e) {
    console.error('Load workflow:', e);
    return NextResponse.json({ error: 'Load failed: ' + errMsg(e) }, { status: 500 });
  }
}

/* ---------------- POST: create ---------------- */
export async function POST(req: NextRequest) {
  try {
    const supabase = createServerSupabaseClient();
    const p = await parseBody(req);
    if (!p.ok) return NextResponse.json({ error: p.error }, { status: p.status });

    const id = crypto.randomUUID();
    const path = `${id}.json`;

    const up = await supabase.storage.from(BUCKET).upload(path, jsonBlob(p.json), {
      contentType: 'application/json',
      upsert: false,
    });
    if (up.error) throw up.error;

    const { data, error } = await supabase
      .from('workflows')
      .insert({ id, name: p.name, flow_data: p.flow, storage_path: path })
      .select('id,name,created_at,updated_at')
      .single();
    if (error) {
      await supabase.storage.from(BUCKET).remove([path]);
      throw error;
    }
    return NextResponse.json(data, { status: 201 });
  } catch (e) {
    console.error('Save workflow:', e);
    return NextResponse.json({ error: 'Save failed: ' + errMsg(e) }, { status: 500 });
  }
}

/* ---------------- PUT: update (?id=) ---------------- */
export async function PUT(req: NextRequest) {
  try {
    const supabase = createServerSupabaseClient();
    const id = req.nextUrl.searchParams.get('id');
    if (!id || !UUID_RE.test(id)) return NextResponse.json({ error: 'ID tidak valid' }, { status: 400 });

    const p = await parseBody(req);
    if (!p.ok) return NextResponse.json({ error: p.error }, { status: p.status });

    const existing = await supabase.from('workflows').select('storage_path').eq('id', id).single();
    if (existing.error || !existing.data) {
      return NextResponse.json({ error: 'Workflow tidak ditemukan' }, { status: 404 });
    }
    const path = existing.data.storage_path || `${id}.json`;

    // Overwrite file JSON di bucket
    const up = await supabase.storage.from(BUCKET).upload(path, jsonBlob(p.json), {
      contentType: 'application/json',
      upsert: true,
      cacheControl: '0',
    });
    if (up.error) throw up.error;

    const { data, error } = await supabase
      .from('workflows')
      .update({ name: p.name, flow_data: p.flow, storage_path: path, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('id,name,created_at,updated_at')
      .single();
    if (error) throw error;

    return NextResponse.json(data);
  } catch (e) {
    console.error('Update workflow:', e);
    return NextResponse.json({ error: 'Update failed: ' + errMsg(e) }, { status: 500 });
  }
}

/* ---------------- DELETE (?id=) ---------------- */
export async function DELETE(req: NextRequest) {
  try {
    const supabase = createServerSupabaseClient();
    const id = req.nextUrl.searchParams.get('id');
    if (!id || !UUID_RE.test(id)) return NextResponse.json({ error: 'ID tidak valid' }, { status: 400 });

    const existing = await supabase.from('workflows').select('storage_path').eq('id', id).single();
    if (existing.error || !existing.data) {
      return NextResponse.json({ error: 'Workflow tidak ditemukan' }, { status: 404 });
    }

    const { error } = await supabase.from('workflows').delete().eq('id', id);
    if (error) throw error;

    if (existing.data.storage_path) {
      const rm = await supabase.storage.from(BUCKET).remove([existing.data.storage_path]);
      if (rm.error) console.warn('Remove JSON file failed:', rm.error.message);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('Delete workflow:', e);
    return NextResponse.json({ error: 'Delete failed: ' + errMsg(e) }, { status: 500 });
  }
}
