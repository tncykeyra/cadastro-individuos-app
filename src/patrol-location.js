// Rastreador compartilhado durante a sessão autenticada. Não persiste nem transmite coordenadas.
let watchId = null;
let current = null;
let status = 'searching';
const listeners = new Set();
let visibilityHandler = null;

function publish(nextStatus, position = current) {
  status = nextStatus;
  current = position;
  const snapshot = { status, position: current };
  listeners.forEach((listener) => listener(snapshot));
}

function handlePosition(position) {
  const point = {
    lat: position.coords.latitude,
    lng: position.coords.longitude,
    accuracy: Math.max(0, Number(position.coords.accuracy) || 0),
    timestamp: position.timestamp || Date.now(),
  };
  publish('active', point);
}

function handleError(error) {
  const nextStatus = error?.code === 1 ? 'denied' : 'lost';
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

export function startPatrolLocation() {
  if (watchId !== null) return;
  if (!('geolocation' in navigator) || !window.isSecureContext) {
    publish('unsupported', current);
    return;
  }

  // watchPosition fica ativo enquanto a sessão React permanece montada,
  // inclusive durante a troca entre as abas internas do aplicativo.
  watchId = navigator.geolocation.watchPosition(
    handlePosition,
    handleError,
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
  );

  // Navegadores podem suspender atualizações quando a página fica oculta.
  // Ao retornar ao primeiro plano, solicita uma posição nova sem bloquear a interface.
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
}

export function stopPatrolLocation() {
  if (watchId !== null && 'geolocation' in navigator) {
    navigator.geolocation.clearWatch(watchId);
  }
  watchId = null;
  if (visibilityHandler) document.removeEventListener('visibilitychange', visibilityHandler);
  visibilityHandler = null;
  current = null;
  publish('stopped', null);
}
