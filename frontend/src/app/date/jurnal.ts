import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { Sesiune } from '../auth/sesiune';
import { CALATORII_MOCK, DORINTE_MOCK, LOCURI_MOCK } from './date-mock';
import { lungimeTraseuKm } from './geo';
import { Calatorie, Dorinta, Loc, LocNou } from './modele';

export const TOTAL_JUDETE = 42;

export type StareIncarcare = 'incarcare' | 'gata' | 'eroare';

// aceeasi ordine ca traseul din backend: data vizitei, ordinea manuala, apoi momentul adaugarii
export function ordineTraseu(a: Loc, b: Loc): number {
  const dupaData =
    a.data_vizita === b.data_vizita
      ? 0
      : a.data_vizita === null
        ? 1
        : b.data_vizita === null
          ? -1
          : a.data_vizita.localeCompare(b.data_vizita);
  if (dupaData !== 0) {
    return dupaData;
  }
  const dupaOrdine = (a.ordine ?? Infinity) - (b.ordine ?? Infinity);
  return Number.isNaN(dupaOrdine) || dupaOrdine === 0 ? a.id - b.id : dupaOrdine;
}

function locLocal(date: LocNou, id: number): Loc {
  return { ...date, id, ordine: null, tara_cod: null, tara: null, judet_cod: null, judet: null };
}

@Injectable({ providedIn: 'root' })
export class Jurnal {
  private readonly http = inject(HttpClient);
  private readonly sesiune = inject(Sesiune);
  private generatie = 0;

  readonly locuri = signal<Loc[]>(environment.folosesteMock ? LOCURI_MOCK : []);
  readonly dorinte = signal<Dorinta[]>(environment.folosesteMock ? DORINTE_MOCK : []);
  readonly calatorii = signal<Calatorie[]>(environment.folosesteMock ? CALATORII_MOCK : []);
  readonly stare = signal<StareIncarcare>(environment.folosesteMock ? 'gata' : 'incarcare');

  // acelasi rezultat ca /api/locatii/vizitate, dar calculat din locuri, deci la zi dupa orice editare
  readonly vizitate = computed(() => {
    const tari = new Set<string>();
    const judete = new Set<string>();
    for (const l of this.locuri()) {
      if (l.tara_cod) {
        tari.add(l.tara_cod);
      }
      if (l.judet_cod) {
        judete.add(l.judet_cod);
      }
    }
    return { tari: [...tari], judete: [...judete] };
  });

  readonly statistici = computed(() => ({
    judete: this.vizitate().judete.length,
    tari: this.vizitate().tari.length,
    locuri: this.locuri().length,
    km: Math.round(
      this.calatorii().reduce((s, c) => s + (c.km ?? lungimeTraseuKm(this.opriri(c.id))), 0),
    ),
  }));

  constructor() {
    if (environment.folosesteMock) {
      return;
    }
    effect(() => {
      const id = this.sesiune.utilizator()?.id;
      untracked(() => (id === undefined ? this.goleste() : void this.incarca()));
    });
  }

  opriri(calatorieId: number): Loc[] {
    return this.locuri()
      .filter((l) => l.calatorie_id === calatorieId)
      .sort(ordineTraseu);
  }

  // traseul de pe server e segmentat pe arce de cerc mare; cu date mock, opririle legate drept
  async traseu(calatorieId: number): Promise<number[][][]> {
    if (environment.folosesteMock) {
      return [this.opriri(calatorieId).map((l) => [l.lon, l.lat])];
    }
    const f = await firstValueFrom(
      this.http.get<{ geometry: { type: string; coordinates: number[][] } | null }>(
        `${environment.apiUrl}/calatorii/${calatorieId}/traseu`,
      ),
    );
    return f.geometry?.type === 'LineString' ? [f.geometry.coordinates] : [];
  }

  async adaugaLoc(date: LocNou): Promise<Loc> {
    const loc = environment.folosesteMock
      ? locLocal(date, Math.max(0, ...this.locuri().map((l) => l.id)) + 1)
      : (
          await firstValueFrom(
            this.http.post<{ locatie: Loc }>(`${environment.apiUrl}/locatii`, {
              ...date,
              sursa: 'click',
            }),
          )
        ).locatie;
    this.locuri.update((l) => [...l, loc]);
    if (loc.calatorie_id !== null) {
      void this.reincarcaCalatorii();
    }
    return loc;
  }

  // km si numarul de opriri vin calculate de server
  private async reincarcaCalatorii(): Promise<void> {
    if (environment.folosesteMock) {
      return;
    }
    const generatie = this.generatie;
    try {
      const c = await firstValueFrom(
        this.http.get<{ calatorii: Calatorie[] }>(`${environment.apiUrl}/calatorii`),
      );
      if (generatie === this.generatie) {
        this.calatorii.set(c.calatorii);
      }
    } catch {
      // raman valorile vechi pana la urmatoarea incarcare
    }
  }

  async incarca(): Promise<void> {
    const generatie = ++this.generatie;
    const api = environment.apiUrl;
    this.stare.set('incarcare');
    try {
      const [l, c, d] = await Promise.all([
        firstValueFrom(this.http.get<{ locatii: Loc[] }>(`${api}/locatii`)),
        firstValueFrom(this.http.get<{ calatorii: Calatorie[] }>(`${api}/calatorii`)),
        firstValueFrom(this.http.get<{ obiective: Dorinta[] }>(`${api}/obiective/dorinte`)),
      ]);
      if (generatie !== this.generatie) {
        return;
      }
      this.locuri.set(l.locatii);
      this.calatorii.set(c.calatorii);
      this.dorinte.set(d.obiective);
      this.stare.set('gata');
    } catch {
      if (generatie === this.generatie) {
        this.stare.set('eroare');
      }
    }
  }

  private goleste(): void {
    this.generatie++;
    this.locuri.set([]);
    this.calatorii.set([]);
    this.dorinte.set([]);
    this.stare.set('incarcare');
  }
}
