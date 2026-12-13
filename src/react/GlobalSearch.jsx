import React, { useEffect, useRef, useState } from 'react';
import { getCachedRecordPages, getPendingMutations } from '../offline.js';
import './global-search.css';

const PEOPLE_FIELDS = ['full_name','alias','cpf_digits','rg','registration','address_primary','address_secondary','notes','occurrence_notes','occurrence_reference'];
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

function ResultItem({ item, onSelect }) {
  const person = item.kind === 'person';
  const title = person ? (item.full_name || 'Indivíduo sem nome') : (item.plate || 'Veículo sem placa');
  const detail = person
    ? [item.alias && 'Apelido: ' + item.alias, item.cpf_digits && 'CPF: ' + item.cpf_digits, item.rg && 'RG: ' + item.rg, item.address_primary].filter(Boolean).slice(0, 2).join(' · ')
    : [item.make, item.model, item.color].filter(Boolean).join(' · ');
  return <button type="button" className="global-search-result" onClick={() => onSelect(item)}>
    <span className="global-search-result-photo" aria-hidden="true"><span className="global-search-result-photo-fallback">{person ? '♙' : '▱'}</span>{item.photo_url && <img src={item.photo_url} alt="" loading="lazy" decoding="async" onError={event => { event.currentTarget.style.display = 'none'; }} />}</span>
    <span className="global-search-result-copy"><strong>{title}</strong><small>{detail || (person ? 'Cadastro de indivíduo' : 'Cadastro de veículo')}</small></span>
    <span className="global-search-result-type">{person ? 'Indivíduo' : 'Veículo'}</span>
  </button>;
}

