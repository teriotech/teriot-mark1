import { createServerSupabaseClient } from "@/app/lib/supabase";
import { NextRequest, NextResponse } from "next/server";

// Bucket Supabase Storage untuk media & dokumen stage project.
export const PROJECT_ASSET_BUCKET = "project-stage-assets";

const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10 MB
const MAX_DOCUMENT_SIZE = 25 * 1024 * 1024; // 25 MB

const IMAGE_MIME_PREFIX = "image/";

const DOCUMENT_EXTENSIONS = [
  ".pdf",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx",
  ".csv",
  ".txt",
  ".rtf",
  ".zip",
  ".rar",
  ".dwg",
  ".dxf",
];

type AttachmentKind = "image" | "document";

function safeSegment(value: string, fallback: string) {
  const cleaned = value.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^_+|_+$/g, "");
  return cleaned || fallback;
}

function safeFileName(name: string) {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_");
  if (!cleaned) return `file-${Date.now()}`;
  return cleaned.length > 120 ? cleaned.slice(cleaned.length - 120) : cleaned;
}

function extractStoragePath(rawPath: string | null, rawUrl: string | null) {
  if (rawPath) {
    const trimmed = rawPath.replace(/^\/+/, "");
    if (trimmed.startsWith(`${PROJECT_ASSET_BUCKET}/`)) {
      return trimmed.slice(PROJECT_ASSET_BUCKET.length + 1);
    }
    return trimmed;
  }
  if (!rawUrl) return "";
  const marker = `/${PROJECT_ASSET_BUCKET}/`;
  const index = rawUrl.indexOf(marker);
  if (index < 0) return "";
  const rest = rawUrl.slice(index + marker.length).split("?")[0];
  try {
    return decodeURIComponent(rest).replace(/^\/+/, "");
  } catch {
    return rest.replace(/^\/+/, "");
  }
}

function isDocumentFile(file: File) {
  const lower = file.name.toLowerCase();
  if (DOCUMENT_EXTENSIONS.some((ext) => lower.endsWith(ext))) return true;
  // Tipe umum dokumen yang tidak selalu memiliki ekstensi standar.
  return [
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "text/plain",
    "text/csv",
    "application/zip",
  ].includes(file.type);
}

async function ensureBucket(supabase: ReturnType<typeof createServerSupabaseClient>) {
  const { error } = await supabase.storage.createBucket(PROJECT_ASSET_BUCKET, {
    public: true,
    fileSizeLimit: MAX_DOCUMENT_SIZE,
  });
  if (error && !/already exists|duplicate/i.test(error.message)) {
    // Bucket mungkin sudah dibuat manual; jangan gagalkan bila akses create ditolak.
    if (!/row-level security|not allowed|permission/i.test(error.message)) {
      throw error;
    }
  }
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const fileEntry = formData.get("file");
    const projectId = String(formData.get("projectId") ?? "").trim();
    const stage = String(formData.get("stage") ?? "").trim();
    const kindRaw = String(formData.get("kind") ?? "document").trim().toLowerCase();
    const kind: AttachmentKind = kindRaw === "image" ? "image" : "document";

    if (!fileEntry || typeof fileEntry === "string") {
      return NextResponse.json(
        { error: "Validation Error", message: "File wajib dipilih." },
        { status: 400 },
      );
    }
    const file = fileEntry as File;

    if (!projectId) {
      return NextResponse.json(
        { error: "Validation Error", message: "projectId wajib diisi." },
        { status: 400 },
      );
    }
    if (!stage) {
      return NextResponse.json(
        { error: "Validation Error", message: "stage wajib diisi." },
        { status: 400 },
      );
    }

    const isImage = kind === "image" || file.type.startsWith(IMAGE_MIME_PREFIX);
    if (isImage && !file.type.startsWith(IMAGE_MIME_PREFIX)) {
      return NextResponse.json(
        { error: "Validation Error", message: "File gambar harus berupa image/* (PNG, JPG, WEBP, dll)." },
        { status: 400 },
      );
    }
    if (!isImage && !isDocumentFile(file)) {
      return NextResponse.json(
        { error: "Validation Error", message: "Tipe dokumen tidak didukung. Gunakan PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, CSV, TXT, atau ZIP." },
        { status: 400 },
      );
    }

    const maxSize = isImage ? MAX_IMAGE_SIZE : MAX_DOCUMENT_SIZE;
    if (file.size > maxSize) {
      return NextResponse.json(
        {
          error: "Validation Error",
          message: `Ukuran file terlalu besar. Maksimal ${isImage ? "10 MB" : "25 MB"}.`,
        },
        { status: 413 },
      );
    }

    const supabase = createServerSupabaseClient();
    const objectPath = [
      safeSegment(projectId, "project"),
      safeSegment(stage, "stage"),
      `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeFileName(file.name || (isImage ? "image.png" : "document"))}`,
    ].join("/");

    const contentType = file.type || (isImage ? "image/png" : "application/octet-stream");
    const buffer = Buffer.from(await file.arrayBuffer());

    const uploadOnce = () =>
      supabase.storage.from(PROJECT_ASSET_BUCKET).upload(objectPath, buffer, {
        contentType,
        upsert: false,
      });

    let uploaded = await uploadOnce();
    if (uploaded.error) {
      const message = uploaded.error.message || "";
      if (/bucket|not found/i.test(message)) {
        await ensureBucket(supabase);
        uploaded = await uploadOnce();
      }
    }
    if (uploaded.error) {
      throw new Error(uploaded.error.message || "Gagal mengunggah file ke Supabase Storage");
    }

    const { data: publicUrlData } = supabase.storage
      .from(PROJECT_ASSET_BUCKET)
      .getPublicUrl(objectPath);
    const publicUrl = publicUrlData?.publicUrl || "";

    // URL publik juga dipakai untuk fallback signed URL bila bucket dibuat private.
    let url = publicUrl;
    if (!url) {
      const { data: signed } = await supabase.storage
        .from(PROJECT_ASSET_BUCKET)
        .createSignedUrl(objectPath, 60 * 60 * 24 * 7);
      url = signed?.signedUrl || "";
    }
    if (!url) throw new Error("Gagal membuat URL file");

    return NextResponse.json(
      {
        url,
        path: objectPath,
        name: file.name || objectPath.split("/").pop() || "file",
        size: file.size,
        mimeType: contentType,
        kind: isImage ? "image" : "document",
        bucket: PROJECT_ASSET_BUCKET,
      },
      { status: 201 },
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: "Server Error", message: err?.message || "Gagal mengunggah attachment", statusCode: 500 },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const url = new URL(request.url);
    let rawPath = url.searchParams.get("path");
    let rawUrl = url.searchParams.get("url");

    if (!rawPath && !rawUrl) {
      const payload = await request.json().catch(() => ({}));
      rawPath = payload?.path ?? null;
      rawUrl = payload?.url ?? null;
    }

    const objectPath = extractStoragePath(rawPath, rawUrl);
    if (!objectPath) {
      return NextResponse.json(
        { error: "Validation Error", message: "path atau url file wajib diisi." },
        { status: 400 },
      );
    }

    const supabase = createServerSupabaseClient();
    const { error } = await supabase.storage.from(PROJECT_ASSET_BUCKET).remove([objectPath]);
    if (error) throw error;

    return NextResponse.json({ success: true, path: objectPath }, { status: 200 });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Server Error", message: err?.message || "Gagal menghapus attachment", statusCode: 500 },
      { status: 500 },
    );
  }
}
