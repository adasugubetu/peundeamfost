# PeUndeAmFost – jurnalul tău de călătorie, pe hartă

Proiect pentru disciplina **Ingineria Sistemelor Informatice (ISI)** – Facultatea de Automatică și Calculatoare, UNSTPB, 2025–2026.

PeUndeAmFost este o aplicație web GIS în care utilizatorul își marchează locurile vizitate ca pin-uri, bifează obiective turistice dintr-un catalog („Am fost” / „Vreau să merg”) și își vede pe hartă traseele, statisticile și recomandările de obiective din apropiere. Țările vizitate se colorează automat, iar județele României sunt disponibile ca strat opțional.

## Echipa „Doi pe Hartă”

| Nume | Grupa | Responsabilități |
| --- | --- | --- |
| Adriana Șugubețu | 345C4 | Date GIS, bază de date PostgreSQL/PostGIS, backend Flask |
| Mihai Crăciun | 341C5 | Frontend Angular + ArcGIS, dashboard, import EXIF |

Coordonator: Maria-Teodora Popescu

## Funcționalități principale

- Pin-uri pentru locurile vizitate, cu categorie, notă și rating (adăugare prin click, căutare sau import din coordonatele GPS ale pozelor)
- Catalog de obiective turistice cu clustering, filtre pe categorii și listă de dorințe
- Determinarea automată a țării și județului fiecărui loc (punct-în-poligon în PostGIS)
- Călătorii cu traseu, kilometri parcurși și redare în timp (time slider)
- Glob 3D, dashboard cu statistici și insigne, recomandări spațiale
- Prieteni și vizibilitate privată / prieteni / publică; rol de administrator cu moderare și heatmap global

## Tehnologii

| Nivel | Tehnologie |
| --- | --- |
| Frontend | Angular (TypeScript), ArcGIS Maps SDK for JavaScript (`@arcgis/core`), Chart.js, exifr |
| Backend | Python, Flask, PyJWT, bcrypt, psycopg2 |
| Bază de date | PostgreSQL + PostGIS (Supabase) |
| Date GIS | Natural Earth (țări, județe), OpenStreetMap (catalogul de obiective) |

## Structura repository-ului

```
frontend/        aplicația Angular + ArcGIS
backend/         API-ul REST în Flask
docs/diagrame/   sursele PlantUML (.puml) și imaginile diagramelor
```

## Link-uri

- Documentație (Docmost): https://ip.dataecho.ro/s/peundeamfost
- Board Trello: https://trello.com/b/VeNXR0ia/peundeamfost-proiect-isi
- Aplicația (demo final): se completează după publicare

## Rulare locală

Cerințe: Python 3.12, Node.js 20+, un proiect Supabase (PostgreSQL ≥ 15).

1. **Baza de date** — pașii din [`db/README.md`](db/README.md): `00_setup_supabase.sql`, `01_schema.sql`, apoi importul țărilor și județelor.
2. **Backend** — pașii din [`backend/README.md`](backend/README.md); verificare: `http://localhost:5000/api/sanatate`.
3. **Frontend** — pașii din [`frontend/README.md`](frontend/README.md).
