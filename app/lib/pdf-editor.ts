// app/lib/pdf-editor.ts
// Helper bersama untuk API PDF Editor (server only).
import type { NextRequest } from "next/server";

export const PDF_BUCKET = "pdf-editor";
export const SIGNED_URL_TTL = 60 * 60; // 1 jam

export type PdfDocumentRow = {
  id: string;
  owner_id: string;
  title: string;
  file_name: string;
  file_size: number;
  page_count: number;
  annotations: unknown;
  deleted_pages: number[] | null;
  source_path: string | null;
  output_path: string | null;
  thumb_path: string | null;
  version: number;
  created_at: string;
  updated_at: string;
};

/**
 * Aplikasi ini menyimpan sesi login di localStorage (belum ada session/JWT di server),
 * jadi identitas user dikirim lewat header `x-user-id`.
 * CATATAN: header ini bisa dipalsukan. Untuk produksi, ganti dengan cookie/JWT yang diverifikasi server.
 */
export function getOwnerId(req: NextRequest): string | null {
  const raw = req.headers.get("x-user-id")?.trim();
  if (!raw || raw.length > 100) return null;
  return raw;
}

const safeSegment = (v: string) => v.replace(/[^a-zA-Z0-9_-]/g, "_");

export function buildPaths(owner: string, id: string) {
  const base = `${safeSegment(owner)}/${id}`;
  return {
    source: `${base}/source.pdf`,
    output: `${base}/output.pdf`,
    thumb: `${base}/thumb.jpg`,
  };
}

export const isUuid = (v: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export const safeFileBase = (v: string) =>
  v.replace(/[\\/:*?"<>|\r\n]+/g, "_").trim().slice(0, 100) || "dokumen";

export async function looksLikePdf(blob: Blob) {
  const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
  return String.fromCharCode(...head) === "%PDF-";
}

const ANN_TYPES = new Set(["text", "highlight", "rect", "whiteout", "draw", "image"]);

/** Validasi ringan struktur anotasi sebelum masuk ke kolom jsonb. */
export function sanitizeAnnotations(input: unknown): unknown[] | null {
  if (!Array.isArray(input)) return null;
  const out: unknown[] = [];
  for (const a of input) {
    if (!a || typeof a !== "object") continue;
    const r = a as Record<string, unknown>;
    if (typeof r.id !== "string" || r.id.length > 80) continue;
    if (!Number.isInteger(r.page) || (r.page as number) < 0) continue;
    if (typeof r.type !== "string" || !ANN_TYPES.has(r.type)) continue;
    if (r.type === "image") {
      if (typeof r.dataUrl !== "string" || !r.dataUrl.startsWith("data:image/png;base64,")) continue;
    }
    out.push(a);
  }
  return out;
}

export function toDto(row: PdfDocumentRow) {
  return {
    id: row.id,
    title: row.title,
    fileName: row.file_name,
    fileSize: row.file_size,
    pageCount: row.page_count,
    version: row.version,
    annotations: row.annotations,
    deletedPages: row.deleted_pages ?? [],
    hasThumb: !!row.thumb_path,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}