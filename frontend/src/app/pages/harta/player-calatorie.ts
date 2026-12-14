import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { lungimeTraseuKm } from '../../date/geo';
import { Calatorie, Loc } from '../../date/modele';
import { formatInterval } from '../../format';

// zborul hartii dureaza ~1,1 s; restul pasului oprirea ramane pe ecran
const PAS_MS = 2200;

@Component({
  selector: 'app-player-calatorie',
  templateUrl: './player-calatorie.html',
  styleUrl: './player-calatorie.scss',
})
export class PlayerCalatorie {
  readonly calatorie = input.required<Calatorie>();
  readonly opriri = input.required<Loc[]>();
  readonly curent = input<number | null>(null);
  readonly alege = output<Loc>();

  protected readonly reda = signal(false);
  private cronometru: ReturnType<typeof setInterval> | null = null;

  protected readonly interval = computed(() =>
    formatInterval(this.calatorie().data_inceput, this.calatorie().data_sfarsit),
  );
  protected readonly km = computed(() =>
    Math.round(this.calatorie().km ?? lungimeTraseuKm(this.opriri())),
  );
  protected readonly rezumat = computed(() =>
    [this.interval(), `${this.opriri().length} opriri`, `${this.km()} km`]
      .filter(Boolean)
      .join(' · '),
  );
  protected readonly indiceCurent = computed(() =>
    this.opriri().findIndex((l) => l.id === this.curent()),
  );
  protected readonly progres = computed(() => {
    const n = this.opriri().length;
    return n > 1 ? (Math.max(0, this.indiceCurent()) / (n - 1)) * 100 : 0;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.opreste());
  }

  protected comuta(): void {
    if (this.reda()) {
      this.opreste();
      return;
    }
    this.reda.set(true);
    if (this.indiceCurent() < 0 || this.indiceCurent() === this.opriri().length - 1) {
      this.alege.emit(this.opriri()[0]);
    }
    this.cronometru = setInterval(() => {
      const urmator = this.indiceCurent() + 1;
      if (urmator >= this.opriri().length) {
        this.opreste();
        return;
      }
      this.alege.emit(this.opriri()[urmator]);
    }, PAS_MS);
  }

  private opreste(): void {
    this.reda.set(false);
    if (this.cronometru) {
      clearInterval(this.cronometru);
      this.cronometru = null;
    }
  }
}
