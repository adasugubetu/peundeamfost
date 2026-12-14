import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  model,
  output,
  signal,
} from '@angular/core';
import { ceaMaiApropiata, inaltimePentru, StareFoaie, urmatoareaStare } from './foaie';

const PRAG_TRAGERE = 6;

@Component({
  selector: 'app-foaie-jos',
  template: `
    <section
      class="foaie"
      [class.trage]="tragere() !== null"
      [style.height.px]="inaltime()"
      aria-label="Panoul hărții"
    >
      <button
        type="button"
        class="maner"
        [attr.aria-label]="eticheta()"
        [attr.aria-expanded]="stare() !== 'ascuns'"
        (pointerdown)="incepe($event)"
        (pointermove)="muta($event)"
        (pointerup)="termina($event)"
        (pointercancel)="anuleaza()"
        (click)="apasa()"
        (keydown.arrowup)="stare.set(stare() === 'ascuns' ? 'jumatate' : 'tot')"
        (keydown.arrowdown)="stare.set(stare() === 'tot' ? 'jumatate' : 'ascuns')"
      >
        <span></span>
      </button>
      <div class="continut">
        <ng-content />
      </div>
    </section>
  `,
  styleUrl: './foaie-jos.scss',
})
export class FoaieJos {
  readonly stare = model<StareFoaie>('ascuns');
  readonly inaltimeOprita = output<number>();

  private readonly gazda = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly distrugere = inject(DestroyRef);
  private readonly container = signal(0);
  protected readonly tragere = signal<number | null>(null);
  private start: { y: number; inaltime: number } | null = null;
  private ignoraClick = false;

  private readonly inaltimeStare = computed(() => inaltimePentru(this.stare(), this.container()));
  protected readonly inaltime = computed(() => this.tragere() ?? this.inaltimeStare());
  protected readonly eticheta = computed(() =>
    this.stare() === 'tot' ? 'Micșorează panoul' : 'Mărește panoul',
  );

  constructor() {
    effect(() => this.inaltimeOprita.emit(this.inaltimeStare()));

    afterNextRender(() => {
      const parinte = this.gazda.nativeElement.parentElement;
      if (!parinte) {
        return;
      }
      const observator = new ResizeObserver(() => this.container.set(parinte.clientHeight));
      observator.observe(parinte);
      this.distrugere.onDestroy(() => observator.disconnect());
    });
  }

  protected incepe(e: PointerEvent): void {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    this.start = { y: e.clientY, inaltime: this.inaltime() };
  }

  protected muta(e: PointerEvent): void {
    if (!this.start) {
      return;
    }
    const dy = this.start.y - e.clientY;
    if (this.tragere() === null && Math.abs(dy) < PRAG_TRAGERE) {
      return;
    }
    const maxim = inaltimePentru('tot', this.container());
    this.tragere.set(Math.min(maxim, Math.max(0, this.start.inaltime + dy)));
  }

  protected termina(e: PointerEvent): void {
    if (!this.start) {
      return;
    }
    const trasa = this.tragere();
    this.ignoraClick = true;
    if (trasa === null) {
      this.stare.set(urmatoareaStare(this.stare()));
    } else {
      this.stare.set(ceaMaiApropiata(trasa, this.container()));
    }
    this.anuleaza();
    (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
  }

  protected anuleaza(): void {
    this.start = null;
    this.tragere.set(null);
  }

  // click fara pointer inainte = tastatura (Enter / Space)
  protected apasa(): void {
    if (this.ignoraClick) {
      this.ignoraClick = false;
      return;
    }
    this.stare.set(urmatoareaStare(this.stare()));
  }
}
