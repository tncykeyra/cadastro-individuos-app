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
test('gera texto de WhatsApp com RSO, equipe, resultados e sem pontuação',()=>{
 const message=formatProductivityWhatsApp({rso:'RSO 12',team:[{rank:'Cabo',name:'Fulano',re:'131408-4'}],metrics:{weapons:1,drugs_grams:12.5,drugs_types:{marijuana:true},drugs_marijuana:12.5},notes:'Apreensão registrada'});
 assert.match(message,/RSO: RSO 12/);
 assert.match(message,/Cabo Fulano — RE 131408-4/);
 assert.match(message,/Maconha: 12,5 g/);
 assert.match(message,/Armas de fogo apreendidas: 1/);
 assert.doesNotMatch(message,/pontos|pts|PONTUAÇÃO TOTAL/i);
 assert.match(message,/Apreensão registrada/);
});


test('copia cada entorpecente com sua quantidade individual e ignora a soma geral',()=>{
 const message=formatProductivityWhatsApp({rso:'RSO 99',team:[],metrics:{
  drugs_grams:173.5,
  drugs_types:{marijuana:true,cocaine:true,crack:true,other:true},
  drugs_marijuana:120,
  drugs_cocaine:35.5,
  drugs_crack:12,
  drugs_other:6,
  drugs_other_type:' lança-perfume '
 }});
 assert.match(message,/Maconha: 120 g/);
 assert.match(message,/Cocaína: 35,5 g/);
 assert.match(message,/Crack: 12 g/);
 assert.match(message,/lança-perfume: 6 g/);
 assert.doesNotMatch(message,/173,5 g|Total de drogas|Total apreendido/i);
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


test('equipe apresenta RE antes do campo ampliado de graduação e nome',async()=>{
 const source=await readFile(new URL('../src/operational-productivity.js',import.meta.url),'utf8');
 const css=await readFile(new URL('../src/operational-productivity.css',import.meta.url),'utf8');
 const reIndex=source.indexOf('class="productivity-re-field"');
 const nameIndex=source.indexOf('class="productivity-name-field"');
 assert.ok(reIndex>=0 && nameIndex>reIndex);
 assert.match(source,/name="team_re_\$\{index\}"/);
 assert.match(source,/name="team_name_\$\{index\}"/);
 assert.match(css,/grid-template-columns:minmax\(145px,\.65fr\) minmax\(320px,2\.35fr\) auto/);
});

test('ícone de tema é atualizado dinamicamente no aplicativo principal e React',async()=>{
 const main=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
 const app=await readFile(new URL('../src/react/App.jsx',import.meta.url),'utf8');
 const css=await readFile(new URL('../src/react/react.css',import.meta.url),'utf8');
 assert.match(main,/button\.innerHTML=uiIcon\(dark\?'sun':'moon'\)/);
 assert.match(app,/react-theme-toggle/);
 assert.match(app,/DashboardIcon name=\{theme === 'dark' \? 'sun' : 'moon'\}/);
 assert.match(css,/react-theme-icon svg/);
});

 
test('indicadores exibem controles funcionais de mais e menos com limite zero',async()=>{
 const source=await readFile(new URL('../src/operational-productivity.js',import.meta.url),'utf8');
 const css=await readFile(new URL('../src/operational-productivity.css',import.meta.url),'utf8');
 assert.match(source,/data-metric-step="\$\{key\}"/);
 assert.match(source,/data-delta="-1"/);
 assert.match(source,/data-delta="1"/);
 assert.match(source,/const metricKey=metricStep\.dataset\.metricStep/);
 assert.match(source,/form\.elements\['metric_'\+metricKey\]/);
 assert.doesNotMatch(source,/metricStep\.dataset\.metric(?!Step)/);
 assert.match(source,/Math\.max\(0,current\+\(delta<0\?-1:1\)\)/);
 assert.match(source,/dispatchEvent\(new Event\('input',\{bubbles:true\}\)\)/);
 assert.match(source,/root\.addEventListener\('click',async event=>\{[\s\S]*?\},true\)/);
 assert.match(css,/\.productivity-counter-button/);
 assert.match(css,/touch-action:manipulation/);
});
