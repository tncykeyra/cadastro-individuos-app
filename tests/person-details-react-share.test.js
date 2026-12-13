import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const detail = await readFile(new URL('../src/react/PersonDetail.jsx', import.meta.url), 'utf8');

test('ficha React do indivíduo recebe ação direta para gerar o PDF', () => {
  assert.ok(main.includes("React.createElement(PersonDetail,{...detailData,readOnly:isReadOnlyViewer(),onShare:id=>generateRecordPdf('people',id)}"));
});

test('botão compartilhar da ficha executa callback React, sem depender de delegação global', () => {
  assert.match(detail, /const sharePerson = async \(\) =>/);
  assert.match(detail, /await onShare\(person\.id\)/);
  assert.match(detail, /onClick=\{sharePerson\} disabled=\{sharing\}/);
  assert.doesNotMatch(detail, /data-record-pdf=/);
});

test('botão impede acionamento repetido durante a geração do documento', () => {
  assert.match(detail, /if \(sharing \|\| typeof onShare !== 'function'\) return/);
  assert.match(detail, /setSharing\(true\)/);
  assert.match(detail, /finally \{ setSharing\(false\); \}/);
});

test('abre a ficha individual em diálogo modal sem substituir a tela de origem', () => {
  assert.match(main, /async function openPerson\(id,restoring=false,saveView=true,popup=false\)/);
  assert.match(main, /openPerson\(card\.dataset\.openPerson,false,false,true\)/);
  assert.match(main, /const root=popup\?\$\('#recordDialog'\):\$\('#mainContent'\)/);
  assert.match(main, /modal:true/);
  assert.match(main, /showTrackedDialog\(root\)/);
});

test('ficha modal oferece inclusão de mandado quando não existe vínculo exibido', () => {
  assert.match(detail, /canAddWarrant=false/);
  assert.match(detail, /Nenhum mandado vinculado neste cadastro/);
  assert.match(detail, /onAddWarrant\?\.\(person\)/);
  assert.match(main, /async function openWarrantIntakeForPerson\(person\)/);
  assert.match(main, /Dados do indivíduo carregados/);
});

test('inclusão inicial aceita número indisponível e identifica o registro como pendente de PDF', () => {
  assert.match(main, /PENDENTE-\$\{crypto\.randomUUID\(\)\.slice\(0,8\)\.toUpperCase\(\)\}/);
  assert.match(main, /manual_pending_pdf/);
  assert.match(main, /Número não informado — aguardando PDF/);
});
