import { Component, ElementRef, inject, input, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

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

// Admin apare doar pentru rolul admin dupa autentificare (T21); pana atunci sta in meniu.
export const LEGATURI_CONT: Legatura[] = [
  { cale: '/harti-publice', text: 'Hărți publice' },
  { cale: '/admin', text: 'Admin' },
  { cale: '/despre', text: 'Despre' },
  { cale: '/autentificare', text: 'Autentificare' },
];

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
  protected readonly sectiuni = SECTIUNI;
  protected readonly cont = LEGATURI_CONT;
  private readonly gazda = inject<ElementRef<HTMLElement>>(ElementRef);

  protected inchideDinAfara(e: Event): void {
    if (this.deschis() && !this.gazda.nativeElement.contains(e.target as Node)) {
      this.deschis.set(false);
    }
  }
}
