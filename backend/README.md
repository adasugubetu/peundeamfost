# Backend – Python Flask + PostgreSQL/PostGIS (Supabase)

API-ul REST al aplicației PeUndeAmFost (responsabil: Adriana Șugubețu).

## Pornire

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate      macOS / Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env                  # completează DATABASE_URL și JWT_SECRET
flask --app wsgi run --debug          # http://localhost:5000/api/sanatate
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
  blueprints/      sanatate + câte unul pe domeniu (auth, locatii, calatorii, obiective, statistici,
                   insigne, recomandari, geocodare, prieteni, harti, raportari, admin); goale în M1
tests/             pytest
wsgi.py            punct de intrare (flask / gunicorn)
```

Pentru o eroare, din orice rută: `raise ApiError("VALIDARE", "Date invalide", 400, {"rating": "între 1 și 5"})`.

## Teste

```bash
pytest -q                                                    # fără BD
TEST_DATABASE_URL=postgresql://... pytest -q                 # + /api/sanatate, pe o bază de test
```
