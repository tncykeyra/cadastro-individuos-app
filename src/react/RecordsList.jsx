import React, { useEffect, useRef, useState } from 'react';
import { formatPersonName } from '../domain.js';
import { rankSearchRecords, normalizeSearchText, getRecordSearchFields, selectSearchPage } from './search-assist.js';
import Button from './ui/Button.jsx';
import CardDensityControl, { getCardDensity, saveCardDensity } from './CardDensityControl.jsx';
import './RecordsList.jsx.css';

const formatCpf = value => {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length === 11 ? digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : value || '—';
};

function getRecordPhotoStyle(photo, record, isPerson) {
  const fallback = isPerson ? '50% 20%' : '50% 50%';
  const value = String(photo?.crop_position || record.photo_position || fallback);
  const parts = value.match(/^(\d{1,3}(?:\.\d+)?)%\s+(\d{1,3}(?:\.\d+)?)%(?:\|z=([\d.]+))?$/);
  if (!parts) return { objectPosition: fallback };
  const x = Math.max(0, Math.min(100, Number(parts[1])));
  let y = Math.max(0, Math.min(100, Number(parts[2])));
  if (isPerson && x === 50 && y === 50) y = 20;
  const scale = Math.max(1, Math.min(3, Number(parts[3] || 1)));
  return {
    objectPosition: x + '%' + ' ' + y + '%',
    transform: 'scale(' + scale + ')',
    transformOrigin: 'center center'
  };
}

const connectionSubscribers = new Set();
let connectionEventsInstalled = false;
function subscribeConnection(callback) {
  connectionSubscribers.add(callback);
  if (!connectionEventsInstalled && typeof window !== 'undefined') {
    const updateConnection = () => connectionSubscribers.forEach(subscriber => subscriber(navigator.onLine));
    window.addEventListener('online', updateConnection);
    window.addEventListener('offline', updateConnection);
    connectionEventsInstalled = true;
  }
  return () => connectionSubscribers.delete(callback);
}

const photoObserverPools = new Map();
function observePhotoCard(node, callback, rootMargin) {
  if (!node || typeof IntersectionObserver === 'undefined') {
    callback?.({ boundingClientRect: node?.getBoundingClientRect?.() });
    return () => {};
  }
  let pool = photoObserverPools.get(rootMargin);
  if (!pool) {
    const callbacks = new Map();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const handler = callbacks.get(entry.target);
        if (!handler) continue;
        callbacks.delete(entry.target);
        observer.unobserve(entry.target);
        handler(entry);
      }
    }, { rootMargin, threshold: 0.01 });
    pool = { observer, callbacks };
    photoObserverPools.set(rootMargin, pool);
  }
  pool.callbacks.set(node, callback);
  pool.observer.observe(node);
  return () => {
    pool.callbacks.delete(node);
    pool.observer.unobserve(node);
    if (!pool.callbacks.size) {
      pool.observer.disconnect();
      photoObserverPools.delete(rootMargin);
    }
  };
}

