import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { Logo } from './logo';
import { Navigare } from './navigare';
import { StareEcran } from './stare-ecran';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Logo, Navigare],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly ecran = inject(StareEcran);
  private readonly router = inject(Router);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  // pe Harta logo-ul si navigarea plutesc peste harta, in pagina
  protected readonly peHarta = computed(() => this.url().startsWith('/harta'));
}
