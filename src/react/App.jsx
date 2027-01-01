import React, { useCallback, useEffect, useRef, useState } from 'react';
import Button from './ui/Button.jsx';
import LoadingState from './ui/LoadingState.jsx';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { supabase, supabaseConfigured, supabaseAnonKey } from './supabase.js';
import { startPatrolLocation, stopPatrolLocation } from '../patrol-location.js';
import './react.css';

const number = (value) => Number(value || 0).toLocaleString('pt-BR');
const date = (value) => value ? new Date(value + 'T00:00:00').toLocaleDateString('pt-BR') : '—';
const cleanError = (error) => error?.message || 'Não foi possível concluir a operação. Tente novamente.';
const DRIVE_FUNCTION_URL = 'https://etvxrzjtnhuefxeirkxf.supabase.co/functions/v1/backup-drive';
const PHOTO_OBJECT_URL_CACHE_LIMIT = 120;
const photoObjectUrls = new Map();
function cachePhotoObjectUrl(key, url) {
  const previous = photoObjectUrls.get(key);
  if (previous && previous !== url) URL.revokeObjectURL(previous);
  photoObjectUrls.delete(key);
  photoObjectUrls.set(key, url);
  while (photoObjectUrls.size > PHOTO_OBJECT_URL_CACHE_LIMIT) {
    const oldestKey = photoObjectUrls.keys().next().value;
    const oldestUrl = photoObjectUrls.get(oldestKey);
    photoObjectUrls.delete(oldestKey);
    if (oldestUrl?.startsWith('blob:')) URL.revokeObjectURL(oldestUrl);
  }
}
function driveFileId(path) { const value = String(path || '').trim(); if (value.startsWith('drive:')) return value.slice(6).trim(); try { const url = new URL(value); if (url.hostname !== 'drive.google.com' && url.hostname !== 'docs.google.com') return ''; return url.searchParams.get('id') || (url.pathname.split('/d/')[1] || '').split('/')[0]; } catch { return ''; } }

// No Android, baixa imagens pelo HTTP nativo. Isso evita bloqueios CORS do WebView
// e converte a resposta binária (Base64 no bridge nativo) em Blob para o cache local.
async function fetchPhotoResponse(url, headers = {}) {
  if (Capacitor.isNativePlatform()) {
    const result = await CapacitorHttp.get({
      url,
      headers,
      responseType: 'blob',
      connectTimeout: 20000,
      readTimeout: 30000,
    });
    if (result.status < 200 || result.status >= 300) {
      throw new Error('Falha HTTP ' + result.status + ' ao carregar fotografia.');
    }
    const mime = result.headers?.['content-type'] || result.headers?.['Content-Type'] || 'application/octet-stream';
    if (result.data instanceof Blob) return result.data;
    if (result.data instanceof ArrayBuffer) return new Blob([result.data], { type: mime });
    if (typeof result.data === 'string') {
      const binary = atob(result.data.replace(/^data:[^,]*,/, ''));
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      return new Blob([bytes], { type: mime });
    }
    throw new Error('Resposta de imagem inválida recebida pelo Android.');
  }
  const response = await fetch(url, { headers, cache: 'no-store' });
  if (!response.ok) throw new Error('Falha HTTP ' + response.status + ' ao carregar fotografia.');
  return await response.blob();
}

function Brand() {
  const [isOnline, setIsOnline] = useState(() => typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const updateConnection = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', updateConnection);
    window.addEventListener('offline', updateConnection);
    return () => {
      window.removeEventListener('online', updateConnection);
      window.removeEventListener('offline', updateConnection);
    };
  }, []);
  const connectionLabel = isOnline ? 'Online' : 'Offline';
  return <div className="react-brand"><div className="react-brand-mark" title={`Conexão: ${connectionLabel}`} aria-label={`Status de conexão: ${connectionLabel}`}>CI<span className={`react-connection-dot ${isOnline ? 'is-online' : 'is-offline'}`} aria-hidden="true" /></div><div><strong>Cadastro de Indivíduos</strong><small>Consulta e gestão operacional</small></div></div>;
}

function Login({ onLogin, busy, error }) {
  return (
    <main className="react-auth-page">
      <section className="react-auth-card">
        <Brand />
        <span className="react-eyebrow">ACESSO RESTRITO</span>
        <h1>Entre no sistema</h1>
        <p>Use a mesma conta Google autorizada no aplicativo atual.</p>
        {error && <div className="react-alert error" role="alert">{error}</div>}
        <Button className="react-primary react-login-button" type="button" onClick={onLogin} disabled={busy} loading={busy}>
          <span aria-hidden="true">G</span>{busy ? 'Conectando…' : 'Continuar com Google'}
        </Button>
        <small className="react-auth-foot">Acesso protegido pelas permissões já configuradas no Supabase.</small>
      </section>
    </main>
  );
}

