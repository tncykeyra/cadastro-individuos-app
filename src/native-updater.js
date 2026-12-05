import { Capacitor, registerPlugin } from '@capacitor/core';
import packageJson from '../package.json';

const APP_VERSION = String(packageJson.version || '0.0.0');
const RELEASE_API = 'https://api.github.com/repos/tncykeyra/cadastro-individuos-app/releases/latest';
const AppUpdater = registerPlugin('AppUpdater');
let checkInProgress = false;
const LAST_DECLINED_KEY = 'cadastro-criminal-update-declined-at';

function compareVersions(left, right) {
  const a = String(left).split('.').map(Number);
  const b = String(right).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const delta = (a[i] || 0) - (b[i] || 0);
    if (delta) return delta;
  }
  return 0;
}

export async function checkNativeAppUpdate({ silent = true } = {}) {
  if (!Capacitor.isNativePlatform() || checkInProgress) return false;
  if (!navigator.onLine) { if (!silent) window.alert('Sem conexão com a internet. Não foi possível consultar atualizações.'); return false; }
  checkInProgress = true;
  try {
    const response = await fetch(RELEASE_API, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' }
    });
    if (!response.ok) throw new Error('Não foi possível consultar a versão publicada.');
    const release = await response.json();
    const match = /^v?(\d+\.\d+\.\d+)$/.exec(String(release.tag_name || ''));
    if (!match || compareVersions(match[1], APP_VERSION) <= 0) { if (!silent) window.alert('O aplicativo já está atualizado.'); return false; }
    const asset = (release.assets || []).find(item =>
      item.name === `cadastro-criminal-android-${match[1]}.apk` &&
      typeof item.browser_download_url === 'string' &&
      item.browser_download_url.startsWith('https://')
    );
    if (!asset) throw new Error('A versão mais recente ainda não possui APK publicado.');
    const declinedAt = Number(localStorage.getItem(LAST_DECLINED_KEY) || 0);
    if (declinedAt && Date.now() - declinedAt < 24 * 60 * 60 * 1000) return false;
    const accepted = window.confirm(
      `Há uma atualização do Cadastro Criminal disponível.\\n\\nVersão instalada: ${APP_VERSION}\\nNova versão: ${match[1]}\\n\\nDeseja baixar e instalar agora?`
    );
    if (!accepted) { localStorage.setItem(LAST_DECLINED_KEY, String(Date.now())); return false; }
    localStorage.removeItem(LAST_DECLINED_KEY);
    await AppUpdater.downloadAndInstall({ url: asset.browser_download_url });
    return true;
  } catch (error) {
    if (!silent) window.alert(error?.message || 'Não foi possível verificar atualizações.');
    console.warn('Verificação de atualização nativa:', error);
    return false;
  } finally {
    checkInProgress = false;
  }
}

export function startNativeAppUpdateChecks() {
  const button = document.getElementById('appUpdateButton');
  if (!Capacitor.isNativePlatform()) {
    if (button) button.hidden = true;
    return;
  }
  if (button) {
    button.hidden = false;
    button.addEventListener('click', async () => {
      if (button.dataset.checking === 'true') return;
      button.dataset.checking = 'true';
      button.classList.add('is-checking');
      button.disabled = true;
      try { await checkNativeAppUpdate({ silent: false }); }
      finally {
        button.dataset.checking = 'false';
        button.classList.remove('is-checking');
        button.disabled = false;
      }
    });
  }
  const run = () => {
    if (document.visibilityState === 'visible') void checkNativeAppUpdate();
  };
  window.addEventListener('online', run);
  window.addEventListener('focus', run);
  window.addEventListener('pageshow', run);
  document.addEventListener('visibilitychange', run);
  run();
  window.setInterval(run, 12 * 60 * 60 * 1000);
}
