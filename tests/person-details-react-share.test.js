import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const detail = await readFile(new URL('../src/react/PersonDetail.jsx', import.meta.url), 'utf8');

test('ficha React usa o controlador global único para gerar e compartilhar o PDF', () => {
  assert.match(detail, /data-record-pdf=\{['\"]people:/);
  assert.match(main, /document\.addEventListener\('click',async event=>\{const target=event\.target instanceof Element\?event\.target:null;const button=target\?\.closest\('\[data-record-pdf\]'\)/);
  assert.doesNotMatch(main, /onShare:id=>generateRecordPdf\('people',id\)/);
});

test('botão compartilhar da ficha usa delegação global e identificador do cadastro', () => {
  assert.match(detail, /data-record-pdf=\{['\"]people:/);
  assert.doesNotMatch(detail, /const sharePerson = async/);
  assert.doesNotMatch(detail, /onClick=\{sharePerson\}/);
});

test('controlador global impede acionamento repetido durante a geração do documento', () => {
  assert.match(main, /if\(button\.dataset\.shareBusy==='true'\)return/);
  assert.match(main, /button\.dataset\.shareBusy='true'/);
  assert.match(main, /button\.dataset\.shareBusy='false'/);
});

test('abre a ficha individual em diálogo modal sem substituir a tela de origem', () => {
  assert.match(main, /async function openPerson\(id,restoring=false,saveView=true,popup=false,seedRecord=null\)/);
  assert.match(main, /openRecordFromUI\('people',card\.dataset\.openPerson,\{saveView:false,popup:true,element:card,seedRecord:captureRecordPreviewFromElement\(card,'people'\)\}\)/);
  assert.match(main, /const root=popup\?\$\('#recordDialog'\):\$\('#mainContent'\)/);
  assert.match(main, /modal:true/);
  assert.match(main, /showTrackedDialog\(root\)/);
});

test('ficha modal oferece inclusão de mandado quando não existe vínculo exibido', () => {
  assert.match(detail, /canAddWarrant=false/);
  assert.match(detail, /Nenhum mandado vinculado neste cadastro/);
  assert.match(detail, /onAddWarrant\?\.\(person\)/);
  assert.match(main, /async function openWarrantIntakeForPerson\(person,warrantId=null\)/);
  assert.match(main, /Os dados pessoais serão aproveitados do cadastro selecionado/);
});

test('inclusão inicial aceita número indisponível e identifica o registro como pendente de PDF', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261213140000_operator_warrant_intake_from_person.sql', import.meta.url), 'utf8');
  assert.match(migration, /v_number := 'PENDENTE-'/);
  assert.match(main, /Número não informado — aguardando PDF/);
  assert.match(migration, /source_kind, source_reference, status, created_by, updated_by/);
});

test('operador pode iniciar mandado pela ficha e o vínculo é criado para o indivíduo selecionado', () => {
  assert.match(main, /function canManageWarrantIntake\(\)/);
  assert.match(main, /staff_create_arrest_warrant_for_person/);
  assert.match(main, /review_status:'confirmed'/);
  assert.match(main, /personWarrantQuickForm:submitPersonWarrantQuickForm/);
  assert.match(detail, /canAddWarrant=false/);
  assert.match(detail, /＋ Incluir mandado/);
});

test('PDF posterior é anexado ao mandado existente com OCR local, sem criar outro registro', () => {
  assert.match(main, /function warrantAttachFormMarkup\(context\)/);
  assert.match(main, /data-attach-warrant-id=/);
  assert.match(main, /staff_attach_arrest_warrant_pdf/);
  assert.match(main, /data-warrant-read-pdf/);
  assert.match(main, /async function attachWarrantPdfToExisting/);
  assert.match(main, /Anexar PDF ao mandado existente/);
});

test('perfis autorizados veem ação para completar mandado sem documento', () => {
  assert.match(main, /attachButton=canManageWarrantIntake\(\)&&!docs\.length/);
  assert.match(main, /data-warrant-attach=/);
  assert.match(main, /openWarrantIntakeForPerson\(person,attachWarrant\.dataset\.warrantAttach\)/);
});

test('ao abrir o formulário de mandado na ficha modal, desmonta a raiz React anterior', () => {
  const dialog = main.slice(main.indexOf('function renderRecordDialog(markup)'), main.indexOf('const photoUrls='));
  assert.match(dialog, /if\(personDetailPopupRoot\)\{personDetailPopupRoot\.unmount\(\);personDetailPopupRoot=null\}/);
  assert.ok(dialog.indexOf('personDetailPopupRoot.unmount()') < dialog.indexOf('recordDialogReactRoot=createRoot(dialog)'));
});

test('showTrackedDialog não tenta abrir novamente um diálogo que já está aberto', () => {
  assert.match(main, /function showTrackedDialog\(dialog\)\{if\(!dialog\|\|dialog\.open\)return;/);
});


test('botão fechar da ficha aberta sobre Mandados fecha o diálogo nativo por listener independente do React', () => {
  assert.match(detail, /data-close-person-detail/);
  assert.match(main, /personDetailClickCloseHandler/);
  assert.match(main, /event\.target\.closest\?\.\('\[data-close-person-detail\]'\)/);
  assert.match(main, /if\(root\.open\)root\.close\(\)/);
});
