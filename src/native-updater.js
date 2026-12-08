import { Capacitor, registerPlugin } from '@capacitor/core';
import packageJson from '../package.json';

const APP_VERSION = String(packageJson.version || '0.0.0');
const REPOSITORY = 'https://github.com/tncykeyra/cadastro-individuos-app';
const RELEASE_API = 'https://api.github.com/repos/tncykeyra/cadastro-individuos-app/releases/latest';
const RELEASES_API = 'https://api.github.com/repos/tncykeyra/cadastro-individuos-app/releases?per_page=100';
const AppUpdater = registerPlugin('AppUpdater');
let checkInProgress = false;
let downloadMonitorActive = false;
const LAST_DECLINED_KEY = 'cadastro-criminal-update-declined-at';
const PENDING_VERSION_KEY = 'cadastro-criminal-update-pending-version';
let startupChecksStarted = false;
let lastAutomaticCheckAt = 0;

function compareVersions(left, right) {
  const a = String(left).split('.').map(Number);
  const b = String(right).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const delta = (a[i] || 0) - (b[i] || 0);
    if (delta) return delta;
  }
  return 0;
}

function reportUpdateStatus(callback, message) {
  if (typeof callback !== 'function') return;
  try { callback(message); } catch (error) { console.warn('Status da atualização:', error); }
}

function wait(ms) {
  return new Promise(resolve => window.setTimeout(resolve, ms));
}

async function monitorNativeDownload(onStatus) {
  if (downloadMonitorActive) return;
  downloadMonitorActive = true;
  const startedAt = Date.now();
  let lastDownloadedBytes = -1;
  let lastProgressAt = Date.now();
  try {
    while (Date.now() - startedAt < 2 * 60 * 60 * 1000) {
      const state = await AppUpdater.getDownloadStatus();
      if (state?.status === 'completed') {
        reportUpdateStatus(onStatus, 'Download concluído. Abrindo o instalador do Android...');
        try {
          await AppUpdater.openInstaller();
          reportUpdateStatus(onStatus, 'Instalador aberto. Confirme a instalação na tela do Android.');
        } catch (error) {
          reportUpdateStatus(onStatus, 'APK baixado. Toque na notificação do Android para instalar.');
          console.warn('Abertura automática do instalador:', error);
        }
        return;
      }
      if (state?.status === 'downloading') {
        const downloadedBytes = Math.max(0, Number(state.bytesDownloaded) || 0);
        const totalBytes = Math.max(0, Number(state.bytesTotal) || 0);
        if (downloadedBytes > lastDownloadedBytes) {
          lastDownloadedBytes = downloadedBytes;
          lastProgressAt = Date.now();
        }
        const progress = totalBytes > 0
          ? ' (' + Math.min(100, Math.round(downloadedBytes / totalBytes * 100)) + '%)'
          : downloadedBytes > 0 ? ' (' + (downloadedBytes / 1048576).toFixed(1) + ' MB)' : '';
        reportUpdateStatus(onStatus, downloadedBytes > 0
          ? 'Baixando atualização' + progress + '...'
          : 'Download aguardando início no Android...');
        if (Date.now() - lastProgressAt >= 90000) {
          await AppUpdater.cancelDownload().catch(() => {});
          localStorage.removeItem(PENDING_VERSION_KEY);
          reportUpdateStatus(onStatus, 'O download ficou sem progresso por 90 segundos. A solicitação travada foi cancelada. Toque em atualizar novamente para iniciar uma nova transferência.');
          return;
        }
      }
      if (state?.status === 'paused') {
        localStorage.removeItem(PENDING_VERSION_KEY);
        await AppUpdater.cancelDownload().catch(() => {});
        reportUpdateStatus(onStatus, 'O Android pausou o download. Toque em atualizar novamente para reiniciar.');
        return;
      }
      if (state?.status === 'failed' || state?.status === 'missing' || state?.status === 'idle') {
        await AppUpdater.cancelDownload().catch(() => {});
        localStorage.removeItem(PENDING_VERSION_KEY);
        reportUpdateStatus(onStatus, 'A solicitação anterior não está ativa ou falhou. Ela foi limpa; toque em atualizar novamente para iniciar outro download.');
        return;
      }
      await wait(1200);
    }
    reportUpdateStatus(onStatus, 'O download continua em segundo plano. A notificação avisará quando estiver pronto.');
  } catch (error) {
    reportUpdateStatus(onStatus, 'Download em andamento. O Android avisará quando o APK estiver pronto.');
    console.warn('Acompanhamento do download nativo:', error);
  } finally {
    downloadMonitorActive = false;
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timeout);
  }
}

