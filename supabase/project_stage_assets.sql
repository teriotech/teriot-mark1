-- ============================================================================
-- Project Stage Assets — Supabase SQL Setup
-- Jalankan di Supabase Dashboard → SQL Editor (atau `supabase db push`).
-- Bucket: project-stage-assets
-- Dipakai oleh: /api/management/project/attachments (POST & DELETE)
-- ============================================================================

-- 1. Pastikan kolom JSONB untuk notes & history tersedia dan bertipe jsonb.
ALTER TABLE public.project_management
  ADD COLUMN IF NOT EXISTS stage_notes jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS stage_history jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Pastikan default & tipe jsonb (aman bila kolom sebelumnya bertipe json/text).
ALTER TABLE public.project_management
  ALTER COLUMN stage_notes SET DEFAULT '{}'::jsonb,
  ALTER COLUMN stage_notes SET NOT NULL,
  ALTER COLUMN stage_history SET DEFAULT '{}'::jsonb,
  ALTER COLUMN stage_history SET NOT NULL;

-- Index GIN opsional untuk query/filter berdasarkan stage.
CREATE INDEX IF NOT EXISTS idx_project_management_stage_notes
  ON public.project_management USING gin (stage_notes);
CREATE INDEX IF NOT EXISTS idx_project_management_stage_history
  ON public.project_management USING gin (stage_history);

-- 2. Buat bucket storage `project-stage-assets` (public read).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'project-stage-assets',
  'project-stage-assets',
  true,
  26214400, -- 25 MB
  ARRAY[
    'image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif', 'image/bmp', 'image/svg+xml',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain', 'text/csv',
    'application/zip', 'application/x-zip-compressed', 'application/x-rar-compressed',
    'application/octet-stream'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 3. Storage policies.
-- Public read: siapa pun yang memiliki URL file dapat melihat gambar/dokumen.
DROP POLICY IF EXISTS "project-stage-assets public read" ON storage.objects;
CREATE POLICY "project-stage-assets public read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'project-stage-assets');

-- Authenticated write (insert) untuk user yang login.
DROP POLICY IF EXISTS "project-stage-assets authenticated insert" ON storage.objects;
CREATE POLICY "project-stage-assets authenticated insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'project-stage-assets');

-- Authenticated update.
DROP POLICY IF EXISTS "project-stage-assets authenticated update" ON storage.objects;
CREATE POLICY "project-stage-assets authenticated update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'project-stage-assets')
  WITH CHECK (bucket_id = 'project-stage-assets');

-- Authenticated delete.
DROP POLICY IF EXISTS "project-stage-assets authenticated delete" ON storage.objects;
CREATE POLICY "project-stage-assets authenticated delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'project-stage-assets');

-- Catatan:
-- • API route server memakai `createServerSupabaseClient()` dengan SERVICE ROLE key
--   (`SUPABASE_SERVICE_ROLE_KEY` atau `NEXT_PUBLIC_SUPABASE_SECRET_KEY`), sehingga
--   upload/delete dari server melewati RLS. Policy di atas tetap diperlukan untuk
--   akses langsung dari client/authenticated user.
-- • Bila bucket ingin private (bukan public read), ubah `public = false` dan
--   ganti policy SELECT menjadi:
--     CREATE POLICY "project-stage-assets authenticated read"
--       ON storage.objects FOR SELECT TO authenticated
--       USING (bucket_id = 'project-stage-assets');
--   (API route sudah menyiapkan fallback signed URL bila URL publik kosong.)

-- 4. Contoh struktur data yang disimpan di project_management:
-- stage_notes = {
--   "opportunity_crm": {
--     "stage_status": "In Progress",
--     "notes": "Ringkasan catatan",
--     "rich_text": "<p><strong>Update</strong></p><img src=\"https://...\" />",
--     "images": ["https://<project>.supabase.co/storage/v1/object/public/project-stage-assets/<projectId>/<stage>/<file>"],
--     "documents": ["https://<project>.supabase.co/storage/v1/object/public/project-stage-assets/<projectId>/<stage>/<file>.pdf"]
--   }
-- }
-- stage_history = {
--   "opportunity_crm": {
--     "entered_at": "2026-01-01T00:00:00.000Z",
--     "completed_at": null,
--     "plan_start_date": "2026-01-01T00:00:00.000Z",
--     "plan_end_date": "2026-01-06T00:00:00.000Z"
--   }
-- }
