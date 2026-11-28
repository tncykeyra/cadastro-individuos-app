-- Prioritize individual searches by name, alias and address, in that order.
-- Include all registered address fields and retain CPF/RG and supporting text search.
CREATE INDEX IF NOT EXISTS people_search_name_alias_address_trgm_idx
ON public.people USING gin (
  public.search_normalize(
    coalesce(full_name,'') || ' ' ||
    coalesce(alias,'') || ' ' ||
    coalesce(address_primary,'') || ' ' ||
    coalesce(address_secondary,'') || ' ' ||
    coalesce(additional_addresses::text,'') || ' ' ||
    coalesce(rg,'') || ' ' ||
    coalesce(registration,'') || ' ' ||
    coalesce(notes,'') || ' ' ||
    coalesce(occurrence_notes,'') || ' ' ||
    coalesce(occurrence_reference,'')
  ) extensions.gin_trgm_ops
) WHERE archived_at IS NULL;

CREATE OR REPLACE FUNCTION public.search_people_list(search_term text, result_limit integer DEFAULT 100)
RETURNS TABLE(id uuid, full_name text, cpf_digits text, rg text, photo_path text)
LANGUAGE sql STABLE SET search_path TO ''
AS $function$
WITH q AS (
  SELECT public.search_normalize(trim(coalesce(search_term,''))) AS term,
         pg_catalog.regexp_replace(trim(coalesce(search_term,'')), '[^0-9]', '', 'g') AS digits
),
matches AS (
  SELECT p.*,
    CASE
      WHEN public.search_normalize(coalesce(p.full_name,'')) LIKE '%' || q.term || '%' THEN 1
      WHEN public.search_normalize(coalesce(p.alias,'')) LIKE '%' || q.term || '%' THEN 2
      WHEN public.search_normalize(
        coalesce(p.address_primary,'') || ' ' ||
        coalesce(p.address_secondary,'') || ' ' ||
        coalesce(p.additional_addresses::text,'')
      ) LIKE '%' || q.term || '%' THEN 3
      ELSE 4
    END AS match_priority
  FROM public.people p CROSS JOIN q
  WHERE p.archived_at IS NULL AND length(q.term) >= 2 AND (
    public.search_normalize(
      coalesce(p.full_name,'') || ' ' ||
      coalesce(p.alias,'') || ' ' ||
      coalesce(p.address_primary,'') || ' ' ||
      coalesce(p.address_secondary,'') || ' ' ||
      coalesce(p.additional_addresses::text,'') || ' ' ||
      coalesce(p.rg,'') || ' ' ||
      coalesce(p.registration,'') || ' ' ||
      coalesce(p.notes,'') || ' ' ||
      coalesce(p.occurrence_notes,'') || ' ' ||
      coalesce(p.occurrence_reference,'')
    ) LIKE '%' || q.term || '%'
    OR (q.digits <> '' AND coalesce(p.cpf_digits,'') LIKE '%' || q.digits || '%')
  )
)
SELECT matches.id,matches.full_name,matches.cpf_digits,matches.rg,matches.photo_path
FROM matches
ORDER BY matches.match_priority,matches.full_name
LIMIT least(greatest(coalesce(result_limit,100),1),100)
$function$;

GRANT EXECUTE ON FUNCTION public.search_people_list(text,integer) TO authenticated, service_role;
