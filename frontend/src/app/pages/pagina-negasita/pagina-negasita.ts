import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-pagina-negasita',
  imports: [RouterLink],
  template: `
    <section class="pagina">
      <h1>Pagina nu există</h1>
      <p>Adresa cerută nu corespunde niciunei pagini. <a routerLink="/harta">Înapoi la hartă</a></p>
    </section>
  `,
})
export class PaginaNegasita {}
