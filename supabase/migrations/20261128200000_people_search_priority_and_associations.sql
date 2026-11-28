-- Prioriza os campos do próprio cadastro e deixa correspondências por vínculos por último.
-- A expressão precisa ser idêntica à usada no filtro para o PostgreSQL aproveitar o GIN trigram.
CREATE INDEX IF NOT EXISTS people_search_priority_all_fields_trgm_idx
ON public.people USING gin (
  public.search_normalize(
    coalesce(full_name,'') || ' ' ||
    coalesce(alias,'') || ' ' ||
    coalesce(notes,'') || ' ' ||
    coalesce(occurrence_notes,'') || ' ' ||
    coalesce(occurrence_reference,'') || ' ' ||
    coalesce(address_primary,'') || ' ' ||
    coalesce(address_secondary,'') || ' ' ||
    coalesce(additional_addresses::text,'') || ' ' ||
    coalesce(rg,'') || ' ' ||
    coalesce(registration,'')
  ) extensions.gin_trgm_ops
) WHERE archived_at IS NULL;

-- Mantém a assinatura e o retorno da RPC para não alterar os componentes atuais.
CREATE INDEX IF NOT EXISTS people_search_full_name_trgm_idx
ON public.people USING gin (
  public.search_normalize(coalesce(full_name,'')) extensions.gin_trgm_ops
) WHERE archived_at IS NULL;

-- A busca de veículos também consulta pessoas associadas; estes índices evitam varredura
-- repetida da tabela de vínculos nos dois sentidos.
CREATE INDEX IF NOT EXISTS person_vehicle_links_active_vehicle_person_idx
ON public.person_vehicle_links (vehicle_id, person_id) WHERE active = true;
CREATE INDEX IF NOT EXISTS person_vehicle_links_active_person_vehicle_idx
ON public.person_vehicle_links (person_id, vehicle_id) WHERE active = true;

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
        coalesce(p.notes,'') || ' ' ||
        coalesce(p.occurrence_notes,'') || ' ' ||
        coalesce(p.occurrence_reference,'')
      ) LIKE '%' || q.term || '%' THEN 3
      WHEN public.search_normalize(
        coalesce(p.address_primary,'') || ' ' ||
        coalesce(p.address_secondary,'') || ' ' ||
        coalesce(p.additional_addresses::text,'')
      ) LIKE '%' || q.term || '%' THEN 4
      WHEN EXISTS (
        SELECT 1
        FROM public.person_relationships rel
        JOIN public.people associated
          ON associated.id = CASE
            WHEN rel.person_a_id = p.id THEN rel.person_b_id
            ELSE rel.person_a_id
          END
        WHERE rel.active = true
          AND rel.city_id = p.city_id
          AND (rel.person_a_id = p.id OR rel.person_b_id = p.id)
          AND associated.archived_at IS NULL
          AND associated.city_id = p.city_id
          AND public.search_normalize(coalesce(associated.full_name,'')) LIKE '%' || q.term || '%'
      ) THEN 5
      ELSE 6
    END AS match_priority
  FROM public.people p CROSS JOIN q
  WHERE p.archived_at IS NULL
    AND length(q.term) >= 2
    AND (
      public.search_normalize(
        coalesce(p.full_name,'') || ' ' ||
        coalesce(p.alias,'') || ' ' ||
        coalesce(p.notes,'') || ' ' ||
        coalesce(p.occurrence_notes,'') || ' ' ||
        coalesce(p.occurrence_reference,'') || ' ' ||
        coalesce(p.address_primary,'') || ' ' ||
        coalesce(p.address_secondary,'') || ' ' ||
        coalesce(p.additional_addresses::text,'') || ' ' ||
        coalesce(p.rg,'') || ' ' ||
        coalesce(p.registration,'')
      ) LIKE '%' || q.term || '%'
      OR (q.digits <> '' AND coalesce(p.cpf_digits,'') LIKE '%' || q.digits || '%')
      OR EXISTS (
        SELECT 1
        FROM public.person_relationships rel
        JOIN public.people associated
          ON associated.id = CASE
            WHEN rel.person_a_id = p.id THEN rel.person_b_id
            ELSE rel.person_a_id
          END
        WHERE rel.active = true
          AND rel.city_id = p.city_id
          AND (rel.person_a_id = p.id OR rel.person_b_id = p.id)
          AND associated.archived_at IS NULL
          AND associated.city_id = p.city_id
          AND public.search_normalize(coalesce(associated.full_name,'')) LIKE '%' || q.term || '%'
      )
    )
)
SELECT matches.id, matches.full_name, matches.cpf_digits, matches.rg, matches.photo_path
FROM matches
ORDER BY matches.match_priority, matches.full_name
LIMIT least(greatest(coalesce(result_limit,100),1),100)
$function$;

GRANT EXECUTE ON FUNCTION public.search_people_list(text,integer) TO authenticated, service_role;
