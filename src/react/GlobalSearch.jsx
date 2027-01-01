import LoadingState from './ui/LoadingState.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { getCachedRecordPages, getPendingMutations } from '../offline.js';
import './global-search.css';

const PEOPLE_FIELDS = ['full_name','alias','cpf_digits','rg','registration','address_primary','address_secondary','additional_addresses','notes','occurrence_notes','occurrence_reference'];
const SEARCH_PAGE_SIZE = 50;
const MAX_GLOBAL_RESULTS = 500;

async function fetchAllCitySearchResults(client, entity, term, cityId) {
  const rpc = entity === 'people' ? 'search_people_page' : 'search_vehicles_page';
  const columns = entity === 'people'
    ? 'id,full_name,alias,cpf_digits,rg,registration,address_primary,address_secondary,additional_addresses,notes,occurrence_notes,occurrence_reference,photo_path'
    : 'id,plate,make,model,color,notes,photo_path';
  const records = [];
  let offset = 0;
  let total = 0;
  while (offset < MAX_GLOBAL_RESULTS) {
    const { data, error } = await client.rpc(rpc, {
      search_term: term,
      target_city_id: cityId,
      result_offset: offset,
      result_limit: SEARCH_PAGE_SIZE
    });
    let page;
    if (entity === 'vehicles' && error && ['PGRST202', '42883'].includes(error.code)) {
      // A RPC de veículos pode ainda não existir no banco remoto ou estar
      // ausente do schema cache. Pesquisar diretamente na tabela, sempre
      // limitada à cidade ativa e excluindo registros arquivados.
      const pattern = '%' + safePattern(term) + '%';
      const fallback = await client.from('vehicles')
        .select(columns, { count: 'exact' })
        .eq('city_id', cityId).is('archived_at', null)
        .or(['plate', 'make', 'model', 'color', 'notes'].map(field => field + '.ilike.' + pattern).join(','))
        .order('plate').order('id')
        .range(offset, offset + SEARCH_PAGE_SIZE - 1);
      if (fallback.error) throw fallback.error;
      page = fallback.data || [];
      total = Number(fallback.count || 0);
      records.push(...page);
    } else {
      if (error) throw error;
      page = (data || []).filter(row => row?.id);
      total = Number(data?.find(row => row?.total_count != null)?.total_count || total || 0);
      if (page.length) {
        const ids = page.map(row => row.id);
        const { data: details, error: detailsError } = await client.from(entity)
          .select(columns).eq('city_id', cityId).is('archived_at', null).in('id', ids);
        if (detailsError) throw detailsError;
        const byId = new Map((details || []).map(record => [String(record.id), record]));
        for (const result of page) records.push({ ...(byId.get(String(result.id)) || {}), ...result });
      }
    }
    if (!page.length) break;
    offset += page.length;
    if (offset >= total || page.length < SEARCH_PAGE_SIZE) break;
  }
  return { records, total, truncated: total > records.length };
}
const VEHICLE_FIELDS = ['plate','make','model','color','notes'];
const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
const digits = value => String(value ?? '').replace(/\D/g, '');
const safePattern = value => String(value ?? '').replace(/[(),.*%_\\]/g, ' ').replace(/\s+/g, ' ').trim();

function matchesRecord(record, fields, term, numericTerm) {
  const values = fields.flatMap(field => {
    const value = record?.[field];
    return Array.isArray(value) ? value : [value];
  });
  return values.some(value => fold(value).includes(term)) ||
    (numericTerm.length >= 2 && values.some(value => digits(value).includes(numericTerm)));
}


