import { Browser } from '@capacitor/browser';

const PORTAL_URL = 'https://portalbnmp.cnj.jus.br/#/pesquisa-peca';
const digits = value => String(value || '').replace(/\D/g, '');
const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
function validCpf(value) {
  const cpf = digits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const check = (length) => {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += Number(cpf[i]) * (length + 1 - i);
    const remainder = (sum * 10) % 11;
    return (remainder === 10 ? 0 : remainder) === Number(cpf[length]);
  };
  return check(9) && check(10);
}
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const formatCpf = value => { const v=digits(value); return v.length===11 ? v.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/,'$1.$2.$3-$4') : (value || 'Não informado'); };

async function copyBnmpValue(value) {
  const text = String(value || '').trim();
  if (!text) throw new Error('Não há dado para copiar.');
  if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return; }
  const field = document.createElement('textarea');
  field.value = text; field.setAttribute('readonly', '');
  field.style.position = 'fixed'; field.style.opacity = '0';
  document.body.appendChild(field); field.select();
  const copied = document.execCommand('copy'); field.remove();
  if (!copied) throw new Error('O navegador não permitiu copiar.');
}

export function renderBnmpSearch() {
  return `
    <section class="page-section bnmp-search-page">
      <div class="section-heading"><div><p class="eyebrow">CONSULTA EXTERNA ASSISTIDA</p><h1>Pesquisa Nacional – BNMP</h1><p>Informe nome, CPF ou os dois. O CAPTCHA e a confirmação da pesquisa são realizados pelo policial no portal oficial.</p></div></div>
      <form id="bnmpSearchForm" class="form-card">
        <div class="form-grid">
          <label>Nome completo (opcional)<input id="bnmpName" name="name" maxlength="180" autocomplete="off" placeholder="Digite o nome completo"></label>
          <label>CPF (opcional)<input id="bnmpCpf" name="cpf" inputmode="numeric" maxlength="14" autocomplete="off" placeholder="000.000.000-00"></label>
        </div>
        <div class="form-actions"><button class="button" type="submit">Validar e consultar BNMP</button><button class="button secondary" type="button" id="bnmpClear">Limpar</button></div>
        <p class="form-hint">Preencha pelo menos um dos campos. Se informar CPF, o sistema valida os dígitos antes de abrir o portal.</p>
      </form>
      <section id="bnmpLocalCheck" class="bnmp-local-check" aria-live="polite"><div class="empty-state">A validação com os cadastros da cidade aparecerá aqui.</div></section>
      <section class="info-card bnmp-result-import">
        <h3>Importar resultado da consulta</h3>
        <p>Depois de concluir a pesquisa no portal, baixe a peça ou o documento disponibilizado pelo BNMP e selecione o PDF abaixo. A leitura será feita localmente neste aparelho, sem enviar o documento para um serviço externo. Confira os dados extraídos antes de utilizá-los.</p>
        <label class="warrant-file-field">PDF do resultado BNMP<input id="bnmpResultPdf" type="file" accept="application/pdf,.pdf"></label>
        <div class="form-actions"><button type="button" class="button secondary" id="bnmpReadResultPdf">Ler PDF e extrair dados</button></div>
        <p class="form-hint" id="bnmpPdfStatus" role="status" aria-live="polite">A consulta só será considerada conferida após a análise do documento pelo operador.</p>
        <section id="bnmpExtractedResult" aria-live="polite"></section>
      </section>
      <section class="info-card"><h3>Etapas no portal oficial</h3><ol><li>Resolva o CAPTCHA manualmente.</li><li>Execute a pesquisa com os dados informados.</li><li>Confira a situação e a identidade da pessoa.</li><li>Se houver mandado, faça o download do PDF no próprio portal e retorne ao módulo Mandados para anexá-lo.</li></ol><p class="form-hint">Por segurança e pelas restrições técnicas do portal, esta aba não lê a sessão protegida, não contorna CAPTCHA e não afirma ausência de mandado quando a consulta não foi concluída.</p></section>
    </section>`;
}

