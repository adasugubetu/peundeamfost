import { computed, Injectable, signal } from '@angular/core';
import { CALATORII_MOCK, DORINTE_MOCK, LOCURI_MOCK } from './date-mock';
import { lungimeTraseuKm } from './geo';
import { Calatorie, Dorinta, Loc } from './modele';

export const TOTAL_JUDETE = 42;

// Pana sunt gata endpoint-urile, datele vin din date-mock.ts (environment.folosesteMock).
@Injectable({ providedIn: 'root' })
export class Jurnal {
  readonly locuri = signal<Loc[]>(LOCURI_MOCK);
  readonly dorinte = signal<Dorinta[]>(DORINTE_MOCK);
  readonly calatorii = signal<Calatorie[]>(CALATORII_MOCK);

  // ce ar intoarce /api/statistici/vizitate
  readonly vizitate = computed(() => {
    const tari = new Set<string>();
    const judete = new Set<string>();
    for (const l of this.locuri()) {
      tari.add(l.cod_tara);
      if (l.cod_judet) {
        judete.add(l.cod_judet);
      }
    }
    return { tari: [...tari], judete: [...judete] };
  });

  readonly statistici = computed(() => ({
    judete: this.vizitate().judete.length,
    tari: this.vizitate().tari.length,
    locuri: this.locuri().length,
    km: Math.round(this.calatorii().reduce((s, c) => s + lungimeTraseuKm(this.opriri(c.id)), 0)),
  }));

  opriri(calatorieId: number): Loc[] {
    return this.locuri()
      .filter((l) => l.calatorie_id === calatorieId)
      .sort((a, b) => (a.ordine ?? 0) - (b.ordine ?? 0));
  }
}
