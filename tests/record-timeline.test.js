import test from 'node:test';
import assert from 'node:assert/strict';
import {buildRecordTimeline} from '../src/react/record-timeline.js';
test('monta e ordena eventos reais em ordem cronológica decrescente',()=>{
 const events=buildRecordTimeline({record:{created_at:'2024-01-01T10:00:00Z',updated_at:'2024-02-01T10:00:00Z'},photos:[{created_at:'2024-01-15T10:00:00Z'}],patrols:[{created_at:'2024-01-20T10:00:00Z',street_name:'Rua A'}]});
 assert.deepEqual(events.map(e=>e.type),['updated','patrol','photo','created']);
 assert.equal(events[1].detail,'Rua A');
});
test('não inventa eventos e apresenta estado vazio',()=>assert.deepEqual(buildRecordTimeline({record:{},photos:[],patrols:[]}),[]));
test('ignora datas inválidas',()=>assert.equal(buildRecordTimeline({record:{created_at:'data inválida'}}).length,0));
