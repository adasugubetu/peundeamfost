export const FUNDAL_ARCGIS = 'arcgis/modern-antique';

export type FelFundal = typeof FUNDAL_ARCGIS | 'osm';

// Fara cheie API stilurile ArcGIS nu se incarca; OSM merge fara cheie.
export function alegeFundal(cheie: string): FelFundal {
  return cheie.trim() ? FUNDAL_ARCGIS : 'osm';
}

// Romania, cu o margine mica (WGS84).
export const EXTINDERE_ROMANIA = { xmin: 20.0, ymin: 43.5, xmax: 30.0, ymax: 48.4 } as const;
