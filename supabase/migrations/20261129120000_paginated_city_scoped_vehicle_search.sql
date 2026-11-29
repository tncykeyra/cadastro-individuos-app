-- Complete, city-scoped and paginated vehicle search.
-- SECURITY INVOKER keeps the existing RLS policies in force.
CREATE OR REPLACE FUNCTION public.search_vehicles_page(
  search_term text,
  target_city_id uuid,
  result_offset integer DEFAULT 0,
  result_limit integer DEFAULT 30
)
RETURNS TABLE(
  id uuid,
  plate text,
  make text,
  model text,
  color text,
  photo_path text,
  total_count bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $function$
WITH q AS (
  SELECT public.search_normalize(trim(coalesce(search_term, ''))) AS term,
         pg_catalog.regexp_replace(trim(coalesce(search_term, '')), '[^0-9]', '', 'g') AS digits
),
matched AS (
  SELECT v.id, v.plate, v.make, v.model, v.color, v.photo_path
  FROM public.vehicles v
  CROSS JOIN q
  WHERE v.city_id = target_city_id
    AND v.archived_at IS NULL
    AND length(q.term) >= 2
    AND (
      public.search_normalize(
        coalesce(v.plate, '') || ' ' || coalesce(v.make, '') || ' ' ||
        coalesce(v.model, '') || ' ' || coalesce(v.color, '') || ' ' ||
        coalesce(v.notes, '')
      ) LIKE '%' || q.term || '%'
      OR (
        q.digits <> ''
        AND pg_catalog.regexp_replace(coalesce(v.plate, ''), '[^0-9]', '', 'g') LIKE '%' || q.digits || '%'
      )
      OR EXISTS (
        SELECT 1
        FROM public.person_vehicle_links l
        JOIN public.people p ON p.id = l.person_id
        WHERE l.vehicle_id = v.id
          AND l.active = true
          AND p.city_id = target_city_id
          AND p.archived_at IS NULL
          AND (
            public.search_normalize(
              coalesce(p.full_name, '') || ' ' || coalesce(p.rg, '') || ' ' ||
              coalesce(p.registration, '') || ' ' || coalesce(p.alias, '') || ' ' ||
              coalesce(p.address_primary, '') || ' ' || coalesce(p.address_secondary, '') || ' ' ||
              coalesce(p.notes, '') || ' ' || coalesce(p.occurrence_notes, '') || ' ' ||
              coalesce(p.occurrence_reference, '')
            ) LIKE '%' || q.term || '%'
            OR (q.digits <> '' AND coalesce(p.cpf_digits, '') LIKE '%' || q.digits || '%')
          )
      )
    )
),
counted AS (
  SELECT count(*)::bigint AS total_count FROM matched
)
SELECT m.id, m.plate, m.make, m.model, m.color, m.photo_path, c.total_count
FROM counted c
LEFT JOIN LATERAL (
  SELECT matched.id, matched.plate, matched.make, matched.model, matched.color, matched.photo_path
  FROM matched
  ORDER BY matched.plate NULLS LAST, matched.id
  OFFSET greatest(coalesce(result_offset, 0), 0)
  LIMIT least(greatest(coalesce(result_limit, 30), 1), 50)
) m ON true
WHERE m.id IS NOT NULL
$function$;

GRANT EXECUTE ON FUNCTION public.search_vehicles_page(text, uuid, integer, integer)
TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
