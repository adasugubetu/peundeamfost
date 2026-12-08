-- =============================================================================
-- PeUndeAmFost · T7 — din tabelele de import în app.tari / app.judete
-- Se rulează după încărcarea app.tari_import și app.judete_import
-- (gis/scripts/importa_teritorii.py face ambii pași; alternativ ogr2ogr, vezi db/README.md).
-- Idempotent: upsert după cod.
-- =============================================================================

set search_path = app, extensions, public;

-- Țări: entitățile cu același cod (ex. Baikonur → KAZ, Clipperton → FRA) se unesc.
insert into app.tari (cod_iso3, cod_iso2, nume_en, nume_ro, continent, geom)
select cod_iso3,
       max(cod_iso2),
       (array_agg(nume_en   order by (adm0_a3 = cod_iso3) desc))[1],
       (array_agg(nume_ro   order by (adm0_a3 = cod_iso3) desc))[1],
       (array_agg(continent order by (adm0_a3 = cod_iso3) desc))[1],
       st_multi(st_collectionextract(st_makevalid(st_union(st_makevalid(geom))), 3))
from app.tari_import
group by cod_iso3
on conflict (cod_iso3) do update set
    cod_iso2  = excluded.cod_iso2,
    nume_en   = excluded.nume_en,
    nume_ro   = excluded.nume_ro,
    continent = excluded.continent,
    geom      = excluded.geom;

insert into app.judete (cod_iso, nume, regiune, geom)
select cod_iso, nume, regiune,
       st_multi(st_collectionextract(st_makevalid(geom), 3))
from app.judete_import
on conflict (cod_iso) do update set
    nume    = excluded.nume,
    regiune = excluded.regiune,
    geom    = excluded.geom;

-- Verificări
do $$
declare n_jud int; n_inv int; n_reg int; ro_ok boolean;
begin
    select count(*), count(*) filter (where not st_isvalid(geom)), count(distinct regiune)
      into n_jud, n_inv, n_reg from app.judete;
    if n_jud <> 42 then raise exception 'Aștept 42 de județe, am %', n_jud; end if;
    if n_inv > 0   then raise exception '% județe au geometrie invalidă', n_inv; end if;
    if n_reg <> 8  then raise exception 'Aștept 8 regiuni de dezvoltare, am %', n_reg; end if;
    select exists (select 1 from app.tari where cod_iso3 = 'ROU') into ro_ok;
    if not ro_ok then raise exception 'România (ROU) lipsește din app.tari'; end if;
    if exists (select 1 from app.tari where not st_isvalid(geom)) then
        raise exception 'Există țări cu geometrie invalidă';
    end if;
    raise notice 'OK: % țări, % județe, % regiuni', (select count(*) from app.tari), n_jud, n_reg;
end $$;

drop table if exists app.tari_import;
drop table if exists app.judete_import;
