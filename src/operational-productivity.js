const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const POINTS = [
  ['weapons','Armas de fogo apreendidas',250],['cap','Presos por crimes CAP',200],['maria_penha','Presos – Maria da Penha',100],
  ['other_occurrences','Presos por outros crimes',100],['theft_receptacle','Presos por furto/receptação em geral',150],
  ['metals','Presos por furto/receptação de metais',200],['convicted','Condenados capturados',40],['ait','AIT geral (exceto som e revelia)',10],
  ['sound','AIT por som, descarga livre ou equipamento em desacordo',30],['boe_social','BOe sociais (A98, C01, C04)',30],['boe_general','BOe gerais',20],
  ['copom','Ocorrências despachadas pelo COPOM',5]
];
const blankTeam = () => [{re:'',name:'',rank:''},{re:'',name:'',rank:''}];
const blankMetrics = () => Object.fromEntries(POINTS.map(([key])=>[key,0]).concat([['drugs_grams',0],['drugs_types',{}],['drugs_other_type','']])); 
const DESCRIPTIONS = {
 weapons:'Lançar somente se houver APREENSÃO DE ARMA DE FOGO. Informe a quantidade de armas apreendidas. Não computar simulacros ou armas desmuniciadas.',
 cap:'Lançar somente se houver FLAGRANTE de homicídio/latrocínio, roubo, furto ou roubo de veículo (receptação). Informar a quantidade de pessoas presas. Inclui o flagrante de receptação no caso de furto de veículo.',
 maria_penha:'FLAGRANTE de Maria da Penha — A98. Informar a quantidade de pessoas presas em flagrante ratificado.',
 other_occurrences:'FLAGRANTE OUTROS: qualquer flagrante, exceto homicídios, latrocínios, roubo/furto de veículos, roubo, A98, furto outros e furto de materiais nobres. Informar a quantidade de pessoas presas.',
 theft_receptacle:'FLAGRANTE de furto OUTROS. Informar a quantidade de pessoas presas, exceto materiais nobres (fios, cobre, prata, bronze etc.).',
 metals:'FLAGRANTE de furto/receptação de materiais nobres: informar a quantidade de pessoas presas por furto de fios ou materiais como cobre, prata e bronze.',
 convicted:'Informar prisões de pessoas com mandado judicial em aberto. Quantidade de condenados recapturados no serviço.',
 ait:'Elaboração de Autos de Infração de Trânsito, exceto revelia e som automotivo/escapamento de motocicleta. Informar a quantidade de AIT elaborados.',
 sound:'Quantidade de AIT lavrados por som, descarga livre ou equipamento obrigatório em desacordo com a legislação.',
 boe_social:'Quantidade de BOe lavrados em ocorrências de C01, C04 ou A98 durante o turno de serviço.',
 boe_general:'Quantidade de BOe lavrados durante o turno de serviço, exceto os lavrados por C01, C04 e A98. Não contabilizar aqui os BOe sociais.',
 copom:'Quantidade de ocorrências atendidas pelas equipes de USA durante o turno de serviço, considerando somente as geradas com despacho pelo COPOM.'
};
export const totalPoints = metrics => POINTS.reduce((sum,[key,,points])=>sum+Math.max(0,Number(metrics?.[key])||0)*points,0);
export function formatProductivityWhatsApp(report) {
  const team=(report.team||[]).map((person,index)=>`${index+1}. ${[person.rank,person.name].filter(Boolean).join(' ')||'Nome e graduação não informados'} — RE ${person.re||'não informado'}`).join('\n');
  const metrics=report.metrics||{};
  const lines=POINTS.filter(([key])=>Number(metrics[key])>0).map(([key,label])=>{
    const quantity=Number(metrics[key]);
    const talhao=String(metrics[key+'_talhao']||'').trim();
    return `• ${label}: ${quantity}${talhao?' — Talão BOe: '+talhao:''}`;
  });
  // Nunca utilizar drugs_grams no texto: esse campo é apenas um total legado
  // e não representa a quantidade individual de cada substância.
  const drugNames={marijuana:'Maconha',cocaine:'Cocaína',crack:'Crack',other:String(metrics.drugs_other_type||'').trim()||'Outro'};
  const drugKeys=['marijuana','cocaine','crack','other'];
  const drugs=drugKeys.filter(key=>metrics.drugs_types?.[key]).map(key=>{
    const raw=metrics['drugs_'+key];
    const grams=Number(raw);
    const quantity=Number.isFinite(grams)&&grams>=0?grams:0;
    return `• ${drugNames[key]}: ${quantity.toLocaleString('pt-BR',{maximumFractionDigits:2})} g`;
  });
  return [
    '*PRODUTIVIDADE OPERACIONAL*',
    `RSO: ${report.rso||'Não informado'}`,
    '*Equipe:*',team||'Não informada',
    '*Resultados registrados:*',...(lines.length?lines:['• Nenhum indicador lançado']),
    ...(drugs.length?['*Entorpecentes apreendidos:*',...drugs]:[]),
    report.notes?('*Observações:*\n'+report.notes):''
  ].filter(Boolean).join('\n');
}
function metricRows(metrics) {
  return POINTS.map(([key,label,points])=>`<article class="productivity-metric-card">
    <strong class="productivity-metric-title">${label}</strong>
    <small class="productivity-metric-description">${DESCRIPTIONS[key]}</small>
    <div class="productivity-counter" role="group" aria-label="Ajustar quantidade: ${label}">
      <button type="button" class="productivity-counter-button" data-metric-step="${key}" data-delta="-1" aria-label="Diminuir ${label}">−</button>
      <label class="productivity-field"><span class="sr-only">Quantidade de ${label}</span><input name="metric_${key}" data-metric="${key}" type="number" min="0" step="1" inputmode="numeric" value="${Number(metrics[key])||0}" aria-label="Quantidade: ${label}"></label>
      <button type="button" class="productivity-counter-button" data-metric-step="${key}" data-delta="1" aria-label="Aumentar ${label}">+</button>
    </div>
    <label class="productivity-field"><span class="sr-only">Número do talão do BOe de ${label}</span><input name="talhao_${key}" value="${esc(metrics[key+'_talhao']||'')}" maxlength="80" placeholder="Informe somente o número do talão que compõe o BOe (não é necessário preencher se não houver)"></label>
  </article>`).join('');
}
function drugFields(metrics) {
  const types=metrics.drugs_types||{};
  return `<fieldset class="productivity-drugs"><legend>Tráfico de drogas</legend>
    <p>Em caso de tráfico de drogas, selecione o tipo e informe a quantidade apreendida em gramas.</p>
    <div class="productivity-drug-grid">
      <label class="productivity-drug"><span><strong>Maconha</strong><input type="checkbox" name="drug_type_marijuana" ${types.marijuana?'checked':''}></span><input type="number" min="0" step="0.01" name="drug_grams_marijuana" value="${Number(metrics.drugs_marijuana)||0}" placeholder="Quantidade em gramas"></label>
      <label class="productivity-drug"><span><strong>Cocaína</strong><input type="checkbox" name="drug_type_cocaine" ${types.cocaine?'checked':''}></span><input type="number" min="0" step="0.01" name="drug_grams_cocaine" value="${Number(metrics.drugs_cocaine)||0}" placeholder="Quantidade em gramas"></label>
      <label class="productivity-drug"><span><strong>Crack</strong><input type="checkbox" name="drug_type_crack" ${types.crack?'checked':''}></span><input type="number" min="0" step="0.01" name="drug_grams_crack" value="${Number(metrics.drugs_crack)||0}" placeholder="Quantidade em gramas"></label>
      <label class="productivity-drug"><span><strong>Outro</strong><input type="checkbox" name="drug_type_other" ${types.other?'checked':''}></span><input name="drugs_other_type" maxlength="80" value="${esc(metrics.drugs_other_type||'')}" placeholder="Especifique o tipo"><input type="number" min="0" step="0.01" name="drug_grams_other" value="${Number(metrics.drugs_other)||0}" placeholder="Quantidade em gramas"></label>
    </div>
  </fieldset>`;
}
function teamRows(team) {
  return team.map((person,index)=>`<div class="productivity-team-row" data-team-row="${index}">
    <label class="productivity-re-field">RE<input name="team_re_${index}" maxlength="20" pattern="[0-9]{6}-[0-9]" title="Informe o RE no formato 000000-0" required value="${esc(person.re)}" placeholder=""></label>
    <label class="productivity-name-field">Graduação e nome<input name="team_name_${index}" maxlength="140" required value="${esc([person.rank,person.name].filter(Boolean).join(' ')||person.name)}" placeholder="Graduação e nome completo"></label>
    ${index>1?'<button type="button" class="button secondary small" data-remove-member="'+index+'">Remover</button>':''}
  </div>`).join('');
}
function editor(report) {
  const team=report.team?.length?report.team:blankTeam(),metrics={...blankMetrics(),...(report.metrics||{})};
  return `<section class="productivity-editor">
    <div class="productivity-section-head"><div><span class="productivity-eyebrow">LANÇAMENTO OPERACIONAL</span><h2>${report.id?'Continuar relatório':'Novo relatório'}</h2></div><span class="productivity-expiry">Validade: 24 horas</span></div>
    <form id="productivityForm" data-report-id="${esc(report.id||'')}">
      <label class="productivity-field">Nº do RSO<small>Informe o número do Registro de Serviço Operacional, quando houver.</small><input name="rso" maxlength="80" value="${esc(report.rso)}" placeholder="Número do RSO"></label>
      <div class="productivity-section-head"><h3>Composição da equipe</h3><button type="button" class="button secondary small" data-add-member>+ Integrante</button></div>
      <div id="productivityTeam">${teamRows(team)}</div>
      <div class="productivity-section-head"><h3>Indicadores de produtividade</h3></div>
      <div class="productivity-metrics">${metricRows(metrics)}</div>
      ${drugFields(metrics)}
      <label class="productivity-field">Observações<textarea name="notes" rows="3" maxlength="3000" placeholder="Informações complementares">${esc(report.notes)}</textarea></label>
      <div class="productivity-actions"><button class="button" type="submit">Registrar produtividade</button><button class="button secondary" type="button" data-copy-productivity>Copiar para WhatsApp</button></div>
    </form>
  </section>`;
}
function blankReport(){return {rso:'',team:blankTeam(),metrics:blankMetrics(),notes:''};}
export async function renderOperationalProductivity(client,{cityId,userId,toast=()=>{}}={}) {
  if(!client||!cityId||!userId) throw new Error('Não foi possível validar a sessão e a cidade.');
  if(cityId!=='10000000-0000-4000-8000-000000000001') throw new Error('A produtividade operacional está disponível somente para Lençóis Paulista.');
  const {error:purgeError}=await client.rpc('purge_expired_operational_productivity_reports');
  if(purgeError) throw purgeError;
  const {data,error}=await client.from('operational_productivity_reports').select('id,rso,team,metrics,notes,total_points,created_at,expires_at').eq('user_id',userId).eq('city_id',cityId).gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false});
  if(error) throw error;
  const reports=data||[];
  const root=document.querySelector('#mainContent .legacy-react-content')||document.querySelector('#mainContent');
  if(!root) return;
  const reportMarkup=reports.length?`<section class="productivity-history"><h2>Relatórios recentes</h2>${reports.map((item,index)=>`<button type="button" class="productivity-history-item" data-open-report="${esc(item.id)}"><span><strong>${esc(item.rso||'RSO não informado')}</strong><small>${new Date(item.created_at).toLocaleString('pt-BR')} · expira ${new Date(item.expires_at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</small></span><span>${index===0?'Continuar':'Abrir'} ›</span></button>`).join('')}</section>`:'<p class="productivity-empty">Nenhum relatório ativo nas últimas 24 horas.</p>';
  root.innerHTML=`<div class="productivity-page"><header class="productivity-intro"><span class="productivity-eyebrow">LENÇÓIS PAULISTA</span><h1>Produtividade Operacional</h1><p>Registre os resultados da equipe e compartilhe as informações do serviço.</p></header>
  <section class="productivity-choice"><h2>Como deseja iniciar?</h2><p>Os relatórios ficam disponíveis por 24 horas a partir da criação. Abrir ou editar não reinicia esse prazo.</p><div class="productivity-choice-actions"><button type="button" class="button" data-new-report>Novo relatório</button>${reports.length?'<button type="button" class="button secondary" data-continue-report="'+esc(reports[0].id)+'">Continuar último relatório</button>':''}</div></section>
  <div id="productivityEditorHost"></div>${reportMarkup}</div>`;
  let activeReport=null;
  const host=root.querySelector('#productivityEditorHost');
  const open=report=>{activeReport=report;host.innerHTML=editor(report);};
  // Os botões do conteúdo legado são convertidos em portais React pelo LegacyPageWorkspace.
  // Por isso, os comandos precisam usar delegação no contêiner estável, não listeners nos nós originais.
  root.addEventListener('click',async event=>{
    const newReport=event.target.closest('[data-new-report]');
    if(newReport){event.preventDefault();open(blankReport());return;}
    const continueReport=event.target.closest('[data-continue-report]');
    if(continueReport){event.preventDefault();open(reports[0]);return;}
    const openReport=event.target.closest('[data-open-report]');
    if(openReport){event.preventDefault();const item=reports.find(row=>row.id===openReport.dataset.openReport);if(item)open(item);return;}
    const step=event.target.closest('[data-step]');
    if(step){const form=root.querySelector('#productivityForm');if(!form)return;const key=step.dataset.step,input=form.elements.drugs_grams;const output=form.querySelector('[data-value="'+key+'"]');const next=Math.max(0,(Number(output.textContent)||0)+Number(step.dataset.delta));output.textContent=String(next);updateTotal(form);return;}
    const metricStep=event.target.closest('[data-metric-step]');
    if(metricStep){
      const form=root.querySelector('#productivityForm');
      if(!form)return;
      const metricKey=metricStep.dataset.metricStep;
      const input=form.elements['metric_'+metricKey];
      if(!input)return;
      const current=Math.max(0,Math.trunc(Number(input.value)||0));
      const delta=Number(metricStep.dataset.delta);
      input.value=String(Math.max(0,current+(delta<0?-1:1)));
      input.dispatchEvent(new Event('input',{bubbles:true}));
      updateTotal(form);
      return;
    }
    const add=event.target.closest('[data-add-member]');
    if(add&&activeReport){const form=root.querySelector('#productivityForm');const team=readTeam(form);team.push({re:'',name:'',rank:''});activeReport.team=team;const wrap=root.querySelector('#productivityTeam');wrap.innerHTML=teamRows(team);return;}
    const remove=event.target.closest('[data-remove-member]');
    if(remove&&activeReport){const form=root.querySelector('#productivityForm');const team=readTeam(form);team.splice(Number(remove.dataset.removeMember),1);activeReport.team=team;root.querySelector('#productivityTeam').innerHTML=teamRows(team);return;}
    if(event.target.closest('[data-copy-productivity]')){const report=readForm(root.querySelector('#productivityForm'));try{await navigator.clipboard.writeText(formatProductivityWhatsApp(report));toast('Resumo copiado para compartilhar no WhatsApp.')}catch{toast('Não foi possível copiar o resumo neste dispositivo.')} }
  },true);
  root.addEventListener('input',event=>{if(event.target.matches('[data-metric]'))updateTotal(root.querySelector('#productivityForm'))});
  root.addEventListener('submit',async event=>{
    if(event.target.id!=='productivityForm')return;
    event.preventDefault();const form=event.target,report=readForm(form);const invalidMember=report.team.find(person=>!/^\d{6}-\d$/.test(person.re)||!person.name);if(invalidMember){toast('Confira o RE, o nome e a graduação de todos os integrantes.');return;}const save=form.querySelector('[type="submit"]');save.disabled=true;
    try{
      const payload={rso:report.rso,team:report.team,metrics:report.metrics,notes:report.notes,total_points:totalPoints(report.metrics)};
      const query=report.id?client.from('operational_productivity_reports').update(payload).eq('id',report.id):client.from('operational_productivity_reports').insert(payload);
      const {error:saveError}=await query.select('id').single();if(saveError)throw saveError;
      toast('Relatório salvo. A validade original de 24 horas foi preservada.');
      await renderOperationalProductivity(client,{cityId,userId,toast});
    }catch(error){toast(error?.message||'Não foi possível salvar o relatório.');save.disabled=false;}
  });
  function readTeam(form){const rows=[...form.querySelectorAll('[data-team-row]')];return rows.map(row=>{const i=row.dataset.teamRow;return {re:form.elements['team_re_'+i]?.value.trim()||'',name:form.elements['team_name_'+i]?.value.trim()||'',rank:form.elements['team_rank_'+i]?.value.trim()||''}})}
  function readForm(form){
    const metrics={...blankMetrics()};
    for(const [key] of POINTS){metrics[key]=Math.max(0,Number(form.elements['metric_'+key]?.value)||0);metrics[key+'_talhao']=form.elements['talhao_'+key]?.value.trim()||'';}
    const drugTypes=['marijuana','cocaine','crack','other'];
    for(const key of drugTypes){metrics.drugs_types[key]=!!form.elements['drug_type_'+key]?.checked;metrics['drugs_'+key]=Math.max(0,Number(form.elements['drug_grams_'+key]?.value)||0);}
    metrics.drugs_other_type=form.elements.drugs_other_type?.value.trim()||'';
    metrics.drugs_grams=drugTypes.reduce((sum,key)=>sum+(Number(metrics['drugs_'+key])||0),0);
    return {id:form.dataset.reportId||null,rso:form.elements.rso.value.trim(),team:readTeam(form),metrics,notes:form.elements.notes.value.trim()};
  }
  function updateTotal(form){if(!form)return;}
}
