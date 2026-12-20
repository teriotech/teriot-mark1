// app/api/pdf-editor/documents/route.ts
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { createServerSupabaseClient } from "@/app/lib/supabase";
import {
  PDF_BUCKET,
  SIGNED_URL_TTL,
  buildPaths,
  getOwnerId,
  looksLikePdf,
  sanitizeAnnotations,
  toDto,
  type PdfDocumentRow,
} from "@/app/lib/pdf-editor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_PDF_BYTES = 50 * 1024 * 1024;
const MAX_THUMB_BYTES = 1024 * 1024;
const MAX_ANNOTATIONS_JSON = 8 * 1024 * 1024;

const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const asBlob = (v: FormDataEntryValue | null): Blob | null => (v instanceof Blob && v.size > 0 ? v : null);

/* ------------------------------------------------------------------ */
/* GET  /api/pdf-editor/documents  → riwayat dokumen milik user         */
/* ------------------------------------------------------------------ */
export async function GET(req: NextRequest) {
  const owner = getOwnerId(req);
  if (!owner) return err("Tidak terautentikasi.", 401);

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("pdf_documents")
    .select("id,title,file_name,file_size,page_count,version,thumb_path,created_at,updated_at")
    .eq("owner_id", owner)
    .order("updated_at", { ascending: false })
    .limit(100);

  if (error) return err(error.message, 500);

  const rows = (data ?? []) as Pick<
    PdfDocumentRow,
    "id" | "title" | "file_name" | "file_size" | "page_count" | "version" | "thumb_path" | "created_at" | "updated_at"
  >[];

  // signed URL thumbnail (sekali panggil)
  const thumbPaths = rows.map((r) => r.thumb_path).filter((p): p is string => !!p);
  const thumbMap = new Map<string, string>();
  if (thumbPaths.length) {
    const { data: signed } = await supabase.storage.from(PDF_BUCKET).createSignedUrls(thumbPaths, SIGNED_URL_TTL);
    signed?.forEach((s) => {
      if (s.path && s.signedUrl) thumbMap.set(s.path, s.signedUrl);
    });
  }

  return NextResponse.json({
    documents: rows.map((r) => ({
      id: r.id,
      title: r.title,
      fileName: r.file_name,
      fileSize: r.file_size,
      pageCount: r.page_count,
      version: r.version,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      thumbUrl: r.thumb_path ? thumbMap.get(r.thumb_path) ?? null : null,
    })),
  });
}

