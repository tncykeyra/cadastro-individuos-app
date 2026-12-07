# Implementação Offline First

## Recursos implementados nesta etapa
- Cache criptografado AES-GCM de páginas de indivíduos e veículos, isolado por usuário e cidade.
- Migração dos snapshots antigos para o armazenamento criptografado.
- Cache criptografado de fichas completas e vínculos de veículos/indivíduos que já foram abertos online.
- Cache criptografado do perfil e das cidades autorizadas, com validade máxima de 24 horas, para permitir retomada offline de uma sessão previamente autenticada.
- Pesquisa offline nos resultados já armazenados no aparelho, inclusive nas páginas visitadas anteriormente.
- Inclusão offline de indivíduos com CPF válido e inclusão offline de veículos com placa válida.
- Edição offline de dados que não dependam de aprovação administrativa. Alterações de nome/CPF por operador e solicitações de alteração de placa continuam exigindo conexão.
- Fila persistente e criptografada de gravações, associações de pessoa-veículo criadas junto com novo veículo e fotografias.
- Sincronização quando a conexão retorna, com tentativas progressivas. Conflitos de integridade/permissão são preservados para revisão e não são descartados.
- Service Worker com rede prioritária, cache como fallback e redirecionamento para a versão online quando um arquivo essencial não estiver disponível localmente. Se o arquivo principal estiver ausente durante o modo offline, o script de recuperação aguarda o evento de retorno da conexão e abre a versão online.

## Regras e limitações operacionais
- O primeiro acesso, a autenticação inicial e a validação de permissões exigem internet. Para iniciar offline, o usuário precisa ter entrado online anteriormente e possuir contexto de acesso válido armazenado há menos de 24 horas.
- Sem ativar a opção “Baixar para uso offline” no painel da cidade, ficam disponíveis somente os registros e páginas já carregados ou abertos anteriormente. Ao ativar a opção, o aplicativo prepara todos os indivíduos e veículos ativos da cidade, vínculos e fotos em Wi-Fi; o usuário pode desativar novas atualizações automáticas a qualquer momento.
- Um novo indivíduo exige CPF válido durante o cadastro offline para reduzir risco de duplicidade. A restrição de unicidade do banco continua sendo aplicada na sincronização.
- Alterações de identidade sujeitas a aprovação administrativa, mudanças de placa sujeitas a proposta, exclusão/arquivamento de registros e associação de registros já existentes continuam exigindo conexão.
- Fotografias novas podem ser colocadas em fila local criptografada. O envio ao Drive ocorre depois que o cadastro principal for confirmado no Supabase.
- Mandados, consultas BNMP, histórico administrativo, permissões, dados de outras cidades, fiscalização e serviços que dependem de APIs externas permanecem online. O download integral offline cobre indivíduos, veículos, fotos e vínculos descritos acima; não representa uma cópia integral de todas as tabelas ou funções do sistema.
- A chave AES-GCM não extraível é armazenada no IndexedDB do aparelho. Isto protege os dados em repouso contra leitura casual, mas não substitui bloqueio de tela, controle físico do aparelho ou segurança do navegador.
- A fila de sincronização respeita as políticas RLS do Supabase. Falhas permanentes, duplicidades e conflitos de permissão permanecem pendentes para revisão. Não são silenciosamente descartados.

## Homologação obrigatória antes do deploy
- Executar `npm test`, verificações de sintaxe e `npm run build`.
- Testar em Android real: login online, habilitar o download integral, confirmar que ele só começa em Wi-Fi, interromper a conexão durante o processo, validar retomada em Wi-Fi, ativar modo avião, pesquisar, incluir/editar, enfileirar fotos, fechar/reabrir o app e restabelecer a internet.
- Confirmar sincronização sem duplicidade, integridade de vínculos, recuperação de falhas de upload e comportamento de conflitos.
- Não publicar antes de homologar os fluxos offline em aparelho real e validar as permissões RLS do projeto Supabase.
