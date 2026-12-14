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
TEST_DATABASE_URL=postgresql://... pytest -q                 # + auth și T14, pe o bază de test (schema + teritorii + 03)
```
