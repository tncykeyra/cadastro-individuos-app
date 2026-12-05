const BUCKET = 'fiscalization-guides';
const MAX_IMAGES = 8;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function normalizeFiscalizationSearch(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();
}

export function safeFiscalizationUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch { return ''; }
}

export function guideNeedsSourceReview(guide) {
  const source = normalizeFiscalizationSearch(guide?.source_note || '');
  return /transcricao|imagem|anotacao|nao valid|confirmar|conferir|baixa confianca|nao constitui|validar|resumo editorial/.test(source);
}

function guideSearchText(guide) {
  return normalizeFiscalizationSearch([guide?.category, guide?.title, guide?.summary, guide?.content, guide?.source_note, guide?.reference_url].filter(Boolean).join(' '));
}

async function signedImages(client, paths) {
  if (!paths?.length) return new Map();
  try {
    const { data, error } = await client.storage.from(BUCKET).createSignedUrls(paths, 3600);
    if (error) throw error;
    return new Map((data || []).map(item => [item.path, item.error ? '' : item.signedUrl || '']));
  } catch (error) {
    console.warn('Não foi possível gerar os links das imagens de fiscalização. Os textos continuarão disponíveis.', error);
    return new Map();
  }
}

function imageMarkup(paths, urls, title) {
  if (!paths?.length) return '';
  return '<div class="fiscalization-images">' + paths.map((path, i) => {
    const url = urls.get(path) || '';
    return url ? '<button class="fiscalization-image-button" type="button" data-fiscalization-image="' + esc(url) + '" aria-label="Ampliar imagem ' + (i + 1) + ' de ' + esc(title) + '"><img loading="lazy" src="' + esc(url) + '" alt="' + esc(title) + ' — imagem ' + (i + 1) + '"></button>' : '';
  }).join('') + '</div>';
}

function guideCard(guide, admin) {
  const review = guideNeedsSourceReview(guide);
  return '<article class="fiscalization-card" data-guide-category="' + esc(guide.category || 'Geral') + '" data-guide-search="' + esc(guideSearchText(guide)) + '"><div class="fiscalization-card-heading"><div><span class="fiscalization-category">' + esc(guide.category || 'Geral') + '</span>' + (review ? '<span class="fiscalization-review-badge" title="A fonte exige conferência antes do uso operacional">Conferir fonte</span>' : '') + '</div>' +
    (admin ? '<button type="button" class="button secondary small" data-fiscalization-edit="' + esc(guide.id) + '">Editar</button>' : '') +
    '</div><button type="button" class="fiscalization-guide-open" data-guide-open="' + esc(guide.id) + '"><span class="fiscalization-guide-copy"><strong>' + esc(guide.title) + '</strong>' +
    (guide.summary ? '<span class="fiscalization-summary">' + esc(guide.summary) + '</span>' : '') +
    '</span><span class="fiscalization-guide-arrow" aria-hidden="true">›</span></button></article>';
}

