import React, { useEffect, useState } from 'react';
import Button from './ui/Button.jsx';
import LoadingState from './ui/LoadingState.jsx';
import './city-dashboard.css';
import { markDuplicatePairNotDuplicate, removeDuplicatePairFromQualityResult } from './cadastro-quality.js';

const number = (value) => value === null || value === undefined ? '—' : Number(value || 0).toLocaleString('pt-BR');
const percent = (value, total) => Number(total) > 0 ? Math.min(100, Math.round((Number(value || 0) / Number(total)) * 100)) : 0;

function Icon({ type }) {
  const paths = {
    people: <><circle cx="9" cy="8" r="3"/><path d="M3.5 19v-1.2a5.5 5.5 0 0 1 11 0V19"/><path d="M16 5.5a3 3 0 0 1 0 5.8M17 14a4.5 4.5 0 0 1 3.5 4.4V19"/></>,
    photo: <><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/></>,
    vehicle: <><path d="m4 11 1.6-4.2A2 2 0 0 1 7.5 5.5h9a2 2 0 0 1 1.9 1.3L20 11"/><path d="M3 11h18v6H3zM6 17v2m12-2v2M6 14h.01M18 14h.01"/></>,
    warrant: <><path d="M12 3 19 6v5c0 4.5-2.8 7.7-7 10-4.2-2.3-7-5.5-7-10V6z"/><path d="m9 12 2 2 4-4"/></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.5-3"/></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    file: <><path d="M7 3.5h7l4 4V20H7z"/><path d="M14 3.5V8h4M10 12h5m-5 3h5"/></>,
  };
  return <svg className="city-react-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[type] || paths.file}</svg>;
}

function Metric({ icon, label, value, detail, onClick }) {
  const Tag = onClick ? 'button' : 'article';
  return <Tag className={'city-react-metric' + (onClick ? ' is-action' : '')} onClick={onClick || undefined} type={onClick ? 'button' : undefined}>
    <div className="city-react-metric-top"><span className="city-react-metric-icon"><Icon type={icon}/></span><span className="city-react-kicker">INDICADOR</span></div>
    <span className="city-react-metric-label">{label}</span><strong>{number(value)}</strong><small>{detail}</small>
  </Tag>;
}


export class CityDashboardErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error) {
    console.error('Falha ao renderizar o Painel da Cidade.', {
      message: String(error?.message || 'Erro de renderização').slice(0, 180),
    });
  }
  render() {
    if (this.state.hasError) {
      return <section className="city-react-panel city-react-render-error" role="alert">
        <h2>Não foi possível exibir o Painel da Cidade</h2>
        <p>Ocorreu uma falha ao apresentar os indicadores. Os cadastros não foram alterados.</p>
        <Button type="button" onClick={this.props.onRetry}>Recarregar painel</Button>
      </section>;
    }
    return this.props.children;
  }
}

export function CityDashboardLoading({ cityName }) {
  return <LoadingState variant="section" title="Preparando seu painel" message={`Organizando os indicadores de ${cityName || 'sua cidade'}.`} skeleton />;
}

