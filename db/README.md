# Baza de date – PostgreSQL + PostGIS (Supabase)

| Fișier | Task | Ce face |
| --- | --- | --- |
| `00_setup_supabase.sql` | T4 | verifică PostgreSQL ≥ 15, extensiile `postgis` și `citext`, schema `app` fără acces pentru `anon` / `authenticated` |
| `01_schema.sql` | T5 | cele 11 tabele, ENUM `categorie_loc`, CHECK / UNIQUE / FK cu ON DELETE, indecși GiST, RLS activ fără politici |
| `02_import_teritorii.sql` | T7 | din tabelele de import în `app.tari` / `app.judete` (ST_MakeValid, ST_Multi), verificarea celor 42 de județe |
| `04_import_catalog.sql` | T15 | din tabelele de import în `app.obiective`: categorie după etichetele OSM, fără dubluri, upsert; rulat de `gis/scripts/importa_catalog.py` |
| `05_calatorii_statistici.sql` | T18, T20 | `app.traseu_calatorie(id)` și vederile `v_calatorii_km`, `v_tari_vizitate`, `v_judete_vizitate` |
| `03_tara_judet.sql` | T14 | funcția `app.determina_tara_judet` + triggerele care completează `tara_id` / `judet_id` pe `locatii` și `obiective` |

Toate scripturile sunt idempotente (se pot rula din nou).

## 1. Proiectul Supabase (T4)

1. [supabase.com/dashboard](https://supabase.com/dashboard) → **New project**, regiunea *Central EU (Frankfurt)*; notează parola bazei de date.
2. **SQL Editor** → rulează `00_setup_supabase.sql`. Ultimul `select` arată versiunile PostgreSQL / PostGIS / citext.
3. **Project Settings → Data API**: schema `app` **nu** se adaugă la *Exposed schemas*. Folosim Supabase doar ca PostgreSQL găzduit, fără Supabase Auth și fără Data API.
4. **Connect** → *Connection string* → **Transaction pooler** → copiază URI-ul în `backend/.env` (`DATABASE_URL`).

## 2. Schema (T5)

SQL Editor → rulează `01_schema.sql`. Verificare:
```sql
select table_name from information_schema.tables where table_schema = 'app' order by 1;  -- 11 rânduri
```

## 3. Țări și județe (T6 + T7)

Din rădăcina repo-ului, cu venv-ul backend-ului activ:
```bash
pip install -r gis/requirements.txt
python gis/scripts/pregateste_fisiere.py    # opțional: fișierele sunt deja în gis/date/
python gis/scripts/importa_teritorii.py     # ~1 min pe Supabase → „OK: 252 țări, 42 județe, 8 regiuni”
```

| Fișier (în `gis/date/`) | Sursă | Licență | Proprietăți |
| --- | --- | --- | --- |
| `tari.geojson` | Natural Earth Admin 0 – Countries 1:10m | domeniu public | `cod_iso3` (ISO_A3_EH, altfel ADM0_A3), `cod_iso2` (ISO_A2_EH), `nume_en`, `nume_ro` (ISO 3166 prin pycountry + corecturi), `continent` |
| `judete_ro.geojson` | geoBoundaries ROU ADM1 (World Bank, 2017) | CC BY 4.0 | `cod_iso` (RO-CJ), `nume` cu diacritice, `regiune` (cele 8 regiuni de dezvoltare) |

Entitățile Natural Earth cu același cod se unesc la import (Baikonur → Kazahstan, Clipperton → Franța etc.), deci rezultă 252 de țări din 258 de entități. Cele 14 teritorii fără cod ISO (Kosovo, Somaliland…) primesc codul ADM0_A3.

**Alternativa cu ogr2ogr (GDAL)**, echivalentă cu pasul 1 din `importa_teritorii.py`:
```bash
ogr2ogr -f PostgreSQL PG:"$DATABASE_URL" gis/date/tari.geojson      -nln app.tari_import   -nlt PROMOTE_TO_MULTI -lco GEOMETRY_NAME=geom -overwrite
ogr2ogr -f PostgreSQL PG:"$DATABASE_URL" gis/date/judete_ro.geojson -nln app.judete_import -nlt PROMOTE_TO_MULTI -lco GEOMETRY_NAME=geom -overwrite
psql "$DATABASE_URL" -f db/02_import_teritorii.sql
```

## 4. Țara și județul automat (T14)

SQL Editor → rulează `03_tara_judet.sql` (după importul teritoriilor). La final afișează un test: Cluj-Napoca → ROU / RO-CJ, Paris → FRA, un punct pe mare lângă Mamaia → ROU / RO-CT, Atlantic → nimic.

- Punct-în-poligon cu `ST_Intersects` pe indexul GiST; la poligoane suprapuse câștigă cel mai mic (Vatican, nu Italia).
- Dacă punctul nu cade în niciun poligon (plajă, țărm, insulă mică), se ia cel mai apropiat poligon la cel mult **25 km** (țară) / **10 km** (județ).
- Județul se caută doar când țara e România.
- Triggerele rulează la `INSERT` și la `UPDATE OF geom`, deci backend-ul nu trimite niciodată `tara_id` / `judet_id`.

## 5. Trasee și statistici (T18, T20)

SQL Editor → rulează `05_calatorii_statistici.sql`. Ultimul `select` trebuie să dea ~1928 km (București → Cluj → Paris).

## 6. Catalogul de obiective (T15)

După `03_tara_judet.sql` (triggerul pune țara și județul fiecărui obiectiv):
```bash
python gis/scripts/importa_catalog.py              # Overpass → România, ~1–3 min
python gis/scripts/importa_catalog.py --din-cache  # refolosește gis/surse/catalog_osm_ro.tsv
python gis/scripts/importa_catalog.py --doar-repere
```

| Sursă | Ce intră | Categorie |
| --- | --- | --- |
| OSM (Overpass, ODbL) | `place=city/town` | `oras` |
| | `natural=peak` cu `ele` ≥ 1800 m | `varf` |
| | `historic=castle/fort/citadel/fortress`, `castle_type` | `castel` |
| | `tourism=museum` | `muzeu` |
| | `amenity=place_of_worship` cu Wikidata, `historic=monastery/church` | `religios` |
| | `natural=beach` | `plaja` |
| | `natural=waterfall/cave_entrance`, `tourism=viewpoint`, `boundary=national_park`, `leisure=nature_reserve` cu Wikidata | `natura` |
| | `historic=monument/ruins/archaeological_site/city_gate`, `memorial` cu Wikidata | `monument` |
| | `tourism=attraction` (restul) | `altele` |
| `gis/date/repere_internationale.csv` | 110 repere din afara României | din fișier |

Toate trebuie să aibă `name` (se preferă `name:ro`). Același nume la ~500 m distanță e considerat dublură: rămâne varianta cu Wikidata, apoi poligonul. Reimportul actualizează numele, categoria și poziția, dar nu reactivează obiectivele dezactivate de admin.
