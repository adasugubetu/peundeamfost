import { Routes } from '@angular/router';

// Lazy loading: ArcGIS e mare si nu trebuie descarcat pe paginile fara harta.
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'harta' },
  {
    path: 'harta',
    title: 'Hartă · PeUndeAmFost',
    loadComponent: () => import('./pages/harta/harta').then((m) => m.Harta),
  },
  {
    path: 'calatorii',
    title: 'Călătorii · PeUndeAmFost',
    loadComponent: () => import('./pages/calatorii/calatorii').then((m) => m.Calatorii),
  },
  {
    path: 'catalog',
    title: 'Catalog · PeUndeAmFost',
    loadComponent: () => import('./pages/catalog/catalog').then((m) => m.Catalog),
  },
  {
    path: 'dashboard',
    title: 'Dashboard · PeUndeAmFost',
    loadComponent: () => import('./pages/dashboard/dashboard').then((m) => m.Dashboard),
  },
  {
    path: 'prieteni',
    title: 'Prieteni · PeUndeAmFost',
    loadComponent: () => import('./pages/prieteni/prieteni').then((m) => m.Prieteni),
  },
  {
    path: 'admin',
    title: 'Administrare · PeUndeAmFost',
    loadComponent: () => import('./pages/admin/admin').then((m) => m.Admin),
  },
  {
    path: 'harti-publice',
    title: 'Hărți publice · PeUndeAmFost',
    loadComponent: () => import('./pages/harti-publice/harti-publice').then((m) => m.HartiPublice),
  },
  {
    path: 'autentificare',
    title: 'Autentificare · PeUndeAmFost',
    loadComponent: () => import('./pages/autentificare/autentificare').then((m) => m.Autentificare),
  },
  {
    path: 'despre',
    title: 'Despre · PeUndeAmFost',
    loadComponent: () => import('./pages/despre/despre').then((m) => m.Despre),
  },
  {
    path: '**',
    title: 'Pagina nu există · PeUndeAmFost',
    loadComponent: () =>
      import('./pages/pagina-negasita/pagina-negasita').then((m) => m.PaginaNegasita),
  },
];
