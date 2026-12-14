-- =============================================================================
-- PeUndeAmFost · T15 — din tabelele de import în app.obiective
-- Se rulează după încărcarea app.obiective_osm_import și app.repere_import
-- (gis/scripts/importa_catalog.py face toți pașii). Idempotent.
--
--   1. elementele OSM primesc o categorie după etichete (vezi CASE mai jos);
--      cele fără categorie sau fără nume sunt ignorate;
--   2. dubluri (același obiectiv mapat ca nod și ca poligon) se elimină:
--      același nume la ~500 m → rămâne cel cu wikidata / poligonul;
--   3. upsert după (osm_tip, osm_id); obiectivele dezactivate de admin rămân dezactivate;
--   4. reperele internaționale (sursa 'manual') se actualizează după nume.
-- Țara și județul le completează triggerul din 03_tara_judet.sql.
-- =============================================================================

set search_path = app, extensions, public;

-- ---------------------------------------------------------------- 1 + 2. OSM
create temporary table catalog_osm on commit drop as
with clasificat as (
    select left(i.tip, 1)                                   as osm_tip,
           i.osm_id,
           left(coalesce(nullif(i.name_ro, ''), i.name), 150) as nume,
           st_setsrid(st_makepoint(i.lon, i.lat), 4326)      as pt,
           i.wikidata,
           case
               when i.place in ('city', 'town')                                      then 'oras'
               when i."natural" = 'peak'                                             then 'varf'
               when i.historic in ('castle', 'fort', 'citadel', 'fortress')
                 or coalesce(i.castle_type, '') <> ''                                then 'castel'
               when i.tourism = 'museum'                                             then 'muzeu'
               when i.amenity = 'place_of_worship' or i.historic in ('monastery', 'church') then 'religios'
               when i."natural" = 'beach'                                            then 'plaja'
               when i."natural" in ('waterfall', 'cave_entrance')
                 or i.tourism = 'viewpoint'
                 or i.boundary = 'national_park'
                 or i.leisure = 'nature_reserve'                                     then 'natura'
               when i.historic in ('monument', 'memorial', 'ruins', 'archaeological_site', 'city_gate')
                                                                                     then 'monument'
               when i.tourism = 'attraction'                                         then 'altele'
           end::app.categorie_loc                           as categorie
      from app.obiective_osm_import i
     where coalesce(i.name, '') <> ''
       and i.lat is not null and i.lon is not null
)
select distinct on (lower(nume), st_snaptogrid(pt, 0.005))
       osm_tip, osm_id, nume, categorie, pt
  from clasificat
 where categorie is not null
 order by lower(nume), st_snaptogrid(pt, 0.005),
          (wikidata is not null and wikidata <> '') desc,
          (osm_tip = 'r') desc, (osm_tip = 'w') desc, osm_id;

-- ---------------------------------------------------------------- 3. upsert OSM
insert into app.obiective (sursa, osm_tip, osm_id, nume, categorie, geom)
select 'osm', osm_tip, osm_id, nume, categorie, pt::geography
  from catalog_osm
on conflict (osm_tip, osm_id) do update set
    nume      = excluded.nume,
    categorie = excluded.categorie,
    geom      = excluded.geom
where (app.obiective.nume, app.obiective.categorie, app.obiective.geom::geometry)
      is distinct from (excluded.nume, excluded.categorie, excluded.geom::geometry);

-- ---------------------------------------------------------------- 4. repere manuale
update app.obiective o
   set categorie = r.categorie::app.categorie_loc,
       geom      = st_setsrid(st_makepoint(r.lon, r.lat), 4326)::geography
  from app.repere_import r
 where o.sursa = 'manual' and o.nume = r.nume
   and (o.categorie::text, st_x(o.geom::geometry), st_y(o.geom::geometry)) is distinct from (r.categorie, r.lon, r.lat);

insert into app.obiective (sursa, nume, categorie, geom)
select 'manual', r.nume, r.categorie::app.categorie_loc,
       st_setsrid(st_makepoint(r.lon, r.lat), 4326)::geography
  from app.repere_import r
 where not exists (select 1 from app.obiective o where o.sursa = 'manual' and o.nume = r.nume);

-- ---------------------------------------------------------------- verificare
do $$
declare n_osm int; n_man int; n_fara_tara int;
begin
    select count(*) filter (where sursa = 'osm'), count(*) filter (where sursa = 'manual'),
           count(*) filter (where tara_id is null)
      into n_osm, n_man, n_fara_tara
      from app.obiective;
    raise notice 'OK: % obiective OSM, % repere manuale, % fără țară', n_osm, n_man, n_fara_tara;
end $$;

select categorie::text, count(*) as obiective,
       count(*) filter (where sursa = 'osm') as osm, count(*) filter (where sursa = 'manual') as manual
  from app.obiective group by 1 order by 2 desc;

drop table if exists app.obiective_osm_import;
drop table if exists app.repere_import;