export function wireBnmpSearch(client, { cityId, onOpenPerson, onCreatePerson, readResultPdf, toast }) {
  const form = document.querySelector('#bnmpSearchForm');
  if (!form || form.dataset.wired) return;
  form.dataset.wired = 'true';
  const nameInput = document.querySelector('#bnmpName');
  const cpfInput = document.querySelector('#bnmpCpf');
  const result = document.querySelector('#bnmpLocalCheck');
  const pdfInput = document.querySelector('#bnmpResultPdf');
  const pdfButton = document.querySelector('#bnmpReadResultPdf');
  const pdfStatus = document.querySelector('#bnmpPdfStatus');
  const extractedResult = document.querySelector('#bnmpExtractedResult');
  pdfButton?.addEventListener('click', async () => {
    const file = pdfInput?.files?.[0];
    if (!file) { if (pdfStatus) pdfStatus.textContent = 'Selecione o PDF baixado do portal BNMP.'; return; }
    if ((file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) || file.size < 1 || file.size > 20 * 1024 * 1024) {
      if (pdfStatus) pdfStatus.textContent = 'Selecione um PDF válido de até 20 MB.'; return;
    }
    if (typeof readResultPdf !== 'function') { if (pdfStatus) pdfStatus.textContent = 'Leitura de PDF indisponível nesta versão.'; return; }
    pdfButton.disabled = true; pdfButton.textContent = 'Lendo documento…';
    if (pdfStatus) pdfStatus.textContent = 'Iniciando leitura local do PDF…';
    try {
      const extracted = await readResultPdf(file, progress => { if (pdfStatus) pdfStatus.textContent = typeof progress === 'string' ? progress : 'Leitura local do PDF em andamento…'; });
      const fields = [
        ['Nome', extracted.full_name], ['CPF', extracted.cpf_digits], ['Número do mandado', extracted.warrant_number],
        ['Processo', extracted.process_reference], ['Nascimento', extracted.birth_date], ['RG', extracted.rg],
        ['Endereço', extracted.address_primary], ['Filiação', extracted.filiation], ['Informações processuais', extracted.process_information]
      ].filter(([, value]) => value);
      extractedResult.innerHTML = '<div class="bnmp-result-head"><h3>Dados extraídos do documento</h3><span class="status-pill neutral">Conferência necessária</span></div>' +
        (fields.length ? '<dl class="bnmp-extracted-fields">' + fields.map(([label,value]) => '<div><dt><strong>'+esc(label)+'</strong></dt><dd>'+esc(value)+'</dd></div>').join('') + '</dl>' : '<p class="empty-state">Não foram identificados campos estruturados. Confira o texto extraído abaixo.</p>') +
        '<details><summary>Texto integral extraído para conferência</summary><pre class="bnmp-extracted-text">'+esc(extracted.text || 'Nenhum texto reconhecido.')+'</pre></details>' +
        '<p class="form-hint">Os dados são sugestões de leitura. Confirme a identidade, a situação da peça e as informações processuais no documento original antes de cadastrar ou vincular qualquer mandado.</p>';
      if (pdfStatus) pdfStatus.textContent = 'Leitura concluída localmente. Confira os dados extraídos e o documento original.';
    } catch (error) {
      if (pdfStatus) pdfStatus.textContent = 'Não foi possível ler o PDF: '+(error?.message || 'erro desconhecido');
    } finally { pdfButton.disabled = false; pdfButton.textContent = 'Ler PDF e extrair dados'; }
  });
  const showError = message => { result.innerHTML = '<div class="error-box">'+esc(message)+'</div>'; };
  document.querySelector('#bnmpClear')?.addEventListener('click', () => {
    form.reset();
    result.innerHTML = '<div class="empty-state">A validação com os cadastros da cidade aparecerá aqui.</div>';
    nameInput?.focus();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const name = String(nameInput?.value || '').trim();
    const cpfRaw = String(cpfInput?.value || '').trim();
    const cpf = digits(cpfRaw);
    if (!name && !cpf) { showError('Informe o nome, o CPF ou ambos.'); return; }
    if (cpf && !validCpf(cpf)) { showError('CPF inválido. Confira os 11 dígitos antes de continuar.'); cpfInput?.focus(); return; }
    if (name && name.length < 3) { showError('Informe pelo menos três caracteres no nome.'); nameInput?.focus(); return; }
    // Abre o portal durante o gesto do operador para reduzir bloqueios de pop-up.
    // CAPTCHA, confirmação e consulta protegida permanecem manuais.
    let portalOpening;
    try { portalOpening = Browser.open({ url: PORTAL_URL }); }
    catch { portalOpening = Promise.resolve(window.open(PORTAL_URL, '_blank', 'noopener,noreferrer')); }
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true; submit.textContent = 'Validando cadastros…';
    try {
      const byId = new Map();
      if (cpf) {
        const response = await client.from('people').select('id,full_name,cpf_digits,rg,birthday,city_id').eq('city_id', cityId).is('archived_at', null).eq('cpf_digits', cpf).limit(10);
        if (response.error) throw response.error;
        for (const person of response.data || []) byId.set(person.id, person);
      }
      if (name) {
        const safeName = name.replace(/[%_]/g, ' ').replace(/\s+/g, ' ').trim();
        const response = await client.from('people').select('id,full_name,cpf_digits,rg,birthday,city_id').eq('city_id', cityId).is('archived_at', null).ilike('full_name', '%'+safeName+'%').limit(20);
        if (response.error) throw response.error;
        for (const person of response.data || []) {
          if (person.city_id === cityId) byId.set(person.id, person);
        }
      }
      const people = [...byId.values()];
      const nameKey = fold(name);
      const exactName = people.filter(person => nameKey && fold(person.full_name) === nameKey);
      const exactCpf = people.filter(person => cpf && digits(person.cpf_digits) === cpf);
      const divergences = [];
      if (cpf && exactCpf.length && name && !exactCpf.some(person => fold(person.full_name) === nameKey)) {
        divergences.push('CPF informado corresponde a cadastro com nome diferente do informado.');
      }
      if (name && exactName.length && cpf && !exactName.some(person => digits(person.cpf_digits) === cpf)) {
        divergences.push('Nome informado corresponde a cadastro com CPF diferente ou não coincidente.');
      }
      const safeMatches = cpf ? exactCpf.filter(person => !name || fold(person.full_name) === nameKey) : exactName;
      const needsReview = divergences.length > 0 || (people.length > 0 && safeMatches.length === 0);
      result.innerHTML = `
        <div class="bnmp-result-head"><h2>Conferência no banco de dados da cidade</h2><span class="status-pill ${needsReview ? 'warning' : safeMatches.length ? 'success' : 'neutral'}">${needsReview ? 'Revisão necessária' : safeMatches.length ? 'Correspondência encontrada' : 'Sem correspondência local'}</span></div>
        ${divergences.length ? '<div class="warning-box"><strong>Divergências identificadas — não vincular automaticamente</strong><ul>'+divergences.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul><p>Encaminhe para conferência do operador/administrador antes de associar o mandado.</p></div>' : ''}
        ${safeMatches.length ? safeMatches.map(person=>'<article class="bnmp-person-result"><div><strong>'+esc(person.full_name)+'</strong><p>CPF: '+esc(formatCpf(person.cpf_digits))+' · RG: '+esc(person.rg || 'Não informado')+'</p></div><button type="button" class="button secondary" data-bnmp-open-person="'+esc(person.id)+'">Abrir cadastro</button></article>').join('') : ''}
        ${!safeMatches.length && !needsReview ? '<div class="empty-state">Nenhum cadastro correspondente foi localizado nesta cidade.</div><button type="button" class="button" id="bnmpCreatePerson">Cadastrar novo indivíduo</button>' : ''}
        ${people.length && !safeMatches.length ? '<div class="bnmp-candidate-list"><h3>Cadastros que exigem conferência</h3>'+people.map(person=>'<p><strong>'+esc(person.full_name)+'</strong> — CPF '+esc(formatCpf(person.cpf_digits))+'</p>').join('')+'</div>' : ''}
        <div class="bnmp-next-step"><strong>Dados prontos para preencher o portal:</strong><p>O portal foi aberto. Use os botões abaixo para copiar cada dado e cole nos campos correspondentes. O CAPTCHA e a confirmação da pesquisa continuam manuais.</p><div class="form-actions"><button type="button" class="button secondary" id="bnmpCopyName" ${name ? '' : 'disabled'}>Copiar nome</button><button type="button" class="button secondary" id="bnmpCopyCpf" ${cpf ? '' : 'disabled'}>Copiar CPF</button></div><p class="form-hint" id="bnmpCopyStatus" aria-live="polite">A consulta oficial ainda não foi realizada ou confirmada pelo aplicativo.</p></div>`;
      const copyStatus = result.querySelector('#bnmpCopyStatus');
      result.querySelector('#bnmpCopyName')?.addEventListener('click', async () => { try { await copyBnmpValue(name); if (copyStatus) copyStatus.textContent = 'Nome copiado. Cole no campo de nome do portal BNMP.'; } catch (error) { if (copyStatus) copyStatus.textContent = error.message || 'Não foi possível copiar o nome.'; } });
      result.querySelector('#bnmpCopyCpf')?.addEventListener('click', async () => { try { await copyBnmpValue(cpf); if (copyStatus) copyStatus.textContent = 'CPF copiado. Cole no campo de CPF do portal BNMP.'; } catch (error) { if (copyStatus) copyStatus.textContent = error.message || 'Não foi possível copiar o CPF.'; } });
      result.querySelectorAll('[data-bnmp-open-person]').forEach(button => button.addEventListener('click', () => onOpenPerson?.(button.dataset.bnmpOpenPerson)));
      result.querySelector('#bnmpCreatePerson')?.addEventListener('click', () => onCreatePerson?.({ full_name: name, cpf_digits: cpf }));
      try { await portalOpening; } catch { /* O operador ainda pode abrir o portal pelo endereço oficial. */ }
      toast?.('Dados validados. Conclua a consulta e o CAPTCHA no portal oficial do BNMP.');
    } catch (error) {
      showError('Falha na validação local: '+(error?.message || 'erro desconhecido')+'. A consulta ao BNMP não foi considerada concluída.');
    } finally {
      submit.disabled = false; submit.textContent = 'Validar e consultar BNMP';
    }
  });
}
