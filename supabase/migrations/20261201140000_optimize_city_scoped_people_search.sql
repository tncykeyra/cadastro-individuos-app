begin;

-- Convert the text[] address list with an immutable helper. PostgreSQL marks
-- the polymorphic array_to_string(anyarray, text) function STABLE, which makes
-- it ineligible for an expression index even when the concrete input is text[].
create or replace function public.search_text_array(address_values text[])
returns text
language plpgsql
immutable
parallel safe
set search_path to ''
as $function$
declare
  item text;
  result text := '';
begin
  if address_values is null then
    return '';
  end if;

  foreach item in array address_values loop
    result := result || ' ' || coalesce(item, '');
  end loop;

  return result;
end;
$function$;

-- The previous search index did not include additional_addresses, although
-- search_people_list included that column in its normalized expression.
-- PostgreSQL therefore could not use that GIN index for the main predicate.
create index if not exists people_search_complete_fields_trgm_idx
on public.people using gin (
  public.search_normalize(
    coalesce(full_name,'') || ' ' ||
    coalesce(alias,'') || ' ' ||
    coalesce(notes,'') || ' ' ||
    coalesce(occurrence_notes,'') || ' ' ||
    coalesce(occurrence_reference,'') || ' ' ||
    coalesce(address_primary,'') || ' ' ||
    coalesce(address_secondary,'') || ' ' ||
    coalesce(public.search_text_array(additional_addresses),'') || ' ' ||
    coalesce(rg,'') || ' ' ||
    coalesce(registration,'')
  ) extensions.gin_trgm_ops
) where archived_at is null;

create index if not exists people_search_cpf_coalesced_trgm_idx
on public.people using gin ((coalesce(cpf_digits,'')) extensions.gin_trgm_ops)
where archived_at is null;

-- Separate direct-field matches from relationship matches. The old OR EXISTS
-- made the planner evaluate a correlated relationship lookup as part of the
-- main people scan. The two branches below can use their own trigram and
-- relationship indexes, while retaining the same result shape and priorities.
create or replace function public.search_people_list(
  search_term text,
  result_limit integer default 100
)
returns table(
  id uuid,
  full_name text,
  cpf_digits text,
  rg text,
  photo_path text
)
language sql
stable
security invoker
set search_path to ''
as $function$
with q as (
  select
    public.search_normalize(trim(coalesce(search_term,''))) as term,
    pg_catalog.regexp_replace(trim(coalesce(search_term,'')), '[^0-9]', '', 'g') as digits
),
own_matches as (
  select
    p.id,
    p.full_name,
    p.cpf_digits,
    p.rg,
    p.photo_path,
    case
      when public.search_normalize(coalesce(p.full_name,'')) like '%' || q.term || '%' then 1
      when public.search_normalize(coalesce(p.alias,'')) like '%' || q.term || '%' then 2
      when public.search_normalize(
        coalesce(p.notes,'') || ' ' ||
        coalesce(p.occurrence_notes,'') || ' ' ||
        coalesce(p.occurrence_reference,'')
      ) like '%' || q.term || '%' then 3
      when public.search_normalize(
        coalesce(p.address_primary,'') || ' ' ||
        coalesce(p.address_secondary,'') || ' ' ||
        coalesce(public.search_text_array(p.additional_addresses),'')
      ) like '%' || q.term || '%' then 4
      else 6
    end as match_priority
  from public.people p
  cross join q
  where p.archived_at is null
    and length(q.term) >= 2
    and (
      public.search_normalize(
        coalesce(p.full_name,'') || ' ' ||
        coalesce(p.alias,'') || ' ' ||
        coalesce(p.notes,'') || ' ' ||
        coalesce(p.occurrence_notes,'') || ' ' ||
        coalesce(p.occurrence_reference,'') || ' ' ||
        coalesce(p.address_primary,'') || ' ' ||
        coalesce(p.address_secondary,'') || ' ' ||
        coalesce(public.search_text_array(p.additional_addresses),'') || ' ' ||
        coalesce(p.rg,'') || ' ' ||
        coalesce(p.registration,'')
      ) like '%' || q.term || '%'
      or (q.digits <> '' and coalesce(p.cpf_digits,'') like '%' || q.digits || '%')
    )
),
relationship_matches as (
  select
    p.id,
    p.full_name,
    p.cpf_digits,
    p.rg,
    p.photo_path,
    5 as match_priority
  from public.person_relationships rel
  join public.people p
    on p.id = rel.person_a_id
   and p.city_id = rel.city_id
   and p.archived_at is null
  join public.people associated
    on associated.id = rel.person_b_id
   and associated.city_id = p.city_id
   and associated.archived_at is null
  cross join q
  where rel.active = true
    and length(q.term) >= 2
    and public.search_normalize(coalesce(associated.full_name,'')) like '%' || q.term || '%'
  union all
  select
    p.id,
    p.full_name,
    p.cpf_digits,
    p.rg,
    p.photo_path,
    5 as match_priority
  from public.person_relationships rel
  join public.people p
    on p.id = rel.person_b_id
   and p.city_id = rel.city_id
   and p.archived_at is null
  join public.people associated
    on associated.id = rel.person_a_id
   and associated.city_id = p.city_id
   and associated.archived_at is null
  cross join q
  where rel.active = true
    and length(q.term) >= 2
    and public.search_normalize(coalesce(associated.full_name,'')) like '%' || q.term || '%'
),
all_matches as (
  select * from own_matches
  union all
  select * from relationship_matches
),
deduplicated as (
  select distinct on (id)
    id, full_name, cpf_digits, rg, photo_path, match_priority
  from all_matches
  order by id, match_priority
)
select id, full_name, cpf_digits, rg, photo_path
from deduplicated
order by match_priority, full_name
limit least(greatest(coalesce(result_limit,100),1),100)
$function$;

grant execute on function public.search_people_list(text,integer)
to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
