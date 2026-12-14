export type StareFoaie = 'ascuns' | 'jumatate' | 'tot';

// In starea "ascuns" raman vizibile manerul si titlurile tab-urilor.
export const INALTIME_ASCUNS = 96;
// In starea "tot" ramane o fasie de harta deasupra, ca sa se vada ca e tot pe harta.
const FASIE_HARTA = 56;

export function inaltimePentru(stare: StareFoaie, container: number): number {
  switch (stare) {
    case 'ascuns':
      return INALTIME_ASCUNS;
    case 'jumatate':
      return Math.max(INALTIME_ASCUNS, Math.round(container / 2));
    case 'tot':
      return Math.max(INALTIME_ASCUNS, container - FASIE_HARTA);
  }
}

export function ceaMaiApropiata(inaltime: number, container: number): StareFoaie {
  const stari: StareFoaie[] = ['ascuns', 'jumatate', 'tot'];
  return stari.reduce((best, s) =>
    Math.abs(inaltimePentru(s, container) - inaltime) <
    Math.abs(inaltimePentru(best, container) - inaltime)
      ? s
      : best,
  );
}

export function urmatoareaStare(stare: StareFoaie): StareFoaie {
  return stare === 'ascuns' ? 'jumatate' : stare === 'jumatate' ? 'tot' : 'ascuns';
}
