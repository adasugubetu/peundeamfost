// Importat doar din pagina Harta (chunk lazy): ArcGIS e mare si nu poate rula in jsdom.
import esriConfig from '@arcgis/core/config';
import '@arcgis/map-components/components/arcgis-map';
import '@arcgis/map-components/components/arcgis-zoom';
import '@arcgis/map-components/components/arcgis-home';
import { environment } from './environments/environment';

// O cheie invalida face sa esueze toate cererile ArcGIS, deci o setam doar daca exista.
if (environment.cheieArcgis) {
  esriConfig.apiKey = environment.cheieArcgis;
}
