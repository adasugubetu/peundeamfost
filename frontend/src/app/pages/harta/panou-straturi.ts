import { afterNextRender, Component, ElementRef, inject, input, output } from '@angular/core';
import { FelFundal, FUNDALURI, StareStraturi, StratComutabil, STRATURI } from './optiuni-straturi';

@Component({
  selector: 'app-panou-straturi',
  templateUrl: './panou-straturi.html',
  styleUrl: './panou-straturi.scss',
  host: {
    role: 'dialog',
    'aria-labelledby': 'titlu-straturi',
    '(keydown.escape)': 'inchide.emit()',
  },
})
export class PanouStraturi {
  readonly stare = input.required<StareStraturi>();
  readonly areCheie = input(false);
  readonly peGlob = input(false);
  readonly schimba = output<StareStraturi>();
  readonly inchide = output<void>();

  protected readonly straturi = STRATURI;
  protected readonly fundaluri = FUNDALURI;

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => element.nativeElement.querySelector<HTMLElement>('input')?.focus());
  }

  protected comuta(cheie: StratComutabil, pornit: boolean): void {
    this.schimba.emit({ ...this.stare(), [cheie]: pornit });
  }

  protected alegeFundal(fel: FelFundal): void {
    this.schimba.emit({ ...this.stare(), fundal: fel });
  }
}
