// app/api/pdf-editor/documents/[id]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/app/lib/supabase";
import {
  PDF_BUCKET,
  SIGNED_URL_TTL,
  getOwnerId,
  isUuid,
  safeFileBase,
  toDto,
  type PdfDocumentRow,
} from "@/app/lib/pdf-editor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

async function loadOwned(id: string, owner: string) {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("pdf_documents")
    .select("*")
    .eq("id", id)
    .eq("owner_id", owner)
    .maybeSingle();
  return { supabase, row: (data as PdfDocumentRow | null) ?? null, error };
}

/* GET /api/pdf-editor/documents/:id → detail + signed URL (source & output) */
export async function GET(req: NextRequest, { params }: Ctx) {
  const owner = getOwnerId(req);
  if (!owner) return err("Tidak terautentikasi.", 401);

  const { id } = await params;
  if (!isUuid(id)) return err("ID tidak valid.");

  const { supabase, row, error } = await loadOwned(id, owner);
  if (error) return err(error.message, 500);
  if (!row) return err("Dokumen tidak ditemukan.", 404);

  const bucket = supabase.storage.from(PDF_BUCKET);
  const [src, out] = await Promise.all([
    row.source_path ? bucket.createSignedUrl(row.source_path, SIGNED_URL_TTL) : Promise.resolve(null),
    row.output_path
      ? bucket.createSignedUrl(row.output_path, SIGNED_URL_TTL, { download: `${safeFileBase(row.title)}-edited.pdf` })
      : Promise.resolve(null),
  ]);

  return NextResponse.json({
    document: toDto(row),
    sourceUrl: src?.data?.signedUrl ?? null,
    outputUrl: out?.data?.signedUrl ?? null,
  });
}

/* DELETE /api/pdf-editor/documents/:id → hapus row + file di bucket */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const owner = getOwnerId(req);
  if (!owner) return err("Tidak terautentikasi.", 401);

  const { id } = await params;
  if (!isUuid(id)) return err("ID tidak valid.");

  const { supabase, row, error } = await loadOwned(id, owner);
  if (error) return err(error.message, 500);
  if (!row) return err("Dokumen tidak ditemukan.", 404);

  const files = [row.source_path, row.output_path, row.thumb_path].filter((p): p is string => !!p);
  if (files.length) await supabase.storage.from(PDF_BUCKET).remove(files);

  const { error: delError } = await supabase.from("pdf_documents").delete().eq("id", id).eq("owner_id", owner);
  if (delError) return err(delError.message, 500);

  return NextResponse.json({ ok: true });
}