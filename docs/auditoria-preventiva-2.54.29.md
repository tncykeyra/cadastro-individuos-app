# Auditoria preventiva — Cadastro Criminal 2.54.29

**Base analisada:** `main` em `4642d9f52f26fbdcac8a51d7b80d5af0f9058b2c`  
**Branch de trabalho:** `chore/security-reliability-audit-25430`  
**Escopo:** segurança de repositório, dependências, migrations Supabase, testes e publicação.

## Situação inicial

- Os workflows de testes automatizados, publicação PWA e compilação/publicação APK associados ao commit-base foram concluídos com sucesso em 22/12/2026.
- A branch `main` foi retornada pela API do GitHub com `protected: false`. Recomenda-se habilitar proteção da branch, exigir Pull Request, exigir checks e bloquear force push/exclusão.
- A consulta à API de proteção de branch retornou HTTP 403 para a integração. Portanto, não foi possível alterar nem confirmar todas as regras administrativas. A configuração deve ser revisada por um administrador nas configurações do repositório.
- Não foi localizado `package-lock.json` na raiz. O workflow de testes usa `npm install`; as versões com intervalos em `package.json` podem resolver dependências diferentes em compilações futuras.
- O workflow `.github/workflows/deploy-supabase-migrations.yml` executa uma lista fixa de oito migrations. As migrations `20261213150000_prioritize_given_name_prefix_people_search.sql` e `20261213160000_global_search_prefix_ranking.sql` existem no repositório, mas não constam nessa lista.
- A migration `20261220130000_person_characteristics_proposals.sql` acessa `public.people.characteristics`, mas não cria essa coluna no próprio arquivo. A inspeção das migrations iniciais `001_secure_core.sql` e `002_registration_improvements.sql` também não encontrou a definição da coluna. Ainda é necessário pesquisar o conjunto completo de migrations e confirmar o estado remoto.
- As migrations não devem ser adicionadas à lista de execução automaticamente sem comparar o histórico efetivo do banco remoto. Reaplicar SQL fora de ordem ou sem verificar o histórico pode causar inconsistência.

## Validação do PR #450

Em 22/12/2026, o commit documental `b9f27fbbca9d010d97ff73f6de319cce0394e2fd` foi validado pelos workflows associados ao Pull Request #450. Os sete workflows listados para esse commit terminaram com conclusão `success`, incluindo testes automatizados, validação de alterações, testes do aplicativo, validação offline, verificação do aplicativo, validação OCR e compilação APK.

**Limite dessa evidência:** o PR contém somente este relatório documental. Os workflows aprovados demonstram que o estado atual da branch passou pelas verificações configuradas, mas não comprovam correção dos riscos descritos nem validam o banco Supabase remoto.

## Plano de correção

1. Habilitar proteção da branch `main`, com PR obrigatório, checks obrigatórios e bloqueio de force push/exclusão.
2. Gerar e versionar um lockfile compatível com a versão de Node/npm usada nos workflows; depois substituir `npm install` por `npm ci`.
3. Adicionar auditoria de dependências ao CI e tratar vulnerabilidades com atualização controlada, sem atualizações major automáticas.
4. Comparar migrations versionadas com o histórico remoto do Supabase; verificar a existência de `people.characteristics` e o estado das migrations de pesquisa antes de qualquer aplicação.
5. Criar testes de regressão para isolamento entre cidades, permissões de operador/administrador, sugestões de características, busca paginada e sincronização offline.
6. Executar testes, build PWA e build APK em branch/PR. Não publicar no canal principal até aprovação e merge deliberado.

## Limitações desta etapa

Esta análise é estática e baseada nos arquivos e resultados de workflow acessíveis pelo GitHub. Não há conexão administrativa disponível nesta sessão para consultar o schema ou o histórico de migrations do Supabase de produção. Também não foi possível gerar um lockfile em ambiente local nesta etapa. Nenhuma migration foi executada, nenhum dado foi alterado e nenhum APK/PWA foi publicado por esta branch.

## Critério de conclusão

A auditoria será considerada concluída quando os itens acima tiverem evidência verificável, os testes relevantes passarem e as alterações forem revisadas em Pull Request. A versão estável `2.54.29` permanece preservada.


## Auditoria complementar do Supabase e desempenho — 22/12/2026

**Projeto consultado:** `etvxrzjtnhuefxeirkxf`. Foram executadas consultas SQL somente de leitura. Nenhuma migration, DDL ou alteração de dados foi executada.

### Funções de pesquisa e permissões

- `public.search_people_page(text, uuid, integer, integer)` existe no banco remoto. É `STABLE`, usa `SECURITY INVOKER` e configura `search_path` vazio.
- A função `search_people_page` está com EXECUTE concedido a `anon` e `authenticated`. O teste controlado com `SET ROLE anon` confirmou que o papel anônimo não consegue ler `public.people` (erro de privilégio insuficiente). Assim, a permissão RPC pública é desnecessária e deve ser revogada em migration, após validar que não há cliente legítimo anônimo.
- `public.search_vehicles_page` não existe no catálogo remoto (`to_regclass` retornou NULL e não foi encontrada entre as funções consultadas).
- O frontend principal em `src/main.js` chama `search_vehicles_page`. Para erros `PGRST202` ou `42883`, executa fallback paginado por placa, marca, modelo, cor e notas, limitado à cidade ativa. A busca de veículos continua possível por esse caminho alternativo.
- O mesmo frontend chama `search_people_page`; se a RPC estiver ausente, interrompe a pesquisa e exibe erro explícito para evitar resultados incompletos ou de outra cidade.
- O frontend React em `src/react/App.jsx` utiliza consultas diretas às tabelas, com filtro de cidade e paginação/limite na listagem observada; não foi identificado uso das duas RPCs nessa interface consultada.

