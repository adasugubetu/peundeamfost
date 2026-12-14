// Forma datelor din contractul API (4.3); punctul vine ca geometrie GeoJSON, aici e desfacut in lon/lat.

export type Categorie =
  | 'oras'
  | 'natura'
  | 'varf'
  | 'castel'
  | 'monument'
  | 'muzeu'
  | 'religios'
  | 'plaja'
  | 'restaurant'
  | 'cazare'
  | 'altele';

export interface Loc {
  id: number;
  nume: string;
  categorie: Categorie;
  nota: string | null;
  rating: number | null;
  data_vizita: string | null;
  calatorie_id: number | null;
  ordine: number | null;
  cod_tara: string;
  cod_judet: string | null;
  judet: string | null;
  lon: number;
  lat: number;
}

export interface Dorinta {
  id: number;
  nume: string;
  categorie: Categorie;
  judet: string | null;
  lon: number;
  lat: number;
}

export interface Calatorie {
  id: number;
  titlu: string;
  data_inceput: string;
  data_sfarsit: string;
}

export const ETICHETE_CATEGORII: Record<Categorie, string> = {
  oras: 'oraș',
  natura: 'natură',
  varf: 'vârf',
  castel: 'castel',
  monument: 'monument',
  muzeu: 'muzeu',
  religios: 'lăcaș de cult',
  plaja: 'plajă',
  restaurant: 'restaurant',
  cazare: 'cazare',
  altele: 'altele',
};
