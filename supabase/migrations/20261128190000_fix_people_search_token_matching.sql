-- Make individual search match each query word independently.
-- This keeps accent-insensitive matching and lets "Joao Silva" find
-- "João da Silva" without weakening the active-city RLS policies.
CREATE OR REPLACE FUNCTION public.search_people_list(
  search_term text,
  result_limit integer DEFAULT 100
)
RETURNS TABLE(
  id uuid,
  full_name text,
  cpf_digits text,
  rg text,
  photo_path text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $function$
WITH normalized_query AS (
  SELECT public.search_normalize(
    regexp_replace(trim(coalesce(search_term, '')), '[[:space:]]+', ' ', 'g')
  ) AS term
),
query_tokens AS (
  SELECT token
  FROM normalized_query q
  CROSS JOIN LATERAL pg_catalog.regexp_split_to_table(q.term, '[[:space:]]+') AS token
  WHERE token <> ''
)
SELECT p.id, p.full_name, p.cpf_digits, p.rg, p.photo_path
FROM public.people p
CROSS JOIN normalized_query q
WHERE p.archived_at IS NULL
  AND length(q.term) >= 2
  AND NOT EXISTS (
    SELECT 1
    FROM query_tokens t
    WHERE NOT (
      public.search_normalize(coalesce(p.full_name, '')) LIKE '%' || t.token || '%'
      OR public.search_normalize(coalesce(p.rg, '')) LIKE '%' || t.token || '%'
      OR public.search_normalize(coalesce(p.registration, '')) LIKE '%' || t.token || '%'
      OR public.search_normalize(coalesce(p.alias, '')) LIKE '%' || t.token || '%'
      OR public.search_normalize(coalesce(p.address_primary, '')) LIKE '%' || t.token || '%'
      OR public.search_normalize(coalesce(p.address_secondary, '')) LIKE '%' || t.token || '%'
      OR public.search_normalize(coalesce(p.notes, '')) LIKE '%' || t.token || '%'
      OR public.search_normalize(coalesce(p.occurrence_notes, '')) LIKE '%' || t.token || '%'
      OR public.search_normalize(coalesce(p.occurrence_reference, '')) LIKE '%' || t.token || '%'
      OR (
        pg_catalog.regexp_replace(t.token, '[^0-9]', '', 'g') <> ''
        AND coalesce(p.cpf_digits, '') LIKE '%' ||
          pg_catalog.regexp_replace(t.token, '[^0-9]', '', 'g') || '%'
      )
    )
  )
ORDER BY p.full_name
LIMIT least(greatest(coalesce(result_limit, 100), 1), 100);
$function$;

GRANT EXECUTE ON FUNCTION public.search_people_list(text, integer)
TO authenticated, service_role;