function editorDialog(guide, admin) {
  if (!admin) return '';
  const g = guide || {};
  const paths = g.image_paths || [];
  return '<dialog class="record-dialog fiscalization-dialog" id="fiscalizationDialog"><form id="fiscalizationForm" class="dialog-inner" data-guide-id="' + esc(g.id || '') + '">' +
    '<div class="dialog-head"><h2>' + (g.id ? 'Editar material' : 'Novo material') + '</h2><button class="close" type="button" data-fiscalization-close aria-label="Fechar">×</button></div>' +
    '<div class="form-grid"><div class="field"><label for="guideCategory">Categoria</label><input id="guideCategory" name="category" maxlength="80" required value="' + esc(g.category || '') + '" placeholder="Ex.: Veículos"></div>' +
    '<div class="field"><label for="guideTitle">Título</label><input id="guideTitle" name="title" maxlength="140" required value="' + esc(g.title || '') + '"></div>' +
    '<div class="field full"><label for="guideSummary">Resumo</label><textarea id="guideSummary" name="summary" maxlength="600" rows="2">' + esc(g.summary || '') + '</textarea></div>' +
    '<div class="field full"><label for="guideContent">Informações</label><textarea id="guideContent" name="content" required rows="9">' + esc(g.content || '') + '</textarea></div>' +
    '<div class="field full"><label for="guideSource">Fonte ou observação</label><input id="guideSource" name="source_note" maxlength="600" value="' + esc(g.source_note || '') + '" placeholder="Ex.: material interno; confirmar regra vigente"></div>' +
    '<div class="field full"><label for="guideUrl">Link oficial (opcional)</label><input id="guideUrl" name="reference_url" type="url" maxlength="1000" value="' + esc(g.reference_url || '') + '" placeholder="https://..."></div>' +
    '<div class="field full"><label for="guideImages">Adicionar imagens (até ' + MAX_IMAGES + ' por material)</label><input id="guideImages" name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple><small>JPEG, PNG ou WEBP; até 8 MB por imagem. Imagens existentes podem ser mantidas ou removidas abaixo.</small></div>' +
    (paths.length ? '<fieldset class="field full fiscalization-existing-images"><legend>Imagens anexadas</legend><div class="fiscalization-edit-images">' + paths.map((path, i) => '<label><input type="checkbox" name="keep_image" value="' + esc(path) + '" checked><span>Manter imagem ' + (i + 1) + '</span></label>').join('') + '</div></fieldset>' : '') +
    '<label class="field full fiscalization-disclaimer"><span><strong>Material de apoio interno.</strong> Confira as normas vigentes e os procedimentos oficiais antes de aplicar.</span></label></div>' +
    '<div class="dialog-actions"><button class="button secondary" type="button" data-fiscalization-close>Cancelar</button><button class="button" type="submit">Salvar material</button></div></form></dialog>';
}

let activeGuideRecords = new Map();
let activeGuideUrls = new Map();

const ETILOMETER_VIDEOS = [
  { id: 'ENsEuMQh1zg', title: 'Como fazer o teste — modo 1', description: 'Demonstração do procedimento de teste no etilômetro.' },
  { id: 'zdW_IJhq4pY', title: 'Como fazer o teste — modo 2', description: 'Demonstração de uma segunda forma de realizar o teste.' },
  { id: 'EuETJDfjTa8', title: 'Impressão — recusa', description: 'Orientação sobre a impressão relacionada à recusa do teste.' },
  { id: 'gwG0L7FpW7M', title: 'Impressão — teste anterior', description: 'Orientação para imprimir o resultado do teste anterior.' }
];

function videoCard(video) {
  return '<article class="fiscalization-video-card"><div class="fiscalization-video-heading"><span class="fiscalization-video-icon" aria-hidden="true">▶</span><div><span class="fiscalization-category">Etilômetro</span><h2>' + esc(video.title) + '</h2></div></div>' +
    '<p class="fiscalization-summary">' + esc(video.description) + '</p>' +
    '<div class="fiscalization-video-player" data-video-player="' + esc(video.id) + '"><div class="fiscalization-video-placeholder"><span aria-hidden="true">▶</span><p>O vídeo será carregado ao tocar em assistir.</p><button class="button" type="button" data-play-video="' + esc(video.id) + '" data-video-title="' + esc(video.title) + '">▶ Assistir vídeo</button></div></div>' +
    '<a class="fiscalization-reference" href="https://www.youtube.com/watch?v=' + esc(video.id) + '" target="_blank" rel="noopener noreferrer">Abrir no YouTube ↗</a></article>';
}

