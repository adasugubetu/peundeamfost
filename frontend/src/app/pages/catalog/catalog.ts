import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-catalog',
  imports: [RouterLink],
  template: `
    <section class="pagina">
      <h1>Catalog</h1>
      <p class="intro">
        Obiective turistice din România și repere din lume, de bifat cu „Am fost” sau „Vreau să
        merg”.
      </p>
      <p class="nota-pagina">
        Catalogul pe hartă e în lucru. Dorințele tale apar deja pe hartă, cu inel auriu.
        <a routerLink="/harta">Deschide harta</a>
      </p>
    </section>
  `,
})
export class Catalog {}
