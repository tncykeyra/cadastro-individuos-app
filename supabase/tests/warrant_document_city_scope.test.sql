begin;
select plan(3);
select ok((select permissive='RESTRICTIVE' from pg_policies where schemaname='public' and tablename='arrest_warrant_documents' and policyname='city_scope_guard'),'city scope is a restrictive policy');
select is((select count(*)::integer from pg_policies where schemaname='public' and tablename='arrest_warrant_documents' and cmd='SELECT' and permissive='PERMISSIVE' and 'authenticated'=any(roles)),1,'one permissive SELECT policy remains for authenticated users');
select ok((select qual like '%can_access_city%' from pg_policies where schemaname='public' and tablename='arrest_warrant_documents' and policyname='city_scope_guard'),'restrictive policy checks city membership');
select * from finish();
rollback;
