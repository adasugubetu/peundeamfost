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
import { Dorinta, Loc } from '../../date/modele';
import { CULORI } from './culori';
import { FelFundal } from './optiuni-straturi';

const umplere = (culoare: string, contur: string, latime: number) =>
  new SimpleFillSymbol({ color: culoare, outline: { color: contur, width: latime } });

// Pe un basemap, tarile si judetele raman doar contur + culoarea celor vazute.
export function rendererTari(tariVizitate: string[], peFundal: boolean): UniqueValueRenderer {
  return new UniqueValueRenderer({
    field: 'cod_iso2',
    defaultSymbol: peFundal
      ? umplere(CULORI.transparent, CULORI.transparent, 0)
      : umplere(CULORI.vecin, CULORI.vecinLinie, 0.6),
    uniqueValueInfos: tariVizitate
      .filter((cod) => cod !== 'RO')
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
    outFields: ['cod_iso2', 'nume_ro'],
    popupEnabled: false,
  });
}

export function stratJudete(): GeoJSONLayer {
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

export function stratTraseu(opriri: Loc[]): GraphicsLayer {
  const strat = new GraphicsLayer({ title: 'Traseu', listMode: 'hide' });
  if (opriri.length > 1) {
    const linie = new Polyline({
      paths: [opriri.map((l) => [l.lon, l.lat])],
      spatialReference: { wkid: 4326 },
    });
    // contur deschis dedesubt, ca linia sa se vada si pe judetele verzi
    strat.addMany([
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
    ]);
  }
  return strat;
}

export function stratDorinte(dorinte: Dorinta[]): FeatureLayer {
  return new FeatureLayer({
    title: 'Vreau să merg',
    source: dorinte.map(
      (d) =>
        new Graphic({
          geometry: { type: 'point', longitude: d.lon, latitude: d.lat },
          attributes: { id: d.id, nume: d.nume, judet: d.judet },
        }),
    ),
    objectIdField: 'id',
    fields: [
      { name: 'id', type: 'oid' },
      { name: 'nume', type: 'string' },
      { name: 'judet', type: 'string' },
    ],
    geometryType: 'point',
    spatialReference: { wkid: 4326 },
    renderer: new SimpleRenderer({
      symbol: new SimpleMarkerSymbol({
        size: 11,
        color: CULORI.dorintaUmplere,
        outline: { color: CULORI.dorinta, width: 2 },
      }),
    }),
    popupEnabled: false,
  });
}

export function stratLocuri(locuri: Loc[]): FeatureLayer {
  return new FeatureLayer({
    title: 'Locuri',
    source: locuri.map(
      (l) =>
        new Graphic({
          geometry: { type: 'point', longitude: l.lon, latitude: l.lat },
          attributes: { id: l.id, nume: l.nume },
        }),
    ),
    objectIdField: 'id',
    fields: [
      { name: 'id', type: 'oid' },
      { name: 'nume', type: 'string' },
    ],
    geometryType: 'point',
    spatialReference: { wkid: 4326 },
    renderer: new SimpleRenderer({
      symbol: new SimpleMarkerSymbol({
        size: 12,
        color: CULORI.accent,
        outline: { color: CULORI.suprafata, width: 2 },
      }),
    }),
    popupEnabled: false,
  });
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