export async function renderFiscalizationPage(client, isAdmin) {
  const { data, error } = await client.from('fiscalization_guides')
    .select('id,category,title,summary,content,source_note,reference_url,image_paths,sort_order,updated_at')
    .order('sort_order', { ascending: true }).order('category', { ascending: true }).order('title', { ascending: true });
  if (error) throw error;
  const guides = data || [];
  activeGuideRecords = new Map(guides.map(guide => [String(guide.id), guide]));
  const paths = [...new Set(guides.flatMap(item => item.image_paths || []))];
  const urls = await signedImages(client, paths);
  activeGuideUrls = urls;
  const groups = new Map();
  for (const guide of guides) {
    const key = guide.category || 'Geral';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(guide);
  }
  const content = groups.size ? [...groups].map(([category, items]) =>
    '<section class="fiscalization-group" data-guide-group="' + esc(category) + '"><h2>' + esc(category) + '</h2><div class="fiscalization-list">' +
    items.map(guide => guideCard(guide, isAdmin)).join('') + '</div></section>').join('') :
    '<div class="empty" data-guides-empty>Nenhum material cadastrado.</div>';
  const categoryFilters = ['Todos', ...groups.keys()].map((category, index) =>
    '<button type="button" class="fiscalization-filter' + (index === 0 ? ' active' : '') + '" data-category-filter="' + (index === 0 ? 'all' : esc(category)) + '" aria-pressed="' + (index === 0 ? 'true' : 'false') + '">' + esc(category) + '</button>'
  ).join('');
  return '<section class="page-intro"><div><h1>Fiscalização</h1><p>Consulte orientações rápidas e vídeos de apoio para uso em campo.</p></div>' +
    (isAdmin ? '<button type="button" class="button" data-fiscalization-new>＋ Novo material</button>' : '') +
    '</section><div class="fiscalization-tabs" role="tablist" aria-label="Materiais de fiscalização">' +
    '<button type="button" class="fiscalization-tab active" role="tab" id="fiscalizationTabGuides" aria-selected="true" aria-controls="fiscalizationGuidesPanel" data-fiscalization-tab="guides"><span aria-hidden="true">▤</span> Fiscalização</button>' +
    '<button type="button" class="fiscalization-tab" role="tab" id="fiscalizationTabVideos" aria-selected="false" aria-controls="fiscalizationVideosPanel" data-fiscalization-tab="videos"><span aria-hidden="true">▶</span> Etilômetro</button></div>' +
    '<section id="fiscalizationGuidesPanel" class="fiscalization-panel" role="tabpanel" aria-labelledby="fiscalizationTabGuides" data-fiscalization-panel="guides">' +
    '<aside class="notice fiscalization-notice"><strong>Material de apoio interno:</strong> confira as normas vigentes e os procedimentos oficiais antes de aplicar. As orientações e imagens não substituem a fonte oficial.</aside>' +
    '<div class="fiscalization-toolbar"><label for="fiscalizationSearch">Pesquisar orientações</label><div class="search-control"><input id="fiscalizationSearch" class="search" type="search" placeholder="Assunto, artigo ou palavra-chave" autocomplete="off"><span class="fiscalization-search-count" data-guides-count>' + guides.length + ' materiais</span></div></div>' +
    '<div class="fiscalization-filters" aria-label="Filtrar por categoria">' + categoryFilters + '</div>' +
    '<div id="fiscalizationGuideList"><div id="fiscalizationGuides">' + content + '</div><div class="empty" data-guides-empty hidden>Nenhum material corresponde à pesquisa.</div></div>' +
    '<section id="fiscalizationGuideDetail" class="fiscalization-guide-detail" hidden aria-live="polite"></section></section>' +
    '<section id="fiscalizationVideosPanel" class="fiscalization-panel" role="tabpanel" aria-labelledby="fiscalizationTabVideos" data-fiscalization-panel="videos" hidden>' +
    '<div class="fiscalization-video-intro"><div><span class="fiscalization-kicker">VÍDEOS DE APOIO</span><h2>Procedimentos do etilômetro</h2><p>Escolha um vídeo para carregar e assistir. O conteúdo é reproduzido no próprio aplicativo.</p></div><span class="fiscalization-video-count">4 vídeos</span></div>' +
    '<div class="fiscalization-video-grid">' + ETILOMETER_VIDEOS.map(videoCard).join('') + '</div>' +
    '<p class="fiscalization-video-note">Os vídeos são hospedados no YouTube e só estabelecem conexão quando você toca em “Assistir vídeo”.</p></section>' +
    editorDialog(null, isAdmin) +
    '<dialog class="photo-dialog" id="fiscalizationImageDialog"><button class="close photo-close" type="button" data-fiscalization-image-close aria-label="Fechar imagem">×</button><img alt="Imagem ampliada"></dialog>';
}