export default function CityDashboard({
  cityName, roleLabel, stats, photoStats, pendingIdentityCount, pendingVehiclePlateCount,
  busy = false, error = '', onRefresh, onNavigate, onQualityRetry,
  offlineDownload = {}, onDownloadOffline, onDisableOfflineDownload, qualityData = null, qualityLoading = false, qualityError = '', initialQualityFilter = '',
}) {
  const [offlineState, setOfflineState] = React.useState(offlineDownload || {});
  const [qualityFilter, setQualityFilter] = React.useState(initialQualityFilter);
  const [visibleQualityData, setVisibleQualityData] = React.useState(qualityData);
  React.useEffect(() => setVisibleQualityData(qualityData), [qualityData]);
  const dismissLocalDuplicate = pair => {
    try {
      markDuplicatePairNotDuplicate(pair.left, pair.right);
      setVisibleQualityData(current => removeDuplicatePairFromQualityResult(current ?? qualityData, pair.left, pair.right));
    } catch (error) {
      window.dispatchEvent(new CustomEvent('app:toast', { detail: { message: error?.message || 'Não foi possível salvar a decisão.' } }));
    }
  };
  const [offlineClock, setOfflineClock] = React.useState(Date.now());
  React.useEffect(() => {
    const timer = window.setInterval(() => setOfflineClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  React.useEffect(() => {
    setOfflineState(offlineDownload || {});
  }, [offlineDownload?.enabled, offlineDownload?.wifi, offlineDownload?.progress?.status]);
  React.useEffect(() => {
    const update = event => setOfflineState(event.detail || {});
    window.addEventListener('app:offline-download-progress', update);
    return () => window.removeEventListener('app:offline-download-progress', update);
  }, []);
  const offlineProgress = offlineState.progress;
  const formatOfflineDuration = seconds => {
    const value = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(value / 3600);
    const minutes = Math.floor((value % 3600) / 60);
    const remainingSeconds = value % 60;
    return hours
      ? hours + 'h ' + String(minutes).padStart(2, '0') + 'min'
      : minutes
        ? minutes + 'min ' + String(remainingSeconds).padStart(2, '0') + 's'
        : remainingSeconds + 's';
  };
  const offlineBusy = offlineProgress?.status === 'syncing';
  const offlineElapsed = offlineBusy
    ? Math.max(0, (offlineClock - Number(offlineProgress.phaseStartedAt || offlineProgress.startedAt || offlineClock)) / 1000)
    : 0;
  const offlineRate = offlineElapsed >= 2 && Number(offlineProgress?.current) > 0
    ? Number(offlineProgress.current) / offlineElapsed
    : 0;
  const offlineRemaining = offlineRate > 0 && Number(offlineProgress?.total) >= Number(offlineProgress?.current)
    ? (Number(offlineProgress.total) - Number(offlineProgress.current)) / offlineRate
    : null;
  const offlinePercent = offlineProgress?.total > 0
    ? Math.min(100, Math.round((Number(offlineProgress.current || 0) / Number(offlineProgress.total)) * 100))
    : 0;
  const offlineStatus = offlineBusy
    ? 'Preparando ' + (offlineProgress.entityLabel || 'cadastros') + '…'
    : offlineProgress?.status === 'ready'
      ? 'Dados preparados neste dispositivo'
      : offlineProgress?.status === 'partial'
        ? 'Preparação incompleta'
        : offlineState.enabled
          ? (offlineState.wifi ? 'Pronto para atualizar pelo Wi-Fi' : 'Aguardando Wi-Fi')
          : 'Download offline desativado';
  const coverage = percent(stats?.cpf, stats?.people);
  const shortcuts = [
    { key: 'people', icon: 'people', title: 'Indivíduos', description: 'Pesquisar cadastros' },
    { key: 'vehicles', icon: 'vehicle', title: 'Veículos', description: 'Consultar registros' },
    { key: 'warrants', icon: 'warrant', title: 'Mandados', description: 'Consultar mandados ativos' },
  ];
  return <div className="city-react-dashboard">
    <section className="city-react-welcome">
      <div><span className="city-react-welcome-eyebrow">UNIDADE ATIVA</span><h1>{cityName || 'Cidade ativa'}</h1><p>Painel de acompanhamento dos registros vinculados a esta cidade.</p></div>
      <div className="city-react-role"><span>PERFIL DE ACESSO</span><strong>{roleLabel || 'Acesso autorizado'}</strong></div>
    </section>

    {error && <div className="city-react-error" role="alert">{error}</div>}

    <div className="city-react-heading">
      <div><span className="city-react-eyebrow">VISÃO GERAL</span><h2>Resumo operacional</h2><p>Indicadores dos registros ativos da unidade.</p></div>
      <Button className="city-react-refresh" type="button" onClick={onRefresh} disabled={busy}><Icon type="refresh"/>{busy ? 'Atualizando…' : 'Atualizar dados'}</Button>
    </div>

    <div className="city-react-metrics">
      <Metric icon="people" label="Indivíduos cadastrados" value={stats?.people} detail="Registros ativos na cidade" onClick={() => onNavigate('people')}/>
      <Metric icon="photo" label="Indivíduos com foto" value={photoStats?.count ?? null} detail={photoStats?.complete ? 'Fotos vinculadas aos cadastros' : 'Contagem parcial disponível'} onClick={() => onNavigate('people')}/>
      <Metric icon="vehicle" label="Veículos cadastrados" value={stats?.vehicles} detail="Registros ativos na cidade" onClick={() => onNavigate('vehicles')}/>
      <Metric icon="warrant" label="Mandados ativos" value={stats?.warrants} detail="Contagem pelo procedimento atual" onClick={() => onNavigate('warrants')}/>
    </div>

    <section className="city-react-panel city-react-quality-panel" aria-label="Qualidade dos cadastros">
      <div className="city-react-panel-heading"><div><span className="city-react-eyebrow">AUDITORIA LOCAL</span><h2>Qualidade dos cadastros</h2></div><span className="city-react-pill">{qualityLoading ? 'Calculando…' : visibleQualityData ? number(visibleQualityData.total) + ' registros analisados' : 'Indisponível'}</span></div>
      {qualityLoading && <LoadingState variant="inline" title="Analisando a qualidade dos cadastros" message="" />}
      {qualityError && <div className="city-react-error" role="alert"><span>{qualityError}</span> <Button type="button" onClick={onQualityRetry} disabled={qualityLoading}>Tentar novamente</Button></div>}
      {!qualityLoading && visibleQualityData && visibleQualityData.total === 0 && <p className="city-react-muted">Não há registros disponíveis para análise nesta cidade.</p>}
      {!qualityLoading && visibleQualityData && visibleQualityData.total > 0 && <><div className="city-react-quality-grid">
        {[['noPhoto','Sem foto','photo'],['noAddress','Sem endereço','file'],['missingEssential','Campos essenciais faltando','file'],['duplicates','Possíveis duplicados','people'],['stale','Desatualizados há mais de 1 ano','refresh']].map(([key,label,icon]) => <Button className={'city-react-quality-item'+(qualityFilter===key?' is-selected':'')} type="button" key={key} onClick={() => setQualityFilter(qualityFilter===key?'':key)}><span className="city-react-quality-icon"><Icon type={icon}/></span><span><strong>{number(visibleQualityData.counts[key] || 0)}</strong><small>{label}</small></span><Icon type="arrow"/></Button>)}
      </div>{visibleQualityData.truncated && <p className="city-react-muted">A análise atingiu o limite de segurança de registros. Refine a cidade ou solicite uma análise segmentada.</p>}{qualityFilter && <div className="city-react-quality-results"><strong>{qualityFilter==='duplicates' ? (visibleQualityData.duplicatePairs || []).length : (visibleQualityData.issues[qualityFilter] || []).length} {qualityFilter==='duplicates' ? 'pares' : 'registros'} com esta pendência</strong>{qualityFilter==='duplicates' ? (visibleQualityData.duplicatePairs || []).slice(0,12).map(pair => <article className="city-react-duplicate-pair" key={pair.entity+':'+pair.left.id+':'+pair.right.id}><div className="city-react-duplicate-members"><Button className="record-open-trigger" type="button" onClick={() => onNavigate(pair.entity,pair.left.id)}><span>{pair.left.full_name || pair.left.plate || 'Cadastro A'}</span><small>Abrir cadastro</small></Button><span aria-hidden="true">↔</span><Button className="record-open-trigger" type="button" onClick={() => onNavigate(pair.entity,pair.right.id)}><span>{pair.right.full_name || pair.right.plate || 'Cadastro B'}</span><small>Abrir cadastro</small></Button></div><Button className="city-react-not-duplicate" type="button" onClick={() => dismissLocalDuplicate(pair)}>Não é duplicado</Button></article>) : (visibleQualityData.issues[qualityFilter] || []).slice(0,12).map(record => <Button className="record-open-trigger" type="button" key={record.__kind+':'+record.id} aria-label={'Abrir ficha de '+(record.__kind==='people' ? record.full_name || 'Indivíduo sem nome' : record.plate || 'Veículo sem placa')} onClick={() => onNavigate(record.__kind, record.id)}><span>{record.__kind==='people' ? record.full_name || 'Indivíduo sem nome' : record.plate || 'Veículo sem placa'}</span><small>Corrigir cadastro <Icon type="arrow"/></small></Button>)}{qualityFilter!=='duplicates' && (visibleQualityData.issues[qualityFilter] || []).length>12 && <small>Exibindo os 12 primeiros. Abra a lista para consultar os demais.</small>}</div>}</>}
      <p className="city-react-muted">Indicadores calculados localmente. A análise não altera cadastros; as decisões de revisão ficam salvas neste dispositivo.</p>
    </section>

    <section className="city-react-panel city-react-offline-panel" aria-label="Preparação de dados offline">
      <div className="city-react-panel-heading">
        <div><span className="city-react-eyebrow">MODO OFFLINE</span><h2>Dados no dispositivo</h2></div>
        <span className="city-react-pill">{offlineState.wifi ? 'Wi-Fi conectado' : 'Wi-Fi não confirmado'}</span>
      </div>
      <p className="city-react-muted">Baixe indivíduos, veículos, vínculos e fotos da cidade ativa. A transferência integral só ocorre em Wi-Fi. Quando houver internet, as consultas continuam usando o banco de dados.</p>
      <div className="city-react-offline-status" role="status" aria-live="polite">
        <strong>{offlineStatus}</strong>
        {offlineBusy && <>
          <span>{Number(offlineProgress.current || 0).toLocaleString('pt-BR')} de {Number(offlineProgress.total || 0).toLocaleString('pt-BR')} {offlineProgress.entityLabel || 'registros'} · {offlinePercent}%</span>
          <span>Tempo decorrido: {formatOfflineDuration(offlineElapsed)} · Velocidade: {offlineRate > 0 ? offlineRate.toFixed(1).replace('.', ',') + ' registros/s' : 'calculando velocidade'}</span>
          <span>Tempo estimado restante: {offlineRemaining !== null ? formatOfflineDuration(offlineRemaining) : 'calculando estimativa…'}</span>
        </>}
        {offlineProgress?.status === 'ready' && <span>{Number(offlineProgress.people || 0).toLocaleString('pt-BR')} indivíduos · {Number(offlineProgress.vehicles || 0).toLocaleString('pt-BR')} veículos{offlineProgress.photosReady ? ' · fotos preparadas' : ' · algumas fotos podem exigir conexão'}</span>}
        {offlineProgress?.status === 'partial' && <span>{offlineProgress.error || 'Conecte-se ao Wi-Fi e tente novamente.'}</span>}
        {!offlineState.wifi && <span>O aparelho precisa informar que está em Wi-Fi. Se o Android não disponibilizar essa informação ao aplicativo, o download será bloqueado por segurança.</span>}
      </div>
      {offlineBusy && <div className="city-react-offline-progress" role="progressbar" aria-label="Progresso do download offline" aria-valuemin="0" aria-valuemax="100" aria-valuenow={offlinePercent}><span style={{width: offlinePercent + '%'}}/></div>}
      <div className="city-react-offline-actions">
        <Button type="button" onClick={onDownloadOffline} disabled={offlineBusy || !offlineState.wifi}>
          {offlineBusy ? 'Preparando…' : offlineState.enabled ? 'Atualizar dados offline' : 'Baixar para uso offline'}
        </Button>
        {offlineState.enabled && <Button className="city-react-offline-secondary" type="button" onClick={onDisableOfflineDownload} disabled={offlineBusy}>Desativar atualização automática</Button>}
      </div>
    </section>

    <div className="city-react-lower-grid">
      <section className="city-react-panel">
        <div className="city-react-panel-heading"><div><span className="city-react-eyebrow">QUALIDADE CADASTRAL</span><h2>Preenchimento de CPF</h2></div><span className="city-react-pill">{stats?.cpf === null || stats?.cpf === undefined ? '—' : number(stats.cpf) + ' de ' + number(stats.people || 0)}</span></div>
        <div className="city-react-coverage"><strong>{stats?.people === null || stats?.people === undefined ? '—' : coverage + '%'}</strong><span>dos indivíduos ativos possuem CPF informado</span></div>
        <div className="city-react-progress" role="progressbar" aria-label="Percentual de indivíduos com CPF informado" aria-valuemin="0" aria-valuemax="100" aria-valuenow={stats?.people == null ? 0 : coverage}><span style={{width: coverage + '%'}}/></div>
        <p className="city-react-muted">{stats?.people == null ? 'Aguardando consulta dos indicadores.' : stats.people === 0 ? 'Ainda não há indivíduos ativos cadastrados.' : 'Percentual calculado com os registros ativos da cidade.'}</p>
        <div className="city-react-secondary-stats"><div><span>Com CPF</span><strong>{number(stats?.cpf)}</strong></div><div><span>Sem CPF informado</span><strong>{stats?.people == null || stats?.cpf == null ? '—' : number(Math.max(0, stats.people - stats.cpf))}</strong></div></div>
      </section>

      <section className="city-react-panel">
        <div className="city-react-panel-heading"><div><span className="city-react-eyebrow">NAVEGAÇÃO</span><h2>Acesso rápido</h2></div></div>
        <div className="city-react-shortcuts">{shortcuts.map(item => <Button key={item.key} className="city-react-shortcut" type="button" onClick={() => onNavigate(item.key)}><span className="city-react-shortcut-icon"><Icon type={item.icon}/></span><span><strong>{item.title}</strong><small>{item.description}</small></span><Icon type="arrow"/></Button>)}</div>
      </section>
    </div>

    {(Number(pendingIdentityCount) > 0 || Number(pendingVehiclePlateCount) > 0) && <section className="city-react-alerts" aria-label="Pendências administrativas">
      {Number(pendingIdentityCount) > 0 && <Button type="button" onClick={() => onNavigate('team','identity')}><span>!</span><span><strong>Sugestões de nome e CPF</strong><small>{number(pendingIdentityCount)} aguardando revisão administrativa</small></span><Icon type="arrow"/></Button>}
      {Number(pendingVehiclePlateCount) > 0 && <Button type="button" onClick={() => onNavigate('team','identity')}><span>!</span><span><strong>Sugestões de placa de veículo</strong><small>{number(pendingVehiclePlateCount)} aguardando revisão administrativa</small></span><Icon type="arrow"/></Button>}
    </section>}

    <footer className="city-react-footer"><span>Os indicadores respeitam a cidade ativa e as permissões da sessão autenticada.</span></footer>
  </div>;
}
