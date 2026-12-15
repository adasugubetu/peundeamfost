import Basemap from '@arcgis/core/Basemap';
import Graphic from '@arcgis/core/Graphic';
import Polyline from '@arcgis/core/geometry/Polyline';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer';
import GeoJSONLayer from '@arcgis/core/layers/GeoJSONLayer';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer';
import OpenStreetMapLayer from '@arcgis/core/layers/OpenStreetMapLayer';
import SimpleRenderer from '@arcgis/core/renderers/SimpleRenderer';
import UniqueValueRenderer from '@arcgis/core/renderers/UniqueValueRenderer';
import SimpleFillSymbol from '@arcgis/core/symbols/SimpleFillSymbol';
import SimpleLineSymbol from '@arcgis/core/symbols/SimpleLineSymbol';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol';
import { environment } from '../../../environments/environment';
import { Dorinta, Loc } from '../../date/modele';
import { CULORI } from './culori';
import { FelFundal } from './optiuni-straturi';

const umplere = (culoare: string, contur: string, latime: number) =>
  new SimpleFillSymbol({ color: culoare, outline: { color: contur, width: latime } });

// Pe un basemap, tarile si judetele raman doar contur + culoarea celor vazute.
// Tarile se potrivesc dupa ISO3, ca in API: unele tari nu au cod ISO2 (Kosovo, Somaliland).
export function rendererTari(tariVizitate: string[], peFundal: boolean): UniqueValueRenderer {
  return new UniqueValueRenderer({
    field: 'cod_iso3',
    defaultSymbol: peFundal
      ? umplere(CULORI.transparent, CULORI.transparent, 0)
      : umplere(CULORI.vecin, CULORI.vecinLinie, 0.6),
    uniqueValueInfos: tariVizitate
      .filter((cod) => cod !== 'ROU')
      .map((cod) => ({
        value: cod,
        symbol: umplere(
          peFundal ? CULORI.vizitatPeFundal : CULORI.vizitatTara,
          CULORI.vecinLinie,
          0.6,
        ),
      })),
  });
}

export function rendererJudete(judeteVizitate: string[], peFundal: boolean): UniqueValueRenderer {
  return new UniqueValueRenderer({
    field: 'cod_iso',
    defaultSymbol: umplere(
      peFundal ? CULORI.transparent : CULORI.romania,
      peFundal ? CULORI.judetLiniePeFundal : CULORI.judetLinie,
      0.6,
    ),
    uniqueValueInfos: judeteVizitate.map((cod) => ({
      value: cod,
      symbol: umplere(
        peFundal ? CULORI.vizitatPeFundal : CULORI.vizitat,
        peFundal ? CULORI.judetLiniePeFundal : CULORI.judetLinie,
        0.6,
      ),
    })),
  });
}

// umbra de sub Romania, ca o foaie asezata pe harta
export const UMBRA_ROMANIA = `drop-shadow(0px 4px 0px ${CULORI.umbra})`;

export function stratTari(): GeoJSONLayer {
  return new GeoJSONLayer({
    url: '/date/tari.geojson',
    title: 'Țări',
    copyright: 'Natural Earth',
    outFields: ['cod_iso3', 'nume_ro'],
    popupEnabled: false,
  });
}

// Feature Service-ul cu județele (hosted feature layer în ArcGIS Online, privat):
// se citește cu cheia API din environment.local.ts, care are acces doar la acest element.
export const URL_FEATURE_SERVICE_JUDETE =
  'https://services8.arcgis.com/UHntbLzYIvSTPPHn/arcgis/rest/services/PeUndeAmFost_-_Judete_Romania/FeatureServer/0';

// Cu cheie: județele vin din Feature Service. Fără cheie: din copia locală (public/date),
// ca aplicația să meargă și fără cont ArcGIS. Ambele au câmpurile cod_iso și nume.
export function stratJudete(): FeatureLayer | GeoJSONLayer {
  if (environment.cheieArcgis.trim() !== '') {
    return new FeatureLayer({
      url: URL_FEATURE_SERVICE_JUDETE,
      title: 'Județe',
      copyright: 'geoBoundaries',
      outFields: ['cod_iso', 'nume', 'regiune'],
      popupEnabled: false,
      // serviciul publicat are limite de scară implicite; județele trebuie să se vadă la orice zoom
      minScale: 0,
      maxScale: 0,
    });
  }
  return new GeoJSONLayer({
    url: '/date/judete.geojson',
    title: 'Județe',
    copyright: 'geoBoundaries',
    outFields: ['cod_iso', 'nume'],
    popupEnabled: false,
  });
}

export function stratGranitaRomania(): GeoJSONLayer {
  return new GeoJSONLayer({
    url: '/date/romania.geojson',
    title: 'Granița României',
    renderer: new SimpleRenderer({
      symbol: new SimpleLineSymbol({ color: CULORI.granita, width: 1.2, join: 'round' }),
    }),
    popupEnabled: false,
    listMode: 'hide',
  });
}