function DashboardIcon({ name }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };
  const drawings = {
    people: <><circle cx="9" cy="8" r="3" /><path d="M3.5 19v-1.2a5.5 5.5 0 0 1 11 0V19" /><path d="M16 5.5a3 3 0 0 1 0 5.8M17 14a4.5 4.5 0 0 1 3.5 4.4V19" /></>,
    vehicle: <><path d="m4 11 1.6-4.2A2 2 0 0 1 7.5 5.5h9a2 2 0 0 1 1.9 1.3L20 11" /><path d="M3 11h18v6H3zM6 17v2m12-2v2M6 14h.01M18 14h.01" /></>,
    document: <><path d="M7 3.5h7l4 4V20H7z" /><path d="M14 3.5V8h4M10 12h5m-5 3h5" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></>,
    add: <path d="M12 5v14M5 12h14"/>,
    scale: <><path d="M12 3v18M5 6h14M7 6l-4 8h8L7 6Zm10 0-4 8h8l-4-8ZM8 21h8"/></>,
    shield: <><path d="M12 3 19 6v5c0 4.5-2.8 7.7-7 10-4.2-2.3-7-5.5-7-10V6z" /><path d="m9 12 2 2 4-4" /></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6" /></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.5-3" /></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></>,
    moon: <path d="M20.2 15.4A8.2 8.2 0 0 1 8.6 3.8 8.5 8.5 0 1 0 20.2 15.4Z"/>,
  };
  return <svg className="react-dashboard-icon" viewBox="0 0 24 24" aria-hidden="true" {...common}>{drawings[name] || drawings.document}</svg>;
}

