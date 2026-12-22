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
