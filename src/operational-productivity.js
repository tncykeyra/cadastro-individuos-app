const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const POINTS = [
  ['weapons','Armas',250],['cap','CAP',200],['maria_penha','Maria da Penha',100],
  ['other_occurrences','Outras ocorrências',100],['theft_receptacle','Furto/receptação',150],
  ['metals','Metais',200],['convicted','Condenados',40],['ait','AIT geral',10],
  ['sound','Som',30],['boe_social','BOe sociais',30],['boe_general','BOe gerais',20],
  ['copom','COPOM',5]
];
const blankTeam = () => [{re:'',name:'',rank:''},{re:'',name:'',rank:''}];
const blankMetrics = () => Object.fromEntries(POINTS.map(([key])=>[key,0]).concat([['drugs_grams',0]]));
export const totalPoints = metrics => POINTS.reduce((sum,[key,,points])=>sum+Math.max(0,Number(metrics?.[key])||0)*points,0);
export function formatProductivityWhatsApp(report) {
  const team=(report.team||[]).map((person,index)=>`${index+1}. ${person.rank||'Graduação não informada'} ${person.name||'Nome não informado'} — RE ${person.re||'não informado'}`).join('\n');
  const metrics=report.metrics||{};
  const lines=POINTS.filter(([key])=>Number(metrics[key])>0).map(([key,label,points])=>`• ${label}: ${Number(metrics[key])} × ${points} pts = ${Number(metrics[key])*points} pts`);
  return [
    '*PRODUTIVIDADE OPERACIONAL*',
    `RSO: ${report.rso||'Não informado'}`,
    '*Equipe:*',team||'Não informada',
    '*Indicadores:*',...(lines.length?lines:['• Sem lançamentos']),
    `• Entorpecentes: ${(Number(metrics.drugs_grams)||0).toLocaleString('pt-BR')} g`,
    `*PONTUAÇÃO TOTAL: ${totalPoints(metrics).toLocaleString('pt-BR')} pontos*`,
    report.notes?('*Observações:*\n'+report.notes):''
  ].filter(Boolean).join('\n');
}
function metricRows(metrics) {
  return POINTS.map(([key,label,points])=>`<div class="productivity-metric"><div><strong>${label}</strong><small>${points} pontos por unidade</small></div><div class="productivity-stepper"><button type="button" data-step="${key}" data-delta="-1" aria-label="Diminuir ${label}">−</button><output data-value="${key}">${Number(metrics[key])||0}</output><button type="button" data-step="${key}" data-delta="1" aria-label="Aumentar ${label}">+</button></div></div>`).join('');
}
function teamRows(team) {
  return team.map((person,index)=>`<div class="productivity-team-row" data-team-row="${index}">
    <label>RE<input name="team_re_${index}" maxlength="20" pattern="[0-9]{6}-[0-9]" title="Use o formato 131408-4" required value="${esc(person.re)}" placeholder="131408-4"></label>
    <label>Nome<input name="team_name_${index}" maxlength="100" required value="${esc(person.name)}" placeholder="Nome completo"></label>
    <label>Graduação<input name="team_rank_${index}" maxlength="40" required value="${esc(person.rank)}" placeholder="Cabo"></label>
    ${index>1?'<button type="button" class="button secondary small" data-remove-member="'+index+'">Remover</button>':''}
  </div>`).join('');
}
function editor(report) {
  const team=report.team?.length?report.team:blankTeam(),metrics={...blankMetrics(),...(report.metrics||{})};
  return `<section class="productivity-editor">
    <div class="productivity-section-head"><div><span class="productivity-eyebrow">LANÇAMENTO OPERACIONAL</span><h2>${report.id?'Continuar relatório':'Novo relatório'}</h2></div><span class="productivity-expiry">Validade: 24 horas</span></div>
    <form id="productivityForm" data-report-id="${esc(report.id||'')}">
      <label class="productivity-field">RSO<input name="rso" maxlength="80" required value="${esc(report.rso)}" placeholder="Número do RSO"></label>
      <div class="productivity-section-head"><h3>Composição da equipe</h3><button type="button" class="button secondary small" data-add-member>+ Integrante</button></div>
      <div id="productivityTeam">${teamRows(team)}</div>
      <div class="productivity-section-head"><h3>Indicadores de produtividade</h3><span class="productivity-note">Use + e − para lançar quantidades</span></div>
      <div class="productivity-metrics">${metricRows(metrics)}</div>
      <label class="productivity-field">Entorpecentes apreendidos (gramas)<input name="drugs_grams" type="number" min="0" step="0.01" value="${Number(metrics.drugs_grams)||0}"></label>
      <label class="productivity-field">Observações<textarea name="notes" rows="3" maxlength="3000" placeholder="Informações complementares">${esc(report.notes)}</textarea></label>
      <div class="productivity-total"><span>Pontuação total</span><strong id="productivityTotal">${totalPoints(metrics).toLocaleString('pt-BR')} pts</strong></div>
      <div class="productivity-actions"><button class="button" type="submit">Salvar relatório</button><button class="button secondary" type="button" data-copy-productivity>Copiar para WhatsApp</button></div>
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
  const reportMarkup=reports.length?`<section class="productivity-history"><h2>Relatórios recentes</h2>${reports.map((item,index)=>`<button type="button" class="productivity-history-item" data-open-report="${esc(item.id)}"><span><strong>${esc(item.rso||'RSO não informado')}</strong><small>${new Date(item.created_at).toLocaleString('pt-BR')} · expira ${new Date(item.expires_at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</small></span><b>${Number(item.total_points||totalPoints(item.metrics)).toLocaleString('pt-BR')} pts</b><span>${index===0?'Continuar':'Abrir'} ›</span></button>`).join('')}</section>`:'<p class="productivity-empty">Nenhum relatório ativo nas últimas 24 horas.</p>';
  root.innerHTML=`<div class="productivity-page"><header class="productivity-intro"><span class="productivity-eyebrow">LENÇÓIS PAULISTA</span><h1>Produtividade Operacional</h1><p>Registre a produção da equipe, acompanhe a pontuação e compartilhe o resumo.</p></header>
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
    const add=event.target.closest('[data-add-member]');
    if(add&&activeReport){const form=root.querySelector('#productivityForm');const team=readTeam(form);team.push({re:'',name:'',rank:''});activeReport.team=team;const wrap=root.querySelector('#productivityTeam');wrap.innerHTML=teamRows(team);return;}
    const remove=event.target.closest('[data-remove-member]');
    if(remove&&activeReport){const form=root.querySelector('#productivityForm');const team=readTeam(form);team.splice(Number(remove.dataset.removeMember),1);activeReport.team=team;root.querySelector('#productivityTeam').innerHTML=teamRows(team);return;}
    if(event.target.closest('[data-copy-productivity]')){const report=readForm(root.querySelector('#productivityForm'));try{await navigator.clipboard.writeText(formatProductivityWhatsApp(report));toast('Resumo copiado para compartilhar no WhatsApp.')}catch{toast('Não foi possível copiar o resumo neste dispositivo.')} }
  });
  root.addEventListener('input',event=>{if(event.target.name==='drugs_grams')updateTotal(root.querySelector('#productivityForm'))});
  root.addEventListener('submit',async event=>{
    if(event.target.id!=='productivityForm')return;
    event.preventDefault();const form=event.target,report=readForm(form);if(!report.rso){toast('Informe o RSO.');form.elements.rso.focus();return;}const invalidMember=report.team.find(person=>!/^\d{6}-\d$/.test(person.re)||!person.name||!person.rank);if(invalidMember){toast('Confira RE (formato 131408-4), nome e graduação de todos os integrantes.');return;}const save=form.querySelector('[type="submit"]');save.disabled=true;
    try{
      const payload={rso:report.rso,team:report.team,metrics:report.metrics,notes:report.notes,total_points:totalPoints(report.metrics)};
      const query=report.id?client.from('operational_productivity_reports').update(payload).eq('id',report.id):client.from('operational_productivity_reports').insert(payload);
      const {error:saveError}=await query.select('id').single();if(saveError)throw saveError;
      toast('Relatório salvo. A validade original de 24 horas foi preservada.');
      await renderOperationalProductivity(client,{cityId,userId,toast});
    }catch(error){toast(error?.message||'Não foi possível salvar o relatório.');save.disabled=false;}
  });
  function readTeam(form){const rows=[...form.querySelectorAll('[data-team-row]')];return rows.map(row=>{const i=row.dataset.teamRow;return {re:form.elements['team_re_'+i]?.value.trim()||'',name:form.elements['team_name_'+i]?.value.trim()||'',rank:form.elements['team_rank_'+i]?.value.trim()||''}})}
  function readForm(form){const metrics={...blankMetrics()};for(const [key] of POINTS)metrics[key]=Number(form.querySelector('[data-value="'+key+'"]')?.textContent)||0;metrics.drugs_grams=Math.max(0,Number(form.elements.drugs_grams.value)||0);return {id:form.dataset.reportId||null,rso:form.elements.rso.value.trim(),team:readTeam(form),metrics,notes:form.elements.notes.value.trim()};}
  function updateTotal(form){if(!form)return;const metrics={...blankMetrics()};for(const [key] of POINTS)metrics[key]=Number(form.querySelector('[data-value="'+key+'"]')?.textContent)||0;const total=form.querySelector('#productivityTotal');if(total)total.textContent=totalPoints(metrics).toLocaleString('pt-BR')+' pts';}
}
