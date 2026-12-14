# Backend – Python Flask + PostgreSQL/PostGIS (Supabase)

API-ul REST al aplicației PeUndeAmFost (responsabil: Adriana Șugubețu).

## Pornire

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate      macOS / Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env                  # completează DATABASE_URL și JWT_SECRET
flask --app wsgi run --debug          # http://127.0.0.1:5000/api/sanatate
```

Răspuns așteptat după ce baza e pregătită ([`db/README.md`](../db/README.md)):
```json
{"stare": "ok", "bd": {"postgres": "17.x", "postgis": "3.x", "tari": 252, "judete": 42}}
```

## Structură (T8)

```
app/
  __init__.py      create_app(): config, CORS, handler de erori, pool BD, înregistrarea Blueprint-urilor
  config.py        setări din .env
  db.py            psycopg_pool (prepare_threshold=None pentru pooler-ul Supabase), tranzactie(), interogare()
  erori.py         ApiError + format uniform {"eroare": {"cod", "mesaj", "campuri"}}
  securitate.py    bcrypt, JWT, decoratorii @autentificat / @doar_admin / @autentificat_optional (T12, T13)
  extensii.py      Flask-Limiter (10 cereri/min pe login, înregistrare, schimbare parolă)
  blueprints/      sanatate + câte unul pe domeniu (auth, locatii, calatorii, obiective, statistici,
                   insigne, recomandari, geocodare, prieteni, harti, raportari, admin); goale în M1