### Índices e estatísticas observadas

- Tabelas: aproximadamente 4.712 registros vivos em `people` e 420 em `vehicles`, segundo estimativas de estatísticas do PostgreSQL.
- `people`: 100.492 varreduras sequenciais e 1.660.131 varreduras por índice.
- `vehicles`: 50.933 varreduras sequenciais e 33.351 varreduras por índice.
- Existem índices B-tree para cidade/placa e GIN trigram para placa, marca, modelo, cor, notas e texto normalizado dos veículos.
- Existem índices B-tree e GIN trigram para campos de pessoas. Alguns índices trigram específicos apresentavam zero ou baixo número de usos nas estatísticas consultadas.
- A função `search_people_page` aplica `search_normalize(...) LIKE '%termo%'` sobre uma expressão concatenada. Índices trigram só tendem a ajudar quando o padrão contém trigramas utilizáveis; pesquisas curtas, especialmente termos de dois caracteres aceitos pela função, podem exigir varreduras mais amplas. É necessário confirmar com planos representativos antes de alterar a consulta.
- Estatísticas de uso de índice são cumulativas desde o último reset do PostgreSQL e não provam, isoladamente, que um índice é inútil. Não remover índices com base apenas nesses números.

### Fotos e carregamento

- Em `src/react/App.jsx`, a resolução de fotos gera URLs assinadas do Storage e busca os arquivos em paralelo com `Promise.all`. Há cache LRU de URLs Blob com limite de 120 entradas e revogação no descarte.
- Em `src/main.js`, há cache de URLs, carregamento em lotes de URLs assinadas, cache local de referências de fotos e pré-carregamento de miniaturas condicionado ao Wi-Fi no Android.
- A inspeção estática não mede latência real de Storage, rede ou decodificação. Não há evidência suficiente para afirmar que fotos são o gargalo atual.

### Alertas do linter Supabase

- Segurança: uma função SECURITY DEFINER executável por `anon`: `guard_operational_productivity_report()`. A função verifica `auth.uid()` e rejeita sessão não autenticada, mas a permissão EXECUTE pública é desnecessária e deve ser revisada.
- Segurança: 60 funções SECURITY DEFINER executáveis por `authenticated`. O alerta não prova vulnerabilidade por si só; cada função deve ser revisada quanto à autorização interna, validação de parâmetros, search_path e privilégios mínimos.
- Segurança: proteção contra senhas comprometidas desativada no Auth.
- Segurança informativa: oito tabelas com RLS habilitado sem políticas explícitas. É necessário verificar se isso é intencional (bloqueio total) antes de criar políticas.
- Desempenho: uma tabela com políticas permissivas duplicadas em SELECT: `public.arrest_warrant_documents`, políticas `arrest_warrant_documents_staff_read` e `arrest_warrant_documents_staff_read_confirmed`. Recomenda-se consolidar apenas após comparar as expressões e testar os mesmos resultados de autorização.

### Conclusões e prioridade

1. **Alta — divergência de implantação:** reconciliar o histórico de migrations e a ausência remota de `search_vehicles_page`. O workflow de migrations usa lista fixa; não adicionar/reexecutar migrations sem comparar versão, conteúdo e objetos existentes.
2. **Alta — privilégio excessivo desnecessário:** remover EXECUTE para `anon` das RPCs SECURITY INVOKER/DEFINER que não precisam de uso público, começando por `search_people_page` e `guard_operational_productivity_report`, após revisar chamadas legítimas.
3. **Média — pesquisa:** executar planos de consulta para termos curtos e longos, por cidade, e comparar índices efetivamente utilizados. Avaliar a estratégia de busca de pessoas e veículos antes de alterar índices.
4. **Média — linter:** revisar individualmente as 60 funções SECURITY DEFINER e a duplicidade de política em documentos de mandados; não revogar permissões em lote.
5. **Média — observabilidade:** habilitar/consultar métricas de consultas (por exemplo, `pg_stat_statements`, se disponível) e medir tempos reais do cliente, RPC, Storage e carregamento de fotos.

### Limitações e segurança operacional

- A tentativa de medir visibilidade como `anon` foi bloqueada pelo próprio PostgreSQL com `permission denied for table people`; isso confirma que a função SECURITY INVOKER não expõe os registros por essa via.
- Não foram executados `EXPLAIN ANALYZE`, testes de carga, medições de latência de rede ou testes de interface em dispositivo físico nesta etapa.
- Os contadores de varredura não identificam qual tela ou consulta causou cada leitura.
- Nenhuma alteração foi aplicada ao banco remoto. Nenhum deploy foi iniciado. As recomendações permanecem para revisão e implementação em migration/PR separados.