/* ------------------------------------------------------------------ */
/* POST /api/pdf-editor/documents  → simpan (baru / update)             */
/* multipart/form-data:                                                 */
/*   meta       JSON {id?, title, fileName, fileSize, pageCount,        */
/*                    annotations, deletedPages}                        */
/*   source     File PDF asli   (wajib untuk dokumen baru)              */
/*   output     File PDF hasil edit                                     */
/*   thumbnail  File JPEG halaman 1 (opsional)                          */
/* ------------------------------------------------------------------ */
export async function POST(req: NextRequest) {
  const owner = getOwnerId(req);
  if (!owner) return err("Tidak terautentikasi.", 401);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return err("Request tidak valid (harus multipart/form-data).");
  }

  let meta: Record<string, unknown>;
  try {
    meta = JSON.parse(String(form.get("meta") ?? ""));
  } catch {
    return err("Metadata tidak valid.");
  }

  const title = String(meta.title ?? "").trim().slice(0, 200) || "Tanpa judul";
  const fileName = String(meta.fileName ?? "dokumen.pdf").slice(0, 255);
  const fileSize = Number.isFinite(Number(meta.fileSize)) ? Math.max(0, Math.floor(Number(meta.fileSize))) : 0;
  const pageCount = Number(meta.pageCount);
  if (!Number.isInteger(pageCount) || pageCount < 1 || pageCount > 5000) return err("Jumlah halaman tidak valid.");

  const annotations = sanitizeAnnotations(meta.annotations);
  if (!annotations) return err("Format anotasi tidak valid.");
  if (JSON.stringify(annotations).length > MAX_ANNOTATIONS_JSON) {
    return err("Anotasi terlalu besar (mungkin terlalu banyak/terlalu besar gambar yang disisipkan).", 413);
  }

  const deletedPages = Array.isArray(meta.deletedPages)
    ? [...new Set((meta.deletedPages as unknown[]).filter((n): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < pageCount))]
    : [];
  if (deletedPages.length >= pageCount) return err("Minimal satu halaman harus tersisa.");

  const source = asBlob(form.get("source"));
  const output = asBlob(form.get("output"));
  const thumbnail = asBlob(form.get("thumbnail"));

  if (source && (source.size > MAX_PDF_BYTES || !(await looksLikePdf(source)))) return err("File sumber bukan PDF yang valid atau terlalu besar (maks 50 MB).");
  if (output && (output.size > MAX_PDF_BYTES || !(await looksLikePdf(output)))) return err("File hasil bukan PDF yang valid atau terlalu besar (maks 50 MB).");
  if (thumbnail && thumbnail.size > MAX_THUMB_BYTES) return err("Thumbnail terlalu besar.");

  const supabase = await createServerSupabaseClient();

  // --- cari dokumen existing (jika update) ---
  const incomingId = typeof meta.id === "string" && meta.id ? meta.id : null;
  let existing: PdfDocumentRow | null = null;
  if (incomingId) {
    const { data, error } = await supabase
      .from("pdf_documents")
      .select("*")
      .eq("id", incomingId)
      .eq("owner_id", owner)
      .maybeSingle();
    if (error) return err(error.message, 500);
    if (!data) return err("Dokumen tidak ditemukan.", 404);
    existing = data as PdfDocumentRow;
  }
  if (!existing && !source) return err("File PDF sumber wajib dikirim untuk dokumen baru.");

  const id = existing?.id ?? randomUUID();
  const paths = buildPaths(owner, id);
  const uploaded: string[] = [];

  const upload = async (path: string, blob: Blob, contentType: string) => {
    const body = Buffer.from(await blob.arrayBuffer());
    const { error } = await supabase.storage.from(PDF_BUCKET).upload(path, body, {
      contentType,
      upsert: true,
      cacheControl: "0",
    });
    if (error) throw new Error(`Gagal upload ke bucket: ${error.message}`);
    uploaded.push(path);
  };

  try {
    if (source) await upload(paths.source, source, "application/pdf");
    if (output) await upload(paths.output, output, "application/pdf");
    if (thumbnail) await upload(paths.thumb, thumbnail, "image/jpeg");

    const fields = {
      title,
      file_name: fileName,
      file_size: fileSize,
      page_count: pageCount,
      annotations,
      deleted_pages: deletedPages,
      source_path: source ? paths.source : existing?.source_path ?? null,
      output_path: output ? paths.output : existing?.output_path ?? null,
      thumb_path: thumbnail ? paths.thumb : existing?.thumb_path ?? null,
    };

    const query = existing
      ? supabase
          .from("pdf_documents")
          .update({ ...fields, version: existing.version + 1 })
          .eq("id", id)
          .eq("owner_id", owner)
      : supabase.from("pdf_documents").insert({ id, owner_id: owner, ...fields });

    const { data, error } = await query.select("*").single();
    if (error) throw new Error(error.message);

    return NextResponse.json({ document: toDto(data as PdfDocumentRow) }, { status: existing ? 200 : 201 });
  } catch (e) {
    // dokumen baru gagal disimpan → bersihkan file yang sudah terlanjur diupload
    if (!existing && uploaded.length) await supabase.storage.from(PDF_BUCKET).remove(uploaded);
    return err(e instanceof Error ? e.message : "Gagal menyimpan dokumen.", 500);
  }
}