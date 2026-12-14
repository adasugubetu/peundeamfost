import { Component } from '@angular/core';

@Component({
  selector: 'app-despre',
  template: `
    <section class="pagina">
      <h1>Despre</h1>
      <p class="intro">
        PeUndeAmFost e un jurnal de călătorie pe hartă: locurile vizitate, călătoriile cu traseul
        lor și județele și țările văzute, colorate pe măsură ce le adaugi.
      </p>

      <h2>Echipa</h2>
      <p>
        „Doi pe Hartă”: Adriana Șugubețu (date geografice, bază de date, server) și Mihai Crăciun
        (interfață, hartă). Proiect la disciplina ISI, anul universitar 2026–2027.
      </p>

      <h2>Date și hărți</h2>
      <ul class="surse">
        <li>Granițele județelor: geoBoundaries (CC BY 4.0)</li>
        <li>Țările lumii: Natural Earth (domeniu public)</li>
        <li>Fundaluri de hartă: Esri, © OpenStreetMap contributors</li>
        <li>Obiective turistice: © OpenStreetMap contributors (ODbL), prin Overpass</li>
      </ul>
    </section>
  `,
  styles: `
    .surse {
      margin: 0;
      padding-left: 20px;
      line-height: 1.7;
    }
  `,
})
export class Despre {}
