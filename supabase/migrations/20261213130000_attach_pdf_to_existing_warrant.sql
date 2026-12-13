-- Permite anexar posteriormente o PDF OCR a um mandado já criado pela ficha individual.
begin;

create or replace function public.staff_attach_arrest_warrant_pdf(
  p_warrant_id uuid,
  p_payload jsonb,
  p_storage_path text,
  p_document_name text,
  p_file_size_bytes bigint,
  p_content_sha256 text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_city_id uuid := public.current_city_id();
  v_user_id uuid := auth.uid();
  v_document_id uuid;
  v_warrant public.arrest_warrants%rowtype;
  v_cpf text := nullif(regexp_replace(coalesce(p_payload->>'cpf',''), '[^0-9]', '', 'g'), '');
begin
  if v_user_id is null or public.can_use_app() is not true then
    raise exception 'Acesso não autorizado para anexar documentos de mandado.';
  end if;
  if p_warrant_id is null or p_storage_path is null or p_document_name is null
     or p_file_size_bytes is null or p_content_sha256 is null then
    raise exception 'Selecione o PDF do mandado.';
  end if;
  if p_storage_path not like v_user_id::text || '/%' then
    raise exception 'O arquivo não pertence à sessão atual.';
  end if;
  if p_file_size_bytes < 1 or p_file_size_bytes > 20971520 then
    raise exception 'O PDF deve ter até 20 MB.';
  end if;
  if p_content_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'A verificação do PDF é inválida.';
  end if;
  if v_cpf is not null and length(v_cpf) <> 11 then
    raise exception 'O CPF extraído do PDF é inválido.';
  end if;

  select * into v_warrant
    from public.arrest_warrants
   where id = p_warrant_id and city_id = v_city_id
   for update;
  if not found then
    raise exception 'O mandado selecionado não existe nesta cidade.';
  end if;

  if exists (
    select 1 from public.arrest_warrant_documents d
     where d.city_id = v_city_id and d.content_sha256 = p_content_sha256
  ) then
    raise exception 'Este PDF já está anexado a um mandado cadastrado.';
  end if;

  update public.arrest_warrants
     set warrant_number = case
           when warrant_number like 'PENDENTE-%' and nullif(upper(btrim(p_payload->>'warrant_number')), '') is not null
           then upper(btrim(p_payload->>'warrant_number'))
           else warrant_number end,
         full_name = coalesce(nullif(btrim(p_payload->>'full_name'), ''), full_name),
         cpf_digits = coalesce(v_cpf, cpf_digits),
         birth_date = coalesce(nullif(p_payload->>'birth_date','')::date, birth_date),
         alias = coalesce(nullif(btrim(p_payload->>'alias'), ''), alias),
         mother_name = coalesce(nullif(btrim(p_payload->>'mother_name'), ''), mother_name),
         father_name = coalesce(nullif(btrim(p_payload->>'father_name'), ''), father_name),
         source_agency = coalesce(nullif(upper(btrim(p_payload->>'source_agency')), ''), source_agency),
         source_reference = coalesce(nullif(btrim(p_payload->>'source_reference'), ''), source_reference),
         source_kind = 'pdf',
         updated_by = v_user_id,
         updated_at = now()
   where id = p_warrant_id;

  insert into public.arrest_warrant_documents
    (warrant_id, storage_path, file_name, content_type, file_size_bytes, content_sha256, created_by)
  values
    (p_warrant_id, p_storage_path, left(p_document_name, 220), 'application/pdf',
     p_file_size_bytes, p_content_sha256, v_user_id)
  returning id into v_document_id;

  return v_document_id;
end;
$function$;

alter function public.staff_attach_arrest_warrant_pdf(uuid, jsonb, text, text, bigint, text) owner to postgres;
revoke all on function public.staff_attach_arrest_warrant_pdf(uuid, jsonb, text, text, bigint, text) from public, anon;
grant execute on function public.staff_attach_arrest_warrant_pdf(uuid, jsonb, text, text, bigint, text) to authenticated;

commit;
