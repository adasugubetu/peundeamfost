import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-pagina-negasita',
  imports: [RouterLink],
  template: `
    <section class="pagina">
      <h1>Pagina nu există</h1>
      <p class="intro">
        Adresa nu corespunde niciunei pagini. Poate a fost mutată sau are o greșeală.
      </p>
      <p><a routerLink="/harta">Înapoi la hartă</a></p>
    </section>
  `,
})
export class PaginaNegasita {}
