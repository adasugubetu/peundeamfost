import { Component, inject } from '@angular/core';
import { Jurnal, TOTAL_JUDETE } from '../../date/jurnal';

@Component({
  selector: 'app-dashboard',
  template: `
    <section class="pagina">
      <h1>Dashboard</h1>
      <p class="intro">Ce ai văzut până acum, în cifre.</p>

      @if (stare() === 'eroare') {
        <p class="nota-pagina" role="alert">
          Nu am putut încărca cifrele. Verifică conexiunea și
          <button type="button" class="link" (click)="reincarca()">încearcă din nou</button>.
        </p>
      } @else {
        <dl class="cifre" [attr.aria-busy]="stare() === 'incarcare'">
          <div>
            <dt>județe din {{ total }}</dt>
            <dd>{{ s().judete }}</dd>
          </div>
          <div>
            <dt>țări</dt>
            <dd>{{ s().tari }}</dd>
          </div>
          <div>
            <dt>locuri</dt>
            <dd>{{ s().locuri }}</dd>
          </div>
          <div>
            <dt>km de traseu</dt>
            <dd>{{ s().km }}</dd>
          </div>
        </dl>
        <p class="nota-pagina">Graficele pe ani și categorii și insignele sunt în lucru.</p>
      }
    </section>
  `,
  styles: `
    .cifre {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 24px;
      margin: 0 0 32px;
      padding: 24px 0;
      border-top: 1px solid var(--pua-linie);
      border-bottom: 1px solid var(--pua-linie);

      div {
        display: flex;
        flex-direction: column-reverse;
        gap: 4px;
      }

      dt {
        font-size: 14px;
        color: var(--pua-text-secundar);
      }

      dd {
        margin: 0;
        font-family: var(--pua-font-titlu);
        font-weight: 600;
        font-size: 40px;
        line-height: 1;
        font-variant-numeric: tabular-nums;
      }
    }

    .link {
      padding: 0;
      border: 0;
      background: none;
      color: var(--pua-accent-inchis);
      font: inherit;
      text-decoration: underline;
      cursor: pointer;
    }

    @media (max-width: 767px) {
      .cifre {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
  `,
})
export class Dashboard {
  private readonly jurnal = inject(Jurnal);
  protected readonly s = this.jurnal.statistici;
  protected readonly stare = this.jurnal.stare;
  protected readonly total = TOTAL_JUDETE;

  protected reincarca(): void {
    void this.jurnal.incarca();
  }
}
