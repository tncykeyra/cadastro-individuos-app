# Implementação Offline First

## Escopo desta camada
- Cache local criptografado (AES-GCM) para registros de indivíduos e veículos, isolado por usuário e cidade.
- Fila persistente de operações de inclusão e edição, com identificadores idempotentes e retentativa com backoff.
- Sincronização limitada a tabelas autorizadas e sujeita às políticas RLS do Supabase.
- O Service Worker tenta a rede primeiro; usa o cache quando a rede falha e sinaliza módulos ausentes para abrir a versão online quando a conexão voltar.
- A sessão continua sob responsabilidade do Supabase Auth. Nenhum token ou chave de serviço é armazenado pela camada offline.

## Limitações e cuidados
- A chave AES-GCM não extraível é persistida no IndexedDB do aparelho. Isto protege os dados em repouso contra leitura casual, mas não substitui controle do aparelho, bloqueio de tela ou segurança do navegador.
- Registros locais só ficam disponíveis depois que o usuário autenticado abriu a respectiva lista com conexão e os dados foram armazenados.
- Operações pendentes precisam ser enfileiradas pela interface de cadastro. A camada fornece enqueueMutation e syncPendingMutations; não se deve afirmar que todos os formulários estão offline até cada fluxo de gravação e fotografia ser integrado e testado.
- A sincronização é retomada quando o aplicativo está aberto e a conexão retorna. Background Sync não é requisito, pois seu suporte varia entre navegadores.
- Se um recurso não estiver no cache e não puder ser baixado, o Service Worker notifica a aplicação. Quando a internet voltar, a aplicação abre a versão online oficial.

## Testes
Execute `npm test` e `npm run build`. Os testes de integração com IndexedDB, Supabase real, permissões RLS, uploads e dispositivos Android devem ser executados no ambiente de homologação antes do deploy.


## Homologação desta branch
A validação automatizada desta implementação é executada pelo fluxo `.github/workflows/offline-first-validation.yml`. A publicação continua bloqueada até que os testes automatizados e a validação funcional em navegador/dispositivo confirmem o comportamento esperado.
