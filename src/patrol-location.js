import { Capacitor, registerPlugin } from '@capacitor/core';
// Rastreador compartilhado durante a sessão autenticada.
// No Android, mantém um serviço de localização em primeiro plano (gratuito, nativo).
// Na PWA, utiliza a Geolocation API do navegador.
let watchId = null;
let nativeWatchId = null;
let current = null;
let status = 'searching';
let nativeStarted = false;
let listeners = new Set();
let visibilityHandler = null;
const ACTIVE_SHIFT_KEY = 'cadastro-patrol-active-v1';
function hasStoredActiveShift(){try{return Boolean(JSON.parse(localStorage.getItem(ACTIVE_SHIFT_KEY)||'null')?.id)}catch{return false}}

function publish(nextStatus, position = current) {
  status = nextStatus;
  current = position;
  const snapshot = { status, position: current };
  listeners.forEach((listener) => listener(snapshot));
}

function handlePosition(position) {
  const coords = position?.coords || {};
  if (!Number.isFinite(Number(coords.latitude)) || !Number.isFinite(Number(coords.longitude))) return;
  const incoming = {
    lat: Number(coords.latitude),
    lng: Number(coords.longitude),
    accuracy: Math.max(0, Number(coords.accuracy) || 0),
    timestamp: Number(position.timestamp) || Date.now(),
  };
  // Ignora correções antigas ou muito menos precisas vindas do cache do serviço.
  if (current) {
    const currentTime = Number(current.timestamp) || 0;
    const incomingTime = Number(incoming.timestamp) || Date.now();
    if (incomingTime < currentTime) return;
    if (incoming.accuracy > Math.max(current.accuracy * 1.5, current.accuracy + 25) && incomingTime <= currentTime + 5000) return;
  }
  publish('active', incoming);
}

function handleError(error) {
  const nextStatus = error?.code === 1 || error?.message?.toLowerCase?.().includes('denied') ? 'denied' : 'lost';
  publish(nextStatus, current);
}

export function getPatrolLocationSnapshot() {
  return { status, position: current };
}

export function subscribePatrolLocation(listener) {
  listeners.add(listener);
  listener(getPatrolLocationSnapshot());
  return () => listeners.delete(listener);
}

async function startNativeTracking() {
  const [{ Geolocation }, { LocalNotifications }] = await Promise.all([
    import('@capacitor/geolocation'),
    import('@capacitor/local-notifications'),
  ]);
  const permission = await Geolocation.checkPermissions();
  const locationPermission = permission.location;
  if (locationPermission !== 'granted' && locationPermission !== 'limited') {
    const requested = await Geolocation.requestPermissions();
    if (requested.location !== 'granted' && requested.location !== 'limited') {
      publish('denied', current);
      return false;
    }
  }
  try {
    const notificationPermission = await LocalNotifications.checkPermissions();
    if (notificationPermission.display !== 'granted') await LocalNotifications.requestPermissions();
  } catch (error) {
    console.warn('Permissão de notificação não concedida; o Android ainda pode exibir a notificação do serviço na área de tarefas.', error);
  }
  const PatrolBackground = registerPlugin('PatrolBackground');
  try {
    await PatrolBackground.start();
    nativeStarted = true;
  } catch (error) {
    console.warn('Não foi possível iniciar o serviço nativo de GPS em primeiro plano.', error);
    // O rastreamento em primeiro plano continua disponível pelo plugin Geolocation.
  }
  if (nativeWatchId === null) {
    nativeWatchId = await Geolocation.watchPosition(
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
      (position, error) => error ? handleError(error) : handlePosition(position),
    );
  }
  const latest = await PatrolBackground.getLatest().catch(() => null);
  if (latest?.lat != null && latest?.lng != null && Date.now() - Number(latest.timestamp || 0) < 30000) {
    handlePosition({ coords: { latitude: latest.lat, longitude: latest.lng, accuracy: latest.accuracy }, timestamp: latest.timestamp });
  }
  return true;
}

export async function startPatrolLocation() {
  if (watchId !== null || nativeWatchId !== null) return true;
  if (Capacitor.isNativePlatform()) {
    try {
      return await startNativeTracking();
    } catch (error) {
      console.warn('Falha ao preparar permissões de localização do Android.', error);
      handleError(error);
      return false;
    }
  }
  if (!('geolocation' in navigator) || !window.isSecureContext) {
    publish('unsupported', current);
    return false;
  }
  watchId = navigator.geolocation.watchPosition(
    handlePosition,
    handleError,
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
  );
  visibilityHandler = () => {
    if (document.visibilityState !== 'visible') return;
    navigator.geolocation.getCurrentPosition(
      handlePosition,
      handleError,
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  };
  document.addEventListener('visibilitychange', visibilityHandler);
  if (document.visibilityState === 'visible') visibilityHandler();
  return true;
}

export async function stopPatrolLocation() {
  if (watchId !== null && 'geolocation' in navigator) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  if (nativeWatchId !== null) {
    try {
      const { Geolocation } = await import('@capacitor/geolocation');
      await Geolocation.clearWatch({ id: nativeWatchId });
    } catch {}
  }
  nativeWatchId = null;
  if (nativeStarted) {
    try {
      const { registerPlugin } = await import('@capacitor/core');
      await registerPlugin('PatrolBackground').stop();
    } catch {}
  }
  nativeStarted = false;
  if (visibilityHandler) document.removeEventListener('visibilitychange', visibilityHandler);
  visibilityHandler = null;
  current = null;
  publish('stopped', null);
}
