# Frontend - Angular + Calcite + ArcGIS Maps SDK for JavaScript

Aplicatia web PeUndeAmFost (responsabil: Mihai Craciun).

Va contine: harta 2D (`arcgis-map`) cu straturile pin-uri, catalog, tari si judete, globul 3D
(`arcgis-scene`), time slider, import din poze (`exifr`), dashboard (Chart.js) si panoul de administrare.

## Cerinte

- Node.js `^22.22.3`, `^24.15.0` sau `>=26` (cerinta Angular 22)
- npm 11

## Rulare locala

```bash
cd frontend
npm install
npm start          # ng serve -> http://localhost:4200
```

Backend-ul Flask (vezi `../backend/README.md`) ruleaza pe `http://127.0.0.1:5000` (nu `localhost`: pe macOS, `localhost:5000` e prins de AirPlay Receiver și răspunde 403); CORS-ul lui
accepta implicit `http://localhost:4200`.

Alte comenzi:

```bash
npm run build      # build de productie in dist/peundeamfost/
npm test           # teste unitare (Vitest + jsdom)
```

## Structura

```
src/
  main.ts                 pornirea aplicatiei; importa calcite.ts
  calcite.ts              inregistrarea componentelor calcite-* folosite
  styles.scss             stiluri globale + tokenii Calcite
  environments/
    environment.ts              productie: apiUrl = /api
    environment.development.ts  ng serve: apiUrl = http://127.0.0.1:5000/api, folosesteMock = false
  app/
    app.ts, app.html      shell-ul aplicatiei: bara de navigare + router-outlet
    app.routes.ts         rutele; fiecare pagina se incarca lazy
    pages/<pagina>/       cate un folder pe pagina: harta, calatorii, catalog, dashboard,
                          prieteni, admin, harti-publice, autentificare, despre, pagina-negasita
```

## Conventii

- Componente standalone, aplicatie zoneless: starea care se schimba dupa apeluri async se tine in `signal()`.
- Componentele Calcite si ArcGIS sunt web components: componenta Angular care le foloseste are
  `schemas: [CUSTOM_ELEMENTS_SCHEMA]`, iar elementul se inregistreaza o singura data (`calcite.ts`).
- Doar componente `arcgis-*`, nu widget-uri (depreciate din ArcGIS 5.0).
- Secretele (cheia API ArcGIS) nu intra in git.
- `folosesteMock` din environment: serviciile intorc date de test pana cand endpoint-urile
  din backend sunt gata (vezi contractul API din documentatie, sectiunea 4.3).

## Feature Service (M2 – resurse GIS)

Stratul **Județe** se citește dintr-un *hosted feature layer* publicat în ArcGIS Online (contul `adasugubetu`):

- serviciu: `https://services8.arcgis.com/UHntbLzYIvSTPPHn/arcgis/rest/services/PeUndeAmFost_-_Judete_Romania/FeatureServer/0`
- date: `gis/date/feature_service/judete_romania.geojson` (42 de județe: `cod_iso`, `nume`, `regiune`; geoBoundaries ROU ADM1, simplificat)
- acces: privat (fără token răspunde `499 Token Required`); capabilitate doar `Query`. Credențiala „API key” din contul ArcGIS are acces doar la acest element (aplicație publică, fără privilegii de cont).

Cheia API stă doar în `src/environments/environment.local.ts` (ignorat de git), pornire cu `npm run start:local`. Fără cheie, harta folosește copia locală `public/date/judete.geojson` și fundalul OpenStreetMap.
