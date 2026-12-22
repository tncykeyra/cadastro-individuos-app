-- Diagnóstico somente leitura para a auditoria preventiva do Cadastro Criminal.
-- Execute no SQL Editor do Supabase do projeto de produção.
-- Este arquivo contém apenas SELECTs: não cria, altera ou remove objetos/dados.

-- 1) Confirma se a coluna usada pela migration de sugestões existe em public.people.
select
  table_schema,
  table_name,
  column_name,
  data_type,
  is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'people'
  and column_name = 'characteristics';

-- 2) Confirma se as migrations de pesquisa e de sugestões constam no histórico remoto.
-- Se a tabela de histórico não existir ou tiver estrutura diferente, não adapte nem execute
-- comandos de escrita; informe o erro para que a auditoria seja ajustada.
select
  version,
  name
from supabase_migrations.schema_migrations
where version in (
  '20261213150000',
  '20261213160000',
  '20261220130000'
)
order by version;

-- 3) Lista as colunas atuais de public.people relacionadas a características.
-- Ajuda a detectar nomes alternativos sem expor registros pessoais.
select
  column_name,
  data_type,
  is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'people'
  and (
    column_name ilike '%character%'
    or column_name ilike '%feature%'
  )
order by ordinal_position;
