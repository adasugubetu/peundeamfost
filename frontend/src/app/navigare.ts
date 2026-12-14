import { Component, computed, ElementRef, inject, input, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { environment } from '../environments/environment';
import { Sesiune } from './auth/sesiune';

export interface Legatura {
  cale: string;
  text: string;
}

export const SECTIUNI: Legatura[] = [
  { cale: '/harta', text: 'Hartă' },
  { cale: '/calatorii', text: 'Călătorii' },
  { cale: '/catalog', text: 'Catalog' },
  { cale: '/dashboard', text: 'Dashboard' },
  { cale: '/prieteni', text: 'Prieteni' },
];

const HARTI_PUBLICE: Legatura = { cale: '/harti-publice', text: 'Hărți publice' };
const ADMIN: Legatura = { cale: '/admin', text: 'Admin' };
const DESPRE: Legatura = { cale: '/despre', text: 'Despre' };
const AUTENTIFICARE: Legatura = { cale: '/autentificare', text: 'Intră în cont' };

// Vizitatorul vede doar paginile publice; Admin apare doar pentru rolul admin.
export function legaturiCont(autentificat: boolean, admin: boolean): Legatura[] {
  if (!autentificat) {
    return [HARTI_PUBLICE, DESPRE, AUTENTIFICARE];
  }
  return admin ? [HARTI_PUBLICE, ADMIN, DESPRE] : [HARTI_PUBLICE, DESPRE];
}

@Component({
  selector: 'app-navigare',
  imports: [RouterLink, RouterLinkActive],
  host: {
    '(document:click)': 'inchideDinAfara($event)',
    '(keydown.escape)': 'deschis.set(false)',
  },
  templateUrl: './navigare.html',
  styleUrl: './navigare.scss',
})
export class Navigare {
  readonly compact = input(false);
  protected readonly deschis = signal(false);
  protected readonly sesiune = inject(Sesiune);
  private readonly autentificat = computed(
    () => environment.folosesteMock || this.sesiune.autentificat(),
  );
  protected readonly sectiuni = computed(() => (this.autentificat() ? SECTIUNI : []));
  protected readonly cont = computed(() =>
    legaturiCont(this.autentificat(), environment.folosesteMock || this.sesiune.esteAdmin()),
  );
  private readonly gazda = inject<ElementRef<HTMLElement>>(ElementRef);

  protected inchideDinAfara(e: Event): void {
    if (this.deschis() && !this.gazda.nativeElement.contains(e.target as Node)) {
      this.deschis.set(false);
    }
  }

  protected iesi(): void {
    this.deschis.set(false);
    this.sesiune.deconectare();
  }
}
