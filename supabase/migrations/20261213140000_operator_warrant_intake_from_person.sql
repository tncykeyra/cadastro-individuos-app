-- Autoriza operadores da cidade a incluir um mandado a partir da ficha individual
-- e anexar depois a peça PDF ao mesmo registro, sem ampliar o acesso a outras cidades.
begin;

create or replace function public.staff_create_arrest_warrant_for_person(
  p_person_id uuid,
  p_warrant_number text default '',
  p_source_agency text default 'BNMP',
  p_source_reference text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_city_id uuid := public.current_city_id();
  v_person public.people%rowtype;
  v_warrant_id uuid;
  v_number text := upper(btrim(coalesce(p_warrant_number,'')));
  v_agency text := upper(btrim(coalesce(p_source_agency,'BNMP')));
  v_reference text := btrim(coalesce(p_source_reference,''));
begin
  if v_user_id is null or public.can_use_app() is not true then
    raise exception 'Acesso não autorizado para incluir mandados.';
  end if;
  if p_person_id is null then
    raise exception 'Selecione um indivíduo cadastrado.';
  end if;
  if length(v_number) > 120 or length(v_agency) > 140 or length(v_reference) > 200 then
    raise exception 'Confira os limites dos campos informados.';
  end if;
  if v_agency = '' then v_agency := 'BNMP'; end if;

  select * into v_person
    from public.people p
   where p.id = p_person_id
     and p.city_id = v_city_id
     and p.archived_at is null;
  if not found then
    raise exception 'O indivíduo não está disponível na cidade ativa.';
  end if;

  -- Sem o número oficial, usar um identificador técnico claramente provisório.
  if v_number = '' then
    v_number := 'PENDENTE-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
  end if;

  if exists (
    select 1
      from public.arrest_warrants w
     where w.city_id = v_city_id
       and upper(btrim(w.source_agency)) = v_agency
       and upper(btrim(w.warrant_number)) = v_number
       and public.normalize_arrest_warrant_name(w.full_name)
           = public.normalize_arrest_warrant_name(v_person.full_name)
       and (
         v_person.cpf_digits is null
         or w.cpf_digits is null
         or w.cpf_digits = v_person.cpf_digits
       )
  ) then
    raise exception 'Já existe um mandado com esses dados para este indivíduo. Abra o aviso no cadastro para anexar o PDF.';
  end if;

  insert into public.arrest_warrants
    (warrant_number, full_name, cpf_digits, birth_date, source_agency,
     source_kind, source_reference, status, created_by, updated_by)
  values
    (v_number, v_person.full_name, nullif(regexp_replace(coalesce(v_person.cpf_digits,''),'[^0-9]','','g'), ''),
     v_person.birthday, v_agency, 'manual', v_reference, 'pending', v_user_id, v_user_id)
  returning id into v_warrant_id;

  insert into public.arrest_warrant_matches
    (warrant_id, person_id, match_basis, confidence, review_status, reviewed_by, reviewed_at)
  values
    (v_warrant_id, v_person.id, 'manual_review', 100, 'confirmed', v_user_id, now());

  return v_warrant_id;
end;
$function$;

alter function public.staff_create_arrest_warrant_for_person(uuid, text, text, text) owner to postgres;
revoke all on function public.staff_create_arrest_warrant_for_person(uuid, text, text, text) from public, anon;
grant execute on function public.staff_create_arrest_warrant_for_person(uuid, text, text, text) to authenticated;

-- A operator can upload only into their own private storage folder.
drop policy if exists warrant_documents_storage_admin_insert on storage.objects;
drop policy if exists warrant_documents_storage_staff_insert on storage.objects;
create policy warrant_documents_storage_staff_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'warrant-documents'
    and public.can_use_app()
    and split_part(name,'/',1) = (select auth.uid())::text
  );

-- Operators can read documents only when the warrant is linked to a confirmed person
-- in a city they are authorized to access.
drop policy if exists warrant_documents_storage_staff_read on storage.objects;
create policy warrant_documents_storage_staff_read
  on storage.objects for select to authenticated
  using (
    bucket_id = 'warrant-documents'
    and public.can_use_app()
    and public.can_access_city_storage_object(bucket_id,name)
  );

drop policy if exists arrest_warrant_documents_staff_read on public.arrest_warrant_documents;
create policy arrest_warrant_documents_staff_read
  on public.arrest_warrant_documents for select to authenticated
  using (
    public.can_use_app()
    and exists (
      select 1 from public.arrest_warrant_matches m
       where m.warrant_id = arrest_warrant_documents.warrant_id
         and m.review_status = 'confirmed'
         and m.person_id is not null
    )
  );

-- Keep the city guard restrictive, but permit an authorized operator to upload
-- only into their own folder. The RPC verifies the target warrant and city before
-- the document row is created.
drop policy if exists city_scope_private_files_insert on storage.objects;
create policy city_scope_private_files_insert on storage.objects as restrictive for insert to authenticated
with check (
  (bucket_id not in ('people-photos','warrant-documents','fiscalization-guides'))
  or (bucket_id='people-photos' and public.can_access_city_storage_object(bucket_id,name))
  or (bucket_id='warrant-documents'
      and public.can_use_app()
      and split_part(name,'/',1)=(select auth.uid())::text)
  or (bucket_id='fiscalization-guides' and public.is_master_admin())
);

commit;
