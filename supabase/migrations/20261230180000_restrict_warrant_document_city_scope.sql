begin;

-- Preserve the exact union of the two previous SELECT grants while making
-- city membership a mandatory restriction for every command on this table.
drop policy if exists arrest_warrant_documents_staff_read on public.arrest_warrant_documents;
drop policy if exists arrest_warrant_documents_staff_read_confirmed on public.arrest_warrant_documents;
create policy arrest_warrant_documents_staff_read on public.arrest_warrant_documents
  for select to authenticated
  using (
    public.is_admin()
    or (
      public.can_use_app()
      and exists (
        select 1
        from public.arrest_warrant_matches m
        where m.warrant_id = arrest_warrant_documents.warrant_id
          and m.review_status = 'confirmed'
          and m.person_id is not null
      )
    )
  );

drop policy if exists city_scope_guard on public.arrest_warrant_documents;
create policy city_scope_guard on public.arrest_warrant_documents
  as restrictive for all to authenticated
  using (public.can_access_city(city_id))
  with check (public.can_access_city(city_id));

commit;