function FloatingAction({ storageKey, className, label, title, onClick, children, extra }) {
  const [position, setPosition] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      return saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) ? saved : null;
    } catch { return null; }
  });
  const dragRef = useRef(null);
  const movedRef = useRef(false);
  const suppressClickRef = useRef(false);
  const rootRef = useRef(null);

  const clampPosition = (x, y) => {
    const node = rootRef.current;
    const width = node?.offsetWidth || 54;
    const height = node?.offsetHeight || 54;
    const margin = 8;
    return {
      x: Math.max(margin, Math.min(window.innerWidth - width - margin, x)),
      y: Math.max(margin + (window.visualViewport?.offsetTop || 0), Math.min(window.innerHeight - height - margin, y))
    };
  };

  const handlePointerDown = event => {
    if (event.button !== 0 || event.target.closest('button[aria-haspopup="menu"]')) return;
    const rect = rootRef.current.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      left: rect.left,
      top: rect.top,
      dragging: false
    };
    movedRef.current = false;
    // Captura do ponteiro somente após o limiar de arrasto; capturar no down
    // redireciona o click ao wrapper e impede o onClick do botão filho.
  };
  const handlePointerMove = event => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.dragging && Math.hypot(dx, dy) < 7) return;
    drag.dragging = true;
    movedRef.current = true;
    try { rootRef.current?.setPointerCapture(event.pointerId); } catch {}
    const next = clampPosition(drag.left + dx, drag.top + dy);
    const normalized = { x: next.x / Math.max(1, window.innerWidth), y: next.y / Math.max(1, window.innerHeight) };
    setPosition(normalized);
    try { localStorage.setItem(storageKey, JSON.stringify(normalized)); } catch {}
    event.preventDefault();
  };
  const handlePointerEnd = event => {
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
    if (dragRef.current.dragging) {
      suppressClickRef.current = true;
      window.setTimeout(() => { suppressClickRef.current = false; }, 250);
    }
    dragRef.current = null;
  };
  const handleClickCapture = event => {
    if (!suppressClickRef.current) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const style = position ? {
    left: (position.x * 100) + '%',
    top: (position.y * 100) + '%',
    right: 'auto',
    bottom: 'auto',
    transform: 'none'
  } : undefined;

  return <div ref={rootRef} className={className} style={style}
    onPointerDown={handlePointerDown} onPointerMove={handlePointerMove}
    onPointerUp={handlePointerEnd} onPointerCancel={handlePointerEnd}
    onClickCapture={handleClickCapture}>
    <button type="button" aria-label={label} title={title} onClick={onClick}>{children}</button>
    {extra}
  </div>;
}

function getInitials(value) { return String(value || '').trim().split(/\s+/).filter(Boolean).slice(0,2).map(part => part[0]).join('').toLocaleUpperCase('pt-BR') || '•'; }

function ResultItem({ item, onSelect }) {
  const [opening, setOpening] = React.useState(false);
  const [photoLoaded, setPhotoLoaded] = React.useState(false);
  const [photoFailed, setPhotoFailed] = React.useState(false);
  const person = item.kind === 'person';
  const photoLoading = Boolean(item.photo_url && !photoLoaded && !photoFailed);
  const title = person ? (item.full_name || 'Indivíduo sem nome') : (item.plate || 'Veículo sem placa');
  const detail = person
    ? [item.alias && 'Apelido: ' + item.alias, item.cpf_digits && 'CPF: ' + item.cpf_digits, item.rg && 'RG: ' + item.rg, item.address_primary].filter(Boolean).slice(0, 2).join(' · ')
    : [item.make, item.model, item.color].filter(Boolean).join(' · ');
  return <button type="button" className={'global-search-result record-open-trigger' + (opening ? ' is-opening' : '')} aria-label={'Abrir ficha de ' + title} aria-busy={opening} onClick={async () => { if (opening) return; setOpening(true); try { await onSelect(item); } finally { setOpening(false); } }}>
    <span className="global-search-result-photo" aria-hidden="true" aria-busy={photoLoading}><span className="global-search-result-photo-fallback">{person ? getInitials(title) : '▱'}</span>{photoLoading && <span className="record-photo-loading-indicator"><i /></span>}{item.photo_url && <img src={item.photo_url} alt="" loading="lazy" decoding="async" onLoad={() => { setPhotoLoaded(true); setPhotoFailed(false); }} onError={event => { setPhotoFailed(true); event.currentTarget.style.display = 'none'; }} />}</span>
    <span className="global-search-result-copy"><strong>{title}</strong><small>{detail || (person ? 'Cadastro de indivíduo' : 'Cadastro de veículo')}</small></span>
    <span className="global-search-result-type">{item.city_name || item.city || (person ? 'Indivíduo' : 'Veículo')}</span>
  </button>;
}