export default function GlobalSearch({ client, cityId, userId, visible, onOpenPerson, onOpenVehicle, onLoadPhotos, onAddPerson, onAddVehicle }) {
  const [open, setOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState({ people: [], vehicles: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);
  const requestRef = useRef(0);
  const term = query.trim();
  const hasResults = results.people.length + results.vehicles.length > 0;

  useEffect(() => {
    if (!visible) { setOpen(false); setQuery(''); setResults({ people: [], vehicles: [] }); }
  }, [visible, cityId]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => { window.clearTimeout(timer); document.removeEventListener('keydown', onKey); };
  }, [open]);

  useEffect(() => {
    if (!open || !visible || !cityId || term.length < 2) {
      setResults({ people: [], vehicles: [] });
      setLoading(false);
      setError('');
      return undefined;
    }
    const requestId = ++requestRef.current;
    const timer = window.setTimeout(async () => {
      setLoading(true); setError('');
      const normalized = fold(term);
      const numericTerm = digits(term);
      try {
        let people = [], vehicles = [];
        if (navigator.onLine && client) {
          const pattern = '%' + safePattern(term) + '%';
          const personFilters = ['full_name','alias','rg','registration','address_primary','address_secondary','notes','occurrence_notes','occurrence_reference'].map(field => field + '.ilike.' + pattern);
          if (numericTerm.length >= 2) personFilters.push('cpf_digits.ilike.%' + numericTerm + '%');
          else personFilters.push('cpf_digits.ilike.' + pattern);
          const vehicleFilters = ['plate','make','model','color','notes'].map(field => field + '.ilike.' + pattern);
          const [personResponse, vehicleResponse] = await Promise.all([
            client.from('people').select('id,full_name,alias,cpf_digits,rg,registration,address_primary,address_secondary,additional_addresses,notes,occurrence_notes,occurrence_reference,photo_path').eq('city_id', cityId).is('archived_at', null).or(personFilters.join(',')).limit(12),
            client.from('vehicles').select('id,plate,make,model,color,notes,photo_path').eq('city_id', cityId).is('archived_at', null).or(vehicleFilters.join(',')).limit(12)
          ]);
          if (personResponse.error) throw personResponse.error;
          if (vehicleResponse.error) throw vehicleResponse.error;
          people = (personResponse.data || []).map(record => ({ ...record, kind: 'person' }));
          vehicles = (vehicleResponse.data || []).map(record => ({ ...record, kind: 'vehicle' }));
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
            return [...byId.values()].filter(record => (!record.city_id || String(record.city_id) === String(cityId)) && !record.archived_at && matchesRecord(record, fields, normalized, numericTerm)).slice(0, 12).map(record => ({ ...record, kind }));
          };
          people = collect(cachedPeople, pendingPeople, PEOPLE_FIELDS.concat('additional_addresses'), 'person');
          vehicles = collect(cachedVehicles, pendingVehicles, VEHICLE_FIELDS, 'vehicle');
        }
        if (requestId === requestRef.current) {
          setResults({ people, vehicles });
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
    }, 280);
    return () => window.clearTimeout(timer);
  }, [open, visible, cityId, userId, client, term]);

  const selectResult = item => {
    setOpen(false);
    setQuery('');
    setResults({ people: [], vehicles: [] });
    if (item.kind === 'person') onOpenPerson?.(item.id);
    else onOpenVehicle?.(item.id);
  };

  if (!visible || !cityId || !userId) return null;
  return <>
    <div className="global-search-actions" aria-label="Ações rápidas">
      {(onAddPerson || onAddVehicle) && <div className="global-search-add-wrap">
        <button type="button" className="global-search-add-fab" aria-label="Adicionar cadastro" title="Adicionar indivíduo ou veículo" aria-expanded={addMenuOpen} onClick={() => setAddMenuOpen(value => !value)}>＋</button>
        {addMenuOpen && <div className="global-search-add-menu" role="menu" aria-label="Tipo de cadastro">
          {onAddPerson && <button type="button" role="menuitem" onClick={() => { setAddMenuOpen(false); onAddPerson(); }}>Adicionar indivíduo</button>}
          {onAddVehicle && <button type="button" role="menuitem" onClick={() => { setAddMenuOpen(false); onAddVehicle(); }}>Adicionar veículo</button>}
        </div>}
      </div>}
      <button type="button" className="global-search-fab" aria-label="Abrir pesquisa global" title="Pesquisa global" onClick={() => setOpen(value => !value)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></svg>
      </button>
    </div>
    {open && <div className="global-search-panel" role="dialog" aria-modal="false" aria-label="Pesquisa global">
      <div className="global-search-heading"><div><strong>Pesquisa global</strong><small>Somente registros da cidade vinculada</small></div><button type="button" className="global-search-close" aria-label="Fechar pesquisa" onClick={() => setOpen(false)}>×</button></div>
      <label className="global-search-input-wrap"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></svg><input ref={inputRef} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Nome, CPF, RG, endereço, placa..." autoComplete="off" /><button type="button" aria-label="Limpar pesquisa" onClick={() => { setQuery(''); inputRef.current?.focus(); }}>×</button></label>
      <div className="global-search-hint">Pesquise indivíduos, apelidos, anotações e veículos.</div>
      <div className="global-search-results" aria-live="polite">
        {term.length < 2 && <p className="global-search-empty">Digite pelo menos 2 caracteres para pesquisar.</p>}
        {loading && <p className="global-search-empty">Pesquisando nos cadastros da cidade…</p>}
        {error && <p className="global-search-error">{error}</p>}
        {!loading && !error && term.length >= 2 && !hasResults && <p className="global-search-empty">Nenhum resultado encontrado nesta cidade.</p>}
        {results.people.length > 0 && <section><h3>Indivíduos <span>{results.people.length}</span></h3>{results.people.map(item => <ResultItem key={'p-'+item.id} item={item} onSelect={selectResult}/>)}</section>}
        {results.vehicles.length > 0 && <section><h3>Veículos <span>{results.vehicles.length}</span></h3>{results.vehicles.map(item => <ResultItem key={'v-'+item.id} item={item} onSelect={selectResult}/>)}</section>}
      </div>
    </div>}
  </>;
}
