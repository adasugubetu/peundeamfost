import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Jurnal, TOTAL_JUDETE } from '../../date/jurnal';
import { ETICHETE_CATEGORII, Loc } from '../../date/modele';
import { formatData, stele } from '../../format';
import { IdTab, TABURI } from './taburi';

@Component({
  selector: 'app-panou-jurnal',
  templateUrl: './panou-jurnal.html',
  styleUrl: './panou-jurnal.scss',
  host: { '[class.compact]': 'compact()' },
})
export class PanouJurnal {
  readonly compact = input(false);
  readonly selectat = input<number | null>(null);
  readonly alege = output<Loc>();

  private readonly jurnal = inject(Jurnal);
  protected readonly taburi = TABURI;
  protected readonly tab = signal<IdTab>('locuri');
  protected readonly total = TOTAL_JUDETE;
  protected readonly s = this.jurnal.statistici;
  protected readonly procent = computed(() => Math.round((this.s().judete / TOTAL_JUDETE) * 100));
  protected readonly tabCurent = computed(() => TABURI.find((t) => t.id === this.tab())!);
  protected readonly dorinte = this.jurnal.dorinte;
  protected readonly stare = this.jurnal.stare;

  protected reincarca(): void {
    void this.jurnal.incarca();
  }

  protected readonly locuri = computed(() =>
    [...this.jurnal.locuri()]
      .sort((a, b) => (b.data_vizita ?? '').localeCompare(a.data_vizita ?? ''))
      .map((l) => ({
        loc: l,
        meta: [l.judet ?? l.tara, ETICHETE_CATEGORII[l.categorie], formatData(l.data_vizita)]
          .filter(Boolean)
          .join(' · '),
        stele: stele(l.rating),
      })),
  );
}