function RecordCard({ entity, record, onOpen, onPhotoVisible, onPhotoLoaded, onPhotoRetry }) {
  const cardRef = useRef(null);
  const [loadedPhotoUrl, setLoadedPhotoUrl] = useState('');
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [failedPhotoUrl, setFailedPhotoUrl] = useState('');
  const [photoRetryCount, setPhotoRetryCount] = useState(0);
  const [isNearViewport, setIsNearViewport] = useState(false);
  const [isOpening, setIsOpening] = useState(false);
  useEffect(() => subscribeConnection(setIsOnline), []);
  useEffect(() => {
    const node = cardRef.current;
    if (!node) return undefined;
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const type = String(connection?.effectiveType || '');
    const rootMargin = connection?.saveData ? '0px' : ['slow-2g', '2g'].includes(type) ? '80px 0px' : type === '3g' ? '140px 0px' : '220px 0px';
    return observePhotoCard(node, entry => {
      if (!entry) return;
      setIsNearViewport(true);
      // Mesmo quando a capa já está no cache, avisa o navegador para priorizar
      // a transferência da imagem assim que o card se aproxima da tela.
      if (isOnline && record.photosLoaded === true) return;
      if (typeof onPhotoVisible !== 'function') return;
      const rect = entry.boundingClientRect || node.getBoundingClientRect();
      const onScreen = rect.top < window.innerHeight && rect.bottom > 0;
      onPhotoVisible(record, entity, onScreen ? 2 : 1);
    }, rootMargin);
  }, [entity, record.id, onPhotoVisible, isOnline]);
  const isPerson = entity === 'people';
  const title = isPerson ? formatPersonName(record.full_name || 'Nome não informado') : record.plate || 'Placa não informada';
  const formattedCpf = formatCpf(record.cpf_digits);
  const cover = record.photos?.find(photo => photo.is_cover && photo.url) || record.photos?.find(photo => photo.url);
  const photoExpected = Boolean(cover?.url || record.photo_path || Number(record.photo_count || 0) > 0 || record.photos?.some(photo => photo?.photo_path));
  const photoHydrationComplete = record.photoHydrationComplete === true || record.photosLoaded === true;
  // Miniaturas recebem primeiro os metadados e só depois a URL assinada.
  // Enquanto a URL não chega, manter o indicador sobre as iniciais. Se a
  // hidratação termina sem foto, o placeholder permanece sem spinner.
  const photoLoading = cover?.url
    ? loadedPhotoUrl !== cover.url && failedPhotoUrl !== cover.url
    : photoExpected && !photoHydrationComplete;
  const initials = String(title).trim().split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join('').toLocaleUpperCase('pt-BR') || '•';
  const metadata = isPerson
    ? [record.alias ? 'Vulgo: ' + record.alias : null, record.rg ? 'RG: ' + record.rg : null].filter(Boolean)
    : [record.make, record.model, record.color].filter(Boolean);
  return (
    <button ref={cardRef} className={'react-record-card record-open-trigger ' + (isPerson ? 'is-person person-card' : 'is-vehicle') + (isOpening ? ' is-opening' : '')} type="button" onClick={async () => { if (isOpening) return; setIsOpening(true); try { await onOpen(record.id, entity); } finally { setIsOpening(false); } }} aria-label={'Abrir ficha de ' + title} aria-busy={isOpening}>
      <span className={'react-record-card-media ' + (isPerson ? 'avatar' : '')} aria-busy={photoLoading}>
        {cover?.url
          ? <><img src={cover.url} data-cache-photo-path={cover.photo_path || ''} alt={isPerson ? 'Foto de ' + title : 'Foto do veículo'} style={getRecordPhotoStyle(cover, record, isPerson)} decoding="async" loading={isNearViewport ? "eager" : "lazy"} fetchPriority={isNearViewport ? "high" : "auto"} onLoad={event => { setLoadedPhotoUrl(cover.url); setFailedPhotoUrl(''); onPhotoLoaded?.(record, entity, cover.photo_path, event.currentTarget); }} onError={() => { setFailedPhotoUrl(cover.url); if (photoRetryCount < 1 && !String(cover.url).startsWith('blob:')) { setPhotoRetryCount(count => count + 1); onPhotoRetry?.(record, entity, cover.url); } }} />{failedPhotoUrl === cover.url && <span className="react-record-photo-fallback" aria-hidden="true">{isPerson ? '♙' : '⌑'}</span>}</>
           : <span className="react-record-photo-fallback" aria-hidden="true">{isPerson ? initials : '⌑'}</span>}
        {photoLoading && <span className="record-photo-loading-indicator" aria-hidden="true"><i /></span>}
      </span>
      <span className="react-record-card-copy">
        <strong>{title}</strong>
        {isPerson
          ? <><small className="react-record-card-cpf-line">CPF: <span className="react-record-card-cpf">{formattedCpf}</span></small>{metadata.map((item,index)=><small key={index}>{item}</small>)}</>
          : <small>{metadata.join(' · ') || 'Dados complementares não informados'}</small>}
        {record.__searchReason && <small className="react-record-search-reason">Correspondência: {record.__searchReason}</small>}{isPerson && Number(record.warrant_alert_count) > 0 && <small className="react-record-warning">⚠ Aviso de mandado. Confira na fonte oficial.</small>}
      </span>
      <span className="react-record-card-arrow" aria-hidden="true">›</span>
    </button>
  );
}

