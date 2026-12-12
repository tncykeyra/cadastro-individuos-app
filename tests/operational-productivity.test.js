import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { totalPoints, formatProductivityWhatsApp } from '../src/operational-productivity.js';

test('calcula pontuação ponderada de todos os indicadores',()=>{
 const metrics={weapons:1,cap:2,maria_penha:1,other_occurrences:1,theft_receptacle:1,metals:1,convicted:2,ait:3,sound:1,boe_social:1,boe_general:1,copom:2};
 assert.equal(totalPoints(metrics),250+400+100+100+150+200+80+30+30+30+20+10);
});
test('ignora quantidades negativas e valores inválidos no cálculo',()=>{
 assert.equal(totalPoints({weapons:-3,cap:'x',copom:2}),10);
});
test('gera texto de WhatsApp com RSO, equipe, entorpecentes e total',()=>{
 const message=formatProductivityWhatsApp({rso:'RSO 12',team:[{rank:'Cabo',name:'Fulano',re:'131408-4'}],metrics:{weapons:1,drugs_grams:12.5},notes:'Apreensão registrada'});
 assert.match(message,/RSO: RSO 12/);
 assert.match(message,/Cabo Fulano — RE 131408-4/);
 assert.match(message,/Entorpecentes: 12,5 g/);
 assert.match(message,/PONTUAÇÃO TOTAL: 250 pontos/);
 assert.match(message,/Apreensão registrada/);
});

test('ações dos relatórios usam delegação compatível com os botões convertidos em React',async()=>{
 const source=await readFile(new URL('../src/operational-productivity.js',import.meta.url),'utf8');
 assert.match(source,/root\.addEventListener\('click',[\s\S]*?event\.target\.closest\('\[data-new-report\]'\)/);
 assert.match(source,/event\.target\.closest\('\[data-continue-report\]'\)/);
 assert.match(source,/event\.target\.closest\('\[data-open-report\]'\)/);
 assert.doesNotMatch(source,/querySelector\('\[data-new-report\]'\)\.addEventListener/);
});


test('formulário apresenta campos RSO, talão BOe por indicador e tipos de entorpecentes',async()=>{
 const source=await readFile(new URL('../src/operational-productivity.js',import.meta.url),'utf8');
 assert.match(source,/Nº do RSO/);
 assert.match(source,/talhao_\${key}/);
 assert.match(source,/drug_type_marijuana/);
 assert.match(source,/drug_type_cocaine/);
 assert.match(source,/drug_type_crack/);
 assert.match(source,/Registrar produtividade/);
 assert.match(source,/metrics\.drugs_grams=drugTypes\.reduce/);
});
