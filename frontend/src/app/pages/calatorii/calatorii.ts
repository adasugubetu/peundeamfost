import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-calatorii',
  imports: [RouterLink],
  template: `
    <section class="pagina">
      <h1>Călătorii</h1>
      <p class="intro">
        Fiecare călătorie își adună locurile, traseul pe hartă și distanța parcursă.
      </p>
      <p class="nota-pagina">
        Lista călătoriilor e în lucru. Până atunci, cea mai recentă călătorie se poate reda de pe
        hartă. <a routerLink="/harta">Deschide harta</a>
      </p>
    </section>
  `,
})
export class Calatorii {}
