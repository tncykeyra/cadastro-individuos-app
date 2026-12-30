import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {enqueuePatrolEvent,getPendingPatrolEvents,acknowledgePatrolEvents,createPatrolEventId} from '../src/patrol-event-queue.js';import {syncPendingPatrolEvents,buildPatrolRoadEntry} from '../src/patrol-background-sync.js';
function storage(){const map=new Map();return{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)}}
function fakeClient(){
 const rows=new Map();
 return {rows,from(table){
  assert.equal(table,'patrol_road_entries');
  return {
   select: () => ({
    eq: (_key, session) => ({
     order: () => ({
      limit: async () => ({
       data: [...rows.values()].filter(row => row.session_id === session).sort((a,b) => b.recorded_at.localeCompare(a.recorded_at)).slice(0,1).map(row => ({street:row.street})),
       error: null
      })
     })
    })
   }),
   upsert:async(payload,opts)=>{assert.equal(opts.onConflict,'session_id,source_event_id');assert.equal(opts.ignoreDuplicates,true);const key=payload.session_id+'|'+payload.source_event_id;if(!rows.has(key))rows.set(key,payload);return{error:null}}
  };
 }};
}
const event={lat:-22.6,lng:-48.8,accuracy:5,timestamp:1798624800000,eventId:'gps-test-1',sessionId:'s1'};
test('ID de evento é estável e não contém coordenadas',()=>{assert.equal(createPatrolEventId(event),'gps-'+event.timestamp);assert.doesNotMatch(createPatrolEventId(event),/22\.6|48\.8/)});
test('fila local PWA persiste, deduplica e confirma somente IDs sincronizados',()=>{const s=storage();assert.equal(enqueuePatrolEvent(event,s),true);assert.equal(enqueuePatrolEvent(event,s),true);assert.equal(getPendingPatrolEvents(s).length,1);acknowledgePatrolEvents([event.eventId],s);assert.equal(getPendingPatrolEvents(s).length,0)});
test('fila nativa sobrevive à retomada simulada e sincroniza ao reabrir sem duplicar',async()=>{const client=fakeClient(),s=storage();let nativeQueue=[event],acked=[];const native={getPendingLocations:async()=>({locations:nativeQueue}),acknowledgePendingLocations:async({eventIds})=>{acked.push(...eventIds);nativeQueue=nativeQueue.filter(x=>!eventIds.includes(x.eventId))}};const fetcher=async()=>({ok:true,json:async()=>({address:{road:'Avenida Principal',suburb:'Centro'}})});const args={client,sessionId:'s1',userId:'u1',cityId:'c1',nativeBridge:native,storage:s,fetcher};const first=await syncPendingPatrolEvents(args);assert.deepEqual(first,{synced:1,failed:0});assert.equal(client.rows.size,1);assert.deepEqual(acked,[event.eventId]);const second=await syncPendingPatrolEvents(args);assert.equal(second.synced,0);assert.equal(client.rows.size,1)});
test('falha de rede mantém evento pendente para nova tentativa',async()=>{const client=fakeClient(),s=storage();const retryEvent={...event,eventId:'gps-retry',lat:-22.601,timestamp:event.timestamp+1000};enqueuePatrolEvent(retryEvent,s);const result=await syncPendingPatrolEvents({client,sessionId:'s1',userId:'u1',cityId:'c1',storage:s,fetcher:async()=>({ok:false,status:503})});assert.equal(result.failed,1);assert.equal(getPendingPatrolEvents(s).length,1)});
test('evento vira registro textual com ID e horário, sem coordenadas na tabela',()=>{const row=buildPatrolRoadEntry(event,{sessionId:'s',userId:'u',cityId:'c',street:'Avenida Principal',neighborhood:'Centro',reference:'Fórum'});assert.equal(row.source_event_id,event.eventId);assert.equal(row.recorded_at,new Date(event.timestamp).toISOString());assert.equal(row.reference,'Fórum');assert.equal('lat'in row,false);assert.equal('lng'in row,false);assert.equal('latitude'in row,false);assert.equal('longitude'in row,false);assert.equal(row.source_event_id,event.eventId);assert.doesNotMatch(row.source_event_id,/22\.6|48\.8/) });
test('serviço Android mantém fila durável em tela bloqueada, START_STICKY e remoção dos recentes',async()=>{const service=await readFile(new URL('../android-native/PatrolLocationService.java',import.meta.url),'utf8');const plugin=await readFile(new URL('../android-native/PatrolBackgroundPlugin.java',import.meta.url),'utf8');const workflow=await readFile(new URL('../.github/workflows/build-android.yml',import.meta.url),'utf8');assert.match(service,/return START_STICKY/);assert.match(service,/\.commit\(\)/);assert.match(service,/onTaskRemoved/);assert.match(service,/patrol_pending_locations/);assert.match(plugin,/acknowledgePendingLocations/);assert.match(plugin,/setRecording/);assert.match(workflow,/android:stopWithTask="false"/);});
test('migration adiciona chave idempotente sem coordenadas',async()=>{const sql=await readFile(new URL('../supabase/migrations/20261230150000_patrol_background_event_dedup.sql',import.meta.url),'utf8');assert.match(sql,/source_event_id/);assert.match(sql,/unique index/i);assert.doesNotMatch(sql,/latitude|longitude|reference_latitude|reference_longitude/i);assert.match(sql,/status in \('active','completed'\)/i)});

