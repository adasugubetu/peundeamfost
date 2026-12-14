-- =============================================================================
-- PeUndeAmFost · T14 — determinarea automată a țării și județului
-- Rulare: Supabase → SQL Editor, după 02_import_teritorii.sql. Idempotent.
--
-- app.determina_tara_judet(geom) întoarce (tara_id, judet_id) pentru un punct:
--   1. punct-în-poligon (ST_Intersects) pe app.tari, folosind indexul GiST;
--   2. dacă punctul nu cade în niciun poligon (pin pe plajă, pe mare lângă țărm,
--      insulă mică lipsă din Natural Earth 1:10m), se ia cea mai apropiată țară
--      aflată la cel mult 25 km;
--   3. județul se caută doar pentru România, la fel, cu toleranță de 10 km.
-- Triggerele de mai jos completează automat tara_id / judet_id la INSERT și
-- la UPDATE OF geom pe app.locatii și app.obiective. Backend-ul NU trimite
-- aceste coloane: le calculează baza de date.
-- =============================================================================

set search_path = app, extensions, public;

create or replace function app.determina_tara_judet(
    p_geom   geography,
    out tara_id  smallint,
    out judet_id smallint
)
language plpgsql
stable
set search_path = app, extensions, public
as $$
declare
    g     geometry := p_geom::geometry;
    v_iso char(3);
begin
    if p_geom is null then
        return;
    end if;

    -- 1. țara care conține punctul (la suprapuneri, cel mai mic poligon câștigă)
    select t.id, t.cod_iso3 into tara_id, v_iso
      from app.tari t
     where st_intersects(t.geom, g)
     order by st_area(t.geom)
     limit 1;

    -- 2. fallback: cea mai apropiată țară, max 25 km (KNN pe index, apoi distanță reală)
    if tara_id is null then
        select c.id, c.cod_iso3 into tara_id, v_iso
          from (select t.id, t.cod_iso3, t.geom
                  from app.tari t
                 order by t.geom <-> g
                 limit 3) c
         where st_dwithin(c.geom::geography, p_geom, 25000)
         order by st_distance(c.geom::geography, p_geom)
         limit 1;
    end if;

    -- 3. județul, doar în România
    if v_iso = 'ROU' then
        select j.id into judet_id
          from app.judete j
         where st_intersects(j.geom, g)
         order by st_area(j.geom)
         limit 1;

        if judet_id is null then
            select c.id into judet_id
              from (select j.id, j.geom
                      from app.judete j
                     order by j.geom <-> g
                     limit 3) c
             where st_dwithin(c.geom::geography, p_geom, 10000)
             order by st_distance(c.geom::geography, p_geom)
             limit 1;
        end if;
    end if;
end $$;

comment on function app.determina_tara_judet(geography) is
    'T14: țara și județul (doar RO) unui punct; punct-în-poligon, cu fallback la cel mai apropiat poligon (25 km țară, 10 km județ).';

-- -----------------------------------------------------------------------------
-- Trigger comun pentru locatii și obiective
-- -----------------------------------------------------------------------------
create or replace function app.seteaza_tara_judet() returns trigger
language plpgsql
set search_path = app, extensions, public
as $$
begin
    select r.tara_id, r.judet_id
      into new.tara_id, new.judet_id
      from app.determina_tara_judet(new.geom) r;
    return new;
end $$;

drop trigger if exists trg_locatii_tara_judet on app.locatii;
create trigger trg_locatii_tara_judet
    before insert or update of geom on app.locatii
    for each row execute function app.seteaza_tara_judet();

drop trigger if exists trg_obiective_tara_judet on app.obiective;
create trigger trg_obiective_tara_judet
    before insert or update of geom on app.obiective
    for each row execute function app.seteaza_tara_judet();

-- -----------------------------------------------------------------------------
-- Completează rândurile existente (de ex. date introduse înainte de T14)
-- -----------------------------------------------------------------------------
update app.locatii l
   set (tara_id, judet_id) = (select r.tara_id, r.judet_id from app.determina_tara_judet(l.geom) r)
 where l.tara_id is null;

update app.obiective o
   set (tara_id, judet_id) = (select r.tara_id, r.judet_id from app.determina_tara_judet(o.geom) r)
 where o.tara_id is null;

-- Verificare rapidă (Cluj-Napoca, Paris, Marea Neagră lângă Constanța, mijlocul Atlanticului)
select v.nume as punct, t.cod_iso3 as tara, j.cod_iso as judet
  from (values ('Cluj-Napoca', 23.5899, 46.7712),
               ('Paris',        2.3522, 48.8566),
               ('Mamaia, pe apă', 28.66, 44.25),
               ('Atlantic',   -40.0,    30.0)) v(nume, lon, lat)
  cross join lateral app.determina_tara_judet(st_setsrid(st_makepoint(v.lon, v.lat), 4326)::geography) r
  left join app.tari   t on t.id = r.tara_id
  left join app.judete j on j.id = r.judet_id;
