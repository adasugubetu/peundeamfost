export type IdTab = 'locuri' | 'calatorii' | 'catalog' | 'recomandari';

export interface TabPanou {
  id: IdTab;
  titlu: string;
  icon: string;
  gol: { titlu: string; text: string };
}

export const TABURI: readonly TabPanou[] = [
  {
    id: 'locuri',
    titlu: 'Locuri',
    icon: 'pin-tear',
    gol: {
      titlu: 'Niciun loc încă',
      text: 'Apasă „Adaugă loc” și alege punctul pe hartă. Țara și județul se colorează singure.',
    },
  },
  {
    id: 'calatorii',
    titlu: 'Călătorii',
    icon: 'route-to',
    gol: {
      titlu: 'Nicio călătorie încă',
      text: 'Grupează locurile într-o călătorie ca să-i vezi traseul și distanța pe hartă.',
    },
  },
  {
    id: 'catalog',
    titlu: 'Catalog',
    icon: 'flag',
    gol: {
      titlu: 'Obiective turistice',
      text: 'Obiectivele apar pe hartă. Deschide unul și bifează „Am fost” sau „Vreau să merg”.',
    },
  },
  {
    id: 'recomandari',
    titlu: 'Recomandări',
    icon: 'lightbulb',
    gol: {
      titlu: 'Nicio recomandare încă',
      text: 'După ce adaugi câteva locuri, aici apar obiective din apropiere pe care nu le-ai bifat.',
    },
  },
];
