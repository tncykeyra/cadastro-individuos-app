import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

const PORTAL_URL = 'https://portalbnmp.cnj.jus.br/#/pesquisa-peca';
let nativeOpening = null;

export function renderBnmpSearch() {
  return `
    <section class="bnmp-central" aria-labelledby="bnmpCentralTitle">
      <style>
        .bnmp-central{display:flex;flex-direction:column;gap:14px;min-height:calc(100dvh - 150px);color:var(--text,#20272b)}
        .bnmp-central-head{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:16px 18px;border:1px solid var(--border,#d9dfe1);border-radius:16px;background:var(--surface,#fff)}
        .bnmp-central-head h1{margin:0;font-size:clamp(1.15rem,2vw,1.55rem);line-height:1.2}
        .bnmp-central-head p{margin:6px 0 0;color:var(--muted,#657176);font-size:.9rem}
        .bnmp-central-actions{display:flex;gap:8px;flex-wrap:wrap}
        .bnmp-central .button{white-space:nowrap}
        .bnmp-portal-shell{position:relative;display:flex;flex:1;min-height:560px;overflow:hidden;border:1px solid var(--border,#d9dfe1);border-radius:16px;background:#fff}
        .bnmp-portal-frame{display:block;width:100%;min-height:560px;border:0;background:#fff}
        .bnmp-portal-placeholder{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;text-align:center;background:var(--surface,#fff);color:var(--muted,#657176)}
        .bnmp-portal-placeholder[hidden]{display:none}
        .bnmp-portal-placeholder strong{color:var(--text,#20272b)}
        .bnmp-portal-placeholder p{max-width:520px;margin:0;line-height:1.5}
        .bnmp-portal-spinner{display:none}.bnmp-portal-placeholder .app-loading-state__card{max-width:380px;padding:26px 22px}.bnmp-portal-placeholder .app-loading-state__track{margin:17px 0 10px}
        .bnmp-central-note{padding:12px 15px;border-radius:12px;background:var(--surface-muted,#f2f4f4);color:var(--muted,#657176);font-size:.82rem;line-height:1.5}
        .bnmp-central-note strong{color:var(--text,#20272b)}
        .bnmp-native-state{display:none}
        @media(max-width:700px){.bnmp-central{min-height:calc(100dvh - 120px)}.bnmp-central-head{align-items:flex-start}.bnmp-portal-shell,.bnmp-portal-frame{min-height:68dvh}.bnmp-central-actions{width:100%}.bnmp-central-actions .button{flex:1}}
      </style>
      <header class="bnmp-central-head">
        <div>
          <p class="eyebrow">ACESSO DIRETO AO PORTAL OFICIAL</p>
          <h1 id="bnmpCentralTitle">Central de Consulta BNMP</h1>
          <p>Ambiente oficial do Conselho Nacional de Justiça. A pesquisa é realizada diretamente no portal.</p>
        </div>
        <div class="bnmp-central-actions">
          <button class="button secondary" type="button" id="bnmpReloadPortal">Reabrir portal</button>
          <a class="button" href="${PORTAL_URL}" target="_blank" rel="noopener noreferrer" id="bnmpExternalPortal">Abrir em nova aba</a>
        </div>
      </header>
      <div class="bnmp-portal-shell" id="bnmpPortalShell">
        <div class="bnmp-portal-placeholder" id="bnmpPortalStatus" role="status" aria-live="polite">
          <div class="app-loading-state__card"><img class="app-loading-state__logo" src="${import.meta.env.BASE_URL}icon.svg" alt=""><strong class="app-loading-state__brand">Cadastro Criminal</strong><span class="app-loading-state__track" aria-hidden="true"><i></i></span><strong class="app-loading-state__title">Conectando ao portal BNMP</strong><small class="app-loading-state__message">O conteúdo é carregado diretamente do endereço oficial. Se a incorporação for bloqueada, utilize “Abrir em nova aba”.</small></div>
        </div>
        <iframe class="bnmp-portal-frame" id="bnmpPortalFrame" title="Portal oficial do Banco Nacional de Medidas Penais e Prisões" src="about:blank" referrerpolicy="strict-origin-when-cross-origin" allow="clipboard-read; clipboard-write; fullscreen" loading="eager"></iframe>
      </div>
      <p class="bnmp-central-note"><strong>Importante:</strong> o aplicativo não consulta nem grava dados no banco de indivíduos, não captura informações da sessão do BNMP e não automatiza pesquisas. Faça o CAPTCHA e confirme os dados diretamente no portal. A incorporação pode ser bloqueada pelas políticas de segurança do próprio CNJ; nesse caso, use a abertura externa.</p>
    </section>`;
}

