import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { Sesiune } from './sesiune';

// Garzile ascund doar interfata; serverul verifica tokenul si rolul la fiecare cerere.
// Cu datele mock nu exista server, deci nici autentificare.

export const doarAutentificat: CanActivateFn = (_ruta, stare) => {
  if (environment.folosesteMock || inject(Sesiune).autentificat()) {
    return true;
  }
  return inject(Router).createUrlTree(['/autentificare'], { queryParams: { inapoi: stare.url } });
};

export const doarAdmin: CanActivateFn = (_ruta, stare) => {
  const sesiune = inject(Sesiune);
  if (environment.folosesteMock || sesiune.esteAdmin()) {
    return true;
  }
  const router = inject(Router);
  return sesiune.autentificat()
    ? router.createUrlTree(['/harta'])
    : router.createUrlTree(['/autentificare'], { queryParams: { inapoi: stare.url } });
};

export const doarVizitator: CanActivateFn = () =>
  !inject(Sesiune).autentificat() || inject(Router).createUrlTree(['/harta']);