export function wireFiscalizationActions(client, canAdmin, refresh, notify) {
  const root = document;
  const openGuide = id => {
    const guide = activeGuideRecords.get(String(id));
    const list = document.querySelector('#fiscalizationGuideList');
    const detail = document.querySelector('#fiscalizationGuideDetail');
    if (!guide || !list || !detail) return;
    const urls = activeGuideUrls;
    detail.innerHTML = '<button type="button" class="button secondary fiscalization-back" data-guide-back>← Voltar para Fiscalização</button>' +
      '<article class="fiscalization-detail-card"><span class="fiscalization-category">' + esc(guide.category || 'Geral') + '</span><h2>' + esc(guide.title) + '</h2>' +
      (guide.summary ? '<p class="fiscalization-detail-summary">' + esc(guide.summary) + '</p>' : '') +
      imageMarkup(guide.image_paths || [], urls, guide.title) +
      (guideNeedsSourceReview(guide) ? '<aside class="fiscalization-source-warning" role="note"><strong>Conferência necessária:</strong> esta ficha contém transcrição, anotação ou referência ainda não validada integralmente. Confirme a redação e a vigência na fonte oficial antes de adotar qualquer providência.</aside>' : '') +
      '<section class="fiscalization-detail-section"><h3>Orientação de consulta</h3><div class="fiscalization-content">' + esc(guide.content || '').replace(/\n/g, '<br>') + '</div></section>' +
      (guide.source_note ? '<section class="fiscalization-detail-section"><h3>Observações</h3><p class="fiscalization-source">' + esc(guide.source_note).replace(/\n/g, '<br>') + '</p></section>' : '') +
      (safeFiscalizationUrl(guide.reference_url) ? '<a class="fiscalization-reference" href="' + esc(safeFiscalizationUrl(guide.reference_url)) + '" target="_blank" rel="noopener noreferrer">Consultar referência ↗</a>' : (guide.reference_url ? '<p class="fiscalization-source-warning" role="note">O endereço de referência foi ocultado porque não utiliza um protocolo HTTP/HTTPS válido.</p>' : '')) +
      '<div class="fiscalization-detail-actions"><button type="button" class="button" data-guide-copy="' + esc(guide.id) + '">▤ Copiar texto</button>' +
      (canAdmin() ? '<button type="button" class="button secondary" data-fiscalization-edit="' + esc(guide.id) + '">Editar material</button>' : '') + '</div></article>';
    list.hidden = true;
    detail.hidden = false;
    detail.scrollIntoView({behavior:'smooth',block:'start'});
  };
  const applyGuideFilters = () => {
    const query = normalizeFiscalizationSearch(document.querySelector('#fiscalizationSearch')?.value || '');
    const activeFilter = document.querySelector('[data-category-filter].active')?.dataset.categoryFilter || 'all';
    let visible = 0;
    document.querySelectorAll('#fiscalizationGuides .fiscalization-card').forEach(card => {
      const searchable = card.dataset.guideSearch || normalizeFiscalizationSearch(card.textContent);
      const textMatch = !query || searchable.includes(query);
      const categoryMatch = activeFilter === 'all' || card.dataset.guideCategory === activeFilter;
      card.hidden = !(textMatch && categoryMatch);
      if (!card.hidden) visible++;
    });
    document.querySelectorAll('#fiscalizationGuides .fiscalization-group').forEach(group => {
      group.hidden = ![...group.querySelectorAll('.fiscalization-card')].some(card => !card.hidden);
    });
    const count = document.querySelector('[data-guides-count]');
    if (count) count.textContent = visible + (visible === 1 ? ' material' : ' materiais');
    const empty = document.querySelector('#fiscalizationGuideList [data-guides-empty]');
    if (empty) empty.hidden = visible > 0;
  };
  root.addEventListener('input', event => {
    if (event.target?.id === 'fiscalizationSearch') applyGuideFilters();
  });
  root.addEventListener('click', async event => {
    const target = event.target;
    const openButton = target.closest?.('[data-guide-open]');
    if (openButton) { openGuide(openButton.dataset.guideOpen); return; }
    if (target.closest?.('[data-guide-back]')) {
      document.querySelector('#fiscalizationGuideDetail').hidden = true;
      document.querySelector('#fiscalizationGuideList').hidden = false;
      document.querySelector('#fiscalizationSearch')?.focus({preventScroll:true});
      window.scrollTo({top:0,behavior:'smooth'});
      return;
    }
    const copyButton = target.closest?.('[data-guide-copy]');
    if (copyButton) {
      const guide = activeGuideRecords.get(String(copyButton.dataset.guideCopy));
      if (!guide) return;
      const copyText = [guide.title, guide.summary, guide.content, guide.source_note ? 'Observações: ' + guide.source_note : '', guide.reference_url ? 'Referência: ' + guide.reference_url : ''].filter(Boolean).join('\n\n');
      try {
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(copyText);
        else {
          const textarea = document.createElement('textarea'); textarea.value = copyText; textarea.style.position = 'fixed'; textarea.style.opacity = '0'; document.body.append(textarea); textarea.select();
          const copied = document.execCommand('copy'); textarea.remove(); if (!copied) throw new Error('Cópia indisponível');
        }
        notify('Texto copiado.');
      } catch { notify('Não foi possível copiar o texto neste aparelho.'); }
      return;
    }
    const tab = target.closest?.('[data-fiscalization-tab]');
    if (tab) {
      const selected = tab.dataset.fiscalizationTab;
      document.querySelectorAll('[data-fiscalization-tab]').forEach(button => {
        const active = button.dataset.fiscalizationTab === selected;
        button.classList.toggle('active', active);
        button.setAttribute('aria-selected', String(active));
      });
      document.querySelectorAll('[data-fiscalization-panel]').forEach(panel => {
        panel.hidden = panel.dataset.fiscalizationPanel !== selected;
      });
      return;
    }
    const categoryFilter = target.closest?.('[data-category-filter]');
    if (categoryFilter) {
      document.querySelectorAll('[data-category-filter]').forEach(button => {
        const active = button === categoryFilter;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
      });
      applyGuideFilters();
      return;
    }
    const playVideo = target.closest?.('[data-play-video]');
    if (playVideo) {
      const player = document.querySelector('[data-video-player="' + CSS.escape(playVideo.dataset.playVideo) + '"]');
      if (player && !player.querySelector('iframe')) {
        const id = playVideo.dataset.playVideo;
        const title = playVideo.dataset.videoTitle || 'Vídeo de etilômetro';
        player.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + esc(id) + '?autoplay=1&controls=1&playsinline=1&rel=0" title="' + esc(title) + '" loading="eager" referrerpolicy="no-referrer-when-downgrade" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>';
      }
      return;
    }
    const newButton = target.closest?.('[data-fiscalization-new]');
    const editButton = target.closest?.('[data-fiscalization-edit]');
    const closeButton = target.closest?.('[data-fiscalization-close]');
    const imageButton = target.closest?.('[data-fiscalization-image]');
    if (newButton || editButton) {
      if (!canAdmin()) return;
      const form = document.querySelector('#fiscalizationForm');
      if (!form) return;
      if (newButton) {
        document.querySelector('#fiscalizationDialog')?.replaceWith(document.createRange().createContextualFragment(editorDialog(null, true)));
        document.querySelector('#fiscalizationDialog').showModal();
      } else {
        try {
          const { data, error } = await client.from('fiscalization_guides').select('*').eq('id', editButton.dataset.fiscalizationEdit).single();
          if (error) throw error;
          const dialog = document.querySelector('#fiscalizationDialog');
          dialog.replaceWith(document.createRange().createContextualFragment(editorDialog(data, true)));
          document.querySelector('#fiscalizationDialog').showModal();
        } catch (error) { notify(error.message || 'Não foi possível abrir o material.'); }
      }
      return;
    }
    if (closeButton) { document.querySelector('#fiscalizationDialog')?.close(); return; }
    if (imageButton) {
      const dialog = document.querySelector('#fiscalizationImageDialog');
      if (dialog) { dialog.querySelector('img').src = imageButton.dataset.fiscalizationImage; dialog.showModal(); }
      return;
    }
    if (target.closest?.('[data-fiscalization-image-close]')) document.querySelector('#fiscalizationImageDialog')?.close();
  });
  root.addEventListener('submit', async event => {
    if (event.target?.id !== 'fiscalizationForm') return;
    event.preventDefault();
    if (!canAdmin()) { notify('Apenas administradores podem alterar estes materiais.'); return; }
    const form = event.target;
    const submit = form.querySelector('[type="submit"]');
    const id = form.dataset.guideId || crypto.randomUUID();
    const files = [...(form.elements.images?.files || [])];
    const keepInputs = [...form.querySelectorAll('[name="keep_image"]')];
    const existing = keepInputs.filter(input => input.checked).map(input => input.value);
    const removed = keepInputs.filter(input => !input.checked).map(input => input.value);
    if (existing.length + files.length > MAX_IMAGES) { notify('Cada material pode ter até ' + MAX_IMAGES + ' imagens.'); return; }
    if (files.some(file => !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > MAX_IMAGE_BYTES)) {
      notify('Use JPEG, PNG ou WEBP de até 8 MB por imagem.'); return;
    }
    if (form.dataset.submitting === 'true') return;
    const referenceInput = form.elements.reference_url.value.trim();
    const referenceUrl = safeFiscalizationUrl(referenceInput);
    if (referenceInput && !referenceUrl) { notify('Informe um link válido iniciado por http:// ou https://.'); form.elements.reference_url.focus(); return; }
    form.dataset.submitting = 'true';
    if (submit) submit.disabled = true;
    const uploaded = [];
    try {
      const { data: authData, error: authError } = await client.auth.getUser();
      if (authError) throw authError;
      if (!authData?.user?.id) throw new Error('Sua sessão expirou. Entre novamente para salvar o material.');
      const userId = authData.user.id;
      const payload = {
        category: form.elements.category.value.trim(),
        title: form.elements.title.value.trim(),
        summary: form.elements.summary.value.trim(),
        content: form.elements.content.value.trim(),
        source_note: form.elements.source_note.value.trim(),
        reference_url: referenceUrl || null,
        updated_by: userId
      };
      if (!payload.category || !payload.title || !payload.content) throw new Error('Preencha categoria, título e informações antes de salvar.');

      // Envie os arquivos antes de gravar os caminhos. Assim, a ficha nunca aponta
      // para imagens que ainda não foram armazenadas.
      for (const file of files) {
        const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
        const path = userId + '/' + id + '/' + crypto.randomUUID() + '.' + ext;
        const { error } = await client.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
        if (error) throw error;
        uploaded.push(path);
      }
      const finalPaths = [...existing, ...uploaded];
      const record = { ...payload, image_paths: finalPaths };
      const result = form.dataset.guideId
        ? await client.from('fiscalization_guides').update(record).eq('id', id).select('id').single()
        : await client.from('fiscalization_guides').insert({ ...record, id, created_by: userId }).select('id').single();
      if (result.error) throw result.error;
      if (!result.data?.id) throw new Error('O banco não confirmou a gravação do material.');

      // A remoção ocorre somente depois da confirmação do banco. Uma falha de
      // limpeza não invalida a ficha já salva e pode ser corrigida depois.
      let cleanupWarning = false;
      if (removed.length) {
        try {
          const { error } = await client.storage.from(BUCKET).remove(removed);
          cleanupWarning = Boolean(error);
          if (error) console.warn('Material salvo, mas algumas imagens antigas não foram removidas.', error);
        } catch (error) {
          cleanupWarning = true;
          console.warn('Material salvo, mas a limpeza de imagens antigas falhou.', error);
        }
      }
      document.querySelector('#fiscalizationDialog')?.close();
      notify(cleanupWarning ? 'Material salvo. Algumas imagens antigas não puderam ser removidas.' : 'Material salvo.');
      try { await refresh(); }
      catch (refreshError) {
        console.error('Material salvo, mas a lista não pôde ser atualizada.', refreshError);
        notify('Material salvo. Atualize a página para visualizar a alteração.');
      }
    } catch (error) {
      if (uploaded.length) {
        try {
          const { error: cleanupError } = await client.storage.from(BUCKET).remove(uploaded);
          if (cleanupError) console.warn('Não foi possível remover todos os arquivos enviados após a falha.', cleanupError);
        } catch (cleanupError) {
          console.warn('A limpeza dos arquivos enviados após a falha também não foi concluída.', cleanupError);
        }
      }
      const message = error?.code === '23505'
        ? 'Já existe um material com este título nesta categoria.'
        : (error.message || 'Não foi possível salvar o material.');
      notify(message);
    } finally { form.dataset.submitting = 'false'; if (submit?.isConnected) submit.disabled = false; }
  });
  root.addEventListener('keydown', event => {
    const tab = event.target.closest?.('[data-fiscalization-tab]');
    if (!tab || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    const tabs = [...document.querySelectorAll('[data-fiscalization-tab]')];
    const current = tabs.indexOf(tab);
    if (current < 0) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
      : (current + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
    tabs[next]?.focus();
    tabs[next]?.click();
  });
}
