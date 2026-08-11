-- Recreate RLS policies for asset_versions to ensure authenticated users can insert and read versions
ALTER TABLE public.asset_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated users can read asset_versions" ON public.asset_versions;
CREATE POLICY "authenticated users can read asset_versions"
ON public.asset_versions
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "authenticated users can insert asset_versions" ON public.asset_versions;
CREATE POLICY "authenticated users can insert asset_versions"
ON public.asset_versions
FOR INSERT
TO authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated users can update asset_versions" ON public.asset_versions;
CREATE POLICY "authenticated users can update asset_versions"
ON public.asset_versions
FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated users can delete asset_versions" ON public.asset_versions;
CREATE POLICY "authenticated users can delete asset_versions"
ON public.asset_versions
FOR DELETE
TO authenticated
USING (true);
