import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

interface LegaturaMeniu {
  cale: string;
  text: string;
}

// calcite-* sunt inregistrate in calcite.ts
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly meniu: LegaturaMeniu[] = [
    { cale: '/harta', text: 'Hartă' },
    { cale: '/calatorii', text: 'Călătorii' },
    { cale: '/catalog', text: 'Catalog' },
    { cale: '/dashboard', text: 'Dashboard' },
    { cale: '/prieteni', text: 'Prieteni' },
    { cale: '/admin', text: 'Admin' },
    { cale: '/harti-publice', text: 'Hărți publice' },
  ];
}
