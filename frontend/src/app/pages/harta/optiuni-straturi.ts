export type FelFundal = 'atlas' | 'antic' | 'osm';

export interface StareStraturi {
  fundal: FelFundal;
  locuri: boolean;
  dorinte: boolean;
  traseu: boolean;
  judete: boolean;
  tari: boolean;
}

export type StratComutabil = Exclude<keyof StareStraturi, 'fundal'>;

export const STARE_INITIALA: StareStraturi = {
  fundal: 'atlas',
  locuri: true,
  dorinte: true,
  traseu: true,
  judete: true,
  tari: true,
};

export const STRATURI: readonly { cheie: StratComutabil; eticheta: string }[] = [
  { cheie: 'locuri', eticheta: 'Locuri vizitate' },
  { cheie: 'dorinte', eticheta: 'Vreau să merg' },
  { cheie: 'traseu', eticheta: 'Traseul călătoriei' },
  { cheie: 'judete', eticheta: 'Județe văzute' },
  { cheie: 'tari', eticheta: 'Țări văzute' },
];

export const FUNDALURI: readonly {
  fel: FelFundal;
  eticheta: string;
  descriere: string;
  cereCheie: boolean;
}[] = [
  { fel: 'atlas', eticheta: 'Atlas', descriere: 'Țări și județe, fără străzi', cereCheie: false },
  {
    fel: 'antic',
    eticheta: 'Modern Antique',
    descriere: 'Hartă ArcGIS în tonuri de hârtie',
    cereCheie: true,
  },
  { fel: 'osm', eticheta: 'OpenStreetMap', descriere: 'Străzi și localități', cereCheie: false },
];

// Starea salvata poate fi veche sau stricata: pastram doar campurile valide.
export function citesteStare(text: string | null, areCheie: boolean): StareStraturi {
  let salvat: Record<string, unknown> = {};
  try {
    const valoare: unknown = JSON.parse(text ?? '{}');
    if (valoare && typeof valoare === 'object') {
      salvat = valoare as Record<string, unknown>;
    }
  } catch {
    return { ...STARE_INITIALA };
  }
  const stare = { ...STARE_INITIALA };
  for (const { cheie } of STRATURI) {
    if (typeof salvat[cheie] === 'boolean') {
      stare[cheie] = salvat[cheie];
    }
  }
  const fundal = FUNDALURI.find((f) => f.fel === salvat['fundal']);
  if (fundal && (areCheie || !fundal.cereCheie)) {
    stare.fundal = fundal.fel;
  }
  return stare;
}
