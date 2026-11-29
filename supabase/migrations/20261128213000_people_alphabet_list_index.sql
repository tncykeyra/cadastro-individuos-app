-- Supports the active-city alphabetic list without sorting the full city result set.
-- The partial predicate matches the list's archived_at IS NULL filter.
CREATE INDEX IF NOT EXISTS people_city_active_alphabetical_idx
ON public.people (city_id, full_name, id)
WHERE archived_at IS NULL;
