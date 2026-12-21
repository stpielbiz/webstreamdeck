CREATE OR REPLACE FUNCTION public.search_titles_by_cast(q text)
RETURNS TABLE(item_kind text, lookup_key text)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT t.item_kind, t.lookup_key
  FROM public.title_metadata t
  WHERE length(btrim(q)) >= 2
    AND t.item_kind IN ('movie', 'series')
    AND EXISTS (
      SELECT 1 FROM unnest(t.cast_names) AS actor
      WHERE actor ILIKE '%' || replace(replace(replace(btrim(q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
    )
  ORDER BY t.item_kind, t.lookup_key
  LIMIT 1000
$$;

REVOKE EXECUTE ON FUNCTION public.search_titles_by_cast(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_titles_by_cast(text) TO authenticated, service_role;