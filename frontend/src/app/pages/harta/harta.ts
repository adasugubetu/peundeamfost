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
import Ground from '@arcgis/core/Ground';
import Viewpoint from '@arcgis/core/Viewpoint';
import { watch } from '@arcgis/core/core/reactiveUtils';
import Extent from '@arcgis/core/geometry/Extent';
import Point from '@arcgis/core/geometry/Point';
import SpatialReference from '@arcgis/core/geometry/SpatialReference';
import ColorBackground from '@arcgis/core/webmap/background/ColorBackground';
import type { ArcgisMap } from '@arcgis/map-components/components/arcgis-map';
import type { ArcgisScene } from '@arcgis/map-components/components/arcgis-scene';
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
import { FormularLoc, PunctGeo } from './formular-loc';
import { citesteStare, FelFundal, StareStraturi, StratComutabil } from './optiuni-straturi';
import { PanouJurnal } from './panou-jurnal';
import { PanouStraturi } from './panou-straturi';
import { PlayerCalatorie } from './player-calatorie';
import {
  creeazaFundal,
  graficeDorinte,
  graficeLocNou,
  graficeLocuri,
  graficeTraseu,
  inlocuiesteSursa,
  rendererJudete,
  rendererTari,
  stratDorinte,
  stratGranitaRomania,
  stratJudete,
  stratLocNou,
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
const DURATA_MESAJ_MS = 5000;
// in evenimentele ArcGIS un clic de rotita are deltaY = 60 (in browser 100)
const DELTA_CLIC = 60;
const DELTA_MAXIM_PE_CADRU = 1.5 * DELTA_CLIC;
const DURATA_ROTITA_MS = 200;
// scarile Web Mercator pentru nivelurile 3 (lumea intreaga), 7 (o tara) si 18 (strada)
const SCARA_2D = { min: 73_957_191, max: 2257 };
const SCARA_APROPIERE = 4_622_324;
// ~700 km altitudine = Romania pe tot ecranul; scarile rotitei se potrivesc cu altitudinile
const ALTITUDINE_GLOB = { min: 700_000, max: 25_000_000 };
const SCARA_GLOB = { min: 2_300_000, max: 85_000_000 };
// rotita: de cate ori se schimba scara la un clic; in 2D bland, pe glob rapid
const ROTITA = {
  '2d': { pas: 1.3, scara: { min: SCARA_2D.max, max: SCARA_2D.min } },
  '3d': { pas: 2, scara: SCARA_GLOB },
} as const;

const LEGENDA: readonly { cheie: StratComutabil; text: string }[] = [
  { cheie: 'judete', text: 'Județ văzut' },
  { cheie: 'locuri', text: 'Loc vizitat' },
  { cheie: 'dorinte', text: 'Vreau să merg' },
];

type ElementVedere = ArcgisMap | ArcgisScene;

interface PozitieEcran {
  x: number;
  y: number;
}

// Pe glob scara e cea reala a terenului; in 2D (Web Mercator) totul e marit cu 1 / cos(lat).
// Ca la comutare sa ramana aceeasi zona pe ecran, scara se converteste in centrul vederii.
const factorMercator = (centru: Point) => Math.cos(((centru.latitude ?? 0) * Math.PI) / 180);

const cubicInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

@Component({
  selector: 'app-harta',
  imports: [FoaieJos, FormularLoc, Logo, Navigare, PanouJurnal, PanouStraturi, PlayerCalatorie],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './harta.html',
  styleUrl: './harta.scss',
  host: {
    '[class.alege-punct]': 'adaugare() && !punctNou()',
    '(document:keydown.escape)': 'escape()',
  },
})
export class Harta {
  protected readonly ecran = inject(StareEcran);
  private readonly jurnal = inject(Jurnal);
  private readonly elementHarta = viewChild<ElementRef<ArcgisMap>>('elementHarta');
  private readonly elementGlob = viewChild<ElementRef<ArcgisScene>>('elementGlob');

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
  private readonly locNou = stratLocNou();

  protected readonly harta = new ArcGISMap({
    layers: [
      this.tari,
      this.judete,
      stratGranitaRomania(),
      this.traseu,
      this.dorinte,
      this.locuri,
      this.locNou,
    ],
    // in 3D, fara basemap, globul are culoarea marii; in 2D ground-ul e ignorat
    ground: new Ground({ surfaceColor: CULORI.mare }),
  });
  protected readonly fundal = new ColorBackground({ color: CULORI.mare });
  protected readonly proiectie = SpatialReference.WebMercator;
  protected readonly extindere = ROMANIA;
  // pe scara, nu pe zoom: fara fundal cu tile-uri (Atlas) nu exista niveluri de zoom si minZoom e ignorat
  protected readonly constrangeri = {
    minScale: SCARA_2D.min,
    maxScale: SCARA_2D.max,
    rotationEnabled: false,
    // fara salt la nivelul intreg: altfel pasul bland al rotitei devine x2 cu un fundal cu tile-uri
    snapToZoom: false,
  };
  // globul e vederea de ansamblu: zoom pana la nivelul Romaniei, detaliile sunt in 2D
  protected readonly constrangeriGlob = {
    altitude: { min: ALTITUDINE_GLOB.min, max: ALTITUDINE_GLOB.max },
  };
  protected readonly mediuGlob = {
    background: { type: 'color' as const, color: CULORI.hartie },
    starsEnabled: false,
    atmosphereEnabled: false,
    lighting: { type: 'virtual' as const },
  };

  protected readonly stareFoaie = signal<StareFoaie>('ascuns');
  protected readonly inaltimeFoaie = signal(INALTIME_ASCUNS);
  protected readonly selectat = signal<Loc | null>(null);
  protected readonly pozitie = signal<PozitieEcran | null>(null);
  // punctul unde e desenat inelul; aluneca de la locul vechi la cel nou
  private readonly punctInel = signal<PunctGeo | null>(null);
  protected readonly inMiscare = signal(false);
  private cadru: number | null = null;
  protected readonly vedere = signal<'2d' | '3d'>('2d');
  // globul se creeaza la prima trecere in 3D, apoi ramane in pagina (ascuns in 2D)
  protected readonly globPornit = signal(false);
  protected readonly globSeIncarca = signal(false);
  protected punctPornireGlob: Viewpoint | undefined;

  protected readonly adaugare = signal(false);
  protected readonly punctNou = signal<PunctGeo | null>(null);
  protected readonly mesaj = signal<string | null>(null);
  private cronometruMesaj: ReturnType<typeof setTimeout> | null = null;
  private readonly butonAdauga = viewChild<ElementRef<HTMLButtonElement>>('butonAdauga');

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
    const latimeEcran = this.vedereActiva()?.clientWidth ?? 0;
    // langa pin, in dreapta sau in stanga; daca nu incape nicaieri, in zona libera dintre
    // panoul jurnalului si controalele hartii
    const minX = this.padding().left;
    const maxX = latimeEcran - 80 - LATIME_CARD;
    const dreapta = p.x + DISTANTA_CARD;
    const stanga = p.x - DISTANTA_CARD - LATIME_CARD;
    const x =
      dreapta <= maxX ? dreapta : stanga >= minX ? stanga : Math.max(minX, Math.min(dreapta, maxX));
    const cardLaDreapta = x >= p.x;
    const liniaX = cardLaDreapta ? p.x + 14 : x + LATIME_CARD;
    return {
      loc,
      eticheta: [ETICHETE_CATEGORII[loc.categorie], loc.judet ?? loc.tara].join(' · '),
      data: formatData(loc.data_vizita),
      x,
      y: p.y,
      liniaX,
      liniaLatime: Math.max(0, cardLaDreapta ? x - liniaX : p.x - 14 - liniaX),
      pin: p,
    };
  });

  private readonly urmariri: { remove(): void }[] = [];

  constructor() {
    effect(() => this.aplicaStraturi(this.straturi(), this.vedere()));
    effect(() => void inlocuiesteSursa(this.locuri, graficeLocuri(this.jurnal.locuri())));
    effect(() => void inlocuiesteSursa(this.dorinte, graficeDorinte(this.jurnal.dorinte())));
    effect(() => {
      this.locNou.removeAll();
      this.locNou.addMany(graficeLocNou(this.punctNou()));
    });
    effect(() => {
      const id = this.calatorie()?.id;
      const opriri = this.opriri();
      void this.deseneazaTraseu(id, opriri);
    });
    inject(DestroyRef).onDestroy(() => {
      this.urmariri.forEach((u) => u.remove());
      if (this.cadruRotita !== null) {
        cancelAnimationFrame(this.cadruRotita);
      }
      this.opresteAlunecarea();
      if (this.cronometruMesaj) {
        clearTimeout(this.cronometruMesaj);
      }
    });
  }

  private vedereActiva(): ElementVedere | undefined {
    return (this.vedere() === '3d' ? this.elementGlob() : this.elementHarta())?.nativeElement;
  }

  // inelul si cardul urmaresc pin-ul la fiecare cadru, si in timpul animatiilor goTo
  protected vederePregatita(element: ElementVedere): void {
    const view = element.view;
    if (!view || !element.ready) {
      return;
    }
    // pe glob extent-ul se recalculeaza scump la fiecare cadru; camera e doar citita
    const urmarit = view.type === '3d' ? (): unknown => view.camera : (): unknown => view.extent;
    this.urmariri.push(
      watch(urmarit, () => {
        if (this.punctInel()) {
          this.actualizeazaPozitie();
        }
      }),
    );
    // zoom-ul la rotita e al nostru in ambele vederi: bland in 2D, rapid pe glob, fara inertie
    const fel = view.type;
    this.urmariri.push(
      view.on('mouse-wheel', (e) => {
        e.stopPropagation();
        e.native.preventDefault();
        this.adunaRotita(element, fel, e);
      }),
    );
  }

  private tintaRotita: { scara: number; centru: Point; cand: number } | null = null;
  private rotitaAdunata: { x: number; y: number; deltaY: number } | null = null;
  private cadruRotita: number | null = null;

  // un mouse trimite zeci de evenimente pe secunda: se aduna si se aplica o data pe cadru
  private adunaRotita(
    element: ElementVedere,
    fel: '2d' | '3d',
    e: { x: number; y: number; deltaY: number },
  ): void {
    const r = this.rotitaAdunata;
    this.rotitaAdunata = { x: e.x, y: e.y, deltaY: (r?.deltaY ?? 0) + e.deltaY };
    if (this.cadruRotita !== null) {
      return;
    }
    this.cadruRotita = requestAnimationFrame(() => {
      this.cadruRotita = null;
      const adunat = this.rotitaAdunata;
      this.rotitaAdunata = null;
      if (adunat && adunat.deltaY !== 0) {
        const deltaY = Math.max(
          -DELTA_MAXIM_PE_CADRU,
          Math.min(DELTA_MAXIM_PE_CADRU, adunat.deltaY),
        );
        this.zoomRotita(element, fel, { ...adunat, deltaY });
      }
    });
  }

  private zoomRotita(
    element: ElementVedere,
    fel: '2d' | '3d',
    e: { x: number; y: number; deltaY: number },
  ): void {
    const view = element.view;
    if (!view?.center) {
      return;
    }
    const { pas, scara: limite } = ROTITA[fel];
    const acum = performance.now();
    // evenimentele rapide se aduna pe tinta anterioara, nu pe pozitia din mijlocul animatiei
    const tinta =
      this.tintaRotita && acum - this.tintaRotita.cand < DURATA_ROTITA_MS + 50
        ? this.tintaRotita
        : { scara: view.scale, centru: view.center.clone() };
    const scara = Math.min(
      limite.max,
      Math.max(limite.min, tinta.scara * pas ** (e.deltaY / DELTA_CLIC)),
    );
    const factor = scara / tinta.scara;
    // punctul de sub cursor ramane pe loc (in coordonatele hartii, Web Mercator)
    const sub = view.toMap({ x: e.x, y: e.y });
    const centru = sub
      ? new Point({
          x: sub.x + (tinta.centru.x - sub.x) * factor,
          y: sub.y + (tinta.centru.y - sub.y) * factor,
          spatialReference: view.spatialReference,
        })
      : tinta.centru;
    this.tintaRotita = { scara, centru, cand: acum };
    void element
      .goTo({ center: centru, scale: scara }, { duration: DURATA_ROTITA_MS, easing: 'ease-out' })
      .catch(() => undefined);
  }

  protected async comutaVedere(): Promise<void> {
    const activa = this.vedereActiva();
    const centru = activa?.view?.center?.clone();
    const scara = activa?.viewpoint?.scale;
    if (this.vedere() === '3d') {
      const harta = this.elementHarta()?.nativeElement;
      if (harta && centru && scara) {
        harta.viewpoint = new Viewpoint({
          targetGeometry: centru,
          scale: scara / factorMercator(centru),
        });
      }
      this.vedere.set('2d');
      this.actualizeazaPozitie();
      return;
    }
    const tinta =
      centru && scara
        ? new Viewpoint({ targetGeometry: centru, scale: scara * factorMercator(centru) })
        : undefined;
    if (!this.globPornit()) {
      this.globSeIncarca.set(true);
      try {
        await import('@arcgis/map-components/components/arcgis-scene');
      } catch {
        this.globSeIncarca.set(false);
        this.arataMesaj('Nu am putut încărca globul. Verifică conexiunea și încearcă din nou.');
        return;
      }
      this.punctPornireGlob = tinta;
      this.globPornit.set(true);
    } else if (tinta) {
      const glob = this.elementGlob()?.nativeElement;
      if (glob) {
        glob.viewpoint = tinta;
      }
    }
    this.vedere.set('3d');
    this.actualizeazaPozitie();
  }

  protected globGata(element: ElementVedere): void {
    this.globSeIncarca.set(false);
    if (element.ready && this.punctPornireGlob) {
      element.viewpoint = this.punctPornireGlob;
    }
    this.vederePregatita(element);
    this.actualizeazaPozitie();
  }

  protected alege(loc: Loc): void {
    this.selectat.set(loc);
    this.alunecaInel(loc);
    const harta = this.vedereActiva();
    if (!harta) {
      return;
    }
    const punct = new Point({ longitude: loc.lon, latitude: loc.lat });
    const scara = harta.view?.scale ?? SCARA_APROPIERE;
    const departe = scara > SCARA_APROPIERE;
    void harta
      .goTo(
        { target: punct, scale: departe ? SCARA_APROPIERE : scara },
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
    const harta = this.vedereActiva();
    if (!harta) {
      return;
    }
    if (this.adaugare()) {
      const { longitude, latitude } = e.detail.mapPoint ?? {};
      if (longitude != null && latitude != null) {
        this.punctNou.set({ lon: longitude, lat: latitude });
        if (this.ecran.esteTelefon() && this.stareFoaie() === 'ascuns') {
          this.stareFoaie.set('jumatate');
        }
      }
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
    const harta = this.vedereActiva();
    if (!punct || !harta?.view) {
      this.pozitie.set(null);
      return;
    }
    const p = harta.view.toScreen(new Point({ longitude: punct.lon, latitude: punct.lat }));
    this.pozitie.set(p ? { x: p.x, y: p.y } : null);
  }

  // pe glob fundalul e mereu Atlas: un fundal cu tile-uri se reincarca la fiecare zoom si sacadeaza
  private aplicaStraturi(s: StareStraturi, vedere: '2d' | '3d'): void {
    const vizitate = this.jurnal.vizitate();
    const fundal: FelFundal = vedere === '3d' ? 'atlas' : s.fundal;
    const peFundal = fundal !== 'atlas';
    this.locuri.visible = s.locuri;
    this.dorinte.visible = s.dorinte;
    this.traseu.visible = s.traseu;
    this.tari.renderer = rendererTari(s.tari ? vizitate.tari : [], peFundal);
    this.judete.renderer = rendererJudete(s.judete ? vizitate.judete : [], peFundal);
    this.judete.effect = peFundal ? null : UMBRA_ROMANIA;
    if (fundal !== this.fundalAplicat) {
      this.harta.basemap = creeazaFundal(fundal);
      this.fundalAplicat = fundal;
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

  protected incepeAdaugare(): void {
    this.inchideCard();
    this.mesaj.set(null);
    this.panouStraturi.set(false);
    this.punctNou.set(null);
    this.adaugare.set(true);
    if (this.ecran.esteTelefon()) {
      this.stareFoaie.set('ascuns');
    }
  }

  protected opresteAdaugare(): void {
    this.adaugare.set(false);
    this.punctNou.set(null);
    setTimeout(() => this.butonAdauga()?.nativeElement.focus());
  }

  protected folosesteCentrul(): void {
    const centru = this.vedereActiva()?.view?.center;
    if (centru?.longitude != null && centru.latitude != null) {
      this.punctNou.set({ lon: centru.longitude, lat: centru.latitude });
    }
  }

  protected locSalvat(loc: Loc): void {
    this.adaugare.set(false);
    this.punctNou.set(null);
    const locuri = this.jurnal.locuri();
    const primul = (cod: keyof Loc) =>
      loc[cod] !== null && locuri.filter((l) => l[cod] === loc[cod]).length === 1;
    this.arataMesaj(
      primul('judet_cod')
        ? `Primul loc din ${loc.judet}: județul e acum colorat pe hartă.`
        : primul('tara_cod')
          ? `Primul loc din ${loc.tara}: țara e acum colorată pe hartă.`
          : 'Locul a fost salvat.',
    );
    this.alege(loc);
  }

  private arataMesaj(text: string): void {
    if (this.cronometruMesaj) {
      clearTimeout(this.cronometruMesaj);
    }
    this.mesaj.set(text);
    this.cronometruMesaj = setTimeout(() => this.mesaj.set(null), DURATA_MESAJ_MS);
  }

  protected escape(): void {
    if (this.adaugare()) {
      this.opresteAdaugare();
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
    const harta = this.vedereActiva();
    if (harta) {
      const scara = (harta.view?.scale ?? 0) / 2 ** pas;
      void harta.goTo({ scale: scara }, { duration: 250 }).catch(() => undefined);
    }
  }

  protected acasa(): void {
    void this.vedereActiva()
      ?.goTo(ROMANIA, { duration: 400 })
      .catch(() => undefined);
  }
}