tests/             pytest
wsgi.py            punct de intrare (flask / gunicorn)
```

Pentru o eroare, din orice rută: `raise ApiError("VALIDARE", "Date invalide", 400, {"rating": "între 1 și 5"})`.

## Autentificare (T12, T13)

| Metodă | Rută | Corp | Răspuns |
| --- | --- | --- | --- |
| POST | `/api/auth/inregistrare` | `{email, nume_afisat, parola}` | 201 `{token, utilizator}` · 409 `EMAIL_EXISTENT` |
| POST | `/api/auth/autentificare` | `{email, parola}` | 200 `{token, utilizator}` · 401 `CREDENTIALE_INVALIDE` · 403 `CONT_BLOCAT` |
| GET | `/api/auth/profil` | – | 200 `{utilizator}` |
| PATCH | `/api/auth/profil` | `{nume_afisat?, vizibilitate_harta?}` | 200 `{utilizator}` |
| POST | `/api/auth/schimba-parola` | `{parola_curenta, parola_noua}` | 200 `{token}` (celelalte sesiuni se închid) |
| POST | `/api/auth/deconectare-toate` | – | 204 |

- Rutele protejate cer antetul `Authorization: Bearer <token>`; fără el: 401 `NEAUTENTIFICAT`, token expirat: 401 `TOKEN_EXPIRAT`, token revocat sau invalid: 401 `TOKEN_INVALID`.
- JWT HS256 cu `sub` (id), `rol`, `ver` (= `versiune_token`), valabil `JWT_ORE_VALABILITATE` ore (implicit 8). Frontend-ul poate citi `rol` din token pentru meniu, dar serverul verifică rolul și blocarea în BD la fiecare cerere.
- Parolă: 8 caractere – 72 de octeți (limita bcrypt), cost 12. Conturile noi au rolul `user`; un admin se face din SQL: `update app.utilizatori set rol = 'admin' where email = '...';`

## Locații / pin-uri (T16)

Toate cer token; fiecare utilizator vede și modifică doar locațiile lui (altfel 404).

| Metodă | Rută | Ce face |
| --- | --- | --- |
| GET | `/api/locatii?calatorie_id=&categorie=&tara=ROU` | `{locatii: [...]}` cu `lon`, `lat`, `tara`, `tara_cod`, `judet`, `judet_cod` |
| GET | `/api/locatii/geojson` (aceleași filtre) | `FeatureCollection` (`application/geo+json`), direct pentru `GeoJSONLayer` în ArcGIS |
| GET | `/api/locatii/vizitate` | `{tari: [{cod_iso3, nume_ro, nr_locuri}], judete: [{cod_iso, nume, regiune, nr_locuri}]}` pentru colorarea straturilor |
| GET | `/api/locatii/<id>` | `{locatie}` |
| POST | `/api/locatii` | `{nume, categorie, lon, lat, sursa, nota?, rating?, data_vizita?, calatorie_id?, ordine?}` → 201 |
| POST | `/api/locatii` | `{sursa: "catalog", obiectiv_id, rating?, ...}` → 201: „Am fost”; nume / categorie / poziție vin din catalog, obiectivul iese din „Vreau să merg”; a doua oară → 409 |
| PATCH | `/api/locatii/<id>` | orice câmp de mai sus (`lon` + `lat` împreună); `null` șterge `nota` / `rating` / `data_vizita` |
| DELETE | `/api/locatii/<id>` | 204 |

`categorie`: `oras, natura, varf, castel, monument, muzeu, religios, plaja, restaurant, cazare, altele` · `sursa`: `click, cautare, foto, catalog` · `rating` 1–5 · `data_vizita` `YYYY-MM-DD`, nu în viitor. Țara și județul nu se trimit: le calculează triggerul din T14.

## Catalog și „Vreau să merg” (T17)

Catalogul e public; cu token, fiecare obiectiv are `stare`: `vizitat`, `dorit` sau `null`.

| Metodă | Rută | Ce face |
| --- | --- | --- |
| GET | `/api/obiective` | `{obiective, total, trunchiat}` |
| GET | `/api/obiective/geojson` | `FeatureCollection` pentru stratul cu clustering |
| GET | `/api/obiective/categorii` | numărul de obiective pe categorii (pentru filtre) |
| GET | `/api/obiective/<id>` | detalii + `nr_vizitatori` |
| GET | `/api/obiective/dorinte` | lista „Vreau să merg” (token) |
| PUT / DELETE | `/api/obiective/<id>/dorinta` | adaugă (201, sau 200 dacă era deja; 409 dacă e vizitat) / scoate (204) |

Filtre: `bbox=minLon,minLat,maxLon,maxLat` (extentul hărții), `categorie=castel,muzeu`, `q=` (merge fără diacritice: `peles` → Peleș), `tara=ROU`, `judet=RO-CJ`, `stare=vizitat|dorit|nevizitat` (token), `limit` (implicit 2000, max 5000; `trunchiat: true` dacă au fost mai multe). „Am fost” = `POST /api/locatii` cu `{sursa: "catalog", obiectiv_id}`.

## Călătorii (T18)

| Metodă | Rută | Ce face |
| --- | --- | --- |
| GET / POST | `/api/calatorii` | listă cu `nr_locuri` și `km` / creare `{titlu, descriere?, data_inceput?, data_sfarsit?}` |
| GET / PATCH / DELETE | `/api/calatorii/<id>` | detalii + `locatii` în ordinea traseului / editare / ștergere (locațiile rămân) |
| GET | `/api/calatorii/<id>/traseu` | `Feature` `LineString` (arce de cerc mare, segmentat la 50 km), `properties.km`, `segmente_km` |
| PUT | `/api/calatorii/<id>/ordine` | `{locatii: [id, ...]}`: ordinea manuală (contează între locurile din aceeași zi) |

Locurile intră în călătorie prin `calatorie_id` la `POST` / `PATCH /api/locatii`. Ordinea: `data_vizita`, apoi `ordine`, apoi momentul adăugării. Kilometrii sunt geodezici (`ST_Length` pe `geography`).

## Statistici (T20)

`GET /api/statistici` → `sumar` (locuri, țări, continente, județe și procent din 42, călătorii, km, obiective vizitate, dorințe), `categorii`, `ani`, `continente`, `tari`, `regiuni` (cu `completa` pentru insigne), top 5 `calatorii` după km.

## Administrare catalog (T19, rol admin)

| Metodă | Rută | Ce face |
| --- | --- | --- |
| GET | `/api/admin/obiective?activ=&sursa=&categorie=&q=&limit=&offset=` | inclusiv cele dezactivate, cu `nr_vizite` |
| POST | `/api/admin/obiective` | `{nume, categorie, lon, lat, descriere?}` → obiectiv `manual` |
| PATCH | `/api/admin/obiective/<id>` | orice câmp, inclusiv `activ` |
| DELETE | `/api/admin/obiective/<id>` | dezactivare (locațiile „Am fost” rămân) |

Într-un blueprint:
```python
from ..securitate import autentificat, doar_admin, utilizator_curent

@bp.get("/")
@autentificat
def lista():
    uid = utilizator_curent()["id"]
```

## Teste

```bash
pytest -q                                                    # fără BD
TEST_DATABASE_URL=postgresql://... pytest -q                 # + toate rutele, pe o bază de test (00–03 + 05 aplicate, teritorii importate)
```
