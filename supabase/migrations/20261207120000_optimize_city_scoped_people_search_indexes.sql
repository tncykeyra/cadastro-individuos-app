-- Reduce the candidate scan for the paginated, city-scoped individual search.
-- The trigram indexes support the text predicates; these B-tree indexes let
-- PostgreSQL narrow candidates by city/active status and support stable ordering.
CREATE INDEX IF NOT EXISTS people_city_active_name_id_search_idx
ON public.people (city_id, full_name, id)
WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS people_city_active_cpf_search_idx
ON public.people (city_id, cpf_digits)
WHERE archived_at IS NULL;

-- Keep planner statistics current after the new indexes are introduced.
ANALYZE public.people;
ANALYZE public.person_relationships;

NOTIFY pgrst, 'reload schema';
