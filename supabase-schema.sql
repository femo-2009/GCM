-- Run in Supabase SQL Editor for the GCM project (savaxzyujesrilzsonqs)
-- Or use: supabase db push (if using Supabase CLI locally)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.app_data (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.app_data IS 'Stores the portal application state as a single JSON document.';

CREATE TABLE IF NOT EXISTS public.videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  file_name text,
  storage_path text NOT NULL,
  file_url text,
  mime_type text DEFAULT 'video/mp4',
  size_bytes bigint DEFAULT 0,
  duration_seconds integer DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS videos_set_updated_at ON public.videos;
CREATE TRIGGER videos_set_updated_at
BEFORE UPDATE ON public.videos
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('media', 'media', false, 2147483648)
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit;

ALTER TABLE public.app_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;

-- Run supabase-setup.sql first so the access-check functions exist.
DROP POLICY IF EXISTS "Approved users can read videos" ON public.videos;
CREATE POLICY "Approved users can read videos"
ON public.videos
FOR SELECT
TO authenticated
USING (public.is_approved_user());

DROP POLICY IF EXISTS "Approved admins can insert videos" ON public.videos;
CREATE POLICY "Approved admins can insert videos"
ON public.videos
FOR INSERT
TO authenticated
WITH CHECK (public.is_approved_admin());

DROP POLICY IF EXISTS "Approved admins can update videos" ON public.videos;
CREATE POLICY "Approved admins can update videos"
ON public.videos
FOR UPDATE
TO authenticated
USING (public.is_approved_admin())
WITH CHECK (public.is_approved_admin());

DROP POLICY IF EXISTS "Approved admins can delete videos" ON public.videos;
CREATE POLICY "Approved admins can delete videos"
ON public.videos
FOR DELETE
TO authenticated
USING (public.is_approved_admin());

DROP POLICY IF EXISTS "Service role full access videos" ON public.videos;
CREATE POLICY "Service role full access videos"
ON public.videos
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);
