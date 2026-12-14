import { TestBed } from '@angular/core/testing';
import { distantaKm } from './geo';
import { Jurnal } from './jurnal';

describe('Jurnal', () => {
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
        cod_tara: 'RO',
        cod_judet: 'RO-BV',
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
        cod_tara: 'RO',
        cod_judet: 'RO-BV',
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
        cod_tara: 'HU',
        cod_judet: null,
        judet: null,
        lon: 19,
        lat: 47,
      },
    ]);
    expect(jurnal.statistici()).toMatchObject({ judete: 1, tari: 2, locuri: 3 });
  });

  it('intoarce opririle unei calatorii in ordine', () => {
    const jurnal = TestBed.inject(Jurnal);
    const ordine = jurnal.opriri(1).map((l) => l.ordine);
    expect(ordine).toEqual([...ordine].sort((a, b) => (a ?? 0) - (b ?? 0)));
  });
});

describe('distantaKm', () => {
  it('Bucuresti - Brasov e in jur de 135 km in linie dreapta', () => {
    const d = distantaKm({ lon: 26.1, lat: 44.43 }, { lon: 25.59, lat: 45.65 });
    expect(d).toBeGreaterThan(125);
    expect(d).toBeLessThan(145);
  });
});
