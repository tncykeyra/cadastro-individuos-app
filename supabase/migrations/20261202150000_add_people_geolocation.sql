-- Coordenadas geográficas para exibição no mapa de proximidade.
-- Endereços são geocodificados individualmente após ação explícita do operador.
alter table public.people
  add column if not exists geo_latitude double precision,
  add column if not exists geo_longitude double precision,
  add column if not exists geo_geocoded_at timestamptz;

alter table public.people
  add constraint people_geo_coordinates_valid
  check (
    (geo_latitude is null and geo_longitude is null)
    or
    (geo_latitude is not null and geo_longitude is not null and geo_latitude between -90 and 90 and geo_longitude between -180 and 180)
  );
