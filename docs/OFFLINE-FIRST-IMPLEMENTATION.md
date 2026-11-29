# Offline First — plano de implementação e critérios de aceite

## Objetivo
Permitir que o operador, depois de autenticar e validar sua cidade enquanto estiver online, consulte os dados previamente armazenados no aparelho, crie e edite indivíduos e veículos sem conexão e sincronize as operações quando a conexão retornar.

## Escopo funcional
- Shell PWA e módulos necessários disponíveis sem rede.
- Cache local de páginas de indivíduos e veículos já consultadas, com indicação clara de dados possivelmente desatualizados.
- Criação e edição offline de indivíduos e veículos, com UUID gerado no cliente.
- Armazenamento persistente e protegido de operações pendentes e fotos selecionadas.
- Fila ordenada e idempotente; associação veículo-indivíduo só sincroniza depois que os registros dependentes existirem.
- Retentativa automática ao voltar a conexão, ao recuperar foco e ao iniciar o aplicativo.
- Indicador de estado: online/offline, quantidade pendente, sincronizando, sincronizado e conflito.
- Isolamento estrito por usuário e cidade; fila não pode ser executada sob outra sessão/cidade.
- Tratamento explícito de conflitos e falhas. Nunca descartar uma operação sem confirmação remota.

## Fora do escopo offline
- Consultas novas ao BNMP, pesquisa remota, RPCs administrativas, autorização de usuários, troca de cidade, validação cruzada entre cidades e operações que dependem de serviços externos.
- Ações que exigem aprovação administrativa (ex.: propostas de alteração de nome/CPF ou placa) devem informar que precisam de conexão.
- Dados não consultados previamente não estarão disponíveis offline.

## Arquitetura obrigatória
1. IndexedDB versionado para snapshots, fila de saída, blobs e metadados.
2. Criptografia AES-GCM dos dados pendentes e fotos em repouso, com chave não exportável vinculada ao escopo autenticado.
3. Escopo da operação: user_id + city_id + entity + record_id.
4. UUID estável no cliente para criação; reenvio do mesmo ID não pode gerar duplicidade.
5. Fila serial com dependências, tentativas, backoff e estados pending/syncing/conflict/failed.
6. Sincronizador valida sessão e cidade antes de cada lote e antes de cada operação.
7. Atualizações remotas usam filtros de ID e city_id e continuam sujeitas às políticas RLS do Supabase.
8. Fotos ficam pendentes localmente até upload confirmado pelo serviço atual de armazenamento.
9. Logout, troca de conta e troca de cidade nunca podem reproduzir dados de outro escopo. Dados locais devem ser limpos ou isolados de forma segura.
10. Acesso offline exige autenticação anterior e contexto de cidade validado online. Definir prazo de validade da autorização local e bloquear acesso quando expirar.

## Critérios de aceite — testes obrigatórios
- Persistência após recarregar/fechar e reabrir o navegador.
- Abrir o aplicativo offline depois de pelo menos uma autenticação online.
- Mostrar páginas e pesquisas previamente armazenadas sem chamadas de rede.
- Informar corretamente quando não há dados locais para uma pesquisa.
- Criar indivíduo offline, manter o mesmo UUID após reinício e sincronizar uma única vez.
- Editar indivíduo offline e preservar os campos não alterados.
- Criar veículo offline e sincronizar uma única vez.
- Criar veículo com associação pendente e sincronizar primeiro o veículo e depois a associação.
- Enfileirar fotos, preservar conteúdo e metadados e só remover a pendência após confirmação do upload.
- Perda de conexão no meio da sincronização e retomada sem duplicação.
- Repetir resposta de erro e validar backoff sem perder a operação.
- Detectar conflito de edição concorrente sem sobrescrever silenciosamente a versão remota.
- Impedir reprodução da fila com outro usuário ou outra cidade.
- Logout e expiração da autorização offline bloqueiam a leitura dos dados protegidos.
- Regressão: todos os testes atuais, compilação PWA e fluxos online existentes continuam funcionando.

## Regra de publicação
Não integrar na branch principal nem publicar enquanto os testes automatizados, os testes de regressão e os testes de sincronização acima não estiverem aprovados. Falha em qualquer critério mantém a alteração isolada para correção.
