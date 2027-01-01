import { createClient } from '@supabase/supabase-js';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { cacheRecords, getCachedRecords, getCachedRecordPages, cacheAppContext, getAppContext, syncPendingMutations, pendingMutationCount, enqueueMutation, getPendingMutations, enqueuePhoto, getPendingPhotos, updatePendingPhoto, pruneCachedRecordSnapshots } from './offline.js';
import packageJson from '../package.json';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import LegacyPageWorkspace from './react/LegacyPageWorkspace.jsx';
import { isUsefulSearch, normalizePlate, isValidPlate, dedupePhotoSources, formatPersonName, normalizeRecordPhotos } from './domain.js';
import { startPatrolLocation, stopPatrolLocation } from './patrol-location.js';
import { mountPatrolHistory, stopPatrolHistoryRecorder } from './patrol-history.js';
import { installAndroidTextInputSupport } from './android-input-compat.js';
import { readMenuPreference, saveMenuPreferences } from './menu-preferences.js';

import { isValidCpf, mergeFiliationIntoNotes } from './ocr-domain.js';
import { preserveRecordText } from './record-text.js';
import { parseNationwideWarrantCsv, findWarrantNameCandidates, findExistingWarrantRows, inferWarrantStateFromFilename } from './national-warrant-review.js';
import { parseWarrantCsv, normalizeWarrantProcessNumber, normalizeWarrantName, isSpecificWarrantNumber, extractWarrantSuggestions, extractWarrantPersonSuggestions, formatWarrantOcrProgress, resolveWarrantBatchValues } from './warrants.js';


import { renderSidebar } from './react/Sidebar.jsx';
import IdentitySuggestionAlert from './react/IdentitySuggestionAlert.jsx';
import './react/ui-system.css';
import './react/city-dashboard.css';
import './react/desktop-typography.css';
import { mountToastViewport } from './react/ui/ToastViewport.jsx';
import { markupToReactNodes } from './react/markup-to-react.jsx';

let liveMapCleanup=null;
let ocrEnginePromise;
let fiscalizationModulePromise=null;
let fiscalizationActionsWired=false;
let vehicleInterestModulePromise=null;
const loadFiscalizationModule=()=>fiscalizationModulePromise||(fiscalizationModulePromise=import('./fiscalization.js'));
const loadOperationalProductivityModule=()=>import('./operational-productivity.css').then(()=>import('./operational-productivity.js'));
const loadVehicleInterestModule=()=>vehicleInterestModulePromise||(vehicleInterestModulePromise=import('./vehicle-interest.js'));
let intelligentToolsPromise=null,systemTestsPanelPromise=null,vehiclesWorkspacePromise=null,nativeUpdaterPromise=null,globalSearchPromise=null,globalSearchComponent=null;
const loadIntelligentTools=()=>intelligentToolsPromise||(intelligentToolsPromise=import('./intelligent-tools.js').catch(error=>{intelligentToolsPromise=null;throw error}));
const loadSystemTestsPanel=()=>systemTestsPanelPromise||(systemTestsPanelPromise=import('./system-tests-panel.js').catch(error=>{systemTestsPanelPromise=null;throw error}));
const loadVehiclesWorkspaceModule=()=>vehiclesWorkspacePromise||(vehiclesWorkspacePromise=import('./react/VehiclesWorkspace.jsx').catch(error=>{vehiclesWorkspacePromise=null;throw error}));
const loadNativeUpdater=()=>nativeUpdaterPromise||(nativeUpdaterPromise=import('./native-updater.js').catch(error=>{nativeUpdaterPromise=null;throw error}));
const loadGlobalSearchModule=()=>globalSearchPromise||(globalSearchPromise=import('./react/GlobalSearch.jsx').then(module=>{globalSearchComponent=module.default;return module}).catch(error=>{globalSearchPromise=null;throw error}));
async function processOcrFiles(...args){
  if(!ocrEnginePromise)ocrEnginePromise=import('./ocr-engine.js').catch(error=>{ocrEnginePromise=null;throw error});
  const engine=await ocrEnginePromise;
  return engine.processOcrFiles(...args)
}

const APP_VERSION=String(packageJson.version||'0.0').replace(/\.0$/,'');
// Distintivo policial vetorial baseado na imagem fornecida pelo usuário.
// Release 2.54.5: corrigir as validações do distintivo SVG SENATRAN.
const config={url:import.meta.env.VITE_SUPABASE_URL,key:import.meta.env.VITE_SUPABASE_ANON_KEY};
if(Capacitor.isNativePlatform()) installAndroidTextInputSupport();
const ExternalAppLauncher=registerPlugin('ExternalAppLauncher');
const appIconUrl=import.meta.env.BASE_URL+'icon.svg?v=10';
const $=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
if(!document.querySelector('[data-operator-ui-css]')){const styleLink=document.createElement('link');styleLink.rel='stylesheet';styleLink.href=import.meta.env.BASE_URL+'operator-tour.css?v=5';styleLink.dataset.operatorUiCss='';document.head.append(styleLink)}
const state={client:null,session:null,profile:null,cities:[],activeCityId:null,cityRole:null,cityContextReady:false,cityAccessError:'',page:'dashboard',selected:null,query:'',searchInput:'',people:[],vehicles:[],profiles:[],revisions:[],loading:false,searchTimer:null,searchRequest:0,lastSearchKey:'',searchLoading:false,install:null,passwordSetup:false,smartInitialKind:'person',smartExactMatch:false,smartMatchesCount:0,teamTab:'google',teamPage:'authorize',teamCreatedUser:null,editingAuthorizedEmail:null,pendingIdentityCount:null,masterActivityPendingCount:null,masterActivityRefreshTimer:null,identitySuggestionPopupSeenIds:new Set(),pendingWarrantReviewCount:null,pendingWarrantDuplicateCount:0,pendingVehiclePlateCount:null,warrantTab:'list',revisionOffset:0,revisionTotal:0,revisionFilters:{entity:'all',action:'all',actor:'all',from:'',to:''},historyProfiles:[],historyPeople:[],historyVehicles:[],letter:'all',listPage:0,listPageSize:30,listTotal:0,serverPaged:false,routeStack:[],modalHistory:false,drawerHistory:false,ignoreNavigationPop:false,closingModalFromBack:false,warrantPdfPickerActive:false,warrantPdfPickerTimer:null ,warrantQuery:'',warrantCrosscheckReview:null,warrantCrosscheckCancelled:false,warrantAttachContext:null};


const uiIcon=(name)=>{const paths={search:'<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5"/><path d="M4 17v4h16v-4"/>',add:'<path d="M12 5v14M5 12h14"/>',camera:'<path d="M4 7h3l1.5-2h7L17 7h3v12H4z"/><circle cx="12" cy="13" r="3.5"/>',user:'<circle cx="12" cy="8" r="3.5"/><path d="M4.5 21v-1.5a7.5 7.5 0 0 1 15 0V21"/>',car:'<path d="m4 11 1.8-4.5A2.5 2.5 0 0 1 8.1 5h7.8a2.5 2.5 0 0 1 2.3 1.5L20 11"/><path d="M3 11h18v7H3zM6 18v2m12-2v2M6 14h.01M18 14h.01"/>',scale:'<path d="M12 3v18M5 6h14M7 6l-4 8h8L7 6Zm10 0-4 8h8l-4-8ZM8 21h8"/>',file:'<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v5h4M10 13h5m-5 4h5"/>',arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',back:'<path d="m14 5-7 7 7 7M7 12h14"/>',refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.5-3"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',moon:'<path d="M20.2 15.4A8.2 8.2 0 0 1 8.6 3.8 8.5 8.5 0 1 0 20.2 15.4Z"/>',dashboard:'<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>',traffic:'<path d="M12 3 4 21h16L12 3Z"/><path d="M10 9h4m-6 5h8m-10 5h12"/>',users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-1.5A5.5 5.5 0 0 1 8.5 13h1A5.5 5.5 0 0 1 15 18.5V20"/><path d="M16 5.5a3 3 0 0 1 0 5.8m2 2a4.5 4.5 0 0 1 3 4.2V20"/>',history:'<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5m4-1v5l3 2"/>',sparkles:'<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 14 1.1 2.9L23 18l-2.9 1.1L19 22l-1.1-2.9L15 18l2.9-1.1L19 14ZM5 2l.8 2.2L8 5l-2.2.8L5 8l-.8-2.2L2 5l2.2-.8L5 2Z"/>',searchCheck:'<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5m-12-9 1.5 1.5 3-3"/>',wrench:'<path d="M14.7 6.3a5 5 0 0 0-6.4 6.4L3 18l3 3 5.3-5.3a5 5 0 0 0 6.4-6.4L14 13l-3-3 3.7-3.7Z"/>',map:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',cityMap:'<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z"/><path d="M9 3v15m6-12v15"/><path d="m11 9 2 2-2 2"/>',alert:'<path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5m0 3h.01"/>','senatran':'<path class="senatran-shield-frame" d="M12 1.1 21.5 4.1v7.1c0 5.8-3.8 10.1-9.5 11.7-5.7-1.6-9.5-5.9-9.5-11.7V4.1L12 1.1Z"/><path class="senatran-shield-field" d="M12 3.1 19.5 5.5v5.8c0 4.8-3.1 8.5-7.5 9.9-4.4-1.4-7.5-5.1-7.5-9.9V5.5L12 3.1Z"/><path class="senatran-uniform" d="M4.8 16.3c1.4-2.1 3.4-3.1 5.2-3.5h4c1.8.4 3.8 1.4 5.2 3.5l-1.1 2.2c-1.7 1.4-3.7 2.3-6.1 2.9-2.4-.6-4.4-1.5-6.1-2.9l-1.1-2.2Z"/><path class="senatran-neck" d="M10.2 12.1h3.6v2.1c-.5.8-1.1 1.2-1.8 1.2s-1.3-.4-1.8-1.2v-2.1Z"/><path class="senatran-face" d="M8.1 8.4c0-2.4 1.6-3.9 3.9-3.9s3.9 1.5 3.9 3.9v2.2c0 2.1-1.7 3.8-3.9 3.8s-3.9-1.7-3.9-3.8V8.4Z"/><path class="senatran-cap" d="M6.7 8.1c.1-3.1 2.2-5.1 5.3-5.1s5.2 2 5.3 5.1l-1.3 1.1H8L6.7 8.1Z"/><path class="senatran-cap-brim" d="M6.1 8.2c1.8-.8 3.8-1.2 5.9-1.2s4.1.4 5.9 1.2l-.6 1.2H6.7l-.6-1.2Z"/><path class="senatran-badge" d="M15.4 16.1h1.8v2.4h-1.8z"/>'};const iconName=Object.hasOwn(paths,name)?name:'file';return '<svg class="app-icon app-icon-'+iconName+'" data-icon="'+iconName+'" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+paths[iconName]+'</g></svg>'};

const SENATRAN_MENU_ITEM=['senatran','Fiscalização SENATRAN','SISTEMAS INTEGRADOS'];
const icon={dashboard:uiIcon('dashboard'),people:uiIcon('user'),vehicles:uiIcon('car'),bnmp:uiIcon('searchCheck'),warrants:uiIcon('scale'),vehicleInterest:uiIcon('car'),fiscalization:uiIcon('traffic'),senatran:uiIcon('senatran'),team:uiIcon('users'),history:uiIcon('history'),patrolHistory:uiIcon('history'),smart:uiIcon('sparkles'),review:uiIcon('searchCheck'),maintenance:uiIcon('wrench'),cities:uiIcon('map'),patrolMap:uiIcon('map'),lencoisMaps:uiIcon('cityMap')};
const FISCALIZATION_CITY_ID='10000000-0000-4000-8000-000000000001';
const LENCOIS_MAPS_URL='https://lencoispaulista.siscam.com.br/arquivo?Id=73721';
const canUseFiscalization=()=>state.activeCityId===FISCALIZATION_CITY_ID;
const canUseLencoisMaps=()=>{const city=state.cities.find(item=>item.id===state.activeCityId);const cityName=String(city?.name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLocaleLowerCase('pt-BR');return cityName==='lencois paulista'};
const shareIcon=()=>'<svg class="share-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.7 6.8-4.1M8.6 13.3l6.8 4.1"/></svg>';
const label={dashboard:'Painel da cidade',people:'Indivíduos',vehicles:'Veículos',bnmp:'Pesquisa BNMP',warrants:'Mandados',vehicleInterest:'Veículos de interesse',fiscalization:'Fiscalização',productivity:'Produtividade Operacional',team:'Usuários',history:'Histórico',smart:'Cadastro Inteligente',maintenance:'Manutenção Inteligente',cities:'Cidades e acessos',patrolMap:'Mapa',patrolHistory:'Histórico de patrulhamento',lencoisMaps:'Mapas de Lençóis Pta'};
let identityAlertRoot=null,identityAlertHost=null;
let recordDialogReactRoot=null;
function renderRecordDialog(markup){
  const dialog=$('#recordDialog');
  // O mesmo <dialog> pode hospedar a ficha React do indivíduo. Desmonta essa
  // raiz antes de montar um formulário legado no mesmo contêiner.
  if(personDetailPopupRoot){personDetailPopupRoot.unmount();personDetailPopupRoot=null}
  if(recordDialogReactRoot){recordDialogReactRoot.unmount();recordDialogReactRoot=null}
  recordDialogReactRoot=createRoot(dialog);
  flushSync(()=>recordDialogReactRoot.render(React.createElement(React.Fragment,null,...markupToReactNodes(markup))));
  if(!dialog.dataset.reactCloseHandler){
    dialog.addEventListener('close',()=>{
      if(recordDialogReactRoot){recordDialogReactRoot.unmount();recordDialogReactRoot=null}
    });
    dialog.dataset.reactCloseHandler='true';
  }
}
const photoUrls=new Map(),photoUrlExpiresAt=new Map(),photoCachedKeys=new Set(),photoBlobInflight=new Map(),legacyCardThumbnailUrls=new Set();const recordMemoryCache=new Map(),alphabetPagePrefetches=new Map(),cityPhotoPrefetchProgress=new Map();let photoDbPromise=null,photoCachePrunePromise=null,photoCachePersistRequested=false;const PHOTO_CACHE_MAX_ITEMS=10000,PHOTO_CACHE_MAX_BYTES=512*1024*1024;let warrantImportPreview=null;const MAX_WARRANT_PDF_BATCH=50,MAX_WARRANT_PDF_FILE_BYTES=20*1024*1024,MAX_WARRANT_PDF_BATCH_BYTES=40*1024*1024;let warrantPdfBatch=[];let warrantPdfBatchSaving=false;let warrantPdfBatchReading=false;const warrantQueueDbName='cadastro-criminal-warrant-queue-v1';let warrantQueueDbPromise=null;const warrantQueueSaveTimers=new Map();
const msg=e=>e?.message||'Não foi possível concluir. Tente novamente.';
function toast(text){const message=String(text??'');let classic=false;try{classic=localStorage.getItem('cadastro-criminal-toast-mode-v1')==='classic'}catch{}if(classic){const el=$('#toast');if(el){el.textContent=message;el.classList.add('show');clearTimeout(el._classicToastTimer);el._classicToastTimer=setTimeout(()=>el.classList.remove('show'),2600)}return}window.dispatchEvent(new CustomEvent('app:toast',{detail:{message}}))}
const BNMP_PORTAL_URL='https://portalbnmp.cnj.jus.br/#/pesquisa-peca';
const SENATRAN_PACKAGE='br.gov.serpro.denatran.fiscalizacaodenatran';
async function openSenatranApp(){
  if(Capacitor.isNativePlatform()){
    try{
      const result=await ExternalAppLauncher.openSenatran();
      if(!result?.launched)toast('Não foi possível abrir o aplicativo Fiscalização SENATRAN. Verifique se ele está instalado.');
    }catch(error){toast('Falha ao abrir o Fiscalização SENATRAN: '+msg(error))}
    return;
  }
  if(/Android/i.test(navigator.userAgent)){
    // Intent explícito pelo pacote: se instalado, abre o app oficial; sem fallback,
    // evita enviar o operador à Play Store quando o PWA está em primeiro plano.
    const intentUrl='intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package='+SENATRAN_PACKAGE+';end';
    window.location.href=intentUrl;
    return;
  }
  toast('A abertura direta do Fiscalização SENATRAN está disponível em dispositivos Android.');
}
mountToastViewport($('#toast'));
async function syncOfflinePhotos(){
 const userId=state.session?.user?.id;if(!userId||!navigator.onLine)return{synced:0,failed:0};
 const queue=await getPendingPhotos(userId);let synced=0,failed=0;
 for(const item of queue){
  if(!navigator.onLine)break;
  if(Number(item.next_attempt_at||0)>Date.now())continue;
  const ok=await uploadPhotoToDrive(item.entity,item.record_id,item.file,item.force_cover,item.never_cover);
  if(ok){await updatePendingPhoto(item.id,{status:'done',synced_at:Date.now(),last_error:null});synced++}
  else{const attempts=Number(item.attempts||0)+1;await updatePendingPhoto(item.id,{attempts,status:'pending',next_attempt_at:Date.now()+Math.min(300000,2000*(2**Math.min(attempts,8))),last_error:'Falha no envio da fotografia'});failed++}
 }
 return{synced,failed};
}
async function syncOfflineWork(){
 const userId=state.session?.user?.id;if(!userId||!state.client||!navigator.onLine)return;
 const records=await syncPendingMutations(state.client,{userId});
 const photos=await syncOfflinePhotos();
 updateOfflineStatus();
 if((records.synced||photos.synced)&&['people','vehicles'].includes(state.page))await loadPage();
 if(records.synced||photos.synced)toast((records.synced+photos.synced)+' operação(ões) offline sincronizada(s).');
 return{records,photos};
}
function getConnectionStatusRow(){return null}
function updatePhotoOfflineReadiness(){return}
function updateOfflineStatus(){
 const online=navigator.onLine;
 document.querySelectorAll('.connection-status-dot').forEach(dot=>{
  dot.classList.toggle('is-online',online);
  dot.classList.toggle('is-offline',!online);
  dot.title=online?'Conectado à internet':'Sem conexão com a internet';
  dot.setAttribute('aria-label',dot.title);
 });
 const status=document.querySelector('#offlineStatus');
 if(status)status.remove();
}
const cardDensityStorageKey='cadastro-criminal-card-density-v1';
function setCardDensity(value){
  const density=value==='compact'?'compact':'large';
  try{localStorage.setItem(cardDensityStorageKey,density)}catch{}
  document.querySelectorAll('.people-react-shell,.vehicles-react-shell').forEach(shell=>{
    shell.dataset.cardDensity=density;
    shell.querySelectorAll('button[data-card-density]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.cardDensity===density)));
  });
}
document.addEventListener('click',event=>{
  const option=event.target.closest('button[data-card-density]');
  if(option)setCardDensity(option.dataset.cardDensity);
});
const appearanceStorageKey='cadastro-criminal-appearance-v1';
function setAppearance(theme){
  const selected=theme==='dark'?'dark':'light';
  document.documentElement.dataset.theme=selected;
  try{localStorage.setItem(appearanceStorageKey,selected)}catch{}
  const button=$('#themeToggle'),dark=selected==='dark';
  if(button){
    button.innerHTML=uiIcon(dark?'sun':'moon');
    button.setAttribute('aria-label',dark?'Ativar modo claro':'Ativar modo escuro');
    button.title=dark?'Ativar modo claro':'Ativar modo escuro';
    button.setAttribute('aria-pressed',String(dark));
  }
  const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=dark?'#20272b':'#50595e';
}
setAppearance((()=>{try{return localStorage.getItem(appearanceStorageKey)||'light'}catch{return'light'}})());
const themeToggleButton=$('#themeToggle');
if(themeToggleButton)themeToggleButton.onclick=event=>{
  event.preventDefault();
  setAppearance(document.documentElement.dataset.theme==='dark'?'light':'dark');
};
function isMasterAdmin(){return state.profile?.role==='master'||(Array.isArray(state.cities)&&state.cities.some(city=>city?.role==='master'))}
function syncPatrolLocation(){if(state.session?.user?.id&&state.cityContextReady&&!state.cityAccessError&&state.activeCityId)void startPatrolLocation();else void stopPatrolLocation()}
function isAdmin(){return state.cityContextReady?['admin','master'].includes(state.cityRole):state.profile?.role==='admin'}
function canManageWarrantIntake(){return !isReadOnlyViewer()&&(['operator','admin','master'].includes(state.cityRole)||['operator','admin'].includes(state.profile?.role)||isAdmin())}
function isReadOnlyViewer(){return state.profile?.role==='viewer'||state.cityRole==='viewer'}
async function loadCityContext(){
  state.cities=[];state.activeCityId=null;state.cityRole=null;state.cityContextReady=false;state.cityAccessError='';
  try{
    const {data,error}=await state.client.rpc('list_my_cities');
    if(error)throw error;
    state.cityContextReady=true;state.cities=data||[];
    if(!state.cities.length){state.cityAccessError='Sua conta ainda não foi vinculada a uma cidade.';syncPatrolLocation();return}
    let active=state.cities.find(city=>city.active);
    if(!active){
      active=state.cities[0];
      const changed=await state.client.rpc('set_active_city',{p_city_id:active.id});
      if(changed.error)throw changed.error;
    }
    state.activeCityId=active.id;state.cityRole=active.role;syncPatrolLocation();updatePhotoOfflineReadiness();updateOfflineDataReadiness();void refreshOfflineNetworkStatus();scheduleCityOfflineSnapshotSync();scheduleCityPhotoPrefetch();
  }catch(error){
    // Fail closed: a failed city lookup must never grant fallback/global access.
    state.cityContextReady=true;state.cityRole=null;state.activeCityId=null;state.cities=[];
    state.cityAccessError='Não foi possível validar a cidade atribuída. Tente novamente ou procure o administrador master.';syncPatrolLocation();
  }
}
function nav(){
  const versionNode=$('.drawer-version');if(versionNode)versionNode.textContent='Versão '+APP_VERSION;
  const viewer=state.profile?.role==='viewer'||state.cityRole==='viewer';const allowed=!!state.session&&['operator','admin','master','viewer'].includes(state.profile?.role)&&!(state.cityContextReady&&!state.cities.length);document.body.classList.toggle('readonly-viewer',viewer);
  const admin=isAdmin(),master=isMasterAdmin();
  const defaultSideItems=allowed?(viewer?[['dashboard','Painel da cidade'],['people','Indivíduos'],['vehicles','Veículos'],['patrolMap','Mapa']]:[['dashboard','Painel da cidade'],['people','Indivíduos'],['vehicles','Veículos'],['warrants','Mandados'],['bnmp','Pesquisa BNMP'],['vehicleInterest','Veículos de interesse'],...(canUseFiscalization()?[['fiscalization','Fiscalização'],['productivity','Produtividade Operacional']]:[]),['smart','Cadastro Inteligente'],...(admin?[['maintenance','Manutenção Inteligente'],['history','Histórico']]:[]),...(admin?[['team','Usuários']]:[]),...(master?[['cities','Cidades e acessos']]:[]),['patrolMap','Mapa'],['patrolHistory','Histórico de patrulhamento']]):[];if(allowed)defaultSideItems.push(SENATRAN_MENU_ITEM);if(allowed&&canUseLencoisMaps())defaultSideItems.push(['lencoisMaps','Mapas de Lençóis Pta','SISTEMAS INTEGRADOS']);
  const availableBottomItems=allowed?(viewer?[['people','Indivíduos'],['vehicles','Veículos'],['patrolMap','Mapa']]:[['dashboard','Painel da cidade'],['people','Indivíduos'],['vehicles','Veículos'],['warrants','Mandados'],['bnmp','Pesquisa BNMP'],['vehicleInterest','Veículos de interesse'],...(canUseFiscalization()?[['fiscalization','Fiscalização'],['productivity','Produtividade Operacional']]:[]),['smart','Cadastro Inteligente'],...(admin?[['maintenance','Manutenção Inteligente'],['history','Histórico'],['team','Usuários']]:[]),...(master?[['cities','Cidades e acessos']]:[]),['patrolMap','Mapa'],['patrolHistory','Histórico de patrulhamento']]):[];if(allowed)availableBottomItems.push(SENATRAN_MENU_ITEM);if(allowed&&canUseLencoisMaps())availableBottomItems.push(['lencoisMaps','Mapas de Lençóis Pta','SISTEMAS INTEGRADOS']);
  const menuUserId=String(state.session?.user?.id||'anonymous');
  const bottomPreferenceKey='cadastro-bottom-menu-v1:'+menuUserId;
  const sidePreferenceKey='cadastro-side-menu-v1:'+menuUserId;
  let savedBottomItems=[],savedSideItems=[];
  try{savedBottomItems=JSON.parse(localStorage.getItem(bottomPreferenceKey)||'[]')}catch{}
  try{savedSideItems=JSON.parse(localStorage.getItem(sidePreferenceKey)||'[]')}catch{}
  const lencoisMapsPlacementMigrationKey='cadastro-menu-lencois-maps-placement-v1:'+menuUserId;
  let lencoisMapsPlacementMigrated=false;try{lencoisMapsPlacementMigrated=localStorage.getItem(lencoisMapsPlacementMigrationKey)==='true'}catch{lencoisMapsPlacementMigrated=true}
  if(canUseLencoisMaps()&&!lencoisMapsPlacementMigrated){
    if(Array.isArray(savedSideItems)&&savedSideItems.length&&!savedSideItems.includes('lencoisMaps')){savedSideItems.push('lencoisMaps');try{localStorage.setItem(sidePreferenceKey,JSON.stringify(savedSideItems))}catch{}}
    try{localStorage.setItem(lencoisMapsPlacementMigrationKey,'true')}catch{}
  }
  const senatranPlacementMigrationKey='cadastro-menu-senatran-placement-v1:'+menuUserId;
  let senatranPlacementMigrated=false;try{senatranPlacementMigrated=localStorage.getItem(senatranPlacementMigrationKey)==='true'}catch{senatranPlacementMigrated=true}
  if(!senatranPlacementMigrated){
    if(Array.isArray(savedSideItems)&&savedSideItems.length&&!savedSideItems.includes('senatran')&&!(Array.isArray(savedBottomItems)&&savedBottomItems.includes('senatran'))){savedSideItems.push('senatran');try{localStorage.setItem(sidePreferenceKey,JSON.stringify(savedSideItems))}catch{}}
    try{localStorage.setItem(senatranPlacementMigrationKey,'true')}catch{}
  }
  const patrolHistoryPlacementMigrationKey='cadastro-menu-patrol-history-placement-v1:'+menuUserId;
  let patrolHistoryPlacementMigrated=false;
  try{patrolHistoryPlacementMigrated=localStorage.getItem(patrolHistoryPlacementMigrationKey)==='true'}catch{patrolHistoryPlacementMigrated=true}
  if(!patrolHistoryPlacementMigrated){
    if(Array.isArray(savedSideItems)&&savedSideItems.length&&!savedSideItems.includes('patrolHistory')){savedSideItems.push('patrolHistory');try{localStorage.setItem(sidePreferenceKey,JSON.stringify(savedSideItems))}catch{}}
    if(Array.isArray(savedBottomItems)&&savedBottomItems.length&&!savedBottomItems.includes('patrolHistory')){savedBottomItems.push('patrolHistory');try{localStorage.setItem(bottomPreferenceKey,JSON.stringify(savedBottomItems))}catch{}}
    try{localStorage.setItem(patrolHistoryPlacementMigrationKey,'true')}catch{}
  }
  const validBottomIds=new Set(availableBottomItems.map(([id])=>id));
  const validSideIds=new Set(defaultSideItems.map(([id])=>id));
  const selectedBottomIds=Array.isArray(savedBottomItems)?[...new Set(savedBottomItems.filter(id=>validBottomIds.has(id)))]:[];
  const selectedSideIds=Array.isArray(savedSideItems)?[...new Set(savedSideItems.filter(id=>validSideIds.has(id)))]:[];
  const defaultBottomIds=viewer?['people','vehicles','patrolMap']:['people','vehicles','warrants','patrolMap'];
  const bottomIds=selectedBottomIds.length?selectedBottomIds:defaultBottomIds.filter(id=>validBottomIds.has(id));
  const sideIds=selectedSideIds.length?selectedSideIds:defaultSideItems.map(([id])=>id);
  const bottomItems=bottomIds.map(id=>availableBottomItems.find(([itemId])=>itemId===id)).filter(Boolean);
  const sideItems=sideIds.map(id=>defaultSideItems.find(([itemId])=>itemId===id)).filter(Boolean);
  $('#bottomNav').hidden=!allowed;$('#sideNav').hidden=!allowed;$('#menuToggle').hidden=!allowed;$('#drawer').hidden=!allowed;if(!allowed){state.drawerHistory=false;$('#drawer').classList.remove('open')}
  document.body.classList.toggle('auth-mode',!allowed);
  const masterActivityAlert=$('#masterActivityAlert'),hasMasterActivity=master&&Number(state.masterActivityPendingCount)>0;
  if(masterActivityAlert){
    masterActivityAlert.hidden=!hasMasterActivity;
    const alertText=Number(state.masterActivityPendingCount)===1?'Há 1 atividade aguardando revisão':'Há atividades aguardando revisão';
    masterActivityAlert.setAttribute('aria-label',alertText);
    masterActivityAlert.title=alertText;
    masterActivityAlert.textContent=hasMasterActivity?(Number(state.masterActivityPendingCount)>99?'99+':String(Number(state.masterActivityPendingCount))):'';
    masterActivityAlert.setAttribute('aria-label',hasMasterActivity?alertText:'');
  }
  const menuToggle=$('#menuToggle');
  if(menuToggle)menuToggle.setAttribute('aria-label',hasMasterActivity?'Abrir menu. Há atividades aguardando revisão.':'Abrir menu');
  const getNavItems=(items,sidebar=false)=>items.map(([id,name,section])=>{const alertCount=!sidebar?0:id==='people'&&admin?Number(state.pendingIdentityCount)||0:id==='warrants'&&admin?Number(state.pendingWarrantReviewCount)||0:id==='vehicles'&&admin?Number(state.pendingVehiclePlateCount)||0:id==='team'&&master?Number(state.masterActivityPendingCount)||0:0;const alertLabel=id==='team'?'Atividades pendentes para revisão do administrador master':id==='people'?'Sugestões de nome ou CPF pendentes':id==='vehicles'?'Sugestões de placa pendentes':'Revisões de mandados pendentes';const iconHtml=icon[id]||uiIcon('file');return {id,name,section:section||'',iconHtml,showAlert:alertCount>0,alertCount,alertLabel}});
  const renderItems=(items)=>getNavItems(items).map(({id,name,iconHtml})=>{const displayName=id==='senatran'?'SENATRAN':id==='productivity'?'Produtividade':name;const external=id==='senatran'?' data-open-senatran="true"':id==='lencoisMaps'?' data-open-lencois-maps="true"':'';return '<button class="nav-item '+(state.page===id?'active':'')+'" data-page="'+id+'"'+external+'><span class="nav-icon">'+iconHtml+'</span><span>'+displayName+'</span></button>'}).join('');
  const activeCity=state.cities.find(city=>city.id===state.activeCityId);renderSidebar($('#sideNav'),{items:getNavItems(sideItems,true),page:state.page,cities:allowed?state.cities:[],activeCityId:state.activeCityId,activeCityName:activeCity?.name||'',showTour:allowed,showCustomize:allowed&&!viewer,onCityChange:changeActiveCity});
  $('#bottomNav').innerHTML=renderItems(bottomItems);
  $('#pageTitle').textContent=state.selected?(state.page==='people'?'Detalhes do indivíduo':state.page==='vehicles'?'Detalhes do veículo':label[state.page]||'Mandados'):label[state.page]||'Indivíduos';
  $('#signOut').hidden=!state.session;$('#drawerAccount').textContent=state.profile?.email||'';
  syncGlobalSearch();
}

document.addEventListener('click',event=>{
  const button=event.target.closest('#bottomMenuSettingsButton');if(!button)return;
  const viewer=state.profile?.role==='viewer'||state.cityRole==='viewer';if(viewer)return;
  const allowed=state.cityContextReady&&state.activeCityId;if(!allowed)return;
  const admin=isAdmin(),master=isMasterAdmin();
  const options=[['dashboard','Painel da cidade'],['people','Indivíduos'],['vehicles','Veículos'],['warrants','Mandados'],['bnmp','Pesquisa BNMP'],['vehicleInterest','Veículos de interesse'],...(canUseFiscalization()?[['fiscalization','Fiscalização'],['productivity','Produtividade Operacional']]:[]),['smart','Cadastro Inteligente'],...(admin?[['maintenance','Manutenção Inteligente'],['history','Histórico'],['team','Usuários']]:[]),...(master?[['cities','Cidades e acessos']]:[]),['patrolMap','Mapa'],['patrolHistory','Histórico de patrulhamento'],SENATRAN_MENU_ITEM,...(canUseLencoisMaps()?[['lencoisMaps','Mapas de Lençóis Pta','SISTEMAS INTEGRADOS']]:[])];
  const userId=String(state.session?.user?.id||'anonymous');
  const bottomKey='cadastro-bottom-menu-v1:'+userId,sideKey='cadastro-side-menu-v1:'+userId;
  const valid=new Set(options.map(([id])=>id));
  const read=(key)=>readMenuPreference(localStorage,key,valid,[]);
  let side=read(sideKey),bottom=read(bottomKey);
  if(!side.length)side=options.map(([id])=>id);
  if(!bottom.length)bottom=['people','vehicles','warrants','patrolMap'].filter(id=>valid.has(id));
  let feedback='';
  const titleById=new Map(options);
  const escapeHtml=(value)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const renderRow=(id,origin)=>{
    const name=escapeHtml(titleById.get(id)||id),target=origin==='side'?'bottom':'side',section=id==='senatran'?'<small class="menu-customizer-category">SISTEMAS INTEGRADOS</small>':'';
    const targetLabel=target==='bottom'?'Adicionar ao rodapé':'Adicionar ao menu lateral';
    return '<li class="menu-customizer-item" draggable="true" data-menu-item="'+id+'" data-menu-origin="'+origin+'"><span class="menu-customizer-grip" data-menu-drag-handle role="button" tabindex="0" aria-label="Arrastar '+name+'" title="Arraste para reorganizar">⠿</span><span class="menu-customizer-name">'+name+section+'</span><button class="menu-customizer-add" type="button" data-menu-add="'+target+'" data-menu-id="'+id+'" title="'+targetLabel+'" aria-label="'+targetLabel+': '+name+'">+</button><button class="menu-customizer-remove" type="button" data-menu-remove="'+origin+'" data-menu-id="'+id+'" title="Remover do menu" aria-label="Remover '+name+' do menu">×</button><span class="menu-customizer-reorder"><button type="button" data-menu-move="up" data-menu-origin-list="'+origin+'" data-menu-id="'+id+'" aria-label="Mover '+name+' para cima" title="Mover para cima">↑</button><button type="button" data-menu-move="down" data-menu-origin-list="'+origin+'" data-menu-id="'+id+'" aria-label="Mover '+name+' para baixo" title="Mover para baixo">↓</button></span></li>';
  };
  const renderAvailable=(id)=>{
    const name=escapeHtml(titleById.get(id)||id),section=id==='senatran'?'<small class="menu-customizer-category">SISTEMAS INTEGRADOS</small>':'';
    return '<li class="menu-customizer-item menu-customizer-available" draggable="true" data-menu-item="'+id+'" data-menu-origin="available"><span class="menu-customizer-grip" data-menu-drag-handle role="button" tabindex="0" aria-label="Arrastar '+name+'" title="Arraste para organizar">⠿</span><span class="menu-customizer-name">'+name+section+'</span><button class="menu-customizer-add" type="button" data-menu-add="side" data-menu-id="'+id+'" title="Adicionar ao menu lateral" aria-label="Adicionar '+name+' ao menu lateral">Lateral +</button><button class="menu-customizer-add" type="button" data-menu-add="bottom" data-menu-id="'+id+'" title="Adicionar ao rodapé" aria-label="Adicionar '+name+' ao rodapé">Rodapé +</button></li>';
  };
  const renderEditor=()=>{
    const available=options.map(([id])=>id).filter(id=>!side.includes(id)&&!bottom.includes(id));
    const markup='<div class="dialog-inner menu-customizer"><div class="dialog-head"><div><p class="eyebrow">PERSONALIZAÇÃO</p><h2>Organizar menus</h2></div><button class="close" type="button" data-close aria-label="Fechar">×</button></div><p class="muted">No celular, use as setas ou arraste pelo ícone ⠿. No computador, arraste os serviços. As escolhas ficam salvas neste dispositivo e nesta conta.</p><div class="menu-customizer-toolbar"><button class="button secondary small" type="button" data-menu-reset>Restaurar ordem padrão</button><span class="muted">Painel da cidade é o primeiro item da organização padrão.</span></div><div class="menu-customizer-grid"><section class="menu-customizer-panel"><div class="menu-customizer-heading"><h3>Menu lateral</h3><span>'+side.length+' serviço(s)</span></div><ol class="menu-customizer-list" data-menu-list="side">'+side.map(id=>renderRow(id,'side')).join('')+'</ol><p class="menu-customizer-empty" '+(side.length?'hidden':'')+'>Arraste um serviço para cá ou adicione pela lista disponível.</p></section><section class="menu-customizer-panel"><div class="menu-customizer-heading"><h3>Menu do rodapé</h3><span>'+bottom.length+'/6 atalhos</span></div><ol class="menu-customizer-list" data-menu-list="bottom">'+bottom.map(id=>renderRow(id,'bottom')).join('')+'</ol><p class="menu-customizer-empty" '+(bottom.length?'hidden':'')+'>Arraste um serviço para cá ou adicione pela lista disponível.</p></section></div><section class="menu-customizer-panel menu-customizer-available-panel"><div class="menu-customizer-heading"><h3>Serviços disponíveis</h3><span>'+available.length+' serviço(s)</span></div><ul class="menu-customizer-list menu-customizer-available-list" data-menu-list="available">'+available.map(renderAvailable).join('')+'</ul><p class="menu-customizer-empty" '+(available.length?'hidden':'')+'>Todos os serviços disponíveis já estão em pelo menos um menu.</p></section><p class="bottom-menu-feedback menu-customizer-feedback" role="status" aria-live="polite">'+escapeHtml(feedback)+'</p><div class="dialog-actions"><button class="button secondary" type="button" data-close>Cancelar</button><button class="button primary" type="button" data-menu-save>Salvar organização</button></div></div>';
    renderRecordDialog(markup);
    const dialog=$('#recordDialog');
    dialog.querySelectorAll('[data-close]').forEach(el=>el.onclick=()=>dialog.close());
    dialog.querySelectorAll('[data-menu-add]').forEach(el=>el.onclick=()=>{
      const id=el.dataset.menuId,target=el.dataset.menuAdd,targetList=target==='side'?side:bottom;
      if(targetList.includes(id))return;
      if(target==='bottom'&&bottom.length>=6){feedback='O menu do rodapé comporta até 6 atalhos. Remova um serviço antes de adicionar outro.';renderEditor();return}
      targetList.push(id);feedback='';renderEditor();
    });
    dialog.querySelectorAll('[data-menu-remove]').forEach(el=>el.onclick=()=>{
      const list=el.dataset.menuRemove==='side'?side:bottom,index=list.indexOf(el.dataset.menuId);
      if(index>=0)list.splice(index,1);feedback='';renderEditor();
    });
    const applyMenuMove=(id,origin,target,beforeId)=>{
      if(!valid.has(id))return;
      if(target==='available'){
        if(origin==='side')side=side.filter(item=>item!==id);
        if(origin==='bottom')bottom=bottom.filter(item=>item!==id);
      }else{
        const targetList=target==='side'?side:bottom;
        if(target==='bottom'&&origin!=='bottom'&&bottom.length>=6){
          feedback='O menu do rodapé comporta até 6 atalhos. Remova um serviço antes de adicionar outro.';
          renderEditor();return;
        }
        if(origin==='side')side=side.filter(item=>item!==id);
        if(origin==='bottom')bottom=bottom.filter(item=>item!==id);
        const insertAt=beforeId&&targetList.includes(beforeId)?targetList.indexOf(beforeId):targetList.length;
        targetList.splice(insertAt,0,id);
      }
      feedback='';renderEditor();
    };
    const resetButton=dialog.querySelector('[data-menu-reset]');
    if(resetButton)resetButton.onclick=()=>{
      side=options.map(([id])=>id);
      bottom=['people','vehicles','warrants','patrolMap'].filter(id=>valid.has(id));
      feedback='Ordem padrão restaurada. Toque em Salvar organização para aplicar.';
      renderEditor();
    };
    dialog.querySelectorAll('[data-menu-move]').forEach(el=>el.onclick=()=>{
      const list=el.dataset.menuOriginList==='side'?side:bottom,index=list.indexOf(el.dataset.menuId),next=index+(el.dataset.menuMove==='up'?-1:1);
      if(index<0||next<0||next>=list.length)return;
      [list[index],list[next]]=[list[next],list[index]];feedback='Ordem atualizada. Salve para aplicar.';renderEditor();
    });
    dialog.querySelectorAll('[data-menu-item]').forEach(el=>el.addEventListener('dragstart',dragEvent=>{
      dragEvent.dataTransfer?.setData('text/plain',JSON.stringify({id:el.dataset.menuItem,origin:el.dataset.menuOrigin}));
      if(dragEvent.dataTransfer)dragEvent.dataTransfer.effectAllowed='move';el.classList.add('is-dragging');
    }));
    dialog.querySelectorAll('[data-menu-item]').forEach(el=>el.addEventListener('dragend',()=>el.classList.remove('is-dragging')));
    dialog.querySelectorAll('ol[data-menu-list],ul[data-menu-list]').forEach(listEl=>{
      listEl.addEventListener('dragover',dragEvent=>{dragEvent.preventDefault();listEl.classList.add('is-drop-target')});
      listEl.addEventListener('dragleave',dragEvent=>{if(!listEl.contains(dragEvent.relatedTarget))listEl.classList.remove('is-drop-target')});
      listEl.addEventListener('drop',dragEvent=>{
        dragEvent.preventDefault();listEl.classList.remove('is-drop-target');
        let payload;try{payload=JSON.parse(dragEvent.dataTransfer?.getData('text/plain')||'{}')}catch{return}
        const targetItem=dragEvent.target.closest('li[data-menu-item]');
        applyMenuMove(payload.id,payload.origin,listEl.dataset.menuList,targetItem?.dataset.menuItem);
      });
    });
    // O HTML5 drag-and-drop não é confiável em WebViews Android. Use Pointer Events no
    // identificador do item para permitir arraste com toque, mantendo as setas como alternativa.
    dialog.querySelectorAll('[data-menu-drag-handle]').forEach(handle=>{
      let activeDrag=null;
      handle.addEventListener('pointerdown',event=>{
        if(event.pointerType==='mouse'&&event.button!==0)return;
        const item=handle.closest('li[data-menu-item]');
        if(!item)return;
        activeDrag={id:item.dataset.menuItem,origin:item.dataset.menuOrigin,pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,moved:false};
        try{handle.setPointerCapture(event.pointerId)}catch{}
        event.preventDefault();
      });
      handle.addEventListener('pointermove',event=>{
        if(!activeDrag||activeDrag.pointerId!==event.pointerId)return;
        if(Math.hypot(event.clientX-activeDrag.startX,event.clientY-activeDrag.startY)>6)activeDrag.moved=true;
        const under=document.elementFromPoint(event.clientX,event.clientY);
        const targetList=under?.closest('ol[data-menu-list],ul[data-menu-list]');
        dialog.querySelectorAll('ol[data-menu-list],ul[data-menu-list]').forEach(node=>node.classList.toggle('is-drop-target',node===targetList));
      });
      const finishDrag=event=>{
        if(!activeDrag||activeDrag.pointerId!==event.pointerId)return;
        const drag=activeDrag;activeDrag=null;
        dialog.querySelectorAll('ol[data-menu-list],ul[data-menu-list]').forEach(node=>node.classList.remove('is-drop-target'));
        if(!drag.moved)return;
        const under=document.elementFromPoint(event.clientX,event.clientY);
        const targetList=under?.closest('ol[data-menu-list],ul[data-menu-list]');
        if(!targetList)return;
        const targetItem=under.closest('li[data-menu-item]');
        applyMenuMove(drag.id,drag.origin,targetList.dataset.menuList,targetItem?.dataset.menuItem);
      };
      handle.addEventListener('pointerup',finishDrag);
      handle.addEventListener('pointercancel',finishDrag);
      handle.addEventListener('keydown',event=>{
        if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')return;
        event.preventDefault();
        const item=handle.closest('li[data-menu-item]'),list=item?.dataset.menuOrigin;
        if(list!=='side'&&list!=='bottom')return;
        const current=list==='side'?side:bottom,index=current.indexOf(item.dataset.menuItem),next=index+(event.key==='ArrowUp'?-1:1);
        if(index<0||next<0||next>=current.length)return;
        [current[index],current[next]]=[current[next],current[index]];renderEditor();
      });
    });
    dialog.querySelector('[data-menu-save]').onclick=()=>{
      if(!side.length){feedback='Mantenha pelo menos um serviço no menu lateral.';renderEditor();return}
      if(!bottom.length){feedback='Mantenha pelo menos um atalho no menu do rodapé.';renderEditor();return}
      if(bottom.length>6){feedback='O menu do rodapé comporta no máximo 6 atalhos.';renderEditor();return}
      try{const saved=saveMenuPreferences(localStorage,{sideKey,bottomKey,side,bottom,validIds:valid,maxBottomItems:6});side=saved.side;bottom=saved.bottom}
      catch(error){feedback=error?.message||'Não foi possível salvar as preferências neste dispositivo.';renderEditor();return}
      dialog.close();nav();toast('Menus personalizados com sucesso.');
    };
  };
  renderEditor();
  showTrackedDialog($('#recordDialog'));
});async function changeActiveCity(cityId){
  if(!cityId||cityId===state.activeCityId)return;
  const selector=$('#citySwitcher');if(selector)selector.disabled=true;
  closeDrawer();
  const cityName=state.cities.find(city=>city.id===cityId)?.name||'cidade selecionada';
  try{
    const {error}=await state.client.rpc('set_active_city',{p_city_id:cityId});
    if(error)throw error;
    await loadCityContext();
    if(state.cityAccessError||state.activeCityId!==cityId)throw new Error(state.cityAccessError||'Não foi possível confirmar a cidade selecionada.');
    dashboardPhotoStatsCache=null;dashboardPhotoStatsCacheCityId=null;dashboardPhotoStatsAt=0;state.page='dashboard';state.selected=null;state.query='';state.searchInput='';state.listPage=0;state.letter='all';state.people=[];state.vehicles=[];
    saveLastView();nav();await loadPage();toast('Cidade alterada para '+cityName+'.');
  }catch(error){toast(msg(error));await loadCityContext();nav()}
}
async function refreshWarrantReviewBadge(){
  if(!isAdmin()){state.pendingWarrantReviewCount=0;nav();return}
  try{
    const [matches,proposals,duplicates]=await Promise.all([
      state.client.from('arrest_warrant_matches').select('id',{count:'exact',head:true}).eq('review_status','candidate'),
      state.client.from('arrest_warrant_person_proposals').select('id',{count:'exact',head:true}).eq('status','pending'),
      state.client.from('arrest_warrant_duplicate_submissions').select('id',{count:'exact',head:true}).eq('status','pending')
    ]);
    const error=matches.error||proposals.error||duplicates.error;if(error)throw error;
    state.pendingWarrantReviewCount=(matches.count||0)+(proposals.count||0)+(duplicates.count||0);
  }catch(error){state.pendingWarrantReviewCount=null;console.warn('Não foi possível atualizar o alerta de mandados.',error)}
  nav();
}
async function refreshEntitySuggestionBadges(){if(!isAdmin()){state.pendingIdentityCount=0;state.pendingVehiclePlateCount=0;nav();return}const [people,vehicles]=await Promise.all([state.client.from('person_identity_change_proposals').select('id',{count:'exact',head:true}).eq('city_id',state.activeCityId).eq('status','pending'),state.client.from('vehicle_plate_change_proposals').select('id',{count:'exact',head:true}).eq('status','pending')]);if(people.error){console.warn('Não foi possível atualizar o alerta de indivíduos.',people.error)}else state.pendingIdentityCount=Number(people.count||0);if(vehicles.error){console.warn('Não foi possível atualizar o alerta de veículos.',vehicles.error)}else state.pendingVehiclePlateCount=Number(vehicles.count||0);nav();const vehicleAlert=document.querySelector('#dashboardVehiclePlateAlert'),vehicleCount=document.querySelector('#dashboardVehiclePlateCount');if(vehicleAlert)vehicleAlert.hidden=!Number(state.pendingVehiclePlateCount);if(vehicleCount)vehicleCount.textContent=String(state.pendingVehiclePlateCount||0);const peopleAlert=document.querySelector('#dashboardIdentityAlert'),peopleCount=document.querySelector('#dashboardIdentityCount');if(peopleAlert)peopleAlert.hidden=!Number(state.pendingIdentityCount);if(peopleCount)peopleCount.textContent=String(state.pendingIdentityCount||0)}
async function refreshMasterActivityBadge(){
  if(!state.session||!isMasterAdmin()){state.masterActivityPendingCount=0;nav();return}
  try{
    const [identity,warrantMatches,warrantPeople,warrantDuplicates,vehiclePlates]=await Promise.all([
      state.client.from('person_identity_change_proposals').select('id',{count:'exact',head:true}).eq('status','pending'),
      state.client.from('arrest_warrant_matches').select('id',{count:'exact',head:true}).eq('review_status','candidate'),
      state.client.from('arrest_warrant_person_proposals').select('id',{count:'exact',head:true}).eq('status','pending'),
      state.client.from('arrest_warrant_duplicate_submissions').select('id',{count:'exact',head:true}).eq('status','pending'),
      state.client.from('vehicle_plate_change_proposals').select('id',{count:'exact',head:true}).eq('status','pending')
    ]);
    const error=[identity,warrantMatches,warrantPeople,warrantDuplicates,vehiclePlates].find(result=>result.error)?.error;
    if(error)throw error;
    state.masterActivityPendingCount=[identity,warrantMatches,warrantPeople,warrantDuplicates,vehiclePlates].reduce((total,result)=>total+Number(result.count||0),0);
  }catch(error){
    state.masterActivityPendingCount=null;
    console.warn('Não foi possível atualizar o alerta de atividades do administrador master.',error);
  }
  nav();
}
function identitySuggestionDismissedKey(userId){return 'cadastro:identity-suggestions-dismissed:'+userId}
function readDismissedIdentitySuggestions(userId){
  const ids=new Set(state.identitySuggestionPopupSeenIds||[]);
  try{const saved=JSON.parse(localStorage.getItem(identitySuggestionDismissedKey(userId))||'[]');if(Array.isArray(saved))saved.forEach(id=>ids.add(String(id)))}catch{}
  return ids;
}
function rememberIdentitySuggestionDismissal(userId,proposalIds){
  if(!userId||!Array.isArray(proposalIds)||!proposalIds.length)return;
  if(!(state.identitySuggestionPopupSeenIds instanceof Set))state.identitySuggestionPopupSeenIds=new Set();
  proposalIds.map(String).forEach(id=>state.identitySuggestionPopupSeenIds.add(id));
  try{
    const ids=readDismissedIdentitySuggestions(userId);
    proposalIds.map(String).forEach(id=>ids.add(id));
    localStorage.setItem(identitySuggestionDismissedKey(userId),JSON.stringify([...ids].slice(-500)));
  }catch{}
}
function renderIdentitySuggestionAlert(userId,proposalIds){
  if(!identityAlertHost){
    identityAlertHost=document.createElement('div');
    identityAlertHost.id='identitySuggestionAlertReactRoot';
    document.body.append(identityAlertHost);
    identityAlertRoot=createRoot(identityAlertHost);
  }
  identityAlertRoot.render(React.createElement(IdentitySuggestionAlert,{
    count:proposalIds.length,
    onClose:()=>{
      rememberIdentitySuggestionDismissal(userId,proposalIds);
      identityAlertRoot?.render(null);
    },
    onNavigate:()=>{
      state.page='team';
      state.teamPage='identity';
      saveLastView();
      nav();
      void loadPage();
    }
  }));
}
async function refreshPendingIdentitySuggestionPopup(){
  const userId=state.session?.user?.id;
  if(!userId||!isAdmin())return;
  try{
    const {data,error}=await state.client.from('person_identity_change_proposals').select('id').eq('status','pending').order('created_at',{ascending:false}).limit(500);
    if(error)throw error;
    const pendingIds=(data||[]).map(row=>String(row.id)).filter(Boolean);
    if(!pendingIds.length)return;
    if(state.page==='team'&&state.teamPage==='identity'){
      rememberIdentitySuggestionDismissal(userId,pendingIds);
      identityAlertRoot?.render(null);
      return;
    }
    const dismissed=readDismissedIdentitySuggestions(userId),freshIds=pendingIds.filter(id=>!dismissed.has(id));
    if(!freshIds.length)return;
    renderIdentitySuggestionAlert(userId,freshIds);
  }catch(error){console.warn('Não foi possível verificar as sugestões de nome e CPF.',error)}
}
function scheduleMasterActivityRefresh(){
  if(state.masterActivityRefreshTimer)clearInterval(state.masterActivityRefreshTimer);
  state.masterActivityRefreshTimer=setInterval(()=>{
    if(document.visibilityState!=='visible'||!state.session)return;
    if(isMasterAdmin())void refreshMasterActivityBadge();
    if(isAdmin()){void refreshEntitySuggestionBadges();void refreshPendingIdentitySuggestionPopup();}
  },60000);
}
function captureAppView(){return{page:state.page,selected:null,query:state.query,searchInput:state.searchInput,listPage:state.listPage,letter:state.letter}}
function pushAppRoute(){state.routeStack.push(captureAppView());history.pushState({cadastroRoute:true},'',location.href)}
function showTrackedDialog(dialog){if(!dialog||dialog.open)return;if(!state.modalHistory){history.pushState({cadastroModal:true},'',location.href);state.modalHistory=true}dialog.showModal()}
function openDrawer(){const drawer=$('#drawer'),button=$('#menuToggle'),backdrop=$('#drawerBackdrop');if(!drawer||drawer.hidden)return;if(drawer.classList.contains('open')){closeDrawer();return}history.pushState({cadastroDrawer:true},'',location.href);state.drawerHistory=true;drawer.classList.add('open');if(backdrop)backdrop.hidden=false;button?.setAttribute('aria-expanded','true')}
function closeDrawer(){const drawer=$('#drawer');drawer?.classList.remove('open');const backdrop=$('#drawerBackdrop');if(backdrop)backdrop.hidden=true;$('#menuToggle')?.setAttribute('aria-expanded','false');if(state.drawerHistory){state.drawerHistory=false;state.ignoreNavigationPop=true;history.back()}}
let mobileDrawerTouchStart=null;
function supportsMobileDrawerSwipe(){return window.matchMedia?.('(max-width: 899px) and (pointer: coarse)').matches===true}
document.addEventListener('touchstart',event=>{
  if(!supportsMobileDrawerSwipe()||event.touches.length!==1)return;
  const drawer=$('#drawer');
  if(!drawer||drawer.hidden||drawer.classList.contains('open')){mobileDrawerTouchStart=null;return}
  const target=event.target;
  if(target?.closest?.('input,textarea,select,[contenteditable="true"],[data-no-drawer-swipe]')){mobileDrawerTouchStart=null;return}
  const touch=event.touches[0];
  if(touch.clientX>32){mobileDrawerTouchStart=null;return}
  mobileDrawerTouchStart={x:touch.clientX,y:touch.clientY,claimed:false};
},{passive:true});
document.addEventListener('touchmove',event=>{
  if(!mobileDrawerTouchStart||event.touches.length!==1)return;
  const touch=event.touches[0],dx=touch.clientX-mobileDrawerTouchStart.x,dy=touch.clientY-mobileDrawerTouchStart.y;
  if(dx>12&&Math.abs(dx)>Math.abs(dy)*1.25){
    mobileDrawerTouchStart.claimed=true;
    if(event.cancelable)event.preventDefault();
  }else if(Math.abs(dy)>18&&Math.abs(dy)>Math.abs(dx)){
    mobileDrawerTouchStart=null;
  }
},{passive:false});
document.addEventListener('touchend',event=>{
  if(!mobileDrawerTouchStart)return;
  const start=mobileDrawerTouchStart;mobileDrawerTouchStart=null;
  if(!supportsMobileDrawerSwipe()||event.changedTouches.length!==1)return;
  const touch=event.changedTouches[0],dx=touch.clientX-start.x,dy=touch.clientY-start.y;
  if(dx>=72&&Math.abs(dy)<=72&&Math.abs(dx)>Math.abs(dy)*1.2)openDrawer();
},{passive:true});
document.addEventListener('touchcancel',()=>{mobileDrawerTouchStart=null},{passive:true});
let desktopDrawerHoverTimer=0;
function supportsDesktopMenuHover(){return window.matchMedia?.('(hover: hover) and (pointer: fine)').matches===true}
function openDrawerFromHover(){const drawer=$('#drawer');if(!drawer||drawer.hidden||drawer.classList.contains('open'))return;drawer.dataset.openByHover='true';drawer.classList.add('open');$('#menuToggle')?.setAttribute('aria-expanded','true')}
document.addEventListener('pointermove',event=>{if(!supportsDesktopMenuHover())return;const drawer=$('#drawer');if(!drawer||drawer.hidden)return;if(event.clientX<=12){clearTimeout(desktopDrawerHoverTimer);openDrawerFromHover();return}if(drawer.dataset.openByHover==='true'){if(drawer.contains(event.target)||$('#menuToggle')?.contains(event.target)){clearTimeout(desktopDrawerHoverTimer);return}clearTimeout(desktopDrawerHoverTimer);desktopDrawerHoverTimer=setTimeout(()=>{if(drawer.dataset.openByHover==='true'&&!drawer.matches(':hover')){delete drawer.dataset.openByHover;closeDrawer()}},450)}});
$('#drawer')?.addEventListener('pointerenter',()=>clearTimeout(desktopDrawerHoverTimer));
$('#menuToggle')?.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();const drawer=$('#drawer');if(drawer?.dataset.openByHover==='true'){delete drawer.dataset.openByHover;history.pushState({cadastroDrawer:true},'',location.href);state.drawerHistory=true;drawer.classList.add('open');$('#menuToggle')?.setAttribute('aria-expanded','true');return}openDrawer()})
$('#drawerBackdrop')?.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();closeDrawer()})
async function restoreAppView(view){state.page=view.page;state.selected=view.selected;state.query=view.query||'';state.searchInput=view.searchInput||'';state.listPage=view.listPage||0;state.letter=view.letter||'all';saveLastView();if(state.selected&&state.page==='people')await openPerson(state.selected,true);else if(state.selected&&state.page==='vehicles')await openVehicle(state.selected,true);else await loadPage()}
async function handleAppPopState(){if(state.warrantPdfPickerActive){history.pushState({cadastroRoute:true},'',location.href);return}if(state.ignoreNavigationPop){state.ignoreNavigationPop=false;return}if(state.drawerHistory){state.drawerHistory=false;$('#drawer')?.classList.remove('open');const backdrop=$('#drawerBackdrop');if(backdrop)backdrop.hidden=true;$('#menuToggle')?.setAttribute('aria-expanded','false');return}if(state.modalHistory){state.modalHistory=false;const dialog=$('#recordDialog')?.open?$('#recordDialog'):$('#photoDialog');if(dialog?.open){state.closingModalFromBack=true;dialog.close();state.closingModalFromBack=false}return}const previous=state.routeStack.pop();if(previous){await restoreAppView(previous);return}if(state.selected){state.selected=null;await loadPage();return}if(state.page!=='dashboard'){state.page='dashboard';state.query='';state.searchInput='';await loadPage()}}
window.addEventListener('popstate',()=>{void handleAppPopState()});
for(const modal of [$('#recordDialog'),$('#photoDialog')])modal?.addEventListener('close',()=>{if(state.modalHistory&&!state.closingModalFromBack){state.modalHistory=false;state.ignoreNavigationPop=true;history.back()}});
function lastViewKey(userId){return 'cadastro:last-view:'+userId}
const warrantPickerResumeKey='cadastro:warrant-pdf-picker-resume';
function markWarrantPdfPickerResume(){if(state.page!=='warrants'||!canManageWarrantIntake())return;state.warrantTab='include';saveLastView();state.warrantPdfPickerActive=true;clearTimeout(state.warrantPdfPickerTimer);state.warrantPdfPickerTimer=setTimeout(()=>{state.warrantPdfPickerActive=false},120000);try{localStorage.setItem(warrantPickerResumeKey,JSON.stringify({userId:state.session?.user?.id,tab:'include',createdAt:Date.now()}))}catch{}}
function clearWarrantPdfPickerResume(){state.warrantPdfPickerActive=false;clearTimeout(state.warrantPdfPickerTimer);state.warrantPdfPickerTimer=null;try{localStorage.removeItem(warrantPickerResumeKey)}catch{}}
function finishWarrantPdfPickerSelection(){try{localStorage.removeItem(warrantPickerResumeKey)}catch{}clearTimeout(state.warrantPdfPickerTimer);state.warrantPdfPickerTimer=setTimeout(()=>{state.warrantPdfPickerActive=false;state.warrantPdfPickerTimer=null},10000)}
window.addEventListener('focus',()=>{if(state.warrantPdfPickerActive){clearTimeout(state.warrantPdfPickerTimer);state.warrantPdfPickerTimer=setTimeout(()=>clearWarrantPdfPickerResume(),10000)}});
function consumeWarrantPdfPickerResume(userId){try{const pending=JSON.parse(localStorage.getItem(warrantPickerResumeKey)||'null'),valid=Boolean(pending&&pending.userId===userId&&pending.tab==='include'&&canManageWarrantIntake()&&Date.now()-Number(pending.createdAt)<10*60*1000);clearWarrantPdfPickerResume();return valid}catch{clearWarrantPdfPickerResume();return false}}
function saveLastView(){const userId=state.session?.user?.id;if(!userId)return;try{localStorage.setItem(lastViewKey(userId),JSON.stringify({page:state.page,selected:state.selected,listPage:state.listPage,letter:state.letter,query:state.query,searchInput:state.searchInput,listPageSize:state.listPageSize,warrantTab:state.warrantTab,warrantQuery:state.warrantQuery,teamPage:state.teamPage}))}catch{}}
function getLastView(userId){try{const value=JSON.parse(localStorage.getItem(lastViewKey(userId))||'null');if(!value||!['dashboard','people','nearby','vehicles','warrants','vehicleInterest','team','history','smart','review','maintenance'].includes(value.page))return null;if(['team','history','review','maintenance'].includes(value.page)&&!isAdmin())return null;return {page:value.page,selected:typeof value.selected==='string'?value.selected:null,listPage:Math.max(0,Number(value.listPage)||0),letter:typeof value.letter==='string'?value.letter:'all',query:typeof value.query==='string'?value.query:'',searchInput:typeof value.searchInput==='string'?value.searchInput:'',listPageSize:Math.max(1,Math.min(50,Number(value.listPageSize)||30)),warrantTab:['list','include','review'].includes(value.warrantTab)?value.warrantTab:'list',warrantQuery:typeof value.warrantQuery==='string'?value.warrantQuery:'',teamPage:typeof value.teamPage==='string'?value.teamPage:'authorize'}}catch{return null}}
let loadingProgressTimer=null,warrantReactRoot=null,vehicleReactRoot=null,peopleReactRoot=null,citiesReactRoot=null,legacyPageRoot=null;
let globalSearchRoot=null,globalSearchHost=null;
function syncGlobalSearch(){
  const visible=Boolean(state.session&&state.cityContextReady&&!state.cityAccessError&&state.activeCityId&&['people','warrants','vehicles','fiscalization','patrolMap'].includes(state.page));
  if(!globalSearchComponent){
    if(visible)void loadGlobalSearchModule().then(()=>syncGlobalSearch()).catch(error=>console.warn('Busca global indisponível até a próxima tentativa.',error));
    return;
  }
  if(!globalSearchHost){
    globalSearchHost=document.createElement('div');
    globalSearchHost.id='globalSearchReactRoot';
    document.body.append(globalSearchHost);
    globalSearchRoot=createRoot(globalSearchHost);
  }
  globalSearchRoot.render(React.createElement(globalSearchComponent,{
    client:state.client,
    cityId:state.activeCityId,
    userId:state.session?.user?.id,
    visible,
    mapMode:state.page==='patrolMap',
    onOpenPerson:(id,record)=>{void openRecordFromUI('people',id,{seedRecord:record})},
    onOpenVehicle:(id,record)=>{void openRecordFromUI('vehicles',id,{seedRecord:record})},
    onAddPerson:!isReadOnlyViewer()?()=>void showForm('person'):undefined,
    onAddVehicle:!isReadOnlyViewer()?()=>void showForm('vehicle'):undefined,
    onLoadPhotos:async(entity,records)=>{
      const hydrated=records.map(record=>({...record}));
      // A pesquisa precisa apenas da capa: resolver em lote as miniaturas
      // conhecidas evita consultar galerias completas antes de exibir resultados.
      const paths=[...new Set(hydrated.map(record=>String(record.photo_path||'').trim()).filter(Boolean))];
      const urls=paths.length?await galleryCardPhotoUrls(paths):new Map();
      for(const record of hydrated){
        record.photo_url=record.photo_path?urls.get(String(record.photo_path))||'':'';
        record.photo_position=record.photo_position||'50% 25%';
      }
      return hydrated;
    }
  }));
}
function releaseLegacyPageRoot(){if(legacyPageRoot){legacyPageRoot.unmount();legacyPageRoot=null}}
function settleLoadedCardPhotos(root){root?.querySelectorAll?.('.card-photo-cover img,.card-photo-thumbnail img').forEach(image=>{const holder=image.closest('.card-photo-cover,.card-photo-thumbnail');if(!holder)return;const settle=()=>{holder.classList.remove('is-photo-loading');holder.classList.toggle('is-photo-error',image.naturalWidth<=0)};image.addEventListener('load',settle,{once:true});image.addEventListener('error',settle,{once:true});if(image.complete)settle()})}
function frame(content){const root=$('#mainContent');if(citiesReactRoot){citiesReactRoot.unmount();citiesReactRoot=null}if(warrantReactRoot){warrantReactRoot.unmount();warrantReactRoot=null}if(vehicleReactRoot){vehicleReactRoot.unmount();vehicleReactRoot=null}if(peopleReactRoot){peopleReactRoot.unmount();peopleReactRoot=null}if(typeof cityDashboardRoot!=='undefined'&&cityDashboardRoot){cityDashboardRoot.unmount();cityDashboardRoot=null}releaseLegacyPageRoot();if(loadingProgressTimer){clearInterval(loadingProgressTimer);loadingProgressTimer=null}legacyPageRoot=createRoot(root);flushSync(()=>legacyPageRoot.render(React.createElement(LegacyPageWorkspace,{contentHtml:content,pageTitle:label[state.page]||'Cadastro Criminal'})));settleLoadedCardPhotos(root);root.focus({preventScroll:true});}
async function renderVehicleWorkspace(contentHtml,view='list',recordId=null,vehicleOptions={}){
  const root=$('#mainContent');
  try{
    const [{createRoot},{flushSync},{default:React},{default:VehiclesWorkspace}]=await Promise.all([import('react-dom/client'),import('react-dom'),import('react'),import('./react/VehiclesWorkspace.jsx')]);
    if(vehicleReactRoot){vehicleReactRoot.unmount();vehicleReactRoot=null}
    releaseLegacyPageRoot();vehicleReactRoot=createRoot(root);
    flushSync(()=>vehicleReactRoot.render(React.createElement(VehiclesWorkspace,{contentHtml,view,recordId,canDelete:Boolean(vehicleOptions.canDelete),detailData:vehicleOptions.detailData||null,readOnly:isReadOnlyViewer()})));
    root.focus({preventScroll:true});
    settleLoadedCardPhotos(root);
  }catch(error){
    console.error('Falha ao carregar o workspace React de veículos.',error);
    frame(contentHtml||('<div class="error-box">Não foi possível abrir a ficha React do veículo '+esc(vehicleOptions.detailData?.vehicle?.plate||'')+'. Seus dados permanecem preservados. <button class="button secondary" type="button" data-back>Voltar para veículos</button></div>'));
    toast('A ficha React não pôde ser carregada. Tente atualizar o aplicativo.');
  }
}
let personDetailPopupRoot=null;
async function renderPeopleWorkspace(contentHtml,view='list',recordId=null,detailData=null,popup=false){
  const root=popup?$('#recordDialog'):$('#mainContent');
  try{
    const [{createRoot},{flushSync},{default:React},{default:PeopleWorkspace},{default:PersonDetail}]=await Promise.all([import('react-dom/client'),import('react-dom'),import('react'),import('./react/PeopleWorkspace.jsx'),import('./react/PersonDetail.jsx')]);
    if(popup){
      if(recordDialogReactRoot){recordDialogReactRoot.unmount();recordDialogReactRoot=null}
      if(personDetailPopupRoot){personDetailPopupRoot.unmount();personDetailPopupRoot=null}
      personDetailPopupRoot=createRoot(root);
      flushSync(()=>personDetailPopupRoot.render(React.createElement(PersonDetail,{...detailData,modal:true,readOnly:isReadOnlyViewer(),onClose:()=>{if(root.open)root.close()}})));
      // O botão de fechar também possui um listener nativo em fase de captura.
      // Isso mantém o fechamento funcional mesmo se outro listener React ou
      // delegado da tela interceptar o clique dentro do diálogo compartilhado.
      if(!root.dataset.personDetailClickCloseHandler){
        root.addEventListener('click',event=>{
          if(!event.target.closest?.('[data-close-person-detail]'))return;
          event.preventDefault();
          event.stopPropagation();
          if(root.open)root.close();
        },true);
        root.dataset.personDetailClickCloseHandler='true';
      }
      if(!root.dataset.personDetailCloseHandler){root.addEventListener('close',()=>{if(personDetailPopupRoot){personDetailPopupRoot.unmount();personDetailPopupRoot=null}});root.dataset.personDetailCloseHandler='true'}
      showTrackedDialog(root);
    }else{
      if(peopleReactRoot){peopleReactRoot.unmount();peopleReactRoot=null}
      releaseLegacyPageRoot();peopleReactRoot=createRoot(root);
      flushSync(()=>peopleReactRoot.render(detailData?React.createElement(PersonDetail,{...detailData,readOnly:isReadOnlyViewer()}):React.createElement(PeopleWorkspace,{contentHtml,view})));
      root.focus({preventScroll:true});
      settleLoadedCardPhotos(root);
    }
  }catch(error){
    console.error('Falha ao carregar o workspace React de indivíduos.',error);
    if(popup)toast('A ficha do indivíduo não pôde ser exibida. Tente novamente.');
    else{
      frame(contentHtml||('<div class="error-box">Não foi possível abrir a ficha React do indivíduo. Seus dados permanecem preservados. <button class="button secondary" type="button" data-back>Voltar para indivíduos</button></div>'));
      toast('A ficha React não pôde ser carregada. Tente atualizar o aplicativo.');
    }
  }
}
async function renderWarrantWorkspace(contentHtml,stats,admin){
  const root=$('#mainContent');
  try{
    const [{createRoot},{flushSync},{default:React},{default:WarrantsWorkspace}]=await Promise.all([import('react-dom/client'),import('react-dom'),import('react'),import('./react/WarrantsWorkspace.jsx')]);
    if(warrantReactRoot){warrantReactRoot.unmount();warrantReactRoot=null}
    releaseLegacyPageRoot();warrantReactRoot=createRoot(root);
    flushSync(()=>warrantReactRoot.render(React.createElement(WarrantsWorkspace,{contentHtml,stats,admin})));
    root.focus({preventScroll:true});
  }catch(error){
    console.error('Falha ao carregar o workspace React de mandados.',error);
    frame(contentHtml);
    toast('O módulo de mandados foi aberto no contêiner React de compatibilidade. Tente atualizar o aplicativo.');
  }
}
function syncConnectionStatus(){updateOfflineStatus()}
if(!window.__connectionStatusListenersInstalled){window.__connectionStatusListenersInstalled=true;window.addEventListener('online',syncConnectionStatus);window.addEventListener('offline',syncConnectionStatus)}
function authPage(error=''){document.body.classList.add('auth-mode');$('#drawer').hidden=true;$('#drawer').classList.remove('open');frame('<div class="auth-wrap"><section class="auth-card"><div class="auth-brand"><div class="brand-mark auth-mark"><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 6 51 13v14c0 13-7.7 22.8-19 29C20.7 49.8 13 40 13 27V13L32 6Z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><circle cx="32" cy="24" r="6" fill="none" stroke="currentColor" stroke-width="3"/><path d="M21 43c1.5-6.5 5-9.5 11-9.5S41.5 36.5 43 43" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg><span class="connection-status-dot" aria-hidden="true"></span></div><div class="auth-brand-copy"><h1>Cadastro Criminal</h1><p>Indivíduos e veículos</p></div></div><p class="auth-caption">Entre com sua conta Google autorizada para acessar o banco de dados.</p>'+(error?'<div class="error-box">'+esc(error)+'</div>':'')+'<button class="google-login-button" id="googleLogin" type="button"><svg class="google-login-icon" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.25 5.48-4.73 7.18l7.64 5.93c4.46-4.12 7.13-10.2 7.13-17.58Z"/><path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.12.75-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.88.93 7.56 2.56 10.78l7.97-6.19Z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.87l-7.64-5.93c-2.12 1.42-4.83 2.27-8.27 2.27-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"/></svg><span>Continuar com Google</span></button><p class="auth-access-note">Acesso disponível para contas Google autorizadas pelo administrador.</p>'+(state.session?'<button class="button secondary auth-submit" id="authSwitchAccount" type="button">Trocar conta Google</button>':'')+'<p class="auth-foot">Para instalar no celular, use o menu do navegador e escolha “Adicionar à tela inicial”.</p></section></div>');syncConnectionStatus();$('#googleLogin').onclick=async()=>{try{const native=Capacitor.isNativePlatform();const options={redirectTo:native?'br.com.cadastrocriminal.app://auth/callback':location.origin+location.pathname,queryParams:{prompt:'select_account'},...(native?{skipBrowserRedirect:true}:{})};const {data,error}=await state.client.auth.signInWithOAuth({provider:'google',options});if(error)throw error;if(native&&data?.url){const {Browser}=await import('@capacitor/browser');await Browser.open({url:data.url})}}catch(error){authPage('Não foi possível iniciar o login Google: '+msg(error))}};if(state.session)$('#authSwitchAccount').onclick=async()=>{const {error}=await state.client.auth.signOut();if(error)authPage('Não foi possível trocar a conta: '+msg(error))}}
function firstAccessPage(error='',email='',code=''){
  frame('<div class="auth-wrap"><section class="auth-card"><div class="brand-mark auth-mark"><img src="'+appIconUrl+'" alt=""></div><h1>Primeiro acesso</h1><p class="auth-caption">Digite o e-mail autorizado e o código temporário enviado pelo administrador pelo WhatsApp. Depois, escolha sua senha. Não enviamos e-mails.</p>'+(error?'<div class="error-box">'+esc(error)+'</div>':'')+'<form id="firstAccessForm" class="auth-form"><div class="field"><label for="firstAccessEmail">E-mail autorizado</label><input id="firstAccessEmail" name="email" type="email" autocomplete="username" required value="'+esc(email)+'"></div><div class="field"><label for="activationCode">Código recebido do administrador</label><input id="activationCode" name="code" type="text" inputmode="text" autocomplete="one-time-code" autocapitalize="characters" maxlength="19" placeholder="ABCD-EFGH-JKLM-NPQR" value="'+esc(code)+'" required></div><div class="field"><label for="firstAccessPassword">Escolha sua senha</label><input id="firstAccessPassword" name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required><small>Use pelo menos 12 caracteres.</small></div><div class="field"><label for="firstAccessPasswordConfirm">Confirme sua senha</label><input id="firstAccessPasswordConfirm" name="confirm" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></div><button class="button auth-submit" type="submit">Criar senha</button></form><button class="button secondary auth-submit" id="backToLogin" type="button">Voltar ao login</button></section></div>');
  $('#backToLogin').onclick=()=>authPage();
  $('#firstAccessForm').onsubmit=async event=>{
    event.preventDefault();
    const form=new FormData(event.currentTarget), email=String(form.get('email')||'').trim().toLowerCase(), code=String(form.get('code')||'').trim(), password=String(form.get('password')||''), confirm=String(form.get('confirm')||'');
    if(password!==confirm){firstAccessPage('As senhas não coincidem.',email,code);return}
    const button=event.currentTarget.querySelector('button[type="submit"]');button.disabled=true;
    try{
      await invokeUserAdmin({action:'complete-email-first-access',email,code,password});
      authPage('', 'Senha criada. Agora entre com seu e-mail e a senha que escolheu.', email);
    }catch(error){firstAccessPage(msg(error),email,code)}
  };
}
function setupPasswordPage(){frame('<div class="auth-wrap"><section class="auth-card"><div class="brand-mark auth-mark"><img src="'+appIconUrl+'" alt=""></div><h1>Defina sua senha</h1><p class="auth-caption">Escolha uma senha para concluir seu primeiro acesso.</p><form id="newPasswordForm" class="auth-form"><div class="field"><label for="newPassword">Nova senha</label><input id="newPassword" name="password" type="password" minlength="12" autocomplete="new-password" required><small>Use pelo menos 12 caracteres.</small></div><div class="field"><label for="confirmPassword">Confirme a senha</label><input id="confirmPassword" name="confirm" type="password" minlength="12" autocomplete="new-password" required></div><button class="button auth-submit">Salvar senha</button></form></section></div>');$('#newPasswordForm').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget;if(form.dataset.submitting==='true')return;const f=new FormData(form),password=String(f.get('password')||''),confirm=String(f.get('confirm')||''),button=form.querySelector('[type=submit]');if(password.length<12){toast('A senha deve conter pelo menos 12 caracteres.');form.querySelector('[name=password]')?.focus();return}if(password!==confirm){toast('As senhas não coincidem.');form.querySelector('[name=confirm]')?.focus();return}form.dataset.submitting='true';if(button){button.disabled=true;button.textContent='Salvando…'}try{const {data,error}=await state.client.auth.updateUser({password,data:{must_change_password:false}});if(error)throw error;state.passwordSetup=false;if(data?.user&&state.session)state.session={...state.session,user:data.user};history.replaceState(null,'',location.pathname);toast('Senha definida. Seu acesso está pronto.');await loadUser(state.session)}catch(error){toast(msg(error))}finally{form.dataset.submitting='false';if(button?.isConnected){button.disabled=false;button.textContent='Salvar senha'}}}}
function loadingPage(text='Preparando sua área de trabalho…'){
  const cityName=state.cities.find(city=>city.id===state.activeCityId)?.name||'sua cidade';
  frame('<main class="app-loading-state app-loading-state--section" role="status" aria-live="polite" aria-busy="true" aria-label="Carregando aplicativo"><section class="app-loading-state__card"><img class="app-loading-state__logo" src="'+appIconUrl+'" alt=""><strong class="app-loading-state__brand">Cadastro Criminal</strong><span class="app-loading-state__track" aria-hidden="true"><i></i></span><span class="app-loading-state__title">Preparando sua área de trabalho</span><small class="app-loading-state__message">Organizando os dados de '+esc(cityName)+'. '+esc(text)+'</small><span class="app-loading-state__skeleton" aria-hidden="true"><i></i><i></i><i></i><i></i></span></section></main>');
}
async function loadUser(session){const oldUserId=state.session?.user?.id;if(oldUserId&&oldUserId!==session?.user?.id){await clearPhotoCache(oldUserId)}state.session=session;state.cities=[];state.activeCityId=null;state.cityRole=null;state.cityContextReady=false;state.cityAccessError='';state.offlineContextRestored=false;if(session?.user?.user_metadata?.must_change_password)state.passwordSetup=true;nav();if(!session){stopPatrolHistoryRecorder();stopPatrolLocation();if(state.masterActivityRefreshTimer){clearInterval(state.masterActivityRefreshTimer);state.masterActivityRefreshTimer=null}state.masterActivityPendingCount=null;state.profile=null;nav();authPage();return}loadingPage('Validando acesso…');let {data,error}=await state.client.from('profiles').select('id,email,display_name,role').eq('id',session.user.id).single();if(error&&!navigator.onLine){const cachedContext=await getAppContext(session.user.id);if(cachedContext?.profile&&cachedContext.activeCityId){data=cachedContext.profile;error=null;state.cities=cachedContext.cities||[];state.activeCityId=cachedContext.activeCityId;state.cityRole=cachedContext.cityRole||null;state.cityContextReady=true;state.offlineContextRestored=true}}if(error){state.profile=null;authPage('Não foi possível consultar seu perfil. Conecte-se à internet para validar seu acesso.');return}state.profile=data;if(state.passwordSetup){setupPasswordPage();return}nav();if(data.role==='pending'||data.role==='disabled'){frame('<div class="auth-wrap"><section class="auth-card"><div class="brand-mark auth-mark"><img src="'+appIconUrl+'" alt=""></div><h1>Acesso pendente</h1><p class="auth-caption">Sua conta foi criada. O administrador precisa liberar o acesso antes de você consultar cadastros.</p><button class="button auth-submit" id="pendingSignOut">Sair</button></section></div>');$('#pendingSignOut').onclick=()=>state.client.auth.signOut();return}if(state.offlineContextRestored){state.offlineContextRestored=false}else await loadCityContext();syncPatrolLocation();updatePhotoOfflineReadiness();if(navigator.onLine&&state.cityContextReady&&!state.cityAccessError)void cacheAppContext(session.user.id,{profile:data,cities:state.cities,activeCityId:state.activeCityId,cityRole:state.cityRole});nav();if(state.cityAccessError||(state.cityContextReady&&!state.cities.length)){const lookupFailed=Boolean(state.cityAccessError);frame('<div class="auth-wrap"><section class="auth-card"><div class="brand-mark auth-mark"><img src="'+appIconUrl+'" alt=""></div><h1>'+(lookupFailed?'Acesso à cidade indisponível':'Cidade não atribuída')+'</h1><p class="auth-caption">'+esc(lookupFailed?state.cityAccessError:'O administrador master ainda precisa vincular sua conta a uma cidade.')+'</p><button class="button auth-submit" id="retryCityAccess" type="button">Tentar novamente</button><button class="button secondary auth-submit" id="cityPendingSignOut" type="button">Sair</button></section></div>');$('#retryCityAccess').onclick=()=>location.reload();$('#cityPendingSignOut').onclick=()=>state.client.auth.signOut();return}void refreshWarrantReviewBadge();void refreshEntitySuggestionBadges();void refreshMasterActivityBadge();scheduleMasterActivityRefresh();const resumeWarrantImport=consumeWarrantPdfPickerResume(session.user.id),restoredWarrantQueue=await restoreWarrantPdfQueue(session.user.id),lastView=getLastView(session.user.id);state.page=(resumeWarrantImport||restoredWarrantQueue)?'warrants':(!navigator.onLine&&!['people','vehicles'].includes(lastView?.page)?'people':(lastView?.page||'dashboard'));state.selected=null;if(lastView){state.query=lastView.query;state.searchInput=lastView.searchInput;state.listPage=lastView.listPage;state.letter=lastView.letter;state.listPageSize=lastView.listPageSize;state.warrantTab=lastView.warrantTab;state.warrantQuery=lastView.warrantQuery;state.teamPage=lastView.teamPage}if(resumeWarrantImport||restoredWarrantQueue)state.warrantTab='include';const deepLinkParams=new URLSearchParams(location.search),deepLinkPersonId=deepLinkParams.get('openPerson'),deepLinkCityId=deepLinkParams.get('openPersonCity');if(!resumeWarrantImport&&!restoredWarrantQueue&&deepLinkPersonId){const validId=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(deepLinkPersonId),allowedCity=(state.cities||[]).some(city=>city.id===deepLinkCityId);if(validId&&allowedCity){await openPerson(deepLinkPersonId,true,false);maybeShowOperatorTour(session.user.id,data.role);showMenuHint(session.user.id);return}toast('Este cadastro não pertence a uma das cidades autorizadas para sua conta.');await loadPage();void refreshPendingIdentitySuggestionPopup();maybeShowOperatorTour(session.user.id,data.role);showMenuHint(session.user.id);return}if(!resumeWarrantImport&&!restoredWarrantQueue&&lastView?.selected&&lastView.page==='people'){await openPerson(lastView.selected);void refreshPendingIdentitySuggestionPopup();maybeShowOperatorTour(session.user.id,data.role);showMenuHint(session.user.id);return}if(!resumeWarrantImport&&!restoredWarrantQueue&&lastView?.selected&&lastView.page==='vehicles'){await openVehicle(lastView.selected);void refreshPendingIdentitySuggestionPopup();maybeShowOperatorTour(session.user.id,data.role);showMenuHint(session.user.id);return}await loadPage();if(restoredWarrantQueue){await resumeWarrantPdfBatch();await renderWarrants();toast('Fila de PDFs recuperada neste aparelho. Confira os arquivos antes de salvar.')}void refreshPendingIdentitySuggestionPopup();maybeShowOperatorTour(session.user.id,data.role);showMenuHint(session.user.id)}
function maybeShowOperatorTour(userId,role,force=false){if(!['operator','admin'].includes(role)||!userId)return;const key='cadastro-operator-tour-seen:'+userId;if(!force&&role!=='operator')return;try{if(!force&&localStorage.getItem(key)==='1')return}catch{}let dialog=$('#operatorTourDialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='operatorTourDialog';dialog.className='operator-tour-dialog';document.body.append(dialog)}const steps=[{icon:'⌂',label:'Orientação rápida',title:'Seu ponto de partida',text:'O Dashboard resume os cadastros e pendências. Alertas vermelhos indicam itens que precisam da atenção do administrador.'},{icon:'⌕',label:'Pesquisa',title:'Encontre cadastros rapidamente',text:'Em Indivíduos, pesquise por nome, CPF ou RG. Em Veículos, use a placa. Toque no minicard para abrir os detalhes.'},{icon:'✦',label:'Cadastro inteligente',title:'Registre informações no campo',text:'Use o botão flutuante ou o menu lateral. Digite os dados em texto, revise os campos identificados e confirme antes de salvar.'},{icon:'▧',label:'Fotos e associações',title:'Complete o cadastro com cuidado',text:'Adicione fotos pela câmera ou galeria. Para associar pessoa e veículo, pesquise o registro e confirme o vínculo antes de concluir.'},{icon:'⚖',label:'Mandados e fiscalização',title:'Consulte e confira',text:'Use a busca para localizar mandados e materiais de fiscalização. Confira os dados e documentos disponíveis antes de orientar qualquer ação.'}];let index=0,dontShowAgain=false;const finish=(completed=false)=>{if(completed||dontShowAgain){try{localStorage.setItem(key,'1')}catch{}}if(dialog.open)dialog.close()};const render=()=>{const step=steps[index];dialog.innerHTML='<section class="operator-tour-card" aria-labelledby="operatorTourTitle"><header class="operator-tour-head"><div><span class="operator-tour-eyebrow">PRIMEIRO ACESSO · GUIA DO OPERADOR</span><span class="operator-tour-count">'+(index+1)+' de '+steps.length+'</span></div><button class="operator-tour-close" type="button" data-tour-action="finish" aria-label="Fechar tour">×</button></header><div class="operator-tour-progress" aria-label="Etapa '+(index+1)+' de '+steps.length+'">'+steps.map((_,i)=>'<span class="'+(i<=index?'is-active':'')+'"></span>').join('')+'</div><div class="operator-tour-content"><div class="operator-tour-icon" aria-hidden="true">'+step.icon+'</div><p class="operator-tour-eyebrow">'+step.label+'</p><h2 id="operatorTourTitle">'+step.title+'</h2><p class="operator-tour-description">'+step.text+'</p></div><label class="operator-tour-optout"><input id="operatorTourDontShow" type="checkbox" '+(dontShowAgain?'checked':'')+'><span>Não mostrar novamente neste aparelho</span></label><footer class="operator-tour-actions">'+(index>0?'<button class="button secondary" type="button" data-tour-action="back">Voltar</button>':'<button class="button secondary" type="button" data-tour-action="finish">Pular</button>')+'<button class="button primary" type="button" data-tour-action="'+(index===steps.length-1?'finish':'next')+'">'+(index===steps.length-1?'Concluir e não mostrar novamente':'Próximo')+'</button></footer><p class="operator-tour-foot">Este guia aparece uma vez neste aparelho. Você pode fechá-lo agora.</p></section>';};dialog.onchange=event=>{if(event.target.id==='operatorTourDontShow')dontShowAgain=event.target.checked};dialog.onclick=event=>{const action=event.target.closest('[data-tour-action]')?.dataset.tourAction;if(!action)return;if(action==='next'){index=Math.min(index+1,steps.length-1);render()}else if(action==='back'){index=Math.max(0,index-1);render()}else finish(index===steps.length-1)};dialog.oncancel=event=>{event.preventDefault();finish(false)};render();if(!dialog.open)dialog.showModal()}

function showMenuHint(userId){if(!userId)return;const key='cadastro-menu-logo-hint-seen:'+userId;try{if(localStorage.getItem(key)==='1')return}catch{}const show=()=>{let dialog=$('#menuHintDialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='menuHintDialog';dialog.className='menu-hint-dialog';document.body.append(dialog)}if(dialog.open)return;dialog.innerHTML='<section class="menu-hint-card" aria-labelledby="menuHintTitle"><header class="menu-hint-head"><span class="menu-hint-mark" aria-hidden="true">⌂</span><button type="button" class="operator-tour-close" data-menu-hint-close aria-label="Fechar aviso">×</button></header><p class="operator-tour-eyebrow">DICA DE NAVEGAÇÃO</p><h2 id="menuHintTitle">Abra o menu pelo logotipo</h2><p class="operator-tour-description">Para abrir o menu lateral, toque no logotipo do Cadastro Criminal no canto superior esquerdo. Ele funciona assim no celular e no computador.</p><label class="operator-tour-optout"><input type="checkbox" data-menu-hint-optout><span>Não mostrar novamente neste aparelho</span></label><footer class="menu-hint-actions"><button class="button primary" type="button" data-menu-hint-close>Entendi</button></footer></section>';dialog.onclick=event=>{if(!event.target.closest('[data-menu-hint-close]'))return;const checked=Boolean(dialog.querySelector('[data-menu-hint-optout]')?.checked);if(checked){try{localStorage.setItem(key,'1')}catch{}}dialog.close()};dialog.oncancel=event=>{event.preventDefault();dialog.close()};dialog.showModal()};const tour=$('#operatorTourDialog');if(tour?.open)tour.addEventListener('close',show,{once:true});else show()}
function openPhotoDb(){
 if(!('indexedDB' in window))return Promise.resolve(null);
 if(!photoDbPromise)photoDbPromise=new Promise(resolve=>{
  const request=indexedDB.open('cadastro-photo-cache-v1',5);
  request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains('photos'))db.createObjectStore('photos',{keyPath:'key'});if(!db.objectStoreNames.contains('card_thumbnails'))db.createObjectStore('card_thumbnails',{keyPath:'key'});if(!db.objectStoreNames.contains('photo_previews'))db.createObjectStore('photo_previews',{keyPath:'key'});if(!db.objectStoreNames.contains('card_photo_refs'))db.createObjectStore('card_photo_refs',{keyPath:'key'});if(!db.objectStoreNames.contains('records'))db.createObjectStore('records',{keyPath:'key'})};
  request.onsuccess=()=>{const db=request.result;void (async()=>{try{const rows=await new Promise(resolve=>{const q=db.transaction('records','readonly').objectStore('records').getAll();q.onsuccess=()=>resolve(q.result||[]);q.onerror=()=>resolve([])});let migrated=true;for(const item of rows){const parsed=parseRecordCacheKey(item.key);if(!parsed||!await cacheRecords({...parsed,rows:item.data||[],count:item.count||0,ttl:Math.max(1000,Number(item.expires_at||Date.now()+300000)-Date.now())})){migrated=false;break}}if(migrated)db.transaction('records','readwrite').objectStore('records').clear()}catch{}})().finally(()=>{if(!photoCachePersistRequested&&navigator.storage?.persist){photoCachePersistRequested=true;void navigator.storage.persist().catch(()=>false)}resolve(db)})};request.onerror=()=>resolve(null)
 });
 return photoDbPromise
}
async function readCachedPhoto(key,storeName='photos'){
 const db=await openPhotoDb();if(!db)return null;
 return new Promise(resolve=>{try{
  const tx=db.transaction(storeName,'readwrite'),store=tx.objectStore(storeName),request=store.get(key);
  request.onsuccess=()=>{const item=request.result;if(!item){resolve(null);return}
   if(storeName==='photo_previews'&&Number(item.expires_at||0)<=Date.now()){store.delete(key);resolve(null);return}
   item.last_access_at=Date.now();store.put(item);resolve(item.blob||null)
  };
  request.onerror=()=>resolve(null)
 }catch{resolve(null)}})
}
async function makePhotoThumbnail(blob){
 try{
  if(!('createImageBitmap' in window)||!('OffscreenCanvas' in window))return blob;
  const bitmap=await createImageBitmap(blob),max=640,scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height));
  if(scale>=1&&blob.size<180*1024){bitmap.close();return blob}
  const canvas=new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)));
  const context=canvas.getContext('2d');context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  return await canvas.convertToBlob({type:'image/webp',quality:.74})
 }catch{return blob}
}
const CARD_THUMBNAIL_MAX_EDGE = 960;
const CARD_THUMBNAIL_WEBP_QUALITY = .82;
async function makeCardThumbnail(blob){
 try{
  if(!('createImageBitmap' in window)||!('OffscreenCanvas' in window))return blob;
  const bitmap=await createImageBitmap(blob),max=CARD_THUMBNAIL_MAX_EDGE,scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height));
  if(scale>=1&&blob.type==='image/webp'){bitmap.close();return blob}
  const canvas=new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)));
  const context=canvas.getContext('2d');
  if(!context){bitmap.close();return blob}
  context.imageSmoothingEnabled=true;context.imageSmoothingQuality='high';
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  return await canvas.convertToBlob({type:'image/webp',quality:CARD_THUMBNAIL_WEBP_QUALITY})
 }catch{return blob}
}
async function cacheLoadedCardThumbnail(path,image){
 const key=cardPhotoCacheKey(path,'thumb');
 if(!key||!image?.naturalWidth||!image?.naturalHeight)return false;
 const existing=await readCachedPhoto(key,'card_thumbnails');
 if(existing){const reduced=await makeCardThumbnail(existing);if(reduced!==existing)await writeCachedPhoto(key,reduced,'card_thumbnails');return true}
 if(photoBlobInflight.has(key))return photoBlobInflight.get(key);
 const task=(async()=>{
  let bitmap;
  try{
   if(typeof createImageBitmap!=='function'||typeof OffscreenCanvas==='undefined')return false;
   bitmap=await createImageBitmap(image);
   const max=CARD_THUMBNAIL_MAX_EDGE,scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height));
   const width=Math.max(1,Math.round(bitmap.width*scale));
   const height=Math.max(1,Math.round(bitmap.height*scale));
   const canvas=new OffscreenCanvas(width,height);
   const context=canvas.getContext('2d');
   if(!context)return false;
   context.drawImage(bitmap,0,0,width,height);
   const blob=await canvas.convertToBlob({type:'image/webp',quality:CARD_THUMBNAIL_WEBP_QUALITY});
   if(!blob?.size||!blob.type.startsWith('image/'))return false;
   await writeCachedPhoto(key,blob,'card_thumbnails');
   return Boolean(await readCachedPhoto(key,'card_thumbnails'));
  }catch(error){
   console.debug('Não foi possível gerar a miniatura local a partir da foto exibida.',error);
   return false;
  }finally{bitmap?.close?.()}
 })();
 photoBlobInflight.set(key,task);
 try{return await task}finally{if(photoBlobInflight.get(key)===task)photoBlobInflight.delete(key)}
}
async function makePhotoPreview(blob){
 try{
  if(!('createImageBitmap' in window)||!('OffscreenCanvas' in window))return blob;
  const bitmap=await createImageBitmap(blob),max=1280,scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height));
  if(scale>=1&&blob.size<240*1024){bitmap.close();return blob}
  const canvas=new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)));
  const context=canvas.getContext('2d');context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  return await canvas.convertToBlob({type:'image/webp',quality:.84})
 }catch{return blob}
}
async function photoCacheByteLimit(){
 try{const estimate=await navigator.storage?.estimate?.(),quota=Number(estimate?.quota)||0;return quota?Math.min(PHOTO_CACHE_MAX_BYTES,Math.max(64*1024*1024,Math.floor(quota*.4))):PHOTO_CACHE_MAX_BYTES}catch{return PHOTO_CACHE_MAX_BYTES}
}
async function pruneLocalCache(db){
 if(photoCachePrunePromise)return photoCachePrunePromise;
 photoCachePrunePromise=(async()=>{
  try{
   const readAll=name=>new Promise(resolve=>{const q=db.transaction(name).objectStore(name).getAll();q.onsuccess=()=>resolve(q.result||[]);q.onerror=()=>resolve([])});
   const [photos,thumbnails,previews,records,byteLimit]=await Promise.all([readAll('photos'),readAll('card_thumbnails'),readAll('photo_previews'),readAll('records'),photoCacheByteLimit()]);
   let photoBytes=photos.reduce((sum,item)=>sum+(item.blob?.size||0),0);
   photos.sort((a,b)=>(a.last_access_at||a.updated_at||0)-(b.last_access_at||b.updated_at||0));
   const removePhotos=[];while(photos.length>1000||photoBytes>256*1024*1024){const item=photos.shift();if(!item)break;photoBytes-=item.blob?.size||0;removePhotos.push(item.key);photoCachedKeys.delete(item.key)}
   let thumbnailBytes=thumbnails.reduce((sum,item)=>sum+(item.blob?.size||0),0);
   thumbnails.sort((a,b)=>(a.last_access_at||a.updated_at||0)-(b.last_access_at||b.updated_at||0));
   const removeThumbnails=[];while(thumbnails.length>PHOTO_CACHE_MAX_ITEMS||thumbnailBytes>byteLimit){const item=thumbnails.shift();if(!item)break;thumbnailBytes-=item.blob?.size||0;removeThumbnails.push(item.key);photoCachedKeys.delete(item.key)}
   let previewBytes=previews.reduce((sum,item)=>sum+(item.blob?.size||0),0);
   previews.sort((a,b)=>(a.last_access_at||a.updated_at||0)-(b.last_access_at||b.updated_at||0));
   const removePreviews=[];while(previews.length>300||previewBytes>128*1024*1024||(previews[0]&&Number(previews[0].expires_at||0)<=Date.now())){const item=previews.shift();if(!item)break;previewBytes-=item.blob?.size||0;removePreviews.push(item.key)}
   records.sort((a,b)=>(a.updated_at||0)-(b.updated_at||0));
   const removeRecords=[];while(records.length>80){const item=records.shift();if(item)removeRecords.push(item.key)}
   if(removePhotos.length||removeThumbnails.length||removePreviews.length||removeRecords.length){
    const tx=db.transaction(['photos','card_thumbnails','photo_previews','records'],'readwrite');
    removePhotos.forEach(key=>tx.objectStore('photos').delete(key));
    removeThumbnails.forEach(key=>tx.objectStore('card_thumbnails').delete(key));
    removePreviews.forEach(key=>tx.objectStore('photo_previews').delete(key));
    removeRecords.forEach(key=>tx.objectStore('records').delete(key))
   }
  }catch{}finally{photoCachePrunePromise=null}
 })();
 return photoCachePrunePromise
}
async function writeCachedPhoto(key,blob,storeName='photos'){
 const db=await openPhotoDb();if(!db||!blob)return;
 const optimized=storeName==='photo_previews'?await makePhotoPreview(blob):storeName==='card_thumbnails'?await makeCardThumbnail(blob):await makePhotoThumbnail(blob);
 await new Promise(resolve=>{try{
  const item={key,blob:optimized,updated_at:Date.now(),last_access_at:Date.now()};
  if(storeName==='photo_previews')item.expires_at=Date.now()+24*60*60*1000;
  const request=db.transaction(storeName,'readwrite').objectStore(storeName).put(item);
  request.onsuccess=()=>{photoCachedKeys.add(key);resolve()};request.onerror=()=>resolve()
 }catch{resolve()}});
 void pruneLocalCache(db)
}
function parseRecordCacheKey(key){
 const parts=String(key||'').split(':');
 if(parts[2]==='search'&&['people','vehicles'].includes(parts[3]))return{userId:parts[0],cityId:parts[1],table:parts[3],scope:'search:'+parts.slice(4).join(':')};
 if(['people','vehicles'].includes(parts[2])&&parts.length>=6)return{userId:parts[0],cityId:parts[1],table:parts[2],scope:'page:'+parts[3]+':'+parts[4]+':'+parts.slice(5).join(':')};
 return null;
}
async function readCachedRecords(key,{allowStale=false}={}){
 const useStale=allowStale||!navigator.onLine;
 const memory=recordMemoryCache.get(key);
 if(memory&&(memory.expires_at>Date.now()||useStale)){recordMemoryCache.delete(key);recordMemoryCache.set(key,memory);return memory}
 if(memory)recordMemoryCache.delete(key);
 const parsed=parseRecordCacheKey(key);if(!parsed)return null;
 const snapshot=await getCachedRecords({...parsed,withMetadata:true});
 if(!snapshot||!Array.isArray(snapshot.rows)||(!useStale&&Number(snapshot.expires_at||0)<=Date.now()))return null;
 const item={key,data:snapshot.rows,count:snapshot.count||snapshot.rows.length,updated_at:snapshot.updated_at||0,expires_at:snapshot.expires_at||0};
 recordMemoryCache.set(key,item);while(recordMemoryCache.size>80)recordMemoryCache.delete(recordMemoryCache.keys().next().value);
 return item;
}
async function writeCachedRecords(key,data,count,ttl=300000){
 if(!Array.isArray(data))return;
 const now=Date.now(),item={key,data,count,updated_at:now,expires_at:now+300000};
 if(Number.isFinite(ttl)&&ttl!==300000)item.expires_at=now+ttl;
 recordMemoryCache.set(key,item);while(recordMemoryCache.size>80)recordMemoryCache.delete(recordMemoryCache.keys().next().value);
 const parsed=parseRecordCacheKey(key);if(parsed)void cacheRecords({...parsed,rows:data,count,ttl});
}
async function clearPhotoCache(userId){
 const prefix=String(userId)+':';for(const key of recordMemoryCache.keys())if(String(key).startsWith(prefix))recordMemoryCache.delete(key);
 for(const [key,url] of photoUrls){if(key.startsWith(prefix)){if(url.startsWith('blob:'))URL.revokeObjectURL(url);legacyCardThumbnailUrls.delete(url);photoUrls.delete(key);photoUrlExpiresAt.delete(key)}}
 for(const key of photoCachedKeys)if(key.startsWith(prefix))photoCachedKeys.delete(key);
 const db=await openPhotoDb();if(!db)return;
 await new Promise(resolve=>{try{
  const tx=db.transaction(['photos','card_thumbnails','photo_previews','card_photo_refs','records'],'readwrite');
  for(const name of ['photos','card_thumbnails','photo_previews','card_photo_refs','records']){const store=tx.objectStore(name),request=store.getAllKeys();request.onsuccess=()=>{for(const key of request.result)if(String(key).startsWith(prefix))store.delete(key)}}
  tx.oncomplete=tx.onerror=()=>resolve()
 }catch{resolve()}})
}
function drivePhotoId(path){try{const value=String(path||'');if(value.startsWith('drive:'))return value.slice(6).trim();const url=new URL(value);if(url.hostname==='drive.google.com'||url.hostname==='docs.google.com')return url.searchParams.get('id')||url.pathname.match(/\/d\/([^/]+)/)?.[1]||'';return ''}catch{return ''}}
function externalPhotoUrl(path){try{const url=new URL(String(path||''));if(url.protocol!=='https:')return '';if(url.hostname==='drive.google.com'||url.hostname==='docs.google.com')return '';if(url.hostname==='storage.googleapis.com'||url.hostname.endsWith('.googleusercontent.com'))return url.href;return ''}catch{return ''}}
async function galleryPhotoUrls(paths,{thumbnail=false}={}){
  const unique=[...new Set((paths||[]).filter(Boolean).map(String))],urls=new Map(),pending=[],drivePending=[];
  const userId=state.session?.user?.id;if(!userId)return urls;
  await Promise.all(unique.map(async path=>{
    const key=thumbnail?cardPhotoCacheKey(path,'thumb'):userId+':'+path;
    const storeName=thumbnail?'card_thumbnails':'photos';
    if(photoUrls.has(key)){const cachedUrl=photoUrls.get(key),expiresAt=photoUrlExpiresAt.get(key);if(cachedUrl.startsWith('blob:')||!expiresAt||expiresAt>Date.now()+30000){urls.set(path,cachedUrl);return}photoUrls.delete(key);photoUrlExpiresAt.delete(key)}
    let cached=await readCachedPhoto(key,storeName);
    if(cached){if(thumbnail){const reduced=await makeCardThumbnail(cached);if(reduced!==cached){await writeCachedPhoto(key,reduced,storeName);cached=reduced}}const objectUrl=URL.createObjectURL(cached);photoUrls.set(key,objectUrl);photoCachedKeys.add(key);urls.set(path,objectUrl);return}
    if(thumbnail){
      const original=await readCachedPhoto(userId+':'+path);
      if(original){
        const reduced=await makeCardThumbnail(original);
        await writeCachedPhoto(key,reduced,'card_thumbnails');
        const saved=await readCachedPhoto(key,'card_thumbnails');
        if(saved){const objectUrl=URL.createObjectURL(saved);photoUrls.set(key,objectUrl);photoCachedKeys.add(key);urls.set(path,objectUrl);return}
      }
    }
    // Sem conexão, usa uma miniatura privada já armazenada no IndexedDB.
    if(!navigator.onLine){
      const cardKey=cardPhotoCacheKey(path,'thumb');
      const localThumbnail=cardKey?await readCachedPhoto(cardKey,'card_thumbnails'):null;
      if(localThumbnail){const objectUrl=URL.createObjectURL(localThumbnail);photoUrls.set(cardKey,objectUrl);photoCachedKeys.add(cardKey);urls.set(path,objectUrl)}
      return;
    }
    const external=externalPhotoUrl(path);if(external){
      if(!Capacitor.isNativePlatform()&&!thumbnail){urls.set(path,external);return}
      try{const response=await fetch(external,{cache:'no-store'});if(!response.ok)throw new Error('HTTP '+response.status);const receivedBlob=await response.blob();if(!receivedBlob.size||!receivedBlob.type.startsWith('image/'))throw new Error('Resposta não é uma imagem');const blob=thumbnail?await makeCardThumbnail(receivedBlob):receivedBlob;await writeCachedPhoto(key,blob,storeName);const objectUrl=URL.createObjectURL(blob);photoUrls.set(key,objectUrl);urls.set(path,objectUrl)}catch(error){console.warn('Falha ao carregar imagem externa no Android:',error)}
      return
    }
    const driveId=drivePhotoId(path);if(driveId)drivePending.push({path,id:driveId});else pending.push(path)
  }));
  for(let offset=0;offset<drivePending.length;offset+=6){
    await Promise.all(drivePending.slice(offset,offset+6).map(async item=>{
      const {path,id}=item;
      try{
        const variant=thumbnail?'&thumb=1':'';
        const response=await fetch(DRIVE_FUNCTION_URL+'/photo?id='+encodeURIComponent(id)+variant,{headers:{Authorization:'Bearer '+(state.session?.access_token||''),apikey:config.key},cache:'no-store'});
        if(!response.ok)throw new Error('Google Drive respondeu HTTP '+response.status);
        const receivedBlob=await response.blob();
        if(!receivedBlob.size||!receivedBlob.type.startsWith('image/'))throw new Error('O arquivo do Google Drive não retornou uma imagem válida.');
        const blob=thumbnail?await makeCardThumbnail(receivedBlob):receivedBlob;
        const key=thumbnail?cardPhotoCacheKey(path,'thumb'):userId+':'+path;
        const storeName=thumbnail?'card_thumbnails':'photos';
        await writeCachedPhoto(key,blob,storeName);
        const cached=await readCachedPhoto(key,storeName);
        const objectUrl=URL.createObjectURL(cached||blob);
        photoUrls.set(key,objectUrl);photoCachedKeys.add(key);urls.set(path,objectUrl);
      }catch(error){console.warn('Falha ao carregar foto privada do Google Drive:',error)}
    }));
  }
  const batches=[];for(let offset=0;offset<pending.length;offset+=100)batches.push(pending.slice(offset,offset+100));
  for(let offset=0;offset<batches.length;offset+=4){
    await Promise.all(batches.slice(offset,offset+4).map(async batch=>{
      const {data,error}=await state.client.storage.from('people-photos').createSignedUrls(batch,3600);
      if(error){
        const fallback=await Promise.all(batch.map(path=>state.client.storage.from('people-photos').createSignedUrl(path,3600)));
        await Promise.all(fallback.map(async(result,index)=>{const path=batch[index],url=result.error?'':result.data?.signedUrl||'';if(!url)return;const key=userId+':'+path;urls.set(path,url);photoUrls.set(key,url);photoUrlExpiresAt.set(key,Date.now()+3500*1000);if(Capacitor.isNativePlatform()&&isWifiForPhotoPrefetch())void cacheCityCardThumbnail(path,url)}));
        return
      }
      const signedByPath=new Map((data||[]).map((item,index)=>[String(item.path||batch[index]),item.error?'':item.signedUrl||'']));
      await Promise.all(batch.map(async path=>{
        const url=signedByPath.get(path)||'';if(!url)return;
        if(thumbnail){
          const key=cardPhotoCacheKey(path,'thumb');
          try{
            const response=await fetch(url,{mode:'cors',cache:'force-cache'});
            if(!response.ok)throw new Error('HTTP '+response.status);
            const receivedBlob=await response.blob();
            if(!receivedBlob.size||!receivedBlob.type.startsWith('image/'))throw new Error('Resposta não é uma imagem');
            const blob=await makeCardThumbnail(receivedBlob);
            await writeCachedPhoto(key,blob,'card_thumbnails');
            const saved=await readCachedPhoto(key,'card_thumbnails');
            const objectUrl=URL.createObjectURL(saved||blob);
            photoUrls.set(key,objectUrl);photoCachedKeys.add(key);urls.set(path,objectUrl);
          }catch(error){
            console.warn('Não foi possível criar a miniatura da foto privada; será exibido o original.',error);
            urls.set(path,url);
          }
          return;
        }
        const key=userId+':'+path;urls.set(path,url);photoUrls.set(key,url);photoUrlExpiresAt.set(key,Date.now()+3500*1000);
        if(Capacitor.isNativePlatform()&&isWifiForPhotoPrefetch())void cacheCityCardThumbnail(path,url)
      }))
    }))
  }
  return urls
}
async function galleryCardPhotoUrls(paths){
 const unique=[...new Set((paths||[]).filter(Boolean).map(String))],urls=new Map(),missing=[];
 await Promise.all(unique.map(async path=>{
  const cached=await resolveCachedCardPhoto(path,'');
  if(cached)urls.set(path,cached);
  else missing.push(path);
 }));
 if(missing.length){
  const originals=await galleryPhotoUrls(missing,{thumbnail:true});
  for(const path of missing)urls.set(path,originals.get(path)||'');
 }
 return urls;
}
async function galleryPhotoUrl(path){if(!path)return '';const urls=await galleryPhotoUrls([path]);return urls.get(String(path))||''}
async function cacheDisplayedPhoto(path,url){
  const userId=state.session?.user?.id;if(!userId||!path||!url||externalPhotoUrl(path))return;
  const key=userId+':'+path;if(photoCachedKeys.has(key)||photoBlobInflight.has(key))return photoBlobInflight.get(key);
  const pending=(async()=>{try{if(await readCachedPhoto(key)){photoCachedKeys.add(key);return}let response;
   const driveUrl=(()=>{try{const parsed=new URL(String(path));if(parsed.hostname==='drive.google.com')return parsed.searchParams.get('id')||parsed.pathname.match(/\/d\/([^/]+)/)?.[1]||''}catch{}return ''})();
   if(String(path).startsWith('drive:')||driveUrl){const driveId=String(path).startsWith('drive:')?String(path).slice(6):driveUrl;response=await fetch(DRIVE_FUNCTION_URL+'/photo?id='+encodeURIComponent(driveId),{headers:{Authorization:'Bearer '+(state.session?.access_token||''),apikey:config.key},cache:'no-store'})}
   else response=await fetch(url,{mode:'cors',cache:'force-cache'});if(!response.ok)return;const blob=await response.blob();if(blob.size&&blob.type.startsWith('image/')){await writeCachedPhoto(key,blob);void cacheCityCardThumbnail(path,url)}}catch{}})();
  photoBlobInflight.set(key,pending);try{await pending}finally{photoBlobInflight.delete(key)}
}

// Cards usam URL de objeto do IndexedDB. Assim, a foto só aparece depois de
// entrar no cache persistente e não precisa ser baixada novamente na próxima visita.
async function cacheCardPhotoRefs(entity,records,{replace=false}={}){
 const userId=state.session?.user?.id,cityId=state.activeCityId;
 if(!userId||!cityId||!['people','vehicles'].includes(entity)||!Array.isArray(records)||!records.length)return;
 const db=await openPhotoDb();if(!db)return;
 await new Promise(resolve=>{
  let tx;
  try{
   tx=db.transaction('card_photo_refs','readwrite');
   const store=tx.objectStore('card_photo_refs');
   for(const record of records){
    if(!record?.id)continue;
    const key=[userId,cityId,entity,String(record.id)].join(':');
    const request=store.get(key);
    request.onsuccess=()=>{
     const previous=replace?[]:(request.result?.photos||[]);
     const incoming=(record.photos||[]).filter(photo=>photo?.photo_path).map(photo=>({photo_path:String(photo.photo_path),is_cover:Boolean(photo.is_cover),crop_position:photo.crop_position||'50% 50%',created_at:photo.created_at||null,sort_order:photo.sort_order??null,id:photo.id||null}));
     const merged=new Map(previous.map(photo=>[photo.photo_path,photo]));
     for(const photo of incoming)merged.set(photo.photo_path,{...merged.get(photo.photo_path),...photo});
     const photos=[...merged.values()];
     if(photos.length||replace)store.put({key,user_id:userId,city_id:cityId,entity,record_id:String(record.id),photos,updated_at:Date.now()});
    };
   }
   tx.oncomplete=resolve;tx.onerror=tx.onabort=resolve;
  }catch{resolve()}
 });
}
async function persistCardPhotoCrop(photoId,cropPosition){
 const userId=state.session?.user?.id,cityId=state.activeCityId;
 if(!userId||!cityId||!photoId)return;
 const db=await openPhotoDb();if(!db)return;
 await new Promise(resolve=>{
  try{
   const tx=db.transaction('card_photo_refs','readwrite'),store=tx.objectStore('card_photo_refs'),request=store.getAll();
   request.onsuccess=()=>{
    for(const item of request.result||[]){
     if(item.user_id!==userId||item.city_id!==cityId)continue;
     let changed=false;
     const photos=(item.photos||[]).map(photo=>{
      if(String(photo.id)!==String(photoId))return photo;
      changed=true;return {...photo,crop_position:cropPosition};
     });
     if(changed)store.put({...item,photos,updated_at:Date.now()});
    }
   };
   tx.oncomplete=tx.onerror=tx.onabort=resolve;
  }catch{resolve()}
 });
}
async function readCardPhotoRefs(entity,records){
 const userId=state.session?.user?.id,cityId=state.activeCityId;
 if(!userId||!cityId||!Array.isArray(records)||!records.length)return new Map();
 const db=await openPhotoDb();if(!db)return new Map();
 return new Promise(resolve=>{
  try{
   const tx=db.transaction('card_photo_refs','readonly'),store=tx.objectStore('card_photo_refs'),result=new Map();
   for(const record of records){
    if(!record?.id)continue;
    const key=[userId,cityId,entity,String(record.id)].join(':');
    const request=store.get(key);
    request.onsuccess=()=>{
     const item=request.result;
     if(item&&item.user_id===userId&&item.city_id===cityId&&item.entity===entity)result.set(String(item.record_id),item.photos||[]);
    };
   }
   tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>resolve(new Map());
  }catch{resolve(new Map())}
 });
}
function cardPhotoCacheKey(path,kind='thumb'){
 const userId=state.session?.user?.id,cityId=state.activeCityId;
 const versionedKind=kind==='thumb'?'thumb-v2':kind;
 return userId&&cityId&&path?userId+':'+cityId+':card-'+versionedKind+':'+String(path):''
}
async function resolveCachedCardPhoto(path,url){
 url=url||'';
 const userId=state.session?.user?.id,key=cardPhotoCacheKey(path,'thumb');
 if(!userId||!path||!key)return url||'';
 const current=photoUrls.get(key);
 if(current?.startsWith('blob:')){
  if(legacyCardThumbnailUrls.has(current)&&navigator.onLine){
   photoUrls.delete(key);URL.revokeObjectURL(current);legacyCardThumbnailUrls.delete(current);
  }else return current;
 }
 let cached=await readCachedPhoto(key,'card_thumbnails');
 if(cached){const reduced=await makeCardThumbnail(cached);if(reduced!==cached){await writeCachedPhoto(key,reduced,'card_thumbnails');cached=reduced}const objectUrl=URL.createObjectURL(cached);photoUrls.set(key,objectUrl);photoCachedKeys.add(key);return objectUrl}
 // Mantém a última miniatura v1 como fallback offline. Ela nunca é copiada
 // para a chave v2: assim não congela uma imagem 480 px em cache de alta resolução.
 if(!navigator.onLine){
  const legacyKey=userId+':'+String(state.activeCityId||'')+':card-thumb:'+String(path);
  const legacy=await readCachedPhoto(legacyKey,'card_thumbnails');
  if(legacy){
   const objectUrl=URL.createObjectURL(legacy);
   legacyCardThumbnailUrls.add(objectUrl);photoUrls.set(key,objectUrl);photoCachedKeys.add(key);
   return objectUrl;
  }
  return '';
 }
 // A leitura local sempre acontece primeiro. Sem URL assinada, não tenta rede.
 if(!url)return '';
 if(photoBlobInflight.has(key)){await photoBlobInflight.get(key);return photoUrls.get(key)||''}
 const pending=(async()=>{
  try{
   const response=await fetch(url,{mode:'cors',cache:'force-cache'});if(!response.ok)return '';
   const receivedBlob=await response.blob();if(!receivedBlob.size||!receivedBlob.type.startsWith('image/'))return '';
   const blob=await makeCardThumbnail(receivedBlob);
   await writeCachedPhoto(key,blob,'card_thumbnails');
   const thumbnail=await readCachedPhoto(key,'card_thumbnails');
   const objectUrl=URL.createObjectURL(thumbnail||blob);const previous=photoUrls.get(key);
   if(previous?.startsWith('blob:'))URL.revokeObjectURL(previous);photoUrls.set(key,objectUrl);photoCachedKeys.add(key);return objectUrl
  }catch{return ''}
 })();
 photoBlobInflight.set(key,pending);try{return await pending||''}finally{photoBlobInflight.delete(key)}
}
async function resolveCachedCardPreview(path,url){
 const key=cardPhotoCacheKey(path,'preview');
 if(!key||!path)return '';
 const current=photoUrls.get(key);if(current?.startsWith('blob:'))return current;
 const cached=await readCachedPhoto(key,'photo_previews');
 if(cached){const objectUrl=URL.createObjectURL(cached);photoUrls.set(key,objectUrl);return objectUrl}
 // A prévia maior é temporária e só deve ser baixada quando houver conexão.
 if(!url||!navigator.onLine)return '';
 if(photoBlobInflight.has(key)){await photoBlobInflight.get(key);return photoUrls.get(key)||''}
 const pending=(async()=>{
  try{
   if(String(path).startsWith('drive:')){
    const response=await fetch(DRIVE_FUNCTION_URL+'/photo?id='+encodeURIComponent(path.slice(6)),{headers:{Authorization:'Bearer '+(state.session?.access_token||''),apikey:config.key},cache:'no-store'});
    if(!response.ok)return '';const blob=await response.blob();if(!blob.size||!blob.type.startsWith('image/'))return '';
    const preview=await makePhotoPreview(blob);await writeCachedPhoto(key,preview,'photo_previews');
    const objectUrl=URL.createObjectURL(preview);photoUrls.set(key,objectUrl);return objectUrl
   }
   const signed=await state.client.storage.from('people-photos').createSignedUrl(path,3600);
   if(signed.error||!signed.data?.signedUrl)return '';
   const response=await fetch(signed.data.signedUrl,{mode:'cors',cache:'force-cache'});if(!response.ok)return '';
   const blob=await response.blob();if(!blob.size||!blob.type.startsWith('image/'))return '';
   const preview=await makePhotoPreview(blob);await writeCachedPhoto(key,preview,'photo_previews');
   const objectUrl=URL.createObjectURL(preview);const previous=photoUrls.get(key);
   if(previous?.startsWith('blob:'))URL.revokeObjectURL(previous);photoUrls.set(key,objectUrl);return objectUrl
  }catch{return ''}
 })();
 photoBlobInflight.set(key,pending);try{return await pending||''}finally{photoBlobInflight.delete(key)}
}
let nativeNetworkType='unknown',nativeNetworkListenerRegistered=false;
async function refreshOfflineNetworkStatus(){
 if(Capacitor.isNativePlatform()){
  try{
   const {Network}=await import('@capacitor/network');
   const status=await Network.getStatus();
   nativeNetworkType=String(status.connectionType||'unknown').toLowerCase();
   if(!nativeNetworkListenerRegistered){
    await Network.addListener('networkStatusChange',next=>{
     nativeNetworkType=String(next.connectionType||'unknown').toLowerCase();
     updatePhotoOfflineReadiness();updateOfflineDataReadiness();
     if(isWifiForPhotoPrefetch()){scheduleCityOfflineSnapshotSync();scheduleCityPhotoPrefetch()}
    });
    nativeNetworkListenerRegistered=true;
   }
  }catch(error){nativeNetworkType='unknown';console.warn('Não foi possível confirmar o tipo de rede no Android.',error)}
 }else nativeNetworkType='unknown';
 updatePhotoOfflineReadiness();updateOfflineDataReadiness();
 if(isWifiForPhotoPrefetch()){scheduleCityOfflineSnapshotSync();scheduleCityPhotoPrefetch()}
 return isWifiForPhotoPrefetch();
}
function isWifiForPhotoPrefetch(){
 const connection=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
 // Política fail-closed: só iniciar transferências volumosas quando o dispositivo confirmar Wi-Fi.
 // No APK, a confirmação vem do plugin nativo de rede; no PWA, da Network Information API.
 const wifi=Capacitor.isNativePlatform()?nativeNetworkType==='wifi':String(connection?.type||'').toLowerCase()==='wifi';
 return navigator.onLine&&wifi&&!connection?.saveData;
}
async function cacheCityCardThumbnail(path,url=''){
 const key=cardPhotoCacheKey(path,'thumb');
 if(!key||!path)return false;
 const existing=await readCachedPhoto(key,'card_thumbnails');
 if(existing){const reduced=await makeCardThumbnail(existing);if(reduced!==existing)await writeCachedPhoto(key,reduced,'card_thumbnails');return true}
 // A galeria nativa pode já ter baixado a imagem original. Gera a miniatura localmente e evita uma segunda transferência.
 const originalKey=String(state.session?.user?.id||'')+':'+String(path),original=originalKey!==':'?await readCachedPhoto(originalKey):null;
 if(original){await writeCachedPhoto(key,await makeCardThumbnail(original),'card_thumbnails');return !!await readCachedPhoto(key,'card_thumbnails')}
 if(!isWifiForPhotoPrefetch())return false;
 if(photoBlobInflight.has(key)){await photoBlobInflight.get(key);return !!await readCachedPhoto(key,'card_thumbnails')}
 const pending=(async()=>{
  try{
   let response,driveId='';
   const source=String(path);
   if(source.startsWith('drive:'))driveId=source.slice(6);
   else{try{const parsed=new URL(source);if(parsed.hostname==='drive.google.com')driveId=parsed.searchParams.get('id')||parsed.pathname.match(/\/d\/([^/]+)/)?.[1]||''}catch{}}
   if(driveId){
    response=await fetch(DRIVE_FUNCTION_URL+'/photo?id='+encodeURIComponent(driveId)+'&thumb=1',{headers:{Authorization:'Bearer '+(state.session?.access_token||''),apikey:config.key},cache:'no-store'});
   }else{
    let downloadUrl=String(url||'');
    if(!downloadUrl){
     if(/^https?:\/\//i.test(source))downloadUrl=source;
     else{
      const signed=await state.client.storage.from('people-photos').createSignedUrl(source,3600);
      if(signed.error||!signed.data?.signedUrl)throw signed.error||new Error('Não foi possível gerar o link da foto.');
      downloadUrl=signed.data.signedUrl;
     }
    }
    response=await fetch(downloadUrl,{mode:'cors',cache:'force-cache'});
   }
   if(!response.ok)throw new Error('Servidor retornou HTTP '+response.status);
   const receivedBlob=await response.blob();
   if(!receivedBlob.size||!receivedBlob.type.startsWith('image/')||receivedBlob.type==='image/svg+xml')throw new Error('O arquivo recebido não é uma imagem válida.');
   const blob=await makeCardThumbnail(receivedBlob);
   await writeCachedPhoto(key,blob,'card_thumbnails');
   return !!await readCachedPhoto(key,'card_thumbnails');
  }catch(error){console.warn('Falha ao baixar miniatura do cadastro.',{path,error});return false}
 })();
 photoBlobInflight.set(key,pending);
 try{return await pending}finally{photoBlobInflight.delete(key)}
}
const cityOfflineSyncRuns=new Map(),cityOfflineSyncProgress=new Map(),cityOfflineSyncLastRun=new Map(),cityOfflineMetaLoads=new Set(),cityOfflineMetaChecked=new Set();
let cityOfflineSyncTimer=null;
function cityOfflinePreferenceKey(userId=state.session?.user?.id,cityId=state.activeCityId){
 return userId&&cityId?'cadastro-offline-download-v1:'+userId+':'+cityId:'';
}
function isCityOfflineDownloadEnabled(){
 const key=cityOfflinePreferenceKey();if(!key)return false;
 try{return localStorage.getItem(key)==='enabled'}catch{return false}
}
function getCityOfflineDownloadState(){
 const key=(state.session?.user?.id||'')+':'+(state.activeCityId||'');
 return {enabled:isCityOfflineDownloadEnabled(),wifi:isWifiForPhotoPrefetch(),progress:cityOfflineSyncProgress.get(key)||null};
}
function updateOfflineDataReadiness(){
 const detail=getCityOfflineDownloadState();
 window.dispatchEvent(new CustomEvent('app:offline-download-progress',{detail}));
}
function enableCityOfflineDownload(){
 if(!state.session?.user?.id||!state.activeCityId){toast('Entre no aplicativo e selecione uma cidade antes de preparar os dados offline.');return}
 if(!isWifiForPhotoPrefetch()){toast('O download completo só começa quando o aparelho estiver conectado a uma rede Wi-Fi confirmada.');updateOfflineDataReadiness();return}
 const key=cityOfflinePreferenceKey(),runKey=state.session.user.id+':'+state.activeCityId;
 try{localStorage.setItem(key,'enabled')}catch{toast('Não foi possível salvar a preferência neste dispositivo.');return}
 cityOfflineSyncProgress.set(runKey,{status:'syncing',people:0,vehicles:0,current:0,total:0,entityLabel:'inicializando',photosReady:false,startedAt:Date.now(),phaseStartedAt:Date.now(),updatedAt:Date.now()});
 updateOfflineDataReadiness();
 void syncCityOfflineSnapshot({force:true}).then(progress=>{
  if(progress?.status==='ready')toast('Dados de indivíduos, veículos, vínculos e fotos preparados para uso offline.');
  else if(progress?.status==='partial')toast(progress.error||'A preparação foi interrompida. Conecte-se ao Wi-Fi e tente novamente.');
 }).catch(error=>{
  const progress=cityOfflineSyncProgress.get(runKey)||{};
  cityOfflineSyncProgress.set(runKey,{...progress,status:'partial',error:error?.message||'Não foi possível preparar os dados offline.'});
  updateOfflineDataReadiness();
  toast(error?.message||'Não foi possível preparar os dados offline.');
 });
}
function disableCityOfflineDownload(){
 const key=cityOfflinePreferenceKey();if(key){try{localStorage.removeItem(key)}catch{}}
 updateOfflineDataReadiness();
 toast('Novos downloads automáticos foram desativados. Os dados já armazenados permanecem no aparelho.');
}
function scheduleCityOfflineSnapshotSync(force=false){
 const userId=state.session?.user?.id,cityId=state.activeCityId;
 if(!isCityOfflineDownloadEnabled()||!isWifiForPhotoPrefetch()||!userId||!cityId||!state.client)return;
 if(cityOfflineSyncTimer!==null)clearTimeout(cityOfflineSyncTimer);
 cityOfflineSyncTimer=setTimeout(()=>{cityOfflineSyncTimer=null;void syncCityOfflineSnapshot({force}).catch(error=>console.warn('Falha ao preparar os dados offline da cidade.',error))},force?50:1200);
}
async function syncCityOfflineSnapshot({force=false}={}){
 const userId=state.session?.user?.id,cityId=state.activeCityId;
 if(!isCityOfflineDownloadEnabled())return;
 if(!userId||!cityId)throw new Error('Entre no aplicativo e selecione uma cidade antes de preparar os dados offline.');
 if(!state.client)throw new Error('A conexão com o banco de dados ainda não está pronta. Aguarde alguns segundos e tente novamente.');
 if(!isWifiForPhotoPrefetch())throw new Error('O download foi pausado porque o aparelho não está em uma rede Wi-Fi confirmada.');
 const runKey=userId+':'+cityId;
 if(cityOfflineSyncRuns.has(runKey))return cityOfflineSyncRuns.get(runKey);
 const progress=cityOfflineSyncProgress.get(runKey)||{status:'syncing',people:0,vehicles:0,current:0,total:0,entityLabel:'verificando armazenamento',photosReady:false,updatedAt:Date.now()};
 progress.status='syncing';progress.entityLabel='verificando armazenamento';cityOfflineSyncProgress.set(runKey,progress);updateOfflineDataReadiness();
 const last=cityOfflineSyncLastRun.get(runKey)||0;
 const [peopleMeta,vehicleMeta]=await Promise.all([
  getCachedRecords({userId,cityId,table:'people',scope:'offline-sync-meta'}),
  getCachedRecords({userId,cityId,table:'vehicles',scope:'offline-sync-meta'})
 ]);
 const metaComplete=peopleMeta?.[0]?.completed&&vehicleMeta?.[0]?.completed;
 const completedAt=Math.min(Number(peopleMeta?.[0]?.completedAt||0),Number(vehicleMeta?.[0]?.completedAt||0));
 const photosPending=isWifiForPhotoPrefetch()&&(!peopleMeta?.[0]?.photosReady||!vehicleMeta?.[0]?.photosReady);
 if(!force&&metaComplete&&Date.now()-Math.max(last,completedAt)<10*60*1000&&!photosPending){
  cityOfflineSyncLastRun.set(runKey,Math.max(last,completedAt));
  const meta=peopleMeta[0];
  cityOfflineSyncProgress.set(runKey,{status:'ready',people:Number(meta.people??peopleMeta[0].count??0),vehicles:Number(meta.vehicles??vehicleMeta[0].count??0),photosReady:Boolean(peopleMeta[0].photosReady&&vehicleMeta[0].photosReady),updatedAt:completedAt});
  updateOfflineDataReadiness();return;
 }
 Object.assign(progress,{status:'syncing',people:0,vehicles:0,current:0,total:0,entityLabel:'indivíduos',photosReady:false,startedAt:progress.startedAt||Date.now(),phaseStartedAt:Date.now(),updatedAt:Date.now()});
 cityOfflineSyncProgress.set(runKey,progress);updateOfflineDataReadiness();
 const run=(async()=>{
  const generation=String(Date.now()),pageSize=100;let allPhotosReady=true;
  for(const entity of ['people','vehicles']){
   const isPeople=entity==='people',label=isPeople?'indivíduos':'veículos';
   progress.entityLabel=label;progress.current=0;progress.total=0;progress.phaseStartedAt=Date.now();updateOfflineDataReadiness();
   let lastId=null,pageIndex=0,entityComplete=true,totalCount=0,downloadedCount=0;
   const initialCount=await state.client.from(entity).select('id',{count:'exact',head:true}).eq('city_id',cityId).is('archived_at',null);
   if(initialCount.error)throw initialCount.error;
   totalCount=Number(initialCount.count);
   if(!Number.isSafeInteger(totalCount)||totalCount<0)throw new Error('Não foi possível confirmar a quantidade total de '+label+' da cidade. A sincronização não será marcada como concluída.');
   progress.total=totalCount;progress.current=0;updateOfflineDataReadiness();
   while(isCityOfflineDownloadEnabled()&&isWifiForPhotoPrefetch()&&state.session?.user?.id===userId&&state.activeCityId===cityId){
    let query=state.client.from(entity).select('*').eq('city_id',cityId).is('archived_at',null).order('id').limit(pageSize);
    if(lastId!==null)query=query.gt('id',lastId);
    const result=await query;
    if(result.error)throw result.error;
    const records=result.data||[];
    if(!records.length)break;
    if(!await cacheRecords({userId,cityId,table:entity,scope:'page:offline-snapshot:'+generation+':'+pageIndex,rows:records,count:totalCount||records.length,ttl:30*24*60*60*1000}))throw new Error('O armazenamento local recusou o lote de '+label+'. Libere espaço no aparelho e tente novamente.');
    downloadedCount+=records.length;pageIndex++;
    if(isPeople)progress.people=downloadedCount;else progress.vehicles=downloadedCount;
    progress.current=downloadedCount;
    const ids=records.map(record=>record.id),byId=new Map(ids.map(id=>[String(id),[]]));
    const unified=await state.client.from('record_photos').select('id,entity_id,photo_path,is_cover,crop_position,created_at').eq('entity',entity).in('entity_id',ids).order('created_at',{ascending:true});
    if(!unified.error)for(const photo of unified.data||[])byId.get(String(photo.entity_id))?.push(photo);
    const legacyTable=isPeople?'person_photos':'vehicle_photos',foreignKey=isPeople?'person_id':'vehicle_id';let legacy=[];
    for(const columns of ['photo_path,created_at,sort_order,'+foreignKey,'photo_path,created_at,'+foreignKey,'photo_path,'+foreignKey]){
     const response=await state.client.from(legacyTable).select(columns).in(foreignKey,ids);
     if(!response.error){legacy=response.data||[];break}
    }
    for(const photo of legacy){const group=byId.get(String(photo[foreignKey]));if(group)group.push({...photo,is_cover:Boolean(photo.is_cover)})}
    for(const record of records){const sources=byId.get(String(record.id))||[];if(record.photo_path)sources.push({photo_path:record.photo_path,is_cover:false,crop_position:record.photo_position||'50% 50%'});record.photos=normalizeRecordPhotos(sources,record.photo_path)}
    await cacheCardPhotoRefs(entity,records,{replace:true});
    const photoPaths=[...new Set(records.flatMap(record=>(record.photos||[]).map(photo=>String(photo.photo_path||'')).filter(Boolean)))];
    if(isWifiForPhotoPrefetch()&&photoPaths.length){
     const urls=await galleryPhotoUrls(photoPaths);
     for(let i=0;i<photoPaths.length;i+=6){
      if(!isWifiForPhotoPrefetch()){allPhotosReady=false;break}
      await Promise.all(photoPaths.slice(i,i+6).map(async path=>{const url=urls.get(path)||'';if(!url){allPhotosReady=false;return}await cacheDisplayedPhoto(path,url);if(!await readCachedPhoto(userId+':'+path))allPhotosReady=false}));
     }
    }else if(photoPaths.length)allPhotosReady=false;
    if(isPeople){
     const links=await state.client.from('person_vehicle_links').select('id,person_id,vehicle_id,relation,notes,active,created_at,vehicles(id,plate,make,model,color,archived_at,photo_path)').in('person_id',ids).order('created_at',{ascending:false});
     if(links.error)throw links.error;
     const grouped=new Map(ids.map(id=>[String(id),[]]));for(const link of links.data||[])grouped.get(String(link.person_id))?.push(link);
     await Promise.all(ids.map(id=>cacheRecords({userId,cityId,table:'person_vehicle_links',scope:'detail-links:people:'+id,rows:grouped.get(String(id))||[],ttl:30*24*60*60*1000})));
     const relations=await state.client.from('person_relationships').select('id,person_a_id,person_b_id,relationship_type,notes,active,created_by,created_at').eq('active',true).eq('city_id',cityId).or('person_a_id.in.('+ids.join(',')+'),person_b_id.in.('+ids.join(',')+')');
     if(relations.error)throw relations.error;
     const groups=new Map(ids.map(id=>[String(id),[]]));for(const relation of relations.data||[]){if(groups.has(String(relation.person_a_id)))groups.get(String(relation.person_a_id)).push(relation);if(groups.has(String(relation.person_b_id)))groups.get(String(relation.person_b_id)).push(relation)}
     await Promise.all(ids.map(id=>cacheRecords({userId,cityId,table:'person_relationships',scope:'detail-relationships:people:'+id,rows:groups.get(String(id))||[],ttl:30*24*60*60*1000})));
    }else{
     const links=await state.client.from('person_vehicle_links').select('id,person_id,vehicle_id,relation,notes,active,created_at,people(id,full_name,cpf_digits,rg,archived_at,photo_path)').in('vehicle_id',ids).order('created_at',{ascending:false});
     if(links.error)throw links.error;
     const grouped=new Map(ids.map(id=>[String(id),[]]));for(const link of links.data||[])grouped.get(String(link.vehicle_id))?.push(link);
     await Promise.all(ids.map(id=>cacheRecords({userId,cityId,table:'person_vehicle_links',scope:'detail-links:vehicles:'+id,rows:grouped.get(String(id))||[],ttl:30*24*60*60*1000})));
    }
    lastId=records[records.length-1].id;
    updateOfflineDataReadiness();
    if(records.length<pageSize)break;
   }
   if(!isCityOfflineDownloadEnabled()||!isWifiForPhotoPrefetch()||state.session?.user?.id!==userId||state.activeCityId!==cityId)entityComplete=false;
   if(entityComplete){
    const finalCount=await state.client.from(entity).select('id',{count:'exact',head:true}).eq('city_id',cityId).is('archived_at',null);
    if(finalCount.error)throw finalCount.error;
    const expected=Number(finalCount.count);
    if(!Number.isSafeInteger(expected)||downloadedCount!==expected||downloadedCount!==totalCount){
     throw new Error('A conferência de '+label+' não fechou: '+downloadedCount+' baixados, '+totalCount+' no início e '+expected+' no final. Os dados não serão marcados como completos. Tente novamente com a cidade sem alterações durante o download.');
    }
    await pruneCachedRecordSnapshots({userId,cityId,table:entity,generation});
    await cacheRecords({userId,cityId,table:entity,scope:'offline-sync-meta',rows:[{completed:true,photosReady:allPhotosReady,completedAt:Date.now(),count:downloadedCount,verifiedCount:expected}],ttl:30*24*60*60*1000});
   }else throw new Error('A conexão foi interrompida antes de concluir a sincronização de '+label+'.');
  }
  progress.photosReady=allPhotosReady;progress.updatedAt=Date.now();progress.status=allPhotosReady?'ready':'partial';if(!allPhotosReady)progress.error='Os cadastros foram baixados, mas algumas fotos não puderam ser armazenadas. Tente novamente pelo Wi-Fi.';cityOfflineSyncLastRun.set(runKey,Date.now());
  const meta={completed:true,photosReady:allPhotosReady,completedAt:Date.now(),people:progress.people,vehicles:progress.vehicles};
  await Promise.all(['people','vehicles'].map(table=>cacheRecords({userId,cityId,table,scope:'offline-sync-meta',rows:[meta],ttl:30*24*60*60*1000})));
  return progress;
 })().catch(error=>{progress.status='partial';progress.error=error?.message||'Falha na sincronização';console.warn('Sincronização integral dos dados offline incompleta.',error);return progress})
 .finally(()=>{cityOfflineSyncRuns.delete(runKey);updateOfflineDataReadiness();updateOfflineStatus()});
 cityOfflineSyncRuns.set(runKey,run);return run;
}

const cityPhotoPrefetchRuns=new Map(),cityPhotoPrefetchReruns=new Set();
let cityPhotoPrefetchTimer=null;
function scheduleCityPhotoPrefetch(){
 if(!isCityOfflineDownloadEnabled()||!isWifiForPhotoPrefetch()||!state.session?.user?.id||!state.activeCityId||!state.client)return;
 if(cityPhotoPrefetchTimer!==null)clearTimeout(cityPhotoPrefetchTimer);
 cityPhotoPrefetchTimer=setTimeout(()=>{cityPhotoPrefetchTimer=null;void prefetchCityCardThumbnails()},700);
}
async function prefetchCityCardThumbnails(){
 const userId=state.session?.user?.id,cityId=state.activeCityId;
 if(!isCityOfflineDownloadEnabled()||!userId||!cityId||!state.client||!isWifiForPhotoPrefetch())return;
 const runKey=userId+':'+cityId;
 if(cityPhotoPrefetchRuns.has(runKey)){cityPhotoPrefetchReruns.add(runKey);return cityPhotoPrefetchRuns.get(runKey)}
 const progress={status:'loading',phase:'listing',total:0,cached:0,failed:0,records:0,withPhoto:0,errors:[]};
 cityPhotoPrefetchProgress.set(runKey,progress);updatePhotoOfflineReadiness();
 const run=(async()=>{
  const connection=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
  const type=String(connection?.effectiveType||''),chunkSize=connection?.saveData?1:['slow-2g','2g'].includes(type)?1:type==='3g'?3:4;
  const pageSize=100;let complete=true;
  for(const entity of ['people','vehicles']){
   let offset=0;
   while(isWifiForPhotoPrefetch()&&state.session?.user?.id===userId&&state.activeCityId===cityId){
    const {data,error}=await state.client.from(entity).select('id,photo_path').eq('city_id',cityId).is('archived_at',null).order('id').range(offset,offset+pageSize-1);
    if(error){complete=false;progress.errors.push('Consulta de '+(entity==='people'?'indivíduos':'veículos')+': '+(error.message||error.code||'erro de consulta'));console.warn('Não foi possível listar os cadastros para pré-carregar as miniaturas.',{entity,error});updatePhotoOfflineReadiness();break}
    const records=data||[];
    if(!records.length)break;
    progress.records+=records.length;progress.phase='resolving';updatePhotoOfflineReadiness();
    try{
     await galleryPhotosForRecords(entity,records,{coverOnly:true});
     const cardsWithPhoto=[];
     for(const record of records){
      const cover=record.prefetchCover||record.photos?.find(photo=>photo.is_cover)||record.photos?.[0];
      if(cover?.photo_path)cardsWithPhoto.push({path:String(cover.photo_path),url:cover.url||''});
      else if(Number(record.photo_count||0)>0){progress.total++;progress.failed++;complete=false}
     }
     progress.total+=cardsWithPhoto.length;progress.withPhoto+=cardsWithPhoto.length;
     const grouped=new Map();
     for(const item of cardsWithPhoto){
      const group=grouped.get(item.path)||{...item,cardCount:0};
      group.cardCount++;if(!group.url&&item.url)group.url=item.url;grouped.set(item.path,group);
     }
     const missing=[];
     for(const item of grouped.values()){
      const key=cardPhotoCacheKey(item.path,'thumb');
      if(key&&await readCachedPhoto(key,'card_thumbnails'))progress.cached+=item.cardCount;
      else missing.push(item);
     }
     progress.phase='downloading';updatePhotoOfflineReadiness();
     for(let i=0;i<missing.length&&isWifiForPhotoPrefetch();i+=chunkSize){
      const batch=missing.slice(i,i+chunkSize);
      const results=await Promise.all(batch.map(item=>cacheCityCardThumbnail(item.path,item.url)));
      results.forEach((ok,index)=>{const count=batch[index].cardCount;if(ok)progress.cached+=count;else{progress.failed+=count;complete=false}});
      const failed=batch.filter((item,index)=>!results[index]);
      if(failed.length)console.warn('Algumas miniaturas ainda não foram armazenadas.',{entity,failed:failed.length,cards:failed.reduce((sum,item)=>sum+item.cardCount,0)});
      updatePhotoOfflineReadiness();
      if(type==='3g'||['slow-2g','2g'].includes(type))await new Promise(resolve=>setTimeout(resolve,180));
     }
     if(progress.cached+progress.failed<progress.total||(!navigator.onLine&&missing.length))complete=false;
    }catch(error){complete=false;progress.errors.push('Fotos de '+(entity==='people'?'indivíduos':'veículos')+': '+(error?.message||'falha ao consultar ou gerar links'));console.warn('Falha ao preparar as miniaturas dos cadastros.',{entity,offset,error});updatePhotoOfflineReadiness()}
    if(records.length<pageSize)break;
    offset+=pageSize;
   }
   if(!isWifiForPhotoPrefetch()||state.session?.user?.id!==userId||state.activeCityId!==cityId){complete=false;break}
  }
  progress.status=complete&&isWifiForPhotoPrefetch()&&progress.failed===0?(progress.total?'ready':'empty'):(progress.total===0&&progress.errors.length?'error':'partial');
 })().catch(error=>{progress.errors.push(error?.message||'falha inesperada');progress.status=progress.total===0?'error':'partial';console.warn('Pré-carregamento das miniaturas da cidade interrompido.',error)})
 .finally(()=>{
  updatePhotoOfflineReadiness();
  cityPhotoPrefetchRuns.delete(runKey);
  if(cityPhotoPrefetchReruns.delete(runKey)&&state.session?.user?.id===userId&&state.activeCityId===cityId&&isWifiForPhotoPrefetch())scheduleCityPhotoPrefetch();
 });
 cityPhotoPrefetchRuns.set(runKey,run);
 return run;
}
async function retryCardPhotoImage(image){
  const frame=image.closest('.card-photo-cover,.card-photo-thumbnail');if(!frame)return;
  const attempt=Number(image.dataset.photoRetry||0);
  if(attempt>=3){frame.classList.remove('is-photo-loading');frame.classList.add('is-photo-error');return}
  image.dataset.photoRetry=String(attempt+1);
  await new Promise(resolve=>setTimeout(resolve,350*(attempt+1)));
  if(!image.isConnected)return;
  const path=image.dataset.cachePhotoPath||'',userId=state.session?.user?.id;
  if(!path||!userId||externalPhotoUrl(path)){frame.classList.remove('is-photo-loading');frame.classList.add('is-photo-error');return}
  try{
    let response;
    if(path.startsWith('drive:'))response=await fetch(DRIVE_FUNCTION_URL+'/photo?id='+encodeURIComponent(path.slice(6)),{headers:{Authorization:'Bearer '+(state.session?.access_token||''),apikey:config.key},cache:'no-store'});
    else{const {data,error}=await state.client.storage.from('people-photos').createSignedUrl(path,3600);if(error||!data?.signedUrl)throw error||new Error('Não foi possível atualizar o acesso à foto.');response=await fetch(data.signedUrl,{cache:'no-store'})}
    if(!response.ok)throw new Error('A foto ainda não respondeu.');
    const blob=await response.blob();if(!blob.size||!blob.type.startsWith('image/'))throw new Error('A resposta não contém uma imagem válida.');
    const key=userId+':'+path,old=photoUrls.get(key);if(old?.startsWith('blob:'))URL.revokeObjectURL(old);
    await writeCachedPhoto(key,blob);const objectUrl=URL.createObjectURL(blob);photoUrls.set(key,objectUrl);image.src=objectUrl
  }catch{
    if(Number(image.dataset.photoRetry||0)>=3){frame.classList.remove('is-photo-loading');frame.classList.add('is-photo-error')}
    else setTimeout(()=>{if(image.isConnected)void retryCardPhotoImage(image)},250)
  }
}
document.addEventListener('load',event=>{const image=event.target;if(!(image instanceof HTMLImageElement))return;image.closest('.card-photo-cover,.card-photo-thumbnail')?.classList.remove('is-photo-loading','is-photo-error');delete image.dataset.photoRetry;if(image.dataset.cachePhotoPath)void cacheDisplayedPhoto(image.dataset.cachePhotoPath,image.currentSrc||image.src)},true);
document.addEventListener('error',event=>{const image=event.target;if(!(image instanceof HTMLImageElement))return;const frame=image.closest('.card-photo-cover,.card-photo-thumbnail');if(frame){frame.classList.add('is-photo-loading');void retryCardPhotoImage(image)}},true)

async function signedPhoto(path){if(!path)return '';const urls=await galleryPhotoUrls([path]);const url=urls.get(String(path))||'';if(!url)return '';if(url.startsWith('blob:')||!Capacitor.isNativePlatform())return url;try{const response=await fetch(url,{cache:'no-store'});if(!response.ok)return '';const blob=await response.blob();if(!blob.size||!blob.type.startsWith('image/'))return '';const key=state.session.user.id+':'+path;await writeCachedPhoto(key,blob);const objectUrl=URL.createObjectURL(blob);photoUrls.set(key,objectUrl);return objectUrl}catch(error){console.warn('Falha ao preparar foto privada para o Android:',error);return ''}}
function prefetchAlphabetPage(letter){
 if(!/^[A-Z]$/.test(String(letter||''))||state.query.trim()||!state.client||!state.session?.user?.id||!state.activeCityId)return;
 const userId=state.session.user.id,cityId=state.activeCityId,pageSize=state.listPageSize||30;
 const cacheKey=userId+':'+String(cityId)+':people:0:'+pageSize+':'+letter;
 if(alphabetPagePrefetches.has(cacheKey))return;
 const accents={A:['A','Á','À','Â','Ã','Ä'],C:['C','Ç'],E:['E','É','È','Ê','Ë'],I:['I','Í','Ì','Î','Ï'],O:['O','Ó','Ò','Ô','Õ','Ö'],U:['U','Ú','Ù','Û','Ü']};
 const promise=(async()=>{
  const cached=await readCachedRecords(cacheKey,{allowStale:true});
  if(cached)return cached;
  let query=state.client.from('people').select('id,full_name,cpf_digits,rg,photo_path',{count:'planned'}).is('archived_at',null).eq('city_id',cityId);
  query=query.or((accents[letter]||[letter]).map(value=>'full_name.ilike.'+value+'%').join(','));
  const result=await query.order('full_name').order('id').range(0,pageSize-1);
  if(result.error)throw result.error;
  if(state.session?.user?.id!==userId||state.activeCityId!==cityId)return null;
  const data=result.data||[],count=Number(result.count)||Math.max(data.length,data.length===pageSize?pageSize+1:data.length);
  await writeCachedRecords(cacheKey,data,count,7*24*60*60*1000);
  return {data,count};
 })().catch(error=>{console.warn('Pré-carregamento da letra não concluído.',error);return null}).finally(()=>alphabetPagePrefetches.delete(cacheKey));
 alphabetPagePrefetches.set(cacheKey,promise);
}
async function mergePendingRecords(rows,entity,userId,cityId,orderColumn,query='',keepAll=false){
 const result=new Map((rows||[]).map(row=>[String(row.id),row]));
 const pending=await getPendingMutations({userId,table:entity,cityId});
 const fold=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
 const term=fold(query),digits=String(query||'').replace(/\D/g,'');
 for(const mutation of pending){
  const record=mutation.payload;if(!record?.id)continue;
  const current=result.get(String(record.id))||{};
  const merged={...current,...record,_offlinePending:true};
  if(term){
   const fields=entity==='people'?[merged.full_name,merged.cpf_digits,merged.rg,merged.registration,merged.alias,merged.occurrence_notes,merged.characteristics]:[merged.plate,merged.make,merged.model,merged.color];
   const matches=term.split(/\s+/).filter(Boolean).every(token=>fields.some(value=>fold(value).includes(token)))||(digits.length>=2&&fields.some(value=>String(value||'').replace(/\D/g,'').includes(digits)));
   if(!matches)continue;
  }
  result.set(String(record.id),merged);
 }
 const values=[...result.values()];
 // Em pesquisa, preservar a prioridade retornada pela RPC: nome, apelido, demais campos e vínculos.
 // A ordenação alfabética só é aplicada à listagem normal, sem termo de busca.
 if(orderColumn&&!isUsefulSearch(query))values.sort((a,b)=>String(a[orderColumn]||'').localeCompare(String(b[orderColumn]||''),'pt-BR'));
 return keepAll?values:values.slice(0,Math.max(1,Number(state.listPageSize)||30));
}
async function loadPagedActive(entity,orderColumn){
 let page=Math.max(0,Number(state.listPage)||0);const pageSize=state.listPageSize,userId=state.session?.user?.id,cityId=state.activeCityId,letter=entity==='people'?state.letter:'all',requestId=state.searchRequest;
 let cacheKey=userId+':'+String(cityId||'')+':'+entity+':'+page+':'+pageSize+':'+letter;
 // Mantém a página solicitada visível mesmo quando a contagem planejada do PostgREST subestima o total.
 const pageCountFloor=rows=>page*pageSize+(rows?.length||0)+((rows?.length||0)>=pageSize?1:0);
 const buildQuery=(pageNumber,withCount=false)=>{
  const columns=entity==='people'?'id,full_name,cpf_digits,rg,photo_path':'id,plate,make,model,color,photo_path';
  let query=state.client.from(entity).select(columns,withCount&&entity==='vehicles'?{count:'exact'}:undefined).is('archived_at',null).eq('city_id',cityId);
  if(entity==='people'&&letter!=='all'){
   const accents={A:['A','Á','À','Â','Ã','Ä'],C:['C','Ç'],E:['E','É','È','Ê','Ë'],I:['I','Í','Ì','Î','Ï'],O:['O','Ó','Ò','Ô','Õ','Ö'],U:['U','Ú','Ù','Û','Ü']};
   const prefixes=accents[letter]||[letter];query=query.or(prefixes.map(value=>'full_name.ilike.'+value+'%').join(','));
  }
  return query.order(orderColumn).order('id').range(pageNumber*pageSize,(pageNumber+1)*pageSize-1);
 };
 const countExact=async()=>{
  let query=state.client.from(entity).select('id',{count:'exact',head:true}).is('archived_at',null).eq('city_id',cityId);
  if(entity==='people'&&letter!=='all'){
   const accents={A:['A','Á','À','Â','Ã','Ä'],C:['C','Ç'],E:['E','É','È','Ê','Ë'],I:['I','Í','Ì','Î','Ï'],O:['O','Ó','Ò','Ô','Õ','Ö'],U:['U','Ú','Ù','Û','Ü']};
   query=query.or((accents[letter]||[letter]).map(value=>'full_name.ilike.'+value+'%').join(','));
  }
  return query;
 };
 const stillCurrent=()=>!(requestId!==state.searchRequest||state.page!==(entity==='people'?'people':'vehicles')||state.listPage!==page||state.listPageSize!==pageSize||state.letter!==letter||state.activeCityId!==cityId||state.session?.user?.id!==userId);
 const refreshExactCount=(dataOverride=null)=>{
  if(!navigator.onLine)return;
  void countExact().then(async exact=>{
   if(exact.error||!stillCurrent())return;
   if(dataOverride){if(entity==='people')state.people=dataOverride;else state.vehicles=dataOverride}
   state.listTotal=Number(exact.count||0);
   await writeCachedRecords(cacheKey,dataOverride||(entity==='people'?state.people:state.vehicles),state.listTotal,7*24*60*60*1000);
   await renderRecords();
  }).catch(error=>console.warn('Não foi possível atualizar a quantidade de cadastros.',error));
 };
 // Em modo online, a paginação precisa consultar o banco a cada troca de página.
 // O cache permanece reservado ao modo offline, evitando exibir a página anterior
 // quando um fragmento local estiver desatualizado ou incompleto.
 // Cache-first também com internet: em sinal fraco, a página aparece imediatamente e a rede atualiza em segundo plano.
 const cached=await readCachedRecords(cacheKey,{allowStale:true});
 if(cached){
  const cachedRows=await mergePendingRecords(cached.data||[],entity,userId,cityId,orderColumn);
  if(!stillCurrent())return [];
  state.listTotal=Math.max(Number(cached.count)||0,pageCountFloor(cachedRows));state.serverPaged=true;
  void cacheRecords({userId,cityId,table:entity,scope:'page:'+page+':'+pageSize+':'+letter,rows:cached.data||[]});
  if(navigator.onLine)void Promise.all([buildQuery(page,entity==='vehicles'),entity==='people'?countExact():Promise.resolve(null)]).then(async ([fresh,exact])=>{
   if(fresh.error||!stillCurrent())return;
   const data=fresh.data||[],visible=await mergePendingRecords(data,entity,userId,cityId,orderColumn);
   if(!stillCurrent())return;
   if(entity==='people')state.people=visible;else state.vehicles=visible;
   state.listTotal=entity==='people'?Number(exact?.count??pageCountFloor(visible)):Number(fresh.count??pageCountFloor(visible));
   await writeCachedRecords(cacheKey,data,state.listTotal,7*24*60*60*1000);
   void cacheRecords({userId,cityId,table:entity,scope:'page:'+page+':'+pageSize+':'+letter,rows:data,count:state.listTotal,ttl:7*24*60*60*1000});
   await renderRecords();
  }).catch(error=>console.warn('Falha ao atualizar a listagem em segundo plano.',error));
  return cachedRows;
 }
 if(!navigator.onLine){
  const [cachedPages,exactPage,pending]=await Promise.all([
   getCachedRecordPages({userId,cityId,table:entity}),
   getCachedRecords({userId,cityId,table:entity,scope:'page:'+page+':'+pageSize+':'+letter}),
   getPendingMutations({userId,table:entity,cityId}),
  ]);
  const byId=new Map((cachedPages||[]).map(record=>[String(record.id),record]));
  for(const record of exactPage||[])if(record?.id)byId.set(String(record.id),record);
  for(const mutation of pending){
   const record=mutation.payload;if(!record?.id)continue;
   byId.set(String(record.id),{...(byId.get(String(record.id))||{}),...record,_offlinePending:true});
  }
  let localRows=[...byId.values()];
  if(entity==='people'&&letter!=='all'){
   const fold=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleUpperCase('pt-BR');
   localRows=localRows.filter(record=>fold(record.full_name).startsWith(letter));
  }
  localRows.sort((a,b)=>String(a[orderColumn]||'').localeCompare(String(b[orderColumn]||''),'pt-BR')||String(a.id).localeCompare(String(b.id)));
  state.listTotal=localRows.length;state.serverPaged=true;
  if(localRows.length)return localRows.slice(page*pageSize,(page+1)*pageSize);
  throw new Error('Nenhum cadastro desta cidade foi armazenado neste aparelho. Conecte-se à internet para carregar os registros antes de trabalhar offline.');
 }
 const prefetched=alphabetPagePrefetches.get(cacheKey);
 if(prefetched&&(!navigator.onLine||letter!=='all')){
  const warm=await prefetched;
  if(warm?.data&&stillCurrent()){
   state.listTotal=Math.max(Number(warm.count)||0,pageCountFloor(warm.data));state.serverPaged=true;
   void cacheRecords({userId,cityId,table:entity,scope:'page:'+page+':'+pageSize+':'+letter,rows:warm.data});
   const visible=await mergePendingRecords(warm.data,entity,userId,cityId,orderColumn);
   refreshExactCount(warm.data);
   return visible;
  }
 }
 // Fecha a pequena janela de corrida em que o pré-carregamento gravou o cache
 // entre a primeira leitura do IndexedDB e a consulta ao mapa de promessas.
 const cachedAfterPrefetch=(!navigator.onLine||letter!=='all')?await readCachedRecords(cacheKey,{allowStale:true}):null;
 if(cachedAfterPrefetch){
  state.listTotal=Math.max(Number(cachedAfterPrefetch.count)||0,pageCountFloor(cachedAfterPrefetch.data||[]));state.serverPaged=true;
  void cacheRecords({userId,cityId,table:entity,scope:'page:'+page+':'+pageSize+':'+letter,rows:cachedAfterPrefetch.data||[]});
  const visible=await mergePendingRecords(cachedAfterPrefetch.data||[],entity,userId,cityId,orderColumn);
  refreshExactCount(cachedAfterPrefetch.data||[]);
  return visible;
 }
 const countPromise=entity==='people'?countExact():Promise.resolve(null);
 let result=await buildQuery(page,entity==='vehicles');
 const isRangeFailure=error=>Boolean(error&&(error.status===416||error.code==='PGRST103'||/requested\\s+range\\s+not\\s+satisfiable|range\\s+not\\s+satisfiable/i.test([error.message,error.details,error.hint].filter(Boolean).join(' '))));
 if(isRangeFailure(result.error)){
  // Algumas respostas do PostgREST chegam sem status/code padronizado e com
  // capitalização diferente. Confirma o total real e limita a página válida.
  const exact=await countExact();if(exact.error)throw exact.error;
  const exactTotal=Number(exact.count||0);
  const lastPage=Math.max(0,Math.ceil(exactTotal/pageSize)-1);
  page=Math.min(page,lastPage);state.listPage=page;
  cacheKey=userId+':'+String(cityId||'')+':'+entity+':'+page+':'+pageSize+':'+letter;
  result=await buildQuery(page,true);
  // Não voltar silenciosamente à primeira página: se a faixa solicitada ainda
  // for válida pelo total exato, propaga a falha para permitir diagnóstico.
  // Se a página deixou de existir, a correção para a última página é legítima.
  if(isRangeFailure(result.error)){
   const retry=await buildQuery(page,false);
   if(!retry.error)result=retry;
  }
 }
 if(result.error)throw result.error;
 if(!stillCurrent())return [];
 const rawData=result.data||[];
 const data=await mergePendingRecords(rawData,entity,userId,cityId,orderColumn);
 if(!stillCurrent())return [];
 const estimatedCount=entity==='people'?pageCountFloor(rawData):Number(result.count??pageCountFloor(rawData));
 state.listTotal=estimatedCount;state.serverPaged=true;
 void writeCachedRecords(cacheKey,rawData,estimatedCount,7*24*60*60*1000);
 void cacheRecords({userId,cityId,table:entity,scope:'page:'+page+':'+pageSize+':'+letter,rows:rawData,count:estimatedCount,ttl:7*24*60*60*1000});
 void countPromise.then(async exact=>{
  if(exact.error||!stillCurrent())return;
  if(entity==='people')state.people=data;else state.vehicles=data;
  state.listTotal=Number(exact.count||0);
  await writeCachedRecords(cacheKey,rawData,state.listTotal,7*24*60*60*1000);
  await renderRecords();
 }).catch(error=>console.warn('Não foi possível atualizar a quantidade de cadastros.',error));
 return data;
}
async function loadRelatedSearch(requestId,entity,query){if(!navigator.onLine)return;try{const rpc=entity==='people'?'search_people_list':'search_vehicles_list';const {data,error}=await state.client.rpc(rpc,{search_term:query,result_limit:8});if(error||requestId!==state.searchRequest||state.query.trim()!==query)return;if(entity==='people')state.people=data||[];else state.vehicles=data||[];await renderRecords()}catch(_error){/* A busca principal continua disponível mesmo se a busca relacionada falhar. */}}
async function loadRecords(requestId=state.searchRequest){
 clearTimeout(state.relatedSearchTimer);state.relatedSearchTimer=null;state.serverPaged=false;state.listTotal=0;
 const query=state.query.trim(),userId=state.session?.user?.id,cityId=state.activeCityId;
 if(isUsefulSearch(query)){
  const entity=state.page==='people'?'people':'vehicles';
  const cacheKey=userId+':'+String(state.activeCityId||'')+':search:'+entity+':'+query.toLocaleLowerCase('pt-BR');
  if(entity==='vehicles'){
   const page=Math.max(0,Number(state.listPage)||0),pageSize=Math.max(1,Math.min(50,Number(state.listPageSize)||30));
   const normalizedQuery=query.toLocaleLowerCase('pt-BR');
   const searchCacheKey=userId+':'+String(cityId||'')+':search:vehicles:'+normalizedQuery+':'+page+':'+pageSize;
   if(!navigator.onLine){
    const [cachedPage,cachedPages,pending]=await Promise.all([
     readCachedRecords(searchCacheKey,{allowStale:true}),
     getCachedRecordPages({userId,cityId,table:'vehicles'}),
     getPendingMutations({userId,table:'vehicles',cityId}),
    ]);
    const fold=value=>String(value||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLocaleLowerCase('pt-BR');
    const term=fold(query),digits=String(query||'').replace(/\D/g,'');
    const byId=new Map();
    for(const record of cachedPages||[]){
     const fields=[record.plate,record.make,record.model,record.color,record.notes];
     if(term.split(/\s+/).filter(Boolean).every(token=>fields.some(value=>fold(value).includes(token)))||(digits.length>=2&&fields.some(value=>String(value||'').replace(/\D/g,'').includes(digits))))byId.set(String(record.id),record);
    }
    for(const mutation of pending||[]){
     const record=mutation.payload;if(!record?.id)continue;
     const merged={...(byId.get(String(record.id))||{}),...record};
     const fields=[merged.plate,merged.make,merged.model,merged.color,merged.notes];
     if(term.split(/\s+/).filter(Boolean).every(token=>fields.some(value=>fold(value).includes(token)))||(digits.length>=2&&fields.some(value=>String(value||'').replace(/\D/g,'').includes(digits))))byId.set(String(record.id),{...merged,_offlinePending:true});
    }
    const all=[...byId.values()].sort((a,b)=>String(a.plate||'').localeCompare(String(b.plate||''),'pt-BR')||String(a.id).localeCompare(String(b.id)));
    const rows=cachedPage?.data?.length?cachedPage.data:all.slice(page*pageSize,(page+1)*pageSize);
    state.serverPaged=true;state.listTotal=all.length;
    state.vehicles=await mergePendingRecords(rows,'vehicles',userId,cityId,'plate',query);
    if(!state.vehicles.length&&all.length)state.vehicles=all.slice(page*pageSize,(page+1)*pageSize);
    return state.vehicles;
   }
   let data,error,total=0;
   const pagedSearch=await state.client.rpc('search_vehicles_page',{
    search_term:query,target_city_id:cityId,result_offset:page*pageSize,result_limit:pageSize,
   });
   if(requestId!==state.searchRequest)return;
   if(pagedSearch.error&&['PGRST202','42883'].includes(pagedSearch.error.code)){
    // Compatibilidade durante a implantação da migração: a pesquisa por campos
    // do próprio veículo continua paginada e limitada à cidade ativa.
    const safeTerm=query.replace(/[(),]/g,' ').replace(/\\s+/g,' ').trim();
    const pattern='%'+safeTerm+'%';
    const fallback=await state.client.from('vehicles')
     .select('id,plate,make,model,color,photo_path',{count:'exact'})
     .eq('city_id',cityId).is('archived_at',null)
     .or(['plate','make','model','color','notes'].map(field=>field+'.ilike.'+pattern).join(','))
     .order('plate').order('id')
     .range(page*pageSize,(page+1)*pageSize-1);
    data=fallback.data;error=fallback.error;total=Number(fallback.count||0);
   }else{
    data=pagedSearch.data;error=pagedSearch.error;
    total=Number(data?.[0]?.total_count||0);
   }
   if(error)throw error;
   const responseRows=data||[];
   const rawRows=pagedSearch.error
    ? responseRows
    : responseRows.filter(record=>record?.id).map(({total_count,...record})=>record);
   state.serverPaged=true;state.listTotal=total;
   state.vehicles=await mergePendingRecords(rawRows,'vehicles',userId,cityId,'plate',query);
   await writeCachedRecords(searchCacheKey,rawRows,total,7*24*60*60*1000);
   void cacheRecords({userId,cityId,table:'vehicles',scope:'search:'+normalizedQuery+':'+page+':'+pageSize,rows:rawRows,count:total,ttl:7*24*60*60*1000});
   state.relatedSearchTimer=setTimeout(()=>{if(requestId===state.searchRequest&&state.query.trim()===query)void loadRelatedSearch(requestId,'people',query)},750);
   return state.vehicles;
  }
  if(entity==='people'){
   const page=Math.max(0,Number(state.listPage)||0),pageSize=Math.max(1,Math.min(50,Number(state.listPageSize)||30));
   const normalizedQuery=query.toLocaleLowerCase('pt-BR');
   const searchCacheKey=userId+':'+String(cityId||'')+':search:people:'+normalizedQuery+':'+page+':'+pageSize;
   if(!navigator.onLine){
    const [cachedPage,cachedPages,pending]=await Promise.all([
     readCachedRecords(searchCacheKey,{allowStale:true}),
     getCachedRecordPages({userId,cityId,table:'people'}),
     getPendingMutations({userId,table:'people',cityId}),
    ]);
    const fold=value=>String(value||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLocaleLowerCase('pt-BR');
    const term=fold(query),digits=String(query||'').replace(/\D/g,'');
    const byId=new Map();
    for(const record of cachedPages||[]){
     const fields=[record.full_name,record.cpf_digits,record.rg,record.alias,record.registration,record.address_primary,record.address_secondary,record.notes,record.occurrence_notes,record.occurrence_reference,record.characteristics,...(record.additional_addresses||[])];
     if(term.split(/\s+/).filter(Boolean).every(token=>fields.some(value=>fold(value).includes(token)))||(digits.length>=2&&fields.some(value=>String(value||'').replace(/\D/g,'').includes(digits))))byId.set(String(record.id),record);
    }
    for(const mutation of pending||[]){
     const record=mutation.payload;if(!record?.id)continue;
     const merged={...(byId.get(String(record.id))||{}),...record};
     const fields=[merged.full_name,merged.cpf_digits,merged.rg,merged.alias,merged.registration,merged.address_primary,merged.address_secondary,merged.notes,merged.occurrence_notes,merged.occurrence_reference,merged.characteristics,...(merged.additional_addresses||[])];
     if(term.split(/\s+/).filter(Boolean).every(token=>fields.some(value=>fold(value).includes(token)))||(digits.length>=2&&fields.some(value=>String(value||'').replace(/\D/g,'').includes(digits))))byId.set(String(record.id),{...merged,_offlinePending:true});
    }
    const all=[...byId.values()].sort((a,b)=>String(a.full_name||'').localeCompare(String(b.full_name||''),'pt-BR')||String(a.id).localeCompare(String(b.id)));
    const rows=cachedPage?.data?.length?cachedPage.data:all.slice(page*pageSize,(page+1)*pageSize);
    state.serverPaged=true;state.listTotal=Math.max(all.length,page*pageSize+rows.length);
    state.people=await mergePendingRecords(rows,'people',userId,cityId,'full_name',query);
    return state.people;
   }
   const pagedSearch=await state.client.rpc('search_people_page',{
    search_term:query,target_city_id:cityId,result_offset:page*pageSize,result_limit:pageSize,
   });
   if(requestId!==state.searchRequest)return;
   if(pagedSearch.error&&['PGRST202','42883'].includes(pagedSearch.error.code)){
    // Não usar a RPC legada: ela não recebe city_id e limita a resposta a 100
    // registros. Isso pode misturar cidades e apresentar páginas incompletas.
    const unavailable=new Error('A pesquisa paginada de indivíduos está indisponível no banco de dados. Os resultados não foram exibidos para evitar uma lista incompleta ou de outra cidade. Solicite a atualização das funções SQL do Supabase.');
    unavailable.code='SEARCH_PAGINATION_UNAVAILABLE';
    throw unavailable;
   }
   if(pagedSearch.error)throw pagedSearch.error;
   const responseRows=pagedSearch.data||[];
   const total=Number(responseRows[0]?.total_count||0);
   const rawRows=responseRows.filter(row=>row.id).map(({total_count,...record})=>record);
   state.serverPaged=true;state.listTotal=total;
   state.people=await mergePendingRecords(rawRows,'people',userId,cityId,'full_name',query);
   await writeCachedRecords(searchCacheKey,rawRows,total,7*24*60*60*1000);
   void cacheRecords({userId,cityId,table:'people',scope:'search:'+normalizedQuery+':'+page+':'+pageSize,rows:rawRows,count:total,ttl:7*24*60*60*1000});
   return state.people;
  }
  const rpc=entity==='people'?'search_people_list':'search_vehicles_list';
  // Dispara a consulta ao banco junto com a leitura do cache. A abertura do IndexedDB
  // não deve atrasar o início da pesquisa remota.
  const cachedPromise=readCachedRecords(cacheKey);
  const freshPromise=state.client.rpc(rpc,{search_term:query,result_limit:100});
  if(!navigator.onLine)void freshPromise.catch(()=>{});
  let cached=await cachedPromise;
  if(!cached&&!navigator.onLine){
   let rows=await getCachedRecords({userId,cityId,table:entity,scope:'search:'+query.toLocaleLowerCase('pt-BR')});
   if(!rows){
    const pages=await getCachedRecordPages({userId,cityId,table:entity}),fold=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR'),term=fold(query),digits=String(query||'').replace(/\D/g,'');
    rows=pages.filter(record=>{const fields=entity==='people'?[record.full_name,record.cpf_digits,record.rg,record.alias,record.registration,record.occurrence_notes,record.occurrence_reference,record.characteristics]:[record.plate,record.make,record.model,record.color];return term.split(/\s+/).filter(Boolean).every(token=>fields.some(value=>fold(value).includes(token)))||(digits.length>=2&&fields.some(value=>String(value||'').replace(/\D/g,'').includes(digits)))});
   }
   if(rows)cached={data:rows,count:rows.length,expires_at:0}
  }
  if(requestId!==state.searchRequest)return;
  if(cached){
   const cachedRows=await mergePendingRecords(cached.data||[],entity,userId,cityId,entity==='people'?'full_name':'plate',query);
   if(entity==='people')state.people=cachedRows;else state.vehicles=cachedRows;
   state.listTotal=cachedRows.length;
   void cacheRecords({userId,cityId,table:entity,scope:'search:'+query.toLocaleLowerCase('pt-BR'),rows:cached.data||[]});
   // Exibe o resultado local imediatamente e atualiza em segundo plano.
   if(navigator.onLine)void freshPromise.then(async fresh=>{
    if(fresh.error||requestId!==state.searchRequest||state.query.trim()!==query||state.page!==entity||state.activeCityId!==cityId||state.session?.user?.id!==userId)return;
    void writeCachedRecords(cacheKey,fresh.data||[],(fresh.data||[]).length);
    void cacheRecords({userId,cityId,table:entity,scope:'search:'+query.toLocaleLowerCase('pt-BR'),rows:fresh.data||[]});
    const visible=await mergePendingRecords(fresh.data||[],entity,userId,cityId,entity==='people'?'full_name':'plate',query);
    if(entity==='people')state.people=visible;else state.vehicles=visible;
    await renderRecords();
   }).catch(()=>{});
  }else{
   if(!navigator.onLine)throw new Error('Não há resultados desta pesquisa armazenados neste aparelho. Conecte-se à internet e tente novamente.');
   const {data,error}=await freshPromise;
   if(requestId!==state.searchRequest)return;if(error)throw error;
   const visible=await mergePendingRecords(data||[],entity,userId,cityId,entity==='people'?'full_name':'plate',query);
   if(entity==='people')state.people=visible;else state.vehicles=visible;
   void writeCachedRecords(cacheKey,data||[],(data||[]).length);
   void cacheRecords({userId,cityId,table:entity,scope:'search:'+query.toLocaleLowerCase('pt-BR'),rows:data||[]});
  }
  // A pesquisa cruzada só roda depois que o operador para de digitar.
  if(entity==='people')state.relatedSearchTimer=setTimeout(()=>{if(requestId===state.searchRequest&&state.query.trim()===query)void loadRelatedSearch(requestId,'vehicles',query)},750);
  else state.relatedSearchTimer=setTimeout(()=>{if(requestId===state.searchRequest&&state.query.trim()===query)void loadRelatedSearch(requestId,'people',query)},750);
  return
 }
 if(query){state.people=[];state.vehicles=[];return}
 if(state.page==='people'){state.people=await loadPagedActive('people','full_name');if(requestId!==state.searchRequest)return;state.vehicles=[]}
 else if(state.page==='vehicles'){state.vehicles=await loadPagedActive('vehicles','plate');if(requestId!==state.searchRequest)return;state.people=[]}
}
const warrantSearchResults = new Map();
const warrantSearchRequests = new Map();
const warrantSearchTimers = new Map();
const warrantEditRecords = new Map();
const warrantSelect = 'id,import_batch_id,warrant_number,full_name,cpf_digits,alias,mother_name,father_name,birth_date,source_agency,source_kind,source_reference,status,discharge_reported_at,discharge_reported_date,discharge_reference,discharge_confirmed_at,discharge_confirmed_date,discharge_confirmed_reference,created_at,updated_at';
const warrantActiveStatuses = ['pending','discharge_reported'];
function warrantDate(value){return value?new Date(value+'T00:00:00').toLocaleDateString('pt-BR'):'—'}
function warrantNumberLabel(value){const text=String(value??'').trim();return !text||/^https?:?\/?\/?$/i.test(text)||/^https?:\/\//i.test(text)?'':text}
function warrantNumberLine(value){const number=warrantNumberLabel(value);return /^PENDENTE-[A-Z0-9]+$/i.test(number)?'Número não informado — aguardando PDF':'Mandado'+(number?' '+number:'')}
function formatBirthdayInput(value){const text=String(value??'').trim();if(/^\d{4}-\d{2}-\d{2}$/.test(text))return text.slice(8,10)+'/'+text.slice(5,7)+'/'+text.slice(0,4);return text}
function parseBirthdayInput(value){const text=String(value??'').trim();if(!text)return null;let day,month,year;if(/^\d{4}-\d{2}-\d{2}$/.test(text)){year=Number(text.slice(0,4));month=Number(text.slice(5,7));day=Number(text.slice(8,10))}else{const match=text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(!match)return false;day=Number(match[1]);month=Number(match[2]);year=Number(match[3])}const date=new Date(Date.UTC(year,month-1,day));if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day||year<1900||year>new Date().getFullYear())return false;return year+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0')}
function warrantStatusLabel(status){return ({pending:'Pendente — confirme a situação na fonte oficial',discharge_reported:'Baixa informada — aguardando confirmação administrativa',discharged:'Baixado',cancelled:'Cancelado',revoked:'Revogado'})[status]||'Situação registrada'}
function warrantMatchLabel(match){if(match.match_basis==='cpf_exact')return 'CPF coincidente';if(match.match_basis==='name_birthdate')return 'Nome e data de nascimento coincidem';if(match.match_basis==='name_exact')return 'Nome coincidente';return 'Indicação manual para conferência'}
function warrantMatchCaution(match){if(match.match_basis==='cpf_exact')return 'CPF coincide. Revise a identidade e a situação no documento oficial antes de confirmar.';if(match.match_basis==='name_birthdate')return 'Nome e nascimento coincidem. Confira o documento oficial antes de confirmar.';if(match.match_basis==='name_exact')return 'Correspondência somente pelo nome. Confirme a identidade em fonte oficial antes de vincular.';return 'Indicação manual. Confirme a identidade em fonte oficial antes de vincular.'}
async function loadWarrantBadgeCounts(personIds){
  const ids=[...new Set((personIds||[]).map(String))];if(!ids.length)return {};
  const {data:matches,error}=await state.client.from('arrest_warrant_matches').select('warrant_id,person_id').eq('review_status','confirmed').in('person_id',ids);
  if(error)throw error;const warrantIds=[...new Set((matches||[]).map(row=>row.warrant_id))];if(!warrantIds.length)return {};
  const {data:warrants,error:we}=await state.client.from('arrest_warrants').select('id,status').in('id',warrantIds).in('status',warrantActiveStatuses);
  if(we)throw we;const active=new Set((warrants||[]).map(row=>row.id)),counts={};
  for(const row of matches||[])if(active.has(row.warrant_id))counts[row.person_id]=(counts[row.person_id]||0)+1;
  return counts;
}
async function personWarrantAlertMarkup(personId,personData=null){
  const {data:matches,error}=await state.client.from('arrest_warrant_matches').select('id,warrant_id,match_basis,confidence,review_status').eq('person_id',personId).eq('review_status','confirmed');
  if(error)throw error;const ids=[...new Set((matches||[]).map(row=>row.warrant_id))];if(!ids.length)return '';
  const {data:warrants,error:we}=await state.client.from('arrest_warrants').select(warrantSelect).in('id',ids).order('created_at',{ascending:false});
  if(we)throw we;if(!warrants?.length)return '';
  const documentsByWarrant=new Map(),{data:documents,error:documentError}=await state.client.from('arrest_warrant_documents').select('id,warrant_id,storage_path,file_name').in('warrant_id',warrants.map(w=>w.id));
  if(!documentError)for(const doc of documents||[]){const group=documentsByWarrant.get(doc.warrant_id)||[];group.push(doc);documentsByWarrant.set(doc.warrant_id,group)}
  return '<section class="warrant-person-alert" aria-label="Avisos de mandados de prisão"><div class="warrant-section-title"><span class="warrant-alert-icon" aria-hidden="true">'+uiIcon('scale')+'</span><div><h2>Aviso de mandado de prisão</h2><p>Registro interno para conferência. Confirme a situação na fonte oficial.</p></div><button class="button secondary small" type="button" data-page="warrants">Ver mandados</button></div><div class="warrant-alert-list">'+warrants.map(w=>{const docs=documentsByWarrant.get(w.id)||[],pdfButtons=docs.map((doc,index)=>'<button class="button secondary small" type="button" data-warrant-doc="'+esc(doc.id)+'" data-warrant-path="'+esc(doc.storage_path)+'" aria-label="Abrir PDF do mandado'+(doc.file_name?' '+esc(doc.file_name):'')+'">📄 '+(docs.length>1?'PDF '+(index+1):'Ver PDF do mandado')+'</button>').join(''),attachButton=canManageWarrantIntake()&&!docs.length?'<button class="button secondary small" type="button" data-warrant-attach="'+esc(w.id)+'" data-person-id="'+esc(personId)+'">＋ Anexar PDF e completar dados</button>':'';return '<article class="warrant-alert-item"><div><strong>'+esc(formatPersonName(w.full_name||'Registro vinculado'))+'</strong><div class="warrant-meta">'+esc(warrantNumberLine(w.warrant_number))+(w.source_agency?' · '+esc(w.source_agency):' · BNMP')+(w.source_reference?' · Processo: '+esc(w.source_reference):'')+'</div><p class="warrant-status '+(w.status==='discharge_reported'?'reported':w.status==='pending'?'pending':'closed')+'">'+esc(warrantStatusLabel(w.status))+'</p>'+(w.status==='discharge_reported'?'<div class="warrant-meta">Baixa informada em '+esc(warrantDate(w.discharge_reported_date))+' · Referência: '+esc(w.discharge_reference||'—')+'</div>':'')+'</div><div class="warrant-alert-actions">'+attachButton+(w.status==='pending'?'<button class="button secondary small" type="button" data-warrant-discharge="'+w.id+'">Mandado baixado</button>':w.status==='discharge_reported'&&isAdmin()?'<button class="button small" type="button" data-warrant-confirm-discharge="'+w.id+'" data-warrant-confirm-date="'+esc(w.discharge_reported_date||'')+'" data-warrant-confirm-reference="'+esc(w.discharge_reported_reference||w.discharge_reference||'')+'">Revisar baixa</button>':'')+pdfButtons+'</div></article>'}).join('')+'</div></section>';
}
function warrantCandidateMarkup(match,warrant,person){
  if(!warrant||!person)return '';
  return '<article class="warrant-review-card"><div class="warrant-review-heading"><div><span class="warrant-review-tag">Revisão necessária</span><h3>'+esc(formatPersonName(warrant.full_name))+'</h3><div class="warrant-review-person"><span class="warrant-review-photo-frame"><img data-warrant-person-photo="'+esc(person.id)+'" alt="Foto do cadastro de '+esc(formatPersonName(person.full_name))+'" hidden><span class="warrant-review-photo-placeholder" aria-hidden="true">'+uiIcon('user')+'</span></span><p>Possível cadastro: <strong>'+esc(formatPersonName(person.full_name))+'</strong></p></div></div><span class="warrant-confidence">'+esc(warrantMatchLabel(match))+'</span></div><div class="warrant-meta">'+esc(warrantNumberLine(warrant.warrant_number))+' · '+esc(warrant.source_agency||'BNMP')+(warrant.source_reference?' · '+esc(warrant.source_reference):'')+'</div><p class="warrant-caution">'+esc(warrantMatchCaution(match))+'</p><div class="warrant-actions"><button class="button" type="button" data-warrant-review="'+match.id+'" data-warrant-decision="confirmed">Confirmar vínculo</button><button class="button secondary" type="button" data-warrant-review="'+match.id+'" data-warrant-decision="rejected">Não corresponde</button></div></article>';
}
async function loadWarrantReviewPhotos(personMap){
  const images=[...document.querySelectorAll('[data-warrant-person-photo]')];
  await Promise.all(images.map(async image=>{
    const personId=image.dataset.warrantPersonPhoto||image.dataset.warrantLinkedPhoto||'';
    const person=personMap.get(personId);
    if(!person?.photo_path)return;
    const url=await signedPhoto(person.photo_path);
    if(!url||!image.isConnected)return;
    image.addEventListener('load',()=>{
      image.hidden=false;
      const placeholder=image.parentElement?.querySelector('.warrant-review-photo-placeholder,.warrant-linked-photo-placeholder');
      if(placeholder)placeholder.hidden=true;
    },{once:true});
    image.src=url;
  }));
}
function warrantRecordMarkup(warrant,admin,docsById,linkedPeople=[]){
  const docs=docsById.get(warrant.id)||[];
  const reported=warrant.status==='discharge_reported';
  const statusClass=reported?'reported':warrant.status==='pending'?'pending':'closed';
  const status='<span class="warrant-status '+statusClass+'">'+esc(warrantStatusLabel(warrant.status))+'</span>';
  const details=admin?'<details class="warrant-person-search"><summary>Vincular a um cadastro para revisão</summary><div class="warrant-search-row"><input type="search" maxlength="120" data-warrant-search-input="'+warrant.id+'" value="'+esc(formatPersonName(warrant.full_name||''))+'" placeholder="Pesquisar nome do indivíduo"><button class="button secondary small" type="button" data-warrant-search="'+warrant.id+'">Pesquisar</button></div><div class="warrant-search-results">'+(warrantSearchResults.has(warrant.id)?warrantSearchResults.get(warrant.id).map(person=>'<div class="warrant-search-result"><span><strong>'+esc(formatPersonName(person.full_name))+'</strong><small>'+esc(person.birthday?'Nascimento: '+warrantDate(person.birthday):'Data de nascimento não cadastrada')+'</small></span><button type="button" class="button small" data-warrant-link="'+warrant.id+'" data-warrant-person="'+person.id+'">Adicionar para revisão</button></div>').join(''):'')+'</div><p class="warrant-caution">A associação só gera aviso aos operadores depois da confirmação de um administrador.</p></details>':'';
  const statusAction=reported?(admin?'<button class="button small" type="button" data-warrant-confirm-discharge="'+warrant.id+'" data-warrant-confirm-date="'+esc(warrant.discharge_reported_date||'')+'" data-warrant-confirm-reference="'+esc(warrant.discharge_reference||'')+'">Revisar baixa</button>':'<span class="warrant-meta">Referência informada: '+esc(warrant.discharge_reference||'—')+'</span>'):warrant.status==='pending'?'<button class="button secondary small" type="button" data-warrant-discharge="'+warrant.id+'">Mandado baixado</button>':'<span class="warrant-meta">Registro '+esc(warrantStatusLabel(warrant.status).toLocaleLowerCase('pt-BR'))+'</span>';
  const pdf=docs.length?'<button class="button secondary small" type="button" data-warrant-doc="'+docs[0].id+'" data-warrant-path="'+esc(docs[0].storage_path)+'">Ver PDF anexado</button>':'';
  const edit=admin?'<button class="button secondary small" type="button" data-warrant-edit="'+esc(warrant.id)+'">Editar informações</button><button class="button danger small" type="button" data-warrant-delete="'+esc(warrant.id)+'">Excluir</button>':'';
  const searchText=[warrant.full_name,warrant.warrant_number,warrant.source_reference,warrant.process_number_digits,warrant.source_agency,...linkedPeople.map(person=>person.full_name)].filter(Boolean).join(' ');
  const linked=linkedPeople.length?'<div class="warrant-linked-people">'+linkedPeople.map(person=>'<button type="button" class="warrant-linked-person" data-open-person="'+esc(person.id)+'"><span class="warrant-linked-photo"><img data-warrant-person-photo="'+esc(person.id)+'" alt="Foto de '+esc(formatPersonName(person.full_name))+'" hidden><span class="warrant-linked-photo-placeholder" aria-hidden="true">'+uiIcon('user')+'</span></span><span><small>Indivíduo vinculado</small><strong>'+esc(formatPersonName(person.full_name))+'</strong><span class="warrant-linked-open">Abrir cadastro →</span></span></button>').join('')+'</div>':'';
  return '<article class="warrant-record" data-warrant-search-text="'+esc(searchText)+'"><div class="warrant-record-top"><div><span class="warrant-source">'+esc(warrant.source_agency||'BNMP')+'</span><h3>'+esc(formatPersonName(warrant.full_name))+'</h3><p class="warrant-meta">'+esc(warrantNumberLine(warrant.warrant_number))+(warrant.source_reference?' · '+esc(warrant.source_reference):'')+'</p></div>'+status+'</div>'+linked+'<div class="warrant-record-actions">'+edit+statusAction+pdf+'</div>'+details+'</article>';
}
function warrantPdfBatchMarkup(){
  if(!isAdmin()||!warrantPdfBatch.length)return '';
  const fields=[['warrant_number','Número do mandado','text',120],['full_name','Nome completo','text',180],['cpf','CPF','text',14],['person_rg','RG','text',100],['birth_date','Data de nascimento','date',10],['person_address_primary','Endereço','text',1000],['source_reference','Número do processo','text',200],['person_filiation','Filiação','textarea',2000],['person_process_information','Informações processuais','textarea',12000]];
  const cards=warrantPdfBatch.map((entry,index)=>{const values=entry.values||{};return '<article class="warrant-pdf-batch-row" data-warrant-pdf-batch-row="'+index+'"><div class="warrant-pdf-batch-heading"><div><strong>'+esc(entry.file.name)+'</strong><small>'+Math.ceil(entry.file.size/1024)+' KB · PDF privado</small></div><button class="button secondary small" type="button" data-warrant-pdf-remove="'+index+'"'+(warrantPdfBatchSaving||warrantPdfBatchReading?' disabled':'')+'>Remover</button></div><p class="warrant-pdf-batch-status" data-warrant-pdf-batch-status="'+index+'" role="status" aria-live="polite">'+esc(entry.status||'Aguardando leitura…')+'</p><div class="warrant-pdf-batch-fields">'+fields.map(([name,label,type,max])=>{const value=values[name]||'';return '<label'+(type==='textarea'?' class="warrant-batch-full"':'')+'>'+label+(name==='source_reference'?' *':'')+(type==='textarea'?'<textarea name="'+name+'" maxlength="'+max+'"'+(warrantPdfBatchSaving||warrantPdfBatchReading?' disabled':'')+' data-warrant-pdf-batch-field="'+name+'" data-index="'+index+'">'+esc(value)+'</textarea>':'<input name="'+name+'" type="'+type+'" maxlength="'+max+'" value="'+esc(value)+'"'+(warrantPdfBatchSaving||warrantPdfBatchReading?' disabled':'')+' data-warrant-pdf-batch-field="'+name+'" data-index="'+index+'">')+'</label>'}).join('')+'</div></article>'}).join('');
  return '<section class="warrant-pdf-batch-queue"><div class="warrant-section-title"><div><h2>PDFs para conferir</h2><p>'+warrantPdfBatch.length+' arquivo(s) na fila. Confira ou complete cada ficha antes de salvar.</p></div></div><div class="warrant-pdf-batch-list">'+cards+'</div><div class="warrant-actions"><button class="button" type="button" data-warrant-save-pdf-batch'+(warrantPdfBatchSaving||warrantPdfBatchReading?' disabled':'')+'>Salvar mandados da fila</button><button class="button secondary" type="button" data-warrant-clear-pdf-batch'+(warrantPdfBatchSaving||warrantPdfBatchReading?' disabled':'')+'>Limpar fila</button></div></section>';
}

function normalizeWarrantSearch(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim()}
function filterWarrantList(){const input=document.querySelector('[data-warrant-list-search]'),query=normalizeWarrantSearch(input?.value||''),cards=[...document.querySelectorAll('[data-warrant-search-text]')];let visible=0;for(const card of cards){const match=!query||normalizeWarrantSearch(card.dataset.warrantSearchText).includes(query);card.hidden=!match;if(match)visible++}const count=document.querySelector('[data-warrant-list-count]');if(count)count.textContent=visible+' de '+cards.length+' mandado(s)';const empty=document.querySelector('[data-warrant-search-empty]');if(empty)empty.hidden=!query||visible>0;const noRecords=document.querySelector('[data-warrant-no-records]');if(noRecords)noRecords.hidden=Boolean(query)}
function warrantDuplicateSubmissionMarkup(submission,original){
  const p=submission.payload||{},reason={
    process_number:'Mesmo número de processo',
    agency_warrant_number:'Mesmo órgão e número do mandado',
    pdf_exact_hash:'PDF idêntico já armazenado',
    pdf_candidate:'Possível PDF repetido; comparação inconclusiva',
    csv_duplicate:'Linha repetida na planilha',
    concurrent_insert:'Inclusão simultânea'
  }[submission.duplicate_reason]||'Possível duplicidade';
  const exactPdf=submission.duplicate_reason==='pdf_exact_hash';
  const pdf=submission.storage_path
    ?'<button class="button secondary small" type="button" data-warrant-doc data-warrant-path="'+esc(submission.storage_path)+'">Ver PDF recebido</button>'
    :(exactPdf?'<p class="warrant-caution">O PDF idêntico já está armazenado; uma segunda cópia não foi criada.</p>':'');
  const distinctAction=exactPdf?'':'<button class="button secondary" type="button" data-warrant-duplicate-review="'+esc(submission.id)+'" data-warrant-duplicate-decision="register_distinct">Não é duplicidade — cadastrar pessoa para revisão</button>';
  const distinctNotice=submission.duplicate_reason==='process_number'?'<p class="warrant-caution">O mesmo processo pode envolver pessoas diferentes. A comparação deve considerar o nome e o CPF, não o número do processo isoladamente.</p>':'';
  return '<article class="warrant-duplicate-review"><div class="warrant-review-heading"><div><span class="warrant-review-tag">Possível duplicidade</span><h3>'+esc(formatPersonName(p.full_name||'Mandado recebido'))+'</h3><p>'+esc(reason)+'</p></div></div><div class="warrant-duplicate-facts"><span>Mandado: <strong>'+esc(p.warrant_number||'—')+'</strong></span><span>Órgão: <strong>'+esc(p.source_agency||'BNMP')+'</strong></span><span>CPF: <strong>'+esc(p.cpf_digits?formatCpf(p.cpf_digits):'Não informado')+'</strong></span><span>Processo: <strong>'+esc(p.source_reference||'Não informado')+'</strong></span></div><p class="warrant-caution">'+(original?'Possível original: <strong>'+esc(formatPersonName(original.full_name))+'</strong> · Mandado '+esc(original.warrant_number)+'. Confira antes de decidir.':'O mandado associado não está disponível; os dados recebidos permanecem preservados.')+'</p>'+distinctNotice+pdf+'<div class="warrant-actions"><button class="button" type="button" data-warrant-duplicate-review="'+esc(submission.id)+'" data-warrant-duplicate-decision="approve">Confirmar duplicidade</button>'+distinctAction+(exactPdf?'<button class="button secondary" type="button" data-warrant-duplicate-review="'+esc(submission.id)+'" data-warrant-duplicate-decision="reject">Descartar submissão</button>':'')+'</div></article>';
}
async function reviewWarrantDuplicate(submissionId,decision){
  if(!isAdmin())throw new Error('Apenas administradores podem revisar possíveis duplicidades.');
  const labels={approve:'confirmar a duplicidade',register_distinct:'informar que não é duplicidade e cadastrar a pessoa para revisão',reject:'descartar a submissão'};
  if(!labels[decision])throw new Error('Decisão inválida.');
  if(!confirm('Deseja '+labels[decision]+'? Esta decisão será registrada.'))return;
  const {data,error}=await state.client.rpc('admin_review_arrest_warrant_duplicate',{p_submission_id:submissionId,p_decision:decision,p_notes:''});
  if(error)throw error;
  if(decision==='register_distinct'&&data?.warrant_id){
    const {data:row,error:readError}=await state.client.from('arrest_warrant_duplicate_submissions').select('payload').eq('id',submissionId).single();
    if(readError)throw readError;
    const p=row?.payload||{},rg=String(p.person_rg||'').trim();
    const {data:matchCount,error:matchError}=await state.client.rpc('admin_suggest_arrest_warrant_matches_with_rg',{p_warrant_id:data.warrant_id,p_rg:rg||null});
    if(!matchError&&!(matchCount||0)){
      await state.client.rpc('admin_create_arrest_warrant_person_proposal',{
        p_warrant_id:data.warrant_id,p_full_name:p.full_name,p_rg:rg,p_cpf_digits:p.cpf_digits||null,
        p_birth_date:p.birth_date||null,p_address_primary:p.person_address_primary||'',
        p_filiation:p.person_filiation||'',p_process_information:p.person_process_information||''
      });
    }
  }
  toast(decision==='approve'?'Duplicidade confirmada; um único registro ativo foi mantido.':decision==='register_distinct'?'Mandado de outra pessoa registrado; o vínculo e a inclusão do indivíduo foram encaminhados para revisão.':'Submissão descartada e mantida no histórico.');
  await refreshWarrantReviewBadge();await renderWarrants();
}
function warrantCrosscheckMarkup(){
  const review=state.warrantCrosscheckReview;
  const uploadSection='<section class="warrant-crosscheck-card"><h2>Cruzar planilhas por cidades da região</h2><p>Envie a planilha CSV. O sistema cruza os nomes e CPFs com os indivíduos e mandados das cidades vinculadas ao seu acesso, independentemente do estado, da sigla UF ou do nome do arquivo.</p><label class="button secondary warrant-crosscheck-all-upload">Enviar planilha(s)<input type="file" accept=".csv,text/csv" data-warrant-crosscheck-csv multiple hidden></label><p class="warrant-caution">Não é necessário informar estado nem UF na planilha ou no nome do arquivo. O nome completo é normalizado e, quando houver CPF nos dois lados, ele também deve coincidir. Nascimento e filiação ajudam a conferir homônimos. A conferência não grava mandados nem altera cadastros. A ausência na planilha não baixa nem exclui mandado.</p></section>';
  const resultCards=(review?.matches||[]).slice(0,100).map(row=>{const existing=(row.existing_warrants||[]).map(item=>'<div class="warrant-crosscheck-person warrant-crosscheck-existing"><strong>'+(row.existing_warrant_match_type==='identity'?'Já consta nos mandados do app':'Possível correspondência')+'</strong><span>'+esc(item.city_name||'Cidade autorizada')+' · situação: '+esc(item.status||'não informada')+(row.existing_warrant_match_type==='identity'?' · nome/CPF compatíveis':' · conferir identidade')+'</span></div>').join('');const excluded=(row.excluded_candidates||[]).map(person=>'<div class="warrant-crosscheck-person warrant-crosscheck-excluded"><strong>'+esc(person.city_name||'Cidade autorizada')+': '+esc(formatPersonName(person.full_name))+'</strong><span>'+esc(person.exclusion_reason||person.reason)+'</span><button class="button secondary small warrant-crosscheck-open-person" type="button" data-crosscheck-open-person="'+esc(person.id)+'">↗ Conferir detalhe do indivíduo</button></div>').join('');return '<article class="warrant-crosscheck-result"><div class="warrant-crosscheck-data"><strong>'+esc(row.full_name)+'</strong><span><b>Filiação:</b> Mãe '+esc(row.mother_name||'não informada')+' · Pai '+esc(row.father_name||'não informado')+'</span><span><b>Processo:</b> '+esc(row.process_number||row.warrant_number||'não informado')+'</span><span><b>Estado:</b> '+esc(row.state)+' · <b>Situação:</b> '+esc(row.status)+'</span></div><div class="warrant-crosscheck-candidates">'+existing+(row.candidates||[]).map(person=>'<div class="warrant-crosscheck-person"><strong>Possível cadastro em '+esc(person.city_name||'cidade autorizada')+': '+esc(formatPersonName(person.full_name))+'</strong><span>'+esc(person.reason)+(person.birthday?' · Nascimento no cadastro: '+esc(new Date(person.birthday+'T00:00:00').toLocaleDateString('pt-BR')):' · Nascimento não informado no cadastro')+'</span><button class="button secondary small warrant-crosscheck-open-person" type="button" data-crosscheck-open-person="'+esc(person.id)+'">↗ Abrir detalhe do indivíduo</button></div>').join('')+(excluded?'<details class="warrant-crosscheck-excluded-list"><summary>'+Number(row.excluded_candidates.length).toLocaleString('pt-BR')+' nome(s) igual(is), mas com divergências — não sugeridos</summary>'+excluded+'</details>':'')+'</div></article>'}).join('');
  if(!review)return uploadSection;
  return uploadSection+'<section class="warrant-crosscheck-card"><h2>Resultado consolidado</h2><p>'+esc(review.fileNames||'Planilha(s) selecionada(s)')+' · '+Number(review.totalRows||0).toLocaleString('pt-BR')+' linhas analisadas · '+Number(review.matches?.length||0).toLocaleString('pt-BR')+' itens para revisar · '+Number(review.possibleExistingMatches||0).toLocaleString('pt-BR')+' já constam por identidade (nome/CPF) · '+Number(review.withoutCandidate||0).toLocaleString('pt-BR')+' sem pessoa correspondente · '+Number(review.dataConflictRows||0).toLocaleString('pt-BR')+' linhas com homônimos e dados divergentes separados · cidades consultadas: '+esc(review.cityNames||'autorizadas')+'</p>'+(review.running?'<div class="warrant-crosscheck-progress"><progress max="100" value="'+Number(review.progress||0)+'"></progress><span data-warrant-crosscheck-status>'+esc(review.progressLabel||'Preparando conferência…')+'</span><button class="button secondary small" type="button" data-warrant-crosscheck-cancel>Cancelar</button></div>':'')+(review.error?'<p class="warrant-caution">'+esc(review.error)+'</p>':'')+(review.matches?.length?'<div class="warrant-crosscheck-actions"><button type="button" class="button secondary" data-warrant-crosscheck-clear>Limpar resultado</button><button type="button" class="button secondary" data-warrant-crosscheck-export>Baixar correspondências CSV ('+review.matches.length.toLocaleString('pt-BR')+')</button></div><p class="muted">As sugestões acumulam as planilhas selecionadas nesta sessão. Exibindo até 100 na tela; o CSV contém todas. Nenhuma associação foi confirmada.</p><div class="warrant-crosscheck-results">'+resultCards+'</div>':'<p class="muted">'+(review.running?'O cruzamento está em andamento.':review.cancelled?'Conferência interrompida após '+Number(review.totalRows||0).toLocaleString('pt-BR')+' linhas. Os resultados mostrados são parciais.':'Nenhuma sugestão alcançou o limite de similaridade. A lista original não foi alterada.')+'</p>')+'</section>';
}

async function runWarrantCrosscheck(files){
  if(!files.length)throw new Error('Selecione pelo menos uma planilha CSV.');
  if(files.length>27)throw new Error('Selecione até 27 planilhas de uma vez.');
  if(files.reduce((total,file)=>total+file.size,0)>100*1024*1024)throw new Error('O conjunto de arquivos deve ter até 100 MB. Divida em lotes menores.');
  if(!isAdmin())throw new Error('Apenas administradores podem cruzar listas de mandados.');
  if(state.warrantCrosscheckReview?.running)throw new Error('Aguarde o cruzamento atual terminar antes de enviar outra planilha.');
  const previous=state.warrantCrosscheckReview;
  const previousMatches=previous?.matches||[],previousTotal=Number(previous?.totalRows||0),previousWithout=Number(previous?.withoutCandidate||0);
  const fileNamesList=[...new Set([...(previous?.fileNamesList||[]),...files.map(file=>file.name)])];
  state.warrantCrosscheckCancelled=false;
  const parsedFiles=[];
  for(const file of files){
    if(file.size>50*1024*1024)throw new Error(file.name+' ultrapassa 50 MB. Divida a planilha e tente de novo.');
    const fileState=inferWarrantStateFromFilename(file.name);
    const parsed=parseNationwideWarrantCsv(await file.text(),fileState);
    parsed.records.forEach(row=>row.source_file=file.name);
    parsedFiles.push(parsed);
  }
  const rows=parsedFiles.flatMap(item=>item.records);
  if(!rows.length)throw new Error('Não há registros válidos nas planilhas selecionadas.');
  state.warrantCrosscheckReview={running:true,progress:0,progressLabel:'Carregando mandados e indivíduos das cidades autorizadas…',matches:previousMatches,totalRows:previousTotal+rows.length,withoutCandidate:previousWithout,fileNamesList,fileNames:fileNamesList.join(', '),cityNames:state.cities.map(city=>city.name).filter(Boolean).join(', ')||'cidades autorizadas'};
  await renderWarrants();
  const people=[],cityIds=(state.cities||[]).map(city=>city.id).filter(Boolean);if(!cityIds.length)throw new Error('Não há cidades autorizadas para comparar.');const cityNames=(state.cities||[]).map(city=>city.name).filter(Boolean);
  const warrants=[];let warrantOffset=0;
  for(;;){
    if(state.warrantCrosscheckCancelled)throw new Error('Conferência cancelada pelo usuário.');
    const {data,error}=await state.client.from('arrest_warrants').select('id,city_id,process_number_digits,full_name,cpf_digits,mother_name,father_name,birth_date,warrant_number,status').in('city_id',cityIds).order('id',{ascending:true}).range(warrantOffset,warrantOffset+499);
    if(error)throw new Error('Não foi possível verificar os mandados já cadastrados: '+error.message);
    warrants.push(...(data||[]));if((data||[]).length<500)break;warrantOffset+=500;
  }
  const rowsWithExisting=findExistingWarrantRows(rows,warrants).map(row=>({...row,existing_warrants:(row.existing_warrants||[]).map(item=>({...item,city_name:(state.cities||[]).find(city=>city.id===item.city_id)?.name||'Cidade autorizada'}))}));
  const existingProcessMatches=rowsWithExisting.filter(row=>row.existing_warrant_match_type==='process').length;
  const possibleExistingMatches=rowsWithExisting.filter(row=>row.existing_warrant_match_type==='identity').length;
  let offset=0;
  for(;;){
    if(state.warrantCrosscheckCancelled)throw new Error('Conferência cancelada pelo usuário.');
    const {data,error}=await state.client.from('people').select('id,full_name,cpf_digits,birthday,city_id').in('city_id',cityIds).is('archived_at',null).order('id',{ascending:true}).range(offset,offset+499);
    if(error)throw error;
    people.push(...(data||[]));if((data||[]).length<500)break;offset+=500;
  }
  const preliminary=findWarrantNameCandidates(rowsWithExisting,people,{maxCandidates:10000,includeConflicts:true});
  const candidateIds=[...new Set(preliminary.flatMap(row=>row.candidates.map(person=>person.id)))];
  const peopleDetails=new Map(),confirmedLinksByPerson=new Map(),warrantsById=new Map(warrants.map(warrant=>[warrant.id,warrant]));
  for(let offset=0;offset<candidateIds.length;offset+=100){
    const ids=candidateIds.slice(offset,offset+100);
    const {data,error}=await state.client.from('people').select('id,notes,occurrence_notes').in('id',ids).in('city_id',cityIds);
    if(error)throw error;
    for(const person of data||[])peopleDetails.set(person.id,person);
    const {data:links,error:linkError}=await state.client.from('arrest_warrant_matches').select('person_id,warrant_id').eq('review_status','confirmed').in('person_id',ids).in('city_id',cityIds);
    if(linkError)throw linkError;
    for(const link of links||[]){const list=confirmedLinksByPerson.get(link.person_id)||[];const warrant=warrantsById.get(link.warrant_id);if(warrant)list.push(warrant);confirmedLinksByPerson.set(link.person_id,list)}
  }
  const enrichedPeople=people.map(person=>({...person,...(peopleDetails.get(person.id)||{}),linked_warrants:confirmedLinksByPerson.get(person.id)||[]}));
  const matches=[...previousMatches];let withoutCandidate=previousWithout,processed=0,dataConflictRows=Number(previous?.dataConflictRows||0);
  for(let start=0;start<rowsWithExisting.length;start+=400){
    if(state.warrantCrosscheckCancelled)break;
    const result=findWarrantNameCandidates(rowsWithExisting.slice(start,start+400),enrichedPeople);
    for(const row of result){for(const person of [...row.candidates,...row.excluded_candidates])person.city_name=(state.cities||[]).find(city=>city.id===person.city_id)?.name||'Cidade autorizada';if(row.excluded_candidates?.length)dataConflictRows++;if(row.candidates.length||row.excluded_candidates?.length||row.existing_warrants?.length)matches.push(row);else withoutCandidate++}
    processed=Math.min(start+400,rowsWithExisting.length);
    const progress=Math.min(99,Math.round((start+400)/rowsWithExisting.length*100));
    state.warrantCrosscheckReview={...state.warrantCrosscheckReview,progress,progressLabel:'Conferindo '+Math.min(start+400,rowsWithExisting.length).toLocaleString('pt-BR')+' de '+rowsWithExisting.length.toLocaleString('pt-BR')+' linhas…'};
    const status=document.querySelector('[data-warrant-crosscheck-status]'),bar=document.querySelector('.warrant-crosscheck-progress progress');
    if(status)status.textContent=state.warrantCrosscheckReview.progressLabel;if(bar)bar.value=progress;
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  state.warrantCrosscheckReview={...state.warrantCrosscheckReview,running:false,progress:state.warrantCrosscheckCancelled?Math.round(processed/rowsWithExisting.length*100):100,progressLabel:state.warrantCrosscheckCancelled?'Cancelado antes do fim':'Concluído',matches,totalRows:previousTotal+(state.warrantCrosscheckCancelled?processed:rows.length),withoutCandidate,existingProcessMatches:Number(previous?.existingProcessMatches||0)+existingProcessMatches,possibleExistingMatches:Number(previous?.possibleExistingMatches||0)+possibleExistingMatches,dataConflictRows,cancelled:state.warrantCrosscheckCancelled};
  await renderWarrants();
}
function exportWarrantCrosscheckCsv(){
  const rows=state.warrantCrosscheckReview?.matches||[];if(!rows.length)return;
  const quote=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
  const headers=['Nome na planilha','Nome da mãe','Nome do pai','Número do processo','UF','Situação','Data de nascimento','Arquivo de origem','Mandado já cadastrado por identidade','Cidade do mandado existente','Situação no app','Número do processo no cadastro existente','Status da pessoa','Cidade do cadastro','Nome do cadastro','Dados coincidentes','Dados divergentes','Motivo'];
  const lines=[headers.map(quote).join(';')];
  for(const row of rows){
    const people=[...(row.candidates||[]).map(person=>({...person,comparison_status:'Sugerido'})),...(row.excluded_candidates||[]).map(person=>({...person,comparison_status:'Nome igual, dados divergentes'}))];
    const candidates=people.length?people:[null],existing=row.existing_warrants?.length?row.existing_warrants:[null];
    for(const person of candidates)for(const warrant of existing)lines.push([row.full_name,row.mother_name,row.father_name,row.process_number||row.warrant_number,row.state,row.status,row.birth_date,row.source_file,row.existing_warrant_match_type==='identity'?'Sim (nome/CPF)':'Não',warrant?.city_name,warrant?.status,warrant?.process_number_digits,person?.comparison_status,person?.city_name,person?.full_name,person?.evidence_matches?.join(', '),person?.evidence_conflicts?.join(', '),person?.reason||(row.existing_warrant_match_type==='identity'?'Nome compatível; CPF comparado quando disponível':'')].map(quote).join(';'));
  }
  const blob=new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),anchor=document.createElement('a');
  anchor.href=url;anchor.download='cruzamento-mandados-'+new Date().toISOString().slice(0,10)+'.csv';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

async function openWarrantIntakeForPerson(person,warrantId=null){
  if(!canManageWarrantIntake())throw new Error('Seu perfil não tem permissão para incluir mandados.');
  if(!person?.id)throw new Error('Não foi possível identificar o indivíduo selecionado.');
  if(warrantId){
    if($('#recordDialog')?.open)$('#recordDialog').close();
    state.warrantAttachContext={warrantId:String(warrantId),person};
    state.page='warrants';state.selected=null;state.warrantTab='include';state.warrantQuery='';
    saveLastView();await loadPage();
    document.querySelector('[data-warrant-attach-panel]')?.scrollIntoView({behavior:'smooth',block:'center'});
    return;
  }
  const markup='<div class="dialog-inner person-warrant-quick-dialog"><button class="close" type="button" data-close aria-label="Fechar">×</button><p class="eyebrow">INCLUSÃO DE MANDADO</p><h2>Adicionar mandado para '+esc(formatPersonName(person.full_name))+'</h2><p class="warrant-caution">Os dados pessoais serão aproveitados do cadastro selecionado. Informe somente o que já estiver disponível. O número oficial e o PDF poderão ser completados depois.</p><form id="personWarrantQuickForm" data-person-id="'+esc(person.id)+'" class="warrant-form"><div class="warrant-form-grid"><label>Número do mandado (se disponível)<input name="warrant_number" maxlength="120" autocomplete="off" placeholder="Pode ser informado depois"></label><label>Órgão emissor<input name="source_agency" maxlength="140" value="BNMP"></label><label class="warrant-full-field">Processo/referência (opcional)<input name="source_reference" maxlength="200"></label></div><div class="warrant-actions"><button class="button secondary" type="button" data-close>Cancelar</button><button class="button" type="submit">Salvar dados iniciais</button></div></form></div>';
  renderRecordDialog(markup);showTrackedDialog($('#recordDialog'));
}
async function submitPersonWarrantQuickForm(event){
  event.preventDefault();const form=event.target;
  const values=Object.fromEntries(new FormData(form).entries());
  const {data:warrantId,error}=await state.client.rpc('staff_create_arrest_warrant_for_person',{
    p_person_id:form.dataset.personId,p_warrant_number:values.warrant_number||'',
    p_source_agency:values.source_agency||'BNMP',p_source_reference:values.source_reference||''
  });
  if(error)throw error;
  const {data:person,error:personError}=await state.client.from('people').select('id,full_name,cpf_digits,rg,birthday,address_primary').eq('id',form.dataset.personId).single();
  if(personError)throw personError;
  $('#recordDialog')?.close();
  state.warrantAttachContext={warrantId:String(warrantId),person};
  state.page='warrants';state.selected=null;state.warrantTab='include';state.warrantQuery='';
  saveLastView();await loadPage();
  toast('Mandado incluído e vinculado ao indivíduo. Você pode anexar o PDF agora ou retornar depois aos detalhes para completar o documento.');
}
function warrantAttachFormMarkup(context){
  const person=context?.person||{},warrantId=String(context?.warrantId||'');
  if(!warrantId)return '';
  const fields=[['full_name','Nome completo','text',180],['cpf','CPF','text',14],['person_rg','RG','text',100],['birth_date','Data de nascimento','date',10],['person_address_primary','Endereço','text',1000],['source_agency','Órgão emissor','text',140],['source_reference','Número do processo/referência','text',200],['person_filiation','Filiação','textarea',2000],['person_process_information','Informações processuais','textarea',12000]];
  return '<section class="warrant-inclusion-section warrant-attach-existing" data-warrant-attach-panel><div class="warrant-section-title"><div><h2>Anexar PDF ao mandado existente</h2><p>Indivíduo: <strong>'+esc(formatPersonName(person.full_name||''))+'</strong>. O arquivo será anexado ao registro atual, sem criar outro mandado.</p></div></div><form id="warrantManualForm" class="warrant-form" data-attach-warrant-id="'+esc(warrantId)+'"><div class="warrant-form-grid">'+fields.map(([name,label,type,max])=>'<label'+(type==='textarea'?' class="warrant-full-field"':'')+'>'+label+(type==='textarea'?'<textarea name="'+name+'" rows="3" maxlength="'+max+'">'+esc(name==='full_name'?person.full_name||'':name==='cpf'?person.cpf_digits||'':name==='person_rg'?person.rg||'':name==='birth_date'?person.birthday||'':name==='person_address_primary'?person.address_primary||'':'')+'</textarea>':'<input name="'+name+'" type="'+type+'" maxlength="'+max+'" value="'+esc(name==='full_name'?person.full_name||'':name==='cpf'?person.cpf_digits||'':name==='person_rg'?person.rg||'':name==='birth_date'?person.birthday||'':name==='person_address_primary'?person.address_primary||'':name==='source_agency'?'BNMP':'')+'">')+'</label>').join('')+'<label class="warrant-file-field">Peça em PDF<input id="warrantManualPdf" name="document" type="file" accept="application/pdf,.pdf" required></label></div><div class="warrant-actions"><button class="button secondary" type="button" data-warrant-read-pdf>Preencher sugestões pelo PDF</button><button class="button" type="submit">Anexar PDF ao mandado</button><button class="button secondary" type="button" data-warrant-attach-cancel>Voltar aos mandados</button></div><p class="warrant-caution" id="warrantPdfOcrStatus" role="status" aria-live="polite">A leitura do PDF é local. Confira as informações extraídas antes de anexar.</p></form></section>';
}
async function renderWarrants(){
  const admin=isAdmin();if(!admin&&!['operator','admin'].includes(state.profile?.role)){state.page='people';await loadPage();return}
  const warrants=[];
  for(let offset=0;;offset+=500){
    const {data:page,error}=await state.client.from('arrest_warrants').select(warrantSelect).order('created_at',{ascending:false}).order('id',{ascending:true}).range(offset,offset+499);
    if(error)throw error;warrants.push(...(page||[]));if((page||[]).length<500)break;
  }
  let rows=warrants,matches=[],confirmedMatches=[],docsById=new Map(),proposals=[],duplicateSubmissions=[];
  if(admin){
    const [matchResult,proposalResult,duplicateResult]=await Promise.all([
      state.client.from('arrest_warrant_matches').select('id,warrant_id,person_id,match_basis,confidence,review_status,created_at').eq('review_status','candidate').order('created_at',{ascending:false}).limit(200),
      state.client.from('arrest_warrant_person_proposals').select('id,warrant_id,full_name,cpf_digits,rg,birth_date,address_primary,filiation,process_information,created_at').eq('status','pending').order('created_at',{ascending:false}).limit(100),
      state.client.from('arrest_warrant_duplicate_submissions').select('id,matched_warrant_id,source_kind,duplicate_reason,payload,storage_path,document_name,file_size_bytes,content_sha256,created_at').eq('status','pending').order('created_at',{ascending:false}).limit(200)
    ]);
    if(matchResult.error)throw matchResult.error;
    if(proposalResult.error)throw proposalResult.error;
    if(duplicateResult.error)throw duplicateResult.error;
    matches=matchResult.data||[];proposals=proposalResult.data||[];duplicateSubmissions=duplicateResult.data||[];
    state.pendingWarrantDuplicateCount=duplicateSubmissions.length;state.pendingWarrantReviewCount=matches.length+proposals.length+duplicateSubmissions.length;nav();
  }
  if(rows.length){
    const rowIds=rows.map(w=>w.id);
    const confirmedResults=await Promise.all(Array.from({length:Math.ceil(rowIds.length/200)},(_,chunk)=>state.client.from('arrest_warrant_matches').select('warrant_id,person_id').in('warrant_id',rowIds.slice(chunk*200,(chunk+1)*200)).eq('review_status','confirmed')));
    for(const result of confirmedResults){if(result.error)throw result.error;confirmedMatches.push(...(result.data||[]))}
    if(!admin){const allowed=new Set(confirmedMatches.map(m=>m.warrant_id));rows=rows.filter(w=>allowed.has(w.id))}
  }
  if(rows.length){
    const rowIds=rows.map(w=>w.id);
    const documentResults=await Promise.all(Array.from({length:Math.ceil(rowIds.length/200)},(_,chunk)=>state.client.from('arrest_warrant_documents').select('id,warrant_id,storage_path,file_name').in('warrant_id',rowIds.slice(chunk*200,(chunk+1)*200))));
    for(const result of documentResults){
      if(result.error)throw result.error;
      for(const doc of result.data||[]){const list=docsById.get(doc.warrant_id)||[];list.push(doc);docsById.set(doc.warrant_id,list)}
    }
  }
  const candidateWarrantIds=[...new Set(matches.map(m=>m.warrant_id))],personIds=[...new Set([...matches.map(m=>m.person_id),...confirmedMatches.map(m=>m.person_id)])];
  let warrantMap=new Map(),personMap=new Map();
  const [candidateWarrantsResult,...personResults]=await Promise.all([
    candidateWarrantIds.length?state.client.from('arrest_warrants').select(warrantSelect).in('id',candidateWarrantIds):Promise.resolve({data:[],error:null}),
    ...Array.from({length:Math.ceil(personIds.length/200)},(_,chunk)=>state.client.from('people').select('id,full_name,birthday,photo_path').in('id',personIds.slice(chunk*200,(chunk+1)*200)))
  ]);
  if(candidateWarrantsResult.error)throw candidateWarrantsResult.error;
  warrantMap=new Map((candidateWarrantsResult.data||[]).map(w=>[w.id,w]));
  for(const result of personResults){if(result.error)throw result.error;for(const person of result.data||[])personMap.set(person.id,person)}
  warrantEditRecords.clear();for(const warrant of rows)warrantEditRecords.set(warrant.id,warrant);
  const linkedPeopleByWarrant=new Map();
  for(const match of confirmedMatches){const person=personMap.get(match.person_id);if(!person)continue;const linked=linkedPeopleByWarrant.get(match.warrant_id)||[];linked.push(person);linkedPeopleByWarrant.set(match.warrant_id,linked)}
  const candidateHtml=admin?matches.map(match=>warrantCandidateMarkup(match,warrantMap.get(match.warrant_id),personMap.get(match.person_id))).filter(Boolean).join(''):'';
  let proposalWarrantMap=new Map((rows||[]).map(w=>[w.id,w]));
  const missingProposalWarrantIds=[...new Set(proposals.map(p=>p.warrant_id).filter(id=>!proposalWarrantMap.has(id)))];
  if(missingProposalWarrantIds.length){const {data,error}=await state.client.from('arrest_warrants').select('id,warrant_number,source_agency,status').in('id',missingProposalWarrantIds);if(error)throw error;for(const warrant of data||[])proposalWarrantMap.set(warrant.id,warrant)}
  const proposalHtml=admin?proposals.map(proposal=>'<details class="warrant-proposal-card warrant-proposal-compact"><summary class="warrant-proposal-summary"><span class="warrant-proposal-avatar" aria-hidden="true">'+personIcon()+'</span><span class="warrant-proposal-primary"><span class="warrant-review-tag">Novo cadastro aguardando aprovação</span><strong>'+esc(formatPersonName(proposal.full_name))+'</strong><small>CPF: '+esc(proposal.cpf_digits?formatCpf(proposal.cpf_digits):'Não informado')+'</small></span><span class="warrant-proposal-chevron" aria-hidden="true">⌄</span></summary><div class="warrant-proposal-details"><div class="warrant-proposal-heading"><small>Mandado '+esc(proposalWarrantMap.get(proposal.warrant_id)?.warrant_number||'')+' · '+esc(proposalWarrantMap.get(proposal.warrant_id)?.source_agency||'BNMP')+'</small></div><p class="warrant-proposal-photo-note">Foto não disponível nesta proposta.</p><dl class="warrant-proposal-fields">'+(proposal.rg?'<div><dt>RG</dt><dd>'+esc(proposal.rg)+'</dd></div>':'')+(proposal.birth_date?'<div><dt>Nascimento</dt><dd>'+esc(warrantDate(proposal.birth_date))+'</dd></div>':'')+(proposal.address_primary?'<div><dt>Endereço</dt><dd>'+esc(proposal.address_primary)+'</dd></div>':'')+(proposal.filiation?'<div><dt>Filiação</dt><dd>'+esc(proposal.filiation).replace(/\\n/g,'<br>')+'</dd></div>':'')+(proposal.process_information?'<div><dt>Informações processuais</dt><dd>'+esc(proposal.process_information).replace(/\\n/g,'<br>')+'</dd></div>':'')+'</dl><p class="warrant-caution">Confira os dados e o documento anexado. Aprovar criará o indivíduo e vinculará o mandado; rejeitar mantém o mandado sem novo cadastro.</p><div class="warrant-actions"><button class="button" type="button" data-warrant-proposal-approve="'+esc(proposal.id)+'" data-proposal-name="'+esc(formatPersonName(proposal.full_name))+'">Aprovar e criar indivíduo</button><button class="button secondary" type="button" data-warrant-proposal-reject="'+esc(proposal.id)+'">Rejeitar proposta</button></div></div></details>').join(''):'';

  const duplicateHtml=admin?duplicateSubmissions.map(row=>warrantDuplicateSubmissionMarkup(row,warrants.find(w=>w.id===row.matched_warrant_id))).join(''):'';
  const importPreview=warrantImportPreview?'<div class="warrant-import-preview"><strong>Planilha pronta para conferência</strong><p>'+warrantImportPreview.parsed.records.length+' registros pendentes · '+(warrantImportPreview.parsed.hasCpfColumn?'coluna CPF identificada':'a planilha não contém coluna CPF')+' · '+warrantImportPreview.parsed.duplicateRows+' linhas repetidas encaminhadas para revisão ('+warrantImportPreview.parsed.duplicateProcessRows+' por processo) · '+warrantImportPreview.parsed.skippedNotPending+' fora da situação pendente · '+warrantImportPreview.parsed.invalidRows.length+' linhas com dados incompletos ou data inválida · '+warrantImportPreview.parsed.invalidCpfRows+' CPFs inválidos ignorados.</p>'+(warrantImportPreview.parsed.statusColumnPresent?'':'<label class="warrant-import-confirm"><input type="checkbox" data-warrant-confirm-all-pending> Confirmo que todos os registros desta planilha estão pendentes.</label>')+'<p>Os nomes só serão associados a indivíduos como candidatos para revisão. Nenhum alerta será mostrado aos operadores antes da confirmação administrativa.</p><div class="warrant-actions"><button class="button" type="button" data-warrant-import>Importar lista</button><button class="button secondary" type="button" data-warrant-cancel-import>Cancelar</button></div></div>':'';
  const toolsHtml=admin?'<section class="warrant-admin-tools"><div class="warrant-tool-card"><h2>Importar planilha de mandados</h2><p>Selecione CSV. O arquivo é lido no navegador; os registros são gravados de forma privada no Supabase e os possíveis nomes ficam aguardando revisão.</p><label class="button secondary warrant-file-label">Selecionar planilha CSV<input type="file" accept=".csv,text/csv" data-warrant-csv hidden></label>'+importPreview+'</div><div class="warrant-tool-card warrant-pdf-batch-tool"><h2>Importar vários mandados em PDF</h2><p>Selecione até '+MAX_WARRANT_PDF_BATCH+' peças (máximo de '+Math.round(MAX_WARRANT_PDF_BATCH_BYTES/1024/1024)+' MB no total; '+Math.round(MAX_WARRANT_PDF_FILE_BYTES/1024/1024)+' MB por arquivo). Os PDFs são lidos localmente, um por vez, e cada mandado fica em uma ficha para conferência antes do envio.</p><div class="warrant-pdf-file-actions"><label class="button secondary warrant-file-label" aria-disabled="'+(warrantPdfBatchReading?'true':'false')+'">Selecionar um PDF<input class="warrant-pdf-input" type="file" accept="application/pdf,.pdf" data-warrant-pdf-batch aria-label="Selecionar um PDF de mandado"'+(warrantPdfBatchReading?' disabled':'')+'></label><label class="button secondary warrant-file-label" aria-disabled="'+(warrantPdfBatchReading?'true':'false')+'">Selecionar vários PDFs (até '+MAX_WARRANT_PDF_BATCH+')<input class="warrant-pdf-input" type="file" accept="application/pdf,.pdf" data-warrant-pdf-batch multiple aria-label="Selecionar vários arquivos PDF de mandados"'+(warrantPdfBatchReading?' disabled':'')+'></label></div><p class="warrant-pdf-selection-help" data-warrant-pdf-selection-help>No celular, toque em “Selecionar um PDF” e escolha o arquivo em Downloads ou Arquivos. Aguarde a leitura e confira o PDF na fila antes de salvar. A fila fica guardada neste aparelho se o app for suspenso.'+(state.cities.find(city=>city.id===state.activeCityId)?.name?'<br><strong>Destino: '+esc(state.cities.find(city=>city.id===state.activeCityId).name)+'</strong>.':'')+'</p></div><details class="warrant-tool-card warrant-manual-tool"><summary><strong>Novo mandado individual</strong><span>Adicionar um registro e anexar a peça em PDF; os campos serão sugeridos localmente para conferência.</span></summary><form id="warrantManualForm" class="warrant-form"><div class="warrant-form-grid"><label>Número do mandado (se disponível)<input name="warrant_number" maxlength="120" autocomplete="off" placeholder="Pode ser informado depois"></label><label>Nome completo<input name="full_name" required maxlength="180" autocomplete="off"></label><label>CPF (opcional)<input name="cpf" inputmode="numeric" maxlength="14" placeholder="000.000.000-00"></label><label>RG (opcional)<input name="person_rg" maxlength="100" autocomplete="off"></label><label>Data de nascimento (opcional)<input name="birth_date" type="date"></label><label>Endereço (opcional)<input name="person_address_primary" maxlength="1000" autocomplete="street-address"></label><label>Órgão emissor<input name="source_agency" value="BNMP" maxlength="140"></label><label>Processo/referência<input name="source_reference" maxlength="200"></label><label class="warrant-file-field">Peça em PDF (opcional)<input id="warrantManualPdf" name="document" type="file" accept="application/pdf,.pdf"></label><label class="warrant-full-field">Filiação<textarea name="person_filiation" rows="3" maxlength="2000"></textarea></label><label class="warrant-full-field">Informações processuais<textarea name="person_process_information" rows="4" maxlength="12000"></textarea></label></div><div class="warrant-actions"><button class="button secondary" type="button" data-warrant-read-pdf>Preencher sugestões pelo PDF</button><button class="button" type="submit">Salvar mandado</button></div><p class="warrant-caution" id="warrantPdfOcrStatus" role="status" aria-live="polite">A leitura é local. Confira cada campo antes de salvar; um novo indivíduo ficará aguardando aprovação.</p></form></details>'+warrantPdfBatchMarkup()+'</section>':'';
  const reviewHtml=admin?'<section class="warrant-review-workflow"><div class="warrant-section-title"><div><h2>Revisão administrativa</h2><p>Confirme correspondências e cadastros sugeridos antes de exibi-los aos operadores.</p></div></div>'+(candidateHtml?'<section class="warrant-review-section"><div class="warrant-section-title"><div><h2>Correspondências para revisar</h2><p>'+matches.length+' sugestão(ões); nenhuma fica visível aos operadores antes da confirmação.</p></div></div><div class="warrant-review-list">'+candidateHtml+'</div></section>':'<div class="warrant-empty-review">Não há correspondências aguardando revisão.</div>')+(proposalHtml?'<section class="warrant-review-section"><div class="warrant-section-title"><div><h2>Indivíduos novos para aprovação</h2><p>'+proposals.length+' proposta(s) aguardando decisão administrativa.</p></div></div><div class="warrant-review-list">'+proposalHtml+'</div></section>':'')+(duplicateHtml?'<section class="warrant-review-section"><div class="warrant-section-title"><div><h2>Possíveis mandados duplicados</h2><p>'+duplicateSubmissions.length+' submissão(ões) preservadas aguardando decisão.</p></div></div><div class="warrant-review-list">'+duplicateHtml+'</div></section>':'')+'</section>':'';
  const list=rows.length?'<div class="warrant-record-list">'+rows.map(w=>warrantRecordMarkup(w,admin,docsById,linkedPeopleByWarrant.get(w.id)||[])).join('')+'</div>':'<div class="empty" data-warrant-no-records>Nenhum mandado cadastrado ou vinculado.</div>';
  const searchBox='<div class="warrant-list-search"><label class="warrant-search-label" for="warrantListSearch">Pesquisar mandados</label><div class="search-control warrant-search-control"><input class="search" id="warrantListSearch" type="search" data-warrant-list-search value="'+esc(state.warrantQuery||'')+'" placeholder="Nome, CPF, número ou processo" autocomplete="off"><button class="button search-button" type="button" data-warrant-search-focus aria-label="Pesquisar mandados" title="Pesquisar mandados">'+uiIcon('search')+'</button></div><span class="warrant-list-count" data-warrant-list-count aria-live="polite"></span></div>';
  if(!admin)state.warrantTab='list';
  const tabBar=admin?'<nav class="warrant-tabs" aria-label="Seções de mandados"><button type="button" class="team-tab warrant-tab '+(state.warrantTab==='list'?'active':'')+'" data-warrant-tab="list">Mandados incluídos <span>'+rows.length+'</span></button><button type="button" class="team-tab warrant-tab '+(state.warrantTab==='include'?'active':'')+'" data-warrant-tab="include">Incluir mandados</button><button type="button" class="team-tab warrant-tab '+(state.warrantTab==='crosscheck'?'active':'')+'" data-warrant-tab="crosscheck">Cruzar planilhas</button><button type="button" class="team-tab warrant-tab '+(state.warrantTab==='review'?'active':'')+'" data-warrant-tab="review">Revisão <span>'+(matches.length+proposals.length+duplicateSubmissions.length)+'</span></button></nav>':'';
  const inclusionSection='<section class="warrant-inclusion-section"><div class="warrant-section-title"><div><h2>Incluir mandados</h2><p>Importe uma planilha, envie até '+MAX_WARRANT_PDF_BATCH+' PDFs ou cadastre um mandado.</p></div></div>'+toolsHtml+'</section>';
  const activeSection='<section class="warrant-active-section"><div class="warrant-section-title"><div><h2>'+(admin?'Mandados já incluídos':'Mandados vinculados')+'</h2><p>Registros disponíveis conforme seu perfil.</p></div>'+(admin?'<button type="button" class="button danger small" data-warrant-delete-all '+(rows.length+duplicateSubmissions.length?'':'disabled')+'>Excluir todos os mandados</button>':'')+'</div>'+searchBox+list+'<div class="empty warrant-search-empty" data-warrant-search-empty hidden>Nenhum mandado corresponde à pesquisa.</div></section>';
  const crosscheckSection='<section class="warrant-inclusion-section">'+warrantCrosscheckMarkup()+'</section>';const tabContent=admin?(state.warrantTab==='include'?inclusionSection:state.warrantTab==='crosscheck'?crosscheckSection:state.warrantTab==='review'?reviewHtml:activeSection):state.warrantTab==='include'&&state.warrantAttachContext?warrantAttachFormMarkup(state.warrantAttachContext):activeSection;
  const pageHtml='<section class="page-section warrants-page"><header class="warrant-page-header"><div><p class="eyebrow">CADASTRO CRIMINAL</p><h1>Mandados de prisão</h1><p class="muted">'+(admin?'Consulte, inclua e revise mandados de prisão.':'Consulte os mandados vinculados a indivíduos revisados pela administração.')+'</p></div>'+(admin?'<span class="warrant-admin-pill">Área administrativa</span>':'')+'</header>'+tabBar+tabContent+'</section>';
  const warrantStats={total:rows.length,active:rows.filter(w=>w.status==='pending').length,reported:rows.filter(w=>w.status==='discharge_reported').length,closed:rows.filter(w=>!['pending','discharge_reported'].includes(w.status)).length};
  await renderWarrantWorkspace(pageHtml,warrantStats,admin);
  document.querySelectorAll('[data-warrant-tab]').forEach(button=>button.addEventListener('click',async()=>{state.warrantTab=button.dataset.warrantTab;saveLastView();await renderWarrants()}));
  const warrantSearchInput=document.querySelector('[data-warrant-list-search]'),warrantSearchButton=document.querySelector('[data-warrant-search-focus]');if(warrantSearchInput){warrantSearchInput.addEventListener('input',()=>{state.warrantQuery=warrantSearchInput.value;filterWarrantList()});warrantSearchInput.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();state.warrantQuery=warrantSearchInput.value;filterWarrantList()}})}if(warrantSearchButton)warrantSearchButton.addEventListener('click',()=>{state.warrantQuery=warrantSearchInput?.value||'';filterWarrantList()});filterWarrantList();
  if(personIds.length)void loadWarrantReviewPhotos(personMap);
}

async function warrantReadCsv(file){
  let text=await file.text();const replacements=(text.match(/\uFFFD/g)||[]).length;
  if(replacements>1){try{text=new TextDecoder('windows-1252').decode(await file.arrayBuffer())}catch{}}
  return parseWarrantCsv(text);
}
function warrantDuplicateKeys(record){
  const name=normalizeWarrantName(record.full_name||'');
  const number=String(record.warrant_number||'').trim().toLocaleUpperCase('pt-BR');
  const agency=String(record.source_agency||'BNMP').trim().toLocaleUpperCase('pt-BR');
  if(!name||!isSpecificWarrantNumber(number))return [];
  return ['identity:'+agency+'|'+number+'|'+name];
}
async function findWarrantDuplicateTargets(records){
  const targets=new Map(),wantedKeys=new Set((records||[]).flatMap(record=>warrantDuplicateKeys(record)));
  const rows=[];let offset=0;
  for(;;){
    const {data,error}=await state.client.from('arrest_warrants').select('id,city_id,full_name,cpf_digits,warrant_number,source_agency').eq('city_id',state.activeCityId).order('id',{ascending:true}).range(offset,offset+499);
    if(error)throw error;
    rows.push(...(data||[]));if((data||[]).length<500)break;offset+=500;
  }
  for(const row of rows){
    const key=warrantDuplicateKeys(row)[0];
    if(!key||!wantedKeys.has(key))continue;
    const list=targets.get(key)||[];
    list.push(row);targets.set(key,list);
  }
  return targets;
}
function warrantTargetForRecord(record,targets){
  const key=warrantDuplicateKeys(record)[0];
  if(!key)return null;
  const cpf=String(record.cpf_digits||'').replace(/\D/g,'');
  const candidates=targets.get(key)||[];
  const target=candidates.find(row=>{
    const existingCpf=String(row.cpf_digits||'').replace(/\D/g,'');
    return !cpf||!existingCpf||cpf===existingCpf;
  });
  return target?{warrantId:target.id,reason:'person_identity'}:null;
}
async function warrantImportCsv(){
  if(!isAdmin()||!warrantImportPreview)throw new Error('Selecione uma planilha antes de importar.');
  const parsed=warrantImportPreview.parsed,allRecords=[...(parsed.records||[]),...(parsed.duplicateRecords||[]).map(item=>item.record)];
  if(!parsed.statusColumnPresent&&!document.querySelector('[data-warrant-confirm-all-pending]')?.checked)throw new Error('A planilha não tem coluna de situação. Confirme que todos os registros estão pendentes para importar.');
  if(!allRecords.length)throw new Error('Não há registros pendentes válidos para importar.');
  const userId=state.session.user.id,fileName=warrantImportPreview.fileName.slice(0,180),{data:batch,error:batchError}=await state.client.from('arrest_warrant_import_batches').insert({source_file_name:fileName,source_type:'csv',records_total:allRecords.length+parsed.invalidRows.length,created_by:userId}).select('id').single();
  if(batchError)throw batchError;
  const before=await findWarrantDuplicateTargets(allRecords),pending=[],recordsToInsert=[];
  for(const record of parsed.records||[]){const match=warrantTargetForRecord(record,before);if(match)pending.push({record,match,reason:match.reason});else recordsToInsert.push(record)}
  const insertedKeys=new Map();let insertedCount=0;
  for(let i=0;i<recordsToInsert.length;i+=50){
    const chunk=recordsToInsert.slice(i,i+50),payload=chunk.map(row=>({...row,import_batch_id:batch.id,created_by:userId,updated_by:userId}));
    const {data,error:insertError}=await state.client.from('arrest_warrants').insert(payload).select('id,warrant_number,source_agency,process_number_digits');
    if(insertError){
      if(insertError.code!=='23505')throw insertError;
      // Recover per row so a uniqueness race or same-agency/number conflict is
      // preserved in admin review instead of silently discarded by upsert.
      for(const row of chunk){
        const existing=await findWarrantDuplicateTargets([row]),match=warrantTargetForRecord(row,existing);
        if(match){pending.push({record:row,match,reason:'concurrent_insert'});continue}
        const one={...row,import_batch_id:batch.id,created_by:userId,updated_by:userId};
        const single=await state.client.from('arrest_warrants').insert(one).select('id,warrant_number,source_agency,process_number_digits').single();
        if(single.error){
          if(single.error.code==='23505'){
            const refreshed=await findWarrantDuplicateTargets([row]),again=warrantTargetForRecord(row,refreshed);
            if(again){pending.push({record:row,match:again,reason:'concurrent_insert'});continue}
          }
          throw single.error;
        }
        const saved=single.data;insertedCount++;for(const key of warrantDuplicateKeys({...row,process_number_digits:saved.process_number_digits}))insertedKeys.set(key,saved);
      }
      continue;
    }
    for(const saved of data||[]){insertedCount++;const sourceReference=chunk.find(row=>row.warrant_number===saved.warrant_number&&row.source_agency===saved.source_agency)?.source_reference;for(const key of warrantDuplicateKeys({...saved,source_reference}))insertedKeys.set(key,saved)}
  }
  const after=await findWarrantDuplicateTargets(allRecords);
  for(const item of parsed.duplicateRecords||[]){
    const record=item.record;let match=warrantTargetForRecord(record,before)||warrantTargetForRecord(record,after);
    if(!match){for(const key of warrantDuplicateKeys(record)){const inserted=insertedKeys.get(key);if(inserted){match={warrantId:inserted.id,reason:'csv_duplicate'};break}}}
    if(!match)throw new Error('Uma linha repetida da planilha não foi ligada ao registro de origem. A importação foi mantida para revisão; atualize a tela e tente novamente.');
    pending.push({record,match,reason:'csv_duplicate'});
  }
  for(const item of pending){
    const record=item.record,payload={...record,source_kind:'csv',status:'pending'};
    await stageDuplicateWarrantSubmission(payload,item.match.warrantId,item.reason==='csv_duplicate'?'csv_duplicate':item.reason,null,batch.id,null);
  }
  const ids=[...new Set([...insertedKeys.values()].map(row=>row.id))];
  const ignored=Number(parsed.invalidRows.length||0);
  const {error:updateError}=await state.client.from('arrest_warrant_import_batches').update({records_inserted:insertedCount,records_ignored:ignored}).eq('id',batch.id);
  if(updateError)throw updateError;
  let suggestionErrors=0;
  for(let i=0;i<ids.length;i+=6){
    const results=await Promise.all(ids.slice(i,i+6).map(id=>state.client.rpc('admin_suggest_arrest_warrant_matches',{p_warrant_id:id})));
    suggestionErrors+=results.filter(result=>result.error).length;
  }
  warrantImportPreview=null;warrantSearchResults.clear();
  toast(insertedCount+' mandado(s) novo(s) importado(s). '+(pending.length?pending.length+' possível(is) duplicidade(s) preservada(s) para aprovação/rejeição administrativa. ':'')+(suggestionErrors?'Algumas correspondências precisam ser refeitas pela revisão administrativa.':''));
  await renderWarrants();
}
function showWarrantReportDialog(warrantId){
  const today=new Date().toISOString().slice(0,10);
  $('#recordDialog').innerHTML='<button class="close" type="button" data-close aria-label="Fechar">×</button><div class="dialog-content"><p class="eyebrow">ATUALIZAÇÃO DE STATUS</p><h2>Informar mandado baixado</h2><p class="warrant-caution">A baixa será enviada para conferência do administrador. Se não tiver o número do documento oficial, você pode registrar sem ele.</p><form id="warrantReportForm" data-warrant-id="'+warrantId+'" class="warrant-form"><label>Data da baixa<input name="discharge_date" type="date" required max="'+today+'" value="'+today+'"></label><label>Referência oficial (opcional)<input name="reference" maxlength="200" placeholder="Número do documento, se disponível"></label><label>Observações (opcional)<textarea name="notes" rows="3" maxlength="1000" placeholder="Informações para ajudar na conferência"></textarea></label><div class="warrant-actions"><button class="button secondary" type="button" data-close>Cancelar</button><button class="button" type="submit">Enviar para conferência</button></div></form></div>';showTrackedDialog($('#recordDialog'));
}
function showWarrantEditDialog(warrantId){
  if(!isAdmin())throw new Error('Apenas administradores podem editar mandados.');
  const warrant=warrantEditRecords.get(String(warrantId));
  if(!warrant)throw new Error('Não foi possível localizar este mandado na lista. Atualize a tela e tente novamente.');
  $('#recordDialog').innerHTML='<button class="close" type="button" data-close aria-label="Fechar">×</button><div class="dialog-content"><p class="eyebrow">EDIÇÃO ADMINISTRATIVA</p><h2>Editar informações do mandado</h2><p class="warrant-caution">A edição fica registrada no histórico. A situação da baixa e os vínculos com indivíduos são tratados separadamente.</p><form id="warrantEditForm" data-warrant-id="'+esc(warrant.id)+'" data-warrant-updated-at="'+esc(warrant.updated_at||'')+'" class="warrant-form"><div class="warrant-form-grid"><label>Número do mandado<input name="warrant_number" required maxlength="120" autocomplete="off" value="'+esc(warrant.warrant_number||'')+'"></label><label>Nome completo<input name="full_name" required maxlength="180" autocomplete="off" value="'+esc(formatPersonName(warrant.full_name||''))+'"></label><label>CPF (opcional)<input name="cpf" inputmode="numeric" maxlength="14" placeholder="000.000.000-00" value="'+esc(warrant.cpf_digits||'')+'"></label><label>Data de nascimento (opcional)<input name="birth_date" type="date" value="'+esc(String(warrant.birth_date||'').slice(0,10))+'"></label><label>Órgão emissor<input name="source_agency" required maxlength="140" value="'+esc(warrant.source_agency||'BNMP')+'"></label><label>Processo/referência<input name="source_reference" maxlength="200" value="'+esc(warrant.source_reference||'')+'"></label><label>Apelido (opcional)<input name="alias" maxlength="180" value="'+esc(warrant.alias||'')+'"></label><label>Nome da mãe (opcional)<input name="mother_name" maxlength="180" value="'+esc(warrant.mother_name||'')+'"></label><label>Nome do pai (opcional)<input name="father_name" maxlength="180" value="'+esc(warrant.father_name||'')+'"></label></div><div class="warrant-summary">Situação atual: '+esc(warrantStatusLabel(warrant.status))+' · Origem: '+esc(warrant.source_kind==='csv'?'Planilha':warrant.source_kind==='pdf'?'PDF':'Manual')+'</div><p class="warrant-caution">Salvar não altera nem confirma associações existentes, baixa do mandado ou arquivos PDF anexados.</p><div class="warrant-actions"><button class="button secondary" type="button" data-close>Cancelar</button><button class="button" type="submit">Salvar alterações</button></div></form></div>';showTrackedDialog($('#recordDialog'));
}

function showWarrantDeleteAllDialog(){
  if(!isAdmin())throw new Error('Apenas administradores podem excluir mandados.');
  const warrantCount=warrantEditRecords.size,submissionCount=Number(state.pendingWarrantDuplicateCount)||0,count=warrantCount+submissionCount;
  if(!count)throw new Error('Não há mandados ou pendências para excluir nesta cidade.');
  $('#recordDialog').innerHTML='<button class="close" type="button" data-close aria-label="Fechar">×</button><div class="dialog-content"><p class="eyebrow">EXCLUSÃO ADMINISTRATIVA</p><h2>Excluir mandados e pendências?</h2><p>Esta ação removerá '+warrantCount+' mandado(s) e '+submissionCount+' pendência(s) desta cidade, além dos vínculos e PDFs anexados. Os registros de auditoria serão preservados. A exclusão não pode ser desfeita.</p><form id="warrantDeleteAllForm"><label class="field">Para confirmar, digite APAGAR TODOS<input name="confirmation" required autocomplete="off" spellcheck="false"></label><div class="dialog-actions"><button class="button secondary" type="button" data-close>Cancelar</button><button class="button danger" type="submit">Excluir todos</button></div></form></div>';
  showTrackedDialog($('#recordDialog'));
}
async function submitWarrantDeleteAll(event){
  event.preventDefault();
  if(!isAdmin())throw new Error('Apenas administradores podem excluir mandados.');
  const form=event.target,submit=event.submitter;
  if(String(new FormData(form).get('confirmation')||'').trim()!=='APAGAR TODOS')throw new Error('Digite APAGAR TODOS exatamente para confirmar.');
  if(submit)submit.disabled=true;
  try{
    const {data,error}=await state.client.rpc('admin_delete_all_arrest_warrants');
    if(error)throw error;
    const paths=[...new Set((Array.isArray(data?.storage_paths)?data.storage_paths:[]).filter(path=>typeof path==='string'&&path&&!path.startsWith('drive:')))];
    let storageWarning='';
    for(let offset=0;offset<paths.length;offset+=100){
      const {error:storageError}=await state.client.storage.from('warrant-documents').remove(paths.slice(offset,offset+100));
      if(storageError){storageWarning=' Os registros foram removidos, mas alguns PDFs privados não foram apagados do armazenamento.';break}
    }
    const deleted=Number(data?.deleted_count)||0;
    warrantSearchResults.clear();warrantEditRecords.clear();$('#recordDialog').close();
    toast(storageWarning?'Mandados e pendências removidos desta cidade.'+storageWarning:'Mandados e pendências desta cidade foram removidos. PDFs anexados excluídos; histórico de auditoria preservado.');
    await renderWarrants();
  }finally{if(submit&&$('#recordDialog')?.open)submit.disabled=false}
}
function showWarrantDeleteDialog(warrantId){
  if(!isAdmin())throw new Error('Apenas administradores podem excluir mandados.');
  const warrant=warrantEditRecords.get(String(warrantId));
  if(!warrant)throw new Error('Não foi possível localizar este mandado na lista. Atualize a tela e tente novamente.');
  $('#recordDialog').innerHTML='<button class="close" type="button" data-close aria-label="Fechar">×</button><div class="dialog-content"><p class="eyebrow">EXCLUSÃO ADMINISTRATIVA</p><h2>Excluir mandado?</h2><div class="warrant-summary"><strong>'+esc(formatPersonName(warrant.full_name))+'</strong><br>'+esc(warrantNumberLine(warrant.warrant_number))+(warrant.source_reference?'<br>Processo/referência: '+esc(warrant.source_reference):'')+'</div><p class="warrant-caution">O mandado, os vínculos e as propostas relacionadas serão removidos. O histórico de auditoria será preservado. A exclusão não pode ser desfeita.</p><form id="warrantDeleteForm" data-warrant-id="'+esc(warrant.id)+'" class="warrant-form"><div class="warrant-actions"><button class="button secondary" type="button" data-close>Cancelar</button><button class="button danger" type="submit">Excluir mandado</button></div></form></div>';
  showTrackedDialog($('#recordDialog'));
}
async function submitWarrantDelete(event){
  event.preventDefault();
  if(!isAdmin())throw new Error('Apenas administradores podem excluir mandados.');
  const form=event.target,id=form.dataset.warrantId,submit=event.submitter;
  if(submit)submit.disabled=true;
  try{
    const {data,error}=await state.client.rpc('admin_delete_arrest_warrant',{p_warrant_id:id});
    if(error)throw error;
    const paths=Array.isArray(data?.storage_paths)?data.storage_paths.filter(path=>typeof path==='string'&&path&&!path.startsWith('drive:')):[];
    let storageWarning='';
    if(paths.length){
      const {error:storageError}=await state.client.storage.from('warrant-documents').remove(paths);
      if(storageError)storageWarning=' O registro foi removido, mas não foi possível excluir um ou mais PDFs privados do armazenamento.';
    }
    $('#recordDialog').close();
    warrantSearchResults.delete(id);
    toast(storageWarning?'Mandado excluído;'+storageWarning:'Mandado excluído. O histórico de auditoria foi preservado.');
    await renderWarrants();
  }finally{
    if(submit&&$('#recordDialog')?.open)submit.disabled=false;
  }
}

async function saveWarrantEdit(event){
  event.preventDefault();
  if(!isAdmin())throw new Error('Apenas administradores podem editar mandados.');
  const form=event.target,id=form.dataset.warrantId,values=Object.fromEntries(new FormData(form).entries());
  const warrant_number=String(values.warrant_number||'').trim().toLocaleUpperCase('pt-BR');
  const full_name=formatPersonName(values.full_name);
  const cpf=String(values.cpf||'').replace(/\D/g,'');
  const source_agency=String(values.source_agency||'').trim().toLocaleUpperCase('pt-BR')||'BNMP';
  if(warrant_number.length<1||warrant_number.length>120)throw new Error('Confira o número do mandado.');
  if(full_name.length<2||full_name.length>180)throw new Error('Confira o nome completo.');
  if(cpf&&(!/^\d{11}$/.test(cpf)||!isValidCpf(cpf)))throw new Error('Confira o CPF. Informe um CPF válido com 11 números.');
  if(source_agency.length>140)throw new Error('Confira o órgão emissor.');
  const updated={
    warrant_number,
    full_name,
    cpf_digits:cpf||null,
    birth_date:String(values.birth_date||'').trim()||null,
    source_agency,
    source_reference:String(values.source_reference||'').trim().slice(0,200),
    alias:String(values.alias||'').trim().slice(0,180),
    mother_name:String(values.mother_name||'').trim().slice(0,180),
    father_name:String(values.father_name||'').trim().slice(0,180),
    updated_by:state.session.user.id,
    updated_at:new Date().toISOString()
  };
  let request=state.client.from('arrest_warrants').update(updated).eq('id',id);
  if(form.dataset.warrantUpdatedAt)request=request.eq('updated_at',form.dataset.warrantUpdatedAt);
  const {data,error}=await request.select('id').maybeSingle();
  if(error?.code==='23505')throw new Error('Já existe um mandado com esse número e órgão emissor.');
  if(error)throw error;
  if(!data)throw new Error('O mandado mudou desde que você abriu a edição ou não está mais disponível. Atualize a lista e tente novamente.');
  $('#recordDialog').close();
  warrantSearchResults.delete(id);
  toast('Informações do mandado atualizadas. A alteração foi registrada no histórico.');
  await renderWarrants();
}
function showWarrantConfirmDialog(button){
  const id=button.dataset.warrantConfirmDischarge||button.dataset.warrantConfirmDischargeId||button.getAttribute('data-warrant-confirm-discharge');
  const suggestedDate=button.dataset.warrantConfirmDate||'',suggestedRef=button.dataset.warrantConfirmReference||'';
  const today=new Date().toISOString().slice(0,10);
  $('#recordDialog').innerHTML='<button class="close" type="button" data-close aria-label="Fechar">×</button><div class="dialog-content"><p class="eyebrow">REVISÃO ADMINISTRATIVA</p><h2>Confirmar baixa do mandado</h2><p class="warrant-caution">Confira a baixa na fonte oficial antes de concluir. Esta confirmação remove o aviso ativo do cadastro.</p><form id="warrantConfirmForm" data-warrant-id="'+id+'" class="warrant-form"><div class="warrant-summary">Baixa informada em '+esc(warrantDate(suggestedDate))+' · Referência: '+esc(suggestedRef||'—')+'</div><label>Data confirmada<input name="confirmed_date" type="date" required max="'+today+'" value="'+esc(suggestedDate||today)+'"></label><label>Referência oficial confirmada<input name="reference" required maxlength="200" value="'+esc(suggestedRef)+'"></label><label>Observações (opcional)<textarea name="notes" rows="3" maxlength="1000"></textarea></label><div class="warrant-actions"><button class="button secondary" type="button" data-close>Cancelar</button><button class="button" type="submit">Confirmar baixa</button></div></form></div>';showTrackedDialog($('#recordDialog'));
}
async function sha256Hex(value){
  const bytes=value instanceof Blob?await value.arrayBuffer():value;
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}
async function findExactWarrantPdf(file,contentSha256){
  const matches=[];
  for(let offset=0;;offset+=200){
    const {data,error}=await state.client.from('arrest_warrant_documents').select('id,warrant_id,storage_path,file_size_bytes,content_sha256').eq('file_size_bytes',file.size).range(offset,offset+199);
    if(error)throw new Error('Não foi possível conferir se o PDF já está armazenado. Nada foi incluído; tente novamente.');
    matches.push(...(data||[]));if((data||[]).length<200)break;
  }
  let uncertain=null;
  for(const document of matches){
    if(document.content_sha256){
      if(document.content_sha256===contentSha256)return{warrantId:document.warrant_id,documentId:document.id,reason:'pdf_exact_hash',contentSha256};
      continue;
    }
    try{
      const existingHash=await sha256Hex(await loadWarrantPdfBytes(document.storage_path));
      if(existingHash===contentSha256)return{warrantId:document.warrant_id,documentId:document.id,reason:'pdf_exact_hash',contentSha256};
    }catch{
      uncertain=uncertain||{warrantId:document.warrant_id,documentId:document.id,reason:'pdf_candidate',contentSha256};
    }
  }
  return uncertain;
}
async function stageDuplicateWarrantSubmission(payload,matchedWarrantId,reason,file=null,importBatchId=null,contentSha256=null){
  if(!isAdmin())throw new Error('Apenas administradores podem encaminhar mandados para revisão.');
  if(!matchedWarrantId)throw new Error('Foi encontrada uma possível duplicidade, mas o mandado correspondente não foi identificado. Nenhuma informação foi descartada; atualize a lista e tente novamente.');
  const id=crypto.randomUUID(),userId=state.session.user.id,path=file?userId+'/'+id+'/'+crypto.randomUUID()+'.pdf':null;
  if(file){const {error}=await state.client.storage.from('warrant-documents').upload(path,file,{contentType:'application/pdf',upsert:false});if(error)throw error}
  const row={id,matched_warrant_id:matchedWarrantId,import_batch_id:importBatchId,source_kind:payload.source_kind||'manual',duplicate_reason:reason,payload,storage_path:path,document_name:file?file.name.slice(0,220):null,file_size_bytes:file?file.size:null,content_sha256:file?contentSha256:null,submitted_by:userId};
  const {error}=await state.client.from('arrest_warrant_duplicate_submissions').insert(row);
  if(error){if(path)await state.client.storage.from('warrant-documents').remove([path]);throw error}
  return{id,duplicatePending:true,reviewMessage:' Este mandado foi preservado e enviado para aprovação administrativa como possível duplicidade.',documentSaved:true,documentWarning:''};
}
async function saveWarrantRecord(values,file=null){
  if(!isAdmin())throw new Error('Apenas administradores podem incluir mandados.');
  const name=formatPersonName(values.full_name),cpf=String(values.cpf||values.cpf_digits||'').replace(/\D/g,'');
  const rg=String(values.person_rg||values.rg||'').trim(),address=String(values.person_address_primary||values.address_primary||'').trim(),filiation=String(values.person_filiation||values.filiation||'').trim(),processInformation=String(values.person_process_information||values.process_information||'').trim(),sourceReference=String(values.source_reference||'').trim();
  const number=String(file?sourceReference:(values.warrant_number||('PENDENTE-'+crypto.randomUUID().slice(0,8).toUpperCase()))).trim().toLocaleUpperCase('pt-BR');
  const sourceAgency=String(values.source_agency||'BNMP').trim().toLocaleUpperCase('pt-BR')||'BNMP';
  if(file&&!normalizeWarrantProcessNumber(sourceReference))throw new Error('Informe o número completo do processo do mandado antes de salvar o PDF.');
  if(!file&&!number)throw new Error('Informe o número do mandado.');
  if(!name)throw new Error('Informe o nome completo do indivíduo.');
  if(cpf&&(!/^\d{11}$/.test(cpf)||!isValidCpf(cpf)))throw new Error('Confira o CPF informado.');
  if(file&&(file.type!=='application/pdf'&&!/\.pdf$/i.test(file.name)))throw new Error('Selecione um arquivo PDF válido.');
  if(file&&file.size>20*1024*1024)throw new Error('Cada PDF deve ter até 20 MB.');
  const sourceKind=file?'pdf':String(values.source_kind||'manual');
  const payload={warrant_number:number,full_name:name,cpf_digits:cpf||null,birth_date:values.birth_date||null,source_agency:sourceAgency,source_kind:sourceKind,source_reference:sourceReference,alias:String(values.alias||'').trim(),mother_name:String(values.mother_name||'').trim(),father_name:String(values.father_name||'').trim(),person_rg:rg,person_address_primary:address,person_filiation:filiation,person_process_information:processInformation,status:'pending'};
  const userId=state.session.user.id,path=file?userId+'/'+crypto.randomUUID()+'/'+crypto.randomUUID()+'.pdf':null,contentSha256=file?await sha256Hex(file):null;
  if(file){const {error}=await state.client.storage.from('warrant-documents').upload(path,file,{contentType:'application/pdf',upsert:false});if(error)throw error}
  let intake;
  try{
    const {data,error}=await state.client.rpc('admin_create_arrest_warrant_intake',{
      p_payload:payload,p_storage_path:path,p_document_name:file?file.name.slice(0,220):null,
      p_file_size_bytes:file?file.size:null,p_content_sha256:contentSha256
    });
    if(error)throw error;intake=data;
  }catch(error){
    if(path)await state.client.storage.from('warrant-documents').remove([path]);
    throw error;
  }
  if(intake?.duplicate){
    if(path&&intake.discard_uploaded_file)await state.client.storage.from('warrant-documents').remove([path]);
    let documentWarning='';
    if(path&&!intake.discard_uploaded_file&&intake.submission_id){try{await migrateNewWarrantPdf({submissionId:intake.submission_id})}catch{documentWarning=' O PDF foi mantido no Supabase; a cópia para o Drive será tentada novamente.'}}
    return{id:intake.warrant_id,duplicatePending:true,duplicateSubmissionId:intake.submission_id,reviewMessage:intake.already_pending?'Esta mesma submissão já está aguardando revisão administrativa.':'Possível duplicidade preservada e enviada à revisão administrativa. Nenhum novo mandado ativo foi criado.',documentSaved:true,documentWarning};
  }
  const warrantId=intake?.warrant_id;if(!warrantId)throw new Error('O servidor não confirmou a gravação do mandado.');
  let reviewMessage='';
  if(values.person_id){
    const {error:linkError}=await state.client.from('arrest_warrant_matches').insert({
      warrant_id:warrantId,person_id:values.person_id,match_basis:'manual_review',confidence:100,
      review_status:'confirmed',reviewed_by:userId,reviewed_at:new Date().toISOString()
    });
    if(linkError)reviewMessage=' O mandado foi criado, mas o vínculo com o indivíduo não foi confirmado: '+msg(linkError);
    else reviewMessage=' O mandado foi vinculado diretamente ao indivíduo selecionado na ficha.';
  }else{
    const {data:matchCount,error:matchError}=await state.client.rpc('admin_suggest_arrest_warrant_matches_with_rg',{p_warrant_id:warrantId,p_rg:rg||null});
    if(matchError){reviewMessage=' As correspondências não puderam ser verificadas; revise manualmente antes de criar um indivíduo.'}
    else{
      const {data:existingMatches,error:existingError}=await state.client.from('arrest_warrant_matches').select('id').eq('warrant_id',warrantId).in('review_status',['candidate','confirmed']).limit(1);
      if(existingError){reviewMessage=' A revisão de possíveis duplicidades ficou pendente.'}
      else if((matchCount||0)>0||(existingMatches||[]).length){reviewMessage=' Possíveis cadastros existentes aguardam revisão; nenhum indivíduo novo foi criado.'}
      else{
        const {error:proposalError}=await state.client.rpc('admin_create_arrest_warrant_person_proposal',{
          p_warrant_id:warrantId,p_full_name:name,p_rg:rg,p_cpf_digits:cpf||null,p_birth_date:values.birth_date||null,
          p_address_primary:address,p_filiation:filiation,p_process_information:processInformation
        });
        if(proposalError)reviewMessage=' Não foi possível criar a proposta de indivíduo: '+msg(proposalError);
        else reviewMessage=' Nenhum cadastro compatível foi encontrado; a proposta de indivíduo está aguardando aprovação administrativa.';
      }
    }
  }
  let documentWarning='';
  if(path){try{const {data:document,error:documentError}=await state.client.from('arrest_warrant_documents').select('id').eq('warrant_id',warrantId).eq('storage_path',path).order('created_at',{ascending:false}).limit(1).maybeSingle();if(documentError)throw documentError;if(document?.id)await migrateNewWarrantPdf({documentId:document.id})}catch{documentWarning=' O PDF foi salvo no Supabase; a cópia privada para o Drive será tentada novamente.'}}
  return{id:warrantId,reviewMessage,documentSaved:true,documentWarning};
}
async function attachWarrantPdfToExisting(warrantId,values,file){
  if(!canManageWarrantIntake())throw new Error('Seu perfil não tem permissão para anexar PDFs de mandados.');
  if(!warrantId||!file)throw new Error('Selecione o PDF que será anexado ao mandado.');
  if((file.type!=='application/pdf'&&!/\.pdf$/i.test(file.name))||file.size<1||file.size>20*1024*1024)throw new Error('Selecione um PDF válido de até 20 MB.');
  const userId=state.session.user.id,path=userId+'/'+crypto.randomUUID()+'/'+crypto.randomUUID()+'.pdf',contentSha256=await sha256Hex(file);
  const {error:uploadError}=await state.client.storage.from('warrant-documents').upload(path,file,{contentType:'application/pdf',upsert:false});
  if(uploadError)throw uploadError;
  let documentId;
  try{
    const payload={warrant_number:values.warrant_number,full_name:values.full_name,cpf:values.cpf,birth_date:values.birth_date,alias:values.alias,mother_name:values.mother_name,father_name:values.father_name,source_agency:values.source_agency,source_reference:values.source_reference};
    const {data,error}=await state.client.rpc('staff_attach_arrest_warrant_pdf',{
      p_warrant_id:warrantId,p_payload:payload,p_storage_path:path,p_document_name:file.name.slice(0,220),
      p_file_size_bytes:file.size,p_content_sha256:contentSha256
    });
    if(error)throw error;documentId=data;
  }catch(error){await state.client.storage.from('warrant-documents').remove([path]);throw error}
  let documentWarning='';
  try{if(documentId)await migrateNewWarrantPdf({documentId})}catch{documentWarning=' O PDF foi salvo no Supabase; a cópia privada para o Drive será tentada novamente.'}
  return{documentSaved:true,documentWarning};
}
async function saveWarrantManual(event){
  event.preventDefault();const form=event.target;if(!canManageWarrantIntake()||(!form.dataset.attachWarrantId&&!isAdmin()))throw new Error('Seu perfil não tem permissão para esta inclusão.');
  const values=Object.fromEntries(new FormData(form).entries()),file=form.querySelector('input[name="document"]')?.files?.[0]||null;
  values.person_id=form.dataset.personId||'';
  const result=form.dataset.attachWarrantId
    ? await attachWarrantPdfToExisting(form.dataset.attachWarrantId,values,file)
    : await saveWarrantRecord(values,file);
  form.reset();delete form.dataset.personId;delete form.dataset.attachWarrantId;state.warrantAttachContext=null;warrantSearchResults.clear();
  toast(result.duplicatePending?'Possível duplicidade preservada para revisão administrativa.':('Mandado salvo.'+result.reviewMessage+result.documentWarning));
  await refreshWarrantReviewBadge();await renderWarrants();
}
function openWarrantQueueDb(){
  if(!('indexedDB' in window))return Promise.reject(new Error('Armazenamento local indisponível neste navegador.'));
  if(!warrantQueueDbPromise)warrantQueueDbPromise=new Promise((resolve,reject)=>{
    const request=indexedDB.open(warrantQueueDbName,1);
    request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains('entries'))db.createObjectStore('entries',{keyPath:'id'});if(!db.objectStoreNames.contains('files'))db.createObjectStore('files',{keyPath:'id'})};
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error||new Error('Não foi possível abrir o armazenamento local.'));
  });
  return warrantQueueDbPromise;
}
function warrantQueueEntryId(){return state.session?.user?.id+':'+crypto.randomUUID()}
function queueEntryMeta(entry){return{id:entry.queueId,userId:state.session?.user?.id,fileName:entry.file.name,fileSize:entry.file.size,fileType:entry.file.type||'application/pdf',lastModified:entry.file.lastModified||Date.now(),values:entry.values||{},status:entry.status||'',persistedWarrantId:entry.persistedWarrantId||null,uploadedDocumentPath:entry.uploadedDocumentPath||null,reviewMessage:entry.reviewMessage||'',updatedAt:Date.now()}}
async function persistWarrantQueueEntry(entry,includeFile=false){
  if(!entry?.queueId||!state.session?.user?.id)return;
  const db=await openWarrantQueueDb();
  await new Promise((resolve,reject)=>{const tx=db.transaction(includeFile?['entries','files']:['entries'],'readwrite');tx.objectStore('entries').put(queueEntryMeta(entry));if(includeFile)tx.objectStore('files').put({id:entry.queueId,file:entry.file});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error('Falha ao preservar a fila no aparelho.'));tx.onabort=()=>reject(tx.error||new Error('Falha ao preservar a fila no aparelho.'))});
}
function schedulePersistWarrantQueueEntry(entry){
  if(!entry?.queueId)return;
  clearTimeout(warrantQueueSaveTimers.get(entry.queueId));
  const timer=setTimeout(()=>{warrantQueueSaveTimers.delete(entry.queueId);void persistWarrantQueueEntry(entry).catch(error=>console.warn('A fila do PDF não pôde ser atualizada no aparelho.',error))},350);
  warrantQueueSaveTimers.set(entry.queueId,timer);
}
async function deletePersistedWarrantQueueEntry(entry){
  if(!entry?.queueId)return;
  clearTimeout(warrantQueueSaveTimers.get(entry.queueId));warrantQueueSaveTimers.delete(entry.queueId);
  try{const db=await openWarrantQueueDb();await new Promise((resolve,reject)=>{const tx=db.transaction(['entries','files'],'readwrite');tx.objectStore('entries').delete(entry.queueId);tx.objectStore('files').delete(entry.queueId);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}catch(error){console.warn('Não foi possível limpar o PDF temporário do aparelho.',error)}
}
async function restoreWarrantPdfQueue(userId){
  if(!isAdmin()||!userId)return false;
  try{
    const db=await openWarrantQueueDb();
    const [records,files]=await Promise.all(['entries','files'].map(storeName=>new Promise((resolve,reject)=>{const request=db.transaction(storeName,'readonly').objectStore(storeName).getAll();request.onsuccess=()=>resolve(request.result||[]);request.onerror=()=>reject(request.error)})));
    const fileMap=new Map(files.map(row=>[row.id,row.file])),now=Date.now(),expired=[],restored=[];
    for(const record of records.filter(row=>row.userId===userId)){
      const file=fileMap.get(record.id);
      if(now-Number(record.updatedAt||0)>24*60*60*1000||!file){expired.push(record.id);continue}
      const pdf=file instanceof File?file:new File([file],record.fileName||'mandado.pdf',{type:record.fileType||'application/pdf',lastModified:record.lastModified||Date.now()});
      const status=record.status||'Aguardando leitura local…';
      restored.push({queueId:record.id,file:pdf,values:record.values||{source_agency:'BNMP'},status:/^(PDF .* · |Leitura em andamento)/.test(status)?'Leitura interrompida ao sair do app. Retomando leitura…':status,persistedWarrantId:record.persistedWarrantId||null,uploadedDocumentPath:record.uploadedDocumentPath||null,reviewMessage:record.reviewMessage||''});
    }
    if(expired.length)await Promise.all(expired.map(id=>deletePersistedWarrantQueueEntry({queueId:id})));
    if(!restored.length)return false;
    const known=new Set(warrantPdfBatch.map(entry=>entry.queueId));warrantPdfBatch.push(...restored.filter(entry=>!known.has(entry.queueId)));
    return true;
  }catch(error){console.warn('A fila de PDFs não pôde ser recuperada do aparelho.',error);return false}
}
function warrantBatchStatus(index,message){
  const entry=warrantPdfBatch[index];if(entry){entry.status=message;schedulePersistWarrantQueueEntry(entry)}
  const status=document.querySelector('[data-warrant-pdf-batch-status="'+index+'"]');
  if(status)status.textContent=message;
}
function updateWarrantBatchQueue(){
  const markup=warrantPdfBatchMarkup(),existing=document.querySelector('.warrant-pdf-batch-queue');
  if(existing){if(markup)existing.outerHTML=markup;else existing.remove();return}
  if(markup)document.querySelector('.warrant-pdf-batch-tool')?.insertAdjacentHTML('afterend',markup);
}
async function processWarrantPdfBatchEntry(index){
  const entry=warrantPdfBatch[index];if(!entry)return;
  entry.status='Leitura em andamento. O app pode ser retomado com a fila salva neste aparelho.';await persistWarrantQueueEntry(entry);
  try{
    if(entry.file.type!=='application/pdf'&&!/\.pdf$/i.test(entry.file.name))throw new Error('O arquivo não parece ser um PDF.');
    const result=await processOcrFiles([entry.file],{onProgress:progress=>warrantBatchStatus(index,'PDF '+(index+1)+' de '+warrantPdfBatch.length+' · '+formatWarrantOcrProgress(progress))});
    const suggestion=extractWarrantPersonSuggestions(result.text);
    entry.values={...entry.values,full_name:suggestion.full_name||'',cpf:suggestion.cpf_digits||'',person_rg:suggestion.rg||'',birth_date:suggestion.birth_date||'',person_address_primary:suggestion.address_primary||'',source_reference:suggestion.process_reference||'',source_agency:'BNMP',person_filiation:suggestion.filiation||'',person_process_information:suggestion.process_information||''};
    entry.status=result.text?'Leitura concluída. Confira e complete os campos.':'PDF processado, mas nenhum texto foi identificado. Preencha os campos manualmente.';
  }catch(error){entry.status='Falha na leitura: '+msg(error)}
  await persistWarrantQueueEntry(entry);warrantBatchStatus(index,entry.status);
}
async function resumeWarrantPdfBatch(){
  const pending=warrantPdfBatch.map((entry,index)=>({entry,index})).filter(({entry})=>/^(Aguardando leitura local|Leitura interrompida|Leitura em andamento)/.test(entry.status||''));
  if(!pending.length)return;
  warrantPdfBatchReading=true;updateWarrantBatchQueue();
  try{for(const {index} of pending)await processWarrantPdfBatchEntry(index)}
  finally{warrantPdfBatchReading=false;updateWarrantBatchQueue()}
}
async function readWarrantPdfBatch(files){
  if(!isAdmin())throw new Error('Apenas administradores podem importar peças.');
  if(warrantPdfBatchReading)throw new Error('Aguarde a leitura dos PDFs selecionados terminar.');
  const selected=[...files];
  if(!selected.length)return;
  if(warrantPdfBatch.length+selected.length>MAX_WARRANT_PDF_BATCH)throw new Error('A fila permite até '+MAX_WARRANT_PDF_BATCH+' PDFs por vez.');
  if([...warrantPdfBatch.map(row=>row.file),...selected].some(file=>file.size>MAX_WARRANT_PDF_FILE_BYTES))throw new Error('Cada PDF deve ter até '+Math.round(MAX_WARRANT_PDF_FILE_BYTES/1024/1024)+' MB.');
  const totalSize=[...warrantPdfBatch.map(row=>row.file),...selected].reduce((total,file)=>total+file.size,0);
  if(totalSize>MAX_WARRANT_PDF_BATCH_BYTES)throw new Error('A fila deve ter até '+Math.round(MAX_WARRANT_PDF_BATCH_BYTES/1024/1024)+' MB no total.');
  const startIndex=warrantPdfBatch.length;
  const additions=selected.map(file=>({queueId:warrantQueueEntryId(),file,values:{source_agency:'BNMP'},status:'Aguardando leitura local…'}));
  warrantPdfBatch.push(...additions);
  warrantPdfBatchReading=true;
  try{
    for(const entry of additions){try{await persistWarrantQueueEntry(entry,true)}catch(error){entry.status='Leitura local iniciada; este aparelho não conseguiu salvar a cópia temporária.';console.warn('Não foi possível preservar temporariamente o PDF no aparelho.',error)}}
    finishWarrantPdfPickerSelection();
    updateWarrantBatchQueue();
    document.querySelector('.warrant-pdf-batch-queue')?.scrollIntoView({block:'start',behavior:'smooth'});
    for(let index=startIndex;index<warrantPdfBatch.length;index++)await processWarrantPdfBatchEntry(index);
  }finally{
    warrantPdfBatchReading=false;
    updateWarrantBatchQueue();
  }
}
async function saveWarrantPdfBatch(){
  if(!isAdmin())throw new Error('Apenas administradores podem salvar mandados.');
  if(warrantPdfBatchReading)throw new Error('Aguarde a leitura dos PDFs terminar antes de salvar.');
  if(warrantPdfBatchSaving) return;
  if(!warrantPdfBatch.length)throw new Error('Selecione ao menos um PDF.');
  warrantPdfBatchSaving=true;
  const initialCount=warrantPdfBatch.length;let saved=0,failed=0,partial=0,reviewCount=0,duplicateCount=0;const failureDetails=[];
  const fields=['full_name','cpf','person_rg','birth_date','person_address_primary','source_agency','source_reference','person_filiation','person_process_information'];
  const prepared=warrantPdfBatch.map((entry,index)=>{
    const row=document.querySelector('[data-warrant-pdf-batch-row="'+index+'"]'),editedValues={};
    for(const name of fields){const input=row?.querySelector('[name="'+name+'"]');if(input)editedValues[name]=input.value}
    const values=resolveWarrantBatchValues(entry.values,editedValues,fields);
    entry.values=values;return{entry,index,values};
  });
  updateWarrantBatchQueue();
  const parallelSlots=3;let nextIndex=0;
  try{
    await Promise.all(Array.from({length:Math.min(parallelSlots,prepared.length)},async()=>{
      while(nextIndex<prepared.length){
        const item=prepared[nextIndex++],{entry,index,values}=item;
        await persistWarrantQueueEntry(entry).catch(error=>console.warn('Não foi possível salvar os campos da fila localmente.',error));
        warrantBatchStatus(index,'Salvando mandado '+(index+1)+' de '+initialCount+'…');
        try{
          let result;
          if(entry.persistedWarrantId&&entry.uploadedDocumentPath){
            const {error}=await state.client.from('arrest_warrant_documents').insert({warrant_id:entry.persistedWarrantId,storage_path:entry.uploadedDocumentPath,file_name:entry.file.name.slice(0,220),content_type:'application/pdf',file_size_bytes:entry.file.size,created_by:state.session.user.id});
            if(error)throw error;
            result={id:entry.persistedWarrantId,reviewMessage:entry.reviewMessage||'',documentSaved:true,documentWarning:''};
          }else{
            result=await saveWarrantRecord(values,entry.file);
            if(!result.documentSaved&&result.documentPath){
              entry.persistedWarrantId=result.id;entry.uploadedDocumentPath=result.documentPath;entry.reviewMessage=result.reviewMessage;
              partial++;entry.status='Mandado criado; vínculo do PDF pendente. Toque em “Salvar mandados da fila” para tentar novamente.';
              warrantBatchStatus(index,entry.status);continue;
            }
          }
          entry.saved=true;saved++;if(result.duplicatePending)duplicateCount++;else if(result.reviewMessage)reviewCount++;
          entry.status=result.duplicatePending?'Possível duplicidade preservada para revisão administrativa.':'Mandado e PDF salvos.'+result.reviewMessage;
          await deletePersistedWarrantQueueEntry(entry);
          warrantBatchStatus(index,entry.status);
        }catch(error){failed++;const detail=msg(error);failureDetails.push(entry.file.name+': '+detail);entry.status='Não concluído: '+detail;warrantBatchStatus(index,entry.status)}
      }
    }));
  }finally{warrantPdfBatchSaving=false}
  warrantPdfBatch=warrantPdfBatch.filter(entry=>!entry.saved);
  if(saved)warrantSearchResults.clear();
  await refreshWarrantReviewBadge();await renderWarrants();
  toast(saved+' arquivo(s) processado(s).'+(duplicateCount?' '+duplicateCount+' possível(is) duplicidade(s) preservada(s) para revisão administrativa.':'')+(reviewCount?' Confira as revisões administrativas pendentes na lista.':'')+(partial?' '+partial+' mandado(s) foram criados, mas o vínculo do PDF precisa de nova tentativa.':'')+(failed?' '+failed+' arquivo(s) permaneceram na fila para correção. Detalhes: '+failureDetails.slice(0,3).join(' | ').slice(0,420):''));
}
async function submitWarrantReport(event){
  event.preventDefault();const form=event.target,warrantId=form.dataset.warrantId,values=Object.fromEntries(new FormData(form).entries());
  const {error}=await state.client.rpc('report_arrest_warrant_discharge',{p_warrant_id:warrantId,p_discharge_date:values.discharge_date,p_reference:String(values.reference||'').trim(),p_notes:String(values.notes||'').trim()});
  if(error)throw error;$('#recordDialog').close();toast('Baixa informada e enviada para revisão administrativa.');await renderWarrants();
}
async function submitWarrantConfirmation(event){
  event.preventDefault();if(!isAdmin())throw new Error('Apenas administradores podem confirmar a baixa.');
  const form=event.target,warrantId=form.dataset.warrantId,values=Object.fromEntries(new FormData(form).entries());
  const {error}=await state.client.rpc('admin_confirm_arrest_warrant_discharge',{p_warrant_id:warrantId,p_confirmed_date:values.confirmed_date,p_reference:String(values.reference||'').trim(),p_notes:String(values.notes||'').trim()});
  if(error)throw error;$('#recordDialog').close();toast('Baixa confirmada. O aviso ativo foi encerrado.');await renderWarrants();
}
async function findWarrantPerson(warrantId){
  if(!isAdmin())throw new Error('Apenas administradores podem revisar associações.');
  const input=document.querySelector('[data-warrant-search-input="'+CSS.escape(warrantId)+'"]'),name=String(input?.value||'').trim(),container=input?.closest('.warrant-person-search')?.querySelector('.warrant-search-results');if(name.length<3){if(container)container.replaceChildren();return}
  const request=(warrantSearchRequests.get(warrantId)||0)+1;warrantSearchRequests.set(warrantId,request);
  if(container)container.innerHTML='<p class="muted">Pesquisando indivíduos…</p>';
  try{
    const results=await lookupSimilarPeople(name);
    if(warrantSearchRequests.get(warrantId)!==request||String(input?.value||'').trim()!==name||!container?.isConnected)return;
    warrantSearchResults.set(warrantId,results||[]);
    container.innerHTML=results?.length?results.map(person=>'<div class="warrant-search-result"><span><strong>'+esc(formatPersonName(person.full_name))+'</strong><small>'+esc(person.birthday?'Nascimento: '+warrantDate(person.birthday):'Data de nascimento não cadastrada')+'</small></span><button type="button" class="button small" data-warrant-link="'+warrantId+'" data-warrant-person="'+person.id+'">Adicionar para revisão</button></div>').join(''):'<p class="muted">Nenhum indivíduo semelhante encontrado.</p>';
  }catch(error){if(warrantSearchRequests.get(warrantId)===request&&container?.isConnected)container.innerHTML='<p class="muted">Não foi possível pesquisar agora. Tente novamente.</p>';throw error}
}
async function addWarrantCandidate(warrantId,personId){
  if(!isAdmin())throw new Error('Apenas administradores podem vincular registros.');
  const {data:existing,error:findError}=await state.client.from('arrest_warrant_matches').select('id,review_status').eq('warrant_id',warrantId).eq('person_id',personId).limit(1);
  if(findError)throw findError;if(existing?.some(row=>row.review_status==='confirmed'))throw new Error('Este indivíduo já está confirmado para o mandado.');
  if(existing?.length){toast('Esta sugestão já está aguardando revisão.');return}
  const {error}=await state.client.from('arrest_warrant_matches').insert({warrant_id:warrantId,person_id:personId,match_basis:'manual_review',confidence:0,review_status:'candidate'});
  if(error)throw error;toast('Indicação adicionada à fila de revisão.');await renderWarrants();
}
async function reviewWarrantMatch(button){
  if(!isAdmin())throw new Error('Apenas administradores podem revisar correspondências.');
  const decision=button.dataset.warrantDecision,verb=decision==='confirmed'?'confirmar este vínculo':'marcar como não correspondente';
  if(!window.confirm('Tem certeza que deseja '+verb+'? Confirme a identidade e o status na fonte oficial.'))return;
  const {error}=await state.client.rpc('admin_review_arrest_warrant_match',{p_match_id:button.dataset.warrantReview,p_decision:decision});
  if(error)throw error;toast(decision==='confirmed'?'Vínculo confirmado. O aviso ficará visível aos operadores.':'Correspondência rejeitada.');await renderWarrants();
}
async function openWarrantDocument(path,documentId){
  if(!['admin','operator'].includes(state.profile?.role))throw new Error('Apenas usuários autorizados podem abrir documentos.');
  const bytes=await loadWarrantPdfBytes(path);
  if(!documentId)throw new Error('Não foi possível identificar o registro do mandado.');
  const {data:doc,error:docError}=await state.client.from('arrest_warrant_documents').select('file_name,warrant_id').eq('id',documentId).maybeSingle();
  if(docError)throw docError;
  if(!doc?.warrant_id)throw new Error('O documento não possui vínculo com um mandado cadastrado.');
  const {data:warrant,error}=await state.client.from('arrest_warrants').select('full_name,warrant_number').eq('id',doc.warrant_id).maybeSingle();
  if(error)throw error;
  const personName=formatPersonName(warrant?.full_name||'');
  if(!personName)throw new Error('O nome completo do indivíduo não está cadastrado neste mandado. Atualize o cadastro antes de compartilhar.');
  const safeName=personName.replace(/[\u0000-\u001f\u007f/\\?%*:|"<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,100)||'Indivíduo';
  const number=warrant?.warrant_number?' · Nº '+warrant.warrant_number:'';
  const title='Mandado de prisão — '+personName+number;
  const {openPdfViewer}=await import('./pdf-viewer.js');
  await openPdfViewer(bytes,{title,filename:'Mandado '+safeName+'.pdf'});
}
async function readWarrantPdf(){
  if(!canManageWarrantIntake())throw new Error('Seu perfil não tem permissão para ler uma peça.');
  const form=$('#warrantManualForm'),file=form?.querySelector('input[name="document"]')?.files?.[0],status=$('#warrantPdfOcrStatus');if(!file)throw new Error('Selecione o PDF antes de iniciar a leitura.');
  status.textContent='Lendo o documento localmente…';const result=await processOcrFiles([file],{onProgress:progress=>{status.textContent=formatWarrantOcrProgress(progress)}});
  const suggestion=extractWarrantPersonSuggestions(result.text),fields={warrant_number:'warrant_number',full_name:'full_name',cpf_digits:'cpf',rg:'person_rg',birth_date:'birth_date',address_primary:'person_address_primary',filiation:'person_filiation',process_information:'person_process_information',process_reference:'source_reference'};
  let filled=0;for(const [key,name]of Object.entries(fields)){const input=form.elements[name],value=suggestion[key];if(input&&value&&!input.value){input.value=value;filled++}}
  status.textContent=filled?'Sugestões locais preenchidas ('+filled+' campo(s)). Confira nome, documentos e informações processuais antes de salvar.':'A leitura não encontrou campos com segurança. Confira a peça e preencha os dados manualmente.';
}
function duplicateReviewCard(entity,record){
  const vehicle=entity==='vehicles';
  const title=vehicle?[record.make,record.model,record.plate].filter(Boolean).join(' · '):record.full_name||'Indivíduo sem nome';
  const digitsOnly=String(record.cpf_digits||'').replace(/\D/g,'');
  const subtitle=vehicle?[record.color,record.plate].filter(Boolean).join(' · '):['CPF '+(digitsOnly.length===11?'***.***.***-'+digitsOnly.slice(-2):'—'),record.rg?'RG '+record.rg:'',record.birthday||''].filter(Boolean).join(' · ');
  const photo=record.photos?.find(item=>item.is_cover&&item.url)||record.photos?.find(item=>item.url);
  return '<button class="duplicate-record duplicate-mini-card" type="button" data-smart-open="'+esc(record.id)+'" data-smart-entity="'+entity+'" aria-label="Abrir '+esc(title)+'"><span class="duplicate-record-photo">'+(photo?'<img src="'+esc(photo.url)+'" alt="" loading="lazy">':'<span aria-hidden="true">'+uiIcon(vehicle?'car':'user')+'</span>')+'</span><span class="duplicate-record-info"><strong>'+esc(title)+'</strong><small>'+esc(subtitle||'Sem identificadores adicionais')+'</small></span><span class="duplicate-mini-open" aria-hidden="true">›</span></button>';
}
async function reviewDuplicatePair(pair,decision){
  if(!isAdmin())throw new Error('Acesso exclusivo para administradores.');
  const entity=pair.dataset.duplicateEntity,leftId=pair.dataset.leftId,rightId=pair.dataset.rightId;
  if(!entity||!leftId||!rightId)throw new Error('Não foi possível identificar os dois registros.');
  if(decision==='merge'){
    const group='primary-'+leftId+'-'+rightId,primary=pair.querySelector('input[name="'+CSS.escape(group)+'"]:checked')?.value;
    if(!primary)throw new Error('Escolha qual registro será mantido como principal.');
    if(!confirm('Juntar os cadastros? O escolhido será mantido; o outro será arquivado, com fotos, vínculos e histórico preservados.'))return;
    let error;
    if(entity==='people'){
      const fieldChoices={};
      for(const select of pair.querySelectorAll('[data-merge-field]'))fieldChoices[select.dataset.mergeField]=select.value===primary?'primary':'duplicate';
      ({error}=await state.client.rpc('admin_merge_people_with_choices',{p_primary_id:primary,p_duplicate_id:primary===leftId?rightId:leftId,p_field_choices:fieldChoices}));
    }else{
      ({error}=await state.client.rpc('admin_review_duplicate_records',{p_entity:entity,p_primary_id:primary,p_duplicate_id:primary===leftId?rightId:leftId,p_decision:'merge'}));
    }
    if(error)throw error;
    toast('Cadastros reunidos. O registro secundário foi arquivado e preservado.');
  }else{
    const {error}=await state.client.rpc('admin_review_duplicate_records',{p_entity:entity,p_primary_id:leftId,p_duplicate_id:rightId,p_decision:'separate'});
    if(error)throw error;
    toast('Registros marcados como distintos. Eles não aparecerão como duplicidade nesta revisão.');
  }
  await loadPage();
}
async function renderMaintenancePage(){
  if(!isAdmin())throw new Error('Acesso exclusivo para administradores.');
  const systemTestsModule=isMasterAdmin()?await loadSystemTestsPanel():null;
  const startedAt=performance.now(),tables=[['people','Indivíduos'],['vehicles','Veículos'],['record_photos','Fotos'],['arrest_warrants','Mandados']];
  const checks=[{label:'Perfil administrativo',ok:isAdmin(),detail:isAdmin()?'Acesso administrativo validado para a cidade atual.':'A conta atual não possui perfil administrativo.'}];
  const tableChecks=await Promise.all(tables.map(async([table,label])=>{
    try{const result=await state.client.from(table).select('id',{count:'exact',head:true});return {label:'Leitura de '+label.toLowerCase(),ok:!result.error,detail:result.error?'Não foi possível consultar '+label.toLowerCase()+': '+msg(result.error):'Consulta permitida; '+(result.count??0).toLocaleString('pt-BR')+' registros visíveis nesta cidade.'}}
    catch(error){return {label:'Leitura de '+label.toLowerCase(),ok:false,detail:'Falha na consulta: '+msg(error)}}
  }));
  checks.push(...tableChecks);
  const passed=checks.filter(c=>c.ok).length,failed=checks.length-passed,elapsed=Math.max(0,Math.round(performance.now()-startedAt));
  let driveMarkup='';
  if(isMasterAdmin()){
    let driveStatus=null,driveStatusError='';
    try{const result=await driveRequest('status');if(result.ok)driveStatus=result.data;else driveStatusError=result.data?.error||'Não foi possível consultar o estado do Drive.'}catch(error){driveStatusError=msg(error)}
    const photoProgress=driveStatus?.photos,pdfProgress=driveStatus?.pdfs;
    const driveLabel=driveStatusError?'Estado não confirmado':driveStatus?.connected?'Conectado':'Desconectado';
    driveMarkup='<section class="maintenance-panel drive-maintenance"><div class="maintenance-panel-head"><div><span class="maintenance-eyebrow">ARMAZENAMENTO</span><h2>Google Drive</h2><p>Fotos e documentos de mandados</p></div><span class="maintenance-status '+(driveStatusError?'unknown':driveStatus?.connected?'good':'attention')+'"><i aria-hidden="true"></i>'+esc(driveLabel)+'</span></div>'+(driveStatusError?'<div class="maintenance-inline-alert" role="status">'+esc(driveStatusError)+' A tela não vai marcar o Drive como desconectado sem confirmar.</div>':'<p class="maintenance-description">'+(driveStatus?.connected?'A conta do Drive está conectada.':'Conecte a conta do Drive para habilitar as operações de armazenamento.')+'</p>')+'<p class="maintenance-safety">As cópias são verificadas antes de serem usadas. Os arquivos originais do Supabase continuam preservados; a reversão mantém as cópias no Drive.</p><button class="button secondary" type="button" data-drive-connect>'+(driveStatus?.connected?'Reconectar Google Drive':'Conectar Google Drive')+'</button>'+(driveStatus?.connected?'<div class="drive-photo-progress maintenance-progress"><div class="maintenance-progress-copy"><strong>'+Number(photoProgress?.migrated||0).toLocaleString('pt-BR')+' de '+Number(photoProgress?.total||0).toLocaleString('pt-BR')+' fotos vinculadas</strong><span>'+Number(photoProgress?.remaining||0).toLocaleString('pt-BR')+' aguardam cópia</span></div><progress max="'+Math.max(1,Number(photoProgress?.total)||1)+'" value="'+Math.min(Number(photoProgress?.migrated)||0,Number(photoProgress?.total)||0)+'" aria-label="Progresso da migração de fotos"></progress><p id="driveMigrationStatus" class="muted" aria-live="polite"></p><div class="maintenance-actions"><button class="button" type="button" data-drive-migrate '+(photoProgress&&Number(photoProgress.remaining)===0?'disabled':'')+'>Migrar fotos automaticamente</button><button class="button danger" type="button" data-drive-rollback '+(!Number(photoProgress?.migrated||0)?'disabled':'')+'>Reverter migração</button></div><div class="drive-pdf-progress maintenance-progress"><h3>Documentos PDF de mandados</h3><div class="maintenance-progress-copy"><strong>'+Number(pdfProgress?.migrated||0).toLocaleString('pt-BR')+' de '+Number(pdfProgress?.total||0).toLocaleString('pt-BR')+' PDFs copiados e verificados</strong><span>'+Number(pdfProgress?.remaining||0).toLocaleString('pt-BR')+' aguardam cópia · '+Number(pdfProgress?.failed||0).toLocaleString('pt-BR')+' com falha</span></div><progress max="'+Math.max(1,Number(pdfProgress?.total)||1)+'" value="'+Math.min(Number(pdfProgress?.migrated)||0,Number(pdfProgress?.total)||0)+'" aria-label="Progresso da migração de PDFs"></progress><p id="drivePdfMigrationStatus" class="muted" aria-live="polite"></p><div class="maintenance-actions"><button class="button" type="button" data-drive-pdf-migrate '+(pdfProgress&&Number(pdfProgress.remaining)===0?'disabled':'')+'>Migrar PDFs para o Drive</button><button class="button secondary" type="button" data-drive-pdf-pause disabled>Pausar migração</button></div><small class="muted">A cópia é validada antes de o aplicativo usar o Drive. Os originais do Supabase permanecem preservados.</small></div></div>':'')+'</section>';
  }
  const summary=failed?'Atenção necessária':'Tudo certo';
  frame('<div class="maintenance-page"><section class="page-intro maintenance-intro"><div><span class="maintenance-eyebrow">ADMINISTRAÇÃO DO SISTEMA</span><h1>Manutenção Inteligente</h1><p>Confira os acessos e integrações essenciais do aplicativo.</p></div><button class="button" type="button" data-page="maintenance" aria-label="Executar verificações novamente">↻ <span>Verificar novamente</span></button></section><section class="maintenance-overview" aria-label="Resumo da verificação"><article class="maintenance-overview-card '+(failed?'attention':'good')+'"><span class="maintenance-overview-icon" aria-hidden="true">'+(failed?'!':'✓')+'</span><div><small>Estado geral</small><strong>'+summary+'</strong></div></article><article class="maintenance-overview-card"><span class="maintenance-overview-icon" aria-hidden="true">✓</span><div><small>Verificações aprovadas</small><strong>'+passed+' de '+checks.length+'</strong></div></article><article class="maintenance-overview-card"><span class="maintenance-overview-icon" aria-hidden="true">◷</span><div><small>Última verificação</small><strong>Agora · '+elapsed+' ms</strong></div></article></section><section class="maintenance-panel"><div class="maintenance-panel-head"><div><span class="maintenance-eyebrow">ACESSOS DO APLICATIVO</span><h2>Diagnóstico</h2><p>Consultas feitas com a sua permissão na cidade atual.</p></div><span class="maintenance-status '+(failed?'attention':'good')+'"><i aria-hidden="true"></i>'+failed+' pendência(s)</span></div><div class="maintenance-checks">'+checks.map(c=>'<article class="maintenance-check '+(c.ok?'good':'attention')+'"><span class="maintenance-check-icon" aria-hidden="true">'+(c.ok?'✓':'!')+'</span><div><strong>'+esc(c.label)+'</strong><small>'+esc(c.detail)+'</small></div><span class="maintenance-check-result">'+(c.ok?'Concluído':'Verificar')+'</span></article>').join('')+'</div></section>'+driveMarkup+(systemTestsModule?.renderSystemTestsPanel?.()||'')+'<p class="maintenance-footnote">Esta tela executa consultas de leitura. Ela não altera cadastros, permissões nem políticas. Recursos que exigem testes específicos são descritos como não verificados, sem serem tratados como aprovados.</p></div>');
  if(systemTestsModule)void systemTestsModule.refreshSystemTestsPanel({isMasterAdmin});
}
const DRIVE_FUNCTION_URL='https://etvxrzjtnhuefxeirkxf.supabase.co/functions/v1/backup-drive';
let driveStorageAvailability=null;
async function driveRequest(route,method='GET',body=null){
  let session=state.session;
  try{
    const current=await state.client.auth.getSession();
    if(current.error)throw current.error;
    session=current.data?.session||null;
    if(!session)throw new Error('Sua sessão terminou. Entre novamente com a conta Google autorizada.');
    if(session.expires_at&&session.expires_at*1000<Date.now()+60_000){
      const refreshed=await state.client.auth.refreshSession();
      if(refreshed.error||!refreshed.data?.session)throw new Error('Não foi possível renovar sua sessão. Entre novamente com a conta Google autorizada.');
      session=refreshed.data.session;
    }
    state.session=session;
  }catch(error){
    if(error instanceof Error&&error.message)throw error;
    throw new Error('Não foi possível validar sua sessão. Entre novamente e tente de novo.');
  }
  const response=await fetch(DRIVE_FUNCTION_URL+'/'+route,{method,headers:{Authorization:'Bearer '+session.access_token,apikey:config.key,...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'&&body?{body:JSON.stringify(body)}:{})});
  let data={};try{data=await response.json()}catch{}
  if(response.status===401)throw new Error(data.error||'Sua sessão terminou. Entre novamente com a conta Google autorizada.');
  if(response.status===403&&route==='oauth/start')throw new Error(data.error||'A conta conectada não tem perfil de administrador master.');
  return {ok:response.ok,data};
}
let driveAlertTimer=null,driveAlertLastState=null;
function setDriveMasterAlert(connected){
  if(!state.cityContextReady||!isMasterAdmin()||!state.session){document.querySelector('#driveMasterAlert')?.remove();return}
  let alert=document.querySelector('#driveMasterAlert');
  if(!alert){alert=document.createElement('aside');alert.id='driveMasterAlert';alert.className='drive-master-alert';alert.setAttribute('role','alert');alert.innerHTML='<span class="drive-master-alert-icon" aria-hidden="true">!</span><span class="drive-master-alert-copy"><strong>Google Drive desconectado</strong><small>As novas cópias de PDFs e fotos não estão sendo enviadas.</small></span><button class="button danger small" type="button" data-page="maintenance">Reconectar Drive</button>';document.body.append(alert)}
  alert.hidden=Boolean(connected);
  if(connected&&driveAlertLastState===false)toast('Google Drive conectado novamente.');
  if(!connected&&driveAlertLastState===true)toast('Google Drive desconectado. As cópias novas permanecem no Supabase.');
  driveAlertLastState=Boolean(connected);
}
async function refreshDriveConnectionAlert(){
  if(!state.session||!state.cityContextReady||!isMasterAdmin()){setDriveMasterAlert(false);return}
  try{const result=await driveRequest('status');setDriveMasterAlert(Boolean(result.ok&&result.data.connected))}
  catch{setDriveMasterAlert(false)}
}
if(!driveAlertTimer)driveAlertTimer=window.setInterval(()=>{if(document.visibilityState!=='hidden')void refreshDriveConnectionAlert()},180000);
window.addEventListener('focus',()=>void refreshDriveConnectionAlert());
window.addEventListener('pageshow',()=>void refreshDriveConnectionAlert());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void refreshDriveConnectionAlert()});
async function migrateNewWarrantPdf({documentId='',submissionId=''}={}){
  const payload=documentId?{document_id:documentId}:submissionId?{submission_id:submissionId}:null;
  if(!payload)return{ok:false};
  const result=await driveRequest('pdf-migrate-one','POST',payload);
  if(!result.ok)return{ok:false,error:result.data?.error||'PDF salvo no Supabase; a cópia para o Drive ficará pendente.'};
  return{ok:true};
}
async function loadWarrantPdfBytes(path){
  let response;
  if(String(path||'').startsWith('drive:')){
    const id=String(path).slice(6);
    response=await fetch(DRIVE_FUNCTION_URL+'/pdf?id='+encodeURIComponent(id),{headers:{Authorization:'Bearer '+(state.session?.access_token||''),apikey:config.key},cache:'no-store'});
    if(!response.ok)throw new Error('Não foi possível baixar o PDF privado do Drive (HTTP '+response.status+').');
  }else{
    const {data,error}=await state.client.storage.from('warrant-documents').createSignedUrl(path,120);
    if(error)throw error;
    response=await fetch(data.signedUrl,{cache:'no-store'});
    if(!response.ok)throw new Error('Não foi possível baixar o PDF privado do Supabase (HTTP '+response.status+').');
  }
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength<5||new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw new Error('O servidor não retornou um arquivo PDF válido. Verifique se o documento ainda está disponível.');
  return bytes;
}
async function driveStorageReady(force=false){if(driveStorageAvailability!==null&&!force)return driveStorageAvailability;try{const result=await driveRequest('status');driveStorageAvailability=Boolean(result.ok&&result.data.connected)}catch{driveStorageAvailability=false}return driveStorageAvailability}
async function createDriveCardThumbnailUpload(file){
 let bitmap;
 try{
  if(!file||!String(file.type||'').startsWith('image/')||typeof createImageBitmap!=='function')return null;
  bitmap=await createImageBitmap(file);
  const scale=Math.min(1,CARD_THUMBNAIL_MAX_EDGE/Math.max(bitmap.width,bitmap.height));
  const width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale));
  const canvas=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(width,height):document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d');if(!context)return null;
  context.imageSmoothingEnabled=true;context.imageSmoothingQuality='high';
  context.drawImage(bitmap,0,0,width,height);
  const blob=typeof canvas.convertToBlob==='function'
    ?await canvas.convertToBlob({type:'image/webp',quality:CARD_THUMBNAIL_WEBP_QUALITY})
    :await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('Falha ao gerar miniatura.')),'image/webp',CARD_THUMBNAIL_WEBP_QUALITY));
  if(!blob?.size||blob.size>2*1024*1024||blob.type!=='image/webp')return null;
  return blob;
 }catch{return null}finally{bitmap?.close?.()}
}
async function uploadPhotoToDrive(entity,id,file,forceCover=false,neverCover=false){try{const form=new FormData();form.set('entity',entity);form.set('entity_id',id);form.set('force_cover',String(Boolean(forceCover)));form.set('never_cover',String(Boolean(neverCover)));form.set('file',file,file.name||'foto');const thumbnail=await createDriveCardThumbnailUpload(file);if(thumbnail)form.set('thumbnail',thumbnail,'card-thumbnail.webp');const response=await fetch(DRIVE_FUNCTION_URL+'/upload',{method:'POST',headers:{Authorization:'Bearer '+(state.session?.access_token||''),apikey:config.key},body:form});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||'O envio seguro ao Google Drive falhou.');dashboardPhotoStatsAt=0;return true}catch(error){toast('Foto não enviada ao Drive e não foi salva no Supabase. Confira a conexão do Drive e tente novamente. '+msg(error));return false}}
async function connectDriveStorage(button){
  if(!isMasterAdmin())return;
  button.disabled=true;button.setAttribute('aria-busy','true');
  try{const result=await driveRequest('oauth/start','POST');if(!result.ok||!result.data.authorization_url)throw new Error(result.data.error||'Não foi possível iniciar a conexão.');location.assign(result.data.authorization_url)}catch(error){button.disabled=false;button.removeAttribute('aria-busy');toast(msg(error))}
}
document.addEventListener('click',event=>{const button=event.target.closest('[data-drive-connect]');if(button)void connectDriveStorage(button)});
let driveMigrationRunning=false;
async function runDrivePhotoAction(button,action){
  if(action==='migrate'&&driveMigrationRunning){driveMigrationRunning=false;button.textContent='Retomar migração';return}
  if(!isMasterAdmin()||button.disabled)return;
  if(action==='rollback'&&!confirm('Reverter as fotos migradas para os caminhos originais do Supabase? As cópias privadas do Drive serão mantidas.'))return;
  button.disabled=false;button.setAttribute('aria-busy','true');
  try{if(action==='migrate'){const startedPage=state.page;driveMigrationRunning=true;button.textContent='Pausar migração';let copiedTotal=0,failedTotal=0;while(driveMigrationRunning&&state.page===startedPage){const result=await driveRequest('migrate-batch','POST');if(!result.ok)throw new Error(result.data.error||'A operação não foi concluída.');const copied=Number(result.data.copied)||0;copiedTotal+=copied;failedTotal+=Number(result.data.failed)||0;const progress=$('#driveMigrationStatus');if(progress)progress.textContent='Fotos copiadas e verificadas nesta sessão: '+copiedTotal.toLocaleString('pt-BR')+'. Restantes: '+Number(result.data.photos?.remaining||0).toLocaleString('pt-BR')+'.';if(!copied||!result.data.photos?.remaining){driveMigrationRunning=false;break}await new Promise(resolve=>setTimeout(resolve,250))}button.textContent='Migrar fotos automaticamente';if(failedTotal)toast(failedTotal.toLocaleString('pt-BR')+' foto(s) não puderam ser copiadas; os originais foram preservados.');else if(copiedTotal)toast('Migração pausada ou concluída. '+copiedTotal.toLocaleString('pt-BR')+' foto(s) copiadas e verificadas.');if(state.page===startedPage)await renderMaintenancePage()}else{button.disabled=true;const result=await driveRequest('rollback','POST');if(!result.ok)throw new Error(result.data.error||'A operação não foi concluída.');toast('Referências restauradas para o Supabase; as cópias no Drive foram preservadas.');await renderMaintenancePage()}}catch(error){driveMigrationRunning=false;toast(msg(error));button.disabled=false;button.removeAttribute('aria-busy');button.textContent='Retomar migração'}finally{if(button.isConnected){button.removeAttribute('aria-busy');button.disabled=false}}
}
document.addEventListener('click',event=>{const migrate=event.target.closest('[data-drive-migrate]'),rollback=event.target.closest('[data-drive-rollback]');if(migrate)void runDrivePhotoAction(migrate,'migrate');if(rollback)void runDrivePhotoAction(rollback,'rollback')});
let drivePdfMigrationRunning=false;
async function runDrivePdfMigration(button){
  if(!isMasterAdmin()||button.disabled)return;
  const pause=$('[data-drive-pdf-pause]');
  if(drivePdfMigrationRunning){drivePdfMigrationRunning=false;button.textContent='Retomar migração';if(pause)pause.disabled=true;return}
  drivePdfMigrationRunning=true;button.textContent='Migração em andamento…';button.setAttribute('aria-busy','true');if(pause)pause.disabled=false;
  let copiedTotal=0,failedTotal=0;const startedPage=state.page;
  try{
    while(drivePdfMigrationRunning&&state.page===startedPage){
      const result=await driveRequest('pdf-migrate-batch','POST',{limit:3});
      if(!result.ok)throw new Error(result.data.error||'Não foi possível copiar os PDFs.');
      copiedTotal+=Number(result.data.copied)||0;failedTotal+=Number(result.data.failed)||0;
      const p=result.data.pdfs||{},status=$('#drivePdfMigrationStatus');
      if(status)status.textContent='Copiados nesta sessão: '+copiedTotal.toLocaleString('pt-BR')+'. Restantes: '+Number(p.remaining||0).toLocaleString('pt-BR')+'.';
      if(!p.remaining||(!result.data.copied&&!result.data.failed)){drivePdfMigrationRunning=false;break}
      await new Promise(resolve=>setTimeout(resolve,300));
    }
    button.textContent=drivePdfMigrationRunning?'Migrar PDFs para o Drive':'Retomar migração';
    if(failedTotal)toast(failedTotal+' PDF(s) falharam nesta sessão. Os originais continuam no Supabase.');
    else if(copiedTotal)toast(copiedTotal+' PDF(s) copiados e verificados. Os originais continuam preservados.');
    if(state.page===startedPage)await renderMaintenancePage();
  }catch(error){drivePdfMigrationRunning=false;toast(msg(error));button.textContent='Tentar novamente'}
  finally{if(button.isConnected){button.removeAttribute('aria-busy');button.disabled=false}if(pause)pause.disabled=true}
}
document.addEventListener('click',event=>{const run=event.target.closest('[data-drive-pdf-migrate]'),pause=event.target.closest('[data-drive-pdf-pause]');if(run)void runDrivePdfMigration(run);if(pause&&drivePdfMigrationRunning){drivePdfMigrationRunning=false;const runButton=$('[data-drive-pdf-migrate]');if(runButton)runButton.textContent='Retomar migração';pause.disabled=true}});
async function findSmartBundleCandidates(kind,values){
  const {getSmartPersonSearchTerms}=await loadIntelligentTools();
  if(kind==='person'){
    if(values.cpf_digits&&values.cpf_digits.length===11){const {data,error}=await state.client.from('people').select('*').eq('cpf_digits',values.cpf_digits).is('archived_at',null).limit(8);if(error)throw error;return data||[]}
    const terms=getSmartPersonSearchTerms(values);const results=await Promise.all(terms.map(search_term=>state.client.rpc('search_people',{search_term,result_limit:8})));const rows=new Map();for(const result of results){if(result.error)throw result.error;for(const row of result.data||[])rows.set(row.id,row)}return [...rows.values()].slice(0,8)
  }
  if(!values.plate)return [];
  const {data,error}=await state.client.rpc('search_vehicles',{search_term:values.plate,result_limit:8});if(error)throw error;
  const plate=normalizePlate(values.plate);return (data||[]).filter(row=>normalizePlate(row.plate)===plate&&row.archived_at==null)
}
function smartBundleChoiceMarkup(kind,records,values){
  const exact=records.find(row=>kind==='person'?String(row.cpf_digits||'').replace(/\D/g,'')===values.cpf_digits&&values.cpf_digits.length===11:normalizePlate(row.plate)===normalizePlate(values.plate));
  const options=records.map(row=>{
    const photo=row.photos?.find(item=>item.is_cover&&item.url)||row.photos?.find(item=>item.url);
    const title=kind==='person'?row.full_name:[row.make,row.model,row.plate].filter(Boolean).join(' ');
    const sub=kind==='person'?'CPF '+(String(row.cpf_digits||'').replace(/\D/g,'').length===11?formatCpf(row.cpf_digits):'—')+' · '+(row.birthday||''):['Placa '+row.plate,row.color].filter(Boolean).join(' · ');
    return '<label class="smart-bundle-record"><input type="radio" name="smart-bundle-'+kind+'" value="'+esc(row.id)+'" '+(exact?.id===row.id?'checked':'')+'><span class="smart-bundle-thumb">'+(photo?'<img src="'+esc(photo.url)+'" alt="" loading="lazy">':uiIcon(kind==='person'?'user':'car'))+'</span><span><strong>'+esc(title||'Cadastro')+'</strong><small>'+esc(sub)+'</small></span></label>'
  }).join('');
  const newChecked=exact?'':'checked';
  return '<section class="smart-bundle-section"><h3>'+(kind==='person'?uiIcon('user')+' Indivíduo':uiIcon('car')+' Veículo')+'</h3>'+options+'<label class="smart-bundle-record smart-bundle-new"><input type="radio" name="smart-bundle-'+kind+'" value="new" '+newChecked+'><span class="smart-bundle-thumb">'+uiIcon('add')+'</span><span><strong>Criar novo '+(kind==='person'?'indivíduo':'veículo')+'</strong><small>Os dados serão conferidos antes de salvar.</small></span></label><div class="smart-fields">'+Object.entries(values).filter(([,v])=>v!==undefined).map(([key,value])=>'<label class="field"><span>'+esc(({full_name:'Nome',cpf_digits:'CPF',rg:'RG',birthday:'Nascimento',address_primary:'Endereço',notes:'Anotações',plate:'Placa',make:'Marca',model:'Modelo',color:'Cor'})[key]||key)+'</span><input data-bundle-value="'+kind+'" data-bundle-key="'+key+'" value="'+esc(value||'')+'"></label>').join('')+'</div></section>'
}
async function analyzeSmartBundleEntry(raw){
 const {parseIntelligentBundle}=await loadIntelligentTools();
 const parsed=parseIntelligentBundle(raw);
 if(!parsed.hasPerson||!parsed.hasVehicle)return false;
 const result=$('#smartResult');if(result)result.innerHTML='<div class="notice">Verificando indivíduos e veículos…</div>';
 const [people,vehicles]=await Promise.all([findSmartBundleCandidates('person',parsed.person),findSmartBundleCandidates('vehicle',parsed.vehicle)]);
 await Promise.all([galleryPhotosForRecords('people',people),galleryPhotosForRecords('vehicles',vehicles)]);
 state.smartBundle={person:parsed.person,vehicle:parsed.vehicle,people,vehicles};
 const target=$('#smartResult');if(!target)return true;
 target.innerHTML='<section class="smart-analysis"><h2>Confira pessoa e veículo</h2><p class="muted">A pesquisa verificou os dois registros. Escolha um cadastro existente ou “Criar novo” para cada um; a associação só será feita depois da confirmação e do salvamento.</p>'+smartBundleChoiceMarkup('person',people,parsed.person)+smartBundleChoiceMarkup('vehicle',vehicles,parsed.vehicle)+'<label class="field smart-bundle-relation"><span>Relação sugerida</span><select id="smartBundleRelation"><option value="associated">Associado</option><option value="driver">Condutor</option><option value="owner">Proprietário</option></select></label><button class="button" type="button" id="smartBundleConfirm">Confirmar e continuar</button></section>';requestAnimationFrame(()=>target.scrollIntoView({behavior:'smooth',block:'start'}));
 return true
}
async function ensureSmartAssociation(personId,vehicleId,relation='associated'){
  const found=await state.client.from('person_vehicle_links').select('id').eq('person_id',personId).eq('vehicle_id',vehicleId).eq('relation',relation).eq('active',true).maybeSingle();
  if(found.error)throw found.error;if(found.data)return found.data.id;
  const inserted=await state.client.from('person_vehicle_links').insert({person_id:personId,vehicle_id:vehicleId,relation,notes:'',created_by:state.session.user.id}).select('id').single();
  if(inserted.error)throw inserted.error;return inserted.data.id
}
async function continueSmartBundle(){
  const bundle=state.smartBundle;if(!bundle)throw new Error('Analise os dados de pessoa e veículo primeiro.');
  const read=(kind)=>{const values={};for(const input of document.querySelectorAll('[data-bundle-value="'+kind+'"]'))values[input.dataset.bundleKey]=input.value.trim();return values};
  const personValues=read('person'),vehicleValues=read('vehicle'),personChoice=document.querySelector('[name="smart-bundle-person"]:checked')?.value||'new',vehicleChoice=document.querySelector('[name="smart-bundle-vehicle"]:checked')?.value||'new',relation=$('#smartBundleRelation')?.value||'associated';
  if(!personValues.full_name||!vehicleValues.plate)throw new Error('Confira o nome da pessoa e a placa do veículo.');
  if(personChoice==='new'&&bundle.people.some(row=>String(row.cpf_digits||'').replace(/\D/g,'')===String(personValues.cpf_digits||'').replace(/\D/g,'')&&String(personValues.cpf_digits||'').replace(/\D/g,'').length===11))throw new Error('Esse CPF já existe. Selecione o cadastro encontrado para não criar duplicidade.');
  if(vehicleChoice==='new'&&bundle.vehicles.some(row=>normalizePlate(row.plate)===normalizePlate(vehicleValues.plate)))throw new Error('Essa placa já existe. Selecione o veículo encontrado para não criar duplicidade.');
  const existingPerson=personChoice==='new'?null:bundle.people.find(row=>String(row.id)===personChoice);
  const existingVehicle=vehicleChoice==='new'?null:bundle.vehicles.find(row=>String(row.id)===vehicleChoice);
  if(existingPerson&&existingVehicle){await ensureSmartAssociation(existingPerson.id,existingVehicle.id,relation);toast('Registros conferidos e associação confirmada.');await openPerson(existingPerson.id);return}
  if(existingPerson){await showForm('vehicle',null,{initialValues:vehicleValues,initialPlate:vehicleValues.plate,initialPersonId:existingPerson.id,initialRelation:relation,focusPhotos:true,smartEntry:true});return}
  if(existingVehicle){await showForm('person',null,{initialValues:personValues,focusPhotos:true,smartEntry:true,onSaved:async(_kind,personId)=>{await ensureSmartAssociation(personId,existingVehicle.id,relation);toast('Indivíduo salvo e associação confirmada.');await openPerson(personId)}});return}
  await showForm('person',null,{initialValues:personValues,focusPhotos:true,smartEntry:true,onSaved:async(_kind,personId)=>{await showForm('vehicle',null,{initialValues:vehicleValues,initialPlate:vehicleValues.plate,initialPersonId:personId,initialRelation:relation,focusPhotos:true,smartEntry:true})}})
}
function renderSmartCandidates(kind,values,candidates){
  const person=kind==='person';
  const fields=person
    ?[['full_name','Nome'],['cpf_digits','CPF'],['rg','RG'],['birthday','Nascimento'],['address_primary','Endereço'],['notes','Anotações']]
    :[['plate','Placa'],['make','Marca'],['model','Modelo'],['color','Cor'],['notes','Anotações']];
  const fieldsMarkup=fields.map(([key,label])=>{
    const value=values?.[key]??'';
    if(!value)return '';
    return '<label class="field"><span>'+esc(label)+'</span><input data-smart-value="'+esc(key)+'" value="'+esc(value)+'" autocomplete="off"></label>'
  }).join('');
  const exactMatch=Boolean(state.smartExactMatch);
  const cards=(candidates||[]).map(row=>{
    const photo=(row.photos||[]).find(item=>item.is_cover&&item.url)||(row.photos||[]).find(item=>item.url);
    const name=person?(row.full_name||'Indivíduo sem nome'):[row.make,row.model].filter(Boolean).join(' ')||'Veículo';
    const detail=person
      ?'CPF: '+(row.cpf_digits?formatCpf(row.cpf_digits):'—')+(row.rg?' · RG: '+row.rg:'')
      :'Placa: '+(row.plate||'—')+(row.color?' · '+row.color:'');
    return '<button class="smart-mini-card" type="button" data-smart-existing="'+esc(row.id)+'" data-smart-entity="'+(person?'person':'vehicle')+'" aria-label="Abrir cadastro de '+esc(name)+'"><span class="smart-candidate-photo">'+(photo?'<img src="'+esc(photo.url)+'" alt="" loading="lazy">':uiIcon(person?'user':'car'))+'</span><span class="smart-candidate-copy"><strong>'+esc(name)+'</strong><small>'+esc(detail)+' · Abrir cadastro</small></span><span class="smart-candidate-chevron" aria-hidden="true">›</span></button>'
  }).join('');
  const duplicateNotice=exactMatch
    ?'<div class="notice warning">Já existe cadastro com este '+(person?'CPF':'placa')+'. Abra o registro encontrado para editar e evitar duplicidade.</div>'
    :candidates?.length
      ?'<div class="notice">Encontramos registros possivelmente relacionados. Confira antes de continuar.</div>'
      :'<div class="notice">Nenhuma correspondência encontrada. Confira os dados e avance para as fotos.</div>';
  return '<section class="smart-analysis"><h2>Confira os dados identificados</h2>'+duplicateNotice+
    (cards?'<div class="smart-candidate-list"><h3>Cadastros encontrados</h3>'+cards+'</div>':'')+
    '<div class="smart-fields">'+(fieldsMarkup||'<p class="muted">Não foi possível identificar campos. Você poderá preencher no formulário.</p>')+'</div>'+
    '<div class="smart-actions">'+(exactMatch?'':'<button class="button" type="button" data-smart-continue="'+(person?'person':'vehicle')+'">'+(candidates?.length?'Criar novo mesmo assim':'Continuar para fotos e cadastro')+'</button>')+'</div></section>'
}
async function analyzeSmartEntry(){
 const {parseIntelligentText,getSmartPersonSearchTerms}=await loadIntelligentTools();
 const kind=document.querySelector('[data-smart-kind].active')?.dataset.smartKind||'person',raw=document.querySelector('#smartText')?.value||'';
 if(!raw.trim()){toast('Digite as informações antes de analisar.');return}
 if(await analyzeSmartBundleEntry(raw))return;
 const values=parseIntelligentText(kind,raw),table=kind==='person'?'people':'vehicles',key=kind==='person'?'cpf_digits':'plate';
 let candidates=[];
 if(kind==='person'&&values.cpf_digits.length===11){
   const result=await state.client.from(table).select('*').eq(key,values.cpf_digits).is('archived_at',null).limit(8);
   if(result.error)throw result.error;candidates=result.data||[];
 }else if(kind==='person'){
   const terms=getSmartPersonSearchTerms(values);
   const results=await Promise.all(terms.map(search_term=>state.client.rpc('search_people',{search_term,result_limit:12})));
   const unique=new Map();
   for(const result of results){if(result.error)throw result.error;for(const row of result.data||[])unique.set(row.id,row)}
   candidates=[...unique.values()].slice(0,12);
 }else if(values.plate){
   const result=await state.client.from(table).select('*').ilike('plate',values.plate).is('archived_at',null).limit(8);
   if(result.error)throw result.error;candidates=result.data||[];
 }
 state.smartParsed=values;
 state.smartExactMatch=kind==='person'&&values.cpf_digits.length===11
   ?candidates.some(row=>String(row.cpf_digits||'').replace(/\D/g,'')===values.cpf_digits)
   :kind==='vehicle'&&Boolean(values.plate)&&candidates.some(row=>normalizePlate(row.plate)===normalizePlate(values.plate));
 state.smartMatchesCount=candidates.length;
 await galleryPhotosForRecords(table,candidates);
 if(!candidates.length){toast('Nenhuma duplicidade encontrada. Continue o cadastro.');await showForm(kind==='person'?'person':'vehicle',null,{initialValues:values,focusPhotos:true,smartEntry:true});return}
 const result=$('#smartResult');if(result){result.innerHTML=renderSmartCandidates(kind,values,candidates);requestAnimationFrame(()=>result.scrollIntoView({behavior:'smooth',block:'start'}))}
}

async function continueSmartEntry(kind){
  const values=Object.fromEntries([...document.querySelectorAll('[data-smart-value]')].map(input=>[input.dataset.smartValue,input.value.trim()]));
  if(kind==='person'&&!values.full_name){toast('Informe o nome do indivíduo antes de continuar.');return}
  if(kind==='vehicle'&&!values.plate){toast('Informe a placa antes de continuar.');return}
  if(state.smartExactMatch){toast(kind==='person'?'Este CPF já está cadastrado. Confira o registro existente.':'Esta placa já está cadastrada. Confira o veículo existente.');return}
  const allowSimilarNameDuplicate=state.smartMatchesCount>0&&window.confirm('A pesquisa encontrou possíveis cadastros semelhantes. Você conferiu os resultados e confirma que este é outro cadastro?');
  if(state.smartMatchesCount>0&&!allowSimilarNameDuplicate)return;
  await showForm(kind==='person'?'person':'vehicle',null,{initialValues:values,focusPhotos:true,smartEntry:true,allowSimilarNameDuplicate});
}
async function openSmartExisting(id,kind){
  if(kind==='person'){await openPerson(id);return}
  await openVehicle(id);
}
async function loadPage(){if(state.page!=='patrolMap'&&liveMapCleanup){liveMapCleanup();liveMapCleanup=null}if(state.page==='nearby')state.page='dashboard';if(!state.session){authPage();return}if(state.page==='photoSearch')state.page='people';if(state.page==='team'&&!isAdmin())state.page='dashboard';if(state.page==='fiscalization'&&!canUseFiscalization()){state.page='dashboard';toast('A aba Fiscalização está disponível somente para Lençóis Paulista.')}if(state.page==='productivity'&&!canUseFiscalization()){state.page='dashboard';toast('A aba Produtividade Operacional está disponível somente para Lençóis Paulista.')}if(state.page==='cities'&&!isMasterAdmin())state.page='dashboard';if(state.page==='systemTests')state.page=isAdmin()?'maintenance':'dashboard';if(state.page==='history'&&!isAdmin())state.page='dashboard';if(['review','maintenance'].includes(state.page)&&!isAdmin())state.page='dashboard';if(state.page==='warrants'&&!['operator','admin'].includes(state.profile?.role))state.page='people';if(state.page==='bnmp'&&(isReadOnlyViewer()||!['operator','admin','master'].includes(state.cityRole)&&!['operator','admin','master'].includes(state.profile?.role)))state.page='people';if(state.page!=='dashboard'&&cityDashboardRoot){cityDashboardRoot.unmount();cityDashboardRoot=null}if(state.page!=='warrants'&&warrantReactRoot){warrantReactRoot.unmount();warrantReactRoot=null}state.selected=null;saveLastView();nav();loadingPage();try{if(state.page==='dashboard')await renderDashboard();else if(['people','vehicles'].includes(state.page)){await loadRecords();await renderRecords()}else if(state.page==='warrants')await renderWarrants();else if(state.page==='bnmp'){const {renderBnmpSearch,wireBnmpSearch}=await import('./bnmp-search.js');frame(renderBnmpSearch());wireBnmpSearch(state.client,{cityId:state.activeCityId,onOpenPerson:openPerson,onCreatePerson:values=>showForm('person',null,{initialValues:values,focusPhotos:true,smartEntry:true}),toast});}else if(state.page==='vehicleInterest'){const {renderVehicleInterestPage,wireVehicleInterestActions}=await loadVehicleInterestModule();const city=state.cities.find(item=>item.id===state.activeCityId);frame(await renderVehicleInterestPage(state.client,{cityId:state.activeCityId,cityName:city?.name||'',userId:state.session.user.id,resolvePhoto:signedPhoto}));wireVehicleInterestActions(state.client,{cityId:state.activeCityId,cityName:city?.name||'',userId:state.session.user.id,resolvePhoto:signedPhoto,onRefresh:async()=>{const input=$('#interestSearch'),restore=input&&document.activeElement===input,selection=restore?{start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection}:null;await loadPage();if(restore){const next=$('#interestSearch');if(next){next.focus({preventScroll:true});if(selection)next.setSelectionRange(selection.start,selection.end,selection.direction)}}}})}else if(state.page==='productivity'){const {renderOperationalProductivity}=await loadOperationalProductivityModule();frame('<div class="productivity-loading">Carregando produtividade…</div>');await renderOperationalProductivity(state.client,{cityId:state.activeCityId,userId:state.session.user.id,toast});}else if(state.page==='fiscalization'){const {renderFiscalizationPage,wireFiscalizationActions}=await loadFiscalizationModule();if(!fiscalizationActionsWired){wireFiscalizationActions(state.client,isAdmin,async()=>{if(state.page==='fiscalization')await loadPage()},toast);fiscalizationActionsWired=true}frame(await renderFiscalizationPage(state.client,isAdmin()))}else if(state.page==='team')await renderTeam();else if(state.page==='cities')await renderCities();else if(state.page==='patrolMap'){const {mountMasterLivePatrolMap}=await import('./master-live-patrol-map.js');liveMapCleanup=mountMasterLivePatrolMap($('#mainContent'),{onError:message=>toast(message)});}else if(state.page==='patrolHistory'){liveMapCleanup=mountPatrolHistory($('#mainContent'),{client:state.client,userId:state.session?.user?.id,cityId:state.activeCityId,onError:message=>toast(message)});}else if(state.page==='history')await renderHistory();else if(state.page==='smart'){const {renderIntelligentEntry}=await loadIntelligentTools();frame(renderIntelligentEntry(state.smartInitialKind))}else if(state.page==='maintenance')await renderMaintenancePage()}catch(e){frame('<div class="error-box">'+esc(msg(e))+'</div>')}}
async function galleryPhotos(entity,record){
  if(!navigator.onLine){
    const cachedRefs=await readCardPhotoRefs(entity,[record]);
    const saved=cachedRefs.get(String(record.id))||[];
    const sources=saved.length?saved:(record.photos?.length?record.photos:(record.photo_path?[{photo_path:record.photo_path,is_cover:true,crop_position:record.photo_position||'50% 50%'}]:[]));
    const normalized=normalizeRecordPhotos(sources,record.photo_path);
    const urls=await galleryPhotoUrls(normalized.map(photo=>photo.photo_path));
    const resolved=normalized.map(photo=>({...photo,url:urls.get(String(photo.photo_path))||''}));
    const cover=resolved.find(photo=>photo.is_cover&&photo.url)||resolved.find(photo=>photo.url)||resolved.find(photo=>photo.is_cover)||resolved[0]||null;
    return resolved.filter(photo=>photo.url).map(photo=>({...photo,is_cover:photo===cover}));
  }
  const {data,error}=await state.client.from('record_photos').select('id,photo_path,is_cover,crop_position,created_at').eq('entity',entity).eq('entity_id',record.id).order('created_at',{ascending:true});
  if(error)console.warn('A galeria unificada não está disponível; vou tentar as fotos antigas.',error);
  const sources=error?[]:[...(data||[])],legacyTable=entity==='people'?'person_photos':'vehicle_photos',foreignKey=entity==='people'?'person_id':'vehicle_id';
  let legacy=[];
  for(const [columns,sort] of [['photo_path,created_at,sort_order',['sort_order','created_at']],['photo_path,created_at',['created_at']],['photo_path',[]]]){
    let query=state.client.from(legacyTable).select(columns).eq(foreignKey,record.id);
    for(const column of sort)query=query.order(column,{ascending:true});
    const result=await query;
    if(!result.error){legacy=result.data||[];break}
  }
  sources.push(...legacy.map(photo=>({...photo,is_cover:Boolean(photo.is_cover)})));
  if(record.photo_path)sources.push({id:null,photo_path:record.photo_path,is_cover:false,crop_position:record.photo_position||'50% 50%'});
  const normalized=normalizeRecordPhotos(sources,record.photo_path),urls=await galleryPhotoUrls(normalized.map(photo=>photo.photo_path));
  const resolved=normalized.map(photo=>({...photo,url:urls.get(String(photo.photo_path))||''}));
  const cover=resolved.find(photo=>photo.is_cover&&photo.url)||resolved.find(photo=>photo.url)||resolved.find(photo=>photo.is_cover)||resolved[0]||null;
  record.photos=resolved.map(photo=>({...photo,is_cover:photo===cover}));
  await cacheCardPhotoRefs(entity,[record]);
  return record.photos;
}
function parsePhotoCrop(value,portrait=false){const parts=String(value||'').match(/^(\d{1,3}(?:\.\d+)?)%\s+(\d{1,3}(?:\.\d+)?)%(?:\|z=([\d.]+))?$/);if(!parts)return{position:portrait?'50% 20%':'50% 50%',scale:1};let x=Math.max(0,Math.min(100,Number(parts[1]))),y=Math.max(0,Math.min(100,Number(parts[2])));if(portrait&&x===50&&y===50)y=20;return{position:x+'% '+y+'%',scale:Math.max(1,Math.min(3,Number(parts[3]||1)))}}
function photoPosition(value,portrait=false){return parsePhotoCrop(value,portrait).position}
function photoScale(value){return parsePhotoCrop(value).scale}
function photoStyle(value,portrait=false){return'object-position:'+photoPosition(value,portrait)+';transform:scale('+photoScale(value)+')'}

function orderedPhotos(photos){return [...photos].sort((a,b)=>Number(Boolean(b.is_cover))-Number(Boolean(a.is_cover)))}
async function galleryPhotosForRecords(entity,records,{coverOnly=false}={}){
 if(!records.length)return;
 if(!navigator.onLine){
  const offlineSources=new Map(),cachedRefs=await readCardPhotoRefs(entity,records);
  for(const record of records){
   const savedRefs=cachedRefs.get(String(record.id))||[];
   const sources=[...savedRefs];
   if(record.photo_path)sources.push({photo_path:record.photo_path,is_cover:true,crop_position:record.photo_position||'50% 50%'});
   if(!sources.length&&record.photos?.length)sources.push(...record.photos);
   const photos=normalizeRecordPhotos(sources,record.photo_path);
   record.photo_count=Math.max(Number(record.photo_count)||0,photos.length);
   record.photos=coverOnly?photos:photos.slice(0,6);
   for(const photo of record.photos)if(photo.photo_path)offlineSources.set(String(photo.photo_path),photo);
  }
  const urls=await galleryPhotoUrls([...offlineSources.keys()]);
  for(const record of records){
   const resolved=(record.photos||[]).map(photo=>({...photo,url:urls.get(String(photo.photo_path))||''}));
   const valid=resolved.filter(photo=>photo.url);
   const cover=valid.find(photo=>photo.is_cover)||valid[0]||null;
   record.photos=coverOnly?(cover?[{...cover,is_cover:true}]:[]):valid.map(photo=>({...photo,is_cover:photo===cover}));
   record.photosLoaded=true;
  }
  return;
 }
 const ids=records.map(record=>record.id),byId=new Map(ids.map(id=>[id,[]]));
 // A capa principal também possui enquadramento próprio em record_photos.
 // Consultar todos os IDs é necessário mesmo quando photo_path já está preenchido.
 const lookupIds=records.map(record=>record.id);
 const legacyTable=entity==='people'?'person_photos':'vehicle_photos',foreignKey=entity==='people'?'person_id':'vehicle_id';
 // O photo_path principal é a capa canônica. Só consulta as galerias antiga/nova
 // para registros sem capa principal, evitando duas consultas extras por lote.
 if(lookupIds.length){
  // A capa principal pode estar vazia ou inválida mesmo quando a galeria tem
  // outra foto válida. Consultar também as fotos legadas para todos os IDs.
  const legacyIds=lookupIds;
  const unifiedPromise=state.client.from('record_photos').select('id,entity_id,photo_path,is_cover,crop_position,created_at').eq('entity',entity).in('entity_id',lookupIds).order('created_at',{ascending:true});
  const legacyFirstPromise=legacyIds.length
   ?state.client.from(legacyTable).select('photo_path,created_at,sort_order,'+foreignKey).in(foreignKey,legacyIds).order('sort_order',{ascending:true}).order('created_at',{ascending:true})
   :Promise.resolve({data:[],error:null});
  const [{data,error},legacyFirst]=await Promise.all([unifiedPromise,legacyFirstPromise]);
  if(error)console.warn('A galeria unificada não está disponível na listagem.',error);
  else for(const photo of data||[])byId.get(photo.entity_id)?.push(photo);
  let legacy=legacyFirst.error?null:(legacyFirst.data||[]);
  if(legacy===null&&legacyIds.length){
   for(const columns of ['photo_path,created_at,'+foreignKey,'photo_path,'+foreignKey]){
    const result=await state.client.from(legacyTable).select(columns).in(foreignKey,legacyIds);
    if(!result.error){legacy=result.data||[];break}
   }
  }
  for(const photo of legacy||[])byId.get(photo[foreignKey])?.push(photo);
 }
 const pending=[];
 for(const record of records){
  const sources=[...(byId.get(record.id)||[])];
  if(record.photo_path)sources.push({id:null,photo_path:record.photo_path,is_cover:true,crop_position:record.photo_position||'50% 50%'});
  const photos=normalizeRecordPhotos(sources,record.photo_path);
  if(!coverOnly)record.photo_count=photos.length;
  else record.photo_count=Math.max(Number(record.photo_count)||0,photos.length);
  // Preservar candidatos até validar URLs: capa quebrada não bloqueia outra foto.
  record.photos=coverOnly?photos:photos.slice(0,6);
  pending.push(...record.photos.map(photo=>photo.photo_path));
 }
 await cacheCardPhotoRefs(entity,records);
 const urls=coverOnly?await galleryCardPhotoUrls(pending):await galleryPhotoUrls(pending);
 for(const record of records){
  const resolved=(record.photos||[]).map(photo=>({...photo,url:urls.get(String(photo.photo_path))||''}));
  const valid=resolved.filter(photo=>photo.url);
  const cover=valid.find(photo=>photo.is_cover)||valid[0]||null;
  if(coverOnly)record.prefetchCover=cover;
  record.photos=coverOnly?(cover?[{...cover,is_cover:true}]:[]):valid.map(photo=>({...photo,is_cover:photo===cover}));
  record.photosLoaded=true;
 }
}
function carouselMarkup(photos,{size='detail',label='Foto',portrait=false,zoom=true,autoRotate=false}={}){if(!photos?.length)return '<div class="photo-empty">Nenhuma foto cadastrada.</div>';const cover=photos.findIndex(photo=>photo.is_cover),selected=cover>=0?cover:0,active=photos[selected],id='gallery-'+Math.random().toString(36).slice(2),auto=autoRotate&&photos.length>1,thumbnails=size==='card'?photos.map((photo,index)=>({photo,index})).filter(entry=>entry.index!==selected):photos.map((photo,index)=>({photo,index}));return '<section class="record-gallery '+(size==='card'?'record-gallery-card':'record-gallery-detail')+(portrait?' portrait-gallery':'')+'" data-photo-carousel="'+id+'" data-current-photo="'+selected+'"'+(auto?' data-auto-rotate="true" data-auto-playing="true"':'')+'><div class="carousel-stage"><button type="button" class="carousel-main"'+(zoom?' data-photo-zoom="'+esc(active.url)+'"':'')+' aria-label="'+(zoom?'Ampliar ':'Ver ')+label+' '+(selected+1)+'"><img data-carousel-main data-cache-photo-path="'+esc(active.photo_path||'')+'" src="'+esc(active.url)+'" alt="'+label+' '+(selected+1)+'" '+(size==='card'?'loading="lazy" decoding="async" ':'')+'style="'+esc(photoStyle(active.crop_position,portrait))+'"><span class="carousel-count" data-carousel-count>'+(selected+1)+' / '+photos.length+'</span></button>'+(photos.length>1?'<button type="button" class="carousel-arrow carousel-previous" data-carousel-step="-1" aria-label="Foto anterior">‹</button><button type="button" class="carousel-arrow carousel-next" data-carousel-step="1" aria-label="Próxima foto">›</button>':'')+'</div>'+(photos.length>1?'<div class="carousel-thumbnails" aria-label="Galeria de fotos">'+thumbnails.map(({photo,index})=>'<button type="button" class="carousel-thumb '+(index===selected?'active':'')+'" data-carousel-photo="'+index+'" data-photo-url="'+esc(photo.url)+'" data-photo-path="'+esc(photo.photo_path||'')+'" data-photo-position="'+esc(photo.crop_position||'50% 50%')+'" aria-label="Mostrar '+label+' '+(index+1)+'"><img src="'+esc(photo.url)+'" data-cache-photo-path="'+esc(photo.photo_path||'')+'" alt="Miniatura '+(index+1)+'" loading="lazy"><span>'+(photo.is_cover?'Capa':String(index+1))+'</span></button>').join('')+'</div>':'')+(auto?'<div class="carousel-auto-control"><button type="button" class="carousel-control-icon" data-carousel-step="-1" aria-label="Foto anterior" title="Foto anterior">‹</button><button type="button" class="carousel-control-icon" data-carousel-toggle aria-label="Pausar carrossel" title="Pausar carrossel" aria-pressed="true">Ⅱ</button><button type="button" class="carousel-control-icon" data-carousel-step="1" aria-label="Próxima foto" title="Próxima foto">›</button></div>':'')+'</section>'}
function galleryMarkup(photos,portrait=false){return carouselMarkup(orderedPhotos(photos),{portrait,label:portrait?'Foto do indivíduo':'Foto'})}
function editPhotoGalleryMarkup(photos){if(!photos.length)return '<p class="muted">Este cadastro ainda não possui fotos.</p>';return '<div class="edit-photo-gallery '+(state.page==='people'?'person-photo-gallery':'vehicle-photo-gallery')+'">'+photos.map((photo,index)=>'<article class="edit-photo-card photo-item" data-edit-photo-card="'+esc(photo.id||'')+'" data-photo-crop-position="'+esc(photo.crop_position||'50% 50%')+'"><div class="edit-photo-image-wrap"><button type="button" class="photo-zoom edit-photo-image" data-photo-zoom="'+esc(photo.url)+'" aria-label="Ampliar foto atual '+(index+1)+'"><img src="'+esc(photo.url)+'" alt="Foto atual '+(index+1)+'" style="'+esc(photoStyle(photo.crop_position))+'" loading="lazy"></button>'+(isAdmin()&&photo.id?'<button type="button" class="crop-inline-open" data-photo-crop-open="'+esc(photo.id)+'" aria-label="Ajustar enquadramento diretamente na foto" title="Ajustar diretamente na foto">✥</button><div class="crop-inline-controls" data-crop-inline-controls hidden><span>Arraste ou use pinça para enquadrar</span><button type="button" class="button secondary small" data-crop-inline-cancel>Cancelar</button><button type="button" class="button small" data-crop-inline-save>Salvar ajuste</button></div>':'')+'</div><div class="edit-photo-actions">'+(isAdmin()?'<label><input type="radio" name="editCoverPhoto" value="'+index+'" data-edit-cover-path="'+esc(photo.photo_path)+'" '+(photo.is_cover?'checked':'')+'> Capa</label>':(photo.is_cover?'<span class="muted">Capa</span>':''))+'<label class="delete-photo-choice"><input type="checkbox" data-edit-delete-photo="'+esc(photo.id||'legacy')+'" data-delete-path="'+esc(photo.photo_path)+'"> Excluir</label>'+'</div></article>').join('')+'</div>'}

function selectCarouselPhoto(carousel,index){const thumbs=[...carousel.querySelectorAll('[data-carousel-photo]')];if(!thumbs.length)return;index=(index+thumbs.length)%thumbs.length;const thumb=thumbs[index],main=carousel.querySelector('[data-carousel-main]'),zoom=carousel.querySelector('[data-photo-zoom]');main.src=thumb.dataset.photoUrl;main.alt='Foto '+(index+1);main.style.objectPosition=photoPosition(thumb.dataset.photoPosition||'50% 50%');main.style.transform='scale('+photoScale(thumb.dataset.photoPosition||'50% 50%')+')';main.dataset.cachePhotoPath=thumb.dataset.photoPath||'';if(zoom)zoom.dataset.photoZoom=thumb.dataset.photoUrl;carousel.dataset.currentPhoto=String(index);carousel.querySelector('[data-carousel-count]').textContent=(index+1)+' / '+thumbs.length;thumbs.forEach((item,i)=>item.classList.toggle('active',i===index));thumb.scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'})}
function wireCarousels(){document.querySelectorAll('[data-photo-carousel]').forEach(carousel=>{if(carousel.dataset.swipeReady)return;carousel.dataset.swipeReady='true';let start=0;const stage=carousel.querySelector('.carousel-stage');stage?.addEventListener('touchstart',event=>{start=event.changedTouches[0].clientX},{passive:true});stage?.addEventListener('touchend',event=>{const delta=event.changedTouches[0].clientX-start;if(Math.abs(delta)>45)selectCarouselPhoto(carousel,Number(carousel.dataset.currentPhoto||0)+(delta<0?1:-1))},{passive:true});if(carousel.dataset.autoRotate==='true'){const stopAutoRotate=()=>{if(carousel._autoRotateTimer){window.clearInterval(carousel._autoRotateTimer);carousel._autoRotateTimer=0}},startAutoRotate=()=>{if(carousel._autoRotateTimer)return;carousel._autoRotateTimer=window.setInterval(()=>{if(!carousel.isConnected){stopAutoRotate();carousel._autoRotateObserver?.disconnect();return}if(carousel.dataset.autoPlaying==='true'&&document.visibilityState==='visible')selectCarouselPhoto(carousel,Number(carousel.dataset.currentPhoto||0)+1)},10000)};if('IntersectionObserver'in window){carousel._autoRotateObserver=new IntersectionObserver(entries=>{const entry=entries.find(item=>item.target===carousel);if(entry?.isIntersecting)startAutoRotate();else stopAutoRotate()},{threshold:0.01});carousel._autoRotateObserver.observe(carousel)}else startAutoRotate()}})}
async function countPeopleWithPhotosFallback(cityId){
  if(!cityId)throw new Error('Nenhuma cidade ativa selecionada.');
  const pageSize=500;let offset=0,total=0,recordsAvailable=true,legacyAvailable=true;
  while(true){
    const {data,error}=await state.client.from('people').select('id,photo_path').eq('city_id',cityId).is('archived_at',null).order('id').range(offset,offset+pageSize-1);
    if(error)throw error;
    const people=data||[];
    if(!people.length)break;
    const ids=people.map(person=>person.id),activeIds=new Set(ids),withPhoto=new Set(people.filter(person=>String(person.photo_path||'').trim()).map(person=>person.id));
    const collect=async(table,key,entity)=>{let from=0;while(true){
      let query=state.client.from(table).select(key).eq('city_id',cityId).not('photo_path','is',null).neq('photo_path','').in(key,ids);
      if(entity)query=query.eq('entity',entity);
      const result=await query.order(key,{ascending:true}).range(from,from+pageSize-1);
      if(result.error)return result.error;
      for(const row of result.data||[])if(activeIds.has(row[key]))withPhoto.add(row[key]);
      const rows=result.data||[];if(rows.length<pageSize)return null;from+=pageSize;
    }};
    if(recordsAvailable){const error=await collect('record_photos','entity_id','people');if(error){recordsAvailable=false;console.warn('Não foi possível contar fotos da galeria atual.',error)}}
    if(legacyAvailable){const error=await collect('person_photos','person_id',null);if(error){legacyAvailable=false;console.warn('Não foi possível consultar a galeria antiga de indivíduos.',error)}}
    total+=withPhoto.size;
    if(people.length<pageSize)break;
    offset+=pageSize;
  }
  return{count:total,complete:recordsAvailable&&legacyAvailable};
}
let dashboardPhotoStatsCache=null,dashboardPhotoStatsCacheCityId=null,dashboardPhotoStatsAt=0,dashboardPhotoStatsPromise=null,dashboardPhotoStatsPromiseCityId=null;
async function countPeopleWithPhotos(cityId){
  const {data,error}=await state.client.rpc('count_people_with_photos');
  if(!error&&data!==null&&data!==undefined){const count=Number(data);return{count:Number.isFinite(count)?count:null,complete:Number.isFinite(count)}}
  console.warn('A contagem rápida de fotos falhou; usando a consulta compatível da cidade ativa.',error);
  return countPeopleWithPhotosFallback(cityId);
}
function updateDashboardPhotoStats(stats,cityId){
  if(state.page!=='dashboard'||state.activeCityId!==cityId)return;
  const count=$('#dashboardPhotoCount'),note=$('#dashboardCountNote');
  if(count)count.textContent=stats.complete&&stats.count!==null?Number(stats.count).toLocaleString('pt-BR'):'—';
  if(note){note.textContent=stats.complete?'':'Contagem de fotos indisponível agora.';note.hidden=stats.complete}
}
async function refreshDashboardPhotoStats(){
  const cityId=state.activeCityId;
  if(!cityId)return null;
  if(dashboardPhotoStatsPromise&&dashboardPhotoStatsPromiseCityId===cityId)return dashboardPhotoStatsPromise;
  const request=(async()=>{
    let stats;
    try{stats=await countPeopleWithPhotos(cityId)}catch(error){console.warn('Não foi possível calcular o total de indivíduos com foto.',error);stats={count:null,complete:false}}
    if(state.activeCityId===cityId){
      dashboardPhotoStatsCache=stats;dashboardPhotoStatsCacheCityId=cityId;dashboardPhotoStatsAt=Date.now();updateDashboardPhotoStats(stats,cityId);
    }
    return stats;
  })();
  dashboardPhotoStatsPromise=request;dashboardPhotoStatsPromiseCityId=cityId;
  try{return await request}finally{if(dashboardPhotoStatsPromise===request){dashboardPhotoStatsPromise=null;dashboardPhotoStatsPromiseCityId=null}}
}
let cityDashboardRoot=null;
async function renderDashboard(){
  // O painel React é o padrão global. Preferências antigas gravadas no navegador
  // não podem manter usuários presos à interface clássica.
  return renderDashboardReact();
}
let dashboardStatsCache=new Map();
async function renderDashboardReact(forceRefresh=false){
  const token=++dashboardRenderToken,cityId=state.activeCityId,root=$('#mainContent'),userId=state.session?.user?.id,admin=isAdmin();
  if(!cityId||!root)return renderDashboardClassic();
  if(cityDashboardRoot){cityDashboardRoot.unmount();cityDashboardRoot=null}
  releaseLegacyPageRoot();
  root.replaceChildren();
  try{
    const [{createRoot},{default:React},{default:CityDashboard,CityDashboardLoading},{calculateCadastroQuality,fetchCadastroQualitySources}]=await Promise.all([import('react-dom/client'),import('react'),import('./react/CityDashboard.jsx'),import('./react/cadastro-quality.js')]);
    if(token!==dashboardRenderToken||state.page!=='dashboard'||state.activeCityId!==cityId)return;
    const dashboardCityName=state.cities.find(city=>city.id===cityId)?.name||'Cidade ativa';
    cityDashboardRoot=createRoot(root);
    const cacheKey=String(userId||'')+':'+String(cityId)+':'+(admin?'admin':'operator');
    const cached=dashboardStatsCache.get(cacheKey);
    let photoStats=dashboardPhotoStatsCacheCityId===cityId?dashboardPhotoStatsCache:null;
    const stalePhotoStats=!photoStats||Date.now()-dashboardPhotoStatsAt>30000;
    const current=()=>token===dashboardRenderToken&&state.page==='dashboard'&&state.activeCityId===cityId&&state.session?.user?.id===userId;
    let qualityData=null,qualityLoading=true,qualityError='';
    const renderContent=(stats,identityCount,error='')=>{
      if(!current())return;
      const role=isMasterAdmin()?'Master':isAdmin()?'Administrador':state.cityRole==='operator'?'Operador':isReadOnlyViewer()?'Consulta (somente leitura)':'Acesso autorizado';
      cityDashboardRoot.render(React.createElement(CityDashboard,{
        cityName:dashboardCityName,roleLabel:role,stats,photoStats,qualityData,qualityLoading,qualityError,onQualityRetry:()=>{void renderDashboardReact(true)},
        offlineDownload:getCityOfflineDownloadState(),
        onDownloadOffline:enableCityOfflineDownload,
        onDisableOfflineDownload:disableCityOfflineDownload,
        pendingIdentityCount:identityCount,
        pendingVehiclePlateCount:isAdmin()?state.pendingVehiclePlateCount:0,
        error,
        onRefresh:()=>{void renderDashboardReact(true)},
        onNavigate:async(page,teamPage)=>{
          if(['people','vehicles'].includes(page)&&teamPage){await openRecordFromUI(page,teamPage);return;}
          if(isReadOnlyViewer()&&!['people','vehicles'].includes(page))return;
          if(cityDashboardRoot){cityDashboardRoot.unmount();cityDashboardRoot=null}
          state.page=page;if(teamPage)state.teamPage=teamPage;await loadPage();
        },
      }));
    };
    if(cached){
      renderContent(cached.stats,cached.identityCount,cached.error||'');
    }else{
      cityDashboardRoot.render(React.createElement(CityDashboardLoading,{cityName:dashboardCityName}));
    }
    const qualityRequest=fetchCadastroQualitySources(state.client,cityId,{pageSize:750,maxRows:50000});
    const cacheFresh=cached&&Date.now()-cached.updatedAt<30000;
    if(cacheFresh&&!forceRefresh){
      void qualityRequest.then(result=>{
        if(!current())return;
        qualityData=calculateCadastroQuality(result.people.rows||[],result.vehicles.rows||[]);
        qualityData.truncated=result.truncated;
        qualityData.partial=result.partial;
        qualityLoading=false;
        qualityError=result.partial?'Análise parcial: '+result.errors.map(item=>item.source+' ('+item.code+')').join(', ')+'. Os demais indicadores continuam disponíveis.':'';
        if(result.errors.length)console.warn('Diagnóstico seguro da qualidade cadastral:',result.errors);
        renderContent(cached.stats,cached.identityCount,cached.error||'');
      }).catch(error=>{if(current()){qualityLoading=false;qualityError='Falha inesperada ao calcular qualidade ('+String(error?.code||'UNKNOWN')+'). Tente novamente.';console.warn('Falha inesperada na qualidade cadastral.',{code:error?.code||null,message:String(error?.message||'').slice(0,180)});renderContent(cached.stats,cached.identityCount,cached.error||'')}});
      if(stalePhotoStats)void refreshDashboardPhotoStats().then(next=>{
        if(next&&current()){photoStats=next;renderContent(cached.stats,cached.identityCount,cached.error||'')}
      });
      return;
    }
    const [peopleResult,cpfResult,vehicleResult,warrantResult,identityResult]=await Promise.all([
      state.client.from('people').select('id',{count:'exact',head:true}).is('archived_at',null).eq('city_id',cityId),
      state.client.from('people').select('id',{count:'exact',head:true}).is('archived_at',null).eq('city_id',cityId).not('cpf_digits','is',null).neq('cpf_digits',''),
      state.client.from('vehicles').select('id',{count:'exact',head:true}).is('archived_at',null).eq('city_id',cityId),
      state.client.rpc('count_active_arrest_warrants'),
      admin?state.client.from('person_identity_change_proposals').select('id',{count:'exact',head:true}).eq('city_id',cityId).eq('status','pending'):Promise.resolve({count:0,error:null})
    ]);
    if(!current())return;
    try{const qualityResult=await qualityRequest;qualityData=calculateCadastroQuality(qualityResult.people.rows||[],qualityResult.vehicles.rows||[]);qualityData.truncated=qualityResult.truncated;qualityData.partial=qualityResult.partial;qualityLoading=false;qualityError=qualityResult.partial?'Análise parcial: '+qualityResult.errors.map(item=>item.source+' ('+item.code+')').join(', ')+'. Os indicadores da outra fonte foram preservados.':'';if(qualityResult.errors.length)console.warn('Diagnóstico seguro da qualidade cadastral:',qualityResult.errors);}catch(qualityFailure){qualityLoading=false;qualityError='Falha inesperada ao calcular qualidade ('+String(qualityFailure?.code||'UNKNOWN')+'). Tente novamente.';console.warn('Falha inesperada na qualidade cadastral.',{code:qualityFailure?.code||null,message:String(qualityFailure?.message||'').slice(0,180)})}
    if(admin){state.pendingIdentityCount=identityResult.error?null:Number(identityResult.count||0);nav()}
    const failed=[peopleResult,cpfResult,vehicleResult,warrantResult].find(result=>result.error);
    const stats={people:failed?null:Number(peopleResult.count||0),cpf:failed?null:Number(cpfResult.count||0),vehicles:failed?null:Number(vehicleResult.count||0),warrants:failed?null:Number(warrantResult.data||0)};
    const identityCount=identityResult.error?state.pendingIdentityCount:identityResult.count;
    const error=failed?'Não foi possível atualizar todos os indicadores. Tente novamente.':'';
    if(failed&&cached){
      renderContent(cached.stats,cached.identityCount,'Não foi possível atualizar os indicadores. Exibindo os últimos dados disponíveis.');
    }else{
      renderContent(stats,identityCount,error);
    }
    dashboardStatsCache.set(cacheKey,{stats:failed&&cached?cached.stats:stats,identityCount:failed&&cached?cached.identityCount:identityCount,error:failed?'Não foi possível atualizar os indicadores. Exibindo os últimos dados disponíveis.':'',updatedAt:failed&&cached?cached.updatedAt:Date.now()});
    while(dashboardStatsCache.size>20)dashboardStatsCache.delete(dashboardStatsCache.keys().next().value);
    if(stalePhotoStats)void refreshDashboardPhotoStats().then(next=>{
      if(next&&current()){photoStats=next;const latest=dashboardStatsCache.get(cacheKey);if(latest)renderContent(latest.stats,latest.identityCount,latest.error||'')}
    });
  }catch(error){
    console.error('Não foi possível abrir o painel React. O painel clássico será usado.',error);
    if(cityDashboardRoot){cityDashboardRoot.unmount();cityDashboardRoot=null}
    await renderDashboardClassic();
    toast('O painel moderno não pôde ser carregado. O painel clássico foi mantido.');
  }
}
let dashboardRenderToken=0;
async function renderDashboardClassic(){
  const token=++dashboardRenderToken,photoStats=dashboardPhotoStatsCacheCityId===state.activeCityId?dashboardPhotoStatsCache:null,stale=!photoStats||Date.now()-dashboardPhotoStatsAt>30000,photoCount=photoStats&&photoStats.count!==null?Number(photoStats.count).toLocaleString('pt-BR'):'…';
  const vehiclePlateAlertMarkup=isAdmin()?'<button id="dashboardVehiclePlateAlert" class="dashboard-proposal-alert" data-page="team" data-team-page="identity"'+(Number(state.pendingVehiclePlateCount)?'':' hidden')+'><span class="dashboard-proposal-icon">!</span><span><strong>Sugestões de placa de veículo</strong><small><span id="dashboardVehiclePlateCount">'+(state.pendingVehiclePlateCount||0)+'</span> aguardando revisão administrativa</small></span><span aria-hidden="true">›</span></button>':'';const proposalAlertMarkup=isAdmin()?'<button id="dashboardIdentityAlert" class="dashboard-proposal-alert" data-page="team" data-team-page="identity" hidden><span class="dashboard-proposal-icon">!</span><span><strong>Sugestões de nome e CPF</strong><small><span id="dashboardIdentityCount">0</span> aguardando revisão administrativa</small></span><span aria-hidden="true">›</span></button>':'';
  const dashboardCityName=state.cities.find(city=>city.id===state.activeCityId)?.name||'Cidade ativa';
  frame('<section class="dashboard-intro"><h1>Painel da cidade</h1><p>'+esc(dashboardCityName)+' · Resumo dos cadastros ativos.</p></section><div class="dashboard-cards"><section class="dashboard-card dashboard-person-card"><button type="button" class="dashboard-person-main" data-page="people"><span class="dashboard-icon">'+personIcon()+'</span><span class="dashboard-label">Indivíduos cadastrados</span><strong id="dashboardPeopleCount">…</strong><span class="dashboard-substats"><span class="dashboard-substat"><strong id="dashboardPhotoCount">'+photoCount+'</strong><small>Com foto</small></span><span class="dashboard-substat"><strong id="dashboardCpfCount">…</strong><small>Com CPF cadastrado</small></span></span><span class="dashboard-count-note" id="dashboardCountNote"'+(photoStats?.complete?' hidden':'')+'>'+(photoStats&&!photoStats.complete?'Contagem de fotos indisponível agora.':'Atualizando fotos em segundo plano…')+'</span><span class="dashboard-link">Abrir cadastros →</span></button>'+proposalAlertMarkup+vehiclePlateAlertMarkup+'</section><button class="dashboard-card" data-page="vehicles"><span class="dashboard-icon">'+carIcon()+'</span><span class="dashboard-label">Veículos cadastrados</span><strong id="dashboardVehicleCount">…</strong><span class="dashboard-link">Abrir veículos →</span></button><button class="dashboard-card" data-page="warrants"><span class="dashboard-icon" aria-hidden="true">⚖</span><span class="dashboard-label">Mandados de prisão ativos</span><strong id="dashboardWarrantCount">…</strong><span class="dashboard-link">Abrir mandados →</span></button></div>');
  if(stale)void refreshDashboardPhotoStats();
  const [peopleResult,cpfResult,vehicleResult,warrantResult,identityResult]=await Promise.all([
    state.client.from('people').select('id',{count:'exact',head:true}).is('archived_at',null).eq('city_id',state.activeCityId),
    state.client.from('people').select('id',{count:'exact',head:true}).is('archived_at',null).eq('city_id',state.activeCityId).not('cpf_digits','is',null).neq('cpf_digits',''),
    state.client.from('vehicles').select('id',{count:'exact',head:true}).is('archived_at',null).eq('city_id',state.activeCityId),
    state.client.rpc('count_active_arrest_warrants'),
    isAdmin()?state.client.from('person_identity_change_proposals').select('id',{count:'exact',head:true}).eq('city_id',state.activeCityId).eq('status','pending'):Promise.resolve({count:0,error:null})
  ]);
  if(token!==dashboardRenderToken||state.page!=='dashboard')return;
  if(isAdmin()){state.pendingIdentityCount=identityResult.error?null:Number(identityResult.count||0);nav();const alert=$('#dashboardIdentityAlert'),count=$('#dashboardIdentityCount');if(count)count.textContent=Number(identityResult.count||0).toLocaleString('pt-BR');if(alert)alert.hidden=Boolean(identityResult.error)||!identityResult.count}
  const number=value=>Number(value||0).toLocaleString('pt-BR');
  if(peopleResult.error||cpfResult.error||vehicleResult.error||warrantResult.error){
    for(const id of ['dashboardPeopleCount','dashboardCpfCount','dashboardVehicleCount','dashboardWarrantCount']){const el=document.getElementById(id);if(el)el.textContent='—'}
    const note=$('#dashboardCountNote');if(note){note.hidden=false;note.textContent='Não foi possível atualizar todos os totais. Reabra o Dashboard para tentar novamente.'}
    return;
  }
  const people=$('#dashboardPeopleCount'),cpf=$('#dashboardCpfCount'),vehicles=$('#dashboardVehicleCount'),warrants=$('#dashboardWarrantCount');
  if(people)people.textContent=number(peopleResult.count);if(cpf)cpf.textContent=number(cpfResult.count);if(vehicles)vehicles.textContent=number(vehicleResult.count);if(warrants)warrants.textContent=number(warrantResult.data);
}
function cardPhotoGallery(photos,label,portrait=false,total=photos?.length||0){if(!photos?.length)return '';const coverIndex=photos.findIndex(photo=>photo.is_cover),cover=photos[coverIndex>=0?coverIndex:0],ordered=coverIndex>0?[cover,...photos.filter((_,index)=>index!==coverIndex)]:photos,shown=ordered.slice(1,6),loading='<span class="card-photo-loading" role="status" aria-label="Carregando foto"><span class="card-photo-spinner" aria-hidden="true"></span></span>';return '<div class="card-photo-gallery '+(portrait?'portrait-card-gallery':'')+'"><div class="card-photo-cover is-photo-loading"><img data-cache-photo-path="'+esc(cover.photo_path||'')+'" src="'+esc(cover.url)+'" alt="'+esc(label)+'" loading="lazy" decoding="async" fetchpriority="low" style="'+esc(photoStyle(cover.crop_position,portrait))+'">'+loading+'</div>'+(shown.length?'<div class="card-photo-thumbnails" aria-label="Até cinco miniaturas de '+esc(label)+'">'+shown.map((photo,index)=>'<span class="card-photo-thumbnail is-photo-loading"><img data-cache-photo-path="'+esc(photo.photo_path||'')+'" src="'+esc(photo.url)+'" alt="'+esc(label)+' miniatura '+(index+1)+'" loading="lazy" decoding="async" fetchpriority="low" style="'+esc(photoStyle(photo.crop_position,portrait))+'">'+loading+'</span>').join('')+'</div>':'')+(total>6?'<div class="card-photo-more">Mais '+(total-6)+' foto(s)</div>':'')+'</div>'}
function personCard(p){const fallback=esc(formatPersonName(String(p.full_name||'?')).split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()),photos=p.photos?.length?p.photos:p.photo_url?[{url:p.photo_url,is_cover:true,crop_position:p.photo_position||'50% 20%'}]:[],gallery=photos.length?cardPhotoGallery(photos,'Foto de '+(p.full_name||'indivíduo'),true,p.photo_count||photos.length):'<div class="avatar">'+fallback+'</div>',warrantNotice=Number(p.warrant_alert_count||0)?'<span class="warrant-card-alert">Aviso de mandado de prisão · confira na fonte oficial</span>':'';return '<article class="person-card" data-open-person="'+p.id+'" tabindex="0" role="button" aria-label="Abrir cadastro de '+esc(formatPersonName(p.full_name))+'">'+gallery+warrantNotice+'<h3>'+esc(formatPersonName(p.full_name))+'</h3><div class="card-meta">CPF: '+esc(p.cpf_digits?formatCpf(p.cpf_digits):'—')+'</div><div class="card-meta">RG: '+esc(p.rg||'—')+'</div></article>'}
function personIcon(){return '<svg class="menu-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4Zm0 2c-4.4 0-8 2.4-8 5.4V22h16v-2.6c0-3-3.6-5.4-8-5.4Z"/></svg>'}
function carIcon(){return '<svg class="car-icon" viewBox="0 0 64 40" aria-hidden="true"><path d="M11 25 16 12c1-3 4-5 7-5h18c3 0 6 2 7 5l5 13 4 3v8h-5a7 7 0 0 1-14 0H26a7 7 0 0 1-14 0H7v-8l4-3Zm8-2h27l-3-9c-.4-1-1-2-2-2H23c-1 0-2 1-2 2l-2 9Zm0 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0Zm25 0a3 3 0 1 0 6 0 3 3 0 0 0-6 0Z"/></svg>'}function vehicleRow(v){const photos=v.photos?.length?v.photos:v.photo_url?[{url:v.photo_url,is_cover:true,crop_position:v.photo_position||'50% 50%'}]:[];return '<article class="vehicle-card" data-open-vehicle="'+v.id+'" tabindex="0" role="button" aria-label="Abrir veículo '+esc(v.plate)+'">'+(photos.length?cardPhotoGallery(photos,'Foto do veículo',false,v.photo_count||photos.length):'<div class="vehicle-placeholder">'+carIcon()+'</div>')+'<div class="vehicle-card-copy"><h3>'+esc(v.plate)+'</h3><p>'+esc([v.make,v.model,v.color].filter(Boolean).join(' · ')||'Sem marca, modelo ou cor informados')+'</p></div></article>'}
function searchBox(placeholder){return '<div class="search-control search-control-with-add"><button class="button floating-add-trigger" type="button" data-add-menu-toggle aria-label="Adicionar cadastro" title="Adicionar cadastro">'+uiIcon('add')+'</button><div class="floating-add-menu" data-add-menu hidden><button type="button" data-add="person">'+uiIcon('user')+'<span>Adicionar indivíduo</span></button><button type="button" data-add="vehicle">'+uiIcon('car')+'<span>Adicionar veículo</span></button></div><input class="search" id="search" type="search" placeholder="'+placeholder+'" value="'+esc(state.searchInput)+'" autocomplete="off" aria-label="Pesquisar cadastro"><button class="button search-button" id="searchButton" type="button" aria-label="Pesquisar" title="Pesquisar">'+uiIcon('search')+'</button></div><p class="search-hint" id="searchHint" role="status" aria-live="polite">'+(state.searchLoading?'Buscando…':state.searchInput&&!isUsefulSearch(state.searchInput)?'Digite ao menos 3 caracteres úteis.':'')+'</p>'}
function alphabetBar(){return '<nav class="alphabet-filter" aria-label="Filtrar indivíduos por letra"><button class="'+(state.letter==='all'?'active':'')+'" data-letter="all">Todos</button>'+Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ').map(letter=>'<button class="'+(state.letter===letter?'active':'')+'" data-letter="'+letter+'">'+letter+'</button>').join('')+'</nav>'}
function pageSizeControl(pageSize){const sizes=[30,50];return '<label class="page-size-control"><span>Por página</span><select class="page-select" id="pageSize" aria-label="Cadastros por página">'+sizes.map(size=>'<option value="'+size+'" '+(pageSize===size?'selected':'')+'>'+size+'</option>').join('')+'</select></label>'}
function paginationMarkup(total,page,pageSize){const pages=Math.max(1,Math.ceil(total/pageSize));return '<div class="pagination-controls"><div class="pagination"><button class="button secondary small pagination-arrow" data-list-page="'+(page-1)+'" aria-label="Página anterior" title="Página anterior" '+(page===0?'disabled':'')+'>'+uiIcon('back')+'</button><label class="page-jump-control"><span>Página</span><select class="page-select" id="pageJump" aria-label="Ir para página">'+Array.from({length:pages},(_,index)=>'<option value="'+(index+1)+'" '+(page===index?'selected':'')+'>'+(index+1)+'</option>').join('')+'</select><span>de '+pages+'</span></label><button class="button secondary small pagination-arrow" data-list-page="'+(page+1)+'" aria-label="Próxima página" title="Próxima página" '+(page>=pages-1?'disabled':'')+'>'+uiIcon('arrow')+'</button></div></div>'}
async function loadRecordCovers(entity,records){
  if(!records.length)return;
  if(!navigator.onLine){
    const refs=await readCardPhotoRefs(entity,records),paths=[];
    for(const record of records){
      const saved=refs.get(String(record.id))||[];
      const source=saved.length?saved:(record.photo_path?[{photo_path:record.photo_path,is_cover:true,crop_position:record.photo_position||'50% 50%'}]:[]);
      record.photos=normalizeRecordPhotos(source,record.photo_path);
      const cover=record.photos.find(photo=>photo.is_cover)||record.photos[0];
      if(cover?.photo_path)paths.push(String(cover.photo_path));
    }
    const urls=await galleryPhotoUrls(paths);
    for(const record of records){
      const cover=(record.photos||[]).find(photo=>photo.is_cover)||(record.photos||[])[0];
      const path=cover?.photo_path||'';
      record.photo_cache_path=path;
      record.photo_url=path?urls.get(String(path))||'':'';
      record.photo_position=cover?.crop_position||record.photo_position||'50% 50%';
    }
    return;
  }
  const {data,error}=await state.client.from('record_photos').select('entity_id,photo_path,crop_position,is_cover,created_at').eq('entity',entity).in('entity_id',records.map(record=>record.id)).order('created_at',{ascending:true});
  if(error)throw error;
  const byRecord=new Map(records.map(record=>[String(record.id),[]]));
  for(const photo of data||[])byRecord.get(String(photo.entity_id))?.push(photo);
  const candidates=new Map();
  for(const record of records){
    const photos=byRecord.get(String(record.id))||[];
    const primary=String(record.photo_path||'').trim();
    const marked=photos.find(photo=>photo.is_cover);
    const ordered=[primary&&photos.find(photo=>String(photo.photo_path||'').trim()===primary),marked,...photos,primary?{photo_path:primary,crop_position:record.photo_position}:null].filter(Boolean);
    const unique=[],seen=new Set();
    for(const photo of ordered){const path=String(photo.photo_path||'').trim();if(path&&!seen.has(path)){seen.add(path);unique.push(photo)}}
    candidates.set(String(record.id),unique);
  }
  const urls=await galleryPhotoUrls([...new Set([...candidates.values()].flat().map(photo=>String(photo.photo_path)))]);
  for(const record of records){
    const choices=candidates.get(String(record.id))||[];
    const photo=choices.find(item=>urls.get(String(item.photo_path)))||choices[0]||null;
    const path=photo?.photo_path||'';
    record.photo_cache_path=path;
    record.photo_url=path?urls.get(String(path))||'':'';
    record.photo_position=photo?.crop_position||record.photo_position||'50% 50%';
  }
}
async function hydrateCardGalleries(entity,records){
  if(!records.length)return;
  const people=entity==='people',selector=people?'[data-open-person]':'[data-open-vehicle]',render=people?personCard:vehicleRow,key=people?'openPerson':'openVehicle',byId=new Map(records.map(record=>[String(record.id),record]));
  const queue=[];
  let draining=false,observer=null,drainTimer=0;
  const processBatch=async(cards)=>{
    const pending=cards.filter(card=>card.isConnected&&card.dataset.galleryLoaded!=='true'&&card.dataset.galleryLoading!=='true');
    if(!pending.length)return;
    for(const card of pending)card.dataset.galleryLoading='true';
    const selected=pending.map(card=>byId.get(card.dataset[key])).filter(Boolean);
    const renderCards=(selectedRecords,complete)=>{
      for(const record of selectedRecords){
        const current=[...document.querySelectorAll(selector)].find(card=>card.dataset[key]===String(record.id));
        if(!current)continue;
        const template=document.createElement('template');template.innerHTML=render(record);
        const replacement=template.content.firstElementChild;
        if(!replacement)continue;
        const cover=replacement.querySelector('.card-photo-cover img');
        if(cover){cover.loading='eager';cover.fetchPriority='high'}
        if(complete){replacement.dataset.galleryLoaded='true';delete replacement.dataset.galleryLoading}
        else{replacement.dataset.galleryLoading='true'}
        current.replaceWith(replacement)
      }
    };
    try{
      // No máximo três cadastros por lote: evita rajadas de consultas e decodificação de imagens.
      const coverPromise=Promise.all(selected.map(async record=>{
        const path=String(record.photo_path||'').trim();
        if(!path)return;
        try{
          const cached=await resolveCachedCardPhoto(path,'');
          if(cached)record.photos=[{photo_path:path,url:cached,is_cover:true,crop_position:record.photo_position||'50% 20%'}];
        }catch{}
      }));
      const galleryPromise=galleryPhotosForRecords(entity,selected,{coverOnly:true});
      await coverPromise;
      renderCards(selected,false);
      await galleryPromise;
      renderCards(selected,true);
    }catch(error){
      for(const card of document.querySelectorAll(selector))if(byId.has(card.dataset[key]))delete card.dataset.galleryLoading;
      console.warn('Não foi possível carregar as galerias visíveis.',error)
    }
  };
  const drain=async()=>{
    if(draining)return;
    draining=true;
    try{
      while(queue.length){
        const batch=queue.splice(0,3);
        await processBatch(batch);
      }
    }finally{
      draining=false;
      if(queue.length) scheduleDrain();
      else if(observer&&![...document.querySelectorAll(selector)].some(card=>byId.has(card.dataset[key])&&card.dataset.galleryLoaded!=='true'))observer.disconnect();
    }
  };
  const scheduleDrain=()=>{
    if(drainTimer)return;
    drainTimer=window.setTimeout(()=>{drainTimer=0;void drain()},40);
  };
  const cards=[...document.querySelectorAll(selector)].filter(card=>byId.has(card.dataset[key])&&card.dataset.galleryLoaded!=='true'&&card.dataset.galleryLoading!=='true');
  if(!cards.length)return;
  if(!('IntersectionObserver'in window)){
    for(let index=0;index<cards.length;index+=3)await processBatch(cards.slice(index,index+3));
    return;
  }
  observer=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){
      observer.unobserve(entry.target);
      if(entry.target.isConnected&&entry.target.dataset.galleryLoaded!=='true')queue.push(entry.target);
    }
    if(queue.length)scheduleDrain();
  },{rootMargin:'180px 0px',threshold:0.01});
  for(const card of cards)observer.observe(card);
}
async function hydrateWarrantCardBadges(records){
  if(!records.length)return;
  try{
    const counts=await loadWarrantBadgeCounts(records.map(person=>person.id));
    for(const person of records){
      person.warrant_alert_count=counts[person.id]||0;
      if(!person.warrant_alert_count)continue;
      const card=[...document.querySelectorAll('[data-open-person]')].find(item=>item.dataset.openPerson===String(person.id));
      if(card&&!card.querySelector('.warrant-card-alert'))card.insertAdjacentHTML('afterbegin','<span class="warrant-card-alert">Aviso de mandado de prisão · confira na fonte oficial</span>')
    }
  }catch(error){console.warn('Não foi possível carregar os avisos de mandado.',error)}
}
function exportDate(value){if(!value)return '';const date=new Date(value);return Number.isNaN(date.getTime())?String(value):date.toLocaleString('pt-BR')}
function exportBirthday(value){if(!value)return '';const match=String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);return match?match[3]+'/'+match[2]+'/'+match[1]:String(value)}
let exportInProgress=false;
function setExportProgress(button,text,percent=null){
 if(button?.isConnected)button.textContent=text;
 const label=document.querySelector('[data-export-progress-label]');if(label)label.textContent=text;
 const bar=document.querySelector('[data-export-progress-bar]'),value=document.querySelector('[data-export-progress-value]');
 if(bar){
  const numeric=percent===null||percent===undefined?null:(Number.isFinite(Number(percent))?Math.max(0,Math.min(100,Number(percent))):null);
  bar.style.width=numeric===null?'28%':numeric+'%';
  bar.classList.toggle('is-indeterminate',numeric===null);
  if(numeric===null)bar.removeAttribute('aria-valuenow');else bar.setAttribute('aria-valuenow',String(Math.round(numeric)));
  if(value)value.textContent=numeric===null?'Em andamento':Math.round(numeric)+'%';
 }
}
function showExportProgress(){
 document.querySelector('[data-export-progress]')?.remove();
 const notice=document.createElement('section');notice.className='export-download-notice export-progress-notice';notice.dataset.exportProgress='';notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
 notice.innerHTML='<strong>Preparando planilha</strong><span data-export-progress-label>Carregando cadastros…</span><div class="export-progress-track"><div class="export-progress-fill is-indeterminate" data-export-progress-bar role="progressbar" aria-label="Progresso da exportação" aria-valuemin="0" aria-valuemax="100"></div></div><small class="export-progress-value" data-export-progress-value>Em andamento</small>';
 document.body.append(notice)
}
function showExportDownload(blob,fileName,summary){
 document.querySelector('[data-export-progress]')?.remove();
 document.querySelector('[data-export-ready]')?.remove();
 const url=URL.createObjectURL(blob),notice=document.createElement('section');notice.className='export-download-notice';notice.dataset.exportReady='';notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
 notice.innerHTML='<strong>Planilha pronta para baixar</strong><span>'+esc(summary)+'</span><div class="export-download-actions"><button class="button" type="button" data-save-export>⇩ Baixar planilha</button><button class="button secondary" type="button" data-dismiss-export aria-label="Fechar aviso">Fechar</button></div>';
 const release=()=>{notice.remove();URL.revokeObjectURL(url)};
 notice.querySelector('[data-dismiss-export]').addEventListener('click',release);
 notice.querySelector('[data-save-export]').addEventListener('click',async event=>{
  const saveButton=event.currentTarget;saveButton.disabled=true;
  try{
   if(typeof window.showSaveFilePicker==='function'){
    let handle;
    try{handle=await window.showSaveFilePicker({suggestedName:fileName,types:[{description:'Planilha Excel',accept:{'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['.xlsx']}}]})}
    catch(error){if(error?.name==='AbortError'){saveButton.disabled=false;return}throw error}
    const writable=await handle.createWritable();try{await writable.write(blob);await writable.close()}catch(error){await writable.abort?.();throw error}
   }else{
    const link=document.createElement('a');link.href=url;link.download=fileName;link.rel='noopener';link.style.position='fixed';link.style.left='-10000px';document.body.append(link);link.click();link.remove()
   }
   toast('Download iniciado sem sair do aplicativo.');
   if(typeof window.showSaveFilePicker==='function')release();else setTimeout(release,60000)
  }catch(error){saveButton.disabled=false;toast('Não foi possível iniciar o download: '+msg(error))}
 });
 document.body.append(notice)
}
async function exportPhotoSources(entity,records){
 const ids=records.map(record=>record.id),byId=new Map(ids.map(id=>[String(id),[]])),pageSize=500;
 const readPages=async(makeQuery,add)=>{
  let offset=0;
  while(true){const {data,error}=await makeQuery().range(offset,offset+pageSize-1);if(error)throw error;const page=data||[];for(const photo of page)add(photo);if(page.length<pageSize)break;offset+=page.length}
 };
 const batches=[];for(let offset=0;offset<ids.length;offset+=100)batches.push(ids.slice(offset,offset+100));
 let batchIndex=0;
 await Promise.all(Array.from({length:Math.min(4,batches.length)},async()=>{
  while(batchIndex<batches.length){
   const batch=batches[batchIndex++];
   await readPages(()=>state.client.from('record_photos').select('entity_id,photo_path,is_cover,crop_position,created_at').eq('entity',entity).in('entity_id',batch).order('created_at',{ascending:true}),(photo)=>byId.get(String(photo.entity_id))?.push(photo));
   const legacyTable=entity==='people'?'person_photos':'vehicle_photos',foreignKey=entity==='people'?'person_id':'vehicle_id';let legacyLoaded=false,lastError=null;
   for(const [columns,sort] of [['photo_path,created_at,sort_order',['sort_order','created_at']],['photo_path,created_at',['created_at']],['photo_path',[]]]){
    const collected=[];
    try{
     await readPages(()=>{let query=state.client.from(legacyTable).select(columns).in(foreignKey,batch);for(const column of sort)query=query.order(column,{ascending:true});return query},photo=>collected.push(photo));
     for(const photo of collected)byId.get(String(photo[foreignKey]))?.push(photo);
     legacyLoaded=true;break
    }catch(error){lastError=error;if(/permission denied|not allowed|row-level security|rls/i.test(error?.message||''))throw error}
   }
   if(!legacyLoaded&&lastError&&!/does not exist|schema cache|could not find the table|pgrst205|42p01/i.test((lastError.code||'')+' '+(lastError.message||'')))throw lastError;
  }
 }));
 const photosByRecord=new Map(),uniquePaths=new Set();
 for(const record of records){
  const sources=[...(byId.get(String(record.id))||[])];if(record.photo_path)sources.push({photo_path:record.photo_path,is_cover:true,crop_position:record.photo_position||''});
  const photos=normalizeRecordPhotos(sources,record.photo_path);
  photosByRecord.set(String(record.id),photos);for(const photo of photos)uniquePaths.add(String(photo.photo_path))
 }
 // A exportação precisa apenas dos caminhos das fotos. Não baixa imagens nem cria URLs de visualização.
 return{photosByRecord,paths:[...uniquePaths]}
}
async function exportPhotoLinks(paths,expiresIn=604800){
 const unique=[...new Set((paths||[]).filter(Boolean).map(String))],links=new Map(),privatePaths=[];
 for(const path of unique){
  const driveId=drivePhotoId(path);if(driveId){links.set(path,'https://drive.google.com/uc?export=view&id='+encodeURIComponent(driveId));continue}
  const external=externalPhotoUrl(path);if(external){links.set(path,external);continue}
  privatePaths.push(path)
 }
 const batches=[];for(let offset=0;offset<privatePaths.length;offset+=100)batches.push(privatePaths.slice(offset,offset+100));
 let batchIndex=0;
 await Promise.all(Array.from({length:Math.min(4,batches.length)},async()=>{
  while(batchIndex<batches.length){
   const batch=batches[batchIndex++];
   const {data,error}=await state.client.storage.from('people-photos').createSignedUrls(batch,expiresIn);
   if(!error&&Array.isArray(data)){data.forEach((item,index)=>{const url=item?.signedUrl||item?.signedURL,path=String(item?.path||batch[index]||'');if(url&&path)links.set(path,url)});continue}
   await Promise.all(batch.map(async path=>{try{const result=await state.client.storage.from('people-photos').createSignedUrl(path,expiresIn);const url=result.data?.signedUrl||result.data?.signedURL;if(!result.error&&url)links.set(path,url)}catch{}}))
  }
 }));
 return links
}
async function exportRecords(entity,button){
 if(!state.activeCityId){toast('Selecione uma cidade antes de exportar.');return}
 const isPeople=entity==='people',cityId=state.activeCityId,cityName=state.cities.find(city=>city.id===cityId)?.name||'cidade';
 const fields=isPeople?'id,full_name,cpf_digits,rg,registration,alias,birthday,address_primary,address_secondary,additional_addresses,notes,occurrence_notes,occurrence_reference,characteristics,photo_path,created_at,updated_at':'id,plate,make,model,color,notes,photo_path,created_at,updated_at';
 const safeCity=cityName.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-|-$/g,'').toLowerCase()||'cidade';
 const downloadName=(isPeople?'individuos':'veiculos')+'-'+safeCity+'-'+new Date().toISOString().slice(0,10)+'.xlsx';
 const pageSize=1000,rows=[];let offset=0,oldText=button?.textContent;
 if(exportInProgress){toast('Já existe uma exportação em andamento. Aguarde a conclusão.');return}
 exportInProgress=true;showExportProgress();
 if(button){button.disabled=true;setExportProgress(button,'Carregando cadastros…',null)}
 try{
  while(true){
   const query=state.client.from(entity).select(fields).eq('city_id',cityId).is('archived_at',null).order(isPeople?'full_name':'plate').order('id').range(offset,offset+pageSize-1);
   const {data,error}=await query;if(error)throw error;
   const page=data||[];rows.push(...page);if(page.length<pageSize)break;offset+=pageSize
  }
  if(!rows.length){toast('Não há cadastros ativos para exportar nesta cidade.');return}
  setExportProgress(button,'Identificando fotos e preparando links…',null);
  const {photosByRecord,paths=[]}=await exportPhotoSources(entity,rows);
  const module=await import('exceljs'),Workbook=module.Workbook||module.default?.Workbook;if(!Workbook)throw new Error('O gerador de planilhas não ficou disponível.');
  const workbook=new Workbook();workbook.creator='Cadastro Criminal';workbook.subject='Exportação de cadastros por cidade';workbook.created=new Date();workbook.modified=new Date();
  workbook.views=[{x:0,y:0,width:18000,height:9000,firstSheet:0,activeTab:0}];
  const peopleColumns=['Foto de capa','Nome completo','CPF','RG','Registro CNH','Apelido','Nascimento','Endereço principal','Endereço secundário','Outros endereços','Anotações','Crimes','Referência da ocorrência','Características','Criado em','Atualizado em'];
  const vehicleColumns=['Foto de capa','Placa','Marca','Modelo','Cor','Anotações','Criado em','Atualizado em'];
  const columns=isPeople?peopleColumns:vehicleColumns;
  const title=isPeople?'CADASTRO DE INDIVÍDUOS':'CADASTRO DE VEÍCULOS';
  const photoList=record=>{const seen=new Set();return(photosByRecord.get(String(record.id))||[]).filter(photo=>{const path=String(photo.photo_path||'');if(!path||seen.has(path))return false;seen.add(path);return true})};
  const photos=rows.flatMap(record=>photoList(record).map((photo,index)=>({record,photo,index}))),uniquePhotoPaths=[...new Set(photos.map(entry=>String(entry.photo.photo_path)).filter(Boolean))];
  setExportProgress(button,'Gerando links das fotos…',12);
  const photoLinks=await exportPhotoLinks(uniquePhotoPaths);
  const availablePhotos=new Map(rows.map(record=>[String(record.id),photoList(record)]));
  const maxAdditional=Math.max(0,...[...availablePhotos.values()].map(value=>Math.max(0,value.length-1)));
  const photoHeaders=Array.from({length:maxAdditional},(_,index)=>'Link da foto adicional '+(index+2));
  const allHeaders=[...columns,...photoHeaders];
  const sheet=workbook.addWorksheet(isPeople?'Indivíduos':'Veículos',{properties:{tabColor:{argb:'FF50595E'},defaultRowHeight:30},views:[{state:'frozen',ySplit:4,xSplit:1,topLeftCell:'B5',activeCell:'B5',showGridLines:false}],pageSetup:{orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,paperSize:9}});
  const applyHeading=(headers,info)=>{
   sheet.mergeCells(1,1,1,headers.length);sheet.getCell(1,1).value=title;sheet.getCell(1,1).font={name:'Aptos Display',size:18,bold:true,color:{argb:'FFFFFFFF'}};sheet.getCell(1,1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF303A3F'}};sheet.getCell(1,1).alignment={vertical:'middle'};sheet.getRow(1).height=36;
   sheet.mergeCells(2,1,2,headers.length);sheet.getCell(2,1).value=info;sheet.getCell(2,1).font={name:'Aptos',size:10,color:{argb:'FF4B555A'}};sheet.getCell(2,1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF0F3F4'}};sheet.getRow(2).height=24;
   sheet.mergeCells(3,1,3,headers.length);sheet.getCell(3,1).value='As fotos são disponibilizadas por links clicáveis. Links do Google Drive exigem permissão de acesso; links privados do sistema expiram em 7 dias. Dados limitados à cidade selecionada.';sheet.getCell(3,1).font={name:'Aptos',size:9,italic:true,color:{argb:'FF687378'}};sheet.getRow(3).height=30;
   const heading=sheet.getRow(4);heading.values=headers;heading.height=30;heading.eachCell(cell=>{cell.font={name:'Aptos',size:10,bold:true,color:{argb:'FFFFFFFF'}};cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF50595E'}};cell.alignment={vertical:'middle',horizontal:'left',wrapText:true};cell.border={bottom:{style:'medium',color:{argb:'FF21865A'}}}});
  };
  const created=new Date().toLocaleString('pt-BR'),info='Cidade: '+cityName+'  •  Registros: '+rows.length.toLocaleString('pt-BR')+'  •  Exportado em: '+created;
  applyHeading(allHeaders,info);
  const recordWidths=isPeople?[22,30,19,20,18,22,16,36,36,36,48,36,28,36,22,22]:[22,16,24,30,20,50,22,22];
  sheet.columns=allHeaders.map((header,index)=>({header,key:'c'+index,width:index<recordWidths.length?(recordWidths[index]||20):26,style:{font:{name:'Aptos',size:10,color:{argb:'FF1D2529'}},alignment:{vertical:'middle',wrapText:true}}}));
  sheet.getColumn(1).numFmt='@';
  setExportProgress(button,'Montando linhas da planilha…',30);
  let linkedPhotoCount=0,missingPhotoCount=0;
  const setPhotoLink=(cell,path)=>{
   const url=photoLinks.get(String(path||''));if(!url){cell.value=path?'Link indisponível':'Sem foto';missingPhotoCount+=path?1:0;return}
   cell.value={text:'Abrir foto',hyperlink:url,tooltip:'Abrir foto original. Acesso sujeito às permissões do arquivo.'};
   cell.font={name:'Aptos',size:10,color:{argb:'FF0563C1'},underline:true};
   linkedPhotoCount++;
  };
  for(let index=0;index<rows.length;index++){
   const record=rows[index],recordPhotos=availablePhotos.get(String(record.id))||[],cover=recordPhotos[0]||null,base=isPeople?[
    '',record.full_name,formatCpf(record.cpf_digits),record.rg,record.registration,record.alias,exportBirthday(record.birthday),record.address_primary,record.address_secondary,Array.isArray(record.additional_addresses)?record.additional_addresses.join(' | '):record.additional_addresses,record.notes,record.occurrence_notes,record.occurrence_reference,record.characteristics,exportDate(record.created_at),exportDate(record.updated_at)
   ]:['',record.plate,record.make,record.model,record.color,record.notes,exportDate(record.created_at),exportDate(record.updated_at)];
   const row=sheet.addRow([...base,...Array(maxAdditional).fill('')]);
   if(isPeople){row.getCell(3).numFmt='@';row.getCell(4).numFmt='@'}else row.getCell(2).numFmt='@';
   setPhotoLink(row.getCell(1),cover?.photo_path);
   recordPhotos.slice(1).forEach((photo,photoIndex)=>setPhotoLink(row.getCell(columns.length+photoIndex+1),photo.photo_path));
   if(index%25===0||index===rows.length-1)setExportProgress(button,'Montando linhas da planilha '+(index+1).toLocaleString('pt-BR')+' / '+rows.length.toLocaleString('pt-BR')+'…',30+Math.round((index+1)/rows.length*60));
  }
  sheet.autoFilter='A4:'+sheet.getColumn(allHeaders.length).letter+Math.max(4,sheet.rowCount);
  sheet.getCell(1,1).note='Exportação gerada pelo Cadastro Criminal. Clique em “Abrir foto” para acessar a imagem original. Links privados do sistema têm validade de 7 dias; links do Google Drive seguem as permissões do arquivo.';
  setExportProgress(button,'Gerando arquivo Excel…',92);
  const buffer=await workbook.xlsx.writeBuffer({zip:{compression:'STORE',streamFiles:true}}),blob=new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  showExportDownload(blob,downloadName,rows.length.toLocaleString('pt-BR')+' cadastro(s) · '+linkedPhotoCount.toLocaleString('pt-BR')+' link(s) de foto · '+missingPhotoCount.toLocaleString('pt-BR')+' foto(s) sem link disponível');
  toast('Planilha pronta. Toque em “Baixar planilha” para salvar sem sair do aplicativo.');
 }catch(error){toast('Não foi possível concluir a exportação completa: '+msg(error))}
 finally{exportInProgress=false;document.querySelector('[data-export-progress]')?.remove();if(button?.isConnected){button.disabled=false;button.textContent=oldText||'⇩ Exportar planilha'}}
}
let recordsPhotoRenderToken=0,recordPhotoLoadSequence=0;
const pendingRecordPhotoLoads={people:new Map(),vehicles:new Map()};
let recordPhotoLoadTimer=null,recordPhotoLoadRunning=false;
function getPhotoBatchSize(){
 const connection=navigator.connection||navigator.mozConnection||navigator.webkitConnection,type=String(connection?.effectiveType||'');
 if(connection?.saveData||type==='slow-2g'||type==='2g')return 1;
 if(type==='3g')return 3;
 return 6
}
function scheduleRecordPhotoDrain(){
 if(recordPhotoLoadTimer!==null||recordPhotoLoadRunning||!navigator.onLine)return;
 const connection=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
 recordPhotoLoadTimer=setTimeout(async()=>{
  recordPhotoLoadTimer=null;if(recordPhotoLoadRunning||!navigator.onLine)return;
  recordPhotoLoadRunning=true;
  try{
   while(navigator.onLine&&Object.values(pendingRecordPhotoLoads).some(queue=>queue.size)){
    const candidates=[];
    for(const entity of ['people','vehicles'])for(const [id,item] of pendingRecordPhotoLoads[entity]){
     if(item.token!==recordsPhotoRenderToken){pendingRecordPhotoLoads[entity].delete(id);continue}
     candidates.push({entity,id,...item})
    }
    if(!candidates.length)break;
    candidates.sort((a,b)=>b.priority-a.priority||a.sequence-b.sequence);
    const first=candidates[0],batch=candidates.filter(item=>item.entity===first.entity&&item.loadBatch===first.loadBatch&&item.token===first.token).slice(0,getPhotoBatchSize());
    batch.forEach(item=>pendingRecordPhotoLoads[item.entity].delete(item.id));
    await first.loadBatch(first.entity,batch.map(item=>item.record));
    const currentConnection=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
    if(currentConnection?.saveData||['slow-2g','2g','3g'].includes(String(currentConnection?.effectiveType||'')))await new Promise(resolve=>setTimeout(resolve,90));
   }
  }finally{recordPhotoLoadRunning=false;if(Object.values(pendingRecordPhotoLoads).some(queue=>queue.size))scheduleRecordPhotoDrain()}
 },25)
}
function enqueueRecordPhotoLoad(entity,record,loadBatch,priority=1,token=recordsPhotoRenderToken){
 if(!pendingRecordPhotoLoads[entity]||!record?.id||(navigator.onLine&&record.photosLoaded===true)||token!==recordsPhotoRenderToken)return;
 const key=String(record.id),queue=pendingRecordPhotoLoads[entity],existing=queue.get(key);
 if(existing){if(priority>existing.priority)existing.priority=priority}
 else queue.set(key,{record,loadBatch,priority,token,sequence:++recordPhotoLoadSequence});
 scheduleRecordPhotoDrain()
}
window.addEventListener('online',()=>{scheduleRecordPhotoDrain();void refreshOfflineNetworkStatus();scheduleCityPhotoPrefetch();scheduleCityOfflineSnapshotSync();updateOfflineDataReadiness()});
 const photoNetworkConnection=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
 photoNetworkConnection?.addEventListener?.('change',()=>{updatePhotoOfflineReadiness();updateOfflineDataReadiness();if(navigator.onLine)scheduleCityOfflineSnapshotSync();if(isWifiForPhotoPrefetch())scheduleCityPhotoPrefetch();else if(cityPhotoPrefetchTimer!==null){clearTimeout(cityPhotoPrefetchTimer);cityPhotoPrefetchTimer=null}});
 window.addEventListener('focus',()=>{if(navigator.onLine){scheduleCityOfflineSnapshotSync();scheduleCityPhotoPrefetch();updateOfflineDataReadiness()}});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&navigator.onLine){scheduleCityOfflineSnapshotSync();scheduleCityPhotoPrefetch();updateOfflineDataReadiness()}});
async function renderRecordsNative(){
 const photoRenderToken=++recordsPhotoRenderToken;Object.values(pendingRecordPhotoLoads).forEach(queue=>queue.clear());
 const people=state.page==='people',entity=people?'people':'vehicles',root=$('#mainContent');
 const source=(people?state.people:state.vehicles).slice();
 const cmp=new Intl.Collator('pt-BR',{sensitivity:'base',numeric:true});
 // A RPC já entrega os resultados pesquisados por prioridade: nome, apelido, demais campos e vínculos.
 // Não reordenar alfabeticamente uma pesquisa, pois isso colocaria pessoas vinculadas antes do nome correspondente.
 if(!isUsefulSearch(state.query))source.sort((a,b)=>cmp.compare(people?a.full_name||'':a.plate||'',people?b.full_name||'':b.plate||''));
 let filtered=source;
 if(people&&state.letter!=='all'&&!state.serverPaged)filtered=source.filter(record=>foldName(record.full_name).startsWith(state.letter));
 const total=state.serverPaged?state.listTotal:filtered.length;
 const pages=Math.max(1,Math.ceil(total/state.listPageSize));
 state.listPage=Math.min(state.listPage,pages-1);
 const start=state.listPage*state.listPageSize;
 const visible=state.serverPaged?source:filtered.slice(start,start+state.listPageSize);
 const relatedRecords=isUsefulSearch(state.query)?(people?state.vehicles.slice(0,8):state.people.slice(0,8)):[];
 // Renderiza os resultados primeiro. A galeria é carregada em segundo plano após a montagem dos cards.
 const [{createRoot},{default:React},{default:RecordsList}]=await Promise.all([import('react-dom/client'),import('react'),import('./react/RecordsList.jsx')]);
 // Reutiliza a raiz React da listagem. Desmontá-la a cada atualização recriava
 // o input de pesquisa e fazia o teclado mobile perder o foco.
 if(people){
  if(vehicleReactRoot){vehicleReactRoot.unmount();vehicleReactRoot=null}
  if(!peopleReactRoot)peopleReactRoot=createRoot(root);
 }else{
  if(peopleReactRoot){peopleReactRoot.unmount();peopleReactRoot=null}
  if(!vehicleReactRoot)vehicleReactRoot=createRoot(root);
 }
 releaseLegacyPageRoot();
 const renderRoot=people?peopleReactRoot:vehicleReactRoot;
 const onSearch=async value=>{
  state.searchInput=String(value||'');
  clearTimeout(state.searchTimer);state.searchTimer=null;
  state.query=state.searchInput.trim();state.listPage=0;state.letter='all';
  const request=++state.searchRequest;
  if(state.query&&!isUsefulSearch(state.query)){
   state.serverPaged=false;state.listTotal=0;state.people=[];state.vehicles=[];
   await renderRecords();return;
  }
  try{await loadRecords(request);if(request===state.searchRequest)await renderRecords()}
  catch(error){if(request===state.searchRequest){toast('Não foi possível concluir a pesquisa: '+msg(error));await renderRecords()}}
 };
 const onPageChange=async nextPage=>{
  const requestedPage=Math.max(0,Number(nextPage)||0);
  if(requestedPage===state.listPage)return;
  state.listPage=requestedPage;
  const request=++state.searchRequest;
  const currentEntity=people?'people':'vehicles';
  // Descarta imediatamente os cards anteriores. A página nova só será exibida
  // depois que a consulta correspondente terminar, sem reaproveitar registros antigos.
  if(people)state.people=[];else state.vehicles=[];
  // Preserva a contagem anterior enquanto a página nova carrega. Zerar o total
  // desmontava a paginação e fazia a renderização limitar a página a zero.
  try{
   await loadRecords(request);
   // A consulta pode ajustar a página solicitada quando o total real mudou.
   // Renderiza a página efetivamente carregada, em vez de manter os cards anteriores.
   if(request!==state.searchRequest||state.page!==currentEntity)return;
   // Não reutilizar estado de galeria de outra página: cada cartão deve hidratar
   // a capa correspondente ao ID retornado pela consulta atual.
   const currentRecords=people?state.people:state.vehicles;
   for(const record of currentRecords){record.photos=[];record.photosLoaded=false;delete record.prefetchCover;}
   await renderRecords();
   document.querySelector('.react-record-results')?.scrollIntoView({block:'start',behavior:'smooth'});
  }catch(error){
   if(request===state.searchRequest){toast(msg(error));await renderRecords()}
  }
 };
 const onPageSizeChange=async size=>{
  state.listPageSize=Math.max(1,Math.min(50,Number(size)||30));state.listPage=0;
  if(state.serverPaged){const request=++state.searchRequest;try{await loadRecords(request)}catch(error){toast(msg(error));return}}
  await renderRecords();
 };
 const onLetterChange=async nextLetter=>{
  state.letter=nextLetter;state.listPage=0;
  if(state.serverPaged){const request=++state.searchRequest;try{await loadRecords(request)}catch(error){toast(msg(error));return}}
  await renderRecords();
 };
 const listProps={
  entity,records:visible,relatedRecords,total,page:state.listPage,pageSize:state.listPageSize,
  query:state.searchInput,letter:state.letter,serverPaged:state.serverPaged,
  onSearchInput:value=>{state.searchInput=String(value??'');clearTimeout(state.searchTimer);state.searchRequest++},
  onSearch,
  onExport:()=>void exportRecords(entity,null),
  canAdd:!isReadOnlyViewer(),
  onAdd:()=>void showForm(people?'person':'vehicle'),
  onOpen:(id,recordEntity)=>openRecordFromUI(recordEntity,id),
  onPageChange,onPageSizeChange,onLetterChange,onLetterPrefetch:prefetchAlphabetPage,
 };
 // Cada card solicita sua foto somente quando se aproxima da área visível.
 // As solicitações são agrupadas em lotes pequenos para reduzir consultas e tráfego.
 // O callback precisa estar definido ANTES de criar os elementos React; depois do
 // createElement, alterar listProps não atualiza as props já entregues ao componente.
 const photoRequest=state.searchRequest,photoPage=state.page;
 const loadPhotoBatch=async(photoEntity,batch)=>{
  try{
   await galleryPhotosForRecords(photoEntity,batch,{coverOnly:true});
   // O original já foi baixado e armazenado, ou a imagem já foi entregue ao card.
   // Tenta gerar a cópia local sem iniciar nova transferência em rede móvel.
   for(const record of batch){
    const cover=record.photos?.find(photo=>photo.is_cover)||record.photos?.[0];
    if(cover?.photo_path&&cover.url)void cacheCityCardThumbnail(cover.photo_path,cover.url);
   }
   if(photoRenderToken!==recordsPhotoRenderToken||photoRequest!==state.searchRequest||state.page!==photoPage)return;
   renderRoot.render(React.createElement(RecordsList,listProps));
  }catch(error){console.warn('Não foi possível carregar as fotos dos cards.',error)}
 };
 listProps.onPhotoVisible=(record,photoEntity,priority=1)=>enqueueRecordPhotoLoad(photoEntity,record,loadPhotoBatch,priority,photoRenderToken);
 listProps.onPhotoLoaded=(record,photoEntity,path,image)=>{if(path&&image&&!legacyCardThumbnailUrls.has(image.currentSrc||image.src))void cacheLoadedCardThumbnail(path,image)};
 // Uma URL assinada pode falhar por expiração ou oscilação de rede. Em vez de
 // deixar o card definitivamente sem foto, invalida somente a URL em memória
 // e solicita uma nova assinatura, sem repetir tentativas ilimitadas.
 listProps.onPhotoRetry=(record,photoEntity,failedUrl)=>{
  const cover=record.photos?.find(photo=>photo.is_cover)||record.photos?.[0];
  const userId=state.session?.user?.id,path=cover?.photo_path;
  if(!userId||!path||!failedUrl||String(failedUrl).startsWith('blob:'))return;
  const key=userId+':'+path;
  if(photoUrls.get(key)===failedUrl){photoUrls.delete(key);photoUrlExpiresAt.delete(key)}
  record.photosLoaded=false;
  enqueueRecordPhotoLoad(photoEntity,record,loadPhotoBatch,3,photoRenderToken);
 };

 renderRoot.render(React.createElement(RecordsList,listProps));
 // No Android WebView, o IntersectionObserver pode não disparar de forma confiável
 // após a substituição dos cards durante a paginação. Solicita explicitamente as
 // capas da página seguinte; a fila mantém lotes pequenos e prioriza os cards visíveis.
 if(state.listPage>0){
  for(const record of visible)listProps.onPhotoVisible(record,entity,2);
 }
 // Não transferir o foco para o container: o campo pode estar em edição.
}
async function renderRecords(){return renderRecordsNative();const people=state.page==='people',source=(people?state.people:state.vehicles).slice();const cmp=new Intl.Collator('pt-BR',{sensitivity:'base',numeric:true});source.sort((a,b)=>cmp.compare(people?a.full_name||'':a.plate||'',people?b.full_name||'':b.plate||''));let filtered=source;if(people&&state.letter!=='all'&&!state.serverPaged)filtered=source.filter(p=>foldName(p.full_name).startsWith(state.letter));const total=state.serverPaged?state.listTotal:filtered.length;const pages=Math.max(1,Math.ceil(total/state.listPageSize));state.listPage=Math.min(state.listPage,pages-1);const start=state.listPage*state.listPageSize,visible=state.serverPaged?source:filtered.slice(start,start+state.listPageSize);const relatedRecords=isUsefulSearch(state.query)?(people?state.vehicles.slice(0,8):state.people.slice(0,8)):[];const related=isUsefulSearch(state.query)?people?'<div class="section-heading"><h2>Veículos relacionados ('+state.vehicles.length+')</h2></div><div class="cards vehicle-cards">'+(relatedRecords.length?relatedRecords.map(vehicleRow).join(''):'<div class="empty">Nenhum veículo encontrado para esta pesquisa.</div>')+'</div>':'<div class="section-heading"><h2>Pessoas encontradas ('+state.people.length+')</h2></div><div class="cards individual-cards">'+(relatedRecords.length?relatedRecords.map(personCard).join(''):'<div class="empty">Nenhuma pessoa encontrada.</div>')+'</div>':'';const subtitle=people?'Localize registros por nome, CPF, RG ou endereço. Utilize a pesquisa para refinar os resultados.':'Localize veículos por placa, modelo, pessoa ou endereço. Refine a pesquisa para encontrar o registro desejado.';const records='<div class="cards '+(people?'individual-cards':'vehicle-cards')+'">'+(visible.length?visible.map(people?personCard:vehicleRow).join(''):'<div class="empty">'+(state.query.length>0&&!isUsefulSearch(state.query)?'Digite ao menos 3 caracteres úteis.':people?'Nenhum indivíduo encontrado nesta letra.':'Nenhum veículo encontrado.')+'</div>')+'</div>';const searchElement=$('#search'),restoreSearchFocus=!!searchElement&&document.activeElement===searchElement,searchCursor=restoreSearchFocus?{start:searchElement.selectionStart,end:searchElement.selectionEnd,direction:searchElement.selectionDirection}:null;const pageContent='<div class="page-intro"><div><p>'+subtitle+'</p></div><div class="page-actions">'+(!isReadOnlyViewer()?'<button class="button add-record-page-button" type="button" data-add="'+(people?'person':'vehicle')+'">'+uiIcon(people?'user':'car')+' Adicionar '+(people?'indivíduo':'veículo')+'</button>':'')+'<button class="button secondary export-records-button" type="button" data-export-records="'+(people?'people':'vehicles')+'">'+uiIcon('download')+' Exportar planilha</button></div></div>'+searchBox(people?'Buscar indivíduo, endereço, CPF ou placa':'Buscar placa, modelo, pessoa, CPF ou endereço')+(people?'<div class="alphabet-toolbar">'+alphabetBar()+pageSizeControl(state.listPageSize)+'</div>':pageSizeControl(state.listPageSize))+(isUsefulSearch(state.query)?'<h2 class="result-heading">'+(people?'Indivíduos':'Veículos')+' encontrados ('+filtered.length+')</h2>':'')+records+paginationMarkup(total,state.listPage,state.listPageSize)+related+'';if(people)await renderPeopleWorkspace(pageContent,'list');else await renderVehicleWorkspace(pageContent,'list');if(searchCursor){const restored=$('#search');if(restored){restored.focus({preventScroll:true});restored.setSelectionRange(searchCursor.start,searchCursor.end,searchCursor.direction)}}wireSearch();wireCarousels();void Promise.all([hydrateCardGalleries(people?'people':'vehicles',visible),hydrateCardGalleries(people?'vehicles':'people',relatedRecords)]);if(people)void hydrateWarrantCardBadges(visible)}
function foldName(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleUpperCase('pt-BR')}
function formatCpf(cpf){const d=String(cpf||'').replace(/\D/g,'');return d.length===11?d.slice(0,3)+'.'+d.slice(3,6)+'.'+d.slice(6,9)+'-'+d.slice(9):d}
function wireSearch(){const input=$('#search');if(!input)return;const run=async()=>{state.searchInput=input.value;state.query=input.value.trim();state.listPage=0;state.letter='all';const key=state.page+'|'+state.query;if(key===state.lastSearchKey){state.searchLoading=false;return}const request=++state.searchRequest;state.searchLoading=true;const hint=$('#searchHint');if(hint)hint.textContent=state.query&&!isUsefulSearch(state.query)?'Digite ao menos 3 caracteres úteis.':state.query?'Buscando…':'';if(state.query&&!isUsefulSearch(state.query)){state.lastSearchKey=key;state.searchLoading=false;state.serverPaged=false;state.listTotal=0;state.people=[];state.vehicles=[];await renderRecords();return}const searchButton=$('#searchButton');if(searchButton)searchButton.disabled=true;try{await loadRecords(request);if(request!==state.searchRequest)return;state.lastSearchKey=key;await renderRecords()}catch(error){if(request===state.searchRequest){state.searchLoading=false;const status=$('#searchHint');if(status)status.textContent='Não foi possível concluir a pesquisa. Tente novamente.';toast(msg(error))}}finally{if(request===state.searchRequest){state.searchLoading=false;const active=$('#searchButton');if(active)active.disabled=false;const status=$('#searchHint');if(status)status.textContent=state.query&&!isUsefulSearch(state.query)?'Digite ao menos 3 caracteres úteis.':state.query?'Pesquisa concluída.':''}}};input.addEventListener('input',()=>{state.searchInput=input.value;const hint=$('#searchHint');if(hint)hint.textContent=input.value.trim()?(isUsefulSearch(input.value)?'Toque na lupa ou pressione Enter para pesquisar.':'Digite ao menos 3 caracteres úteis.'):'Digite um nome, CPF, RG ou placa e toque na lupa.';if(!input.value.trim()&&(state.query.trim()||state.searchLoading||state.lastSearchKey!==state.page+'|'))void run()});input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();void run()}});state.runVehicleSearch=run}
function photoVisualHashes(bitmap){try{const canvas=document.createElement('canvas');canvas.width=9;canvas.height=8;const context=canvas.getContext('2d',{willReadFrequently:true});if(!context)return{};context.drawImage(bitmap,0,0,9,8);const data=context.getImageData(0,0,9,8).data,luma=[];for(let i=0;i<data.length;i+=4)luma.push(Math.round(data[i]*.299+data[i+1]*.587+data[i+2]*.114));let difference=0n,average=0n;for(let y=0;y<8;y++)for(let x=0;x<8;x++){const index=y*9+x;difference=(difference<<1n)|BigInt(luma[index]>luma[index+1]?1:0)}const mean=luma.reduce((sum,value)=>sum+value,0)/luma.length;for(const value of luma)average=(average<<1n)|BigInt(value>=mean?1:0);return{difference_hash:difference.toString(16).padStart(16,'0'),average_hash:average.toString(16).padStart(16,'0')}}catch{return{}}}
async function decodePdfPhoto(blob){
 if(typeof createImageBitmap==='function'){try{return await createImageBitmap(blob)}catch{}}
 const objectUrl=URL.createObjectURL(blob);
 try{return await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('A imagem não pôde ser decodificada.'));image.src=objectUrl})}
 finally{URL.revokeObjectURL(objectUrl)}
}
async function pdfPhotoData(photo,index){
 if(!photo?.url)throw new Error('Foto indisponível.');
 const response=await fetch(photo.url,{mode:'cors',credentials:'omit'});
 if(!response.ok)throw new Error('Foto indisponível.');
 const sourceBlob=await response.blob();
 if(!sourceBlob.size)throw new Error('Imagem vazia.');
 const bitmap=await decodePdfPhoto(sourceBlob);
 try{
  const width=Number(bitmap.width||bitmap.naturalWidth),height=Number(bitmap.height||bitmap.naturalHeight);
  if(!width||!height)throw new Error('Imagem sem dimensões válidas.');
  const fingerprints=photoVisualHashes(bitmap),ratio=Math.min(1,1600/Math.max(width,height)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(width*ratio));canvas.height=Math.max(1,Math.round(height*ratio));
  const context=canvas.getContext('2d',{alpha:false});if(!context)throw new Error('Canvas indisponível.');
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.88));
  if(!blob?.size)throw new Error('Não foi possível preparar a foto para o PDF.');
  return{bytes:new Uint8Array(await blob.arrayBuffer()),width:canvas.width,height:canvas.height,is_cover:Boolean(photo.is_cover),association_photo:Boolean(photo.association_photo),dedupe_group:photo.dedupe_group||'record',...fingerprints,label:photo.pdf_label||(photo.is_cover?'Foto de capa':'Fotografia '+(index+1))}
 }finally{bitmap.close?.()}
}
async function embedPdfPhotosBestEffort(photos){
 const results=new Array(photos.length),failed=[];
 let nextIndex=0;
 const worker=async()=>{
  while(true){
   const index=nextIndex++;
   if(index>=photos.length)return;
   try{results[index]=await pdfPhotoData(photos[index],index)}
   catch{failed.push(index+1)}
  }
 };
 // Limita a três conversões simultâneas para acelerar sem sobrecarregar a memória do Android.
 await Promise.all(Array.from({length:Math.min(3,photos.length)},()=>worker()));
 return{photos:dedupePhotoSources(results.filter(Boolean)),failed:failed.sort((a,b)=>a-b)}
}
function downloadPdf(blob,filename){const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
function renderPdfPrintPreview(container,pages){
 container.replaceChildren();
 pages.slice(0,1).forEach((page,pageIndex)=>{
  const canvas=document.createElement('canvas');
  canvas.className='pdf-print-page';
  canvas.width=1190;canvas.height=1684;
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label','Prévia completa da folha A4, página '+(pageIndex+1));
  container.append(canvas);
  const context=canvas.getContext('2d',{alpha:false});
  if(!context)return;
  context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.scale(2,2);
  const imageLoads=page.images.map(item=>new Promise(resolve=>{
   const photo=item.photo;
   if(!photo?.bytes){resolve(null);return}
   const url=URL.createObjectURL(new Blob([photo.bytes],{type:'image/jpeg'})),image=new Image();
   image.onload=()=>resolve({image,item,url});
   image.onerror=()=>{URL.revokeObjectURL(url);resolve(null)};
   image.src=url;
  }));
  Promise.all(imageLoads).then(loaded=>{
   for(const result of loaded){if(result)context.drawImage(result.image,result.item.x,842-result.item.y-result.item.height,result.item.width,result.item.height)}
   for(const item of page.texts){
    context.fillStyle='rgb('+item.color.map(value=>Math.round(Math.max(0,Math.min(1,value))*255)).join(',')+')';
    context.font=item.size+'px Arial, Helvetica, sans-serif';context.textBaseline='alphabetic';
    context.fillText(item.text,item.x,842-item.y)
   }
   for(const result of loaded)if(result)URL.revokeObjectURL(result.url)
  })
 })
}
async function sharePdfNative(blob,filename,title,text='Ficha do Cadastro Criminal: '+title){const [{Share},{Filesystem,Directory,Encoding}]=await Promise.all([import('@capacitor/share'),import('@capacitor/filesystem')]);const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';const chunkSize=0x8000;for(let offset=0;offset<bytes.length;offset+=chunkSize){const chunk=bytes.subarray(offset,Math.min(offset+chunkSize,bytes.length));binary+=String.fromCharCode.apply(null,chunk)}const saved=await Filesystem.writeFile({path:'shared-pdfs/'+Date.now()+'/'+filename,data:btoa(binary),directory:Directory.Cache,encoding:Encoding.BASE64,recursive:true});if(!saved?.uri)throw new Error('O Android não retornou o endereço do PDF salvo.');await Share.share({title,text,files:[saved.uri],dialogTitle:'Compartilhar PDF'})}
async function openPdfShareDialog(blob,filename,title,previewPages=[],skippedPhotoCount=0,onProgress=()=>{}){
  onProgress('Abrindo compartilhamento…');
  const file=new File([blob],filename,{type:'application/pdf'});
  try{
    if(Capacitor.isNativePlatform()){
      await sharePdfNative(blob,filename,title,'Ficha do Cadastro Criminal: '+title);
      return;
    }
    if(navigator.share&&navigator.canShare?.({files:[file]})){
      try{await navigator.share({files:[file],title,text:'Ficha do Cadastro Criminal\\n'+title});return}
      catch(error){if(error?.name==='AbortError'||error?.message==='Share canceled')return;console.warn('Compartilhamento do navegador indisponível; baixando o PDF.',error)}
    }
    downloadPdf(blob,filename);
    toast('PDF baixado. Você já pode anexá-lo à conversa.');
  }catch(error){
    if(error?.name==='AbortError'||error?.message==='Share canceled')return;
    console.error('Falha no compartilhamento do PDF:',error);
    if(Capacitor.isNativePlatform())toast('Não foi possível compartilhar o PDF pelo Android: '+msg(error));
    else{downloadPdf(blob,filename);toast('PDF baixado para você enviar.')}
  }
}
function pdfRelationLabel(value){return({driver:'Condutor',owner:'Proprietário',associated:'Associado'})[value]||'Associado'}
function uniquePdfAssociationRecords(links,key){const unique=new Map();for(const link of links||[]){const related=Array.isArray(link[key])?link[key][0]:link[key];if(!related?.id)continue;let item=unique.get(related.id);if(!item){item={...related,pdf_relations:new Set(),pdf_active:false};unique.set(related.id,item)}item.pdf_relations.add(pdfRelationLabel(link.relation));item.pdf_active=item.pdf_active||Boolean(link.active)}return [...unique.values()]}
function pdfAssociationText(records,kind){if(!records.length)return kind==='vehicles'?'Nenhum veículo associado.':'Nenhuma pessoa associada.';return records.map(item=>{const details=kind==='vehicles'?[item.plate,[item.make,item.model].filter(Boolean).join(' ')].filter(Boolean).join(' — '):[item.full_name,item.cpf_digits?formatCpf(item.cpf_digits):'',item.rg?'RG '+item.rg:''].filter(Boolean).join(' — ');const relation=[...item.pdf_relations].join(', '),status=item.pdf_active?'Ativo':'Inativo';return[details||'Cadastro sem identificação',relation,status].filter(Boolean).join(' | ')}).join('\n')}
async function loadPdfAssociations(entity,id){const isPerson=entity==='people',relatedKey=isPerson?'vehicles':'people',select=isPerson?'id,relation,active,created_at,vehicles(id,plate,make,model,color,archived_at,photo_path)':'id,relation,active,created_at,people(id,full_name,cpf_digits,rg,archived_at,photo_path)';const {data,error}=await state.client.from('person_vehicle_links').select(select).eq(isPerson?'person_id':'vehicle_id',id).order('created_at',{ascending:false});if(error)throw error;return uniquePdfAssociationRecords(data,relatedKey)}
async function loadPdfWarrantsForPdf(personId){
  const {data:matches,error}=await state.client.from('arrest_warrant_matches').select('warrant_id').eq('person_id',personId).eq('review_status','confirmed');
  if(error)throw error;const ids=[...new Set((matches||[]).map(row=>row.warrant_id))];if(!ids.length)return[];
  const {data,error:warrantError}=await state.client.from('arrest_warrants').select('id,warrant_number,source_agency,source_reference,status,discharge_reported_date,discharge_reference,discharge_confirmed_date,discharge_confirmed_reference').in('id',ids);
  if(warrantError)throw warrantError;return data||[];
}
function pdfWarrantSummary(warrants){
  if(!warrants?.length)return'Nenhum vínculo de mandado foi confirmado no sistema na data de geração.';
  const statusText={pending:'Status registrado: pendente; confirmar situação na fonte oficial.',discharge_reported:'Baixa informada por operador; aguardando confirmação administrativa.',discharged:'Baixa confirmada no sistema; conferir a situação na fonte oficial.',cancelled:'Registro cancelado no sistema; conferir na fonte oficial.',revoked:'Registro revogado no sistema; conferir na fonte oficial.'};
  return warrants.map(w=>['Mandado '+(w.warrant_number||'—')+' · '+(w.source_agency||'BNMP'),statusText[w.status]||'Status: '+w.status,w.source_reference?'Referência: '+w.source_reference:'',w.status==='discharge_reported'?'Baixa informada em '+(w.discharge_reported_date?new Date(w.discharge_reported_date+'T00:00:00').toLocaleDateString('pt-BR'):'—')+' · '+(w.discharge_reference||''):w.status==='discharged'?'Baixa confirmada em '+(w.discharge_confirmed_date?new Date(w.discharge_confirmed_date+'T00:00:00').toLocaleDateString('pt-BR'):'—')+' · '+(w.discharge_confirmed_reference||''):''].filter(Boolean).join('\n')).join('\n\n')+'\n\nInformação interna. Confirme o status na fonte oficial antes de qualquer providência.';
}
async function generateRecordPdf(entity,id,onProgress=()=>{}){try{onProgress('Consultando cadastro…');const table=entity==='people'?'people':'vehicles';const {data:record,error}=await state.client.from(table).select('*').eq('id',id).single();if(error)throw error;if(!record)throw new Error('Cadastro não encontrado.');onProgress('Localizando fotografias…');const photos=await galleryPhotos(entity,record),pdfPhotos=photos.map(photo=>({...photo,dedupe_group:'record'}));let rows,associated=[];if(entity==='people'){associated=await loadPdfAssociations(entity,id);const personWarrants=await loadPdfWarrantsForPdf(id);const addresses=[record.address_primary,record.address_secondary,...(Array.isArray(record.additional_addresses)?record.additional_addresses:[])].filter(Boolean);rows=[['Nome completo',formatPersonName(record.full_name)],['CPF',record.cpf_digits?formatCpf(record.cpf_digits):''],['RG',record.rg],['Matrícula',record.registration],['Apelido/Vulgo',record.alias],['Nascimento',record.birthday?new Date(record.birthday+'T00:00:00').toLocaleDateString('pt-BR'):''],['Endereços',addresses.join('\n')],['Anotações',record.notes],['Crimes',crimesDisplayText(record.occurrence_notes)],['Referência da ocorrência',record.occurrence_reference],['Características',record.characteristics],['Veículos associados',pdfAssociationText(associated,'vehicles')],['Mandados de prisão',pdfWarrantSummary(personWarrants)],['Criado em',record.created_at?new Date(record.created_at).toLocaleString('pt-BR'):''],['Atualizado em',record.updated_at?new Date(record.updated_at).toLocaleString('pt-BR'):'']]}else{associated=await loadPdfAssociations(entity,id);await galleryPhotosForRecords('people',associated);for(const person of associated){const photo=person.photos?.find(item=>item.is_cover)||person.photos?.[0];if(photo)pdfPhotos.push({...photo,is_cover:false,association_photo:true,dedupe_group:'person:'+person.id,pdf_label:'Foto de '+(formatPersonName(person.full_name)||'pessoa associada')})}rows=[['Placa',record.plate],['Marca',record.make],['Modelo',record.model],['Cor',record.color],['Ano de fabricação',record.fabrication_year],['Ano do modelo',record.model_year],['Anotações',record.notes],['Pessoas associadas',pdfAssociationText(associated,'people')],['Criado em',record.created_at?new Date(record.created_at).toLocaleString('pt-BR'):''],['Atualizado em',record.updated_at?new Date(record.updated_at).toLocaleString('pt-BR'):'']]};onProgress('Preparando fotografias…');const photoResult=await embedPdfPhotosBestEffort(pdfPhotos),embeddedPhotos=photoResult.photos,title=entity==='people'?'Ficha do indivíduo':'Ficha do veículo',recordName=entity==='people'?formatPersonName(record.full_name):record.plate;const sections=[{title:entity==='people'?'Identificação e informações do indivíduo':'Informações do veículo',rows:rows.filter(([,value])=>value!==null&&value!==undefined&&String(value).trim()!=='').map(([label,value])=>({label,value}))}];const {buildRecordPdf}=await import('./pdf.js');const bytes=buildRecordPdf({title,recordName,sections,photos:embeddedPhotos,includePreview:false});const filenameParts=entity==='people'?[formatPersonName(record.full_name),record.cpf_digits?'CPF-'+formatCpf(record.cpf_digits):'']:[record.plate,record.make,record.model];const filename=filenameParts.filter(Boolean).join('-').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'')+'.pdf';const shareDetails=entity==='people'?[formatPersonName(record.full_name),record.cpf_digits?'CPF: '+formatCpf(record.cpf_digits):''].filter(Boolean).join(' · '):[record.plate,record.make,record.model].filter(Boolean).join(' · ');await openPdfShareDialog(new Blob([bytes],{type:'application/pdf'}),filename,title+' — '+shareDetails,bytes.previewPages||[],photoResult.failed.length,onProgress)}catch(error){toast('Não foi possível gerar o PDF: '+msg(error))}}

async function renderPersonRelationships(personId){
  let relations=[];
  if(navigator.onLine){
    const result=await state.client.from('person_relationships').select('id,person_a_id,person_b_id,relationship_type,notes,active,created_by,created_at').eq('active',true).or('person_a_id.eq.'+personId+',person_b_id.eq.'+personId).order('created_at',{ascending:false});
    if(result.error)throw result.error;relations=result.data||[];
    void cacheRecords({userId:state.session.user.id,cityId:state.activeCityId,table:'person_relationships',scope:'detail-relationships:people:'+personId,rows:relations,ttl:30*24*60*60*1000});
  }else relations=await getCachedRecords({userId:state.session.user.id,cityId:state.activeCityId,table:'person_relationships',scope:'detail-relationships:people:'+personId})||[];
  const relatedIds=[...new Set(relations.map(item=>String(item.person_a_id)===String(personId)?item.person_b_id:item.person_a_id))];let people=[];
  if(relatedIds.length){
    if(navigator.onLine){const result=await state.client.from('people').select('id,full_name,cpf_digits,photo_path').in('id',relatedIds);if(result.error)throw result.error;people=result.data||[]}
    else{const cachedPeople=await getCachedRecordPages({userId:state.session.user.id,cityId:state.activeCityId,table:'people'});people=cachedPeople.filter(person=>relatedIds.includes(String(person.id)))}
    await loadRecordCovers('people',people);people.forEach(person=>{person.photo_url=person.photo_url||''});
  }
  const byId=new Map(people.map(person=>[String(person.id),person]));
  const labels={possible_group:'Possível vínculo com grupo · não confirmado',known_association:'Conhecido ou associado',family:'Familiar',other:'Outro vínculo informado'};
  const cards=(relations||[]).map(relation=>{
    const otherId=String(relation.person_a_id)===String(personId)?relation.person_b_id:relation.person_a_id;
    const person=byId.get(String(otherId));
    if(!person)return '';
    const canDeactivate=isAdmin()||String(relation.created_by)===String(state.session?.user?.id);
    return '<div class="person-relationship-row"><button class="person-relationship-card" type="button" data-open-person="'+esc(person.id)+'"><span class="person-relationship-photo">'+(person.photo_url?'<img src="'+esc(person.photo_url)+'" loading="lazy" decoding="async" alt="">':'<span aria-hidden="true">'+uiIcon('user')+'</span>')+'</span><span class="person-relationship-copy"><strong>'+esc(formatPersonName(person.full_name))+'</strong><small>CPF: '+esc(person.cpf_digits?formatCpf(person.cpf_digits):'Não informado')+'</small><small>'+esc(labels[relation.relationship_type]||labels.other)+'</small>'+(relation.notes?'<small class="person-relationship-note">'+esc(relation.notes)+'</small>':'')+'</span><span class="person-relationship-open" aria-hidden="true">›</span></button>'+(canDeactivate?'<button type="button" class="person-relationship-remove" data-person-relationship-deactivate="'+esc(relation.id)+'" aria-label="Desativar vínculo">×</button>':'')+'</div>'
  }).filter(Boolean).join('');
  return '<section class="person-relationships"><div class="section-heading"><h2>Pessoas relacionadas</h2><button class="button small" type="button" data-person-relationship-add="'+esc(personId)+'">'+uiIcon('add')+' Associar pessoa</button></div><p class="person-relationships-disclaimer">Vínculos informados para conferência. Uma associação não comprova participação em grupo criminoso.</p>'+(cards?'<div class="person-relationships-list">'+cards+'</div>':'<div class="empty">Nenhuma pessoa relacionada registrada.</div>')+'</section>'
}
async function showPersonRelationshipForm(personId){
  const dialog=$('#recordDialog');
  if(!dialog)return;
  const {data:source,error}=await state.client.from('people').select('id,full_name').eq('id',personId).single();
  if(error){toast(msg(error));return}
  dialog.__ocrAssistant?.destroy?.();dialog.__ocrAssistant=null;
  dialog.innerHTML='<div class="dialog-inner person-relationship-dialog"><div class="dialog-head"><h2>Associar pessoa cadastrada</h2><button class="close" type="button" data-close aria-label="Fechar">×</button></div><p class="muted">Cadastro de referência: <strong>'+esc(formatPersonName(source.full_name))+'</strong></p><div class="person-relationships-disclaimer">O vínculo é informado pelo operador e não confirma participação em grupo criminoso. Registre somente informações verificáveis e pertinentes.</div><form id="personRelationshipForm" data-source-person="'+esc(personId)+'"><div class="form-grid"><div class="field full"><label for="personRelationshipSearch">Buscar cadastro existente por nome, CPF ou RG</label><div class="person-relationship-search"><input id="personRelationshipSearch" type="search" autocomplete="off" placeholder="Digite pelo menos 2 caracteres"><button class="button search-button" type="button" data-person-relationship-search aria-label="Pesquisar pessoa">'+uiIcon('search')+'</button></div><div id="personRelationshipResults" class="person-relationship-results" role="listbox"></div><input id="personRelationshipTarget" type="hidden"><div id="personRelationshipSelected"></div></div><div class="field full"><label for="personRelationshipType">Tipo de vínculo informado</label><select id="personRelationshipType" name="relationship_type" required><option value="possible_group">Possível vínculo com grupo — não confirmado</option><option value="known_association">Conhecido ou associado</option><option value="family">Familiar</option><option value="other">Outro</option></select></div><div class="field full"><label for="personRelationshipNotes">Observação / fundamento</label><textarea id="personRelationshipNotes" name="notes" rows="3" maxlength="1000" placeholder="Descreva de forma objetiva a informação que motivou o vínculo."></textarea></div></div><div class="dialog-actions"><button class="button secondary" type="button" data-close>Cancelar</button><button class="button" type="submit">Registrar vínculo</button></div></form></div>';
  dialog.showModal()
}
async function searchPersonRelationshipCandidates(form){
  const input=form.querySelector('#personRelationshipSearch'),container=form.querySelector('#personRelationshipResults');
  const term=String(input?.value||'').trim();
  if(term.length<2){container.innerHTML='<p class="muted">Digite pelo menos 2 caracteres para pesquisar.</p>';return}
  container.innerHTML='<p class="muted">Pesquisando cadastros…</p>';
  const sourceId=form.dataset.sourcePerson,digits=term.replace(/\D/g,'');
  try{
    const base=()=>state.client.from('people').select('id,full_name,cpf_digits,rg,photo_path').is('archived_at',null).neq('id',sourceId);
    const requests=[base().ilike('full_name','%'+term+'%').order('full_name').limit(12)];
    if(digits.length>=3)requests.push(base().ilike('cpf_digits','%'+digits+'%').limit(12));
    if(term.length>=3)requests.push(base().ilike('rg','%'+term+'%').limit(12));
    const results=await Promise.all(requests);
    const failure=results.find(result=>result.error);if(failure)throw failure.error;
    const found=new Map();for(const result of results)for(const person of result.data||[])found.set(String(person.id),person);
    const candidates=[...found.values()].slice(0,20);
    if(!candidates.length){container.innerHTML='<div class="empty">Nenhum cadastro encontrado com esse critério.</div>';return}
    await Promise.all(candidates.map(async person=>{try{person.photo_url=person.photo_path?await signedPhoto(person.photo_path):''}catch{person.photo_url=''}}));
    container.innerHTML=candidates.map(person=>'<button class="person-relationship-candidate" type="button" role="option" data-person-relationship-select="'+esc(person.id)+'"><span class="person-relationship-photo">'+(person.photo_url?'<img src="'+esc(person.photo_url)+'" loading="lazy" decoding="async" alt="">':'<span aria-hidden="true">'+uiIcon('user')+'</span>')+'</span><span class="person-relationship-copy"><strong>'+esc(formatPersonName(person.full_name))+'</strong><small>CPF: '+esc(person.cpf_digits?formatCpf(person.cpf_digits):'Não informado')+' · RG: '+esc(person.rg||'Não informado')+'</small></span></button>').join('');
  }catch(error){container.innerHTML='<div class="error-box">Não foi possível pesquisar os cadastros: '+esc(msg(error))+'</div>'}
}
async function deactivatePersonRelationship(relationId){
  if(!confirm('Desativar este vínculo? O registro será preservado e poderá ser auditado.'))return;
  const {data,error}=await state.client.from('person_relationships').update({active:false}).eq('id',relationId).select('id').maybeSingle();
  if(error){toast(msg(error));return}
  if(!data){toast('Você não tem permissão para desativar este vínculo.');return}
  toast('Vínculo desativado.');
  if(state.page==='people'&&state.selected)await openPerson(state.selected,true)
}

async function showLinkForm(entity,id){
  const isPerson=entity==='person',labelKey=isPerson?'plate':'full_name';
  let options=[];
  const d=$('#recordDialog');
  d.__ocrAssistant?.destroy?.();d.__ocrAssistant=null;
  const targetField=isPerson
    ?'<div class="field full"><label for="vehicleAssociationSearch">Pesquisar veículo pela placa</label><div class="plate-input-row"><input id="vehicleAssociationSearch" type="search" autocomplete="off" placeholder="Digite a placa (AAA0000 ou AAA0A00)"><button class="button search-button" type="button" data-search-associated-vehicle aria-label="Pesquisar veículo pela placa">⌕</button></div><input id="linkTarget" name="target" type="hidden"><div id="vehicleAssociationResults" class="association-search-results" role="listbox"></div><button class="button secondary small association-search-create" type="button" data-create-associated-vehicle>＋ Cadastrar veículo</button></div>'
    :'<div class="field full"><label for="personAssociationSearch">Pesquisar pessoa por nome, CPF ou RG</label><div class="plate-input-row"><input id="personAssociationSearch" type="search" autocomplete="off" placeholder="Digite nome, CPF ou RG"><button class="button search-button" type="button" data-search-associated-person aria-label="Pesquisar pessoa">'+uiIcon('search')+'</button></div><input id="linkTarget" name="target" type="hidden"><div id="personAssociationResults" class="association-search-results" role="listbox"></div></div>';
  d.__associationReactRoot?.unmount?.();
  const {mountAssociationDialog}=await loadVehiclesWorkspaceModule();
  d.__associationReactRoot=mountAssociationDialog(d,{
    isPerson,
    targetFieldHtml:targetField,
    notesFieldHtml:field('Notas do vínculo','notes','','text',true)
  });
  d.showModal();
  const associationThumb=(record,icon)=>'<span class="association-result-thumb"><img data-association-photo="'+esc(record.id)+'" alt="" loading="lazy" decoding="async" hidden><span class="association-result-placeholder" aria-hidden="true">'+icon+'</span></span>';
  const hydrateAssociationThumbs=async (entity,records,container)=>{
    const candidates=(records||[]).filter(record=>record?.id);
    if(!candidates.length)return;
    try{await galleryPhotosForRecords(entity,candidates)}catch(error){console.warn('Não foi possível carregar as fotos da associação.',error)}
    for(const record of candidates){
      const image=[...container.querySelectorAll('[data-association-photo]')].find(item=>item.dataset.associationPhoto===String(record.id));
      const photos=(record.photos||[]).filter(item=>item?.url);
      if(!image||!photos.length)continue;
      let index=0;
      const placeholder=image.nextElementSibling;
      image.addEventListener('load',()=>{
        if(!image.isConnected)return;
        image.hidden=false;
        if(placeholder)placeholder.hidden=true
      });
      image.addEventListener('error',()=>{
        if(!image.isConnected)return;
        index+=1;
        const fallback=photos[index];
        if(fallback?.url){image.src=fallback.url;return}
        image.hidden=true;
        if(placeholder)placeholder.hidden=false
      });
      image.src=photos[0].url
    }
  };
  const associationOption=(record,kind,title,description,icon)=>'<button class="association-search-option" type="button" role="option" data-association-'+kind+'="'+esc(record.id)+'"><span class="association-result-row">'+associationThumb(record,icon)+'<span class="association-result-copy"><strong>'+esc(title)+'</strong><span>'+esc(description)+'</span></span></span></button>';
  if(isPerson){
    const search=d.querySelector('#vehicleAssociationSearch'),target=d.querySelector('#linkTarget'),results=d.querySelector('#vehicleAssociationResults');
    let associationSearchRequest=0,associationSearchTimer=0;
    const renderResults=async()=>{
      const request=++associationSearchRequest;
      const plate=search.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,7);
      if(!plate){options=[];results.innerHTML='<div class="association-search-hint">Digite uma placa para pesquisar.</div>';return}
      if(plate.length<7){options=[];results.innerHTML='<div class="association-search-hint">A placa deve conter 7 caracteres: AAA0000 ou AAA0A00.</div>';return}
      if(!/^(?:[A-Z]{3}[0-9]{4}|[A-Z]{3}[0-9][A-Z][0-9]{2})$/.test(plate)){options=[];results.innerHTML='<div class="association-search-empty" role="alert">Placa inválida. Use o padrão AAA0000 ou AAA0A00.</div>';return}
      results.innerHTML='<div class="association-search-hint">Pesquisando placa…</div>';
      try{
        const {data,error}=await state.client.rpc('search_vehicles',{search_term:plate,result_limit:12});
        if(request!==associationSearchRequest||!results.isConnected)return;
        if(error)throw error;
        const matches=(data||[]).filter(v=>String(v.plate||'').toUpperCase().replace(/[^A-Z0-9]/g,'')===plate).slice(0,12);
        options=matches;
        if(matches.length){results.innerHTML=matches.map(v=>associationOption(v,'vehicle',v.plate||'Placa não informada',[v.make,v.model,v.color].filter(Boolean).join(' · ')||'Dados complementares não informados',uiIcon('car'))).join('');void hydrateAssociationThumbs('vehicles',matches,results);return}
        results.innerHTML='<div class="association-search-empty">Nenhum veículo encontrado com esta placa. Você ainda pode cadastrar.</div>'
      }catch(error){if(request===associationSearchRequest&&results.isConnected)results.innerHTML='<div class="association-search-empty" role="alert">Não foi possível pesquisar agora. Verifique a conexão e tente novamente.</div>';console.warn('Falha na pesquisa de veículo para associação.',error)}
    };
    const selectVehicle=vehicle=>{
      if(!vehicle?.id)return false;
      target.value=vehicle.id;
      search.value=[vehicle.plate,vehicle.make,vehicle.model].filter(Boolean).join(' · ');
      results.innerHTML='<div class="association-search-selected association-search-selected-card">'+associationThumb(vehicle,uiIcon('car'))+'<span class="association-result-copy"><small>Veículo selecionado</small><strong>'+esc(search.value)+'</strong></span><button class="button secondary small" type="button" data-clear-associated-vehicle>Trocar</button></div>';
      void hydrateAssociationThumbs('vehicles',[vehicle],results);
      return true
    };
    search.addEventListener('input',()=>{
      clearTimeout(associationSearchTimer);associationSearchRequest++;options=[];vehicleMatches=[];
      search.value=search.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,7);
      target.value='';
      results.innerHTML=search.value?'<div class="association-search-hint">Pesquisa automática ao completar a placa…</div>':'<div class="association-search-hint">Digite uma placa para pesquisar.</div>';
      if(search.value.length===7)associationSearchTimer=setTimeout(()=>void renderResults(),300);
    });
    d.querySelector('[data-search-associated-vehicle]')?.addEventListener('click',()=>{clearTimeout(associationSearchTimer);void renderResults()});
    search.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();clearTimeout(associationSearchTimer);void renderResults()}});
    results.addEventListener('click',event=>{
      const choice=event.target.closest('[data-association-vehicle]');
      if(choice){selectVehicle(options.find(v=>v.id===choice.dataset.associationVehicle));return}
      if(event.target.closest('[data-clear-associated-vehicle]')){target.value='';search.value='';renderResults();search.focus()}
    });
    d.querySelector('[data-create-associated-vehicle]')?.addEventListener('click',()=>{
      if(target.value){toast('O veículo já está selecionado. Clique em Associar para criar o vínculo sem alterar os demais.');return}
      const plate=search.value.toUpperCase().replace(/[^A-Z0-9]/g,'');
      if(!/^(?:[A-Z]{3}[0-9]{4}|[A-Z]{3}[0-9][A-Z][0-9]{2})$/.test(plate)){results.innerHTML='<div class="association-search-empty" role="alert">Placa inválida. Informe 7 caracteres no padrão AAA0000 ou AAA0A00.</div>';toast('A placa deve seguir o padrão AAA0000 ou AAA0A00.');search.focus();return}
      const relation=d.querySelector('#relation')?.value||'driver';
      d.close();
      void showForm('vehicle',null,{initialPersonId:id,initialRelation:relation,initialPlate:plate})
    });
    const form=d.querySelector('#linkForm');
    void import('./ocr-ui.js').then(({mountOcrAssistant})=>{
      if(!form?.isConnected)return;
      d.__ocrAssistant=mountOcrAssistant({
        form,kind:'vehicles',
        findMatches:values=>findOcrMatches('vehicles',values),
        onApply:values=>{
          const plate=normalizePlate(values.plate||'');
          if(!isValidPlate(plate)){toast('O OCR precisa identificar uma placa válida para continuar.');return false}
          const relation=d.querySelector('#relation')?.value||'driver';
          const initialValues={make:values.make||'',model:values.model||'',color:values.color||''};
          setTimeout(()=>{d.close();void showForm('vehicle',null,{initialPersonId:id,initialRelation:relation,initialPlate:plate,initialValues})},0);
          return true
        },
        onOpenExisting:async record=>{
          if(!selectVehicle(record)){toast('Não foi possível selecionar o veículo encontrado.');return false}
          toast('Veículo já cadastrado e selecionado. Confira a relação e clique em Associar.');
          return true
        }
      })
    }).catch(error=>{console.warn('Leitor OCR indisponível na associação.',error);toast('Não foi possível abrir o leitor OCR. Tente novamente.')});
    renderResults()
  }else{
    const search=d.querySelector('#personAssociationSearch'),target=d.querySelector('#linkTarget'),results=d.querySelector('#personAssociationResults');
    const normalizeText=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
    let personSearchRequest=0,personSearchTimer=0;
    const renderPeopleResults=async()=>{
      const request=++personSearchRequest;
      const query=search.value.trim(),digits=query.replace(/\D/g,'');
      if(query.length<2&&digits.length<2){options=[];results.innerHTML='<div class="association-search-hint">Digite pelo menos 2 caracteres do nome, CPF ou RG.</div>';return}
      results.innerHTML='<div class="association-search-hint">Pesquisando pessoas…</div>';
      try{
        const {data,error}=await state.client.rpc('search_people',{search_term:query,result_limit:12});
        if(request!==personSearchRequest||!results.isConnected)return;
        if(error)throw error;
        const matches=(data||[]).filter(person=>{
          const name=normalizeText(person.full_name),cpf=String(person.cpf_digits||person.cpf||'').replace(/\D/g,''),rg=String(person.rg||'').replace(/\D/g,'');
          return name.includes(normalizeText(query))||(digits.length>=2&&(cpf.includes(digits)||rg.includes(digits)))
        }).slice(0,12);
        options=matches;
        if(matches.length){results.innerHTML=matches.map(person=>associationOption(person,'person',person.full_name||'Sem nome','CPF: '+(person.cpf_digits?formatCpf(person.cpf_digits):person.cpf||'—')+' · RG: '+(person.rg||'—'),uiIcon('user'))).join('');void hydrateAssociationThumbs('people',matches,results);return}
        results.innerHTML='<div class="association-search-empty">Nenhuma pessoa encontrada. Confira o nome, CPF ou RG.</div>'
      }catch(error){if(request===personSearchRequest&&results.isConnected)results.innerHTML='<div class="association-search-empty" role="alert">Não foi possível pesquisar agora. Verifique a conexão e tente novamente.</div>';console.warn('Falha na pesquisa de pessoa para associação.',error)}
    };
    const selectPerson=person=>{
      if(!person?.id)return false;
      target.value=person.id;
      search.value=person.full_name||'';
      results.innerHTML='<div class="association-search-selected association-search-selected-card">'+associationThumb(person,uiIcon('user'))+'<span class="association-result-copy"><small>Pessoa selecionada</small><strong>'+esc(search.value)+'</strong></span><button class="button secondary small" type="button" data-clear-associated-person>Trocar</button></div>';
      void hydrateAssociationThumbs('people',[person],results);
      return true
    };
    search.addEventListener('input',()=>{
      clearTimeout(personSearchTimer);personSearchRequest++;options=[];target.value='';
      const term=search.value.trim();
      results.innerHTML=term?'<div class="association-search-hint">Pesquisando automaticamente…</div>':'<div class="association-search-hint">Digite nome, CPF ou RG para pesquisar.</div>';
      if(term.length>=2)personSearchTimer=setTimeout(()=>void renderPeopleResults(),300);
    });
    search.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();clearTimeout(personSearchTimer);void renderPeopleResults()}});
    d.querySelector('[data-search-associated-person]')?.addEventListener('click',()=>{clearTimeout(personSearchTimer);void renderPeopleResults()});
    results.addEventListener('click',event=>{
      const choice=event.target.closest('[data-association-person]');
      if(choice){selectPerson(options.find(person=>person.id===choice.dataset.associationPerson));return}
      if(event.target.closest('[data-clear-associated-person]')){target.value='';search.value='';renderPeopleResults();search.focus()}
    });
    renderPeopleResults()
  }
  $('#linkForm').onsubmit=async e=>{
    e.preventDefault();
    const f=new FormData(e.currentTarget),target=f.get('target');
    if(!target){toast(isPerson?'Pesquise e selecione um veículo ou cadastre um novo.':'Pesquise e selecione uma pessoa.');d.querySelector(isPerson?'#vehicleAssociationSearch':'#personAssociationSearch')?.focus();return}
    const values={person_id:isPerson?id:target,vehicle_id:isPerson?target:id,relation:f.get('relation'),notes:f.get('notes'),created_by:state.session.user.id};
    const {error}=await state.client.from('person_vehicle_links').insert(values);
    if(error){toast(msg(error));return}
    d.close();toast('Associação registrada.');
    if(isPerson)await openPerson(id);else await openVehicle(id)
  }
}
async function archiveRecord(table,id){if(!confirm('Arquivar este cadastro? Ele deixará de aparecer nas pesquisas, mas poderá ser restaurado pelo histórico.'))return;const {error}=await state.client.from(table).update({archived_at:new Date().toISOString(),updated_by:state.session.user.id}).eq('id',id);if(error){toast(msg(error));return}toast('Cadastro arquivado.');dashboardPhotoStatsAt=0;state.selected=null;await loadPage()}
async function deleteRecord(entity,id){if(!isAdmin())return;if(!confirm('Excluir permanentemente este cadastro e suas associações? Esta ação não pode ser desfeita.'))return;const {data:photos}=await state.client.from('record_photos').select('photo_path').eq('entity',entity).eq('entity_id',id);const {data:record}=await state.client.from(entity).select('photo_path').eq('id',id).maybeSingle();const paths=[...(photos||[]).map(photo=>photo.photo_path),record?.photo_path].filter(Boolean);const {error}=await state.client.rpc('admin_delete_record',{target_entity:entity,target_record_id:id});if(error){toast(msg(error));return}if(paths.length){const result=await removeUnreferencedPhotoFiles(paths);if(result.error)toast('Cadastro excluído; alguns arquivos foram mantidos porque não foi possível verificar se pertencem a outro registro.');else if(result.kept)toast('Cadastro excluído; fotos ainda vinculadas a outros registros foram preservadas.')}await clearPhotoCache(state.session.user.id);toast('Cadastro excluído.');dashboardPhotoStatsAt=0;state.selected=null;await loadPage()}
async function clearRevisionHistory(){if(!isAdmin())return;if(!confirm('Limpar permanentemente todo o histórico de versões? Esta ação não pode ser desfeita.'))return;const {error}=await state.client.rpc('admin_clear_revision_history');if(error){toast(msg(error));return}toast('Histórico de versões limpo.');await renderHistory()}
async function openRecordEditor(kind,id){
  const table=kind==='person'?'people':'vehicles';
  const {data,error}=await state.client.from(table).select('*').eq('id',id).single();
  if(error)throw error;
  if(!data)throw new Error('O cadastro selecionado não foi encontrado.');
  await showForm(kind,data);
}
const recordOpenPromises=new Map();
function captureRecordPreviewFromElement(element,entity){
  if(!element)return null;
  const person=entity==='people';
  const nameNode=element.querySelector(person?'h3, h2, [data-record-name], .row-title, strong':'h3, h2, [data-record-name], .row-title, strong');
  const image=element.querySelector('.card-photo-cover img, .record-photo img, img:not([hidden]), .person-relationship-photo img, .vehicle-thumb img');
  const imageUrl=String(image?.currentSrc||image?.src||image?.getAttribute('src')||'').trim();
  const name=String(nameNode?.textContent||element.getAttribute('aria-label')||'').replace(/^Abrir (?:cadastro de|veículo)\\s*/i,'').trim();
  const id=element.dataset.openPerson||element.dataset.openVehicle||element.dataset.recordId||'';
  if(!name&&!imageUrl)return null;
  return person?{id,full_name:name||'Indivíduo',name:name||'Indivíduo',photo_url:imageUrl,photos:imageUrl?[{url:imageUrl,is_cover:true,photo_path:image?.dataset.cachePhotoPath||''}]:[]}:{id,plate:name||'Veículo',photo_url:imageUrl,photos:imageUrl?[{url:imageUrl,is_cover:true,photo_path:image?.dataset.cachePhotoPath||''}]:[]};
}
async function openRecordFromUI(kind,id,options={}){
  const entity=kind==='people'?'people':'vehicles',key=String(state.activeCityId||'')+':'+entity+':'+String(id||'');
  if(!id)return;
  if(recordOpenPromises.has(key))return recordOpenPromises.get(key);
  const element=options.element||null,domPreview=captureRecordPreviewFromElement(element,entity),seedRecord=options.seedRecord||domPreview||null,originalLabel=element?.getAttribute('aria-label');
  if(element){element.classList.add('is-opening');element.setAttribute('aria-busy','true');element.setAttribute('aria-label',(entity==='people'?'Abrindo ficha do indivíduo':'Abrindo ficha do veículo')+(originalLabel?': '+originalLabel:''));}
  const task=(async()=>{
    try{
      if(entity==='people')return await openPerson(id,Boolean(options.restoring),options.saveView!==false,Boolean(options.popup),seedRecord);
      return await openVehicle(id,Boolean(options.restoring),seedRecord);
    }finally{recordOpenPromises.delete(key);if(element?.isConnected){element.classList.remove('is-opening');element.setAttribute('aria-busy','false');if(originalLabel)element.setAttribute('aria-label',originalLabel)}}
  })();
  recordOpenPromises.set(key,task);
  return task;
}
function renderRecordOpeningShell(kind,record,popup=false){const person=kind==='people',name=person?(record?.full_name||record?.name||'Indivíduo'):(record?.plate||'Veículo'),photos=Array.isArray(record?.photos)?record.photos:[],cover=photos.find(photo=>photo?.is_cover&&photo?.url)||photos.find(photo=>photo?.url)||null,photoUrl=cover?.url||record?.photo_url||'',subtitle=person?[record?.alias?'Vulgo: '+record.alias:null,record?.cpf_digits?'CPF: '+formatCpf(record.cpf_digits):null,record?.rg?'RG: '+record.rg:null].filter(Boolean).join(' · '):[record?.make,record?.model,record?.color].filter(Boolean).join(' · '),photo=photoUrl?'<img src="'+esc(photoUrl)+'" alt="" decoding="async" fetchpriority="high">':'<span class="record-opening-initial" aria-hidden="true">'+esc(String(name).trim().slice(0,1).toLocaleUpperCase('pt-BR')||'•')+'</span>';const markup='<section class="app-loading-state app-loading-state--section record-opening-professional" role="status" aria-live="polite" aria-busy="true"><div class="app-loading-state__card"><img class="app-loading-state__logo" src="'+esc((document.querySelector("link[rel=icon]")?.getAttribute("href")||"/icon.svg"))+'" alt=""><strong class="app-loading-state__brand">Cadastro Criminal</strong><span class="app-loading-state__track" aria-hidden="true"><i></i></span><span class="app-loading-state__title">Preparando ficha do '+(person?'indivíduo':'veículo')+'</span><small class="app-loading-state__message">Identificação e fotografia disponíveis. Carregando os demais dados do cadastro.</small><div class="app-loading-state__preview"><div class="record-opening-preview-photo">'+photo+'</div><div><strong>'+esc(name)+'</strong>'+(subtitle?'<small>'+esc(subtitle)+'</small>':'')+'</div></div><span class="app-loading-state__skeleton" aria-hidden="true"><i></i><i></i><i></i><i></i></span></div></section>';if(popup){const dialog=$('#recordDialog');renderRecordDialog(markup);showTrackedDialog(dialog)}else frame(markup)}
async function openPerson(id,restoring=false,saveView=true,popup=false,seedRecord=null){if(!popup){if(!restoring&&!(state.page==='people'&&state.selected===id))pushAppRoute();state.page='people';state.selected=id;if(saveView)saveLastView();renderRecordOpeningShell('people',seedRecord)}else renderRecordOpeningShell('people',seedRecord,true);try{let p,links=[];if(navigator.onLine){const [result,related]=await Promise.all([state.client.from('people').select('*').eq('id',id).single(),state.client.from('person_vehicle_links').select('id,relation,notes,active,vehicles(id,plate,make,model,color,archived_at,photo_path)').eq('person_id',id).order('created_at',{ascending:false})]);if(result.error)throw result.error;if(related.error)throw related.error;p=result.data;links=related.data||[];void Promise.all([cacheRecords({userId:state.session.user.id,cityId:state.activeCityId,table:'people',scope:'detail:'+id,rows:[p]}),cacheRecords({userId:state.session.user.id,cityId:state.activeCityId,table:'person_vehicle_links',scope:'detail-links:people:'+id,rows:links})])}else{const cachedPerson=await getCachedRecords({userId:state.session.user.id,cityId:state.activeCityId,table:'people',scope:'detail:'+id});p=cachedPerson?.[0]||(await getCachedRecordPages({userId:state.session.user.id,cityId:state.activeCityId,table:'people'})).find(record=>String(record.id)===String(id));if(!p)throw new Error('Este cadastro não foi armazenado neste aparelho. Conecte-se à internet para abri-lo.');links=await getCachedRecords({userId:state.session.user.id,cityId:state.activeCityId,table:'person_vehicle_links',scope:'detail-links:people:'+id})||[]}let photos=[];const [coverLoad,galleryLoad]=await Promise.allSettled([loadRecordCovers('vehicles',(links||[]).map(link=>link.vehicles).filter(Boolean)),galleryPhotos('people',p)]);if(coverLoad.status==='rejected')console.warn('Não foi possível carregar as fotos dos veículos associados.',coverLoad.reason);if(galleryLoad.status==='fulfilled')photos=galleryLoad.value||[];else{console.warn('Não foi possível carregar a galeria do indivíduo.',galleryLoad.reason);if(p.photo_path)photos=[{id:null,photo_path:p.photo_path,is_cover:true,crop_position:p.photo_position||'50% 20%',url:await signedPhoto(p.photo_path)}];toast('Cadastro aberto; algumas fotos não puderam ser carregadas.')}if(seedRecord?.photo_url&&!photos.some(photo=>photo.url===seedRecord.photo_url)){photos=[{id:null,photo_path:seedRecord.photos?.[0]?.photo_path||'',is_cover:true,crop_position:seedRecord.photo_position||'50% 20%',url:seedRecord.photo_url,preview:true},...photos.map(photo=>({...photo,is_cover:false}))]}const relationshipPromise=renderPersonRelationships(id).catch(relationshipError=>{console.warn('Não foi possível carregar as pessoas relacionadas.',relationshipError);return '<div class="error-box">A área de vínculos não pôde ser carregada.</div>'});let identitySuggestionMarkup='';
if(isAdmin()){
  try{
    const {data:pendingSuggestions,error:suggestionError}=await state.client.from('person_identity_change_proposals').select('id,person_id,current_full_name,current_cpf_digits,proposed_full_name,proposed_cpf_digits,requested_by,created_at').eq('person_id',id).eq('status','pending').order('created_at',{ascending:true});
    if(suggestionError)throw suggestionError;
    if(pendingSuggestions?.length){
      identitySuggestionMarkup='<section class="identity-proposals-panel detail-identity-proposals"><div class="page-intro"><div><h2>Sugestões de alteração</h2><p>'+pendingSuggestions.length+' pendente(s) para este indivíduo.</p></div><span class="identity-proposal-count">'+pendingSuggestions.length+'</span></div>'+pendingSuggestions.map(proposal=>{const changedFields=[proposal.current_full_name!==proposal.proposed_full_name?'Nome':null,String(proposal.current_cpf_digits||'')!==String(proposal.proposed_cpf_digits||'')?'CPF':null].filter(Boolean);return '<details class="identity-proposal-card identity-proposal-disclosure" open><summary class="identity-proposal-disclosure-summary"><div><span class="identity-proposal-status">Aguardando aprovação</span><h3>'+esc(proposal.proposed_full_name||p.full_name||'Indivíduo')+'</h3><p>Solicitado em '+new Date(proposal.created_at).toLocaleString('pt-BR')+'</p></div><span class="identity-proposal-expand-label">Comparação aberta</span></summary><div class="identity-proposal-diff-summary"><strong>Campos alterados:</strong> '+(changedFields.length?changedFields.map(esc).join(' · '):'Nenhuma diferença identificada')+'</div><div class="identity-proposal-comparison identity-proposal-comparison-stacked"><section class="identity-proposal-version"><span class="identity-proposal-version-label">COMO ERA · CADASTRO ANTERIOR</span><strong>Nome: '+esc(formatPersonName(proposal.current_full_name||p.full_name||'Não informado'))+'</strong><small>CPF: '+esc(proposal.current_cpf_digits?formatCpf(proposal.current_cpf_digits):'Não informado')+'</small></section><section class="identity-proposal-version is-suggestion"><span class="identity-proposal-version-label">COMO FICOU · SUGESTÃO DO OPERADOR</span><strong>Nome: '+esc(formatPersonName(proposal.proposed_full_name||p.full_name||'Não informado'))+(proposal.current_full_name!==proposal.proposed_full_name?' · ALTERADO':'')+'</strong><small>CPF: '+esc(proposal.proposed_cpf_digits?formatCpf(proposal.proposed_cpf_digits):'Não informado')+(String(proposal.current_cpf_digits||'')!==String(proposal.proposed_cpf_digits||'')?' · ALTERADO':'')+'</small></section></div><div class="identity-proposal-actions"><button class="button" type="button" data-identity-review="approve" data-proposal-id="'+proposal.id+'">Aprovar alterações</button><button class="button secondary" type="button" data-identity-review="reject" data-proposal-id="'+proposal.id+'">Rejeitar</button></div></details>'}).join('')+'</section>';
    }
  }catch(suggestionError){identitySuggestionMarkup='<div class="error-box">Não foi possível carregar as sugestões pendentes: '+esc(msg(suggestionError))+'</div>'}
}else try{
  const {data:pendingSuggestion,error:suggestionError}=await state.client.from('person_identity_change_proposals').select('id,created_at').eq('person_id',id).eq('requested_by',state.session.user.id).eq('status','pending').maybeSingle();
  if(!suggestionError&&pendingSuggestion)identitySuggestionMarkup='<section class="identity-suggestion-sent" role="status" aria-live="polite"><span class="identity-suggestion-sent-icon" aria-hidden="true">!</span><span><strong>Sugestão enviada ao administrador</strong><small>A alteração de nome/CPF está aguardando revisão e aprovação.</small></span></section>'
}catch{}let characteristicsProposalMarkup='';
try{
  let proposalQuery=state.client.from('person_characteristics_change_proposals').select('id,current_characteristics,proposed_characteristics,requested_by,created_at').eq('person_id',id).eq('status','pending').order('created_at',{ascending:true});
  if(!isAdmin())proposalQuery=proposalQuery.eq('requested_by',state.session.user.id);
  const {data:characteristicsProposals,error:characteristicsProposalError}=await proposalQuery;
  if(characteristicsProposalError)throw characteristicsProposalError;
  if(characteristicsProposals?.length){
    if(isAdmin()){
      characteristicsProposalMarkup='<section class="identity-proposals-panel detail-identity-proposals"><div class="page-intro"><div><h2>Características sugeridas</h2><p>'+characteristicsProposals.length+' pendente(s) para este indivíduo.</p></div><span class="identity-proposal-count">'+characteristicsProposals.length+'</span></div>'+characteristicsProposals.map(proposal=>'<details class="identity-proposal-card identity-proposal-disclosure" open><summary class="identity-proposal-disclosure-summary"><div><span class="identity-proposal-status">Aguardando sua aprovação</span><h3>Alteração de características</h3><p>Solicitada em '+new Date(proposal.created_at).toLocaleString('pt-BR')+'</p></div><span class="identity-proposal-expand-label">Comparação aberta</span></summary><div class="identity-proposal-comparison identity-proposal-comparison-stacked"><section class="identity-proposal-version"><span class="identity-proposal-version-label">COMO ERA · CADASTRO ATUAL</span><div style="white-space:pre-wrap">'+esc(proposal.current_characteristics||'Não informado')+'</div></section><section class="identity-proposal-version is-suggestion"><span class="identity-proposal-version-label">COMO FICOU · SUGESTÃO DO OPERADOR</span><div style="white-space:pre-wrap">'+esc(proposal.proposed_characteristics||'Não informado')+'</div></section></div><div class="identity-proposal-actions"><button class="button" type="button" data-characteristics-review="approve" data-proposal-id="'+proposal.id+'">Aprovar características</button><button class="button secondary" type="button" data-characteristics-review="reject" data-proposal-id="'+proposal.id+'">Rejeitar</button></div></details>').join('')+'</section>';
    }else characteristicsProposalMarkup='<section class="identity-suggestion-sent" role="status" aria-live="polite"><span class="identity-suggestion-sent-icon" aria-hidden="true">!</span><span><strong>Características enviadas para aprovação</strong><small>O conteúdo atual permanece no cadastro até a análise do administrador.</small></span></section>';
  }
}catch(characteristicsProposalError){characteristicsProposalMarkup='<div class="error-box">Não foi possível carregar as sugestões de características: '+esc(msg(characteristicsProposalError))+'</div>'}
const relationshipMarkup=await relationshipPromise;let warrantAlertMarkup='';try{warrantAlertMarkup=await personWarrantAlertMarkup(id,p)}catch{}const crossCityAlertMarkup='<section class="cross-city-person-alert cross-city-checking" data-cross-city-alert-slot role="status" aria-live="polite"><span class="cross-city-check-spinner" aria-hidden="true"></span><span>Verificando cadastros em outras cidades…</span></section>';nav();await renderPeopleWorkspace('<button class="button secondary small" data-back>'+uiIcon('back')+' Voltar para indivíduos</button><div class="detail-hero"><div>'+carouselMarkup(photos,{portrait:true,label:'Foto do indivíduo',autoRotate:true})+'</div><div><div class="detail-title"><div class="detail-name-copy"><h1>'+esc(formatPersonName(p.full_name))+'</h1><button class="copy-info-button" type="button" data-copy-info="'+esc(formatPersonName(p.full_name||''))+'" data-copy-label="Nome" title="Copiar nome" aria-label="Copiar nome">⧉</button></div><div class="detail-actions"><button class="button small people-share-button" type="button" data-record-pdf="people:'+id+'" title="Compartilhar ficha do indivíduo" aria-label="Compartilhar ficha do indivíduo">'+shareIcon()+'<span class="people-share-button-label">Compartilhar</span></button><button class="button" data-edit-person="'+id+'">✎ Editar</button>'+(isAdmin()?'<button class="button danger" data-delete-record="people:'+id+'">Excluir</button>':'')+'</div></div><p class="muted">Registro criado em '+new Date(p.created_at).toLocaleDateString('pt-BR')+'</p>'+identitySuggestionMarkup+characteristicsProposalMarkup+'</div></div>'+warrantAlertMarkup+crossCityAlertMarkup+'<div class="detail-sections">'+infoWithCopy('CPF',p.cpf_digits?formatCpf(p.cpf_digits):'—',p.cpf_digits)+infoWithCopy('RG',p.rg,p.rg)+info('Matrícula',p.registration)+info('Apelido/Vulgo',p.alias)+info('Aniversário',p.birthday?new Date(p.birthday+'T00:00:00').toLocaleDateString('pt-BR'):'')+personAddressInfo(p)+info('Anotações',p.notes,true)+info('Crimes',crimesDisplayText(p.occurrence_notes),true)+info('Referência da ocorrência',p.occurrence_reference,true)+info('Características',p.characteristics,true)+'</div>'+relationshipMarkup+'<section class="person-relationships vehicle-relationships"><div class="section-heading association-section-heading"><h2>Veículos associados</h2><button class="button small" data-link-person="'+id+'">＋ Associar veículo</button></div><div class="list">'+(links?.length?links.map(l=>'<div class="list-row '+(!l.active?'inactive':'')+'" data-open-vehicle="'+l.vehicles?.id+'"><div class="vehicle-thumb">'+(l.vehicles?.photo_url?'<img class="linked-vehicle-photo" data-cache-photo-path="'+esc(l.vehicles.photo_cache_path||'')+'" loading="lazy" decoding="async" src="'+esc(l.vehicles.photo_url)+'" alt="Foto do veículo '+esc(l.vehicles.plate||'')+'">':carIcon())+'</div><div><div class="row-title">'+esc(l.vehicles?.plate||'Veículo removido')+'</div><div class="row-subtitle">'+esc([l.vehicles?.make,l.vehicles?.model,l.vehicles?.color].filter(Boolean).join(' · '))+(l.active?'':' · inativo')+'</div></div>'+(l.active?'<button class="more-button" data-unlink="'+l.id+'" title="Desativar vínculo">×</button>':'')+'</div>').join(''):'<div class="empty">Nenhum veículo associado.</div>')+'</div></section>', 'detail',id,{person:{...p,occurrence_notes:crimesDisplayText(p.occurrence_notes)},photos,vehicles:links||[],canDelete:isAdmin(),onEdit:id=>openRecordEditor('person',id).catch(error=>toast('Não foi possível abrir a edição do indivíduo: '+msg(error))),identityHtml:identitySuggestionMarkup+characteristicsProposalMarkup,warrantHtml:warrantAlertMarkup,crossCityHtml:crossCityAlertMarkup,relationshipsHtml:relationshipMarkup,canAddWarrant:canManageWarrantIntake(),onAddWarrant:person=>openWarrantIntakeForPerson(person).catch(error=>toast(msg(error)))} ,popup);if(navigator.onLine)void loadCrossCityAlert(id,popup);if(saveView&&!popup)saveLastView();document.querySelectorAll('[data-identity-review]').forEach(button=>{button.onclick=async()=>{const approve=button.dataset.identityReview==='approve';if(approve&&!confirm('Aprovar a alteração de nome e/ou CPF deste indivíduo?'))return;button.disabled=true;try{const {error}=await state.client.rpc('admin_review_person_identity_change_proposal',{p_proposal_id:button.dataset.proposalId,p_approve:approve,p_review_note:approve?'':'Rejeitada pelo administrador.'});if(error)throw error;toast(approve?'Alterações de nome/CPF aprovadas.':'Sugestão rejeitada.');await openPerson(id,true)}catch(reviewError){toast(msg(reviewError));button.disabled=false}}});document.querySelectorAll('[data-characteristics-review]').forEach(button=>{button.onclick=async()=>{const approve=button.dataset.characteristicsReview==='approve';if(approve&&!confirm('Aprovar a substituição das características deste indivíduo?'))return;button.disabled=true;try{const {error}=await state.client.rpc('admin_review_person_characteristics_change_proposal',{p_proposal_id:button.dataset.proposalId,p_approve:approve,p_review_note:approve?'':'Rejeitada pelo administrador.'});if(error)throw error;toast(approve?'Características aprovadas e atualizadas no cadastro.':'Sugestão de características rejeitada.');await openPerson(id,true)}catch(reviewError){toast(msg(reviewError));button.disabled=false}}})}catch(error){if(popup){toast('Não foi possível abrir os detalhes do indivíduo: '+msg(error));if($('#recordDialog')?.open)$('#recordDialog').close()}else{state.selected=null;nav();frame('<div class="error-box">Não foi possível abrir este cadastro: '+esc(msg(error))+'</div><button class="button secondary small" data-back>'+uiIcon('back')+' Voltar para indivíduos</button>')}}if(!popup)wireCarousels()}
function crimesDisplayText(value){
  let text=String(value||'');
  text=text.replace(/\b(?:(?:n[º°.]?|n[uú]mero)\s*(?:do\s*)?)?(?:processo|proc\.?)\s*[:#-]?\s*[\d./-]{8,}/gi,'');
  text=text.replace(/\b(?:processo(?:\s*(?:n[º°.]?|numero))?\s*[:#-]?\s*)?\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}(?:\.\d{2}\.\d{4}-\d{2})?\b/gi,'');
  return text.replace(/\r\n?/g,'\n').split('\n').map(line=>/^\s*processo(?:\s|:|#|$)/i.test(line)?'':line).join('\n').replace(/^\n+|\n+$/g,'');
}
function info(title,value,wide=false){if(!value)return '';const address=/^Endereço/.test(title),content=address?'<a href="https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(value)+'" target="_blank" rel="noopener noreferrer">'+esc(value)+' ↗</a>':esc(value);return '<section class="info-box '+(wide?'wide':'')+'"><div class="info-label">'+esc(title)+'</div><div class="info-value"'+(['Crimes','Anotações'].includes(title)?' style="white-space:pre-wrap"':'')+'>'+content+'</div></section>'}
function infoWithCopy(title,value,copyValue){if(!value)return '';return '<section class="info-box"><div class="info-label info-label-copy"><span>'+esc(title)+'</span><button class="copy-info-button" type="button" data-copy-info="'+esc(copyValue||'')+'" data-copy-label="'+esc(title)+'" title="Copiar '+esc(title)+'" aria-label="Copiar '+esc(title)+'">⧉</button></div><div class="info-value">'+esc(value)+'</div></section>'}
async function openVehicle(id,restoring=false,seedRecord=null){
  if(!restoring&&!(state.page==='vehicles'&&state.selected===id))pushAppRoute();
  state.page='vehicles';state.selected=id;saveLastView();
  renderRecordOpeningShell('vehicles',seedRecord);
  try{
    let v,links=[];if(navigator.onLine){const [result,related]=await Promise.all([state.client.from('vehicles').select('*').eq('id',id).single(),state.client.from('person_vehicle_links').select('id,relation,notes,active,people(id,full_name,cpf_digits,rg,photo_path,archived_at)').eq('vehicle_id',id).order('created_at',{ascending:false})]);if(result.error)throw result.error;if(related.error)throw related.error;v=result.data;links=related.data||[];void Promise.all([cacheRecords({userId:state.session.user.id,cityId:state.activeCityId,table:'vehicles',scope:'detail:'+id,rows:[v]}),cacheRecords({userId:state.session.user.id,cityId:state.activeCityId,table:'person_vehicle_links',scope:'detail-links:vehicles:'+id,rows:links})])}else{const cachedVehicle=await getCachedRecords({userId:state.session.user.id,cityId:state.activeCityId,table:'vehicles',scope:'detail:'+id});v=cachedVehicle?.[0]||(await getCachedRecordPages({userId:state.session.user.id,cityId:state.activeCityId,table:'vehicles'})).find(record=>String(record.id)===String(id));if(!v)throw new Error('Este veículo não foi armazenado neste aparelho. Conecte-se à internet para abri-lo.');links=await getCachedRecords({userId:state.session.user.id,cityId:state.activeCityId,table:'person_vehicle_links',scope:'detail-links:vehicles:'+id})||[]}
    let photos=[];const [coverLoad,galleryLoad]=await Promise.allSettled([loadRecordCovers('people',(links||[]).map(link=>link.people).filter(Boolean)),galleryPhotos('vehicles',v)]);if(coverLoad.status==='rejected')console.warn('Não foi possível carregar as fotos dos indivíduos associados.',coverLoad.reason);if(galleryLoad.status==='fulfilled')photos=galleryLoad.value||[];else{console.warn('Não foi possível carregar a galeria do veículo.',galleryLoad.reason);if(v.photo_path)photos=[{id:null,photo_path:v.photo_path,is_cover:true,crop_position:v.photo_position||'50% 20%',url:await signedPhoto(v.photo_path)}]}if(seedRecord?.photo_url&&!photos.some(photo=>photo.url===seedRecord.photo_url)){photos=[{id:null,photo_path:seedRecord.photos?.[0]?.photo_path||'',is_cover:true,crop_position:seedRecord.photo_position||'50% 50%',url:seedRecord.photo_url,preview:true},...photos.map(photo=>({...photo,is_cover:false}))]}
    let plateSuggestion=null;
    try{
      let pendingPlateQuery=state.client.from('vehicle_plate_change_proposals').select('id,current_plate,proposed_plate,created_at,requested_by').eq('vehicle_id',id).eq('status','pending').order('created_at',{ascending:false}).limit(1);
      if(!isAdmin())pendingPlateQuery=pendingPlateQuery.eq('requested_by',state.session.user.id);
      const {data:pendingPlates,error:pendingPlateError}=await pendingPlateQuery;
      const pendingPlate=pendingPlates?.[0];
      if(!pendingPlateError&&pendingPlate){const admin=isAdmin();plateSuggestion={current:pendingPlate.current_plate,proposed:pendingPlate.proposed_plate,isAdmin:admin}}
    }catch{}
    nav();
    await renderVehicleWorkspace('','detail',id,{canDelete:isAdmin(),detailData:{vehicle:v,photos,links,plateSuggestion,onEdit:id=>openRecordEditor('vehicle',id).catch(error=>toast('Não foi possível abrir a edição do veículo: '+msg(error)))}});
    saveLastView();
  }catch(error){
    console.error('Não foi possível abrir a ficha do veículo.',error);
    toast(msg(error));
    await loadPage();
  }
}
async function copyToClipboard(value,message){const text=String(value??'');const previous=document.activeElement;const selection=window.getSelection?.();const savedRange=selection&&selection.rangeCount?selection.getRangeAt(0).cloneRange():null;const input=document.createElement('textarea');input.value=text;input.setAttribute('aria-hidden','true');input.setAttribute('autocorrect','off');input.setAttribute('spellcheck','false');input.style.position='fixed';input.style.left='0';input.style.top='0';input.style.width='2px';input.style.height='2px';input.style.padding='0';input.style.border='0';input.style.opacity='0.01';input.style.fontSize='16px';document.body.append(input);input.focus({preventScroll:true});input.select();input.setSelectionRange(0,input.value.length);let copied=false;try{copied=document.execCommand('copy')}catch{}input.remove();if(savedRange&&selection){try{selection.removeAllRanges();selection.addRange(savedRange)}catch{}}if(previous?.isConnected)try{previous.focus({preventScroll:true})}catch{}if(!copied&&navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(text);copied=true}catch{}}toast(copied?message:'Não foi possível copiar. Mantenha o texto pressionado e use Copiar.');return copied} 
function generateTemporaryPassword(){const groups=['ABCDEFGHJKLMNPQRSTUVWXYZ','abcdefghijkmnopqrstuvwxyz','23456789','!@#$%'];const alphabet=groups.join('');const bytes=crypto.getRandomValues(new Uint8Array(36));const chars=groups.map((group,index)=>group[bytes[index]%group.length]);for(let i=4;i<20;i++)chars.push(alphabet[bytes[i]%alphabet.length]);for(let i=chars.length-1;i>0;i--){const j=bytes[20+(i%(bytes.length-20))]%(i+1);[chars[i],chars[j]]=[chars[j],chars[i]]}return chars.join('')}
async function renderCities(){
 if(!isMasterAdmin()){frame('<div class="error-box">Acesso exclusivo ao administrador master.</div>');return}
 const [{data:cities,error:cityError},{data:profiles,error:profileError},{data:members,error:memberError}]=await Promise.all([
  state.client.rpc('master_list_city_catalog'),
  state.client.from('profiles').select('id,email,display_name,role,created_at').order('created_at',{ascending:false}).limit(500),
  state.client.from('city_memberships').select('user_id,city_id,role,is_master,created_at').order('created_at',{ascending:true})
 ]);
 if(cityError)throw cityError;if(profileError)throw profileError;if(memberError)throw memberError;
 let authorizedEmails=[];
 try{const authorization=await invokeUserAdmin({action:'list_google_authorized'});authorizedEmails=authorization.emails||[]}
 catch(error){console.warn('Não foi possível carregar os e-mails autorizados para a visão de cidades:',msg(error))}
 const root=$('#mainContent');
 if(citiesReactRoot){citiesReactRoot.unmount();citiesReactRoot=null}
 if(warrantReactRoot){warrantReactRoot.unmount();warrantReactRoot=null}if(vehicleReactRoot){vehicleReactRoot.unmount();vehicleReactRoot=null}if(peopleReactRoot){peopleReactRoot.unmount();peopleReactRoot=null}
 if(typeof cityDashboardRoot!=='undefined'&&cityDashboardRoot){cityDashboardRoot.unmount();cityDashboardRoot=null}releaseLegacyPageRoot();
 const [{default:React},{createRoot},{flushSync},{default:CitiesWorkspace}]=await Promise.all([import('react'),import('react-dom/client'),import('react-dom'),import('./react/CitiesWorkspace.jsx')]);
 citiesReactRoot=createRoot(root);
 const callbacks={
  onActivate:async cityId=>{const {error}=await state.client.rpc('master_activate_city',{p_city_id:cityId});if(error)throw error;await loadCityContext();toast('Cidade ativada e liberada para atribuição de usuários.');await renderCities()},
  onCreate:async name=>{const {error}=await state.client.rpc('master_create_city',{p_name:name});if(error)throw error;await loadCityContext();toast('Cidade criada e ativada.');await renderCities()},
  onAssign:async(userId,cityRoles)=>{const {error}=await state.client.rpc('master_replace_user_city_roles',{p_user_id:userId,p_city_roles:cityRoles});if(error)throw error;toast('Perfis de acesso atualizados por cidade.');await renderCities()},
  onRemove:async(userId,cityId)=>{if(!confirm('Remover o acesso deste usuário à cidade?'))return;const {error}=await state.client.rpc('remove_city_user',{p_user_id:userId,p_city_id:cityId});if(error)throw error;toast('Acesso removido.');await renderCities()},
 };
 flushSync(()=>citiesReactRoot.render(React.createElement(CitiesWorkspace,{cityCatalog:cities||[],profiles:profiles||[],members:members||[],authorizedEmails,...callbacks})));
 root.focus({preventScroll:true});
}
async function renderCitiesClassic(){
  if(!isMasterAdmin()){frame('<div class="error-box">Acesso exclusivo ao administrador master.</div>');return}
  const [{data:cities,error:cityError},{data:profiles,error:profileError},{data:members,error:memberError}]=await Promise.all([
    state.client.rpc('master_list_city_catalog'),
    state.client.from('profiles').select('id,email,display_name,role,created_at').order('created_at',{ascending:false}).limit(500),
    state.client.from('city_memberships').select('user_id,city_id,role,is_master,created_at').order('created_at',{ascending:true})
  ]);
  if(cityError)throw cityError;if(profileError)throw profileError;if(memberError)throw memberError;
  const cityCatalog=cities||[],activeCities=cityCatalog.filter(city=>city.active);
  const userOptions=(profiles||[]).filter(profile=>['operator','admin'].includes(profile.role)).map(profile=>'<option value="'+esc(profile.id)+'">'+esc(profile.display_name||profile.email)+' · '+esc(profile.email)+'</option>').join('');
  const cityChecks=activeCities.map(city=>'<label class="city-access-option city-role-option"><input type="checkbox" name="city_ids" value="'+esc(city.id)+'"><span class="city-access-name">'+esc(city.name)+'</span><select data-city-role-for="'+esc(city.id)+'" aria-label="Perfil em '+esc(city.name)+'" disabled><option value="operator">Operador</option><option value="admin">Administrador</option></select></label>').join('')||'<div class="empty">Ative uma cidade para liberar atribuições.</div>';
  const cityRows=cityCatalog.map((city,index)=>{
    const cityMembers=(members||[]).filter(member=>member.city_id===city.id);
    const memberRows=cityMembers.map(member=>{
      const profile=(profiles||[]).find(candidate=>candidate.id===member.user_id);
      const displayName=profile?.display_name||profile?.email||'Usuário';
      const role=member.is_master?'Administrador Master':member.role==='admin'?'Administrador da cidade':'Operador';
      return '<div class="list-row city-member-row"><div class="vehicle-thumb">'+esc((profile?.email||'?')[0].toUpperCase())+'</div><div class="city-member-meta"><strong>'+esc(displayName)+'</strong><small>'+esc(profile?.email||'E-mail não disponível')+' · '+esc(role)+'</small></div>'+(member.is_master?'':'<button class="button danger small" type="button" data-city-remove-user="'+esc(member.user_id)+'" data-city-remove-city="'+esc(member.city_id)+'" aria-label="Remover acesso de '+esc(profile?.email||'usuário')+' em '+esc(city.name)+'">Remover</button>')+'</div>';
    }).join('')||'<div class="empty city-empty-members">Nenhum usuário vinculado a esta cidade.</div>';
    const panelId='city-users-'+index;
    return '<section class="city-catalog-item"><div class="city-catalog-row"><button class="city-catalog-toggle" type="button" data-city-toggle="'+esc(panelId)+'" aria-expanded="false" aria-controls="'+esc(panelId)+'"><span class="city-catalog-meta"><strong>'+esc(city.name)+'</strong><small>'+Number(city.assigned_users||0)+' usuário(s) ativo(s) · Clique para visualizar</small></span><span class="city-expand-indicator" aria-hidden="true">⌄</span></button><span class="city-status '+(city.active?'is-active':'is-inactive')+'">'+(city.active?'Ativa':'Inativa')+'</span>'+(city.active?'':'<button class="button small" type="button" data-city-activate="'+esc(city.id)+'">Ativar cidade</button>')+'</div><div class="city-users-panel" id="'+esc(panelId)+'" hidden><div class="city-users-heading">Usuários cadastrados nesta cidade</div><div class="city-member-list">'+memberRows+'</div></div></section>';
  }).join('')||'<div class="empty">Nenhuma cidade cadastrada.</div>';
  frame('<section class="page-intro"><h1>Cidades e acessos</h1><p>Ative as cidades cadastradas e defina onde cada usuário pode trabalhar.</p></section><div class="city-management-grid"><section class="panel city-management-panel"><h2>Cidades cadastradas</h2><div class="city-catalog-list">'+cityRows+'</div><form id="createCityForm" class="city-management-form"><label for="newCityName">Adicionar cidade</label><div class="city-form-row"><input id="newCityName" name="name" maxlength="100" required placeholder="Ex.: Cândido Mota"><button class="button" type="submit">＋ Criar cidade</button></div><small>Novas cidades já ficam ativas e disponíveis para autorização.</small></form></section><section class="panel city-management-panel"><h2>Atribuir operador ou administrador</h2><form id="assignCityUserForm" class="city-management-form"><label for="cityUser">Usuário</label><select id="cityUser" name="user_id" required><option value="">Selecione</option>'+userOptions+'</select><fieldset class="city-access-fieldset"><legend>Cidades de acesso</legend><button class="button secondary compact" type="button" data-select-all-authorized-cities>Selecionar todas as cidades ativas</button><div class="city-access-options">'+cityChecks+'</div><small>Escolha um perfil para cada cidade. O mesmo usuário pode ser administrador em uma e operador em outra. Ao salvar, a seleção substitui os vínculos anteriores.</small></fieldset><button class="button" type="submit">Salvar cidades de acesso</button></form></section></div>');
  document.querySelectorAll('[data-city-toggle]').forEach(button=>button.onclick=()=>{
    const panel=document.getElementById(button.dataset.cityToggle);
    if(!panel)return;
    const expanded=button.getAttribute('aria-expanded')==='true';
    button.setAttribute('aria-expanded',String(!expanded));
    panel.hidden=expanded;
  });
  const selectUser=$('#cityUser');
  selectUser.onchange=()=>{
    const userId=selectUser.value,userMemberships=(members||[]).filter(member=>member.user_id===userId&&!member.is_master);
    document.querySelectorAll('#assignCityUserForm input[name="city_ids"]').forEach(input=>{
      const membership=userMemberships.find(member=>member.city_id===input.value);
      input.checked=Boolean(membership);
      const roleSelect=document.querySelector('[data-city-role-for="'+input.value+'"]');
      if(roleSelect){roleSelect.value=membership?.role==='admin'?'admin':'operator';roleSelect.disabled=!membership}
    });
  };
  document.querySelectorAll('#assignCityUserForm input[name="city_ids"]').forEach(input=>input.addEventListener('change',()=>{
    const roleSelect=document.querySelector('[data-city-role-for="'+input.value+'"]');
    if(roleSelect)roleSelect.disabled=!input.checked;
  }));
  document.querySelectorAll('[data-city-activate]').forEach(button=>button.onclick=async()=>{
    button.disabled=true;
    try{
      const {error}=await state.client.rpc('master_activate_city',{p_city_id:button.dataset.cityActivate});
      if(error)throw error;
      await loadCityContext();
      await renderCities();
      toast('Cidade ativada e liberada para atribuição de usuários.');
    }catch(error){toast(msg(error));button.disabled=false}
  });
  $('#createCityForm').onsubmit=async event=>{event.preventDefault();const name=$('#newCityName').value.trim();if(!name)return;const button=event.submitter;button.disabled=true;try{const {data,error}=await state.client.rpc('master_create_city',{p_name:name});if(error)throw error;toast('Cidade criada e ativada.');await loadCityContext();await renderCities();}catch(error){toast(msg(error))}finally{button.disabled=false}};
  $('#assignCityUserForm').onsubmit=async event=>{
    event.preventDefault();const form=event.currentTarget,formData=new FormData(form),button=event.submitter,cityIds=formData.getAll('city_ids');
    if(!cityIds.length){toast('Selecione ao menos uma cidade.');return}
    const cityRoles=cityIds.map(cityId=>({city_id:cityId,role:form.querySelector('[data-city-role-for="'+cityId+'"]')?.value||'operator'}));
    button.disabled=true;
    try{const {error}=await state.client.rpc('master_replace_user_city_roles',{p_user_id:formData.get('user_id'),p_city_roles:cityRoles});if(error)throw error;toast('Perfis de acesso atualizados por cidade.');await renderCities();}
    catch(error){toast(msg(error))}
    finally{button.disabled=false}
  };
  document.querySelectorAll('[data-city-remove-user]').forEach(button=>button.onclick=async()=>{if(!confirm('Remover o acesso deste usuário à cidade?'))return;button.disabled=true;try{const {error}=await state.client.rpc('remove_city_user',{p_user_id:button.dataset.cityRemoveUser,p_city_id:button.dataset.cityRemoveCity});if(error)throw error;toast('Acesso removido.');await renderCities()}catch(error){toast(msg(error))}finally{button.disabled=false}});
}async function renderCityAdminOperators(){
  const city=(state.cities||[]).find(item=>item.id===state.activeCityId);
  if(!city||state.cityRole!=='admin')throw new Error('Não foi possível confirmar a cidade administrada.');
  let emails=[],loadError='';
  try{const result=await invokeUserAdmin({action:'list_google_authorized'});emails=(result.emails||[]).filter(item=>{const roles=Array.isArray(item.city_roles)?item.city_roles:[];const assignment=roles.find(entry=>String(entry?.city_id??'')===String(city.id));const hasCity=String(item.city_id??'')===String(city.id)||(Array.isArray(item.city_ids)&&item.city_ids.some(id=>String(id)===String(city.id)));const cityRole=assignment?.role||(hasCity?item.role:null);return ['operator','admin'].includes(String(cityRole||''))})}
  catch(error){loadError=msg(error)}
  const userRows=emails.map(item=>{
    const cityRole=String(item.role||'operator');
    const audit=item.city_authorizations?.find(entry=>entry.city_id===city.id&&entry.role===cityRole);
    const author=audit?.created_by_name||audit?.created_by_email||'Autoria anterior ao registro';
    const date=audit?.created_at?' · '+new Date(audit.created_at).toLocaleDateString('pt-BR'):'';
    const protectedAdmin=cityRole==='admin';
    return '<article class="city-user-card"><div class="city-user-avatar" aria-hidden="true">'+esc((item.email||'?')[0].toUpperCase())+'</div><div class="city-user-details"><strong class="city-user-email">'+esc(item.email)+'</strong><div class="city-user-meta"><span class="city-user-role '+(protectedAdmin?'is-admin':'is-operator')+'">'+(protectedAdmin?'Administrador local':'Operador')+'</span><span class="city-user-city">'+esc(city.name)+'</span></div><small class="city-user-audit">Autorizado por '+esc(author)+esc(date)+'</small></div>'+(protectedAdmin?'<span class="city-user-protected">Administrador protegido</span>':'<button class="button danger small city-user-remove" type="button" data-revoke-city-operator="'+esc(item.email)+'">Remover acesso</button>')+'</article>';
  }).join('');
  frame('<section class="page-intro city-users-intro"><div><h1>Usuários</h1><p>Gerencie os operadores autorizados a acessar os dados de '+esc(city.name)+'.</p></div><span class="city-users-city-tag">'+esc(city.name)+'</span></section><section class="team-panel city-users-panel"><div class="city-users-notice"><span class="city-users-notice-icon" aria-hidden="true">i</span><p><strong>Permissões do administrador local</strong><span>Você pode autorizar e remover operadores desta cidade. A concessão de acesso a outras cidades ou de perfil de administrador é exclusiva do administrador master.</span></p></div><section class="city-users-form-section"><div class="city-users-section-heading"><div><h2>Autorizar operador</h2><p>Informe o e-mail Google que será utilizado no acesso.</p></div><span class="city-users-step">01</span></div><form id="cityOperatorForm" class="city-users-create-form"><label class="field" for="cityOperatorEmail"><span>E-mail Google</span><input id="cityOperatorEmail" type="email" autocomplete="email" required maxlength="254" placeholder="nome@exemplo.com"></label><div class="city-users-profile-field"><span>Perfil de acesso</span><strong>Operador</strong><small>Limitado a '+esc(city.name)+'</small></div><button class="button" type="submit">＋ Autorizar operador</button></form></section><section class="city-users-list-section"><div class="city-users-section-heading"><div><h2>Usuários vinculados</h2><p>Contas com autorização registrada para esta cidade.</p></div><span class="city-users-count">'+emails.length+'</span></div>'+(loadError?'<div class="error-box">'+esc(loadError)+'</div>':emails.length?'<div class="city-users-list">'+userRows+'</div>':'<div class="city-users-empty"><strong>Nenhum usuário autorizado</strong><span>Quando você autorizar um operador, a conta aparecerá nesta lista.</span></div>')+'</section></section>');
  const form=$('#cityOperatorForm');
  if(form)form.onsubmit=async event=>{event.preventDefault();const button=form.querySelector('button[type="submit"]');const email=$('#cityOperatorEmail')?.value.trim();if(!email)return;button.disabled=true;try{await invokeUserAdmin({action:'authorize-city-operator',email});toast('Operador autorizado para '+city.name+'.');await renderCityAdminOperators()}catch(error){toast(msg(error))}finally{const active=$('#cityOperatorForm button[type="submit"]');if(active)active.disabled=false}};
  document.querySelectorAll('[data-revoke-city-operator]').forEach(button=>button.onclick=async()=>{const email=button.dataset.revokeCityOperator;if(!email||!confirm('Remover '+email+' do acesso à cidade '+city.name+'? A conta e os acessos a outras cidades serão preservados.'))return;button.disabled=true;try{await invokeUserAdmin({action:'revoke-city-operator',email});toast('Acesso removido de '+city.name+'.');await renderCityAdminOperators()}catch(error){toast(msg(error));button.disabled=false}});
}
async function renderTeam(){if(isAdmin()&&!isMasterAdmin())return renderCityAdminOperators();if(isMasterAdmin()){const {data:cities,error:citiesError}=await state.client.rpc('list_my_cities');if(citiesError){const {data:fallbackCities,error:fallbackError}=await state.client.from('cities').select('id,name,slug,active').eq('active',true).order('name');if(fallbackError)throw new Error('Não foi possível atualizar a lista de cidades: '+msg(fallbackError));state.cities=(fallbackCities||[]).map(city=>({...city,role:'master',active:city.id===state.activeCityId}))}else state.cities=cities||[]}const {data,error}=await state.client.from('profiles').select('id,email,display_name,role,created_at').order('created_at',{ascending:false}).limit(250);if(error)throw error;state.profiles=data||[];let authorizedEmails=[],authorizationLoadError='';try{const authorization=await invokeUserAdmin({action:'list_google_authorized'});authorizedEmails=authorization.emails||[]}catch(error){authorizationLoadError=msg(error)}let localAdmins=[],localAdminLoadError='';if(isMasterAdmin()){try{const result=await invokeUserAdmin({action:'list_local_admins'});localAdmins=result.admins||[]}catch(error){localAdminLoadError=msg(error)}}let identityProposals=[],identityProposalLoadError='',vehiclePlateProposals=[],vehiclePlateProposalLoadError='';try{const {data,error}=await state.client.from('person_identity_change_proposals').select('id,person_id,current_full_name,current_cpf_digits,proposed_full_name,proposed_cpf_digits,requested_by,created_at').eq('status','pending').order('created_at',{ascending:true});if(error)throw error;identityProposals=data||[]}catch(error){identityProposalLoadError=msg(error)}try{const {data,error}=await state.client.from('vehicle_plate_change_proposals').select('id,vehicle_id,current_plate,proposed_plate,requested_by,created_at,vehicles(plate,make,model)').eq('status','pending').order('created_at',{ascending:true});if(error)throw error;vehiclePlateProposals=data||[]}catch(error){vehiclePlateProposalLoadError=msg(error)}state.pendingIdentityCount=identityProposalLoadError?null:identityProposals.length;state.pendingVehiclePlateCount=vehiclePlateProposalLoadError?null:vehiclePlateProposals.length;nav();const assignableCities=isMasterAdmin()?(state.cities||[]):[];const editingAuthorization=state.editingAuthorizedEmail?authorizedEmails.find(entry=>String(entry.email).toLowerCase()===String(state.editingAuthorizedEmail).toLowerCase()):null;const cityField=assignableCities.length?'<fieldset class="city-access-fieldset"><legend>Cidades de acesso</legend><div class="city-access-options">'+assignableCities.map(city=>{const cityRole=editingAuthorization?.city_roles?.find(item=>item.city_id===city.id)?.role||((editingAuthorization?.city_ids||[]).includes(city.id)?(editingAuthorization.role==='admin'?'admin':'operator'):'operator');const checked=Boolean(editingAuthorization&&(editingAuthorization.city_roles?.some(item=>item.city_id===city.id)||(editingAuthorization.city_ids||[]).includes(city.id)||editingAuthorization.city_id===city.id));return '<label class="city-access-option city-role-option"><input type="checkbox" name="authorized_city_ids" value="'+esc(city.id)+'" '+(checked?'checked':'')+'><span class="city-access-name">'+esc(city.name)+'</span><select data-authorized-city-role-for="'+esc(city.id)+'" aria-label="Perfil em '+esc(city.name)+'" '+(checked?'':'disabled')+'><option value="operator" '+(cityRole==='operator'?'selected':'')+'>Operador</option><option value="admin" '+(cityRole==='admin'?'selected':'')+'>Administrador local</option></select></label>'}).join('')+'</div><small>Selecione a cidade e escolha o perfil em cada uma. Você pode combinar Administrador local e Operador.</small></fieldset>':'<div class="notice">Nenhuma cidade ativa foi retornada. Atualize a página e tente novamente.</div>';const googleForm='<form id="googleAuthorizeForm" class="user-create-row"><div class="field"><label for="manualEmail">E-mail autorizado</label><input id="manualEmail" type="email" autocomplete="email" required placeholder="nome@exemplo.com" value="'+esc(editingAuthorization?.email||'')+'" '+(editingAuthorization?'readonly':'')+'><small>'+(editingAuthorization?'Edite as cidades e os perfis locais deste e-mail.':'Libera o acesso com a conta Google autorizada. Nenhum e-mail é enviado.')+'</small></div>'+cityField+'<button class="button" type="submit">'+(editingAuthorization?'Salvar acessos por cidade':'＋ Autorizar e-mail')+'</button>'+(editingAuthorization?'<button class="button secondary" type="button" data-cancel-google-access-edit>Cancelar edição</button>':'')+'</form>';const viewerForm='<form id="viewerUserForm" class="user-create-row"><div class="field"><label for="viewerUserName">Nome do usuário</label><input id="viewerUserName" type="text" maxlength="120" autocomplete="name" required placeholder="Nome completo"></div><div class="field"><label for="viewerUserEmail">E-mail do usuário</label><input id="viewerUserEmail" type="email" maxlength="254" autocomplete="email" required placeholder="nome@exemplo.com"></div><div class="field"><label for="viewerUserCity">Cidade autorizada</label><select id="viewerUserCity" required>'+(assignableCities||[]).map(city=>'<option value="'+esc(city.id)+'" '+(city.id===state.activeCityId?'selected':'')+'>'+esc(city.name)+'</option>').join('')+'</select><small>O usuário poderá consultar somente os dados desta cidade.</small></div><div class="field"><span>Perfil</span><strong>Consulta · somente leitura</strong><small>Sem permissão para incluir, editar, arquivar ou excluir registros.</small></div><button class="button" type="submit" '+(assignableCities.length?'':'disabled')+'>＋ Criar usuário de consulta</button></form>';const activeForm=state.teamTab==='viewer'?viewerForm:googleForm;const users=state.profiles.map(p=>'<div class="list-row user-account-row"><div class="vehicle-thumb">'+esc((p.email||'?')[0].toUpperCase())+'</div><div><div class="row-title">'+esc(p.display_name||p.email)+'</div><div class="row-subtitle">'+esc(p.email)+' · '+esc(new Date(p.created_at).toLocaleDateString('pt-BR'))+'</div></div>'+(p.role==='viewer'?'<span class="role-select viewer-role-label">Consulta (somente leitura)</span>':'<select class="role-select" data-role-user="'+p.id+'" '+(p.id===state.session.user.id?'disabled':'')+'><option value="pending" '+(p.role==='pending'?'selected':'')+'>Pendente</option><option value="operator" '+(p.role==='operator'?'selected':'')+'>Operador</option><option value="admin" '+(p.role==='admin'?'selected':'')+'>Administrador</option><option value="disabled" '+(p.role==='disabled'?'selected':'')+'>Desativado</option></select>')+(p.id===state.session.user.id?'':'<button type="button" class="button danger small" data-delete-user="'+p.id+'" data-delete-email="'+esc(p.email)+'">Excluir conta</button>')+'</div>').join('');const authorizedRows=authorizedEmails.map(entry=>{const assignments=Array.isArray(entry.city_roles)&&entry.city_roles.length?entry.city_roles.map(item=>{const city=(state.cities||[]).find(candidate=>candidate.id===item.city_id)?.name||'Cidade atribuída';return esc(city)+' ('+(item.role==='admin'?'Administrador local':item.role==='viewer'?'Consulta (somente leitura)':'Operador')+')'}):((entry.city_ids?.length?entry.city_ids:(entry.city_id?[entry.city_id]:[])).map(id=>{const city=(state.cities||[]).find(candidate=>candidate.id===id)?.name||'Cidade atribuída';return esc(city)+' ('+(entry.role==='admin'?'Administrador local':entry.role==='viewer'?'Consulta (somente leitura)':'Operador')+')'}));return '<div class="list-row user-account-row"><div class="vehicle-thumb">'+esc((entry.email||'?')[0].toUpperCase())+'</div><div><div class="row-title">'+esc(entry.email)+'</div><div class="row-subtitle">'+(entry.role==='viewer'?'Acesso por e-mail e senha':'Login pelo Google')+(assignments.length?' · '+assignments.join(', '):' · sem cidade atribuída')+'</div></div>'+(entry.role==='viewer'?'<span class="viewer-role-label">Consulta (somente leitura)</span>':'<label class="authorized-role-control"><span>Perfil base</span><select class="role-select" data-authorized-role="'+esc(entry.email)+'" aria-label="Perfil base de '+esc(entry.email)+'" '+(String(entry.email).toLowerCase()===String(state.session.user.email||'').toLowerCase()?'disabled':'')+'><option value="pending" '+(entry.role==='pending'?'selected':'')+'>Pendente</option><option value="operator" '+(entry.role==='operator'?'selected':'')+'>Operador</option><option value="admin" '+(entry.role==='admin'?'selected':'')+'>Administrador</option></select></label><button type="button" class="button secondary small" data-edit-google-access="'+esc(entry.email)+'">Atribuir / editar cidades</button>')+'<button type="button" class="button danger small" data-revoke-google="'+esc(entry.email)+'" '+(String(entry.email).toLowerCase()===String(state.session.user.email||'').toLowerCase()?'disabled':'')+'>Excluir autorização</button></div>'}).join('');const emptyAuthorized=authorizedRows||'<div class="empty">Nenhum e-mail autorizado.</div>';const authorizationAuditFor=(email,cityId,role,adminRow=null)=>{const key=String(email||'').toLowerCase();const fromEmail=authorizedEmails.find(item=>String(item.email||'').toLowerCase()===key)?.city_authorizations?.find(item=>item.city_id===cityId&&item.role===role);const fromAdmin=adminRow?.city_authorizations?.find(item=>item.city_id===cityId&&item.role===role);return fromEmail||fromAdmin||null};const authorLabel=(audit,fallback=null)=>{const who=audit?.created_by_name||audit?.created_by_email||fallback?.created_by_name||fallback?.created_by_email;const when=audit?.created_at||fallback?.created_at;return (who?'Autorizado por '+who:'Autoria anterior ao registro')+(when?' · '+new Date(when).toLocaleDateString('pt-BR'):'')};const localAdminRows=localAdmins.map(admin=>{const cities=admin.cities||[];const cityLabels=cities.map(city=>city.name);const authors=cities.map(city=>{const audit=authorizationAuditFor(admin.email,city.id,'admin',admin);return city.name+': '+authorLabel(audit,city)});return '<div class="list-row user-account-row"><div class="vehicle-thumb">'+esc((admin.email||'?')[0].toUpperCase())+'</div><div><div class="row-title">'+esc(admin.display_name||admin.email)+'</div><div class="row-subtitle">'+esc(admin.email)+' · '+esc(cityLabels.join(', ')||'Sem cidade atribuída')+'</div><div class="row-subtitle">'+esc(authors.join(' · '))+'</div></div></div>'}).join('');const localOperatorRows=authorizedEmails.flatMap(entry=>{const roleEntries=Array.isArray(entry.city_roles)&&entry.city_roles.length?entry.city_roles:((entry.city_ids?.length?entry.city_ids:(entry.city_id?[entry.city_id]:[])).map(city_id=>({city_id,role:entry.role==='admin'?'admin':'operator'})));const assignments=roleEntries.filter(item=>item.role==='operator').map(item=>{const city=(state.cities||[]).find(candidate=>candidate.id===item.city_id);if(!city)return null;const audit=authorizationAuditFor(entry.email,item.city_id,'operator');return {name:city.name,author:authorLabel(audit)}}).filter(Boolean);return assignments.length?['<div class="list-row user-account-row"><div class="vehicle-thumb">'+esc((entry.email||'?')[0].toUpperCase())+'</div><div><div class="row-title">'+esc(entry.email)+'</div><div class="row-subtitle">'+esc(assignments.map(item=>item.name+' · Operador').join(', '))+'</div><div class="row-subtitle">'+esc(assignments.map(item=>item.name+': '+item.author).join(' · '))+'</div></div></div>']:[]}).join('');const localOperatorSection='<section class="team-panel"><div class="page-intro"><div><h2>E-mails autorizados pelos administradores locais</h2><p>Operadores autorizados e as cidades às quais receberam acesso.</p></div></div>'+(authorizationLoadError?'<div class="error-box">Não foi possível carregar os e-mails autorizados: '+esc(authorizationLoadError)+'</div>':localOperatorRows?'<div class="list user-table">'+localOperatorRows+'</div>':'<div class="empty">Nenhum e-mail de operador autorizado por cidade.</div>')+'</section>';const localAdminSection='<div class="page-intro"><div><h2>Administradores locais</h2><p>E-mails das contas com perfil de administrador em cada cidade.</p></div></div>'+(localAdminLoadError?'<div class="error-box">Não foi possível carregar os administradores locais: '+esc(localAdminLoadError)+'</div>':localAdminRows?'<div class="list user-table">'+localAdminRows+'</div>':'<div class="empty">Nenhum administrador local cadastrado.</div>')+localOperatorSection;const identityProposalCards=identityProposals.map(proposal=>{const requester=state.profiles.find(profile=>profile.id===proposal.requested_by);const changedFields=[proposal.current_full_name!==proposal.proposed_full_name?'Nome':null,String(proposal.current_cpf_digits||'')!==String(proposal.proposed_cpf_digits||'')?'CPF':null].filter(Boolean);return '<details class="identity-proposal-card identity-proposal-disclosure" open><summary class="identity-proposal-disclosure-summary"><div><span class="identity-proposal-status">Aguardando aprovação</span><h3>'+esc(proposal.proposed_full_name||'Indivíduo')+'</h3><p>Solicitado por '+esc(requester?.display_name||requester?.email||'Operador')+' · '+new Date(proposal.created_at).toLocaleString('pt-BR')+'</p></div><span class="identity-proposal-expand-label">Comparação aberta</span></summary><div class="identity-proposal-diff-summary"><strong>Campos alterados:</strong> '+(changedFields.length?changedFields.map(esc).join(' · '):'Nenhuma diferença identificada')+'</div><div class="identity-proposal-comparison identity-proposal-comparison-stacked"><section class="identity-proposal-version"><span class="identity-proposal-version-label">COMO ERA · CADASTRO ANTERIOR</span><strong>Nome: '+esc(proposal.current_full_name||'Não informado')+'</strong><small>CPF: '+esc(proposal.current_cpf_digits?formatCpf(proposal.current_cpf_digits):'Não informado')+'</small></section><section class="identity-proposal-version is-suggestion"><span class="identity-proposal-version-label">COMO FICOU · SUGESTÃO DO OPERADOR</span><strong>Nome: '+esc(proposal.proposed_full_name||'Não informado')+(proposal.current_full_name!==proposal.proposed_full_name?' · ALTERADO':'')+'</strong><small>CPF: '+esc(proposal.proposed_cpf_digits?formatCpf(proposal.proposed_cpf_digits):'Não informado')+(String(proposal.current_cpf_digits||'')!==String(proposal.proposed_cpf_digits||'')?' · ALTERADO':'')+'</small></section></div><div class="identity-proposal-actions"><button class="button" type="button" data-identity-review="approve" data-proposal-id="'+proposal.id+'">Aprovar alterações</button><button class="button secondary" type="button" data-identity-review="reject" data-proposal-id="'+proposal.id+'">Rejeitar</button></div></details>'}).join('');const vehiclePlateProposalCards=vehiclePlateProposals.map(proposal=>{const requester=state.profiles.find(profile=>profile.id===proposal.requested_by);return '<details class="identity-proposal-card identity-proposal-disclosure" open><summary class="identity-proposal-disclosure-summary"><div><span class="identity-proposal-status">Placa aguardando aprovação</span><h3>'+esc(proposal.vehicles?.make||'Veículo')+' '+esc(proposal.vehicles?.model||'')+'</h3><p>Solicitado por '+esc(requester?.display_name||requester?.email||'Operador')+' · '+new Date(proposal.created_at).toLocaleString('pt-BR')+'</p></div><span class="identity-proposal-expand-label">Comparação aberta</span></summary><div class="identity-proposal-diff-summary"><strong>Placa alterada:</strong> '+esc(proposal.current_plate)+' → '+esc(proposal.proposed_plate)+'</div><div class="identity-proposal-comparison identity-proposal-comparison-stacked"><section class="identity-proposal-version"><span class="identity-proposal-version-label">COMO ERA · PLACA ANTERIOR</span><strong>'+esc(proposal.current_plate)+'</strong></section><section class="identity-proposal-version is-suggestion"><span class="identity-proposal-version-label">COMO FICOU · SUGESTÃO DO OPERADOR</span><strong>'+esc(proposal.proposed_plate)+(proposal.current_plate!==proposal.proposed_plate?' · ALTERADA':'')+'</strong></section></div><div class="identity-proposal-actions"><button class="button" type="button" data-vehicle-plate-review="approve" data-proposal-id="'+proposal.id+'">Aprovar placa</button><button class="button secondary" type="button" data-vehicle-plate-review="reject" data-proposal-id="'+proposal.id+'">Rejeitar</button></div></details>'}).join('');const identityProposalSection='<section class="identity-proposals-panel"><div class="page-intro"><div><h2>Sugestões de edição</h2><p>'+identityProposals.length+' alteração(ões) de indivíduo e '+vehiclePlateProposals.length+' placa(s) pendente(s).</p></div><span class="identity-proposal-count">'+(identityProposals.length+vehiclePlateProposals.length)+'</span></div>'+(identityProposalLoadError?'<div class="error-box">Não foi possível carregar sugestões de indivíduos: '+esc(identityProposalLoadError)+'</div>':identityProposalCards||'<div class="empty">Nenhuma sugestão de nome/CPF pendente.</div>')+(vehiclePlateProposalLoadError?'<div class="error-box">Não foi possível carregar sugestões de placas: '+esc(vehiclePlateProposalLoadError)+'</div>':vehiclePlateProposalCards||'<div class="empty">Nenhuma sugestão de placa pendente.</div>')+'</section>';const created=state.teamCreatedUser?'<section class="created-user-result"><div><h2>'+(state.teamCreatedUser.method==='password'?'Acesso por senha criado':state.teamCreatedUser.method==='email'?'Usuário de consulta criado':state.teamCreatedUser.method==='google'?'E-mail autorizado para Google':'E-mail autorizado')+'</h2><p>E-mail: <strong>'+esc(state.teamCreatedUser.email)+'</strong></p><p>'+(state.teamCreatedUser.method==='password'?'Conta criada como Operador. A pessoa entra uma vez com a senha provisória e, no primeiro acesso, escolhe sua própria senha. Nenhum e-mail ou código de ativação é enviado.':state.teamCreatedUser.method==='email'?'Conta criada com perfil Consulta (somente leitura) para '+esc(state.teamCreatedUser.cityName||'a cidade selecionada')+'. A pessoa informa o e-mail e o código de primeiro acesso, define uma senha e poderá apenas visualizar os dados.':state.teamCreatedUser.method==='google'?(state.teamCreatedUser.codeUnavailable?'O e-mail ficou autorizado para Google. A etapa opcional de senha não gerou código, mas isso não cancela a autorização Google.':'A pessoa já pode entrar pelo botão “Continuar com Google”. Nenhum e-mail é enviado.'):'Um código temporário foi gerado e está incluído no convite para WhatsApp. O operador informa o código em “Primeiro acesso” e escolhe a própria senha. Validade: 7 dias.')+' Perfil: '+esc(state.teamCreatedUser.role==='admin'?'Administrador':state.teamCreatedUser.role==='viewer'?'Consulta (somente leitura)':'Operador')+'.</p></div>'+(state.teamCreatedUser.method==='google'||state.teamCreatedUser.codeUnavailable?'':'<div class="created-user-actions"><button type="button" class="button small" id="copyWhatsAppInvite">Copiar convite para WhatsApp</button></div>')+'</section>':'';const teamPageNav='<nav class="team-page-tabs" aria-label="Seções de usuários">'+[['authorize','Autorizar e-mail'],['authorized','E-mails autorizados'],['users','Usuários cadastrados'],['identity','Sugestões de edição'],...(isMasterAdmin()?[['localAdmins','Administradores locais']]:[])].map(([id,title])=>'<button type="button" class="team-tab team-page-tab '+(state.teamPage===id?'active ':'')+(id==='identity'&&identityProposals.length+vehiclePlateProposals.length?'has-pending':'')+'" data-team-page="'+id+'">'+title+(id==='identity'&&identityProposals.length+vehiclePlateProposals.length?'<span class="team-page-count">'+(identityProposals.length+vehiclePlateProposals.length)+'</span>':'')+'</button>').join('')+'</nav>';const authorizationPage=(authorizationLoadError?'<div class="error-box">Não foi possível carregar os e-mails autorizados. A lista de usuários cadastrados continua disponível. Detalhe: '+esc(authorizationLoadError)+'</div>':'')+(state.teamTab==='viewer'?'<div class="notice">Crie uma conta com permissão exclusiva de consulta. O usuário recebe um código de primeiro acesso e define sua própria senha.</div>':'<div class="notice">O acesso pelo Google continua igual. Também será gerado um código único para o primeiro acesso por senha; envie-o pelo WhatsApp.</div>')+'<div class="team-tabs"><button type="button" class="team-tab '+(state.teamTab==='google'?'active':'')+'" data-team-tab="google">Conta Google</button>'+(isMasterAdmin()?'<button type="button" class="team-tab '+(state.teamTab==='viewer'?'active':'')+'" data-team-tab="viewer">Consulta (somente leitura)</button>':'')+'</div><div class="list user-table">'+activeForm+'</div>'+created;const pageContent=state.teamPage==='authorize'?authorizationPage:state.teamPage==='authorized'?'<div class="page-intro"><div><h2>E-mails autorizados para Google</h2><p>O perfil autorizado é aplicado no primeiro login com a conta Google.</p></div></div>'+(authorizationLoadError?'<div class="error-box">Não foi possível carregar os e-mails autorizados: '+esc(authorizationLoadError)+'</div>':'')+'<div class="list user-table">'+emptyAuthorized+'</div>':state.teamPage==='users'?'<div class="page-intro"><div><h2>Usuários cadastrados</h2><p>Altere privilégios ou exclua contas.</p></div></div><div class="list user-table">'+(users||'<div class="empty">Nenhum usuário cadastrado.</div>')+'</div>':state.teamPage==='localAdmins'?localAdminSection:identityProposalSection;frame('<div class="team-workspace"><div class="page-intro team-workspace-intro"><div><span class="team-workspace-eyebrow">ADMINISTRAÇÃO DE ACESSOS</span><h1>Usuários</h1><p>Gerencie autorizações, contas, vínculos por cidade e solicitações de alteração em um único espaço.</p></div><span class="team-workspace-secure" aria-label="Área protegida por permissões">Acesso administrativo</span></div>'+teamPageNav+'<div class="team-workspace-content">'+pageContent+'</div></div>');document.querySelectorAll('[data-edit-google-access]').forEach(button=>button.onclick=async()=>{state.editingAuthorizedEmail=button.dataset.editGoogleAccess;state.teamTab='google';state.teamPage='authorize';await renderTeam()});const cancelAccessEdit=document.querySelector('[data-cancel-google-access-edit]');if(cancelAccessEdit)cancelAccessEdit.onclick=async()=>{state.editingAuthorizedEmail=null;state.teamPage='authorized';await renderTeam()};document.querySelectorAll('[data-team-tab]').forEach(button=>button.onclick=async()=>{state.teamTab=button.dataset.teamTab;await renderTeam()});document.querySelectorAll('[data-vehicle-plate-review]').forEach(button=>button.onclick=async()=>{const approve=button.dataset.vehiclePlateReview==='approve';if(approve&&!confirm('Aprovar a nova placa para este veículo?'))return;button.disabled=true;try{const {error}=await state.client.rpc('admin_review_vehicle_plate_change_proposal',{p_proposal_id:button.dataset.proposalId,p_approve:approve,p_review_note:approve?'':'Rejeitada pelo administrador.'});if(error)throw error;toast(approve?'Placa do veículo atualizada.':'Sugestão de placa rejeitada.');await renderTeam()}catch(error){toast(msg(error));button.disabled=false}});document.querySelectorAll('[data-identity-review]').forEach(button=>button.onclick=async()=>{const approve=button.dataset.identityReview==='approve';if(approve&&!confirm('Aprovar a alteração de nome e/ou CPF deste indivíduo?'))return;button.disabled=true;try{const {error}=await state.client.rpc('admin_review_person_identity_change_proposal',{p_proposal_id:button.dataset.proposalId,p_approve:approve,p_review_note:approve?'':'Rejeitada pelo administrador.'});if(error)throw error;toast(approve?'Alterações de nome/CPF aprovadas.':'Sugestão rejeitada.');await renderTeam()}catch(error){toast(msg(error));button.disabled=false}});document.querySelectorAll('#googleAuthorizeForm input[name="authorized_city_ids"]').forEach(input=>input.addEventListener('change',()=>{const roleSelect=document.querySelector('[data-authorized-city-role-for="'+input.value+'"]');if(roleSelect)roleSelect.disabled=!input.checked}));const selectAllAuthorizedCities=$('[data-select-all-authorized-cities]');if(selectAllAuthorizedCities)selectAllAuthorizedCities.onclick=()=>document.querySelectorAll('#googleAuthorizeForm input[name="authorized_city_ids"]').forEach(input=>{input.checked=true;const roleSelect=document.querySelector('[data-authorized-city-role-for="'+input.value+'"]');if(roleSelect)roleSelect.disabled=false});const googleFormEl=$('#googleAuthorizeForm');if(googleFormEl)googleFormEl.onsubmit=async e=>{e.preventDefault();const email=$('#manualEmail').value.trim().toLowerCase(),button=googleFormEl.querySelector('button[type="submit"]'),cityRoles=[...googleFormEl.querySelectorAll('[name="authorized_city_ids"]:checked')].map(input=>({city_id:input.value,role:googleFormEl.querySelector('[data-authorized-city-role-for="'+input.value+'"]')?.value||'operator'}));if(!email)return;if(isMasterAdmin()&&!cityRoles.length){toast('Selecione ao menos uma cidade ativa para este usuário.');return}button.disabled=true;state.teamCreatedUser=null;try{const editing=Boolean(state.editingAuthorizedEmail);if(editing){await invokeUserAdmin({action:'update-google-cities',email,city_roles:cityRoles});state.editingAuthorizedEmail=null;state.teamPage='authorized';state.teamCreatedUser=null;toast('Cidades e perfis locais atualizados.')}else{const result=await invokeUserAdmin({action:'authorize-google',email,city_roles:cityRoles});state.teamCreatedUser={email,role:result.role||'operator',method:'google',firstAccessCode:result.firstAccessCode,codeUnavailable:Boolean(result.codeUnavailable)};toast(result.codeUnavailable?'E-mail autorizado para Google. A etapa opcional de senha não gerou código.':'E-mail autorizado para acesso Google.')}await renderTeam()}catch(error){toast(msg(error))}finally{const activeButton=$('#googleAuthorizeForm button[type="submit"]');if(activeButton)activeButton.disabled=false}};const viewerFormEl=$('#viewerUserForm');if(viewerFormEl)viewerFormEl.onsubmit=async e=>{e.preventDefault();const name=$('#viewerUserName')?.value.trim()||'',email=$('#viewerUserEmail')?.value.trim().toLowerCase()||'',cityId=$('#viewerUserCity')?.value||'',button=viewerFormEl.querySelector('button[type="submit"]');if(!email||!cityId)return;button.disabled=true;state.teamCreatedUser=null;try{const result=await invokeUserAdmin({action:'create-email-user',email,displayName:name,city_id:cityId});state.teamCreatedUser={email,role:'viewer',method:'email',firstAccessCode:result.firstAccessCode,cityName:result.city_name};toast('Usuário de consulta criado. Copie o convite para entregar pelo WhatsApp.');await renderTeam()}catch(error){toast(msg(error))}finally{const activeButton=$('#viewerUserForm button[type="submit"]');if(activeButton)activeButton.disabled=false}};const copyInvite=$('#copyWhatsAppInvite');if(copyInvite)copyInvite.onclick=()=>{const created=state.teamCreatedUser;if(!created)return;const isPassword=created.method==='password';const credential=isPassword?String(created.temporaryPassword||''):String(created.firstAccessCode||'');const text=isPassword?'Olá! Seu acesso ao Cadastro Criminal foi criado.\n\nAcesse: https://tncykeyra.github.io/cadastro-individuos-app/\nE-mail: '+created.email+'\nSenha provisória: '+credential+'\n\nEntre com essa senha provisória. No primeiro acesso, o sistema pedirá para você criar sua própria senha. Depois, use seu e-mail e a senha escolhida. Se sua conta também estiver ligada ao Google, o botão “Continuar com Google” continua disponível.\n\nSeu perfil inicial é Operador.':'Olá! Seu acesso ao Cadastro Criminal foi autorizado.\n\nAcesse: https://tncykeyra.github.io/cadastro-individuos-app/\nE-mail: '+created.email+'\nCódigo de primeiro acesso: '+credential+'\n\nAbra “Primeiro acesso”, informe o e-mail e este código e escolha uma senha com pelo menos 12 caracteres. O código vale por 7 dias e só pode ser usado uma vez. Depois, você poderá entrar com e-mail e senha. Se este endereço também estiver vinculado a uma Conta Google, o botão “Continuar com Google” continuará funcionando.\n\nSeu perfil inicial é '+(created.role==='admin'?'Administrador':created.role==='viewer'?'Consulta (somente leitura)':'Operador')+'.';copyToClipboard(text,isPassword?'Senha provisória copiada para enviar pelo WhatsApp.':'Convite com código copiado para enviar pelo WhatsApp.')}


}

async function invokeUserAdmin(payload){const {data,error}=await state.client.functions.invoke('invite-user',{body:payload});if(!error&&!data?.error)return data;if(data?.error)throw new Error(data.error);let detail=msg(error),status=error?.context?.status;try{const body=await error?.context?.clone?.().json();if(body?.error)detail=body.error}catch{}if(status===404)detail='O serviço de usuários ainda não foi publicado no Supabase. A implantação automática precisa ser configurada.';else if(status===401)detail='Sua sessão expirou. Entre novamente como administrador.';throw new Error(detail)}

function pretty(v){if(v===null||v===undefined||v==='')return '—';if(typeof v==='object')return JSON.stringify(v);return String(v)}
async function renderHistory(reset=true){if(reset){state.revisions=[];state.revisionOffset=0;state.historyPeople=[];state.historyVehicles=[]}if(!state.historyProfiles.length){const {data,error:profileError}=await state.client.from('profiles').select('id,email,role').order('email');if(profileError)throw profileError;state.historyProfiles=data||[]}const filters=state.revisionFilters;let query=state.client.from('record_revisions').select('id,actor_id,action,entity,entity_id,before_data,after_data,occurred_at',{count:'exact'}).order('occurred_at',{ascending:false});if(filters.entity!=='all')query=query.eq('entity',filters.entity);if(filters.action!=='all')query=query.eq('action',filters.action);if(filters.actor==='deleted')query=query.is('actor_id',null);else if(filters.actor!=='all')query=query.eq('actor_id',filters.actor);if(filters.from)query=query.gte('occurred_at',new Date(filters.from+'T00:00:00').toISOString());if(filters.to){const end=new Date(filters.to+'T00:00:00');end.setDate(end.getDate()+1);query=query.lt('occurred_at',end.toISOString())}const from=state.revisionOffset;const {data,error,count}=await query.range(from,from+99);if(error)throw error;const page=data||[];state.revisions.push(...page);state.revisionOffset+=page.length;state.revisionTotal=count||0;const peopleIds=[...new Set(page.filter(revision=>revision.entity==='people'&&revision.entity_id&&revision.action!=='delete').map(revision=>String(revision.entity_id)))];if(peopleIds.length){const {data:peopleData,error:peopleError}=await state.client.from('people').select('id,full_name,photo_path').in('id',peopleIds);if(!peopleError&&peopleData?.length){try{await loadRecordCovers('people',peopleData)}catch(photoError){console.warn('Não foi possível carregar algumas fotos do histórico.',photoError)}const cachedPeople=new Map((state.historyPeople||[]).map(person=>[String(person.id),person]));for(const person of peopleData)cachedPeople.set(String(person.id),person);state.historyPeople=[...cachedPeople.values()]}}const vehicleIds=[...new Set(page.filter(revision=>revision.entity==='vehicles'&&revision.entity_id&&revision.action!=='delete').map(revision=>String(revision.entity_id)))];if(vehicleIds.length){const {data:vehicleData,error:vehicleError}=await state.client.from('vehicles').select('id,plate,make,model,photo_path').in('id',vehicleIds);if(!vehicleError&&vehicleData?.length){try{await loadRecordCovers('vehicles',vehicleData)}catch(photoError){console.warn('Não foi possível carregar algumas fotos de veículos no histórico.',photoError)}const cachedVehicles=new Map((state.historyVehicles||[]).map(vehicle=>[String(vehicle.id),vehicle]));for(const vehicle of vehicleData)cachedVehicles.set(String(vehicle.id),vehicle);state.historyVehicles=[...cachedVehicles.values()]}}const historyPeopleById=new Map((state.historyPeople||[]).map(person=>[String(person.id),person]));const historyVehiclesById=new Map((state.historyVehicles||[]).map(vehicle=>[String(vehicle.id),vehicle]));const rows=state.revisions,emails=Object.fromEntries(state.historyProfiles.map(profile=>[profile.id,profile.email])),roles=Object.fromEntries(state.historyProfiles.map(profile=>[profile.id,profile.role]));const actorOptions=state.historyProfiles.map(profile=>'<option value="'+esc(profile.id)+'" '+(filters.actor===profile.id?'selected':'')+'>'+esc(profile.email||'Usuário sem e-mail')+'</option>').join('');frame('<div class="page-intro"><div><h1>Histórico e versões</h1><p>Filtre as alterações por cadastro, ação, usuário e período.</p></div><button class="button danger" data-clear-history>Limpar histórico</button></div><form id="historyFilterForm" class="history-filters"><label class="field"><span>Cadastro</span><select name="entity"><option value="all" '+(filters.entity==='all'?'selected':'')+'>Todos</option><option value="people" '+(filters.entity==='people'?'selected':'')+'>Indivíduos</option><option value="vehicles" '+(filters.entity==='vehicles'?'selected':'')+'>Veículos</option><option value="person_vehicle_links" '+(filters.entity==='person_vehicle_links'?'selected':'')+'>Associações</option></select></label><label class="field"><span>Ação</span><select name="action"><option value="all" '+(filters.action==='all'?'selected':'')+'>Todas</option><option value="insert" '+(filters.action==='insert'?'selected':'')+'>Criação</option><option value="update" '+(filters.action==='update'?'selected':'')+'>Edição</option><option value="delete" '+(filters.action==='delete'?'selected':'')+'>Exclusão</option></select></label><label class="field"><span>Usuário</span><select name="actor"><option value="all" '+(filters.actor==='all'?'selected':'')+'>Todos</option><option value="deleted" '+(filters.actor==='deleted'?'selected':'')+'>Usuário removido</option>'+actorOptions+'</select></label><label class="field"><span>De</span><input name="from" type="date" value="'+esc(filters.from)+'"></label><label class="field"><span>Até</span><input name="to" type="date" value="'+esc(filters.to)+'"></label><button class="button" type="submit">Aplicar filtros</button></form><div class="history-results" aria-live="polite">'+state.revisionOffset.toLocaleString('pt-BR')+' de '+state.revisionTotal.toLocaleString('pt-BR')+' alterações carregadas</div><div class="notice">A limpeza apaga as versões registradas e não pode ser desfeita.</div><div class="revision-list">'+(rows.length?rows.map(r=>{const before=r.before_data||{},after=r.after_data||{};const keys=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>!['id','created_by','created_at','updated_by','updated_at'].includes(k)&&JSON.stringify(before[k])!==JSON.stringify(after[k]));const target=after.full_name||before.full_name||after.plate||before.plate||r.entity_id,adminChange=roles[r.actor_id]==='admin',linkedPerson=r.entity==='people'?historyPeopleById.get(String(r.entity_id)):null,linkedVehicle=r.entity==='vehicles'?historyVehiclesById.get(String(r.entity_id)):null,personName=linkedPerson?.full_name||target,vehicleName=linkedVehicle?.plate||target,personPhoto=linkedPerson?.photo_url&&linkedPerson?.photo_cache_path?'<img src="'+esc(linkedPerson.photo_url)+'" data-cache-photo-path="'+esc(linkedPerson.photo_cache_path)+'" alt="Foto de '+esc(personName)+'" loading="lazy" decoding="async">':personIcon(),vehiclePhoto=linkedVehicle?.photo_url&&linkedVehicle?.photo_cache_path?'<img src="'+esc(linkedVehicle.photo_url)+'" data-cache-photo-path="'+esc(linkedVehicle.photo_cache_path)+'" alt="Foto do veículo '+esc(vehicleName)+'" loading="lazy" decoding="async">':carIcon(),personCard=r.entity==='people'&&r.entity_id&&r.action!=='delete'?'<button type="button" class="revision-person-card '+(adminChange?'admin-change':'')+'" data-open-person="'+esc(r.entity_id)+'" aria-label="Abrir cadastro de '+esc(personName)+'"><span class="revision-person-icon" aria-hidden="true">'+personPhoto+'</span><span class="revision-person-copy"><strong>'+esc(personName)+'</strong><small>Ver cadastro →</small></span>'+(adminChange?'<span class="revision-admin-badge">Admin</span>':'')+'</button>':'',vehicleCard=r.entity==='vehicles'&&r.entity_id&&r.action!=='delete'?'<button type="button" class="revision-person-card '+(adminChange?'admin-change':'')+'" data-open-vehicle="'+esc(r.entity_id)+'" aria-label="Abrir cadastro do veículo '+esc(vehicleName)+'"><span class="revision-person-icon" aria-hidden="true">'+vehiclePhoto+'</span><span class="revision-person-copy"><strong>'+esc(vehicleName)+'</strong><small>'+esc([linkedVehicle?.make,linkedVehicle?.model].filter(Boolean).join(' · ')||'Ver cadastro')+' →</small></span>'+(adminChange?'<span class="revision-admin-badge">Admin</span>':'')+'</button>':'';return '<details class="revision '+(adminChange?'admin-change':'')+'"><summary><span><strong>'+esc(target)+'</strong><small>'+esc(r.entity)+' · '+esc(r.action)+' · '+esc(emails[r.actor_id]||'usuário removido')+' · '+new Date(r.occurred_at).toLocaleString('pt-BR')+'</small>'+(adminChange?'<span class="revision-admin-badge">Alteração por admin</span>':'')+'</span><span class="revision-id">#'+r.id+'</span></summary><div class="revision-body">'+personCard+vehicleCard+(keys.length?'<div class="diff-list">'+keys.map(k=>'<div class="diff-row"><strong>'+esc(k.replaceAll('_',' '))+'</strong><span>'+esc(pretty(before[k]))+'</span><span>→ '+esc(pretty(after[k]))+'</span></div>').join('')+'</div>':'<p>Cadastro criado ou sem campos alterados.</p>')+'<button class="button small" data-revert="'+r.id+'">Restaurar versão anterior</button></div></details>'}).join(''):'<div class="empty">Nenhuma alteração encontrada com esses filtros.</div>')+'</div>'+(state.revisionOffset<state.revisionTotal?'<button class="button secondary load-more" data-load-more>Carregar mais alterações</button>':'') )}
function addressFields(person={}){const addresses=[person.address_primary||'',person.address_secondary||'',...(Array.isArray(person.additional_addresses)?person.additional_addresses:[])];while(addresses.length>1&&!String(addresses[addresses.length-1]||'').trim())addresses.pop();if(!addresses.length)addresses.push('');return '<div class="field full addresses-field"><div class="addresses-heading"><strong>Endereços</strong><span>Adicione quantos forem necessários.</span></div><div class="address-entries">'+addresses.map((value,index)=>'<div class="address-entry"><label for="address-entry-'+(index+1)+'">Endereço '+(index+1)+'</label><input id="address-entry-'+(index+1)+'" name="addressEntry" type="text" maxlength="300" value="'+esc(value)+'" placeholder="Rua, número, bairro e cidade"></div>').join('')+'</div><button type="button" class="button secondary small" data-add-address>＋ Endereço</button></div>'}
function personAddressInfo(person){const addresses=[person.address_primary,person.address_secondary,...(Array.isArray(person.additional_addresses)?person.additional_addresses:[])].map(value=>String(value||'').trim()).filter(Boolean);return addresses.map((value,index)=>info('Endereço '+(index+1),value,true)).join('')}
function field(label,name,value='',type='text',full=false,attrs=''){
  const control=type==='textarea'?'<textarea id="f-'+name+'" name="'+name+'" '+attrs+'>'+esc(value)+'</textarea>':'<input id="f-'+name+'" name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'>';
  return '<div class="field '+(full?'full':'')+'"><label for="f-'+name+'">'+label+'</label>'+control+'</div>';
}

async function lookupSimilarPeople(name,birthday='',rg=''){const {data,error}=await state.client.rpc('find_similar_people',{search_name:name,search_birthday:birthday||null,search_rg:rg||null});if(!error)return data||[];const fallback=await state.client.from('people').select('id,full_name,rg,birthday,cpf_digits,registration').is('archived_at',null).ilike('full_name',name).limit(8);if(fallback.error)throw fallback.error;return fallback.data||[]}
function photoFieldMarkup(){return '<div class="field full photo-upload-field"><label>Fotografias</label><div class="photo-upload-actions"><button class="button secondary small" type="button" data-photo-pick>'+uiIcon('add')+' Adicionar fotos</button><button class="button secondary small" type="button" data-photo-camera>'+uiIcon('camera')+' Abrir câmera</button></div><input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden><input name="cameraPhotos" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple hidden><div class="camera-capture-panel" data-camera-panel hidden><div class="camera-preview-stage"><video data-camera-video autoplay playsinline muted></video><div class="camera-flash-controls" data-camera-flash-controls hidden><button type="button" class="camera-flash-choice" data-camera-flash="off" aria-pressed="true" aria-label="Capturar sem flash" title="Flash desligado"><svg class="camera-flash-icon camera-flash-icon-off" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 5 13h5l-1 9 10-13h-6l-1-7Z"/><path d="m3 3 18 18"/></svg></button><button type="button" class="camera-flash-choice" data-camera-flash="on" aria-pressed="false" aria-label="Capturar com flash" title="Flash ligado"><svg class="camera-flash-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 5 13h5l-1 9 10-13h-6l-1-7Z"/></svg></button></div><button type="button" class="camera-shutter" data-camera-capture aria-label="Capturar foto" title="Capturar foto"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5h3.2l1.4-2h6.8l1.4 2H20a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/></svg></button></div><div class="camera-capture-controls"><button type="button" class="button secondary small" data-camera-close>Concluir fotos</button></div><p class="muted" data-camera-status aria-live="polite">O cadastro permanece aberto durante as capturas.</p></div><div class="photo-preview-grid" data-photo-previews></div><progress class="photo-upload-progress" data-photo-progress max="1" value="0" hidden></progress><p class="photo-upload-status muted" data-photo-status role="status" aria-live="polite"></p></div>'}
async function findOcrMatches(kind,values){
  const candidates=new Map();let hard=false;
  const add=(rows,reason,definitive=false)=>{if(definitive&&rows?.length)hard=true;for(const record of rows||[]){const current=candidates.get(record.id)||{record,reasons:[],hard:false};if(!current.reasons.includes(reason))current.reasons.push(reason);current.hard=current.hard||definitive;candidates.set(record.id,current)}};
  if(kind==='vehicles'){
    const plate=normalizePlate(values.plate||'');if(!isValidPlate(plate))return{items:[],hard:false};
    const {data,error}=await state.client.rpc('search_vehicles',{search_term:plate,result_limit:100});if(error)return{items:[],hard:false,error};
    add((data||[]).filter(record=>normalizePlate(record.plate)===plate),'Placa exata',true);
    return{items:[...candidates.values()].map(item=>({...item,reason:item.reasons.join(' · ')})),hard};
  }
  const exact=[];
  const cpf=String(values.cpf_digits||'').replace(/\D/g,'');
  if(isValidCpf(cpf))exact.push(['CPF exato',state.client.from('people').select('id,full_name,rg,birthday,cpf_digits,registration').eq('cpf_digits',cpf).limit(8)]);
  const rg=String(values.rg||'').trim();if(rg)exact.push(['RG exato',state.client.from('people').select('id,full_name,rg,birthday,cpf_digits,registration').eq('rg',rg).limit(8)]);
  const registration=String(values.registration||'').replace(/\D/g,'');if(registration.length===11)exact.push(['Registro CNH exato',state.client.from('people').select('id,full_name,rg,birthday,cpf_digits,registration').eq('registration',registration).limit(8)]);
  const results=await Promise.all(exact.map(([,query])=>query));
  for(let index=0;index<results.length;index++){if(results[index].error)return{items:[],hard:false,error:results[index].error};add(results[index].data,exact[index][0],true)}
  const name=String(values.full_name||'').trim();
  if(name){try{const similar=await lookupSimilarPeople(name,values.birthday||'',rg);for(const record of similar){const sameName=String(record.full_name||'').trim().toLocaleLowerCase('pt-BR')===name.toLocaleLowerCase('pt-BR');const sameBirthday=Boolean(values.birthday)&&String(record.birthday||'')===String(values.birthday);add([record],sameName&&sameBirthday?'Nome e nascimento coincidem; confirme os identificadores':'Nome semelhante; confirme se é a mesma pessoa',false)}}catch(error){return{items:[],hard:false,error}}}
  return{items:[...candidates.values()].map(item=>({...item,reason:item.reasons.join(' · ')})),hard};
}
function applyOcrValuesToForm(form,values){
  let applied=0;
  for(const [key,rawValue] of Object.entries(values||{})){
    const target=key==='filiation'?'notes':key;
    const control=form?.elements?.namedItem(target);if(!control||typeof control.value==='undefined'||control.disabled||control.readOnly)continue;
    let value=String(rawValue??'').trim();if(key==='full_name')value=formatPersonName(value);if(key==='birthday')value=formatBirthdayInput(value);if(key==='cpf_digits')value=value.replace(/\D/g,'');if(key==='plate')value=normalizePlate(value);if(key==='filiation')value=mergeFiliationIntoNotes(control.value,value);
    if(control.value!==value){control.value=value;control.dispatchEvent(new Event('input',{bubbles:true}));control.dispatchEvent(new Event('change',{bubbles:true}));}
    applied++;
  }
  return applied;
}
async function saveRecordOffline({kind,item,values,files,form,options,initialPersonId}){
 const userId=state.session?.user?.id,cityId=state.activeCityId;
 if(!userId||!cityId)throw new Error('O usuário e a cidade precisam estar carregados antes do cadastro offline.');
 const entity=kind==='person'?'people':'vehicles',id=item?.id||crypto.randomUUID();
 const payload={...values,id,city_id:cityId,updated_by:userId};
 if(item&&form.querySelector('[data-edit-delete-photo]:checked'))throw new Error('A exclusão de fotos exige conexão. Os dados do cadastro podem ser salvos sem excluir as fotos.');
 if(kind==='person'){
  payload.full_name=formatPersonName(payload.full_name||'');
  const cpf=String(payload.cpf_digits||'').replace(/\D/g,'');
  if(cpf&&(!/^\d{11}$/.test(cpf)||!isValidCpf(cpf)))throw new Error('Confira o CPF antes de salvar offline.');
  if(!item&&!cpf)throw new Error('Para evitar duplicidades, um novo indivíduo só pode ser cadastrado offline com CPF válido.');
  payload.cpf_digits=cpf||null;
  const birthday=parseBirthdayInput(payload.birthday);if(birthday===false)throw new Error('Informe uma data de nascimento válida antes de salvar offline.');payload.birthday=birthday;
  if(item&&!isAdmin()){
   if(String(payload.full_name||'')!==String(item.full_name||'')||String(payload.cpf_digits||'')!==String(item.cpf_digits||''))throw new Error('Alterações de nome e CPF exigem conexão para envio à aprovação administrativa.');
   delete payload.full_name;delete payload.cpf_digits;
  }
 }else{
  payload.plate=normalizePlate(payload.plate);
  if(!isValidPlate(payload.plate))throw new Error('A placa deve ser válida antes de salvar offline.');
  if(item&&!isAdmin()&&payload.plate!==String(item.plate||''))throw new Error('A solicitação de alteração de placa exige conexão.');
 }
 delete payload.photos;delete payload.cameraPhotos;delete payload.editCoverPhoto;delete payload.newCoverPhoto;
 if(!item)payload.created_by=userId;
 await enqueueMutation({userId,cityId,table:entity,operation:item?'update':'insert',payload});
 let photoFailures=0;
 const selected=Number(form.querySelector('[name="newCoverPhoto"]:checked')?.value??0);
 const ordered=(files||[]).map((file,index)=>({file,index})).sort((a,b)=>(a.index===selected?-1:0)-(b.index===selected?-1:0));
 for(const [index,itemPhoto] of ordered.entries()){
  try{await enqueuePhoto({userId,entity,recordId:id,file:itemPhoto.file,forceCover:index===0})}
  catch{photoFailures++}
 }
 let associationFailed=false;
 if(kind==='vehicle'&&initialPersonId){
  try{await enqueueMutation({userId,cityId,table:'person_vehicle_links',operation:'insert',payload:{id:crypto.randomUUID(),person_id:initialPersonId,vehicle_id:id,relation:options.initialRelation||'driver',notes:'',created_by:userId}})}catch{associationFailed=true}
 }
 return{id,photoFailures,photoCount:ordered.length,entity,associationFailed};
}
function enableRecordTextAssistance(form){
  if(!form)return;
  const fields=form.querySelectorAll('[name="notes"],[name="occurrence_notes"],[name="addressEntry"]');
  fields.forEach(control=>{
    // O WebView Android só encaminha corretamente as flags de sugestão ao IME
    // quando os atributos e as propriedades DOM estão habilitados no próprio controle.
    control.removeAttribute('autocorrect-disabled');
    control.setAttribute('autocorrect','on');
    control.autocorrect='on';
    control.setAttribute('spellcheck','true');
    control.spellcheck=true;
    control.setAttribute('autocapitalize','sentences');
    control.autocapitalize='sentences';
    control.setAttribute('autocomplete','on');
    control.autocomplete='on';
    if(control instanceof HTMLInputElement&&control.type==='text'){
      control.setAttribute('inputmode','text');
      control.inputMode='text';
    }
  });
}
async function showForm(kind,item=null,options={}){const dialog=$('#recordDialog');dialog.__ocrAssistant?.destroy?.();dialog.__ocrAssistant=null;let selectedInitialPerson=null;if(kind==='vehicle'&&!item&&options.initialPersonId){if(navigator.onLine){const result=await state.client.from('people').select('id,full_name').eq('id',options.initialPersonId).maybeSingle();if(!result.error)selectedInitialPerson=result.data}else{const cached=await getCachedRecords({userId:state.session.user.id,cityId:state.activeCityId,table:'people',scope:'detail:'+options.initialPersonId});if(cached?.[0])selectedInitialPerson=cached[0]}}let photosForEdit=[];if(item){try{photosForEdit=await galleryPhotos(kind==='person'?'people':'vehicles',item)}catch{photosForEdit=[]}}let title='',body='';if(kind==='person'){const p=item||options.initialValues||{};title=item?'Editar indivíduo':'Novo indivíduo';body='<form id="recordForm">'+(!item?'<div class="notice">Comece pelo nome e pelo CPF (opcional). Ao informar um CPF, verificaremos se ele já pertence a um cadastro. Sem CPF, confira os possíveis cadastros pelo nome.</div>':'')+(item&&!isAdmin()?'<div class="notice identity-change-notice">Você pode editar nome e CPF. Essas alterações serão enviadas ao administrador para aprovação; os demais dados podem ser salvos normalmente.</div>':'')+'<div class="form-grid">'+field('Nome completo','full_name',p.full_name||'','text',true,'required maxlength="180"')+field(item&&!isAdmin()?'CPF (11 números; sujeito à aprovação)':'CPF (11 números)','cpf_digits',p.cpf_digits||'','tel',false,'inputmode="numeric" maxlength="11" pattern="[0-9]{11}" placeholder="Somente números"')+field('RG','rg',p.rg||'')+field('Matrícula','registration',p.registration||'')+field('Apelido/Vulgo','alias',p.alias||'')+field('Aniversário','birthday',formatBirthdayInput(p.birthday||''),'text',false,'inputmode="numeric" maxlength="10" placeholder="DD/MM/AAAA" autocomplete="bday"')+addressFields(p)+field('Anotações','notes',p.notes||'','textarea',true)+field('Crimes','occurrence_notes',p.occurrence_notes||'','textarea',true)+field('Características','characteristics',p.characteristics||'','textarea',true,'maxlength="5000" placeholder="Descreva características físicas e sinais particulares relevantes."')+photoFieldMarkup()+(item?'<div class="field full existing-photo-field"><label>Fotos atuais</label><p class="muted">'+(isAdmin()?'Marque as fotos para escolher a capa, ajustar o enquadramento ou excluir antes de salvar.':'Marque as fotos que deseja excluir e salve o cadastro. A escolha da capa e o enquadramento continuam disponíveis para administradores.')+'</p>'+editPhotoGalleryMarkup(photosForEdit)+'</div>':'')+'</div><div class="duplicate-warning" id="duplicateCpfWarning" role="alert" aria-live="polite" hidden></div></form>'}else{const v=item||options.initialValues||{};title=item?'Editar veículo':'Novo veículo';const conductorField=!item?'<div class="field full"><label for="initialPersonSearch">Condutor associado (opcional)</label><div class="plate-input-row"><input id="initialPersonSearch" type="search" autocomplete="off" placeholder="Digite pelo menos 3 letras" value="'+esc(formatPersonName(selectedInitialPerson?.full_name||''))+'"><button class="button search-button" type="button" data-search-initial-person aria-label="Pesquisar condutor">⌕</button></div><input id="initialPersonId" name="initialPersonId" type="hidden" value="'+esc(selectedInitialPerson?.id||'')+'"><div id="initialPersonResults" class="association-search-results" role="listbox">'+(selectedInitialPerson?'<div class="association-search-selected"><span>Selecionado: <strong>'+esc(formatPersonName(selectedInitialPerson.full_name))+'</strong></span><button class="button secondary small" type="button" data-clear-initial-person>Trocar</button></div>':'<div class="association-search-hint">Opcional. Pesquise pelo nome para escolher o condutor.</div>')+'</div></div>':'';body='<form id="recordForm">'+(item&&!isAdmin()?'<div class="notice vehicle-plate-proposal-notice">A placa pode ser alterada mediante sugestão ao administrador. Marca, modelo, cor, anotações e inclusão de fotos continuam editáveis.</div>':'')+'<div class="form-grid">'+field('Placa','plate',v.plate||options.initialPlate||'','text',false,'required maxlength="7"')+field('Marca','make',v.make||options.initialValues?.make||'')+field('Modelo','model',v.model||options.initialValues?.model||'')+field('Cor','color',v.color||options.initialValues?.color||'')+field('Anotações','notes',v.notes||options.initialValues?.notes||'','textarea',true)+conductorField+photoFieldMarkup()+(item?'<div class="field full existing-photo-field"><label>Fotos atuais</label><p class="muted">'+(isAdmin()?'Marque as fotos para escolher a capa, ajustar o enquadramento ou excluir antes de salvar.':'As fotos existentes ficam visíveis aqui. Você pode adicionar outras; somente administradores podem alterar a capa ou excluir fotos.')+'</p>'+editPhotoGalleryMarkup(photosForEdit)+'</div>':'')+'</div></form>'}const dialogMarkup='<div class="dialog-inner"><div class="dialog-head"><h2>'+title+'</h2><button class="close" type="button" data-close>×</button></div>'+body+'<div class="dialog-actions"><button class="button secondary" type="button" data-close>Cancelar</button><button class="button" type="submit" form="recordForm">Salvar</button></div></div>';renderRecordDialog(dialogMarkup);const form=$('#recordForm');enableRecordTextAssistance(form);const fieldGrid=form?.querySelector('.form-grid'),duplicateNotice=form?.querySelector('#duplicateCpfWarning');let allowDuplicateName=Boolean(options.allowSimilarNameDuplicate),nameVerified=Boolean(options.allowSimilarNameDuplicate),cpfCheckTimer=null,cpfCheckToken=0,verifiedCpf='';let matchedVehicle=null,vehicleWasMatched=false,wizardCurrent=0,showWizardStep=()=>{};const vehiclePlateInput=kind==='vehicle'&&!item?form.querySelector('[name=plate]'):null;let vehiclePlateStatus=null,vehicleMatchPanel=null,vehicleLookupTimer=null,vehicleLookupRequest=0,pendingPlate='',pendingPlatePromise=null,lastPlate='',lastPlateResult=null;const lookupExistingVehicle=async()=>{const plate=normalizePlate(vehiclePlateInput?.value||'');if(!isValidPlate(plate)){matchedVehicle=null;vehicleWasMatched=false;lastPlate='';lastPlateResult=null;if(vehiclePlateStatus)vehiclePlateStatus.textContent=plate?'A placa deve seguir o padrão AAA0000 ou AAA0A00.':'';if(vehicleMatchPanel)vehicleMatchPanel.innerHTML='';return{found:null,error:null,valid:false}}if(pendingPlate===plate&&pendingPlatePromise)return pendingPlatePromise;if(lastPlate===plate&&lastPlateResult)return lastPlateResult;const request=++vehicleLookupRequest;if(vehiclePlateStatus)vehiclePlateStatus.textContent='Verificando placa…';if(vehicleMatchPanel)vehicleMatchPanel.innerHTML='';pendingPlate=plate;pendingPlatePromise=(async()=>{const {data,error}=await state.client.rpc('search_vehicles',{search_term:plate,result_limit:100});if(request!==vehicleLookupRequest||normalizePlate(vehiclePlateInput?.value)!==plate)return{found:null,error:null,valid:true,stale:true};if(error){if(vehiclePlateStatus)vehiclePlateStatus.textContent='Não foi possível verificar a placa. Tente novamente.';lastPlate='';lastPlateResult=null;return{found:null,error,valid:true}}const found=(data||[]).find(vehicle=>normalizePlate(vehicle.plate)===plate)||null;matchedVehicle=found;vehicleWasMatched=Boolean(found);if(found){if(vehiclePlateStatus)vehiclePlateStatus.textContent='Veículo já cadastrado. Os dados existentes foram preservados.';if(vehicleMatchPanel)vehicleMatchPanel.innerHTML='<div><strong>'+esc(found.plate)+'</strong><span>'+esc([found.make,found.model,found.color].filter(Boolean).join(' · ')||'Dados complementares não informados')+'</span>'+(options.initialPersonId?'<small>Ao salvar, o veículo existente será associado ao indivíduo selecionado.</small>':'<small>Abra o cadastro existente para conferir ou associar uma pessoa.</small>')+'</div><button class="button secondary small" type="button" data-open-vehicle="'+esc(found.id)+'">Abrir cadastro</button>'}else{if(vehiclePlateStatus)vehiclePlateStatus.textContent='Veículo não encontrado. Preencha os dados abaixo para cadastrar.';if(vehicleMatchPanel)vehicleMatchPanel.innerHTML=''}const result={found,error:null,valid:true};lastPlate=plate;lastPlateResult=result;return result})();try{return await pendingPlatePromise}finally{if(pendingPlate===plate){pendingPlate='';pendingPlatePromise=null}}};if(vehiclePlateInput){const field=vehiclePlateInput.closest('.field');vehiclePlateStatus=document.createElement('p');vehiclePlateStatus.className='vehicle-plate-status muted';vehiclePlateStatus.setAttribute('role','status');vehiclePlateStatus.setAttribute('aria-live','polite');vehicleMatchPanel=document.createElement('div');vehicleMatchPanel.className='vehicle-match-panel';vehicleMatchPanel.setAttribute('aria-live','polite');const searchButton=document.createElement('button');searchButton.type='button';searchButton.className='button secondary small plate-search-button';searchButton.setAttribute('aria-label','Pesquisar placa');searchButton.title='Pesquisar placa';searchButton.textContent='⌕';const row=document.createElement('div');row.className='plate-input-row';vehiclePlateInput.before(row);row.append(vehiclePlateInput,searchButton);field?.append(vehiclePlateStatus,vehicleMatchPanel);searchButton.addEventListener('click',()=>{clearTimeout(vehicleLookupTimer);void lookupExistingVehicle()});vehiclePlateInput.addEventListener('input',()=>{vehiclePlateInput.value=normalizePlate(vehiclePlateInput.value);vehicleLookupRequest++;matchedVehicle=null;vehicleWasMatched=false;lastPlate='';lastPlateResult=null;if(vehiclePlateStatus)vehiclePlateStatus.textContent='';if(vehicleMatchPanel)vehicleMatchPanel.innerHTML='';clearTimeout(vehicleLookupTimer);if(isValidPlate(vehiclePlateInput.value))vehicleLookupTimer=setTimeout(()=>void lookupExistingVehicle(),500);else if(vehiclePlateInput.value&&vehiclePlateInput.value.length>=7&&vehiclePlateStatus)vehiclePlateStatus.textContent='A placa deve seguir o padrão AAA0000 ou AAA0A00.'});vehiclePlateInput.addEventListener('blur',()=>{clearTimeout(vehicleLookupTimer);if(isValidPlate(vehiclePlateInput.value))void lookupExistingVehicle()})}if(kind==='person'){const addressList=form.querySelector('.address-entries');form.querySelector('[data-add-address]')?.addEventListener('click',()=>{const index=addressList.querySelectorAll('[name="addressEntry"]').length+1,row=document.createElement('div'),label=document.createElement('label'),input=document.createElement('input');row.className='address-entry';label.htmlFor='address-entry-'+index;label.textContent='Endereço '+index;input.id='address-entry-'+index;input.name='addressEntry';input.type='text';input.maxLength=300;input.placeholder='Rua, número, bairro e cidade';row.append(label,input);addressList.append(row);enableRecordTextAssistance(form);input.focus()})}if(fieldGrid&&!item&&kind==='person'){const fields=[...fieldGrid.children],identityCount=kind==='person'?2:1,pages=document.createElement('div');pages.className='form-pages';[['Identificação',fields.slice(0,identityCount)],['Dados e fotos',fields.slice(identityCount)]].forEach(([headingText,items],index)=>{const page=document.createElement('section');page.className='form-page';page.dataset.formPage=String(index);const heading=document.createElement('h3');heading.textContent=headingText;page.append(heading);const grid=document.createElement('div');grid.className='form-grid';items.forEach(field=>grid.append(field));page.append(grid);pages.append(page)});fieldGrid.replaceWith(pages);if(kind==='person'&&duplicateNotice)pages.firstElementChild.append(duplicateNotice);const identityFields=kind==='person'?fields.slice(0,2):[],plateField=kind==='vehicle'?fields[0]:null,identityGrid=pages.querySelector('[data-form-page="0"] .form-grid'),dataGrid=pages.querySelector('[data-form-page="1"] .form-grid'),moveIdentityTo=step=>{if(kind!=='person')return;const grid=step===1?dataGrid:identityGrid,page=pages.querySelector('[data-form-page="'+step+'"]');for(let index=identityFields.length-1;index>=0;index--)grid.insertBefore(identityFields[index],grid.firstChild);if(duplicateNotice)page.insertBefore(duplicateNotice,grid.nextSibling)};const actions=dialog.querySelector('.dialog-actions'),save=actions.querySelector('[type=submit]');save.id='wizardSave';const previous=document.createElement('button');previous.type='button';previous.className='button secondary small';previous.textContent='← Voltar';previous.id='wizardPrevious';actions.insertBefore(previous,save);const next=document.createElement('button');next.type='button';next.className='button';next.textContent='Continuar →';next.id='wizardNext';actions.insertBefore(next,save);const progress=document.createElement('span');progress.className='wizard-progress';actions.insertBefore(progress,save);showWizardStep=step=>{wizardCurrent=step;moveIdentityTo(step);if(plateField){const grid=step===1?dataGrid:identityGrid;if(plateField.parentElement!==grid)grid.insertBefore(plateField,grid.firstChild)}pages.querySelectorAll('.form-page').forEach((page,index)=>page.hidden=index!==step);previous.hidden=step===0;next.hidden=step===1;save.hidden=step!==1;progress.textContent='Etapa '+(step+1)+' de 2'};showWizardStep(0);previous.onclick=()=>{if(kind==='vehicle'&&matchedVehicle&&!isAdmin()){const plateInput=form.querySelector('[name=plate]');if(plateInput)plateInput.readOnly=false}showWizardStep(0)};next.onclick=async()=>{const required=[...pages.querySelectorAll('.form-page:not([hidden]) [required]')],invalid=required.find(input=>!input.checkValidity());if(invalid){invalid.reportValidity();return}if(kind==='person'){const name=$('#f-full_name')?.value.trim()||'',digits=$('#f-cpf_digits')?.value.replace(/\D/g,'')||'';if(!name){$('#f-full_name')?.reportValidity();return}if(digits){if(digits.length!==11){toast('O CPF deve conter exatamente 11 números.');$('#f-cpf_digits')?.focus();return}if(verifiedCpf!==digits){await checkDuplicateCpf(digits);if(verifiedCpf!==digits)return}}else if(!allowDuplicateName&&!nameVerified){try{const matches=await lookupSimilarPeople(name,$('#f-birthday')?.value||'', $('#f-rg')?.value||'');if(matches.length){setDuplicateWarning(matches,'name');return}nameVerified=true}catch(error){toast(msg(error));return}}}else{const lookup=await lookupExistingVehicle();if(lookup.error){toast(msg(lookup.error));return}if(lookup.valid&&lookup.found)toast('Esta placa já está cadastrada. Os dados foram carregados para correção; ao salvar, o cadastro existente será atualizado.')}showWizardStep(1);const first=pages.querySelector('[data-form-page="1"] input:not([type=file]),[data-form-page="1"] textarea,[data-form-page="1"] select');first?.focus({preventScroll:true})};}const lockDuplicateForm=locked=>{if(!form||item)return;form.querySelectorAll('input,select,textarea').forEach(control=>{if(control!==$('#f-cpf_digits'))control.disabled=locked});const next=dialog.querySelector('#wizardNext'),save=dialog.querySelector('#wizardSave');if(next)next.disabled=locked;if(save)save.disabled=locked};const checkDuplicateCpf=async digits=>{const request=++cpfCheckToken;let query=state.client.from('people').select('id,full_name,rg,birthday,cpf_digits,registration').eq('cpf_digits',digits);if(item)query=query.neq('id',item.id);const {data,error}=await query.limit(8);if(request!==cpfCheckToken||digits!==$('#f-cpf_digits')?.value.replace(/\D/g,''))return;if(error){verifiedCpf='';setDuplicateWarning(null);toast(msg(error));return}const matches=(data||[]).filter(person=>!item||person.id!==item.id);verifiedCpf=matches.length?'':digits;setDuplicateWarning(matches,'cpf');if(verifiedCpf&&!item)maybeAdvanceIdentity()};const setDuplicateWarning=(records,type='cpf')=>{if(!duplicateNotice)return;const candidates=Array.isArray(records)?records:(records?[records]:[]);if(candidates.length)allowDuplicateName=false;lockDuplicateForm(type==='cpf'&&candidates.length>0);duplicateNotice.hidden=!candidates.length;if(!candidates.length){duplicateNotice.innerHTML='';return}const candidateCard=person=>'<article class="duplicate-candidate"><div><strong>'+esc(formatPersonName(person.full_name||'Cadastro encontrado'))+'</strong><div class="duplicate-candidate-meta">RG: '+esc(person.rg||'—')+' · Nascimento: '+esc(person.birthday?new Date(person.birthday+'T00:00:00').toLocaleDateString('pt-BR'):'—')+' · CPF: '+esc(formatCpf(person.cpf_digits))+'</div>'+(type==='name'&&person.similarity_score!==undefined?'<small>Semelhança do nome: '+Math.round(Number(person.similarity_score)*100)+'%'+(person.rg_match?' · RG igual':'')+(person.birthday_match?' · nascimento igual':'')+'</small>':'')+'</div><div class="duplicate-candidate-actions">'+'<button class="button secondary small" type="button" data-open-duplicate-person="'+person.id+'">Abrir cadastro</button>'+'<button class="button small" type="button" data-edit-duplicate-person="'+person.id+'">'+(type==='cpf'?'Editar cadastro existente':'Editar cadastro')+'</button></div></article>';duplicateNotice.innerHTML='<div><strong>'+(type==='name'?'Possíveis cadastros com nome parecido':'CPF já cadastrado')+'.</strong> '+(type==='name'?'Confira nome, RG, nascimento e os últimos dígitos do CPF antes de escolher.':'Não é possível criar outro indivíduo com este CPF. Abra o cadastro para consultar os dados ou edite o registro existente.')+'</div><div class="duplicate-candidates">'+candidates.map(candidateCard).join('')+'</div>'+(type==='name'?'<button class="button secondary small" type="button" data-continue-new-person>É um novo indivíduo</button>':'');duplicateNotice.querySelectorAll('[data-open-duplicate-person]').forEach(button=>button.onclick=async()=>{const recordId=button.dataset.openDuplicatePerson;if(!recordId)return;button.disabled=true;try{if(dialog.open)dialog.close();await openPerson(recordId)}catch(error){toast('Não foi possível abrir o cadastro do indivíduo. '+msg(error))}finally{if(button.isConnected)button.disabled=false}});duplicateNotice.querySelectorAll('[data-edit-duplicate-person]').forEach(button=>button.onclick=()=>{const person=candidates.find(item=>item.id===button.dataset.editDuplicatePerson);if(person){dialog.close();setTimeout(()=>showForm('person',person),0)}});const proceed=duplicateNotice.querySelector('[data-continue-new-person]');if(proceed)proceed.onclick=()=>{allowDuplicateName=true;nameVerified=true;setDuplicateWarning(null);maybeAdvanceIdentity()}};showTrackedDialog(dialog);const focusSmartPhotoField=()=>{if(!options.focusPhotos)return;setTimeout(()=>{const section=form?.querySelector('.photo-upload-field');if(!section)return;section.classList.add('smart-photo-focus');section.scrollIntoView({behavior:'smooth',block:'center'});section.querySelector('[data-photo-pick]')?.focus({preventScroll:true})},250)};if(kind==='vehicle'&&!item&&options.smartEntry)focusSmartPhotoField();if(kind==='vehicle'&&!item){const personSearch=form.querySelector('#initialPersonSearch'),personTarget=form.querySelector('#initialPersonId'),personResults=form.querySelector('#initialPersonResults');let personRequest=0;const lookupInitialPerson=async()=>{const term=personSearch?.value.trim()||'',request=++personRequest;if(!isUsefulSearch(term)){personResults.innerHTML=term?'<div class="association-search-hint">Digite ao menos 3 caracteres úteis.</div>':'<div class="association-search-hint">Opcional. Pesquise pelo nome para escolher o condutor.</div>';return}personResults.innerHTML='<div class="association-search-hint">Pesquisando indivíduos…</div>';const {data,error}=await state.client.rpc('search_people',{search_term:term,result_limit:20});if(request!==personRequest)return;if(error){personResults.innerHTML='<div class="association-search-empty">Não foi possível pesquisar. Tente novamente.</div>';return}const people=data||[];personResults.innerHTML=people.length?people.map(person=>'<button class="association-search-option" type="button" data-initial-person-option="'+esc(person.id)+'" data-initial-person-name="'+esc(formatPersonName(person.full_name))+'"><strong>'+esc(formatPersonName(person.full_name))+'</strong></button>').join(''):'<div class="association-search-empty">Nenhum indivíduo encontrado.</div>'};personSearch?.addEventListener('input',()=>{personTarget.value='';personRequest++;personResults.innerHTML=personSearch.value.trim()?'<div class="association-search-hint">Toque na lupa ou pressione Enter para pesquisar.</div>':'<div class="association-search-hint">Opcional. Pesquise pelo nome para escolher o condutor.</div>'});personSearch?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();void lookupInitialPerson()}});form.querySelector('[data-search-initial-person]')?.addEventListener('click',()=>void lookupInitialPerson());personResults?.addEventListener('click',event=>{const choice=event.target.closest('[data-initial-person-option]'),clear=event.target.closest('[data-clear-initial-person]');if(choice){personTarget.value=choice.dataset.initialPersonOption;personSearch.value=choice.dataset.initialPersonName;personResults.innerHTML='<div class="association-search-selected"><span>Selecionado: <strong>'+esc(choice.dataset.initialPersonName)+'</strong></span><button class="button secondary small" type="button" data-clear-initial-person>Trocar</button></div>'}else if(clear){personTarget.value='';personSearch.value='';personResults.innerHTML='<div class="association-search-hint">Pesquise pelo nome para escolher o condutor.</div>';personSearch.focus()}})}const photoInput=form?.elements.photos,cameraInput=form?.elements.cameraPhotos,previewNode=form?.querySelector('[data-photo-previews]'),photoStatus=form?.querySelector('[data-photo-status]'),photoProgress=form?.querySelector('[data-photo-progress]');const cameraPanel=form?.querySelector('[data-camera-panel]'),cameraVideo=form?.querySelector('[data-camera-video]'),cameraStatus=form?.querySelector('[data-camera-status]');let cameraStream=null;let stagedPhotos=[],previewUrls=[],photoUploadFailed=false;const photoKeySet=new Set();const revokePreviews=()=>{previewUrls.forEach(url=>URL.revokeObjectURL(url));previewUrls=[]};const renderPhotoPreviews=()=>{if(!previewNode)return;revokePreviews();previewNode.innerHTML=stagedPhotos.map((entry,index)=>{const url=URL.createObjectURL(entry.file);previewUrls.push(url);return '<article class="photo-preview-card"><img src="'+url+'" alt="Prévia da foto '+(index+1)+'">'+(!item?'<label><input type="radio" name="newCoverPhoto" value="'+index+'" '+(index===0?'checked':'')+'> Capa</label>':'<span>Pronta para enviar</span>')+'<button class="button secondary small" type="button" data-remove-staged-photo="'+index+'">Remover</button></article>'}).join('')};const refreshEditGallery=async()=>{if(!item)return;const section=form.querySelector('.existing-photo-field');if(!section)return;try{const photos=await galleryPhotos(kind==='person'?'people':'vehicles',item);section.querySelector('.edit-photo-gallery')?.remove();section.querySelector('p.muted')?.remove();section.insertAdjacentHTML('beforeend',editPhotoGalleryMarkup(photos))}catch(error){if(photoStatus)photoStatus.textContent='A foto foi enviada, mas a galeria não atualizou. Reabra a edição para conferir.';console.warn('Não foi possível atualizar a galeria depois do upload.',error)}};const addSelectedPhotos=async selected=>{const files=[...selected];if(!files.length)return false;if(files.length>10){if(photoStatus)photoStatus.textContent='Adicione no máximo 10 fotos por vez.';return false}const validFiles=[];for(const file of files){if(file.size>5242880||!['image/jpeg','image/png','image/webp'].includes(file.type)){if(photoStatus)photoStatus.textContent='Cada foto deve ser JPG, PNG ou WebP e ter até 5 MB.';continue}const key=[file.name,file.size,file.lastModified].join('|');if(photoKeySet.has(key)||(!item&&stagedPhotos.some(entry=>entry.key===key)))continue;validFiles.push({file,key})}if(!validFiles.length)return false;if(item){if(!validFiles.length)return false;const pendingPreviewUrls=[];validFiles.forEach((entry,index)=>{const url=URL.createObjectURL(entry.file);pendingPreviewUrls.push(url);previewNode?.insertAdjacentHTML('beforeend','<article class="photo-preview-card" data-upload-preview="'+index+'"><img src="'+url+'" alt="Prévia da foto '+(index+1)+'"><span>Enviando…</span></article>')});let succeeded=0;photoProgress.hidden=false;photoProgress.max=validFiles.length;photoProgress.value=0;for(let index=0;index<validFiles.length;index++){if(photoStatus)photoStatus.textContent='Enviando foto '+(index+1)+' de '+validFiles.length+'…';const saved=await uploadPhoto(kind==='person'?'people':'vehicles',item.id,validFiles[index].file,false);photoProgress.value=index+1;if(saved){succeeded++;photoKeySet.add(validFiles[index].key);await refreshEditGallery()}previewNode?.querySelector('[data-upload-preview="'+index+'"]')?.remove();URL.revokeObjectURL(pendingPreviewUrls[index])}photoProgress.hidden=true;if(photoStatus)photoStatus.textContent=succeeded===validFiles.length?'Fotos salvas e galeria atualizada.':succeeded?'Algumas fotos foram salvas; selecione novamente as que falharam.':'Nenhuma foto foi salva. Você pode tentar novamente.';return succeeded===validFiles.length}if(!validFiles.length)return false;if(stagedPhotos.length+validFiles.length>10){if(photoStatus)photoStatus.textContent='Adicione no máximo 10 fotos por vez.';return false}stagedPhotos.push(...validFiles);validFiles.forEach(entry=>photoKeySet.add(entry.key));renderPhotoPreviews();if(photoStatus)photoStatus.textContent=stagedPhotos.length+' foto(s) pronta(s) para salvar.';return 'staged'};const mountOcr=async()=>{try{const {mountOcrAssistant}=await import('./ocr-ui.js');if(!form?.isConnected)return;dialog.__ocrAssistant=mountOcrAssistant({form,kind:kind==='person'?'people':'vehicles',existingRecord:item,findMatches:values=>findOcrMatches(kind==='person'?'people':'vehicles',values),onApply:values=>{const count=applyOcrValuesToForm(form,values);if(count)toast('Informações aplicadas ao formulário. Confira e clique em Salvar para gravar.');return count},onOpenExisting:async(record,values)=>{if(item?.id===record.id){const count=applyOcrValuesToForm(form,values);toast(count?'Informações aplicadas ao formulário. Confira e clique em Salvar para gravar.':'Seu perfil não pode alterar os campos selecionados.');return count}await showForm(kind,record);const count=applyOcrValuesToForm($('#recordForm'),values);toast(count?'Cadastro existente aberto. Confira e clique em Salvar para gravar.':'Cadastro existente aberto para conferência.');return count},onAddPhoto:file=>addSelectedPhotos([file])})}catch(error){console.warn('Leitor OCR indisponível.',error);toast('Não foi possível abrir o leitor OCR. Verifique a conexão e tente novamente.')}};void mountOcr();let cameraVideoTrack=null;const flashControls=cameraPanel?.querySelector('[data-camera-flash-controls]');const setCameraFlash=async(enabled)=>{if(!cameraVideoTrack||!flashControls)return;try{await cameraVideoTrack.applyConstraints({advanced:[{torch:enabled}]});flashControls.querySelectorAll('[data-camera-flash]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.cameraFlash===(enabled?'on':'off'))));if(cameraStatus)cameraStatus.textContent=enabled?'Flash ligado. Capture a foto quando estiver pronto.':'Flash desligado. Capture a foto quando estiver pronto.'}catch{if(cameraStatus)cameraStatus.textContent='Este aparelho não permite controlar o flash nesta câmera.'}};const stopPhotoCapture=()=>{cameraStream?.getTracks().forEach(track=>track.stop());cameraStream=null;cameraVideoTrack=null;if(cameraVideo)cameraVideo.srcObject=null;if(cameraPanel)cameraPanel.hidden=true};const startPhotoCapture=async()=>{if(!cameraPanel||!cameraVideo)return;if(!navigator.mediaDevices?.getUserMedia){cameraInput?.click();return}try{if(Capacitor.isNativePlatform()){const {Camera}=await import('@capacitor/camera');let permission=await Camera.checkPermissions();if(permission.camera!=='granted'){permission=await Camera.requestPermissions({permissions:['camera']});if(permission.camera!=='granted')throw new Error('Permissão de câmera não concedida. Ative a câmera nas configurações do aplicativo Android.')}}cameraStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});cameraVideoTrack=cameraStream.getVideoTracks()[0]||null;cameraVideo.srcObject=cameraStream;cameraPanel.hidden=false;let torch=false;try{torch=Boolean(cameraVideoTrack?.getCapabilities?.().torch)}catch{}if(flashControls){flashControls.hidden=false;const flashOn=flashControls.querySelector('[data-camera-flash="on"]');if(flashOn){flashOn.disabled=!torch;flashOn.title=torch?'Ligar flash':'Este dispositivo não disponibiliza controle de flash pelo navegador'}if(torch)await setCameraFlash(false)}if(cameraStatus)cameraStatus.textContent=torch?'Câmera pronta. Escolha com ou sem flash e capture várias fotos.':'Câmera pronta. Flash indisponível nesta câmera; a opção sem flash está selecionada.';await cameraVideo.play()}catch(error){cameraPanel.hidden=true;if(cameraStatus)cameraStatus.textContent='A câmera não abriu. Selecione uma foto da galeria.';toast('Não foi possível abrir a câmera neste dispositivo.');cameraInput?.click()}};cameraPanel?.querySelectorAll('[data-camera-flash]')?.forEach(button=>button.addEventListener('click',()=>void setCameraFlash(button.dataset.cameraFlash==='on')));cameraPanel?.querySelector('[data-camera-close]')?.addEventListener('click',stopPhotoCapture);cameraPanel?.querySelector('[data-camera-capture]')?.addEventListener('click',()=>{if(!cameraVideo?.videoWidth){if(cameraStatus)cameraStatus.textContent='Aguarde a câmera ficar pronta.';return}const canvas=document.createElement('canvas');const sourceWidth=cameraVideo.videoWidth,sourceHeight=cameraVideo.videoHeight,maxDimension=1600,scale=Math.min(1,maxDimension/Math.max(sourceWidth,sourceHeight));canvas.width=Math.max(1,Math.round(sourceWidth*scale));canvas.height=Math.max(1,Math.round(sourceHeight*scale));canvas.getContext('2d',{alpha:false}).drawImage(cameraVideo,0,0,canvas.width,canvas.height);canvas.toBlob(blob=>{if(!blob){toast('Não foi possível capturar a foto.');return}const file=new File([blob],'captura-'+Date.now()+'.jpg',{type:'image/jpeg',lastModified:Date.now()});void addSelectedPhotos([file]);if(cameraStatus)cameraStatus.textContent='Foto capturada e otimizada para economizar armazenamento. Você pode tirar outra ou concluir.'},'image/jpeg',0.8)});form?.querySelector('[data-photo-pick]')?.addEventListener('click',()=>photoInput?.click());form?.querySelector('[data-photo-camera]')?.addEventListener('click',()=>{void startPhotoCapture()});photoInput?.addEventListener('change',()=>{void addSelectedPhotos(photoInput.files);photoInput.value=''});cameraInput?.addEventListener('change',()=>{void addSelectedPhotos(cameraInput.files);cameraInput.value=''});previewNode?.addEventListener('click',event=>{const remove=event.target.closest('[data-remove-staged-photo]');if(!remove)return;stagedPhotos.splice(Number(remove.dataset.removeStagedPhoto),1);renderPhotoPreviews();if(photoStatus)photoStatus.textContent=stagedPhotos.length?stagedPhotos.length+' foto(s) pronta(s) para salvar.':''});dialog.addEventListener('close',()=>{stopPhotoCapture();revokePreviews();stagedPhotos=[];photoProgress&&(photoProgress.hidden=true);if(photoStatus)photoStatus.textContent=''},{once:true});const birthdayInput=$('#f-birthday');birthdayInput?.addEventListener('input',()=>{const digits=birthdayInput.value.replace(/\D/g,'').slice(0,8);birthdayInput.value=digits.length>4?digits.slice(0,2)+'/'+digits.slice(2,4)+'/'+digits.slice(4):digits.length>2?digits.slice(0,2)+'/'+digits.slice(2):digits});const cpf=$('#f-cpf_digits');if(cpf){cpf.addEventListener('input',()=>{clearTimeout(cpfCheckTimer);if(!item){allowDuplicateName=false;nameVerified=false}verifiedCpf='';const digits=cpf.value.replace(/\D/g,'');if(digits.length!==11){cpfCheckToken++;if(!item)setDuplicateWarning(null);return}const token=++cpfCheckToken;if(!item)lockDuplicateForm(true);if(duplicateNotice&&!item){duplicateNotice.hidden=false;duplicateNotice.innerHTML='<div><strong>Verificando o CPF…</strong></div>'}cpfCheckTimer=setTimeout(()=>{if(token===cpfCheckToken)void checkDuplicateCpf(digits)},220)});cpf.addEventListener('blur',()=>{const digits=cpf.value.replace(/\D/g,'');clearTimeout(cpfCheckTimer);if(!digits){cpfCheckToken++;if(!item)setDuplicateWarning(null);return}if(digits.length!==11){cpfCheckToken++;if(!item)setDuplicateWarning(null);toast('O CPF deve conter exatamente 11 números.');return}void checkDuplicateCpf(digits)})}const nameInput=form?.querySelector('#f-full_name');const maybeAdvanceIdentity=()=>{const digits=cpf?.value.replace(/\D/g,'')||'',name=nameInput?.value.trim();if(kind==='person'&&!item&&name&&wizardCurrent===0&&((digits.length===11&&verifiedCpf===digits)||(!digits&&(allowDuplicateName||nameVerified)))){showWizardStep(1);focusSmartPhotoField()}};if(nameInput&&!item){nameInput.addEventListener('input',()=>{allowDuplicateName=false;nameVerified=false;if(!cpf?.value.replace(/\D/g,''))setDuplicateWarning(null);maybeAdvanceIdentity()});nameInput.addEventListener('blur',async()=>{if(cpf?.value.replace(/\D/g,'')||allowDuplicateName)return;const name=nameInput.value.trim();if(!name)return;try{const matches=await lookupSimilarPeople(name,$('#f-birthday')?.value||'', $('#f-rg')?.value||'');if(matches.length)setDuplicateWarning(matches,'name');else{setDuplicateWarning(null);if(!cpf?.value.replace(/\D/g,'')){nameVerified=true;maybeAdvanceIdentity()}}}catch(error){toast(msg(error))}});}if(options.smartEntry&&!item&&kind==='person'){const initialCpf=cpf?.value.replace(/\D/g,'')||'',initialName=nameInput?.value.trim()||'';if(options.allowSimilarNameDuplicate){nameVerified=true;maybeAdvanceIdentity()}else if(initialCpf.length===11){void checkDuplicateCpf(initialCpf)}else if(initialName){void lookupSimilarPeople(initialName,$('#f-birthday')?.value||'', $('#f-rg')?.value||'').then(matches=>{if(matches.length)setDuplicateWarning(matches,'name');else{nameVerified=true;maybeAdvanceIdentity()}}).catch(error=>toast(msg(error)))}}let recordSaveInProgress=false;$('#recordForm').onsubmit=async e=>{e.preventDefault();if(recordSaveInProgress)return;recordSaveInProgress=true;const form=e.currentTarget,saveButton=form.querySelector('[type="submit"]')||document.querySelector('[form="recordForm"][type="submit"]');const originalSaveLabel=saveButton?.textContent||'Salvar';if(saveButton){saveButton.disabled=true;saveButton.setAttribute('aria-busy','true');saveButton.textContent='Salvando…'}try{const fd=new FormData(form),values=Object.fromEntries(fd.entries()),files=stagedPhotos.map(entry=>entry.file);if(typeof values.notes==='string')values.notes=preserveRecordText(values.notes);let smartSavedId=item?.id||'';if(kind==='person'&&values.full_name)values.full_name=formatPersonName(values.full_name);delete values.editCoverPhoto;delete values.newCoverPhoto;const initialPersonId=kind==='vehicle'&&!item?String(values.initialPersonId||options.initialPersonId||''):'';delete values.initialPersonId;let associationIssue='',identitySuggestionSubmitted=false,characteristicsSuggestionSubmitted=false,vehiclePlateSuggestionSubmitted=false;const plateInput=form.querySelector('[name="plate"]');if(plateInput)plateInput.addEventListener('input',()=>{plateInput.value=plateInput.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,7)});if(files.length>10){toast('Adicione no máximo 10 fotos por vez.');return}if(files.some(file=>file.size>5242880||!['image/jpeg','image/png','image/webp'].includes(file.type))){toast('Cada foto deve ser JPG, PNG ou WebP e ter até 5 MB.');return}const pendingPhotoDeletes=item&&isAdmin()?form.querySelectorAll('[data-edit-delete-photo]:checked').length:0;if(pendingPhotoDeletes&&!confirm('Excluir '+pendingPhotoDeletes+' foto(s) deste cadastro? Elas sairão da galeria agora, ficarão privadas por 60 dias e depois serão apagadas definitivamente.'))return;delete values.photos;delete values.cameraPhotos;if(kind==='person'){const addresses=[...form.querySelectorAll('[name="addressEntry"]')].map(input=>input.value.trim()).filter(Boolean);values.address_primary=addresses[0]||'';values.address_secondary=addresses[1]||'';values.additional_addresses=addresses.slice(2);delete values.addressEntry}values.updated_by=state.session.user.id;if(!navigator.onLine&&kind==='person'&&item&&!isAdmin()&&String(values.characteristics||'')!==String(item.characteristics||'')){toast('Para enviar características à aprovação, conecte-se à internet.');return}if(!navigator.onLine){const offlineSaved=await saveRecordOffline({kind,item,values,files,form,options,initialPersonId});dialog.close();state.page=offlineSaved.entity==='people'?'people':'vehicles';state.selected=null;state.query='';state.searchInput='';saveLastView();toast('Cadastro salvo neste aparelho. Será sincronizado quando a internet voltar.'+(offlineSaved.photoFailures?' '+offlineSaved.photoFailures+' foto(s) não entraram na fila offline.':'')+(offlineSaved.associationFailed?' A associação do veículo não entrou na fila e precisa ser feita quando houver conexão.':''));if(typeof options.onSaved==='function')await options.onSaved(kind,offlineSaved.id);else await loadPage();return}if(kind==='person'){const cpf=String(values.cpf_digits||'').replace(/\D/g,'');if(cpf&&cpf.length!==11){toast('O CPF deve conter exatamente 11 números.');return}values.cpf_digits=cpf||null;const parsedBirthday=parseBirthdayInput(values.birthday);if(parsedBirthday===false){toast('Informe uma data válida no formato DD/MM/AAAA.');$('#f-birthday')?.focus();return}values.birthday=parsedBirthday;if(item&&cpf&&cpf!==String(item.cpf_digits||'').replace(/\D/g,'')){const {data:duplicates,error:cpfError}=await state.client.from('people').select('id,full_name,rg,birthday,cpf_digits,registration').eq('cpf_digits',cpf).neq('id',item.id).limit(8);if(cpfError){toast(msg(cpfError));return}if(duplicates?.length){setDuplicateWarning(duplicates,'cpf');toast('Este CPF já pertence a outro indivíduo.');$('#f-cpf_digits')?.focus();return}}if(!item&&cpf){const {data,error}=await state.client.from('people').select('id,full_name,rg,birthday,cpf_digits,registration').eq('cpf_digits',cpf).limit(8);if(error){toast(msg(error));return}if(data?.length){setDuplicateWarning(data,'cpf');return}}if(!item&&!cpf){const name=String(values.full_name||'').trim();let similar=[];try{similar=await lookupSimilarPeople(name,values.birthday||'',values.rg||'')}catch(error){toast(msg(error));return}if(similar.length&&!allowDuplicateName){setDuplicateWarning(similar,'name');return}}if(item){if(!isAdmin()){const proposedName=String(values.full_name||'').trim(),proposedCpf=values.cpf_digits||null;identitySuggestionSubmitted=proposedName!==String(item.full_name||'')||proposedCpf!==String(item.cpf_digits||'');if(identitySuggestionSubmitted){const {error:proposalError}=await state.client.rpc('submit_person_identity_change_proposal',{p_person_id:item.id,p_full_name:proposedName,p_cpf_digits:proposedCpf});if(proposalError){toast(msg(proposalError));return}delete values.full_name;delete values.cpf_digits}const proposedCharacteristics=String(values.characteristics||'').trim();characteristicsSuggestionSubmitted=proposedCharacteristics!==String(item.characteristics||'').trim();if(characteristicsSuggestionSubmitted){const {error:characteristicsError}=await state.client.rpc('submit_person_characteristics_change_proposal',{p_person_id:item.id,p_characteristics:proposedCharacteristics});if(characteristicsError){toast(msg(characteristicsError));return}delete values.characteristics}}if(Object.keys(values).some(key=>key!=='updated_by')){const {data:savedPerson,error}=await state.client.from('people').update(values).eq('id',item.id).select('id').maybeSingle();if(error){toast(identitySuggestionSubmitted?'Sugestão enviada, mas os demais dados não foram salvos: '+msg(error):msg(error));return}if(!savedPerson?.id){toast('O banco não confirmou a alteração. Verifique seu acesso e tente novamente.');return}}for(const file of files)if(!await uploadPhoto('people',item.id,file))photoUploadFailed=true}else{values.created_by=state.session.user.id;const {data,error}=await state.client.from('people').insert(values).select('id').single();if(!error)smartSavedId=data.id;if(error){if(error.code==='23505'&&cpf){const {data:duplicates, error:lookupError}=await state.client.from('people').select('id,full_name,rg,birthday,cpf_digits,registration').eq('cpf_digits',cpf).limit(8);if(!lookupError&&duplicates?.length){setDuplicateWarning(duplicates,'cpf');return}toast('Já existe um cadastro com este CPF. Abra o cadastro existente para editar.');return}toast(msg(error));return}const photosSaved=await uploadInitialPhotos('people',data.id,files,form,(current,total)=>{if(photoProgress){photoProgress.hidden=false;photoProgress.max=total;photoProgress.value=current}if(photoStatus)photoStatus.textContent='Enviando foto '+current+' de '+total+'…'});if(!photosSaved)photoUploadFailed=true;if(photoProgress)photoProgress.hidden=true;if(photoStatus&&files.length)photoStatus.textContent=photosSaved?'Envio de fotos concluído.':'Uma ou mais fotos falharam; tente adicioná-las novamente pela edição.';scheduleCityPhotoPrefetch()}}else{values.plate=normalizePlate(values.plate);if(!isValidPlate(values.plate)){toast('A placa deve seguir o padrão AAA0000 ou AAA0A00.');return}let plateLookup={found:matchedVehicle,error:null};if(!item){plateLookup=await lookupExistingVehicle();if(plateLookup.error){toast(msg(plateLookup.error));return}}const existingVehicle=item||plateLookup.found||matchedVehicle||null;vehicleWasMatched=Boolean(!item&&existingVehicle);let savedVehicleId='';if(existingVehicle){savedVehicleId=existingVehicle.id;if(item){if(!isAdmin()&&values.plate!==String(item.plate||'')){const {error:proposalError}=await state.client.rpc('submit_vehicle_plate_change_proposal',{p_vehicle_id:item.id,p_plate:values.plate});if(proposalError){toast(msg(proposalError));return}delete values.plate;vehiclePlateSuggestionSubmitted=true}const {data:savedVehicle,error}=await state.client.from('vehicles').update(values).eq('id',savedVehicleId).select('id').maybeSingle();if(error){toast(vehiclePlateSuggestionSubmitted?'Sugestão de placa enviada, mas os demais dados não foram salvos: '+msg(error):error.code==='23505'?'Já existe um veículo cadastrado com esta placa.':msg(error));return}if(!savedVehicle?.id){toast('O banco não confirmou a alteração. Verifique seu acesso e tente novamente.');return}for(const file of files)if(!await uploadPhoto('vehicles',savedVehicleId,file))photoUploadFailed=true}else if(!initialPersonId){toast('Este veículo já está cadastrado. Nenhum novo registro foi criado. Abra o cadastro existente para conferir ou associar uma pessoa.');return}}else{values.created_by=state.session.user.id;const {data,error}=await state.client.from('vehicles').insert(values).select('id').single();if(error){if(error.code==='23505'){const duplicate=await lookupExistingVehicle();if(duplicate.found){matchedVehicle=duplicate.found;vehicleWasMatched=true;if(vehicleMatchPanel)vehicleMatchPanel.innerHTML='<div><strong>'+esc(duplicate.found.plate)+'</strong><span>'+esc([duplicate.found.make,duplicate.found.model,duplicate.found.color].filter(Boolean).join(' · '))+'</span></div><button class="button secondary small" type="button" data-open-vehicle="'+esc(duplicate.found.id)+'">Abrir cadastro</button>';toast('A placa já foi cadastrada. Abra o registro existente; nenhum dado foi sobrescrito.');return}}toast(msg(error));return}savedVehicleId=data.id;smartSavedId=data.id;if(initialPersonId){const {error:linkError}=await state.client.from('person_vehicle_links').insert({person_id:initialPersonId,vehicle_id:savedVehicleId,relation:options.initialRelation||'driver',notes:'',created_by:state.session.user.id});if(linkError)associationIssue=msg(linkError)}if(files.length){const photosSaved=await uploadInitialPhotos('vehicles',savedVehicleId,files,form,(current,total)=>{if(photoProgress){photoProgress.hidden=false;photoProgress.max=total;photoProgress.value=current}if(photoStatus)photoStatus.textContent='Enviando foto '+current+' de '+total+'…'});if(!photosSaved)photoUploadFailed=true;if(photoProgress)photoProgress.hidden=true;if(photoStatus&&files.length)photoStatus.textContent=photosSaved?'Envio de fotos concluído.':'Uma ou mais fotos falharam; tente adicioná-las novamente pela edição.'}scheduleCityPhotoPrefetch()}if(initialPersonId&&existingVehicle){const relation=options.initialRelation||'driver';const {data:existingLink,error:linkLookupError}=await state.client.from('person_vehicle_links').select('id').eq('person_id',initialPersonId).eq('vehicle_id',savedVehicleId).eq('relation',relation).eq('active',true).maybeSingle();if(linkLookupError)associationIssue=msg(linkLookupError);else if(!existingLink){const {error:linkError}=await state.client.from('person_vehicle_links').insert({person_id:initialPersonId,vehicle_id:savedVehicleId,relation,notes:'',created_by:state.session.user.id});if(linkError)associationIssue=msg(linkError)}if(files.length){for(const file of files){const saved=await uploadPhoto('vehicles',savedVehicleId,file,false);if(!saved)photoUploadFailed=true}}}}if(item&&!await applyPhotoEdits(kind==='person'?'people':'vehicles',item,form))return;dialog.close();toast(photoUploadFailed?'Cadastro salvo, mas uma ou mais fotos não foram enviadas. Tente novamente na edição.':associationIssue?'Veículo salvo, mas não foi possível associar o condutor: '+associationIssue:identitySuggestionSubmitted?'Alterações salvas e sugestão de nome/CPF enviada ao administrador.':vehiclePlateSuggestionSubmitted?'Demais alterações salvas; sugestão da placa enviada ao administrador.':(item||vehicleWasMatched)?'Alterações salvas.':'Cadastro incluído.');if(typeof options.onSaved==='function'){await options.onSaved(kind,smartSavedId||item?.id||'');return}if(initialPersonId)await openPerson(initialPersonId);else if(item){if(kind==='person')await openPerson(item.id);else await openVehicle(item.id)}else await loadPage()}catch(error){toast('Falha ao salvar. Seus dados continuam na tela. '+msg(error))}finally{recordSaveInProgress=false;if(saveButton?.isConnected){saveButton.disabled=false;saveButton.removeAttribute('aria-busy');saveButton.textContent=originalSaveLabel}}};}
async function uploadInitialPhotos(entity,id,files,form,onProgress=()=>{}){const selected=Number(form.querySelector('[name="newCoverPhoto"]:checked')?.value??0),ordered=files.map((file,index)=>({file,index})).sort((a,b)=>(a.index===selected?-1:0)-(b.index===selected?-1:0));let success=true;for(const [index,item] of ordered.entries()){onProgress(index+1,ordered.length);const saved=await uploadPhoto(entity,id,item.file,index===0);if(!saved)success=false}return success}
async function uploadPhoto(entity,id,file,forceCover=false,neverCover=false){return await uploadPhotoToDrive(entity,id,file,forceCover,neverCover)}
async function removeUnreferencedPhotoFiles(paths){const candidates=[...new Set((paths||[]).filter(path=>path&&!externalPhotoUrl(path)))];return{removed:0,kept:candidates.length,queued:candidates.length>0,error:false}}
async function applyPhotoEdits(entity,record,form){const deleted=[...form.querySelectorAll('[data-edit-delete-photo]:checked')].map(input=>input.dataset.deletePath).filter(Boolean),requestedPath=form.querySelector('[name="editCoverPhoto"]:checked')?.dataset.editCoverPath;if(deleted.length){const {data,error}=await state.client.rpc('delete_record_photos',{p_entity:entity,p_entity_id:record.id,p_photo_paths:[...new Set(deleted)]});if(error){toast('Não foi possível excluir as fotos: '+msg(error));return false}dashboardPhotoStatsAt=0;await clearPhotoCache(state.session.user.id);const result=await removeUnreferencedPhotoFiles(Array.isArray(data)?data:deleted);if(result.error)toast('As fotos saíram da galeria, mas não foi possível confirmar a retenção segura. Avise o administrador.');else if(result.queued)toast('Fotos removidas da galeria. Arquivos sem outros vínculos ficam guardados por 60 dias e depois são apagados automaticamente.')}if(isAdmin()&&requestedPath){const current=await galleryPhotos(entity,{...record,photo_path:undefined}),cover=current.find(photo=>photo.photo_path===requestedPath)||current.find(photo=>photo.is_cover)||current[0]||null;const {error:clearError}=await state.client.from('record_photos').update({is_cover:false}).eq('entity',entity).eq('entity_id',record.id);if(clearError){toast(msg(clearError));return false}if(cover?.id){const {error}=await state.client.from('record_photos').update({is_cover:true}).eq('id',cover.id);if(error){toast(msg(error));return false}}const {error:recordError}=await state.client.from(entity).update({photo_path:cover?.photo_path||null,updated_by:state.session.user.id}).eq('id',record.id);if(recordError){toast(msg(recordError));return false}}if(deleted.length){dashboardPhotoStatsAt=0;await clearPhotoCache(state.session.user.id)}return true}async function setPhotoCover(entity,id,photoId,photoPath){if(!isAdmin()||!photoId)return;const {error:clearError}=await state.client.from('record_photos').update({is_cover:false}).eq('entity',entity).eq('entity_id',id);if(clearError){toast(msg(clearError));return}const {error}=await state.client.from('record_photos').update({is_cover:true}).eq('id',photoId);if(error){toast(msg(error));return}const {error:updateError}=await state.client.from(entity).update({photo_path:photoPath,updated_by:state.session.user.id}).eq('id',id);if(updateError){toast(msg(updateError));return}if(entity==='people')await openPerson(id);else await openVehicle(id)}
async function setPhotoCrop(id,value,image,button){if(!isAdmin())return false;const crop=parsePhotoCrop(value);if(!id||!crop)return false;const serialized=crop.position+(crop.scale>1?'|z='+crop.scale.toFixed(2):'');const {data,error}=await state.client.from('record_photos').update({crop_position:serialized}).eq('id',id).select('id,crop_position').maybeSingle();if(error){toast(msg(error));return false}if(!data?.id){toast('O servidor não confirmou a gravação do enquadramento. Verifique sua permissão e tente novamente.');return false}await persistCardPhotoCrop(id,serialized);if(image){image.style.objectPosition=crop.position;image.style.transform='scale('+crop.scale+')'}if(button)button.dataset.photoPosition=serialized;toast('Enquadramento salvo permanentemente.');return true}
function startInlinePhotoCrop(button){const card=button.closest('.edit-photo-card'),image=card?.querySelector('.edit-photo-image img'),controls=card?.querySelector('[data-crop-inline-controls]');if(!card||!image||!controls||card.dataset.photoEditing)return;const id=button.dataset.photoCropOpen,original=card.dataset.photoCropPosition||'50% 50%',parsed=parsePhotoCrop(original),parts=parsed.position.match(/([\d.]+)%\s+([\d.]+)%/),crop={x:Number(parts?.[1]||50),y:Number(parts?.[2]||50),scale:parsed.scale},clamp=(value,min,max)=>Math.max(min,Math.min(max,value));const render=()=>{image.style.objectPosition=crop.x.toFixed(2)+'% '+crop.y.toFixed(2)+'%';image.style.transform='scale('+crop.scale.toFixed(2)+')'};card.dataset.photoEditing='true';card.classList.add('crop-editing');button.hidden=true;controls.hidden=false;render();let pointers=new Map(),lastDistance=0,lastX=0,lastY=0;const overflow=()=>{const rect=image.parentElement.getBoundingClientRect(),width=image.naturalWidth||rect.width,height=image.naturalHeight||rect.height,cover=Math.max(rect.width/width,rect.height/height)*crop.scale;return{x:Math.max(0,width*cover-rect.width),y:Math.max(0,height*cover-rect.height)}};const distance=()=>{const points=[...pointers.values()];return points.length>1?Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y):0};const down=event=>{if(event.pointerType==='mouse'&&event.button!==0)return;pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});if(pointers.size===1){lastX=event.clientX;lastY=event.clientY}else lastDistance=distance();image.setPointerCapture?.(event.pointerId);event.preventDefault()};const move=event=>{if(!pointers.has(event.pointerId))return;pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});if(pointers.size>1){const next=distance();if(lastDistance>0&&next>0)crop.scale=clamp(crop.scale*next/lastDistance,1,3);lastDistance=next;render();return}const dx=event.clientX-lastX,dy=event.clientY-lastY;lastX=event.clientX;lastY=event.clientY;const excess=overflow();if(excess.x)crop.x=clamp(crop.x-dx/excess.x*100,0,100);if(excess.y)crop.y=clamp(crop.y-dy/excess.y*100,0,100);render()};const up=event=>{pointers.delete(event.pointerId);lastDistance=0};const wheel=event=>{event.preventDefault();crop.scale=clamp(crop.scale+(event.deltaY<0?.08:-.08),1,3);render()};image.addEventListener('pointerdown',down);image.addEventListener('pointermove',move);image.addEventListener('pointerup',up);image.addEventListener('pointercancel',up);image.addEventListener('wheel',wheel,{passive:false});const cleanup=()=>{image.removeEventListener('pointerdown',down);image.removeEventListener('pointermove',move);image.removeEventListener('pointerup',up);image.removeEventListener('pointercancel',up);image.removeEventListener('wheel',wheel);delete card.dataset.photoEditing;card.classList.remove('crop-editing');controls.hidden=true;button.hidden=false};card.querySelector('[data-crop-inline-cancel]')?.addEventListener('click',()=>{const old=parsePhotoCrop(original);image.style.objectPosition=old.position;image.style.transform='scale('+old.scale+')';cleanup()},{once:true});card.querySelector('[data-crop-inline-save]')?.addEventListener('click',async event=>{const value=crop.x.toFixed(2)+'% '+crop.y.toFixed(2)+'%|z='+crop.scale.toFixed(2),save=event.currentTarget;save.disabled=true;if(await setPhotoCrop(id,value,image,button)){card.dataset.photoCropPosition=value;cleanup()}else save.disabled=false},{once:true})}
async function restoreRevision(id){if(!confirm('Restaurar os dados anteriores desta versão? O estado atual ficará registrado no histórico.'))return;const {error}=await state.client.rpc('admin_revert_revision',{revision_id:Number(id)});if(error){toast(msg(error));return}toast('Versão restaurada e registrada.');await renderHistory()}
async function deactivateLink(id){if(!confirm('Desativar esta associação?'))return;const {error}=await state.client.from('person_vehicle_links').update({active:false}).eq('id',id);if(error){toast(msg(error));return}toast('Associação desativada.');const detail=state.selected;if(state.page==='people')await openPerson(detail);else await openVehicle(detail)}
$('#mainContent').addEventListener('click',async e=>{const crosscheckPerson=e.target.closest('[data-crosscheck-open-person]');if(crosscheckPerson){e.preventDefault();await openPerson(crosscheckPerson.dataset.crosscheckOpenPerson,false,false,true);return}const card=e.target.closest('[data-open-person]');if(!card)return;e.preventDefault();await openRecordFromUI('people',card.dataset.openPerson,{saveView:false,popup:true,element:card,seedRecord:captureRecordPreviewFromElement(card,'people')})});
$('#mainContent').addEventListener('keydown',async e=>{if(e.key!=='Enter'&&e.key!==' ')return;const personCard=e.target.closest('[data-open-person]');if(personCard){e.preventDefault();await openRecordFromUI('people',personCard.dataset.openPerson,{saveView:false,popup:true,element:personCard,seedRecord:captureRecordPreviewFromElement(personCard,'people')});return}const vehicleCard=e.target.closest('[data-open-vehicle]');if(vehicleCard){e.preventDefault();await openRecordFromUI('vehicles',vehicleCard.dataset.openVehicle,{element:vehicleCard,seedRecord:captureRecordPreviewFromElement(vehicleCard,'vehicles')})}});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&$('#drawer')?.classList.contains('open'))closeDrawer()});
document.addEventListener('click',async e=>{if(state.drawerHistory&&$('#drawer')?.classList.contains('open')&&!e.target.closest('#drawer')&&!e.target.closest('#menuToggle')&&!e.target.closest('[data-page]'))closeDrawer();const vehicleSearchButton=e.target.closest('#searchButton');if(vehicleSearchButton){void state.runVehicleSearch?.();return}const exportButton=e.target.closest('[data-export-records]');if(exportButton){await exportRecords(exportButton.dataset.exportRecords,exportButton);return}const letter=e.target.closest('[data-letter]');if(letter){state.letter=letter.dataset.letter;state.listPage=0;await loadRecords();await renderRecords();return}const listPage=e.target.closest('[data-list-page]');if(listPage){state.listPage=Math.max(0,Number(listPage.dataset.listPage)||0);await loadRecords();await renderRecords();return}const teamPageButton=e.target.closest('[data-team-page]');if(teamPageButton&&!teamPageButton.hasAttribute('data-page')){state.teamPage=teamPageButton.dataset.teamPage||'authorize';await renderTeam();return}const smartKind=e.target.closest('[data-smart-kind]');if(smartKind){document.querySelectorAll('[data-smart-kind]').forEach(button=>{const active=button===smartKind;button.classList.toggle('active',active);button.classList.toggle('secondary',!active)});const input=$('#smartText');if(input)input.placeholder=smartKind.dataset.smartKind==='vehicle'?'Ex.: Placa ABC1D23; marca Honda; modelo CG 160 Fan; cor vermelha; observações.':'Ex.: Nome, CPF, RG, nascimento, endereço completo e anotações do indivíduo.';$('#smartResult').innerHTML='';return}const smartExample=e.target.closest('[data-smart-example]');if(smartExample){const kind=smartExample.dataset.smartExample,examples={person:'Nome: Maria Aparecida de Souza; CPF: 111.111.111-11 (exemplo); RG: 12.345.678-9; nascimento: 10/05/1985; endereço: Rua das Flores, 123, Centro, Lençóis Paulista; anotações: abordada para verificação.',vehicle:'Placa: ABC1D23; marca: Honda; modelo: CG 160 Fan; cor: vermelha; anotações: exemplo para substituir pelos dados observados.'};document.querySelectorAll('[data-smart-kind]').forEach(button=>{const active=button.dataset.smartKind===kind;button.classList.toggle('active',active);button.classList.toggle('secondary',!active)});const input=$('#smartText');if(input){input.value=examples[kind]||'';input.placeholder=kind==='vehicle'?'Ex.: Placa ABC1D23; marca Honda; modelo CG 160 Fan; cor vermelha; observações.':'Ex.: Nome, CPF, RG, nascimento, endereço completo e anotações do indivíduo.';input.focus()}$('#smartResult').innerHTML='';return}if(e.target.closest('#smartAnalyze')){try{await analyzeSmartEntry()}catch(error){toast(msg(error))}return}const bundleConfirm=e.target.closest('#smartBundleConfirm');if(bundleConfirm){bundleConfirm.disabled=true;try{await continueSmartBundle()}catch(error){toast(msg(error))}finally{bundleConfirm.disabled=false}return}const smartContinue=e.target.closest('[data-smart-continue]');if(smartContinue){try{await continueSmartEntry(smartContinue.dataset.smartContinue)}catch(error){toast(msg(error))}return}const smartExisting=e.target.closest('[data-smart-existing]');if(smartExisting){try{await openSmartExisting(smartExisting.dataset.smartExisting,smartExisting.dataset.smartEntity)}catch(error){toast(msg(error))}return}const duplicateDecision=e.target.closest('[data-duplicate-decision]');if(duplicateDecision){try{await reviewDuplicatePair(duplicateDecision.closest('[data-duplicate-pair]'),duplicateDecision.dataset.duplicateDecision)}catch(error){toast(msg(error))}return}const smartOpen=e.target.closest('[data-smart-open]');if(smartOpen){if(smartOpen.dataset.smartEntity==='vehicles')await openVehicle(smartOpen.dataset.smartOpen);else await openPerson(smartOpen.dataset.smartOpen);return}if(e.target.closest('[data-open-operator-tour]')){closeDrawer();maybeShowOperatorTour(state.session?.user?.id,state.profile?.role,true);return}const mapsButton=e.target.closest('[data-open-lencois-maps]');if(mapsButton){e.preventDefault();if(!canUseLencoisMaps()){toast('Este recurso está disponível somente para Lençóis Paulista.');return}try{const {Browser}=await import('@capacitor/browser');if(Capacitor.isNativePlatform())await Browser.open({url:LENCOIS_MAPS_URL});else{const tab=window.open(LENCOIS_MAPS_URL,'_blank');if(tab)tab.opener=null;else toast('O navegador bloqueou a abertura dos mapas. Permita pop-ups e tente novamente.')}}catch(error){toast('Não foi possível abrir os mapas de Lençóis Paulista: '+msg(error))}return}const senatranButton=e.target.closest('[data-open-senatran]');if(senatranButton){e.preventDefault();await openSenatranApp();return}const p=e.target.closest('[data-page]');if(p?.dataset.page==='bnmp'&&!Capacitor.isNativePlatform()){e.preventDefault();const bnmpTab=window.open(BNMP_PORTAL_URL,'_blank');if(bnmpTab)bnmpTab.opener=null;else toast('O navegador bloqueou a nova aba. Permita pop-ups para este site e tente novamente.');return}if(p){clearWarrantPdfPickerResume();if(state.drawerHistory){state.drawerHistory=false;history.replaceState({cadastroRoute:true},'',location.href)}if(state.page!==p.dataset.page||state.selected)pushAppRoute();state.searchRequest++;clearTimeout(state.searchTimer);state.page=p.dataset.page;if(state.page==='smart')state.smartInitialKind=p.dataset.smartPageKind||(state.page==='vehicles'?'vehicle':'person');if(state.page==='team')state.teamPage=p.dataset.teamPage||'authorize';state.selected=null;state.query='';state.searchInput='';$('#drawer').classList.remove('open');const backdrop=$('#drawerBackdrop');if(backdrop)backdrop.hidden=true;$('#menuToggle')?.setAttribute('aria-expanded','false');await loadPage();return}if(e.target.closest('#menuToggle'))return;if(e.target.closest('#signOut')){await state.client.auth.signOut();return}if(e.target.closest('[data-close]')){$('#recordDialog').close();return}if(e.target.closest('#closePhoto')){$('#photoDialog').close();return}const copyInfo=e.target.closest('[data-copy-info]');if(copyInfo){e.stopPropagation();await copyToClipboard(copyInfo.dataset.copyInfo,(copyInfo.dataset.copyLabel||'Informação')+' copiada.');return}const addMenuToggle=e.target.closest('[data-add-menu-toggle]');if(addMenuToggle){const menu=addMenuToggle.parentElement.querySelector('[data-add-menu]');if(menu)menu.hidden=!menu.hidden;return}const add=e.target.closest('[data-add]');if(add){const menu=add.closest('[data-add-menu]');if(menu)menu.hidden=true;await showForm(add.dataset.add);return}const cropOpen=e.target.closest('[data-photo-crop-open]');if(cropOpen){startInlinePhotoCrop(cropOpen);return}const cover=e.target.closest('[data-photo-cover]');if(cover){const entity=state.page==='people'?'people':'vehicles';await setPhotoCover(entity,state.selected,cover.dataset.photoCover,cover.dataset.photoPath);return}const carouselStep=e.target.closest('[data-carousel-step]');if(carouselStep){e.stopPropagation();const carousel=carouselStep.closest('[data-photo-carousel]');selectCarouselPhoto(carousel,Number(carousel.dataset.currentPhoto||0)+Number(carouselStep.dataset.carouselStep));return}const carouselToggle=e.target.closest('[data-carousel-toggle]');if(carouselToggle){const carousel=carouselToggle.closest('[data-photo-carousel]'),playing=carousel?.dataset.autoPlaying==='true';if(carousel){carousel.dataset.autoPlaying=playing?'false':'true';carouselToggle.textContent=playing?'▶':'Ⅱ';carouselToggle.setAttribute('aria-label',playing?'Retomar carrossel':'Pausar carrossel');carouselToggle.title=playing?'Retomar carrossel':'Pausar carrossel';carouselToggle.setAttribute('aria-pressed',String(!playing))}return}const carouselThumb=e.target.closest('[data-carousel-photo]');if(carouselThumb){e.stopPropagation();selectCarouselPhoto(carouselThumb.closest('[data-photo-carousel]'),Number(carouselThumb.dataset.carouselPhoto));return}const zoom=e.target.closest('[data-photo-zoom]');if(zoom){if(zoom.closest('[data-photo-editing]'))return;$('#photoPreview').src=zoom.dataset.photoZoom;showTrackedDialog($('#photoDialog'));return}const revoke=e.target.closest('[data-revoke-google]');if(revoke){if(!isAdmin()||!confirm('Excluir a autorização de '+revoke.dataset.revokeGoogle+'? A conta atual será bloqueada no aplicativo.'))return;revoke.disabled=true;try{await invokeUserAdmin({action:'revoke-google',email:revoke.dataset.revokeGoogle});toast('Acesso revogado para '+revoke.dataset.revokeGoogle+'.');await renderTeam()}catch(error){toast(msg(error))}finally{const active=[...document.querySelectorAll('[data-revoke-google]')].find(button=>button.dataset.revokeGoogle===revoke.dataset.revokeGoogle);if(active)active.disabled=false}return}const del=e.target.closest('[data-delete-record]');if(del){const [entity,id]=del.dataset.deleteRecord.split(':');await deleteRecord(entity,id);return}if(e.target.closest('[data-clear-history]')){await clearRevisionHistory();return}const ep=e.target.closest('[data-edit-person]');if(ep){const {data}=await state.client.from('people').select('*').eq('id',ep.dataset.editPerson).single();if(data)await showForm('person',data);return}const ev=e.target.closest('[data-edit-vehicle]');if(ev){const {data}=await state.client.from('vehicles').select('*').eq('id',ev.dataset.editVehicle).single();if(data)await showForm('vehicle',data);return}const unlinkFirst=e.target.closest('[data-unlink]');if(unlinkFirst){await deactivateLink(unlinkFirst.dataset.unlink);return}const ov=e.target.closest('[data-open-vehicle]');if(ov){const recordId=ov.dataset.openVehicle;if($('#recordDialog')?.open)$('#recordDialog').close();await openRecordFromUI('vehicles',recordId,{element:ov});return}if(e.target.closest('[data-back]')){if(state.routeStack.length&&history.state?.cadastroRoute)history.back();else{state.selected=null;await loadPage()}return}const lp=e.target.closest('[data-link-person]');if(lp){showLinkForm('person',lp.dataset.linkPerson);return}const lv=e.target.closest('[data-link-vehicle]');if(lv){showLinkForm('vehicle',lv.dataset.linkVehicle);return}const ap=e.target.closest('[data-archive-person]');if(ap){await archiveRecord('people',ap.dataset.archivePerson);return}const av=e.target.closest('[data-archive-vehicle]');if(av){await archiveRecord('vehicles',av.dataset.archiveVehicle);return}const moreHistory=e.target.closest('[data-load-more]');if(moreHistory){await renderHistory(false);return}const rev=e.target.closest('[data-revert]');if(rev){await restoreRevision(rev.dataset.revert);return}});
document.addEventListener('change',async e=>{const size=e.target.closest('#pageSize');if(size){state.listPageSize=Number(size.value)||30;state.listPage=0;await loadRecords();await renderRecords();return}const jump=e.target.closest('#pageJump');if(jump){state.listPage=Math.max(0,Number(jump.value)-1);await loadRecords();await renderRecords();return}const deletePhoto=e.target.closest('[data-edit-delete-photo]');if(deletePhoto){const card=deletePhoto.closest('.edit-photo-card'),cover=card?.querySelector('[name="editCoverPhoto"]');if(deletePhoto.checked&&cover?.checked){const fallback=[...document.querySelectorAll('[name="editCoverPhoto"]')].find(radio=>radio!==cover&&!radio.closest('.edit-photo-card')?.querySelector('[data-edit-delete-photo]:checked'));if(fallback)fallback.checked=true;else cover.checked=false}card?.classList.toggle('marked-for-deletion',deletePhoto.checked);return}const authorizedRole=e.target.closest('[data-authorized-role]');if(authorizedRole){const email=authorizedRole.dataset.authorizedRole,role=authorizedRole.value;authorizedRole.disabled=true;try{await invokeUserAdmin({action:'set-google-role',email,role});toast('Perfil base atualizado. Os perfis por cidade foram preservados.');await renderTeam()}catch(error){toast(msg(error));await renderTeam()}return}const select=e.target.closest('[data-role-user]');if(select){select.disabled=true;const result=['operator','admin'].includes(select.value)?await state.client.rpc('master_set_user_account_role',{p_user_id:select.dataset.roleUser,p_role:select.value}):await state.client.rpc('admin_set_user_role',{target_user_id:select.dataset.roleUser,target_role:select.value});if(result.error){toast(msg(result.error));await renderTeam();return}toast(['operator','admin'].includes(select.value)?'Perfil da conta atualizado. Para definir perfis diferentes em cada cidade, use Cidades e acessos.':'Privilégio atualizado.');await renderTeam()}});
document.addEventListener('click',async e=>{const button=e.target.closest('[data-delete-user]');if(!button||!isAdmin())return;const email=button.dataset.deleteEmail||'este usuário';if(!confirm('Excluir permanentemente a conta de '+email+'? O acesso será removido; os cadastros e fotos relacionados serão mantidos.'))return;button.disabled=true;try{await invokeUserAdmin({action:'delete',userId:button.dataset.deleteUser});toast('Conta de '+email+' excluída.');await renderTeam()}catch(error){toast(msg(error))}finally{const active=$('[data-delete-user="'+button.dataset.deleteUser+'"]');if(active)active.disabled=false}});if(!Capacitor.isNativePlatform()&&'serviceWorker' in navigator&&location.protocol!=='file:'){
  let updateReloadTimer=0;
  const updateIsBlocked=()=>!!document.querySelector('dialog[open],form:has(input:focus),form:has(textarea:focus),form:has(select:focus)');
  const applyAvailableUpdate=()=>{
    if(!state.appUpdatePending||document.visibilityState!=='visible'||updateIsBlocked())return;
    if(updateReloadTimer)clearTimeout(updateReloadTimer);
    updateReloadTimer=setTimeout(()=>{
      if(!state.appUpdatePending||document.visibilityState!=='visible'||updateIsBlocked())return;
      state.appUpdatePending=false;
      location.reload();
    },700);
  };
  const checkForAppUpdate=()=>navigator.serviceWorker.getRegistration().then(registration=>registration?.update()).catch(()=>{});
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(!navigator.serviceWorker.controller)return;
    state.appUpdatePending=true;
    applyAvailableUpdate();
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible'){void checkForAppUpdate();applyAvailableUpdate()}
  });
  window.addEventListener('focus',()=>{void checkForAppUpdate();applyAvailableUpdate()});
  document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('close',applyAvailableUpdate));
  new MutationObserver(applyAvailableUpdate).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
  let pwaRecoveryStarted=false;
  const recoverFromMissingAsset=async()=>{
    if(pwaRecoveryStarted)return;
    pwaRecoveryStarted=true;
    const recoveryKey='cadastro-pwa-recovery-v259';
    try{
      if(sessionStorage.getItem(recoveryKey)==='done'){
        const panel=document.getElementById('appBootFailure');
        if(panel){panel.hidden=false;panel.style.display='grid'}
        return;
      }
      sessionStorage.setItem(recoveryKey,'done');
    }catch{}
    try{
      const keys=await caches.keys();
      await Promise.all(keys.filter(key=>key.startsWith('cadastro-app-shell-')).map(key=>caches.delete(key)));
      const registration=await navigator.serviceWorker.getRegistration();
      await registration?.update().catch(()=>{});
    }catch(error){console.warn('Recuperação do cache PWA não concluída.',error)}
    if(navigator.onLine)location.reload();
    else{state.onlineFallbackPending=true;toast('Um arquivo do aplicativo foi atualizado. Conecte-se à internet e toque em Recarregar.')}
  };
  navigator.serviceWorker.addEventListener('message',event=>{
    if(event.data?.type==='OFFLINE_ASSET_MISSING')void recoverFromMissingAsset();
  });
  window.addEventListener('online',()=>{
    if(state.onlineFallbackPending){state.onlineFallbackPending=false;location.replace('https://tncykeyra.github.io/cadastro-individuos-app/')}
  });
  const registerAppWorker=()=>navigator.serviceWorker.register(import.meta.env.BASE_URL+'sw.js?v=201',{updateViaCache:'none'}).then(registration=>registration.update()).catch(()=>{});
  void registerAppWorker();
  window.addEventListener('online',()=>{void checkForAppUpdate()});
  window.addEventListener('pageshow',()=>{void checkForAppUpdate()});
  window.setInterval(()=>{if(document.visibilityState==='visible'){void checkForAppUpdate();applyAvailableUpdate()}},60*1000);
  window.addEventListener('focusout',applyAvailableUpdate,true);
}
async function initializeNativeAuthBridge(){
  if(!Capacitor.isNativePlatform())return;
  const [{App},{Browser}]=await Promise.all([import('@capacitor/app'),import('@capacitor/browser')]);
  const handleAuthUrl=async url=>{
    try{
      const callback=new URL(url);
      const code=callback.searchParams.get('code');
      if(code){
        const {error}=await state.client.auth.exchangeCodeForSession(code);
        if(error)throw error;
      }else{
        const params=new URLSearchParams(callback.hash.replace(/^#/,''));
        const access_token=params.get('access_token'),refresh_token=params.get('refresh_token');
        if(access_token&&refresh_token){
          const {error}=await state.client.auth.setSession({access_token,refresh_token});
          if(error)throw error;
        }else if(params.get('error_description')){
          throw new Error(params.get('error_description'));
        }
      }
      await Browser.close().catch(()=>{});
    }catch(error){console.error('Falha no retorno OAuth nativo.',error);toast('Não foi possível concluir o login Google: '+msg(error))}
  };
  await App.addListener('appUrlOpen',event=>{if(event?.url)void handleAuthUrl(event.url)});
  const launch=await App.getLaunchUrl();
  if(launch?.url)await handleAuthUrl(launch.url);
}

let appBootFinished=false,appBootTimer=null;
function setAppBootStage(message,hint='Aguarde enquanto validamos seu acesso.'){
 const screen=document.getElementById('appLoadingScreen');if(!screen||appBootFinished)return;
 const title=document.getElementById('appLoadingMessage'),detail=document.getElementById('appLoadingHint');
 if(title)title.textContent=message;if(detail)detail.textContent=hint;
}
function finishAppBoot(){
 if(appBootFinished)return;appBootFinished=true;clearTimeout(appBootTimer);
 const screen=document.getElementById('appLoadingScreen');if(!screen)return;
 screen.classList.add('is-leaving');setTimeout(()=>screen.remove(),220);
}
function failAppBoot(error){
 const screen=document.getElementById('appLoadingScreen');if(!screen)return;
 clearTimeout(appBootTimer);
 setAppBootStage('Não foi possível concluir o carregamento','Verifique a conexão e tente novamente. Sua sessão e seus dados locais foram preservados.');appBootFinished=true;
 const retry=document.getElementById('appLoadingRetry');if(retry)retry.hidden=false;
 console.error('Falha ao iniciar o Cadastro Criminal.',error);
}

async function initialize(){setAppBootStage('Preparando seu espaço de trabalho','Inicializando os recursos do aplicativo.');void openPhotoDb();if(!config.url||!config.key){frame('<div class="auth-wrap"><section class="auth-card"><div class="brand-mark auth-mark"><img src="'+appIconUrl+'" alt=""></div><h1>Cadastro Criminal</h1><p class="auth-caption">A interface está pronta para conectar ao banco em nuvem. Para ativar login e dados compartilhados, configure o projeto Supabase e as variáveis de ambiente seguindo o README.</p><div class="notice">Nenhum dado está sendo salvo neste aparelho. A conexão ao banco ainda não foi configurada.</div></section></div>')}else{setAppBootStage('Validando sessão','Verificando sua conta e as credenciais locais.');const native=Capacitor.isNativePlatform();state.client=createClient(config.url,config.key,{auth:{storage:window.localStorage,persistSession:true,autoRefreshToken:true,flowType:native?'pkce':'implicit',detectSessionInUrl:!native}});if(native)await initializeNativeAuthBridge();state.passwordSetup=/#.*type=(invite|recovery)/.test(location.hash);const {data:{session}}=await state.client.auth.getSession();state.session=session;state.client.auth.onAuthStateChange((event,newSession)=>{if(event==='INITIAL_SESSION')return;if(event==='TOKEN_REFRESHED'){if(newSession)state.session=newSession;return}const sameLoadedUser=!!newSession&&newSession.user?.id===state.session?.user?.id&&state.profile?.id===newSession.user.id&&state.cityContextReady;if(event==='SIGNED_IN'&&sameLoadedUser){state.session=newSession;return}if(event==='PASSWORD_RECOVERY')state.passwordSetup=true;setTimeout(()=>loadUser(newSession),0)});setAppBootStage('Carregando cidade e permissões','Validando o acesso aos dados da cidade atribuída.');await loadUser(session);if(navigator.onLine)void syncOfflineWork().catch(error=>console.warn('Sincronização offline inicial pendente.',error));setTimeout(()=>void refreshDriveConnectionAlert(),1500)}finishAppBoot()}

document.addEventListener('click',async event=>{const target=event.target instanceof Element?event.target:null;const button=target?.closest('[data-record-pdf]');if(!button)return;event.preventDefault();event.stopPropagation();if(button.dataset.shareBusy==='true')return;const [entity,id]=String(button.dataset.recordPdf||'').split(':');if(!['people','vehicles'].includes(entity)||!id){toast('Não foi possível identificar o cadastro para compartilhar.');return}const label=button.querySelector('.people-share-button-label')||button.querySelector('span');const originalLabel=label?.textContent||'Compartilhar';const updateProgress=message=>{if(button.isConnected&&label)label.textContent=message};button.dataset.shareBusy='true';button.disabled=true;button.setAttribute('aria-busy','true');updateProgress('Preparando…');try{await generateRecordPdf(entity,id,updateProgress)}finally{if(button.isConnected){button.dataset.shareBusy='false';button.disabled=false;button.removeAttribute('aria-busy');updateProgress(originalLabel)}}},true);

document.addEventListener('input',event=>{
  const personSearch=event.target.closest?.('[data-warrant-search-input]');if(personSearch){
    const warrantId=personSearch.dataset.warrantSearchInput;
    clearTimeout(warrantSearchTimers.get(warrantId));
    warrantSearchRequests.set(warrantId,(warrantSearchRequests.get(warrantId)||0)+1);
    warrantSearchResults.delete(warrantId);
    const container=personSearch.closest('.warrant-person-search')?.querySelector('.warrant-search-results');
    if(container)container.replaceChildren();
    const term=personSearch.value.trim();
    if(term.length>=3)warrantSearchTimers.set(warrantId,setTimeout(()=>{if(personSearch.isConnected&&personSearch.value.trim()===term)void findWarrantPerson(warrantId).catch(error=>console.warn('Falha na pesquisa de indivíduos para mandado.',error))},300));
    return
  }
  const input=event.target.closest?.('[data-warrant-pdf-batch-field]');if(!input)return;
  const index=Number(input.dataset.index),entry=warrantPdfBatch[index];if(!entry)return;
  entry.values=entry.values||{};entry.values[input.dataset.warrantPdfBatchField]=input.value;schedulePersistWarrantQueueEntry(entry);
});
document.addEventListener('change',async event=>{
  const input=event.target;
  if(input.matches?.('#warrantManualPdf'))finishWarrantPdfPickerSelection();
  if(input.matches?.('[data-warrant-pdf-batch]')){
    if(!isAdmin()){toast('Apenas administradores podem importar PDFs.');return}
    const selectedFiles=[...(input.files||[])];
    state.page='warrants';state.warrantTab='include';saveLastView();
    try{
      if(!document.querySelector('.warrant-pdf-batch-tool'))await renderWarrants();
      await readWarrantPdfBatch(selectedFiles);
    }catch(error){toast(msg(error))}finally{input.value=''}
    return;
  }
  if(input.matches?.('[data-warrant-crosscheck-csv]')){
    const files=[...(input.files||[])];
    input.value='';if(!files.length)return;
    state.page='warrants';state.warrantTab='crosscheck';saveLastView();
    try{await runWarrantCrosscheck(files)}catch(error){if(state.warrantCrosscheckReview){state.warrantCrosscheckReview={...state.warrantCrosscheckReview,running:false,error:msg(error)};try{await renderWarrants()}catch{}}toast(msg(error))}
    return;
  }
  if(!input.matches?.('[data-warrant-csv]'))return;
  if(!isAdmin()){toast('Apenas administradores podem importar listas.');return}
  const file=input.files?.[0];if(!file)return;
  try{if(file.size>10*1024*1024)throw new Error('O CSV deve ter até 10 MB.');const parsed=await warrantReadCsv(file);warrantImportPreview={fileName:file.name,parsed};await renderWarrants()}
  catch(error){warrantImportPreview=null;toast(msg(error))}
});
document.addEventListener('change',async event=>{
  const input=event.target;if(!input.matches?.('#warrantManualPdf'))return;
  if(!canManageWarrantIntake())return;
  const file=input.files?.[0];if(!file)return;
  try{await readWarrantPdf()}catch(error){const status=$('#warrantPdfOcrStatus');if(status)status.textContent='Não foi possível ler o PDF localmente. Confira o arquivo e tente novamente.';toast(msg(error))}
});
document.addEventListener('click',async event=>{
  const target=event.target;
  const wrap=async action=>{try{await action()}catch(error){toast(msg(error))}};
  if(target.matches?.('#warrantManualPdf')||target.matches?.('[data-warrant-pdf-batch]'))markWarrantPdfPickerResume();
  const removePdf=target.closest('[data-warrant-pdf-remove]');if(removePdf){if(!isAdmin()||warrantPdfBatchSaving||warrantPdfBatchReading)return;const [removed]=warrantPdfBatch.splice(Number(removePdf.dataset.warrantPdfRemove),1);await deletePersistedWarrantQueueEntry(removed);await renderWarrants();return}
  if(target.closest('[data-warrant-clear-pdf-batch]')){if(!isAdmin()||warrantPdfBatchSaving||warrantPdfBatchReading)return;await Promise.all(warrantPdfBatch.map(deletePersistedWarrantQueueEntry));warrantPdfBatch=[];await renderWarrants();return}
  if(target.closest('[data-warrant-save-pdf-batch]')){await wrap(saveWarrantPdfBatch);return}
  if(target.closest('[data-warrant-crosscheck-export]')){exportWarrantCrosscheckCsv();return}
  if(target.closest('[data-warrant-crosscheck-clear]')){state.warrantCrosscheckReview=null;await renderWarrants();return}
  if(target.closest('[data-warrant-crosscheck-cancel]')){state.warrantCrosscheckCancelled=true;return}
  if(target.closest('[data-warrant-import]')){await wrap(warrantImportCsv);return}
  if(target.closest('[data-warrant-cancel-import]')){warrantImportPreview=null;await renderWarrants();return}
  const search=target.closest('[data-warrant-search]');if(search){await wrap(()=>findWarrantPerson(search.dataset.warrantSearch));return}
  const link=target.closest('[data-warrant-link]');if(link){await wrap(()=>addWarrantCandidate(link.dataset.warrantLink,link.dataset.warrantPerson));return}
  const duplicateReview=target.closest('[data-warrant-duplicate-review]');if(duplicateReview){await wrap(()=>reviewWarrantDuplicate(duplicateReview.dataset.warrantDuplicateReview,duplicateReview.dataset.warrantDuplicateDecision));return}
  const review=target.closest('[data-warrant-review]');if(review){await wrap(()=>reviewWarrantMatch(review));return}
  const editWarrant=target.closest('[data-warrant-edit]');if(editWarrant){showWarrantEditDialog(editWarrant.dataset.warrantEdit);return}
  const deleteAllWarrants=target.closest('[data-warrant-delete-all]');if(deleteAllWarrants){showWarrantDeleteAllDialog();return}const deleteWarrant=target.closest('[data-warrant-delete]');if(deleteWarrant){showWarrantDeleteDialog(deleteWarrant.dataset.warrantDelete);return}
  const report=target.closest('[data-warrant-discharge]');if(report){showWarrantReportDialog(report.dataset.warrantDischarge);return}
  const confirmDischarge=target.closest('[data-warrant-confirm-discharge]');if(confirmDischarge){showWarrantConfirmDialog(confirmDischarge);return}
  const approveProposal=target.closest('[data-warrant-proposal-approve]');if(approveProposal){await wrap(()=>approveWarrantPersonProposal(approveProposal.dataset.warrantProposalApprove,approveProposal.dataset.proposalName));return}
  const rejectProposal=target.closest('[data-warrant-proposal-reject]');if(rejectProposal){await wrap(()=>rejectWarrantPersonProposal(rejectProposal.dataset.warrantProposalReject));return}
  const pdf=target.closest('[data-warrant-doc]');if(pdf){await wrap(()=>openWarrantDocument(pdf.dataset.warrantPath,pdf.dataset.warrantDoc));return}
  if(target.closest('[data-warrant-read-pdf]')){await wrap(readWarrantPdf);return}
});
async function approveWarrantPersonProposal(proposalId,fullName){
  if(!isAdmin())throw new Error('Apenas administradores podem aprovar novos indivíduos.');
  if(!window.confirm('Aprovar a proposta e criar o cadastro de '+(fullName||'indivíduo')+'? O mandado será vinculado ao novo cadastro.'))return;
  const {data,error}=await state.client.rpc('admin_approve_arrest_warrant_person_proposal',{p_proposal_id:proposalId});if(error)throw error;
  toast('Cadastro aprovado e criado. O mandado foi vinculado ao indivíduo.');await renderWarrants();
}
async function rejectWarrantPersonProposal(proposalId){
  if(!isAdmin())throw new Error('Apenas administradores podem rejeitar propostas.');
  const notes=window.prompt('Motivo da rejeição (opcional):','');if(notes===null)return;
  const {error}=await state.client.rpc('admin_reject_arrest_warrant_person_proposal',{p_proposal_id:proposalId,p_review_notes:notes.trim()});if(error)throw error;
  toast('Proposta rejeitada.');await renderWarrants();
}
document.addEventListener('submit',async event=>{
  const form=event.target;if(!form?.id)return;
  const handlers={personWarrantQuickForm:submitPersonWarrantQuickForm,warrantManualForm:saveWarrantManual,warrantEditForm:saveWarrantEdit,warrantDeleteForm:submitWarrantDelete,warrantDeleteAllForm:submitWarrantDeleteAll,warrantReportForm:submitWarrantReport,warrantConfirmForm:submitWarrantConfirmation};
  const handler=handlers[form.id];if(!handler)return;event.preventDefault();
  if(form.dataset.submitting==='true')return;
  form.dataset.submitting='true';const submit=form.querySelector('button[type="submit"],input[type="submit"]'),wasDisabled=Boolean(submit?.disabled);if(submit){submit.disabled=true;submit.setAttribute('aria-busy','true')}
  try{await handler(event)}catch(error){toast(msg(error))}finally{form.dataset.submitting='false';if(submit?.isConnected){submit.disabled=wasDisabled;submit.removeAttribute('aria-busy')}}
});


document.addEventListener('click',async event=>{
  const cancelAttach=event.target.closest('[data-warrant-attach-cancel]');if(cancelAttach){state.warrantAttachContext=null;state.warrantTab='list';await renderWarrants();return}
  const attachWarrant=event.target.closest('[data-warrant-attach]');
  if(attachWarrant){event.preventDefault();try{const {data:person,error}=await state.client.from('people').select('id,full_name,cpf_digits,rg,birthday,address_primary').eq('id',attachWarrant.dataset.personId).single();if(error)throw error;await openWarrantIntakeForPerson(person,attachWarrant.dataset.warrantAttach)}catch(error){toast(msg(error))}return}
  const add=event.target.closest('[data-person-relationship-add]');
  if(add){event.preventDefault();await showPersonRelationshipForm(add.dataset.personRelationshipAdd);return}
  if(event.target.closest('[data-person-relationship-search]')){
    const form=event.target.closest('#personRelationshipForm');if(form)await searchPersonRelationshipCandidates(form);return
  }
  const candidate=event.target.closest('[data-person-relationship-select]');
  if(candidate){
    const form=candidate.closest('#personRelationshipForm'),id=candidate.dataset.personRelationshipSelect;
    const {data:person,error}=await state.client.from('people').select('id,full_name,cpf_digits,photo_path').eq('id',id).single();
    if(error){toast(msg(error));return}
    let photo='';try{photo=person.photo_path?await signedPhoto(person.photo_path):''}catch{}
    form.querySelector('#personRelationshipTarget').value=person.id;
    form.querySelector('#personRelationshipSelected').innerHTML='<div class="person-relationship-selected"><span class="person-relationship-photo">'+(photo?'<img src="'+esc(photo)+'" alt="">':'<span aria-hidden="true">'+uiIcon('user')+'</span>')+'</span><span class="person-relationship-copy"><strong>'+esc(formatPersonName(person.full_name))+'</strong><small>CPF: '+esc(person.cpf_digits?formatCpf(person.cpf_digits):'Não informado')+'</small></span><button class="button secondary small" type="button" data-person-relationship-clear>Trocar</button></div>';
    form.querySelector('#personRelationshipResults').innerHTML='';return
  }
  if(event.target.closest('[data-person-relationship-clear]')){
    const form=event.target.closest('#personRelationshipForm');form.querySelector('#personRelationshipTarget').value='';form.querySelector('#personRelationshipSelected').innerHTML='';form.querySelector('#personRelationshipSearch').focus();return
  }
  const deactivate=event.target.closest('[data-person-relationship-deactivate]');
  if(deactivate){event.preventDefault();event.stopPropagation();await deactivatePersonRelationship(deactivate.dataset.personRelationshipDeactivate)}
});
document.addEventListener('keydown',async event=>{
  if(event.key!=='Enter')return;
  const input=event.target.closest('#personRelationshipSearch');if(!input)return;
  event.preventDefault();const form=input.closest('#personRelationshipForm');if(form)await searchPersonRelationshipCandidates(form)
});
document.addEventListener('submit',async event=>{
  const form=event.target;if(form?.id!=='personRelationshipForm')return;
  event.preventDefault();
  const submit=form.querySelector('[type="submit"]');if(submit?.disabled)return;
  const sourceId=form.dataset.sourcePerson,targetId=form.querySelector('#personRelationshipTarget').value;
  if(!targetId){toast('Pesquise e selecione uma pessoa cadastrada.');return}
  if(String(sourceId)===String(targetId)){toast('Escolha uma pessoa diferente do cadastro atual.');return}
  if(submit)submit.disabled=true;
  try{
    const {error}=await state.client.from('person_relationships').insert({person_a_id:sourceId,person_b_id:targetId,relationship_type:form.querySelector('[name="relationship_type"]').value,notes:form.querySelector('[name="notes"]').value.trim(),created_by:state.session.user.id});
    if(error)throw error;
    $('#recordDialog').close();toast('Vínculo registrado para conferência.');await openPerson(sourceId,true)
  }catch(error){toast(msg(error));if(submit)submit.disabled=false}
});

async function loadCrossCityAlert(sourceId,popup=false){
  const slot=document.querySelector((popup?'#recordDialog ':'')+'[data-cross-city-alert-slot]');
  if(!slot)return;
  try{
    const {data,error}=await state.client.rpc('person_other_city_match_cards_v1',{p_person_id:sourceId});
    if(error)throw error;
    if(!slot.isConnected||(!popup&&String(state.selected)!==String(sourceId)))return;
    const markup=renderCrossCityMatches(data,sourceId);
    if(markup){slot.outerHTML=markup;void loadCrossCityMatchPhotos(document.querySelector('.cross-city-person-alert'),sourceId)}else{slot.classList.remove('cross-city-checking');slot.classList.add('cross-city-no-match');slot.innerHTML='<strong>Verificação em outras cidades concluída</strong><span>Nenhum cadastro coincidente por CPF ou nome completo foi localizado.</span>';}
  }catch(error){
    console.warn('Não foi possível verificar cadastros em outras cidades.',error);
    if(!slot.isConnected||(!popup&&String(state.selected)!==String(sourceId)))return;
    slot.classList.remove('cross-city-checking');
    slot.innerHTML='<strong>Não foi possível verificar cadastros em outras cidades.</strong><button class="button secondary small" type="button" data-cross-city-retry="'+esc(sourceId)+'">Tentar novamente</button>';
  }
}
async function loadCrossCityMatchPhotos(section,sourceId){
  if(!section||!state.session?.access_token)return;
  const cards=[...section.querySelectorAll('[data-cross-city-view]')];
  await Promise.all(cards.map(async card=>{
    const targetId=card.dataset.crossCityView,img=card.querySelector('[data-cross-city-photo]'),fallback=card.querySelector('[data-cross-city-fallback]');
    if(!targetId||!img)return;
    try{
      const response=await fetch(DRIVE_FUNCTION_URL+'/cross-city-person-photo?source='+encodeURIComponent(sourceId)+'&target='+encodeURIComponent(targetId),{headers:{Authorization:'Bearer '+state.session.access_token,apikey:config.key},cache:'no-store'});
      if(!response.ok)return;
      const blob=await response.blob();
      if(!blob.size||!blob.type.startsWith('image/')||blob.type==='image/svg+xml')return;
      const objectUrl=URL.createObjectURL(blob);
      img.onload=()=>URL.revokeObjectURL(objectUrl);
      img.onerror=()=>{URL.revokeObjectURL(objectUrl);img.hidden=true;if(fallback)fallback.hidden=false};
      img.alt='Foto de capa do cadastro correspondente em outra cidade';img.src=objectUrl;img.hidden=false;if(fallback)fallback.hidden=true;
    }catch{}
  }));
}
function renderCrossCityMatches(matches,sourceId){
  const rows=Array.isArray(matches)?matches:[];
  if(!rows.length)return '';
  const hasCpf=rows.some(match=>match.match_type==='cpf');
  return '<section class="cross-city-person-alert'+(!hasCpf?' name-only':'')+'" role="status"><strong>'+(hasCpf?uiIcon('alert')+' Indivíduo já cadastrado em outra cidade':uiIcon('alert')+' Possível abordagem em outra cidade')+'</strong><span>'+rows.length+' cadastro(s) correspondente(s) localizado(s) em outra cidade.</span>'+(hasCpf?'':'<small>Correspondência exata pelo nome. Confira os dados antes de considerar que é a mesma pessoa.</small>')+'<div class="cross-city-match-list">'+rows.map(match=>'<button class="cross-city-match-card" type="button" data-cross-city-view="'+esc(match.matched_person_id)+'" data-cross-city-source="'+esc(sourceId)+'"><span class="cross-city-match-avatar" aria-hidden="true"><img data-cross-city-photo alt="" hidden><span data-cross-city-fallback>👤</span></span><span class="cross-city-match-copy"><strong>'+esc(formatPersonName(match.full_name||'Indivíduo sem nome'))+'</strong><small>'+esc(match.city_name||'Outra cidade')+' · '+(match.match_type==='cpf'?'CPF coincidente':'nome coincidente')+'</small><small>CPF: '+esc(match.cpf_digits?formatCpf(match.cpf_digits):'—')+(match.rg?' · RG: '+esc(match.rg):'')+'</small></span><span class="cross-city-match-action">Ver cadastro →</span></button>').join('')+'</div></section>'
}

async function loadCrossCityDetailPhotos(sourceId,targetId,container,personName){
  if(!container||!state.session?.access_token)return;
  const authHeaders={Authorization:'Bearer '+state.session.access_token,apikey:config.key};
  try{
    const listResponse=await fetch(DRIVE_FUNCTION_URL+'/cross-city-person-photo-list?source='+encodeURIComponent(sourceId)+'&target='+encodeURIComponent(targetId),{headers:authHeaders,cache:'no-store'});
    if(!listResponse.ok)throw new Error('Não foi possível carregar as fotos deste cadastro.');
    const result=await listResponse.json();
    const photos=Array.isArray(result.photos)?result.photos:[];
    if(!photos.length){container.innerHTML='<p class="cross-city-photo-empty">Este cadastro não possui fotos disponíveis.</p>';return}
    container.innerHTML='<div class="cross-city-photo-stage"><img class="cross-city-photo-image" alt=""/><span class="cross-city-photo-badge" data-photo-cover hidden>Capa</span><span class="cross-city-photo-count" data-photo-count></span></div><div class="cross-city-photo-controls"><button class="button secondary small" type="button" data-photo-prev aria-label="Foto anterior">'+uiIcon('back')+'</button><span class="cross-city-photo-label" data-photo-label></span><button class="button secondary small" type="button" data-photo-next aria-label="Próxima foto">'+uiIcon('arrow')+'</button></div><p class="cross-city-photo-status" data-photo-status role="status" aria-live="polite"></p>';
    const img=container.querySelector('.cross-city-photo-image'),prev=container.querySelector('[data-photo-prev]'),next=container.querySelector('[data-photo-next]'),count=container.querySelector('[data-photo-count]'),label=container.querySelector('[data-photo-label]'),status=container.querySelector('[data-photo-status]'),cover=container.querySelector('[data-photo-cover]');
    let current=0,currentUrl='',request=0;
    const cleanup=()=>{if(currentUrl){URL.revokeObjectURL(currentUrl);currentUrl=''}};
    container.closest('dialog')?.addEventListener('close',cleanup,{once:true});
    const show=async index=>{
      current=Math.max(0,Math.min(photos.length-1,index));const requestId=++request;
      prev.disabled=next.disabled=true;status.textContent='Carregando foto '+(current+1)+' de '+photos.length+'…';
      count.textContent=(current+1)+' / '+photos.length;label.textContent=photos[current]?.is_cover?'Foto de capa':'Foto '+(current+1);
      cover.hidden=!photos[current]?.is_cover;
      try{
        const response=await fetch(DRIVE_FUNCTION_URL+'/cross-city-person-photo?source='+encodeURIComponent(sourceId)+'&target='+encodeURIComponent(targetId)+'&index='+encodeURIComponent(String(photos[current].index)),{headers:authHeaders,cache:'no-store'});
        if(!response.ok)throw new Error('Foto indisponível.');
        const blob=await response.blob();if(!blob.size||!blob.type.startsWith('image/')||blob.type==='image/svg+xml')throw new Error('Arquivo de imagem inválido.');
        if(requestId!==request)return;
        const previous=currentUrl;currentUrl=URL.createObjectURL(blob);
        img.onload=()=>{if(previous)URL.revokeObjectURL(previous)};img.onerror=()=>{status.textContent='Não foi possível exibir esta foto.';cleanup()};
        img.alt='Foto '+(current+1)+' do cadastro coincidente de '+formatPersonName(personName||'indivíduo');img.src=currentUrl;status.textContent='';
      }catch(error){if(requestId===request){img.removeAttribute('src');status.textContent=msg(error)}}
      prev.disabled=photos.length<2;next.disabled=photos.length<2;
    };
    prev.addEventListener('click',()=>void show(current-1));next.addEventListener('click',()=>void show(current+1));
    const stage=container.querySelector('.cross-city-photo-stage');let touchX=0;
    stage.addEventListener('touchstart',event=>{touchX=event.changedTouches[0]?.clientX||0},{passive:true});
    stage.addEventListener('touchend',event=>{const delta=(event.changedTouches[0]?.clientX||0)-touchX;if(Math.abs(delta)>48)void show(current+(delta<0?1:-1))},{passive:true});
    await show(0);
  }catch(error){container.innerHTML='<p class="cross-city-photo-empty">'+esc(msg(error))+'</p>'}
}

async function openCrossCityPerson(sourceId,targetId,button){
  if(button)button.disabled=true;
  try{
    const {data,error}=await state.client.rpc('person_other_city_detail_v1',{p_source_person_id:sourceId,p_target_person_id:targetId});
    if(error)throw error;
    const person=Array.isArray(data)?data[0]:data;
    if(!person?.person_id)throw new Error('Este cadastro não está mais disponível para consulta individual.');
    const dialog=$('#recordDialog');
    dialog.innerHTML='<div class="dialog-inner cross-city-person-dialog"><div class="dialog-head"><div><p class="eyebrow">CONSULTA INDIVIDUAL</p><h2>'+esc(formatPersonName(person.full_name||'Indivíduo'))+'</h2></div><button class="close" type="button" data-close aria-label="Fechar">×</button></div><p class="cross-city-detail-city">Cadastro localizado em <strong>'+esc(person.city_name||'outra cidade')+'</strong> · correspondência por '+(person.match_type==='cpf'?'CPF':'nome completo')+'.</p><p class="cross-city-detail-scope">Acesso restrito a este cadastro. A lista, os veículos associados e os demais registros da cidade não ficam disponíveis nesta consulta.</p><section class="cross-city-photo-gallery" data-cross-city-detail-photos aria-label="Fotos do cadastro"><p class="cross-city-photo-status" role="status">Carregando fotos…</p></section><div class="detail-sections">'+info('CPF',person.cpf_digits?formatCpf(person.cpf_digits):'—')+info('RG',person.rg)+info('Matrícula',person.registration)+info('Apelido/Vulgo',person.alias)+info('Aniversário',person.birthday?new Date(person.birthday+'T00:00:00').toLocaleDateString('pt-BR'):'')+personAddressInfo(person)+info('Anotações',person.notes,true)+info('Crimes',crimesDisplayText(person.occurrence_notes),true)+info('Referência da ocorrência',person.occurrence_reference,true)+info('Características',person.characteristics,true)+'</div><p class="muted cross-city-created">Cadastro criado em '+(person.created_at?new Date(person.created_at).toLocaleDateString('pt-BR'):'—')+'</p><div class="dialog-actions"><button class="button secondary" type="button" data-close>Fechar</button></div></div>';
    dialog.querySelectorAll('[data-close]').forEach(control=>control.onclick=()=>dialog.close());
    showTrackedDialog(dialog);
    void loadCrossCityDetailPhotos(sourceId,targetId,dialog.querySelector('[data-cross-city-detail-photos]'),person.full_name);
  }catch(error){toast(msg(error))}finally{if(button?.isConnected)button.disabled=false}
}

document.addEventListener('click',event=>{const retry=event.target.closest('[data-cross-city-retry]');if(retry){event.preventDefault();void loadCrossCityAlert(retry.dataset.crossCityRetry);return}const button=event.target.closest('[data-cross-city-view]');if(!button)return;event.preventDefault();void openCrossCityPerson(button.dataset.crossCitySource,button.dataset.crossCityView,button)});


const appUpdateButton=$('#appUpdateButton');
if(appUpdateButton&&Capacitor.isNativePlatform()){
 appUpdateButton.hidden=false;
 appUpdateButton.addEventListener('click',async()=>{
  if(appUpdateButton.getAttribute('aria-busy')==='true')return;
  appUpdateButton.disabled=true;
  appUpdateButton.setAttribute('aria-busy','true');
  appUpdateButton.setAttribute('aria-label','Verificando atualização...');
  appUpdateButton.title='Verificando atualização...';
  try{
   const {checkNativeAppUpdate}=await loadNativeUpdater();
   await checkNativeAppUpdate({silent:false,force:true,onStatus:message=>{
    appUpdateButton.setAttribute('aria-label',message);
    appUpdateButton.title=message;
    toast(message);
   }});
  }catch(error){
   toast(error?.message||'Não foi possível verificar atualizações.');
  }finally{
   appUpdateButton.disabled=false;
   appUpdateButton.removeAttribute('aria-busy');
   appUpdateButton.setAttribute('aria-label','Verificar atualização do aplicativo');
   appUpdateButton.title='Verificar atualização do aplicativo';
  }
 });
}
if(Capacitor.isNativePlatform())void loadNativeUpdater().then(({startNativeAppUpdateChecks})=>startNativeAppUpdateChecks()).catch(error=>console.warn('Verificação automática de atualização indisponível.',error));

initialize().catch(error=>{failAppBoot(error);frame('<div class="error-box">Não foi possível iniciar o aplicativo. <button class="button secondary" type="button" onclick="location.reload()">Tentar novamente</button></div>')});
document.getElementById('appLoadingRetryButton')?.addEventListener('click',()=>location.reload());
appBootTimer=setTimeout(()=>{if(!appBootFinished){setAppBootStage('O carregamento está demorando mais que o esperado','A conexão pode estar instável. Tente novamente sem perder seus dados.');const retry=document.getElementById('appLoadingRetry');if(retry)retry.hidden=false}},35000);




