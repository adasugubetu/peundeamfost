import '../../../arcgis';
import {
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import ArcGISMap from '@arcgis/core/Map';
import { watch } from '@arcgis/core/core/reactiveUtils';
import Extent from '@arcgis/core/geometry/Extent';
import Point from '@arcgis/core/geometry/Point';
import SpatialReference from '@arcgis/core/geometry/SpatialReference';
import ColorBackground from '@arcgis/core/webmap/background/ColorBackground';
import type { ArcgisMap } from '@arcgis/map-components/components/arcgis-map';
import { environment } from '../../../environments/environment';
import { Jurnal } from '../../date/jurnal';
import { ETICHETE_CATEGORII, Loc } from '../../date/modele';
import { formatData } from '../../format';
import { Logo } from '../../logo';
import { Navigare } from '../../navigare';
import { StareEcran } from '../../stare-ecran';
import { CULORI } from './culori';
import { INALTIME_ASCUNS, StareFoaie } from './foaie';
import { FoaieJos } from './foaie-jos';
import { citesteStare, FelFundal, StareStraturi, StratComutabil } from './optiuni-straturi';
import { PanouJurnal } from './panou-jurnal';
import { PanouStraturi } from './panou-straturi';
import { PlayerCalatorie } from './player-calatorie';
import {
  creeazaFundal,
  graficeDorinte,
  graficeLocuri,
  graficeTraseu,
  inlocuiesteSursa,
  rendererJudete,
  rendererTari,
  stratDorinte,
  stratGranitaRomania,
  stratJudete,
  stratLocuri,
  stratTari,
  stratTraseu,
  UMBRA_ROMANIA,
} from './straturi';

const ROMANIA = new Extent({
  xmin: 20.0,
  ymin: 43.5,
  xmax: 30.0,
  ymax: 48.4,
  spatialReference: { wkid: 4326 },
});

// spatiul ocupat de panouri peste harta (px), ca centrul si goTo sa tina cont de ele
const MARGINE = 20;
const LATIME_PANOU = { desktop: 380, tableta: 340 };
const SPATIU_JOS = 128;
const SPATIU_CAUTARE_TELEFON = 72;
const DISTANTA_CARD = 110;
const LATIME_CARD = 260;
const DURATA_ZBOR_MS = 1100;
const CHEIE_STRATURI = 'pua.straturi';

const LEGENDA: readonly { cheie: StratComutabil; text: string }[] = [
  { cheie: 'judete', text: 'Județ văzut' },
  { cheie: 'locuri', text: 'Loc vizitat' },
  { cheie: 'dorinte', text: 'Vreau să merg' },
];

interface PozitieEcran {
  x: number;
  y: number;
}

interface PunctGeo {
  lon: number;
  lat: number;
}

const cubicInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

@Component({
  selector: 'app-harta',
  imports: [FoaieJos, Logo, Navigare, PanouJurnal, PanouStraturi, PlayerCalatorie],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './harta.html',
  styleUrl: './harta.scss',
})
export class Harta {
  protected readonly ecran = inject(StareEcran);
  private readonly jurnal = inject(Jurnal);
  private readonly elementHarta = viewChild<ElementRef<ArcgisMap>>('elementHarta');

  protected readonly stareJurnal = this.jurnal.stare;
  // player-ul arata prima calatorie (cea mai recenta) care are macar doua opriri
  protected readonly calatorie = computed(
    () => this.jurnal.calatorii().find((c) => this.jurnal.opriri(c.id).length > 1) ?? null,
  );
  protected readonly opriri = computed(() => {
    const c = this.calatorie();
    return c ? this.jurnal.opriri(c.id) : [];
  });

  private readonly tari = stratTari();
  private readonly judete = stratJudete();
  private readonly traseu = stratTraseu();
  private readonly dorinte = stratDorinte();
  private readonly locuri = stratLocuri();

  protected readonly harta = new ArcGISMap({
    layers: [this.tari, this.judete, stratGranitaRomania(), this.traseu, this.dorinte, this.locuri],
  });
  protected readonly fundal = new ColorBackground({ color: CULORI.mare });
  protected readonly proiectie = SpatialReference.WebMercator;
  protected readonly extindere = ROMANIA;
  protected readonly constrangeri = { minZoom: 3, maxZoom: 18, rotationEnabled: false };

  protected readonly stareFoaie = signal<StareFoaie>('ascuns');
  protected readonly inaltimeFoaie = signal(INALTIME_ASCUNS);
  protected readonly selectat = signal<Loc | null>(null);
  protected readonly pozitie = signal<PozitieEcran | null>(null);
  // punctul unde e desenat inelul; aluneca de la locul vechi la cel nou
  private readonly punctInel = signal<PunctGeo | null>(null);
  protected readonly inMiscare = signal(false);
  private cadru: number | null = null;
  protected readonly vedere = signal<'2d' | '3d'>('2d');

  protected readonly areCheie = environment.cheieArcgis.trim() !== '';
  protected readonly straturi = signal<StareStraturi>(
    citesteStare(localStorage.getItem(CHEIE_STRATURI), this.areCheie),
  );
  protected readonly panouStraturi = signal(false);
  private fundalAplicat: FelFundal = 'atlas';
  protected readonly legenda = computed(() => LEGENDA.filter((e) => this.straturi()[e.cheie]));
  private readonly butonStraturi = viewChild<ElementRef<HTMLButtonElement>>('butonStraturi');

  protected readonly padding = computed(() => {
    switch (this.ecran.fel()) {
      case 'telefon':
        return { top: SPATIU_CAUTARE_TELEFON, right: 0, bottom: this.inaltimeFoaie(), left: 0 };
      case 'tableta':
        return { top: 80, right: 72, bottom: SPATIU_JOS, left: LATIME_PANOU.tableta + 2 * MARGINE };
      default:
        return { top: 80, right: 72, bottom: SPATIU_JOS, left: LATIME_PANOU.desktop + 2 * MARGINE };
    }
  });

  protected readonly card = computed(() => {
    const loc = this.selectat();
    const p = this.pozitie();
    if (!loc || !p || this.inMiscare() || this.ecran.esteTelefon()) {
      return null;
    }
    const latimeEcran = this.elementHarta()?.nativeElement.clientWidth ?? 0;
    const laStanga = p.x + DISTANTA_CARD + LATIME_CARD > latimeEcran - 80;
    return {
      loc,
      eticheta: [ETICHETE_CATEGORII[loc.categorie], loc.judet ?? loc.tara].join(' · '),
      data: formatData(loc.data_vizita),
      x: laStanga ? p.x - DISTANTA_CARD - LATIME_CARD : p.x + DISTANTA_CARD,
      y: p.y,
      liniaX: laStanga ? p.x - DISTANTA_CARD : p.x + 14,
      liniaLatime: DISTANTA_CARD - 14,
      pin: p,
    };
  });

  private urmarire: { remove(): void } | null = null;

  constructor() {
    effect(() => this.aplicaStraturi(this.straturi()));
    effect(() => void inlocuiesteSursa(this.locuri, graficeLocuri(this.jurnal.locuri())));
    effect(() => void inlocuiesteSursa(this.dorinte, graficeDorinte(this.jurnal.dorinte())));
    effect(() => {
      const id = this.calatorie()?.id;
      const opriri = this.opriri();
      void this.deseneazaTraseu(id, opriri);
    });
    inject(DestroyRef).onDestroy(() => {
      this.urmarire?.remove();
      this.opresteAlunecarea();
    });
  }

  // inelul si cardul urmaresc pin-ul la fiecare cadru, si in timpul animatiilor goTo
  protected hartaGata(): void {
    const view = this.elementHarta()?.nativeElement.view;
    if (!view || this.urmarire) {
      return;
    }
    this.urmarire = watch(
      () => view.extent,
      () => this.actualizeazaPozitie(),
    );
  }

  protected alege(loc: Loc): void {
    this.selectat.set(loc);
    this.alunecaInel(loc);
    const harta = this.elementHarta()?.nativeElement;
    if (!harta) {
      return;
    }
    const punct = new Point({ longitude: loc.lon, latitude: loc.lat });
    const departe = (harta.zoom ?? 0) < 7;
    void harta
      .goTo(
        { target: punct, zoom: departe ? 7 : harta.zoom },
        { duration: DURATA_ZBOR_MS, easing: 'cubic-in-out' },
      )
      .catch(() => undefined);
    this.actualizeazaPozitie();
  }

  protected inchideCard(): void {
    this.selectat.set(null);
    this.opresteAlunecarea();
    this.punctInel.set(null);
  }

  private alunecaInel(tinta: PunctGeo): void {
    this.opresteAlunecarea();
    const start = this.punctInel();
    if (!start || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.punctInel.set({ lon: tinta.lon, lat: tinta.lat });
      this.actualizeazaPozitie();
      return;
    }
    this.inMiscare.set(true);
    const t0 = performance.now();
    const pas = (acum: number) => {
      const t = Math.min(1, (acum - t0) / DURATA_ZBOR_MS);
      const e = cubicInOut(t);
      this.punctInel.set({
        lon: start.lon + (tinta.lon - start.lon) * e,
        lat: start.lat + (tinta.lat - start.lat) * e,
      });
      this.actualizeazaPozitie();
      if (t < 1) {
        this.cadru = requestAnimationFrame(pas);
      } else {
        this.cadru = null;
        this.inMiscare.set(false);
      }
    };
    this.cadru = requestAnimationFrame(pas);
  }

  private opresteAlunecarea(): void {
    if (this.cadru !== null) {
      cancelAnimationFrame(this.cadru);
      this.cadru = null;
    }
    this.inMiscare.set(false);
  }

  protected async clickPeHarta(e: CustomEvent): Promise<void> {
    const harta = this.elementHarta()?.nativeElement;
    if (!harta) {
      return;
    }
    const rezultat = await harta.hitTest(e.detail, { include: [this.locuri] });
    const atins = rezultat.results.find((r) => r.type === 'graphic');
    const id = atins && 'graphic' in atins ? atins.graphic.attributes?.['id'] : null;
    const loc = this.jurnal.locuri().find((l) => l.id === id);
    if (loc) {
      this.alege(loc);
    } else {
      this.inchideCard();
    }
  }

  protected actualizeazaPozitie(): void {
    const punct = this.punctInel();
    const harta = this.elementHarta()?.nativeElement;
    if (!punct || !harta?.view) {
      this.pozitie.set(null);
      return;
    }
    const p = harta.view.toScreen(new Point({ longitude: punct.lon, latitude: punct.lat }));
    this.pozitie.set(p ? { x: p.x, y: p.y } : null);
  }

  private aplicaStraturi(s: StareStraturi): void {
    const vizitate = this.jurnal.vizitate();
    const peFundal = s.fundal !== 'atlas';
    this.locuri.visible = s.locuri;
    this.dorinte.visible = s.dorinte;
    this.traseu.visible = s.traseu;
    this.tari.renderer = rendererTari(s.tari ? vizitate.tari : [], peFundal);
    this.judete.renderer = rendererJudete(s.judete ? vizitate.judete : [], peFundal);
    this.judete.effect = peFundal ? null : UMBRA_ROMANIA;
    if (s.fundal !== this.fundalAplicat) {
      this.harta.basemap = creeazaFundal(s.fundal);
      this.fundalAplicat = s.fundal;
    }
    localStorage.setItem(CHEIE_STRATURI, JSON.stringify(s));
  }

  private traseuCerut = 0;

  private async deseneazaTraseu(id: number | undefined, opriri: Loc[]): Promise<void> {
    const cerere = ++this.traseuCerut;
    let linii: number[][][] = [];
    if (id !== undefined) {
      try {
        linii = await this.jurnal.traseu(id);
      } catch {
        linii = [opriri.map((l) => [l.lon, l.lat])];
      }
    }
    if (cerere === this.traseuCerut) {
      this.traseu.removeAll();
      this.traseu.addMany(graficeTraseu(linii));
    }
  }

  protected comutaPanouStraturi(): void {
    this.panouStraturi.update((deschis) => !deschis);
  }

  protected inchidePanouStraturi(): void {
    this.panouStraturi.set(false);
    this.butonStraturi()?.nativeElement.focus();
  }

  protected zoom(pas: number): void {
    const harta = this.elementHarta()?.nativeElement;
    if (harta) {
      void harta.goTo({ zoom: harta.zoom + pas }, { duration: 250 }).catch(() => undefined);
    }
  }

  protected acasa(): void {
    void this.elementHarta()
      ?.nativeElement.goTo(ROMANIA, { duration: 400 })
      .catch(() => undefined);
  }
}
