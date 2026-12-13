-- Classifica correspondências da pesquisa global por qualidade do match.
-- Primeiro nome antes de sobrenome; nomes antes de anotações e demais campos.
CREATE OR REPLACE FUNCTION public.search_people_page(
  search_term text,
  target_city_id uuid,
  result_offset integer DEFAULT 0,
  result_limit integer DEFAULT 30
)
RETURNS TABLE(id uuid, full_name text, cpf_digits text, rg text, photo_path text, total_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $function$
WITH q AS (
  SELECT public.search_normalize(trim(coalesce(search_term,''))) AS term,
         pg_catalog.regexp_replace(trim(coalesce(search_term,'')), '[^0-9]', '', 'g') AS digits
), own_matches AS (
  SELECT p.id,p.full_name,p.cpf_digits,p.rg,p.photo_path,
    CASE
      WHEN public.search_normalize(coalesce(p.full_name,'')) LIKE q.term || '%' THEN 1
      WHEN public.search_normalize(coalesce(p.full_name,'')) LIKE '% ' || q.term || '%' THEN 2
      WHEN public.search_normalize(coalesce(p.full_name,'')) LIKE '%' || q.term || '%' THEN 3
      WHEN public.search_normalize(coalesce(p.alias,'')) LIKE '%' || q.term || '%' THEN 4
      WHEN public.search_normalize(coalesce(p.notes,'') || ' ' || coalesce(p.occurrence_notes,'') || ' ' || coalesce(p.occurrence_reference,'')) LIKE '%' || q.term || '%' THEN 5
      WHEN public.search_normalize(coalesce(p.address_primary,'') || ' ' || coalesce(p.address_secondary,'') || ' ' || coalesce(public.search_text_array(p.additional_addresses),'')) LIKE '%' || q.term || '%' THEN 6
      ELSE 8
    END AS match_priority
  FROM public.people p CROSS JOIN q
  WHERE p.city_id=target_city_id AND p.archived_at IS NULL AND length(q.term)>=2
    AND (
      public.search_normalize(
        coalesce(p.full_name,'') || ' ' || coalesce(p.alias,'') || ' ' ||
        coalesce(p.notes,'') || ' ' || coalesce(p.occurrence_notes,'') || ' ' ||
        coalesce(p.occurrence_reference,'') || ' ' || coalesce(p.address_primary,'') || ' ' ||
        coalesce(p.address_secondary,'') || ' ' || coalesce(public.search_text_array(p.additional_addresses),'') || ' ' ||
        coalesce(p.rg,'') || ' ' || coalesce(p.registration,'')
      ) LIKE '%' || q.term || '%'
      OR (q.digits<>'' AND coalesce(p.cpf_digits,'') LIKE '%' || q.digits || '%')
    )
), relationship_matches AS (
  SELECT p.id,p.full_name,p.cpf_digits,p.rg,p.photo_path,7 AS match_priority
  FROM public.person_relationships rel
  JOIN public.people p ON p.id=rel.person_a_id AND p.city_id=rel.city_id AND p.archived_at IS NULL
  JOIN public.people associated ON associated.id=rel.person_b_id AND associated.city_id=p.city_id AND associated.archived_at IS NULL
  CROSS JOIN q
  WHERE rel.active=true AND rel.city_id=target_city_id AND length(q.term)>=2
    AND public.search_normalize(coalesce(associated.full_name,'')) LIKE '%' || q.term || '%'
  UNION ALL
  SELECT p.id,p.full_name,p.cpf_digits,p.rg,p.photo_path,7 AS match_priority
  FROM public.person_relationships rel
  JOIN public.people p ON p.id=rel.person_b_id AND p.city_id=rel.city_id AND p.archived_at IS NULL
  JOIN public.people associated ON associated.id=rel.person_a_id AND associated.city_id=p.city_id AND associated.archived_at IS NULL
  CROSS JOIN q
  WHERE rel.active=true AND rel.city_id=target_city_id AND length(q.term)>=2
    AND public.search_normalize(coalesce(associated.full_name,'')) LIKE '%' || q.term || '%'
), all_matches AS (
  SELECT * FROM own_matches UNION ALL SELECT * FROM relationship_matches
), deduplicated AS (
  SELECT DISTINCT ON(id) id,full_name,cpf_digits,rg,photo_path,match_priority
  FROM all_matches ORDER BY id,match_priority
), counted AS (SELECT count(*)::bigint AS total_count FROM deduplicated),
paged AS (
  SELECT d.* FROM deduplicated d
  ORDER BY d.match_priority,public.search_normalize(d.full_name),d.full_name,d.id
  OFFSET greatest(coalesce(result_offset,0),0)
  LIMIT least(greatest(coalesce(result_limit,30),1),50)
)
SELECT p.id,p.full_name,p.cpf_digits,p.rg,p.photo_path,c.total_count
FROM counted c LEFT JOIN LATERAL (SELECT * FROM paged) p ON true
$function$;
GRANT EXECUTE ON FUNCTION public.search_people_page(text,uuid,integer,integer) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.search_vehicles_page(
  search_term text,
  target_city_id uuid,
  result_offset integer DEFAULT 0,
  result_limit integer DEFAULT 30
)
RETURNS TABLE(id uuid, plate text, make text, model text, color text, photo_path text, total_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $function$
WITH q AS (
  SELECT public.search_normalize(trim(coalesce(search_term,''))) AS term,
         pg_catalog.regexp_replace(trim(coalesce(search_term,'')), '[^0-9]', '', 'g') AS digits
), matched AS (
  SELECT v.id,v.plate,v.make,v.model,v.color,v.photo_path,
    CASE
      WHEN public.search_normalize(coalesce(v.make,'')) LIKE q.term || '%' THEN 1
      WHEN public.search_normalize(coalesce(v.model,'')) LIKE q.term || '%' THEN 2
      WHEN public.search_normalize(coalesce(v.plate,'')) LIKE q.term || '%' THEN 3
      WHEN public.search_normalize(coalesce(v.make,'')) LIKE '%' || q.term || '%' THEN 4
      WHEN public.search_normalize(coalesce(v.model,'')) LIKE '%' || q.term || '%' THEN 5
      WHEN public.search_normalize(coalesce(v.plate,'')) LIKE '%' || q.term || '%' THEN 6
      WHEN public.search_normalize(coalesce(v.color,'')) LIKE '%' || q.term || '%' THEN 7
      WHEN public.search_normalize(coalesce(v.notes,'')) LIKE '%' || q.term || '%' THEN 8
      ELSE 9
    END AS match_priority
  FROM public.vehicles v CROSS JOIN q
  WHERE v.city_id=target_city_id AND v.archived_at IS NULL AND length(q.term)>=2
    AND (
      public.search_normalize(coalesce(v.plate,'') || ' ' || coalesce(v.make,'') || ' ' ||
        coalesce(v.model,'') || ' ' || coalesce(v.color,'') || ' ' || coalesce(v.notes,'')) LIKE '%' || q.term || '%'
      OR (q.digits<>'' AND pg_catalog.regexp_replace(coalesce(v.plate,''),'[^0-9]','','g') LIKE '%' || q.digits || '%')
      OR EXISTS (
        SELECT 1 FROM public.person_vehicle_links l
        JOIN public.people p ON p.id=l.person_id
        WHERE l.vehicle_id=v.id AND l.active=true AND p.city_id=target_city_id AND p.archived_at IS NULL
          AND public.search_normalize(coalesce(p.full_name,'') || ' ' || coalesce(p.rg,'') || ' ' ||
            coalesce(p.registration,'') || ' ' || coalesce(p.alias,'') || ' ' ||
            coalesce(p.address_primary,'') || ' ' || coalesce(p.address_secondary,'') || ' ' ||
            coalesce(p.notes,'') || ' ' || coalesce(p.occurrence_notes,'') || ' ' ||
            coalesce(p.occurrence_reference,'')) LIKE '%' || q.term || '%'
      )
    )
), counted AS (SELECT count(*)::bigint AS total_count FROM matched),
paged AS (
  SELECT m.* FROM matched m
  ORDER BY m.match_priority,public.search_normalize(coalesce(m.make,'')),
    public.search_normalize(coalesce(m.model,'')),m.plate,m.id
  OFFSET greatest(coalesce(result_offset,0),0)
  LIMIT least(greatest(coalesce(result_limit,30),1),50)
)
SELECT p.id,p.plate,p.make,p.model,p.color,p.photo_path,c.total_count
FROM counted c LEFT JOIN LATERAL (SELECT * FROM paged) p ON true
$function$;
GRANT EXECUTE ON FUNCTION public.search_vehicles_page(text,uuid,integer,integer) TO authenticated,service_role;
NOTIFY pgrst,'reload schema';