export default function GlobalSearch({ client, cityId, userId, visible, mapMode = false, onOpenPerson, onOpenVehicle, onLoadPhotos, onAddPerson, onAddVehicle }) {
  const [open, setOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState({ people: [], vehicles: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [truncated, setTruncated] = useState(false);
  const [searchNow, setSearchNow] = useState(0);
  const lastImmediateSearchRef = useRef(0);
  const inputRef = useRef(null);
  const requestRef = useRef(0);
  const term = query.trim();
  const resultCount = results.people.length + results.vehicles.length;
  const hasResults = resultCount > 0;

  useEffect(() => {
    if (!visible) { setOpen(false); setQuery(''); setResults({ people: [], vehicles: [] }); }
  }, [visible, cityId]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = event => { if (event.key === 'Escape') { setOpen(false); setQuery(''); inputRef.current?.blur(); } };
    document.addEventListener('keydown', onKey);
    return () => { window.clearTimeout(timer); document.removeEventListener('keydown', onKey); };
  }, [open]);

  useEffect(() => {
    if (!open || !visible || !cityId || term.length < 2) {
      setResults({ people: [], vehicles: [] });
      setLoading(false);
      setError('');
      setTruncated(false);
      return undefined;
    }
    const requestId = ++requestRef.current;
    const runImmediately = searchNow !== lastImmediateSearchRef.current;
    lastImmediateSearchRef.current = searchNow;
    const timer = window.setTimeout(async () => {
      setLoading(true); setError('');
      const normalized = fold(term);
      const numericTerm = digits(term);
      try {
        let people = [], vehicles = [];
        let wasTruncated = false;
        if (navigator.onLine && client) {
          const [peopleSearch, vehicleSearch] = await Promise.all([
            fetchAllCitySearchResults(client, 'people', term, cityId),
            fetchAllCitySearchResults(client, 'vehicles', term, cityId)
          ]);
          people = peopleSearch.records.map(record => ({ ...record, kind: 'person' }));
          vehicles = vehicleSearch.records.map(record => ({ ...record, kind: 'vehicle' }));
          wasTruncated = peopleSearch.truncated || vehicleSearch.truncated;
        } else {
          const [cachedPeople, cachedVehicles, pendingPeople, pendingVehicles] = await Promise.all([
            getCachedRecordPages({ userId, cityId, table: 'people' }),
            getCachedRecordPages({ userId, cityId, table: 'vehicles' }),
            getPendingMutations({ userId, cityId, table: 'people' }),
            getPendingMutations({ userId, cityId, table: 'vehicles' })
          ]);
          const collect = (rows, pending, fields, kind) => {
            const byId = new Map((rows || []).map(row => [String(row.id), row]));
            for (const mutation of pending || []) {
              const record = mutation.payload;
              if (record?.id) byId.set(String(record.id), { ...(byId.get(String(record.id)) || {}), ...record });
            }
            return [...byId.values()]
              .filter(record => (!record.city_id || String(record.city_id) === String(cityId)) && !record.archived_at && matchesRecord(record, fields, normalized, numericTerm))
              .map(record => ({ ...record, kind }));
          };
          people = collect(cachedPeople, pendingPeople, PEOPLE_FIELDS, 'person');
          vehicles = collect(cachedVehicles, pendingVehicles, VEHICLE_FIELDS, 'vehicle');
        }
        if (requestId === requestRef.current) {
          setResults({ people, vehicles });
          setTruncated(wasTruncated);
          setLoading(false);
          if (onLoadPhotos) {
            const hydrate = async (entity, records) => {
              if (!records.length) return records;
              try {
                const enriched = await onLoadPhotos(entity, records);
                return Array.isArray(enriched) ? enriched : records;
              } catch {
                return records;
              }
            };
            const [peopleWithPhotos, vehiclesWithPhotos] = await Promise.all([
              hydrate('people', people),
              hydrate('vehicles', vehicles)
            ]);
            if (requestId === requestRef.current) setResults({ people: peopleWithPhotos, vehicles: vehiclesWithPhotos });
          }
        }
      } catch (searchError) {
        if (requestId === requestRef.current) {
          setResults({ people: [], vehicles: [] });
          setError(searchError?.message || 'Não foi possível realizar a pesquisa.');
        }
      } finally {
        if (requestId === requestRef.current) setLoading(false);
      }
    }, runImmediately ? 0 : 280);
    return () => window.clearTimeout(timer);
  }, [open, visible, cityId, userId, client, term, searchNow]);

  const selectResult = item => {
    setOpen(false);
    setQuery('');
    setResults({ people: [], vehicles: [] });
    if (item.kind === 'person') onOpenPerson?.(item.id, item);
    else onOpenVehicle?.(item.id, item);
  };

  if (!visible || !cityId || !userId) return null;
  return <>
    <div className="global-search-actions global-search-actions-map" aria-label="Ações rápidas">
      {(onAddPerson || onAddVehicle) && <FloatingAction
        storageKey={'cadastro-criminal:fab:add:' + userId}
        className={'global-search-add-wrap global-search-positionable' + (mapMode ? ' global-search-positionable-map global-search-positionable-add' : '')}
        label="Adicionar cadastro" title="Adicionar indivíduo ou veículo"
        onClick={() => setAddMenuOpen(value => !value)}
        extra={addMenuOpen && <div className="global-search-add-menu" role="menu" aria-label="Tipo de cadastro">
          {onAddPerson && <button type="button" role="menuitem" onClick={() => { setAddMenuOpen(false); onAddPerson(); }}>Adicionar indivíduo</button>}
          {onAddVehicle && <button type="button" role="menuitem" onClick={() => { setAddMenuOpen(false); onAddVehicle(); }}>Adicionar veículo</button>}
        </div>}>
        <span className="global-search-add-fab" aria-hidden="true">＋</span>
      </FloatingAction>}
      <FloatingAction
        storageKey={'cadastro-criminal:fab:search:' + userId}
        className={'global-search-search-wrap global-search-positionable' + (mapMode ? ' global-search-positionable-map global-search-positionable-search' : '')}
        label="Abrir pesquisa global" title="Pesquisa global"
        onClick={() => { setOpen(value => !value); setAddMenuOpen(false); }}>
        <span className="global-search-fab" aria-label="Abrir pesquisa global" aria-hidden="true">
          <svg viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></svg>
        </span>
      </FloatingAction>
    </div>
    {open && <div className={`global-search-panel${mapMode ? " global-search-panel-map" : ""}`} role="dialog" aria-modal="false" aria-label="Pesquisa global">
      <div className="global-search-heading"><div><strong>Pesquisa global</strong><small>Somente registros autorizados na cidade ativa</small></div><button type="button" className="global-search-close" aria-label="Fechar pesquisa" onClick={() => setOpen(false)}>×</button></div>
      <label className="global-search-input-wrap"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></svg><input ref={inputRef} type="search" enterKeyHint="search" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); setSearchNow(value => value + 1); inputRef.current?.blur(); } }} placeholder="Nome, CPF, RG, endereço, placa..." autoComplete="off" /><button type="button" aria-label="Limpar pesquisa" onClick={() => { setQuery(''); inputRef.current?.focus(); }}>×</button></label>
      <div className="global-search-hint">Pesquise indivíduos, apelidos, anotações e veículos. {term.length >= 2 && !loading && !error ? resultCount.toLocaleString('pt-BR') + ' resultado(s)' : ''}</div>
      <div className="global-search-results" aria-live="polite">
        {term.length < 2 && <p className="global-search-empty">Digite pelo menos 2 caracteres para pesquisar.</p>}
        {loading && <LoadingState variant="inline" title="Pesquisando nos cadastros da cidade" message="" />}
        {error && <p className="global-search-error">{error}</p>}
        {!loading && !error && term.length >= 2 && !hasResults && <p className="global-search-empty">Nenhum resultado encontrado nesta cidade.</p>}
        {truncated && <p className="global-search-hint">Exibindo até {MAX_GLOBAL_RESULTS} resultados por categoria. Refine a pesquisa para localizar registros adicionais.</p>}
        {results.people.length > 0 && <section><h3>Indivíduos <span>{results.people.length}</span></h3>{results.people.map(item => <ResultItem key={'p-'+item.id} item={item} onSelect={selectResult}/>)}</section>}
        {results.vehicles.length > 0 && <section><h3>Veículos <span>{results.vehicles.length}</span></h3>{results.vehicles.map(item => <ResultItem key={'v-'+item.id} item={item} onSelect={selectResult}/>)}</section>}
      </div>
    </div>}
  </>;
}