test('app removido dos recentes mantém eventos no serviço vivo até a retomada',async()=>{const client=fakeClient(),event2={...event,eventId:'gps-task-removed',timestamp:event.timestamp+3000};let serviceQueue=[event2];const service={getPendingLocations:async()=>({locations:serviceQueue}),acknowledgePendingLocations:async({eventIds})=>{serviceQueue=serviceQueue.filter(item=>!eventIds.includes(item.eventId))}};const fetcher=async()=>({ok:true,json:async()=>({address:{road:'Rua do Serviço',suburb:'Centro'}})});assert.equal((await service.getPendingLocations()).locations.length,1);const result=await syncPendingPatrolEvents({client,sessionId:'s2',userId:'u1',cityId:'c1',nativeBridge:service,fetcher});assert.equal(result.synced,1);assert.equal(serviceQueue.length,0);assert.equal(client.rows.size,1)});

test('eventos da sessão concluída sincronizam ao reabrir mesmo sem sessão ativa local',async()=>{const client=fakeClient(),completed={...event,eventId:'gps-completed-session',sessionId:'completed-session',timestamp:event.timestamp+5000};const native={getPendingLocations:async()=>({locations:[completed]}),acknowledgePendingLocations:async()=>{}};const fetcher=async()=>({ok:true,json:async()=>({address:{road:'Rua Concluída'}})});const result=await syncPendingPatrolEvents({client,userId:'u1',cityId:'c1',nativeBridge:native,fetcher});assert.equal(result.synced,1);assert.equal([...client.rows.values()][0].session_id,'completed-session')});

test('fila grava somente transições de rua e mantém a rua nova',async()=>{
 const client=fakeClient(),events=[{...event,lat:-22.70001,lng:-48.90001,eventId:'road-a',timestamp:event.timestamp},{...event,lat:-22.70002,lng:-48.90002,eventId:'road-a2',timestamp:event.timestamp+3000},{...event,lat:-22.70003,lng:-48.90003,eventId:'road-b',timestamp:event.timestamp+6000}];
 const roads=['Avenida Principal','Avenida Principal','Rua Nova'];let index=0;
 const native={getPendingLocations:async()=>({locations:events}),acknowledgePendingLocations:async()=>{}};
 const result=await syncPendingPatrolEvents({client,sessionId:'s1',userId:'u1',cityId:'c1',nativeBridge:native,fetcher:async()=>({ok:true,json:async()=>({address:{road:roads[index++]}})})});
 assert.equal(result.synced,3);assert.equal(client.rows.size,2);
 assert.deepEqual([...client.rows.values()].map(row=>row.street),['Avenida Principal','Rua Nova']);
});

test('ponto GPS com salto implausível não é geocodificado nem removido da fila',async()=>{
 const client=fakeClient(),first={...event,eventId:'gps-valid',timestamp:event.timestamp+900000,lat:-22.61321,lng:-48.81234,accuracy:5},jump={...event,eventId:'gps-jump',timestamp:event.timestamp+910000,lat:-22.91321,lng:-48.81234,accuracy:5};
 let acknowledged=[];let geocoded=0;
 const native={getPendingLocations:async()=>({locations:[first,jump]}),acknowledgePendingLocations:async({eventIds})=>{acknowledged=eventIds}};
 const result=await syncPendingPatrolEvents({client,sessionId:'s1',userId:'u1',cityId:'c1',nativeBridge:native,fetcher:async()=>{geocoded++;return{ok:true,json:async()=>({address:{road:'Avenida Principal'}})}}});
 assert.equal(result.synced,1);assert.equal(geocoded,1);assert.deepEqual(acknowledged,['gps-valid']);assert.equal(client.rows.size,1);
});
