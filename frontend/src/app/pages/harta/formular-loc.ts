import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { citesteEroare } from '../../auth/sesiune';
import { Jurnal } from '../../date/jurnal';
import { Categorie, ETICHETE_CATEGORII, Loc } from '../../date/modele';
import { azi, formatCoordonate } from '../../format';

export interface PunctGeo {
  lon: number;
  lat: number;
}

type Camp = 'nume' | 'categorie' | 'nota' | 'data_vizita' | 'calatorie_id' | 'rating';

const NUME_MAX = 150;
const NOTA_MAX = 2000;

const CATEGORII = (Object.keys(ETICHETE_CATEGORII) as Categorie[]).map((id) => ({
  id,
  eticheta: ETICHETE_CATEGORII[id].charAt(0).toUpperCase() + ETICHETE_CATEGORII[id].slice(1),
}));

@Component({
  selector: 'app-formular-loc',
  imports: [ReactiveFormsModule],
  templateUrl: './formular-loc.html',
  styleUrl: './formular-loc.scss',
  host: { '[class.compact]': 'compact()' },
})
export class FormularLoc {
  readonly punct = input<PunctGeo | null>(null);
  readonly compact = input(false);
  readonly salvat = output<Loc>();
  readonly anuleaza = output<void>();
  readonly centru = output<void>();

  private readonly jurnal = inject(Jurnal);
  private readonly campNume = viewChild<ElementRef<HTMLInputElement>>('campNume');

  protected readonly categorii = CATEGORII;
  protected readonly calatorii = this.jurnal.calatorii;
  protected readonly stele = [1, 2, 3, 4, 5];
  protected readonly numeMax = NUME_MAX;
  protected readonly notaMax = NOTA_MAX;
  protected readonly azi = azi();

  protected readonly seTrimite = signal(false);
  protected readonly incercat = signal(false);
  protected readonly eroare = signal<string | null>(null);
  protected readonly eroriServer = signal<Partial<Record<Camp, string>>>({});

  protected readonly coordonate = computed(() => {
    const p = this.punct();
    return p ? formatCoordonate(p.lon, p.lat) : '';
  });

  protected readonly form = inject(FormBuilder).nonNullable.group({
    nume: [''],
    categorie: [''],
    nota: [''],
    rating: [0],
    data_vizita: [''],
    calatorie_id: [''],
  });

  constructor() {
    let aveaPunct = false;
    effect(() => {
      const arePunct = this.punct() !== null;
      if (arePunct && !aveaPunct && !untracked(this.compact)) {
        setTimeout(() => this.campNume()?.nativeElement.focus());
      }
      aveaPunct = arePunct;
    });
  }

  protected eroareCamp(camp: Camp): string | null {
    const server = this.eroriServer()[camp];
    if (server) {
      return server;
    }
    if (!this.incercat()) {
      return null;
    }
    const v = this.form.getRawValue();
    switch (camp) {
      case 'nume':
        if (!v.nume.trim()) {
          return 'Scrie cum se numește locul.';
        }
        return v.nume.trim().length > NUME_MAX ? `Maximum ${NUME_MAX} de caractere.` : null;
      case 'categorie':
        return v.categorie ? null : 'Alege o categorie.';
      case 'nota':
        return v.nota.length > NOTA_MAX ? `Maximum ${NOTA_MAX} de caractere.` : null;
      case 'data_vizita':
        return v.data_vizita && v.data_vizita > this.azi ? 'Data nu poate fi în viitor.' : null;
      default:
        return null;
    }
  }

  protected stergeRating(): void {
    this.form.controls.rating.setValue(0);
  }

  protected async trimite(): Promise<void> {
    const punct = this.punct();
    if (!punct || this.seTrimite()) {
      return;
    }
    this.incercat.set(true);
    this.eroare.set(null);
    this.eroriServer.set({});
    const campuri: Camp[] = ['nume', 'categorie', 'nota', 'data_vizita'];
    const primaGresita = campuri.find((c) => this.eroareCamp(c));
    if (primaGresita) {
      document.getElementById(`loc-${primaGresita}`)?.focus();
      return;
    }
    const v = this.form.getRawValue();
    this.seTrimite.set(true);
    try {
      const loc = await this.jurnal.adaugaLoc({
        nume: v.nume.trim(),
        categorie: v.categorie as Categorie,
        lon: punct.lon,
        lat: punct.lat,
        nota: v.nota.trim() || null,
        rating: v.rating || null,
        data_vizita: v.data_vizita || null,
        calatorie_id: v.calatorie_id ? Number(v.calatorie_id) : null,
      });
      this.salvat.emit(loc);
    } catch (e) {
      const { mesaj, campuri: peCampuri } = citesteEroare(
        e,
        'Nu am putut salva locul. Verifică conexiunea și încearcă din nou.',
      );
      const cunoscute = Object.entries(peCampuri).filter(([c]) =>
        (
          ['nume', 'categorie', 'nota', 'data_vizita', 'calatorie_id', 'rating'] as string[]
        ).includes(c),
      );
      this.eroriServer.set(
        Object.fromEntries(
          cunoscute.map(([c, m]) => [c, m.charAt(0).toUpperCase() + m.slice(1) + '.']),
        ),
      );
      const pePunct = 'lon' in peCampuri || 'lat' in peCampuri;
      this.eroare.set(
        pePunct
          ? 'Punctul ales nu e valid. Apasă din nou pe hartă.'
          : cunoscute.length
            ? null
            : mesaj,
      );
    } finally {
      this.seTrimite.set(false);
    }
  }
}