function Metric({ icon, label, value, detail }) {
  return (
    <article className="react-metric">
      <div className="react-metric-top"><span className="react-metric-icon"><DashboardIcon name={icon} /></span><span className="react-metric-kicker">INDICADOR</span></div>
      <span className="react-metric-label">{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

function EmptyState({ title, detail }) {
  return <div className="react-empty"><strong>{title}</strong><span>{detail}</span></div>;
}


function LegacyFeature({ page, activeCity, session, isAdmin }) {
  useEffect(() => {
    const root = document.querySelector('#mainContent');
    if (!root || !supabase || !activeCity?.id) return undefined;
    let alive = true;
    const resolvePhoto = async (path) => {
      if (!path) return '';
      const { data, error } = await supabase.storage.from('people-photos').createSignedUrl(path, 3600);
      return error ? '' : data?.signedUrl || '';
    };
    const loadVehicleInterest = async () => {
      const { renderVehicleInterestPage, wireVehicleInterestActions } = await import('../vehicle-interest.js');
      const markup = await renderVehicleInterestPage(supabase, {
        cityId: activeCity.id, cityName: activeCity.name || '', userId: session.user.id, resolvePhoto,
      });
      if (!alive) return;
      root.innerHTML = markup;
      wireVehicleInterestActions(supabase, {
        cityId: activeCity.id, cityName: activeCity.name || '', userId: session.user.id, resolvePhoto,
        onRefresh: loadVehicleInterest,
      });
    };
    const loadFiscalization = async () => {
      const { renderFiscalizationPage, wireFiscalizationActions } = await import('../fiscalization.js');
      const markup = await renderFiscalizationPage(supabase, isAdmin);
      if (alive) root.innerHTML = markup;
    };
    const start = async () => {
      try {
        if (page === 'vehicleInterest') await loadVehicleInterest();
        if (page === 'patrolMap') {
          const { mountMasterLivePatrolMap } = await import('../master-live-patrol-map.js');
          if (alive) root.__patrolMapDispose = mountMasterLivePatrolMap(root, { onError: (message) => { const status = root.querySelector('#patrolMapLoading'); if (status && !status.hidden) status.textContent = message; } });
        }
        if (page === 'fiscalization') {
          await loadFiscalization();
          if (alive) wireFiscalizationActions(supabase, () => isAdmin, loadFiscalization, (message) => window.alert(message));
        }
      } catch (featureError) {
        if (alive) root.innerHTML = '<div class="react-alert error" role="alert">' + String(featureError?.message || 'Não foi possível carregar este módulo.') + '</div>';
      }
    };
    void start();
    return () => {
      alive = false;
      root.__patrolMapDispose?.();
      root.__vehicleInterestAbort?.abort?.();
      document.__fiscalizationAbort?.abort?.();
      root.replaceChildren();
    };
  }, [page, activeCity?.id, activeCity?.name, session?.user?.id, isAdmin]);
  return <div id="mainContent" className="react-legacy-host" aria-live="polite"><LoadingState variant="section" title="Carregando módulo" message="Preparando os recursos desta tela." /></div>;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [cities, setCities] = useState([]);
  const [activeCity, setActiveCity] = useState(null);
  const [page, setPage] = useState('dashboard');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [accessBlocked, setAccessBlocked] = useState(false);
  const [records, setRecords] = useState([]);
  const [selected, setSelected] = useState(null);
  const [selectedLoading, setSelectedLoading] = useState(false);
  const detailRequestRef = useRef(0);
  const [search, setSearch] = useState('');
  const [stats, setStats] = useState({ people: null, cpf: null, vehicles: null, warrants: null });
  const [authorizedUsers, setAuthorizedUsers] = useState([]);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserCity, setNewUserCity] = useState('');
  const [activationCode, setActivationCode] = useState('');
  const [userBusy, setUserBusy] = useState(false);
  const recordsRequestRef = useRef(0);
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('cadastro-criminal-appearance-v1') || 'light'; } catch { return 'light'; }
  });

  const isMaster = activeCity?.role === 'master';
  const displayName = profile?.display_name || session?.user?.user_metadata?.full_name || session?.user?.email || 'Usuário';
  const effectiveRole = activeCity?.role === 'viewer'
    ? 'viewer'
    : ['master', 'admin'].includes(profile?.role) ? profile.role : activeCity?.role;
  const isViewer = effectiveRole === 'viewer';
  const isAdmin = !isViewer && (['admin', 'master'].includes(activeCity?.role) || ['admin', 'master'].includes(profile?.role));
  const roleLabel = ({ operator: 'Operador', admin: 'Administrador', master: 'Master', viewer: 'Consulta (somente leitura)' })[effectiveRole] || 'Acesso autorizado';
  const resolvePhoto = useCallback(async (path) => { const source = String(path || '').trim(); if (!source) return ''; if (photoObjectUrls.has(source)) { const cachedUrl = photoObjectUrls.get(source); photoObjectUrls.delete(source); photoObjectUrls.set(source, cachedUrl); return cachedUrl; } try { const id = driveFileId(source); let blob; if (id) { if (!session?.access_token) return ''; blob = await fetchPhotoResponse(DRIVE_FUNCTION_URL + '/photo?id=' + encodeURIComponent(id), { Authorization: 'Bearer ' + session.access_token, apikey: supabaseAnonKey, Accept: 'image/*' }); } else { const signed = await supabase.storage.from('people-photos').createSignedUrl(source, 3600); if (signed.error || !signed.data?.signedUrl) return ''; blob = await fetchPhotoResponse(signed.data.signedUrl); } if (!blob.size || !blob.type.startsWith('image/')) return ''; const objectUrl = URL.createObjectURL(blob); cachePhotoObjectUrl(source, objectUrl); return objectUrl; } catch (photoError) { console.warn('Erro ao carregar foto:', photoError); return ''; } }, [session?.access_token]);

  useEffect(() => () => {
    for (const objectUrl of photoObjectUrls.values()) {
      if (objectUrl?.startsWith('blob:')) URL.revokeObjectURL(objectUrl);
    }
    photoObjectUrls.clear();
  }, []);

  // Mantém uma única leitura GPS durante a sessão master, mesmo ao trocar de aba.
  useEffect(() => {
    if (session?.user?.id && isMaster) startPatrolLocation();
    else stopPatrolLocation();
    return () => stopPatrolLocation();
  }, [session?.user?.id, isMaster]);

  useEffect(() => {
    if (isViewer && !['dashboard', 'people', 'vehicles', 'patrolMap'].includes(page)) {
      setPage('dashboard');
      setSelected(null);
    }
  }, [isViewer, page]);

  const loadUser = useCallback(async (currentSession) => {
    setLoading(true);
    setError('');
    setAccessBlocked(false);
    setSession(currentSession || null);
    setProfile(null);
    setCities([]);
    setActiveCity(null);
    setSelected(null);
    setRecords([]);
    if (!currentSession?.user?.id) {
      setLoading(false);
      return;
    }
    try {
      const profileResult = await supabase.from('profiles')
        .select('id,email,display_name,role')
        .eq('id', currentSession.user.id)
        .single();
      if (profileResult.error) throw profileResult.error;
      const userProfile = profileResult.data;
      setProfile(userProfile);
      if (['pending', 'disabled'].includes(userProfile.role)) {
        setError(userProfile.role === 'pending'
          ? 'Sua conta ainda aguarda autorização do administrador.'
          : 'O acesso desta conta está desativado.');
        setAccessBlocked(true);
        setLoading(false);
        return;
      }
      const cityResult = await supabase.rpc('list_my_cities');
      if (cityResult.error) throw cityResult.error;
      let userCities = cityResult.data || [];
      if (!userCities.length) throw new Error('Sua conta ainda não está vinculada a uma cidade.');
      let currentCity = userCities.find((city) => city.active);
      if (!currentCity) {
        currentCity = userCities[0];
        const changed = await supabase.rpc('set_active_city', { p_city_id: currentCity.id });
        if (changed.error) throw changed.error;
        userCities = userCities.map((city) => ({ ...city, active: city.id === currentCity.id }));
      }
      if (!['operator', 'admin', 'master', 'viewer'].includes(currentCity.role) && !['admin', 'master'].includes(userProfile.role)) {
        throw new Error('Sua conta não possui perfil operacional autorizado nesta cidade.');
      }
      setCities(userCities);
      setActiveCity(currentCity);
    } catch (loadError) {
      setError(cleanError(loadError));
      setAccessBlocked(true);
      setProfile(null);
      setCities([]);
      setActiveCity(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!supabaseConfigured) { setLoading(false); return undefined; }
    let alive = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!alive) return;
      if (sessionError) setError(cleanError(sessionError));
      void loadUser(data?.session || null);
    });
    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!alive || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return;
      setTimeout(() => { if (alive) void loadUser(nextSession); }, 0);
    });
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, [loadUser]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('cadastro-criminal-appearance-v1', theme); } catch { /* armazenamento opcional */ }
  }, [theme]);

  const loadDashboard = useCallback(async () => {
    if (!activeCity?.id) return;
    setBusy(true);
    setError('');
    const [people, cpf, vehicles, warrants] = await Promise.all([
      supabase.from('people').select('id', { count: 'exact', head: true }).eq('city_id', activeCity.id).is('archived_at', null),
      supabase.from('people').select('id', { count: 'exact', head: true }).eq('city_id', activeCity.id).is('archived_at', null).not('cpf_digits', 'is', null).neq('cpf_digits', ''),
      supabase.from('vehicles').select('id', { count: 'exact', head: true }).eq('city_id', activeCity.id).is('archived_at', null),
      supabase.rpc('count_active_arrest_warrants'),
    ]);
    const failed = [people, cpf, vehicles, warrants].find((result) => result.error);
    if (failed) setError(cleanError(failed.error));
    else setStats({ people: people.count, cpf: cpf.count, vehicles: vehicles.count, warrants: warrants.data });
    setBusy(false);
  }, [activeCity]);

  const loadRecords = useCallback(async (kind, term) => {
    if (!activeCity?.id) return;
    const requestId = ++recordsRequestRef.current;
    setBusy(true);
    setError('');
    setSelected(null);
    try {
      let result;
      if (term.trim()) {
        result = await supabase.rpc(kind === 'people' ? 'search_people_list' : 'search_vehicles_list', {
          search_term: term.trim(),
          result_limit: 100,
        });
      } else {
        const columns = kind === 'people'
          ? 'id,full_name,cpf_digits,rg,alias,photo_path'
          : 'id,plate,make,model,color,photo_path';
        result = await supabase.from(kind).select(columns)
          .eq('city_id', activeCity.id).is('archived_at', null)
          .order(kind === 'people' ? 'full_name' : 'plate').limit(50);
      }
      if (result.error) throw result.error;
      let rows = result.data || [];
      const missingPaths = rows.filter((record) => !record.photo_path).map((record) => record.id);
      if (missingPaths.length) {
        const coverResult = await supabase.from(kind).select('id,photo_path').in('id', missingPaths);
        if (!coverResult.error) {
          const covers = new Map((coverResult.data || []).map((record) => [String(record.id), record.photo_path]));
          rows = rows.map((record) => ({ ...record, photo_path: record.photo_path || covers.get(String(record.id)) || '' }));
        }
      }
      const withPhotos = await Promise.all(rows.map(async (record) => { const photo_url = await resolvePhoto(record.photo_path); return { ...record, photo_url }; }));
      if (requestId !== recordsRequestRef.current) return;
      setRecords(withPhotos);
    } catch (loadError) {
      if (requestId !== recordsRequestRef.current) return;
      setRecords([]);
      setError(cleanError(loadError));
    } finally {
      if (requestId === recordsRequestRef.current) setBusy(false);
    }
  }, [activeCity, resolvePhoto]);

  useEffect(() => {
    if (!session || !activeCity) return undefined;
    if (page === 'dashboard') {
      void loadDashboard();
      return undefined;
    }
    if (!['people', 'vehicles'].includes(page)) return undefined;
    const timer = setTimeout(() => void loadRecords(page, search), 0);
    return () => {
      clearTimeout(timer);
      recordsRequestRef.current += 1;
      setBusy(false);
    };
  }, [session, activeCity, page, search, loadDashboard, loadRecords]);

  const openDetail = async (id, requestedKind = page, suppliedPreview = null) => {
    const requestId = ++detailRequestRef.current;
    const kind = requestedKind === 'people' || requestedKind === 'vehicles' ? requestedKind : (page === 'people' ? 'people' : 'vehicles');
    const preview = suppliedPreview || records.find(record => String(record.id) === String(id));
    if (!preview || !activeCity?.id) return;
    // Mostra a ficha provisória imediatamente com identificação e capa já hidratadas na lista.
    setSelected({ kind, data: preview, photos: preview.photo_url ? [{ photo_path: preview.photo_path, url: preview.photo_url, is_cover: true }] : [], provisional: true });
    setSelectedLoading(true);
    setError('');
    setBusy(false);
    try {
      const columns = kind === 'people'
        ? 'id,full_name,cpf_digits,rg,registration,alias,birthday,address_primary,address_secondary,additional_addresses,notes,occurrence_notes,occurrence_reference,created_at,photo_path,photo_paths,photo_position'
        : 'id,plate,make,model,color,notes,created_at,photo_path,photo_paths,photo_position';
      const [detailResult, galleryResult] = await Promise.all([
        supabase.from(kind).select(columns).eq('id', id).eq('city_id', activeCity.id).is('archived_at', null).single(),
        supabase.from('record_photos').select('id,photo_path,is_cover,crop_position,created_at').eq('entity', kind).eq('entity_id', id).order('created_at', { ascending: true }),
      ]);
      if (requestId !== detailRequestRef.current) return;
      if (detailResult.error) throw detailResult.error;
      let sources = galleryResult.error ? [] : (galleryResult.data || []);
      if (!sources.length) {
        const legacyTable = kind === 'people' ? 'person_photos' : 'vehicle_photos';
        const foreignKey = kind === 'people' ? 'person_id' : 'vehicle_id';
        const legacy = await supabase.from(legacyTable).select('id,photo_path,is_cover,crop_position,created_at').eq(foreignKey, id).order('created_at', { ascending: true });
        if (!legacy.error) sources = legacy.data || [];
      }
      if (Array.isArray(detailResult.data.photo_paths)) sources.push(...detailResult.data.photo_paths.map(photoPath => ({ photo_path: photoPath })));
      if (detailResult.data.photo_path) sources.push({ photo_path: detailResult.data.photo_path, is_cover: true, crop_position: detailResult.data.photo_position });
      const unique = [...new Map(sources.filter(photo => photo?.photo_path).map(photo => [String(photo.photo_path), photo])).values()];
      const photos = await Promise.all(unique.map(async photo => ({ ...photo, url: await resolvePhoto(photo.photo_path) })));
      if (requestId !== detailRequestRef.current) return;
      const usable = photos.filter(photo => photo.url);
      const coverPath = String(detailResult.data.photo_path || '');
      usable.sort((a, b) => Number((String(b.photo_path) === coverPath) || b.is_cover) - Number((String(a.photo_path) === coverPath) || a.is_cover));
      setSelected({ kind, data: detailResult.data, photos: usable });
    } catch (detailError) {
      if (requestId !== detailRequestRef.current) return;
      setError(cleanError(detailError));
      setSelected(current => current ? { ...current, detailError: cleanError(detailError) } : current);
    } finally {
      if (requestId === detailRequestRef.current) setSelectedLoading(false);
    }
  };

  const login = async () => {
    if (!supabase) return;
    setBusy(true);
    setError('');
    const { error: loginError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + window.location.pathname, queryParams: { prompt: 'select_account' } },
    });
    if (loginError) { setError(cleanError(loginError)); setBusy(false); }
  };

  const changeCity = async (cityId) => {
    if (!cityId || cityId === activeCity?.id) return;
    setBusy(true);
    const { error: cityError } = await supabase.rpc('set_active_city', { p_city_id: cityId });
    if (cityError) setError(cleanError(cityError));
    else {
      const city = cities.find((item) => item.id === cityId);
      setActiveCity(city);
      setSelected(null);
      setPage('dashboard');
      setSearch('');
    }
    setBusy(false);
  };

  const loadUsers = useCallback(async () => {
    if (!isMaster) return;
    setUserBusy(true);
    const { data, error: loadError } = await supabase.functions.invoke('invite-user', {
      body: { action: 'list_google_authorized' },
    });
    if (loadError || data?.error) setError(data?.error || cleanError(loadError));
    else setAuthorizedUsers(data?.emails || []);
    setUserBusy(false);
  }, [isMaster]);

  const createViewerUser = async (event) => {
    event.preventDefault();
    if (!isMaster || !newUserEmail.trim() || !newUserCity) return;
    setUserBusy(true);
    setError('');
    setActivationCode('');
    const { data, error: createError } = await supabase.functions.invoke('invite-user', {
      body: {
        action: 'create-email-user',
        email: newUserEmail.trim().toLowerCase(),
        displayName: newUserName.trim(),
        city_id: newUserCity,
      },
    });
    if (createError || data?.error) {
      setError(data?.error || cleanError(createError));
    } else {
      setActivationCode(data.firstAccessCode || '');
      setNewUserName('');
      setNewUserEmail('');
      await loadUsers();
    }
    setUserBusy(false);
  };

  useEffect(() => {
    if (page === 'users' && isMaster) void loadUsers();
  }, [page, isMaster, loadUsers]);

  const cpfCoverage = stats.people > 0 && stats.cpf !== null ? Math.min(100, Math.round((stats.cpf / stats.people) * 100)) : 0;

  if (!supabaseConfigured) {
    return <main className="react-auth-page"><section className="react-auth-card"><Brand /><span className="react-eyebrow">CONFIGURAÇÃO NECESSÁRIA</span><h1>Conecte o Supabase</h1><p>Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no ambiente de execução. Use somente a chave pública publishable/anon.</p><div className="react-alert">Nenhuma chave foi incluída no código. A versão React ainda não está conectada.</div></section></main>;
  }
  if (loading) return <LoadingState variant="screen" title="Validando sessão e permissões" message="Preparando o acesso seguro à sua cidade." skeleton />;
  if (accessBlocked) return <main className="react-auth-page"><section className="react-auth-card"><Brand /><span className="react-eyebrow">ACESSO NÃO LIBERADO</span><h1>Não foi possível acessar</h1><div className="react-alert error" role="alert">{error}</div><Button className="react-primary react-login-button" type="button" onClick={() => void supabase.auth.signOut()}>Sair da conta</Button></section></main>;
  if (!session || !activeCity) return <Login onLogin={login} busy={busy} error={error} />;

  return (
    <div className="react-shell">
      <aside className="react-sidebar">
        <Brand />
        <nav aria-label="Navegação principal">
          <span className="react-nav-caption">MENU PRINCIPAL</span>
          <Button className={'react-nav-item ' + (page === 'dashboard' ? 'active' : '')} onClick={() => { setPage('dashboard'); setSelected(null); }}><span>▦</span>Painel da cidade</Button>
          <Button className={'react-nav-item ' + (page === 'people' ? 'active' : '')} onClick={() => { setPage('people'); setSelected(null); setSearch(''); }}><span>♙</span>Indivíduos</Button>
          <Button className={'react-nav-item ' + (page === 'vehicles' ? 'active' : '')} onClick={() => { setPage('vehicles'); setSelected(null); setSearch(''); }}><span>⌑</span>Veículos</Button>
          {!isViewer && <Button className={'react-nav-item ' + (page === 'vehicleInterest' ? 'active' : '')} onClick={() => { setPage('vehicleInterest'); setSelected(null); }}><span>🚘</span>Veículos de interesse</Button>}
          {!isViewer && activeCity.id === '10000000-0000-4000-8000-000000000001' && <Button className={'react-nav-item ' + (page === 'fiscalization' ? 'active' : '')} onClick={() => { setPage('fiscalization'); setSelected(null); }}><span>🚦</span>Fiscalização</Button>}
          <Button className="react-nav-item" disabled title="Próxima etapa da migração"><span>⚖</span>Mandados <small>em migração</small></Button>
          <Button className="react-nav-item" disabled title="Próxima etapa da migração"><span>✦</span>Cadastro inteligente <small>em migração</small></Button>
          {isAdmin && <><Button className="react-nav-item" disabled title="Próxima etapa da migração"><span>⌕</span>Revisão inteligente <small>em migração</small></Button><Button className="react-nav-item" disabled title="Próxima etapa da migração"><span>↺</span>Histórico <small>em migração</small></Button></>}{isMaster && <Button className={'react-nav-item ' + (page === 'users' ? 'active' : '')} onClick={() => { setPage('users'); setSelected(null); }}><span>♧</span>Usuários</Button>}
          {profile?.role === 'master' && <Button className="react-nav-item" disabled title="Próxima etapa da migração"><span>⌖</span>Cidades e acessos <small>em migração</small></Button>}
        </nav>
        <div className="react-sidebar-footer">Acesso restrito · Uso autorizado</div>
      </aside>

      <main className="react-main">
        <header className="react-topbar">
          <div><span className="react-eyebrow">ÁREA DE TRABALHO</span><strong>{{ dashboard: 'Painel da cidade', people: 'Indivíduos', vehicles: 'Veículos', vehicleInterest: 'Veículos de interesse', fiscalization: 'Fiscalização', patrolMap: 'Mapa', users: 'Usuários' }[page] || 'Cadastro de Indivíduos'}</strong></div>
          <div className="react-top-actions">
            {cities.length > 1 && <select aria-label="Cidade ativa" value={activeCity.id} onChange={(event) => void changeCity(event.target.value)} disabled={busy}>{cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}</select>}
            <Button className="react-icon-button react-theme-toggle" type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'} title={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'} aria-pressed={theme === 'dark'}><span className="react-theme-icon"><DashboardIcon name={theme === 'dark' ? 'sun' : 'moon'} /></span></Button>
            <div className="react-user"><span className="react-avatar">{displayName.slice(0, 1).toUpperCase()}</span><span><strong>{displayName}</strong><small>{activeCity.name} · {activeCity.role}</small></span></div>
            <Button className="react-logout" type="button" onClick={() => void supabase.auth.signOut()}>Sair</Button>
          </div>
        </header>

        <section className="react-content">
          {error && <div className="react-alert error" role="alert">{error}</div>}
          <div className="react-page-heading">
            <div className="react-heading-copy"><span className="react-eyebrow">{page === 'dashboard' ? 'CENTRAL OPERACIONAL' : activeCity.name.toUpperCase()}</span><h1>{selected ? 'Detalhes do cadastro' : ({ dashboard: 'Painel da cidade', people: 'Indivíduos cadastrados', vehicles: 'Veículos cadastrados', vehicleInterest: 'Veículos de interesse', fiscalization: 'Materiais de fiscalização', patrolMap: 'Mapa', users: 'Gerenciar usuários' }[page] || 'Cadastro de Indivíduos')}</h1><p>{page === 'dashboard' ? 'Acompanhe os principais indicadores e acesse os módulos da unidade.' : 'Consulta protegida pelo mesmo acesso do sistema atual.'}</p></div>
            {page === 'dashboard' && <Button className="react-refresh-button" type="button" onClick={() => void loadDashboard()} disabled={busy} loading={busy} aria-busy={busy}><DashboardIcon name="refresh" />{busy ? 'Atualizando…' : 'Atualizar dados'}</Button>}
          </div>

          {page === 'users' && isMaster && (
            <div className="react-users-page">
              <section className="react-panel">
                <span className="react-eyebrow">NOVO ACESSO</span>
                <h2>Criar usuário de consulta</h2>
                <p>O usuário poderá pesquisar e visualizar os registros da cidade selecionada. Não poderá incluir, editar, arquivar ou excluir dados.</p>
                <form className="react-user-create-form" onSubmit={createViewerUser}>
                  <label>Nome do usuário<input className="react-search" value={newUserName} onChange={(event) => setNewUserName(event.target.value)} placeholder="Nome completo" maxLength={120} /></label>
                  <label>E-mail<input className="react-search" type="email" required value={newUserEmail} onChange={(event) => setNewUserEmail(event.target.value)} placeholder="usuario@exemplo.com" /></label>
                  <label>Cidade<select className="react-search" required value={newUserCity || activeCity.id} onChange={(event) => setNewUserCity(event.target.value)}>{cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}</select></label>
                  <div className="react-user-role"><strong>Perfil: Consulta (somente leitura)</strong><small>Permissão aplicada no banco de dados, não apenas na interface.</small></div>
                  <Button className="react-primary react-user-submit" type="submit" disabled={userBusy || !newUserEmail.trim()} loading={userBusy}>{userBusy ? 'Processando…' : 'Criar acesso e gerar código'}</Button>
                </form>
                {activationCode && <div className="react-activation-code"><strong>Código de primeiro acesso</strong><code>{activationCode}</code><p>Entregue este código ao usuário junto com o e-mail informado. O código expira em 7 dias e será usado para cadastrar a senha pessoal.</p></div>}
              </section>
              <section className="react-panel">
                <div className="react-list-heading"><div><span className="react-eyebrow">ACESSOS AUTORIZADOS</span><h2>Contas cadastradas</h2></div><Button className="react-refresh-button" type="button" onClick={() => void loadUsers()} disabled={userBusy} loading={userBusy}>{userBusy ? 'Atualizando…' : 'Atualizar lista'}</Button></div>
                {userBusy && <LoadingState variant="inline" title="Carregando usuários" message="" />}
                {!userBusy && authorizedUsers.length === 0 && <EmptyState title="Nenhuma autorização encontrada" detail="Os acessos autorizados aparecerão aqui." />}
                <div className="react-authorized-list">{authorizedUsers.map((entry) => <div className="react-authorized-row" key={entry.email}><span><strong>{entry.email}</strong><small>{(entry.city_roles || []).map((item) => cities.find((city) => city.id === item.city_id)?.name || 'Cidade').join(', ') || 'Cidade não identificada'}</small></span><span className="react-user-role-pill">{entry.role === 'viewer' ? 'Consulta' : entry.role === 'admin' ? 'Administrador' : 'Operador'}</span></div>)}</div>
              </section>
            </div>
          )}
          {(page === 'patrolMap' || (!isViewer && (page === 'vehicleInterest' || page === 'fiscalization'))) && <LegacyFeature page={page} activeCity={activeCity} session={session} isAdmin={isAdmin} />}
          {page === 'dashboard' && (
            <div className="react-dashboard">
              <section className="react-welcome">
                <div className="react-welcome-copy"><span className="react-welcome-eyebrow">UNIDADE ATIVA</span><h2>{activeCity.name}</h2><p>Painel de acompanhamento dos registros vinculados a esta cidade.</p></div>
                <div className="react-welcome-meta"><span>PERFIL DE ACESSO</span><strong>{roleLabel}</strong>{cities.length > 1 && <small>{cities.length} cidades disponíveis</small>}</div>
              </section>

              <div className="react-metrics">
                <Metric icon="people" label="Indivíduos cadastrados" value={stats.people === null ? '—' : number(stats.people)} detail="Registros ativos na cidade" />
                <Metric icon="document" label="Indivíduos com CPF" value={stats.cpf === null ? '—' : number(stats.cpf)} detail="CPF informado no cadastro" />
                <Metric icon="vehicle" label="Veículos cadastrados" value={stats.vehicles === null ? '—' : number(stats.vehicles)} detail="Registros ativos na cidade" />
                <Metric icon="shield" label="Mandados ativos" value={stats.warrants === null ? '—' : number(stats.warrants)} detail="Contagem pelo procedimento existente" />
              </div>

              <div className="react-dashboard-grid">
                <section className="react-panel react-coverage-panel">
                  <div className="react-section-heading"><div><span className="react-eyebrow">QUALIDADE CADASTRAL</span><h2>Preenchimento de CPF</h2></div><span className="react-count">{stats.cpf === null ? '—' : number(stats.cpf) + ' de ' + number(stats.people || 0)}</span></div>
                  <div className="react-coverage-value"><strong>{stats.people === null ? '—' : cpfCoverage + '%'}</strong><span>dos indivíduos ativos possuem CPF informado</span></div>
                  <div className="react-progress-track" role="progressbar" aria-label="Percentual de indivíduos com CPF informado" aria-valuemin="0" aria-valuemax="100" aria-valuenow={stats.people === null ? 0 : cpfCoverage}><span style={{ width: cpfCoverage + '%' }} /></div>
                  <p>{stats.people === null ? 'Aguardando consulta dos indicadores.' : stats.people === 0 ? 'Ainda não há indivíduos ativos cadastrados nesta cidade.' : 'Indicador calculado com os registros ativos da cidade.'}</p>
                </section>

                <section className="react-panel react-shortcuts-panel">
                  <div className="react-section-heading"><div><span className="react-eyebrow">NAVEGAÇÃO</span><h2>Acesso rápido</h2></div></div>
                  <div className="react-quick-grid">
                    <Button className="react-quick-action" onClick={() => setPage('people')}><span className="react-quick-icon"><DashboardIcon name="people" /></span><span><strong>Indivíduos</strong><small>Pesquisar cadastros</small></span><DashboardIcon name="arrow" /></Button>
                    <Button className="react-quick-action" onClick={() => setPage('vehicles')}><span className="react-quick-icon"><DashboardIcon name="vehicle" /></span><span><strong>Veículos</strong><small>Consultar registros</small></span><DashboardIcon name="arrow" /></Button>
                    {!isViewer && <Button className="react-quick-action" onClick={() => setPage('vehicleInterest')}><span className="react-quick-icon"><DashboardIcon name="shield" /></span><span><strong>Veículos de interesse</strong><small>Consultar módulo</small></span><DashboardIcon name="arrow" /></Button>}
                    {!isViewer && activeCity.id === '10000000-0000-4000-8000-000000000001' && <Button className="react-quick-action" onClick={() => setPage('fiscalization')}><span className="react-quick-icon"><DashboardIcon name="document" /></span><span><strong>Fiscalização</strong><small>Acessar materiais</small></span><DashboardIcon name="arrow" /></Button>}
                  </div>
                </section>
              </div>
              <p className="react-dashboard-footnote">Os indicadores respeitam a cidade ativa e as permissões da sessão autenticada.</p>
            </div>
          )}

          {(page === 'people' || page === 'vehicles') && !selected && <section className="react-panel"><div className="react-list-heading"><div><span className="react-eyebrow">PESQUISA</span><h2>{page === 'people' ? 'Localizar indivíduo' : 'Localizar veículo'}</h2></div><span className="react-count">{number(records.length)} resultado(s)</span></div><div className="react-search-wrap"><DashboardIcon name="search" /><input className="react-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={page === 'people' ? 'Nome, CPF, RG ou matrícula' : 'Placa, marca, modelo ou cor'} aria-label="Pesquisar registros" /></div><p className="react-helper">A pesquisa respeita a cidade ativa e as regras de acesso do banco.</p>{busy && <LoadingState variant="inline" title="Consultando registros" message="" />}{!busy && records.length === 0 && <EmptyState title="Nenhum registro encontrado" detail="Confira os termos da pesquisa ou tente novamente." />}{records.length > 0 && <div className="react-record-list">{records.map((record) => <Button className="react-record-row" key={record.id} onClick={() => void openDetail(record.id, page, record)}><span className="react-record-avatar">{record.photo_url ? <img src={record.photo_url} alt="" loading="lazy" decoding="async" /> : <DashboardIcon name={page === 'people' ? 'people' : 'vehicle'} />}</span><span className="react-record-copy"><strong>{page === 'people' ? record.full_name : record.plate}</strong><small>{page === 'people' ? ['CPF: ' + (record.cpf_digits || '—'), 'RG: ' + (record.rg || '—')].join(' · ') : [record.make, record.model, record.color].filter(Boolean).join(' · ') || 'Dados complementares não informados'}</small></span><span className="react-record-arrow"><DashboardIcon name="arrow" /></span></Button>)}</div>}</section>}

          {selected && <section className="react-panel react-detail" aria-busy={selectedLoading}><Button className="react-back" onClick={() => { detailRequestRef.current += 1; setSelectedLoading(false); setSelected(null); }}><DashboardIcon name="arrow" /> Voltar à lista</Button><span className="react-eyebrow">CONSULTA INDIVIDUAL</span><h2>{selected.kind === 'people' ? selected.data.full_name : selected.data.plate}</h2>{selected.photos?.length > 0 && <div className="react-detail-gallery">{selected.photos.map((photo, index) => <a key={photo.id || photo.photo_path || index} href={photo.url} target="_blank" rel="noopener noreferrer"><img src={photo.url} alt={"Fotografia " + (index + 1)} loading={index === 0 ? "eager" : "lazy"} /><small>{photo.is_cover ? "Foto principal" : "Fotografia " + (index + 1)}</small></a>)}</div>}{selectedLoading && <LoadingState variant="section" className="record-detail-loading" title={selected.kind === 'people' ? 'Preparando ficha do indivíduo' : 'Preparando ficha do veículo'} message="Identificação e fotografia disponíveis. Carregando os demais dados do cadastro." skeleton preview={{ title: selected.kind === 'people' ? selected.data.full_name : selected.data.plate, subtitle: selected.kind === 'people' ? [selected.data.alias ? 'Vulgo: ' + selected.data.alias : null, selected.data.cpf_digits ? 'CPF: ' + selected.data.cpf_digits : null, selected.data.rg ? 'RG: ' + selected.data.rg : null].filter(Boolean).join(' · ') : [selected.data.make, selected.data.model, selected.data.color].filter(Boolean).join(' · '), photoUrl: selected.photos?.[0]?.url || selected.data.photo_url || '' }} />} {selected.detailError && <div className="react-error" role="alert">{selected.detailError} <Button type="button" variant="secondary" onClick={() => void openDetail(selected.data.id)}>Tentar novamente</Button></div>}<div className="react-detail-grid">{Object.entries(selected.data).filter(([key, value]) => !['id', 'created_at'].includes(key) && value !== null && value !== '').map(([key, value]) => <div className="react-detail-field" key={key}><small>{({ full_name: 'Nome completo', cpf_digits: 'CPF', rg: 'RG', registration: 'Matrícula', alias: 'Apelido / vulgo', birthday: 'Nascimento', address_primary: 'Endereço principal', address_secondary: 'Endereço secundário', occurrence_notes: 'Crimes / anotações de ocorrência', occurrence_reference: 'Referência da ocorrência', notes: 'Anotações', plate: 'Placa', make: 'Marca', model: 'Modelo', color: 'Cor' })[key] || key}</small><strong>{key === 'birthday' ? date(value) : String(value)}</strong></div>)}</div><small className="react-detail-date">Cadastro criado em {selected.data.created_at ? new Date(selected.data.created_at).toLocaleString('pt-BR') : '—'}</small></section>}
          {!['vehicleInterest', 'fiscalization'].includes(page) && <p className="react-readonly-note">Etapa de consulta: esta interface não cria, edita, arquiva nem exclui registros.</p>}
        </section>
      </main>

      <nav className="react-bottom-nav" aria-label="Navegação inferior">
        <Button className={'react-bottom-nav-item ' + (page === 'people' ? 'active' : '')} type="button" onClick={() => { setPage('people'); setSelected(null); setSearch(''); }}><DashboardIcon name="people" /><span>Indivíduos</span></Button>
        <Button className={'react-bottom-nav-item ' + (page === 'vehicles' ? 'active' : '')} type="button" onClick={() => { setPage('vehicles'); setSelected(null); setSearch(''); }}><DashboardIcon name="vehicle" /><span>Veículos</span></Button>
        <Button className="react-bottom-nav-item" type="button" disabled title="Módulo de mandados ainda não integrado à interface React"><DashboardIcon name="document" /><span>Mandados</span></Button>
        <Button className={'react-bottom-nav-item ' + (page === 'patrolMap' ? 'active' : '')} type="button" onClick={() => { setPage('patrolMap'); setSelected(null); }}><span className="react-bottom-map-icon" aria-hidden="true">⌖</span><span>Mapa</span></Button>
      </nav>
    </div>
  );
}
