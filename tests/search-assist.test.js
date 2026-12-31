import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSearchText,scoreSearchMatch,rankSearchRecords} from '../src/react/search-assist.js';

test('normaliza acentos, caixa, pontuação e abreviações',()=>{
 assert.equal(normalizeSearchText('AV. João d’Ávila, JD. América'),'avenida joao doutoravila jardim america');
});
test('tolera erro de digitação e ordem diferente das palavras',()=>{
 const result=scoreSearchMatch('joao silva',['Silva, João Pedro']);
 assert.equal(result.matched,true);assert.ok(result.score>=60);
 const typo=scoreSearchMatch('marai silva',['Maria da Silva']);
 assert.equal(typo.matched,true);
});
test('aceita termos parciais e pontua correspondências',()=>{
 assert.ok(scoreSearchMatch('mari',['Maria de Souza']).score>0);
 const rows=rankSearchRecords([{name:'Maria Souza'},{name:'Mariana Silva'},{name:'Carlos Lima'}],'maria souza',r=>[r.name]);
 assert.equal(rows[0].name,'Maria Souza');
 assert.equal(rows.some(r=>r.name==='Carlos Lima'),false);
});
test('estado sem resultados não fabrica correspondências',()=>{
 assert.deepEqual(rankSearchRecords([{name:'Carlos Lima'}],'zzzzzz',r=>[r.name]),[]);
});
