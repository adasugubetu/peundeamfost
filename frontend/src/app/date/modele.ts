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
  tara_cod: string | null;
  tara: string | null;
  judet_cod: string | null;
  judet: string | null;
  lon: number;
  lat: number;
}

// ce trimite formularul; tara si judetul le calculeaza BD din punct
export interface LocNou {
  nume: string;
  categorie: Categorie;
  lon: number;
  lat: number;
  nota: string | null;
  rating: number | null;
  data_vizita: string | null;
  calatorie_id: number | null;
}

export interface Dorinta {
  id: number;
  nume: string;
  categorie: Categorie;
  tara?: string | null;
  judet: string | null;
  lon: number;
  lat: number;
}

export interface Calatorie {
  id: number;
  titlu: string;
  data_inceput: string | null;
  data_sfarsit: string | null;
  nr_locuri?: number;
  km?: number;
}

export type Rol = 'user' | 'admin';

export interface Utilizator {
  id: number;
  email: string;
  nume_afisat: string;
  rol: Rol;
  vizibilitate_harta: 'privat' | 'prieteni' | 'public';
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