function Pagination({ page, pageSize, total, onChange }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <nav className="react-record-pagination" aria-label="Paginação">
      <Button variant="secondary" size="small" disabled={page <= 0} onClick={() => onChange(page - 1)}>Anterior</Button>
      <span>Página {page + 1} de {pages} · {total.toLocaleString('pt-BR')} registros</span>
      <Button variant="secondary" size="small" disabled={page + 1 >= pages} onClick={() => onChange(page + 1)}>Próxima</Button>
    </nav>
  );
}

export default function RecordsList({
  entity, records = [], relatedRecords = [], total = 0, page = 0, pageSize = 30,
  query = '', letter = 'all', serverPaged = false, onSearch, onSearchInput, onExport, onPhotoRetry,
  onOpen, onPageChange, onPageSizeChange, onLetterChange, onLetterPrefetch, onPhotoVisible, onPhotoLoaded, canAdd = false, onAdd,
}) {
  const people = entity === 'people';
  const [density, setDensity] = useState(getCardDensity);
  const changeDensity = value => setDensity(saveCardDensity(value));
  const [searchValue, setSearchValue] = useState(query);
  const searchTimer = useRef(null);
  const onSearchRef = useRef(onSearch);
  onSearchRef.current = onSearch;
  const usefulSearchLength = searchValue.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gi, '').length;
  const isSearching = usefulSearchLength >= 3 && searchValue.trim() !== query.trim();
  useEffect(() => setSearchValue(query), [query]);
  useEffect(() => {
    if (searchValue === query) return undefined;
    searchTimer.current = setTimeout(() => onSearchRef.current(searchValue), 300);
    return () => clearTimeout(searchTimer.current);
  }, [searchValue, query]);
  const submitSearch = () => {
    clearTimeout(searchTimer.current);
    onSearch(searchValue);
  };
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  // A consulta remota já aplica escopo de cidade e paginação. O filtro local
  // deve considerar os mesmos campos secundários para não descartar resultados
  // que já foram contabilizados pela RPC (apelido, anotações e características).
  const searchFields = record => getRecordSearchFields(record, people ? 'people' : 'vehicles');
  const searchPage = selectSearchPage(records, searchValue, searchFields, { serverPaged, total });
  const visibleRecords = searchValue.trim() ? searchPage.items : records;
  const suggestionPool = [...records, ...relatedRecords];
  const suggestions = searchValue.trim() && !visibleRecords.length
    ? rankSearchRecords(suggestionPool, searchValue, searchFields).slice(0, 3)
    : [];
  const normalizedQuery = normalizeSearchText(searchValue);
  return (
    <section className="react-records-module" data-card-density={density}>
      <header className="react-records-heading">
        <div>
          <span className="react-records-eyebrow">CONSULTA OPERACIONAL</span>
          <h1>{people ? 'Indivíduos' : 'Veículos'}</h1>
          <p>{people
            ? 'Localize registros por nome, CPF, RG ou endereço. Consulte a ficha completa e os vínculos.'
            : 'Localize registros por placa, modelo, pessoa ou endereço. Consulte a ficha e as pessoas associadas.'}</p>
        </div>
        <div className="react-records-actions">
          <CardDensityControl value={density} onChange={changeDensity} />
          {canAdd && onAdd && <Button className="react-record-add-button" onClick={onAdd}>＋ Adicionar {people ? 'indivíduo' : 'veículo'}</Button>}
          {onExport && <Button variant="secondary" onClick={onExport}>Exportar planilha</Button>}
        </div>
      </header>

      <div className="react-records-search-wrap">
        <div className="react-records-search-row">
        <label className="react-records-search">
          <span aria-hidden="true">⌕</span>
          <input type="text" inputMode="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} value={searchValue}
            onChange={event => {
              const nextValue = event.target.value;
              setSearchValue(nextValue);
              onSearchInput?.(nextValue);
            }}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault();
                submitSearch();
              }
            }}
            placeholder={people ? 'Buscar indivíduo, endereço, CPF ou placa' : 'Buscar placa, modelo, pessoa, CPF ou endereço'}
            aria-label={people ? 'Pesquisar indivíduos' : 'Pesquisar veículos'} />
          {searchValue.length > 0 && <button
            className="react-record-clear-button"
            type="button"
            aria-label="Limpar pesquisa"
            title="Limpar pesquisa"
            onMouseDown={event => event.preventDefault()}
            onClick={() => {
              clearTimeout(searchTimer.current);
              setSearchValue('');
              onSearchInput?.('');
              onSearch('');
            }}
          >×</button>}
          <Button className="react-record-search-button" aria-label="Pesquisar" title="Pesquisar" onClick={submitSearch}>
            <span aria-hidden="true">⌕</span><span>Pesquisar</span>
          </Button>
        </label>
        </div>
        {people && <nav className="react-record-letters" aria-label="Filtrar indivíduos pela inicial">
          <Button size="small" variant={letter === 'all' ? 'primary' : 'secondary'} onClick={() => onLetterChange('all')}>Todas</Button>
          {letters.map(item => <Button key={item} size="small" variant={letter === item ? 'primary' : 'secondary'} onPointerDown={() => onLetterPrefetch?.(item)} onClick={() => onLetterChange(item)}>{item}</Button>)}
        </nav>}
        {searchValue.trim() && <p className="react-record-search-hint" role="status" aria-live="polite">
          {usefulSearchLength < 3
            ? 'Digite ao menos 3 caracteres úteis.'
            : isSearching
              ? <><span className="react-record-search-loader" aria-hidden="true"><i /></span><span>Pesquisando registros...</span></>
              : 'Pesquisa concluída.'}
        </p>}
      </div>

      <div className="react-records-toolbar">
        <label className="react-record-page-size">Exibir
          <select value={pageSize} onChange={event => onPageSizeChange(Number(event.target.value))}>
            {[15, 30, 50].map(size => <option key={size} value={size}>{size}</option>)}
          </select>
          por página
        </label>
      </div>

      <div className="react-record-results" aria-live="polite">
        <div className="react-record-results-heading">
          <strong>{people ? 'Indivíduos encontrados' : 'Veículos encontrados'}</strong>
          <span>{total.toLocaleString('pt-BR')} registro(s)</span>
        </div>
        {visibleRecords.length
          ? <div className="react-record-grid">{visibleRecords.map(record => <RecordCard key={entity + ':' + page + ':' + record.id} entity={entity} record={record} onOpen={onOpen} onPhotoVisible={onPhotoVisible} onPhotoRetry={onPhotoRetry} />)}</div>
          : <div className="react-record-empty"><strong>Nenhum registro encontrado</strong><span>{normalizedQuery ? 'Não encontramos correspondência suficiente. Tente um nome, apelido, parte do endereço ou outro identificador.' : 'Confira os termos da pesquisa ou tente novamente.'}</span>
            {suggestions.length > 0 && <div className="react-record-suggestions"><span>Talvez você queira dizer:</span>{suggestions.map(item => { const label = searchFields(item).find(Boolean) || ''; return <button type="button" key={item.id} onClick={() => { setSearchValue(label); onSearch(label); }}>{label} <small>{item.__searchReason}</small></button>; })}</div>}
          </div>}
      </div>

      <Pagination page={page} pageSize={pageSize} total={total} onChange={onPageChange} />

      {relatedRecords.length > 0 && <section className="react-related-records">
        <h2>{people ? 'Veículos relacionados à pesquisa' : 'Indivíduos relacionados à pesquisa'}</h2>
        <div className="react-record-grid">{relatedRecords.map(record => <RecordCard key={record.id} entity={people ? 'vehicles' : 'people'} record={record} onOpen={onOpen} onPhotoVisible={onPhotoVisible} onPhotoRetry={onPhotoRetry} />)}</div>
      </section>}
    </section>
  );
}
