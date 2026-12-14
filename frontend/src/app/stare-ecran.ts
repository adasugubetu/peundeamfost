import { BreakpointObserver } from '@angular/cdk/layout';
import { computed, inject, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

export type FelEcran = 'telefon' | 'tableta' | 'desktop';

// Pragurile din 4.4: < 768 telefon, 768-1023 tableta, >= 1024 desktop.
const TELEFON = '(max-width: 767.98px)';
const DESKTOP = '(min-width: 1024px)';

@Injectable({ providedIn: 'root' })
export class StareEcran {
  private readonly observator = inject(BreakpointObserver);

  readonly fel = toSignal(
    this.observator.observe([TELEFON, DESKTOP]).pipe(map(() => this.calculeaza())),
    { initialValue: this.calculeaza() },
  );

  readonly esteDesktop = computed(() => this.fel() === 'desktop');
  readonly esteTelefon = computed(() => this.fel() === 'telefon');

  private calculeaza(): FelEcran {
    if (this.observator.isMatched(DESKTOP)) {
      return 'desktop';
    }
    return this.observator.isMatched(TELEFON) ? 'telefon' : 'tableta';
  }
}