async function fetchLatestRelease(onStatus) {
  const isPreviewBuild = import.meta.env.VITE_PREVIEW_BUILD === 'true';

  // O canal de revisão consulta apenas releases preview-vX.Y.Z.
  if (isPreviewBuild) {
    const response = await fetchWithTimeout(RELEASES_API, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' }
    }, 7000);
    if (!response.ok) throw new Error('GitHub API respondeu HTTP ' + response.status + '.');
    const releases = await response.json();
    const candidates = (Array.isArray(releases) ? releases : [])
      .map(release => {
        const match = /^preview-v(\\d+\\.\\d+\\.\\d+)$/.exec(String(release?.tag_name || ''));
        return match && !release?.draft ? { release, version: match[1] } : null;
      })
      .filter(Boolean)
      .sort((a, b) => compareVersions(b.version, a.version));
    if (!candidates.length) {
      throw new Error('Ainda não existe uma atualização publicada para o canal de revisão.');
    }
    return candidates[0].release;
  }

  // A rota /releases/latest pode ficar apontando para uma versão anterior
  // quando uma publicação concorrente atualiza o marcador "latest" fora de ordem.
  // A lista de releases é a fonte de verdade: escolhemos a maior versão estável
  // que já possui o APK esperado, sem depender da ordem de publicação/atualização.
  let releasesListLoaded = false;
  try {
    const response = await fetchWithTimeout(RELEASES_API, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' }
    }, 7000);
    if (!response.ok) throw new Error('GitHub API respondeu HTTP ' + response.status + '.');
    const releases = await response.json();
    releasesListLoaded = true;
    const candidates = (Array.isArray(releases) ? releases : [])
      .map(release => {
        const match = /^v?(\\d+\\.\\d+\\.\\d+)$/.exec(String(release?.tag_name || ''));
        if (!match || release?.draft || release?.prerelease) return null;
        const expectedName = 'cadastro-criminal-android-' + match[1] + '.apk';
        const asset = (release.assets || []).find(item =>
          item.name === expectedName &&
          typeof item.browser_download_url === 'string' &&
          item.browser_download_url.startsWith('https://')
        );
        return asset ? { release, version: match[1] } : null;
      })
      .filter(Boolean)
      .sort((a, b) => compareVersions(b.version, a.version));
    if (!candidates.length) {
      throw new Error('Nenhuma versão estável com APK publicado foi encontrada.');
    }
    return candidates[0].release;
  } catch (error) {
    if (releasesListLoaded) throw error;
    console.warn('Consulta da lista de versões falhou; tentando rota compatível:', error);
  }

  let apiFailure = null;
  try {
    const response = await fetchWithTimeout(RELEASE_API, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' }
    });
    if (response.ok) {
      const release = await response.json();
      const match = /^v?(\\d+\\.\\d+\\.\\d+)$/.exec(String(release?.tag_name || ''));
      const expectedName = match ? 'cadastro-criminal-android-' + match[1] + '.apk' : '';
      if (match && (release.assets || []).some(item => item.name === expectedName)) return release;
    } else {
      apiFailure = new Error('GitHub API respondeu HTTP ' + response.status + '.');
    }
  } catch (error) {
    apiFailure = error;
  }

  try {
    reportUpdateStatus(onStatus, 'A consulta principal demorou. Tentando uma rota alternativa...');
    const response = await fetchWithTimeout(REPOSITORY + '/releases/latest', {
      cache: 'no-store',
      redirect: 'follow',
      headers: { Accept: 'text/html' }
    });
    if (!response.ok) throw new Error('Página de versões respondeu HTTP ' + response.status + '.');
    const finalUrl = String(response.url || '');
    const html = await response.text();
    const tag = finalUrl.match(/\\/releases\\/tag\\/v?(\\d+\\.\\d+\\.\\d+)/) ||
      html.match(/\\/releases\\/tag\\/v?(\\d+\\.\\d+\\.\\d+)/);
    if (!tag) throw new Error('Não foi possível identificar a versão mais recente publicada.');
    const version = tag[1];
    return {
      tag_name: 'v' + version,
      assets: [{
        name: 'cadastro-criminal-android-' + version + '.apk',
        browser_download_url: REPOSITORY + '/releases/download/v' + version + '/cadastro-criminal-android-' + version + '.apk'
      }]
    };
  } catch (fallbackError) {
    throw new Error('Não foi possível consultar a versão publicada. ' +
      (fallbackError?.message || apiFailure?.message || 'Verifique sua conexão e tente novamente.'));
  }
}
export async function checkNativeAppUpdate({ silent = true, force = false, onStatus } = {}) {
  const isPreviewBuild = import.meta.env.VITE_PREVIEW_BUILD === 'true';
  // A revisão consulta exclusivamente releases preview-vX.Y.Z.
  if (!Capacitor.isNativePlatform() || checkInProgress || (isPreviewBuild && silent)) return false;
  if (!navigator.onLine) {
    if (!silent) window.alert('Sem conexão com a internet. Conecte-se e tente novamente.');
    return false;
  }
  checkInProgress = true;
  reportUpdateStatus(onStatus, 'Verificando atualização...');
  try {
    const pendingVersion = String(localStorage.getItem(PENDING_VERSION_KEY) || '');
    if (pendingVersion && compareVersions(APP_VERSION, pendingVersion) >= 0) {
      localStorage.removeItem(PENDING_VERSION_KEY);
    } else if (pendingVersion) {
      const pendingDownload = await AppUpdater.getDownloadStatus().catch(() => ({ status: 'missing' }));
      if (pendingDownload?.status === 'downloading') {
        reportUpdateStatus(onStatus, 'Localizei um download anterior. Vou verificar o progresso e recuperar a transferência se ela estiver parada...');
        void monitorNativeDownload(onStatus);
        return false;
      }
      if (pendingDownload?.status === 'paused') {
        await AppUpdater.cancelDownload().catch(() => {});
        localStorage.removeItem(PENDING_VERSION_KEY);
      }
      if (pendingDownload?.status === 'completed') {
        try { await AppUpdater.openInstaller(); } catch (error) {
          reportUpdateStatus(onStatus, 'O APK está baixado. Use a notificação do Android para instalar.');
        }
        return false;
      }
      localStorage.removeItem(PENDING_VERSION_KEY);
    }
    const release = await fetchLatestRelease(onStatus);
    const releaseTag = String(release.tag_name || '');
    const match = (isPreviewBuild
      ? /^preview-v(\d+\.\d+\.\d+)$/
      : /^v?(\d+\.\d+\.\d+)$/).exec(releaseTag);
    if (!match) throw new Error('A versão publicada possui uma identificação inválida para este canal.');
    if (compareVersions(match[1], APP_VERSION) <= 0) {
      if (!silent) window.alert('Você já está usando a versão mais recente do Cadastro Criminal.');
      return false;
    }
    const expectedName = (isPreviewBuild ? 'cadastro-criminal-revisao-' : 'cadastro-criminal-android-') + match[1] + '.apk';
    const listedAsset = (release.assets || []).find(item =>
      item.name === expectedName &&
      typeof item.browser_download_url === 'string' &&
      item.browser_download_url.startsWith('https://')
    );
    const assetUrl = listedAsset?.browser_download_url ||
      (releaseTag && REPOSITORY + '/releases/download/' + encodeURIComponent(releaseTag) + '/' + expectedName);
    if (!assetUrl) throw new Error('A versão mais recente ainda não possui APK publicado.');
    const declinedAt = Number(localStorage.getItem(LAST_DECLINED_KEY) || 0);
    if (!force && declinedAt && Date.now() - declinedAt < 24 * 60 * 60 * 1000) return false;
    const accepted = window.confirm(
      (isPreviewBuild ? 'Esta atualização pertence exclusivamente ao canal de revisão. O APK principal não será alterado.\n\n' : '') +
      'Há uma atualização do Cadastro Criminal disponível.\n\n' +
      'Versão instalada: ' + APP_VERSION + '\n' +
      'Nova versão: ' + match[1] + '\n\nDeseja baixar e instalar agora?'
    );
    if (!accepted) {
      localStorage.setItem(LAST_DECLINED_KEY, String(Date.now()));
      return false;
    }
    localStorage.removeItem(LAST_DECLINED_KEY);
    reportUpdateStatus(onStatus, 'Preparando download...');
    await AppUpdater.downloadAndInstall({ url: assetUrl });
    localStorage.setItem(PENDING_VERSION_KEY, match[1]);
    reportUpdateStatus(onStatus, 'Download iniciado. O instalador será aberto assim que o APK estiver pronto.');
    void monitorNativeDownload(onStatus);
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
  if (!Capacitor.isNativePlatform() || startupChecksStarted) return;
  startupChecksStarted = true;
  const run = () => {
    if (document.visibilityState !== 'visible' || !navigator.onLine) return;
    if (Date.now() - lastAutomaticCheckAt < 60 * 1000) return;
    lastAutomaticCheckAt = Date.now();
    void checkNativeAppUpdate({ silent: true, force: false });
  };
  // Uma única consulta ao iniciar evita diálogos duplicados causados por focus/pageshow.
  window.setTimeout(run, 3500);
  window.addEventListener('online', run);
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') run();
  });
}