export function wireBnmpSearch() {
  const frame = document.querySelector('#bnmpPortalFrame');
  const status = document.querySelector('#bnmpPortalStatus');
  const reload = document.querySelector('#bnmpReloadPortal');
  const external = document.querySelector('#bnmpExternalPortal');
  const shell = document.querySelector('#bnmpPortalShell');
  if (!frame || frame.dataset.wired) return;
  frame.dataset.wired = 'true';

  let loadTimer = null;
  const setStatus = (title, message, spinner = false) => {
    if (!status) return;
    status.hidden = false;
    status.setAttribute('aria-busy', spinner ? 'true' : 'false');
    status.innerHTML = spinner ? '<div class="app-loading-state__card"><img class="app-loading-state__logo" src="' + import.meta.env.BASE_URL + 'icon.svg" alt=""><strong class="app-loading-state__brand">Cadastro Criminal</strong><span class="app-loading-state__track" aria-hidden="true"><i></i></span><strong class="app-loading-state__title">' + title + '</strong><small class="app-loading-state__message">' + message + '</small></div>' : '<strong>' + title + '</strong><p>' + message + '</p>';
  };
  const hideStatus = () => { if (status) status.hidden = true; };
  const loadPwaFrame = () => {
    if (Capacitor.isNativePlatform()) return;
    clearTimeout(loadTimer);
    setStatus('Conectando ao portal BNMP…', 'Aguarde o carregamento do ambiente oficial.', true);
    frame.src = PORTAL_URL;
    loadTimer = setTimeout(() => {
      setStatus('O portal pode ter bloqueado a incorporação', 'Isso depende da política de segurança do CNJ. O aplicativo não consegue remover essa restrição. Toque em “Abrir em nova aba” para continuar a consulta.', false);
    }, 12000);
  };
  frame.addEventListener('load', () => {
    if (Capacitor.isNativePlatform()) return;
    clearTimeout(loadTimer);
    // O evento load não comprova que o conteúdo cross-origin foi autorizado a renderizar.
    setStatus('Portal carregado', 'Se a área abaixo permanecer em branco ou apresentar bloqueio, abra o portal em nova aba.', false);
    const fallback = status?.querySelector('strong');
    if (fallback) {
      const p = status.querySelector('p');
      if (p) p.textContent = 'Se a área abaixo permanecer em branco ou apresentar bloqueio, abra o portal em nova aba.';
    }
    setTimeout(() => { if (frame.isConnected && frame.contentWindow) hideStatus(); }, 1600);
  });
  frame.addEventListener('error', () => {
    clearTimeout(loadTimer);
    setStatus('Não foi possível incorporar o portal', 'Acesse o endereço oficial pelo botão “Abrir em nova aba”.', false);
  });

  const openNativePortal = async () => {
    if (nativeOpening) return nativeOpening;
    setStatus('Abrindo o portal oficial…', 'O navegador integrado do Android será exibido. Para retornar, use o botão de fechar/voltar do navegador.', true);
    nativeOpening = Browser.open({ url: PORTAL_URL, presentationStyle: 'fullscreen', toolbarColor: '#50595e', showTitle: true })
      .then(() => { hideStatus(); })
      .catch(error => {
        if (shell) shell.hidden = false;
        setStatus('Não foi possível abrir o navegador integrado', 'Use o botão “Abrir portal oficial” para acessar o portal oficial.', false);
        console.warn('Falha ao abrir o navegador nativo do BNMP.', error);
      })
      .finally(() => { nativeOpening = null; });
    return nativeOpening;
  };

  reload?.addEventListener('click', () => {
    if (Capacitor.isNativePlatform()) void openNativePortal();
    else loadPwaFrame();
  });
  external?.addEventListener('click', event => {
    if (!Capacitor.isNativePlatform()) return;
    event.preventDefault();
    void openNativePortal();
  });

  if (Capacitor.isNativePlatform()) {
    frame.hidden = true;
    if (shell) shell.hidden = true;
    if (external) external.textContent = 'Abrir portal oficial';
    void openNativePortal();
  } else {
    loadPwaFrame();
  }
}
