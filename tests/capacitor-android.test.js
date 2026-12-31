import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [pkg, config, main, workflow, readme, reactApp, pdfViewer, patrolCss, patrolMap] = await Promise.all([
  readFile(new URL('../package.json', import.meta.url), 'utf8'),
  readFile(new URL('../capacitor.config.json', import.meta.url), 'utf8'),
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../.github/workflows/build-android.yml', import.meta.url), 'utf8'),
  readFile(new URL('../README.md', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/App.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/pdf-viewer.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/master-live-patrol-map.css', import.meta.url), 'utf8'),
  readFile(new URL('../src/master-live-patrol-map.js', import.meta.url), 'utf8'),
]);

test('Capacitor usa identificador Android permanente e os arquivos web compilados', () => {
  const parsed = JSON.parse(pkg);
  assert.equal(parsed.dependencies['@capacitor/core'], '^8.0.0');
  assert.equal(parsed.dependencies['@capacitor/app'], '^8.0.0');
  assert.equal(parsed.dependencies['@capacitor/browser'], '^8.0.0');
  assert.equal(parsed.dependencies['@capacitor/geolocation'], '^8.0.0');
  assert.equal(parsed.dependencies['@capacitor/local-notifications'], '^8.0.0');
  assert.equal(parsed.dependencies['@capacitor/camera'], '^8.0.0');
  assert.equal(JSON.parse(config).appId, 'br.com.cadastrocriminal.app');
  assert.equal(JSON.parse(config).webDir, 'dist');
  assert.equal(JSON.parse(config).server.androidScheme, 'http');
  assert.match(parsed.version, /^\d+\.\d+\.\d+$/, 'a versão do APK deve acompanhar a versão oficial do package.json');
  assert.equal(JSON.parse(config).plugins.StatusBar.overlaysWebView, false);
  assert.equal(JSON.parse(config).plugins.StatusBar.backgroundColor, '#50595e');
  assert.ok(workflow.indexOf('super.onCreate(savedInstanceState);') < workflow.indexOf('WindowCompat.setDecorFitsSystemWindows(getWindow(), false);'), 'o modo edge-to-edge deve ser configurado depois da inicialização do Capacitor');
  assert.match(workflow, /WindowInsetsCompat\.Type\.systemBars\(\)/);
  assert.match(workflow, /view\.setPadding\(view\.getPaddingLeft\(\), barsInsets\.top, view\.getPaddingRight\(\), barsInsets\.bottom\)/);
  assert.match(workflow, /ViewCompat\.requestApplyInsets\(content\)/);
  assert.equal(parsed.dependencies['@capacitor/filesystem'], '^8.0.0');
  assert.equal(parsed.dependencies['@capacitor/share'], '^8.0.0');
  assert.equal(parsed.dependencies['@capacitor/status-bar'], '^8.0.0');
  assert.equal(JSON.parse(config).plugins.CapacitorHttp.enabled, true);
});

test('PWA não injeta botão ou solicitação de instalação no cabeçalho do aplicativo', () => {
  assert.doesNotMatch(main, /beforeinstallprompt|installButton/);
  assert.doesNotMatch(readme, /beforeinstallprompt/);
});

test('APK Android não registra nem executa o Service Worker do PWA', () => {
  assert.match(main, /if\(!Capacitor\.isNativePlatform\(\)&&'serviceWorker' in navigator/);
  assert.doesNotMatch(main, /if\('serviceWorker' in navigator&&location\.protocol/);
  assert.match(main, /location\.replace\('https:\/\/tncykeyra\.github\.io\/cadastro-individuos-app\/'\)/);
  assert.equal(JSON.parse(config).server.androidScheme, 'http');
});

test('login Google nativo usa PKCE e retorna pelo deep link sem alterar o fluxo PWA', () => {
  assert.match(main, /flowType:native\?'pkce':'implicit'/);
  assert.match(main, /detectSessionInUrl:!native/);
  assert.match(main, /br\.com\.cadastrocriminal\.app:\/\/auth\/callback/);
  assert.match(main, /skipBrowserRedirect:true/);
  assert.match(main, /exchangeCodeForSession\(code\)/);
  assert.match(main, /setSession\(\{access_token,refresh_token\}\)/);
});

test('pipeline Android testa, compila e disponibiliza APK separado do deploy PWA', () => {
  assert.match(workflow, /npm test/);
  assert.match(workflow, /npm run build/);
  assert.match(workflow, /npx cap add android/);
  assert.match(workflow, /npx cap sync android/);
  assert.match(workflow, /ACCESS_FINE_LOCATION/);
  assert.match(workflow, /POST_NOTIFICATIONS/);
  assert.match(workflow, /PatrolLocationService/);
  assert.match(workflow, /PatrolBackgroundPlugin/);
  assert.match(workflow, /assembleRelease/);
  assert.doesNotMatch(workflow, /assembleDebug/);
  assert.match(workflow, /const \{ version \} = JSON\.parse\(fs\.readFileSync\('package\.json'/);
  assert.match(workflow, /app-release\.apk/);
  assert.match(workflow, /versionName.*version/);
  assert.match(workflow, /versionCode.*versionCode/);
  assert.match(workflow, /steps\.app_version\.outputs\.version/);
  assert.match(workflow, /upload-artifact@v4/);
  assert.match(workflow, /rsvg-convert/);
  assert.match(workflow, /mipmap-anydpi-v26/);
  assert.match(workflow, /ic_launcher_foreground/);
  assert.match(readme, /PWA continua sendo publicada/);
  assert.match(readme, /Redirect URLs/);
});


test('fotos no APK usam HTTP nativo e não dependem do CORS do WebView', () => {
  assert.match(reactApp, /CapacitorHttp\.get/);
  assert.match(reactApp, /responseType: 'blob'/);
  assert.match(reactApp, /Capacitor\.isNativePlatform\(\)/);
  assert.match(reactApp, /atob\(result\.data/);
  assert.match(reactApp, /URL\.createObjectURL\(blob\)/);
  assert.match(reactApp, /DRIVE_FUNCTION_URL \+ '\/photo\?id='/);
});


test('compartilhamento de PDF identifica indivíduos, veículos e mandados', () => {
  assert.match(main, /filenameParts=entity==='people'\?\[formatPersonName\(record\.full_name\),record\.cpf_digits\?'CPF-'\+formatCpf\(record\.cpf_digits\)/);
  assert.match(main, /shareDetails=entity==='people'\?\[formatPersonName\(record\.full_name\),record\.cpf_digits\?'CPF: '\+formatCpf\(record\.cpf_digits\)/);
  assert.match(main, /\[record\.plate,record\.make,record\.model\]/);
  assert.match(main, /async function openWarrantDocument\(path,documentId\)/);
  assert.match(main, /from\('arrest_warrant_documents'\)\.select\('file_name,warrant_id'\)/);
  assert.match(main, /from\('arrest_warrants'\)\.select\('full_name,warrant_number'\)/);
  assert.ok(main.includes("filename:'Mandado '+safeName+'.pdf'"));
  assert.match(main, /const personName=formatPersonName\(warrant\?\.full_name\|\|''\)/);
  assert.match(main, /if\(!personName\)throw new Error/);
  assert.match(main, /const safeName=personName.replace/);
  assert.ok(main.includes("path:'shared-pdfs/'+Date.now()+'/'+filename"));
  assert.match(main, /Share\.share\(\{title,text,files:\[saved\.uri\]/);
  assert.match(pdfViewer, /filename = ''/);
  assert.match(pdfViewer, /sharedFilename/);
});

test('APK abre PDFs privados dentro do aplicativo, sem janela de navegador em branco', () => {
  assert.match(main, /import\('\.\/pdf-viewer\.js'\)/);
  assert.match(main, /openPdfViewer\(bytes/);
  assert.doesNotMatch(main, /window\.open\('about:blank'/);
  assert.match(pdfViewer, /pdfjs\.getDocument/);
  assert.match(pdfViewer, /showModal\(\)/);
});

test('fotos privadas no APK exibem URL assinada imediatamente e usam cache local em segundo plano', () => {
  assert.match(main, /Capacitor\.isNativePlatform\(\)/);
  assert.match(main, /URL\.createObjectURL\(blob\)/);
  assert.match(main, /urls\.set\(path,url\);photoUrls\.set\(key,url\);photoUrlExpiresAt\.set/);
  assert.match(main, /cacheCityCardThumbnail\(path,url\)/);
  assert.match(main, /Falha ao carregar imagem externa no Android/);
  assert.match(main, /return ''\}\}/);
});

test('PDF de mandado é validado como PDF antes de ser enviado ao leitor interno', () => {
  assert.match(main, /new TextDecoder\(\)\.decode\(bytes\.slice\(0,5\)\)!=='%PDF-'/);
  assert.match(main, /Não foi possível baixar o PDF privado do Drive/);
  assert.match(main, /Não foi possível baixar o PDF privado do Supabase/);
});

test('Capacitor ativa HTTP nativo para fotos e documentos privados no Android', () => {
  const parsed = JSON.parse(config);
  assert.equal(parsed.plugins.CapacitorHttp.enabled, true);
  assert.match(main, /galleryPhotoUrls/);
  assert.match(main, /loadWarrantPdfBytes/);
});


test('fotos de indivíduos no APK ficam em cache persistente e são lidas antes da rede', () => {
  assert.match(main, /indexedDB\.open\('cadastro-photo-cache-v1',5\)/);
  assert.match(main, /createObjectStore\('photos'/);
  assert.match(main, /createObjectStore\('card_thumbnails'/);
  assert.match(main, /navigator\.storage\?\.persist/);
  assert.match(main, /async function readCachedPhoto\(key,storeName='photos'\)/);
  assert.match(main, /const cached=await readCachedPhoto\(key,storeName\);[\s\S]*?if\(cached\)\{const objectUrl=URL\.createObjectURL\(cached\)/);
  assert.match(main, /if\(!navigator\.onLine\)[\s\S]*?readCachedPhoto\(cardKey,'card_thumbnails'\)/);
  assert.match(main, /await writeCachedPhoto\(key,blob\)/);
  assert.match(main, /image\.dataset\.cachePhotoPath\)void cacheDisplayedPhoto\(image\.dataset\.cachePhotoPath,image\.currentSrc\|\|image\.src\)/);
  assert.match(main, /PHOTO_CACHE_MAX_ITEMS=10000/);
});

test('APK confirma Wi-Fi pelo plugin nativo antes de pré-carregar dados em segundo plano', () => {
  assert.match(main, /Network\.getStatus\(\)/);
  assert.match(main, /nativeNetworkType==='wifi'/);
  assert.match(main, /return navigator\.onLine&&wifi&&!connection\?\.saveData/);
  assert.match(main, /async function prefetchCityCardThumbnails\(\)/);
  assert.match(main, /galleryPhotosForRecords\(entity,records,\{coverOnly:true\}\)/);
  assert.match(main, /cacheCityCardThumbnail\(item\.path,item\.url\)/);
  assert.match(main, /scheduleCityPhotoPrefetch\(\)/);
});
test('fichas de indivíduos e veículos carregam dados associados e fotos em paralelo', () => {
  assert.match(main, /const \[result,related\]=await Promise\.all\(\[state\.client\.from\('people'\)/);
  assert.match(main, /const \[result,related\]=await Promise\.all\(\[state\.client\.from\('vehicles'\)/);
  assert.match(main, /Promise\.allSettled\(\[loadRecordCovers\('vehicles'/);
  assert.match(main, /Promise\.allSettled\(\[loadRecordCovers\('people'/);
  assert.match(main, /const relationshipPromise=renderPersonRelationships\(id\)/);
});

test('pré-carregamento de capas reutiliza a foto original e evita transferência duplicada', () => {
  assert.match(main, /const originalKey=String\(state\.session\?\.user\?\.id\|\|'\'\)\+':'\+String\(path\),original=originalKey!==':'\?await readCachedPhoto\(originalKey\):null/);
  assert.match(main, /if\(original\)\{await writeCachedPhoto\(key,await makeCardThumbnail\(original\),'card_thumbnails'\)/);
});

test('APK e PWA usam package.json como fonte única de versão', () => {
  const version = JSON.parse(pkg).version;
  assert.match(main, /import packageJson from '\.\.\/package\.json'/);
  assert.match(main, /const APP_VERSION=String\(packageJson\.version/);
  assert.match(workflow, /Definir versão única a partir do package\.json/);
  assert.match(workflow, /versionName.*version/);
  assert.match(workflow, /versionCode.*versionCode/);
  assert.match(workflow, /steps\.app_version\.outputs\.version/);
  assert.match(version, /^\d+\.\d+\.\d+$/);
});

test('compartilhamento de PDF no Android grava o arquivo no cache e usa o seletor nativo com um toque', () => {
  assert.match(main, /async function sharePdfNative/);
  assert.match(main, /Filesystem\.writeFile\([\s\S]*?Directory\.Cache[\s\S]*?Encoding\.BASE64/);
  assert.match(main, /Share\.share\([\s\S]*?files:\[saved\.uri\]/);
  assert.match(main, /if\(Capacitor\.isNativePlatform\(\)\)\s*\{\s*await sharePdfNative/);
  assert.match(main, /async function openPdfShareDialog/);
  assert.match(main, /await sharePdfNative\(blob,filename,title/);
  assert.doesNotMatch(main, /PDF pronto para compartilhar/);
});


test('APK exibe ícone manual para verificar atualização e informa o progresso desde o primeiro toque', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const mainSource = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const updater = await readFile(new URL('../src/native-updater.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
  assert.match(html, /id="appUpdateButton"/);
  assert.ok(mainSource.includes('checkNativeAppUpdate({silent:false,force:true,onStatus:message=>'));
  assert.match(mainSource, /appUpdateButton\.hidden=false/);
  assert.match(mainSource, /appUpdateButton\.setAttribute\('aria-busy','true'\)/);
  assert.match(updater, /force = false/);
  assert.match(updater, /!force && declinedAt/);
  assert.match(updater, /fetchWithTimeout/);
  assert.match(updater, /timeoutMs = 4500/);
  assert.match(updater, /Verificando atualização/);
  assert.match(updater, /Preparando download/);
  assert.ok(updater.includes('Download iniciado. O instalador será aberto assim que o APK estiver pronto.'));
  assert.ok(css.includes('.app-update-button[aria-busy="true"]::after'));
  assert.ok(css.includes('app-update-spin'));
});
test('atualizador principal escolhe a maior versão estável publicada, mesmo se o marcador latest estiver desatualizado', async () => {
  const updater = await readFile(new URL('../src/native-updater.js', import.meta.url), 'utf8');
  const start = updater.indexOf('// A rota /releases/latest pode ficar apontando');
  const latestFallback = updater.indexOf('fetchWithTimeout(RELEASE_API', start);
  assert.ok(start >= 0 && latestFallback > start, 'a consulta da lista deve preceder a rota latest');
  assert.ok(updater.includes("const RELEASES_API = 'https://api.github.com/repos/tncykeyra/cadastro-individuos-app/releases?per_page=100'"));
  assert.ok(updater.includes('if (!match || release?.draft || release?.prerelease) return null;'));
  assert.ok(updater.includes('.sort((a, b) => compareVersions(b.version, a.version));'));
  assert.ok(updater.includes("const expectedName = 'cadastro-criminal-android-' + match[1] + '.apk';"));
  assert.ok(updater.includes('if (releasesListLoaded) throw error;'));
  assert.match(updater, /cache: 'no-store'/);
});

test('APK possui atualizador nativo e publicação permanente de versões assinadas', async () => {
  const updater = await readFile(new URL('../src/native-updater.js', import.meta.url), 'utf8');
  const plugin = await readFile(new URL('../android-native/AppUpdaterPlugin.java', import.meta.url), 'utf8');
  assert.match(updater, /releases\/latest/);
  assert.match(updater, /releases\?per_page=100/);
  assert.match(updater, /preview-v/);
  assert.match(updater, /canal de revisão/);
  assert.match(updater, /isPreviewBuild\s*\?\s*\/\^preview-v/);
  assert.match(updater, /releaseTag/);
  assert.ok(updater.includes("REPOSITORY + '/releases/download/' + encodeURIComponent(releaseTag)"));
  assert.match(updater, /O APK principal não será alterado/);
  assert.match(updater, /isPreviewBuild \? 'cadastro-criminal-revisao-'/);
  assert.match(updater, /fetchLatestRelease/);
  assert.match(updater, /redirect: 'follow'/);
  assert.match(updater, /Página de versões respondeu HTTP/);
  assert.match(updater, /downloadAndInstall/);
  assert.match(plugin, /DownloadManager/);
  assert.match(plugin, /ACTION_INSTALL_PACKAGE/);
  assert.match(workflow, /REQUEST_INSTALL_PACKAGES/);
  assert.match(workflow, /registerPlugin\(AppUpdaterPlugin.class\)/);
  const pluginRegistration = workflow.slice(workflow.indexOf('Garantir registro dos plugins nativos antes da Bridge'), workflow.indexOf('Configurar retorno seguro do login Google'));
  assert.ok(pluginRegistration.indexOf('registerPlugin(PatrolBackgroundPlugin.class)') < pluginRegistration.indexOf('super.onCreate(savedInstanceState)'));
  assert.ok(pluginRegistration.indexOf('registerPlugin(AppUpdaterPlugin.class)') < pluginRegistration.indexOf('super.onCreate(savedInstanceState)'));
  assert.match(workflow, /softprops\/action-gh-release/);
  assert.match(workflow, /make_latest:\s*true/);
  assert.ok(workflow.includes('concurrency:') && workflow.includes('cancel-in-progress: true'));
  assert.match(workflow, /contents: write/);
});

test('Cabeçalho mobile do APK mantém ações compactas e respeita telas estreitas', async () => {
  const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /styles\.css\?v=199/);
  assert.match(css, /Cabeçalho compacto e nativo para Android/);
  assert.match(css, /\.topbar \.top-title/);
  assert.match(css, /\.topbar \.app-update-button/);
  assert.match(css, /\.app-shell>#themeToggle/);
  assert.match(html, /<header class="topbar">[\s\S]*?id="themeToggle"/);
  assert.match(css, /\.topbar > #themeToggle\.theme-toggle/);
  assert.match(css, /max-width:360px/);
  assert.match(css, /height:80px!important/);
  assert.match(css, /width:44px!important/);
});


test('instalador de atualização continua funcional mesmo se o processo do app for encerrado', async () => {
  const plugin = await readFile(new URL('../android-native/AppUpdaterPlugin.java', import.meta.url), 'utf8');
  assert.match(plugin, /SharedPreferences/);
  assert.match(plugin, /public static class DownloadReceiver extends BroadcastReceiver/);
  assert.match(plugin, /ACTION_DOWNLOAD_COMPLETE/);
  assert.match(plugin, /getUriForDownloadedFile/);
  assert.match(workflow, /AppUpdaterPlugin\$DownloadReceiver/);
  assert.match(workflow, /android.intent.action.DOWNLOAD_COMPLETE/);
  assert.match(plugin, /FLAG_ACTIVITY_NEW_TASK/);
});


test('APK abre automaticamente o instalador quando o download termina e oferece notificação como fallback em segundo plano', async () => {
  const plugin = await readFile(new URL('../android-native/AppUpdaterPlugin.java', import.meta.url), 'utf8');
  const updater = await readFile(new URL('../src/native-updater.js', import.meta.url), 'utf8');
  assert.match(plugin, /@PluginMethod public void getDownloadStatus/);
  assert.match(plugin, /@PluginMethod public void openInstaller/);
  assert.match(plugin, /DownloadManager\.STATUS_SUCCESSFUL/);
  assert.match(plugin, /Intent\.ACTION_INSTALL_PACKAGE/);
  assert.match(plugin, /ClipData\.newRawUri/);
  assert.match(plugin, /PendingIntent\.getActivity/);
  assert.match(plugin, /showInstallNotification\(context, apkUri\)/);
  assert.match(plugin, /BroadcastReceiver em segundo plano/);
  assert.match(updater, /monitorNativeDownload/);
  assert.match(updater, /AppUpdater\.getDownloadStatus\(\)/);
  assert.match(updater, /AppUpdater\.openInstaller\(\)/);
  assert.match(updater, /Download concluído\. Abrindo o instalador do Android/);
  assert.match(updater, /Toque na notificação do Android para instalar/);
});


test('verificação automática de atualização ocorre uma vez por abertura e não repete a mesma oferta', async () => {
  const updater = await readFile(new URL('../src/native-updater.js', import.meta.url), 'utf8');
  assert.match(updater, /startupChecksStarted/);
  assert.match(updater, /if \(!Capacitor\.isNativePlatform\(\) \|\| startupChecksStarted\) return/);
  assert.match(updater, /PENDING_VERSION_KEY/);
  assert.match(updater, /pendingVersion/);
  assert.match(updater, /compareVersions\(APP_VERSION, pendingVersion\) >= 0/);
  assert.doesNotMatch(updater, /LAST_ACCEPTED_VERSION_KEY/);
  assert.doesNotMatch(updater, /addEventListener\('focus', run\)/);
  assert.doesNotMatch(updater, /addEventListener\('pageshow', run\)/);
});

test('atualizador Android distingue download pausado e permite reiniciar sem falso status de progresso', async () => {
  const updater = await readFile(new URL('../src/native-updater.js', import.meta.url), 'utf8');
  const plugin = await readFile(new URL('../android-native/AppUpdaterPlugin.java', import.meta.url), 'utf8');
  assert.match(plugin, /status == DownloadManager\.STATUS_PAUSED/);
  assert.match(plugin, /result\.put\("status", "paused"\)/);
  assert.match(plugin, /@PluginMethod public void cancelDownload/);
  assert.match(plugin, /manager\.remove\(downloadId\)/);
  assert.match(updater, /pendingDownload\?\.status === 'paused'/);
  assert.match(updater, /AppUpdater\.cancelDownload\(\)/);
  assert.match(updater, /state\?\.status === 'paused'/);
  assert.match(updater, /O Android pausou o download/);
  assert.match(plugin, /status == DownloadManager\.STATUS_PENDING \|\| status == DownloadManager\.STATUS_RUNNING/);
});


test('GPS mantém o mapa ajustado à tela e amplia a leitura do logradouro no veículo', () => {
  assert.match(patrolCss, /height:calc\(100dvh - 145px\);max-height:calc\(100dvh - 145px\);min-height:0/);
  assert.match(patrolCss, /\.patrol-map-canvas\{flex:1 1 0;min-height:0/);
  assert.match(patrolCss, /\.patrol-street-footer\{box-sizing:border-box;flex:0 0 auto;min-height:96px/);
  assert.match(patrolCss, /font-size:clamp\(27px,7\.4vw,36px\)/);
  assert.match(patrolCss, /\.patrol-street-footer\{min-height:92px/);
  assert.match(patrolCss, /overflow:hidden;overscroll-behavior:none/);
  assert.match(patrolMap, /id="patrolStreetName"/);
  assert.match(patrolMap, /id="patrolStreetNumber"/);
});


test('atualizador recupera downloads Android presos e só mantém estado pendente enquanto há progresso', async () => {
  const updater = await readFile(new URL('../src/native-updater.js', import.meta.url), 'utf8');
  assert.match(updater, /Localizei um download anterior[\s\S]*?monitorNativeDownload\(onStatus\)/);
  assert.match(updater, /state\?\.status === 'downloading'[\s\S]*?bytesDownloaded/);
  assert.match(updater, /lastProgressAt/);
  assert.match(updater, /Date\.now\(\) - lastProgressAt >= 90000/);
  assert.match(updater, /cancelDownload\(\)\.catch\(\(\) => \{\}\)/);
  assert.match(updater, /O download ficou sem progresso por 90 segundos/);
  assert.match(updater, /Download aguardando início no Android/);
  assert.match(updater, /Baixando atualização/);
});


test('ícone adaptativo mantém o brasão inteiro dentro da zona segura do Android e do PWA', async () => {
  const icon = await readFile(new URL('../icon-maskable.svg', import.meta.url), 'utf8');
  const manifest = await readFile(new URL('../manifest.webmanifest', import.meta.url), 'utf8');
  assert.match(icon, /translate\(14\.4 14\.4\) scale\(\.55\)/);
  assert.match(icon, /viewBox="0 0 64 64"/);
  assert.match(manifest, /icon-maskable\.svg/);
  assert.match(manifest, /"purpose": "maskable"/);
  assert.match(workflow, /translate\(14\.4 14\.4\) scale\(\.55\)/);
});


test('mapa de patrulhamento acompanha o GPS e permite retomar o seguimento após arraste manual', () => {
  assert.match(patrolMap, /followDevice=true/);
  assert.match(patrolMap, /map\.on\('dragstart',[\s\S]*?followDevice=false/);
  assert.match(patrolMap, /map\.panTo\(latlng,\{animate:true,duration:\.4\}\)/);
  assert.match(patrolMap, /followDevice\)\s*\{/);
  assert.match(patrolMap, /centerButton\.addEventListener\('click',centerOnPosition\)/);
  assert.match(patrolMap, /Voltar a seguir/);
});


test('campo Crimes preserva espaços e quebras de linha no PWA e APK', async () => {
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /text\.replace\(\/\\r\\n\?\/g,'\\n'\)\.split\('\\n'\)/);
  assert.match(main, /\['Crimes','Anotações'\]\.includes\(title\)/);
  assert.match(main, /white-space:pre-wrap/);
});
