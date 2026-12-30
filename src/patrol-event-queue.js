const DEFAULT_KEY='cadastro-patrol-event-queue-v1';
const MAX_EVENTS=20000;
function store(storage){return storage||globalThis.localStorage}
function read(storage,key=DEFAULT_KEY){try{const parsed=JSON.parse(store(storage)?.getItem(key)||'[]');return Array.isArray(parsed)?parsed:[]}catch{return []}}
function write(items,storage,key=DEFAULT_KEY){try{store(storage)?.setItem(key,JSON.stringify(items));return true}catch{return false}}
export function createPatrolEventId(event){return `gps-${Math.trunc(Number(event?.timestamp)||0)}-${Math.round(Number(event?.lat)*1e5)}-${Math.round(Number(event?.lng)*1e5)}`}
export function enqueuePatrolEvent(event,storage,key=DEFAULT_KEY){const lat=Number(event?.lat),lng=Number(event?.lng),timestamp=Math.trunc(Number(event?.timestamp)||0);if(!Number.isFinite(lat)||!Number.isFinite(lng)||!timestamp)return false;const eventId=String(event.eventId||createPatrolEventId({lat,lng,timestamp}));const queue=read(storage,key);if(queue.some(item=>item.eventId===eventId))return true;if(queue.length>=MAX_EVENTS)return false;queue.push({eventId,lat,lng,accuracy:Math.max(0,Number(event.accuracy)||0),timestamp});return write(queue,storage,key)}
export function getPendingPatrolEvents(storage,key=DEFAULT_KEY){return read(storage,key).sort((a,b)=>a.timestamp-b.timestamp)}
export function acknowledgePatrolEvents(eventIds,storage,key=DEFAULT_KEY){const ids=new Set((eventIds||[]).map(String));return write(read(storage,key).filter(item=>!ids.has(String(item.eventId))),storage,key)}

export function enqueueWebPatrolEvent(event,storage=null){return enqueuePatrolEvent(event,storage)}
