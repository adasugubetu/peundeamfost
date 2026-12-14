import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { distantaKm } from './geo';
import { Jurnal, ordineTraseu } from './jurnal';
import { Loc } from './modele';

describe('Jurnal', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideRouter([])] }),
  );

  it('numara judetele si tarile vizitate o singura data', () => {
    const jurnal = TestBed.inject(Jurnal);
    jurnal.locuri.set([
      {
        id: 1,
        nume: 'A',
        categorie: 'oras',
        nota: null,
        rating: null,
        data_vizita: null,
        calatorie_id: null,
        ordine: null,
        tara_cod: 'ROU',
        tara: 'România',
        judet_cod: 'RO-BV',
        judet: 'Brașov',
        lon: 25,
        lat: 45,
      },
      {
        id: 2,
        nume: 'B',
        categorie: 'oras',
        nota: null,
        rating: null,
        data_vizita: null,
        calatorie_id: null,
        ordine: null,
        tara_cod: 'ROU',
        tara: 'România',
        judet_cod: 'RO-BV',
        judet: 'Brașov',
        lon: 25.1,
        lat: 45,
      },
      {
        id: 3,
        nume: 'C',
        categorie: 'oras',
        nota: null,
        rating: null,
        data_vizita: null,
        calatorie_id: null,
        ordine: null,
        tara_cod: 'HUN',
        tara: 'Ungaria',
        judet_cod: null,
        judet: null,
        lon: 19,
        lat: 47,
      },
    ]);
    expect(jurnal.statistici()).toMatchObject({ judete: 1, tari: 2, locuri: 3 });
  });

  it('ordoneaza opririle ca backend-ul: data, ordinea manuala, apoi id', () => {
    const l = (id: number, data_vizita: string | null, ordine: number | null) =>
      ({ id, data_vizita, ordine }) as Loc;
    const opriri = [
      l(5, null, null),
      l(4, '2026-07-13', null),
      l(3, '2026-07-12', 2),
      l(2, '2026-07-12', 1),
      l(1, '2026-07-13', null),
    ];
    expect(opriri.sort(ordineTraseu).map((o) => o.id)).toEqual([2, 3, 1, 4, 5]);
  });
});

describe('Jurnal.adaugaLoc', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }),
  );

  it('trimite locul cu sursa click si il pune in jurnal cu judetul din raspuns', async () => {
    const jurnal = TestBed.inject(Jurnal);
    const http = TestBed.inject(HttpTestingController);
    const nou = {
      nume: 'Cetatea Rupea',
      categorie: 'castel' as const,
      lon: 25.22,
      lat: 46.04,
      nota: null,
      rating: 4,
      data_vizita: '2026-07-14',
      calatorie_id: null,
    };
    const promis = jurnal.adaugaLoc(nou);
    const cerere = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/locatii'));
    expect(cerere.request.body).toEqual({ ...nou, sursa: 'click' });
    cerere.flush({
      locatie: {
        ...nou,
        id: 42,
        ordine: null,
        tara_cod: 'ROU',
        tara: 'România',
        judet_cod: 'RO-BV',
        judet: 'Brașov',
      },
    });
    const loc = await promis;
    expect(loc.judet).toBe('Brașov');
    expect(jurnal.locuri().map((l) => l.id)).toContain(42);
    expect(jurnal.vizitate().judete).toContain('RO-BV');
  });
});

describe('distantaKm', () => {
  it('Bucuresti - Brasov e in jur de 135 km in linie dreapta', () => {
    const d = distantaKm({ lon: 26.1, lat: 44.43 }, { lon: 25.59, lat: 45.65 });
    expect(d).toBeGreaterThan(125);
    expect(d).toBeLessThan(145);
  });
});
