-- =============================================================================
-- PeUndeAmFost · T18 + T20 — traseele călătoriilor și vederile pentru statistici
-- Rulare: Supabase → SQL Editor, după 03_tara_judet.sql. Idempotent.
--
-- Ordinea unui traseu: data_vizita, apoi ordine, apoi momentul adăugării
-- (locurile fără dată ajung la final). Aceeași ordine o folosește și API-ul.
-- Kilometrii sunt geodezici (ST_Length pe geography), nu în Web Mercator.
-- =============================================================================

set search_path = app, extensions, public;

-- -----------------------------------------------------------------------------
-- Traseul unei călătorii: LineString prin locații, în ordinea vizitei
-- (null dacă are mai puțin de 2 locații)
-- -----------------------------------------------------------------------------
create or replace function app.traseu_calatorie(p_calatorie_id bigint)
returns geometry
language sql
stable
set search_path = app, extensions, public
as $$
    select case when count(*) >= 2 then
                st_makeline(l.geom::geometry order by l.data_vizita nulls last, l.ordine nulls last, l.creat_la, l.id)
           end
      from app.locatii l
     where l.calatorie_id = p_calatorie_id;
$$;

-- -----------------------------------------------------------------------------
-- Câte locuri și câți km are fiecare călătorie
-- -----------------------------------------------------------------------------
create or replace view app.v_calatorii_km as
select c.id as calatorie_id,
       c.utilizator_id,
       (select count(*) from app.locatii l where l.calatorie_id = c.id)::int as nr_locuri,
       coalesce(round((st_length(app.traseu_calatorie(c.id)::geography) / 1000)::numeric, 1), 0) as km
  from app.calatorii c;

-- -----------------------------------------------------------------------------
-- Țări și județe vizitate (bază pentru statistici, insigne și colorarea hărții)
-- -----------------------------------------------------------------------------
create or replace view app.v_tari_vizitate as
select l.utilizator_id, l.tara_id, t.cod_iso3, t.nume_ro, t.continent,
       count(*)::int      as nr_locuri,
       min(l.data_vizita) as prima_vizita
  from app.locatii l
  join app.tari t on t.id = l.tara_id
 group by l.utilizator_id, l.tara_id, t.cod_iso3, t.nume_ro, t.continent;

create or replace view app.v_judete_vizitate as
select l.utilizator_id, l.judet_id, j.cod_iso, j.nume, j.regiune,
       count(*)::int      as nr_locuri,
       min(l.data_vizita) as prima_vizita
  from app.locatii l
  join app.judete j on j.id = l.judet_id
 group by l.utilizator_id, l.judet_id, j.cod_iso, j.nume, j.regiune;

-- vederile rulează cu drepturile apelantului (Flask = postgres); fără acces din Data API
do $$
begin
    if exists (select 1 from pg_roles where rolname = 'anon') then
        revoke all on app.v_calatorii_km, app.v_tari_vizitate, app.v_judete_vizitate from anon, authenticated;
    end if;
end $$;
alter view app.v_calatorii_km    set (security_invoker = true);
alter view app.v_tari_vizitate   set (security_invoker = true);
alter view app.v_judete_vizitate set (security_invoker = true);

-- Verificare: București → Cluj → Paris ≈ 1928 km
select round((st_length(st_makeline(array[
           st_setsrid(st_makepoint(26.1025, 44.4268), 4326),
           st_setsrid(st_makepoint(23.5899, 46.7712), 4326),
           st_setsrid(st_makepoint(2.3522, 48.8566), 4326)])::geography) / 1000)::numeric) as km_test;
