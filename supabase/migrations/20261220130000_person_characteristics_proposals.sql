-- Garante o campo usado pelas sugestões e pela pesquisa de características.
ALTER TABLE public.people
  ADD COLUMN IF NOT EXISTS characteristics text NOT NULL DEFAULT '';

-- Sugestões de características feitas por operadores exigem aprovação administrativa.
create table if not exists public.person_characteristics_change_proposals (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  current_characteristics text not null default '',
  proposed_characteristics text not null default '',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid references auth.users(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  review_note text not null default '',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  constraint person_characteristics_proposal_length check (length(proposed_characteristics) <= 5000)
);
create unique index if not exists person_characteristics_one_pending_per_person
  on public.person_characteristics_change_proposals(person_id) where status='pending';
create index if not exists person_characteristics_proposals_status_created
  on public.person_characteristics_change_proposals(status,created_at);

alter table public.person_characteristics_change_proposals enable row level security;
revoke all on table public.person_characteristics_change_proposals from public, anon, authenticated;
grant select on table public.person_characteristics_change_proposals to authenticated;
drop policy if exists person_characteristics_proposals_read_own_or_admin on public.person_characteristics_change_proposals;
create policy person_characteristics_proposals_read_own_or_admin
  on public.person_characteristics_change_proposals for select to authenticated
  using (requested_by=(select auth.uid()) or (select public.is_admin()));

create or replace function public.submit_person_characteristics_change_proposal(
  p_person_id uuid,
  p_characteristics text
) returns uuid
language plpgsql security definer set search_path=''
as $$
declare
  v_person public.people%rowtype;
  v_value text := left(btrim(coalesce(p_characteristics,'')),5000);
  v_proposal_id uuid;
  v_requester uuid;
begin
  if (select auth.uid()) is null or not public.can_use_app() then
    raise exception 'A sessão não está autorizada para enviar sugestões.';
  end if;
  if public.is_admin() then
    raise exception 'Administradores podem editar características diretamente.';
  end if;
  select * into v_person from public.people
   where id=p_person_id and archived_at is null for update;
  if not found then raise exception 'Indivíduo não encontrado ou indisponível.'; end if;
  if v_person.characteristics is not distinct from v_value then
    raise exception 'As características não tiveram alterações para sugerir.';
  end if;
  select id,requested_by into v_proposal_id,v_requester from public.person_characteristics_change_proposals
   where person_id=p_person_id and status='pending' for update;
  if found then
    if v_requester is distinct from (select auth.uid()) then
      raise exception 'Já existe uma sugestão pendente para este cadastro. Aguarde a revisão do administrador.';
    end if;
    update public.person_characteristics_change_proposals
      set current_characteristics=coalesce(v_person.characteristics,''),
          proposed_characteristics=v_value, requested_by=(select auth.uid()),
          created_at=now(), review_note=''
      where id=v_proposal_id;
    return v_proposal_id;
  end if;
  insert into public.person_characteristics_change_proposals
    (person_id,current_characteristics,proposed_characteristics,requested_by)
  values (p_person_id,coalesce(v_person.characteristics,''),v_value,(select auth.uid()))
  returning id into v_proposal_id;
  return v_proposal_id;
end;
$$;

create or replace function public.admin_review_person_characteristics_change_proposal(
  p_proposal_id uuid,
  p_approve boolean,
  p_review_note text default ''
) returns void
language plpgsql security definer set search_path=''
as $$
declare
  v_proposal public.person_characteristics_change_proposals%rowtype;
  v_person public.people%rowtype;
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'Apenas administradores podem revisar estas sugestões.';
  end if;
  if p_approve is null then raise exception 'Escolha aprovar ou rejeitar a sugestão.'; end if;
  select * into v_proposal from public.person_characteristics_change_proposals
   where id=p_proposal_id and status='pending' for update;
  if not found then raise exception 'A sugestão já foi revisada ou não existe.'; end if;
  select * into v_person from public.people
   where id=v_proposal.person_id and archived_at is null for update;
  if not found then raise exception 'O cadastro relacionado não está mais disponível.'; end if;
  if p_approve then
    update public.people set characteristics=v_proposal.proposed_characteristics,
      updated_by=(select auth.uid()) where id=v_person.id;
  end if;
  update public.person_characteristics_change_proposals
   set status=case when p_approve then 'approved' else 'rejected' end,
       reviewed_by=(select auth.uid()), reviewed_at=now(),
       review_note=left(btrim(coalesce(p_review_note,'')),500)
   where id=v_proposal.id;
end;
$$;

revoke all on function public.submit_person_characteristics_change_proposal(uuid,text) from public,anon,authenticated;
grant execute on function public.submit_person_characteristics_change_proposal(uuid,text) to authenticated;
revoke all on function public.admin_review_person_characteristics_change_proposal(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.admin_review_person_characteristics_change_proposal(uuid,boolean,text) to authenticated;
