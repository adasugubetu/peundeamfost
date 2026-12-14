import '../../../arcgis';
import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import Basemap from '@arcgis/core/Basemap';
import Extent from '@arcgis/core/geometry/Extent';
import OpenStreetMapLayer from '@arcgis/core/layers/OpenStreetMapLayer';
import { environment } from '../../../environments/environment';
import { alegeFundal, EXTINDERE_ROMANIA } from './fundal';

function creeazaFundal(): Basemap | string {
  const fel = alegeFundal(environment.cheieArcgis);
  if (fel !== 'osm') {
    return fel;
  }
  return new Basemap({ baseLayers: [new OpenStreetMapLayer()], title: 'OpenStreetMap' });
}

@Component({
  selector: 'app-harta',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './harta.html',
  styleUrl: './harta.scss',
})
export class Harta {
  protected readonly fundal = creeazaFundal();
  protected readonly extindere = new Extent({
    ...EXTINDERE_ROMANIA,
    spatialReference: { wkid: 4326 },
  });
}