export function stratTraseu(): GraphicsLayer {
  return new GraphicsLayer({ title: 'Traseu', listMode: 'hide' });
}

// linia vine de la server (arce de cerc mare) sau, fara ea, din opriri legate drept
export function graficeTraseu(trasee: number[][][]): Graphic[] {
  if (!trasee.some((t) => t.length > 1)) {
    return [];
  }
  const linie = new Polyline({ paths: trasee, spatialReference: { wkid: 4326 } });
  // contur deschis dedesubt, ca linia sa se vada si pe judetele verzi
  return [
    new Graphic({
      geometry: linie,
      symbol: new SimpleLineSymbol({ color: CULORI.traseuContur, width: 3.5, cap: 'round' }),
    }),
    new Graphic({
      geometry: linie,
      symbol: new SimpleLineSymbol({
        color: CULORI.traseu,
        width: 2,
        style: 'dash',
        cap: 'round',
      }),
    }),
  ];
}

// Straturi client-side: se creeaza goale, apoi sursa se inlocuieste cand se schimba datele.
// `oid` e al stratului; `id` e id-ul din BD, folosit la hitTest.
function stratPuncte(
  title: string,
  extra: { name: string; type: 'string' }[],
  renderer: SimpleRenderer,
) {
  return new FeatureLayer({
    title,
    source: [],
    objectIdField: 'oid',
    fields: [
      { name: 'oid', type: 'oid' },
      { name: 'id', type: 'integer' },
      { name: 'nume', type: 'string' },
      ...extra,
    ],
    outFields: ['*'],
    geometryType: 'point',
    spatialReference: { wkid: 4326 },
    renderer,
    popupEnabled: false,
  });
}

export function stratDorinte(): FeatureLayer {
  return stratPuncte(
    'Vreau să merg',
    [{ name: 'judet', type: 'string' }],
    new SimpleRenderer({
      symbol: new SimpleMarkerSymbol({
        size: 11,
        color: CULORI.dorintaUmplere,
        outline: { color: CULORI.dorinta, width: 2 },
      }),
    }),
  );
}

export function stratLocuri(): FeatureLayer {
  return stratPuncte(
    'Locuri',
    [],
    new SimpleRenderer({
      symbol: new SimpleMarkerSymbol({
        size: 12,
        color: CULORI.accent,
        outline: { color: CULORI.suprafata, width: 2 },
      }),
    }),
  );
}

export function stratLocNou(): GraphicsLayer {
  return new GraphicsLayer({ title: 'Loc nou', listMode: 'hide' });
}

// punctul ales inainte de salvare: pin-ul obisnuit, cu un halou care il deosebeste
export function graficeLocNou(punct: { lon: number; lat: number } | null): Graphic[] {
  if (!punct) {
    return [];
  }
  const geometrie = { type: 'point' as const, longitude: punct.lon, latitude: punct.lat };
  return [
    new Graphic({
      geometry: geometrie,
      symbol: new SimpleMarkerSymbol({
        size: 30,
        color: CULORI.halouNou,
        outline: { color: CULORI.accent, width: 1.5 },
      }),
    }),
    new Graphic({
      geometry: geometrie,
      symbol: new SimpleMarkerSymbol({
        size: 14,
        color: CULORI.accent,
        outline: { color: CULORI.suprafata, width: 2 },
      }),
    }),
  ];
}

export const graficeLocuri = (locuri: Loc[]): Graphic[] =>
  locuri.map(
    (l) =>
      new Graphic({
        geometry: { type: 'point', longitude: l.lon, latitude: l.lat },
        attributes: { id: l.id, nume: l.nume },
      }),
  );

export const graficeDorinte = (dorinte: Dorinta[]): Graphic[] =>
  dorinte.map(
    (d) =>
      new Graphic({
        geometry: { type: 'point', longitude: d.lon, latitude: d.lat },
        attributes: { id: d.id, nume: d.nume, judet: d.judet },
      }),
  );

const cozi = new WeakMap<FeatureLayer, Promise<void>>();

// editarile pe acelasi strat se fac pe rand, altfel o stergere poate prinde grafice inca neadaugate
export function inlocuiesteSursa(strat: FeatureLayer, grafice: Graphic[]): Promise<void> {
  const urmator = (cozi.get(strat) ?? Promise.resolve())
    .catch(() => undefined)
    .then(async () => {
      await strat.load();
      const { features } = await strat.queryFeatures();
      if (features.length || grafice.length) {
        await strat.applyEdits({ deleteFeatures: features, addFeatures: grafice });
      }
    });
  cozi.set(strat, urmator);
  return urmator;
}

// Modern Antique vine din serviciul de stiluri ArcGIS si merge doar cu cheie API.
export function creeazaFundal(fel: FelFundal): Basemap | null {
  switch (fel) {
    case 'antic':
      return new Basemap({ style: { id: 'arcgis/modern-antique', language: 'ro' } });
    case 'osm':
      return new Basemap({ baseLayers: [new OpenStreetMapLayer()], title: 'OpenStreetMap' });
    default:
      return null;
  }
}
