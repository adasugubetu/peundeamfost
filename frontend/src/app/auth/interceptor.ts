import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { Sesiune } from './sesiune';

// Tokenul pleaca doar spre API-ul nostru, nu spre ArcGIS sau alte servicii.
export const interceptorAutentificare: HttpInterceptorFn = (cerere, urmator) => {
  const sesiune = inject(Sesiune);
  const token = sesiune.token();
  const spreApi = cerere.url.startsWith(environment.apiUrl);
  if (!token || !spreApi) {
    return urmator(cerere);
  }
  return urmator(cerere.clone({ setHeaders: { Authorization: `Bearer ${token}` } })).pipe(
    catchError((e: unknown) => {
      if (e instanceof HttpErrorResponse) {
        const cod = (e.error as { eroare?: { cod?: string } } | null)?.eroare?.cod;
        // 401 cu CREDENTIALE_INVALIDE inseamna parola gresita (ex. parola curenta la schimbarea
        // parolei), nu o sesiune expirata: utilizatorul ramane in cont si vede eroarea in formular
        if (e.status === 401 && cod !== 'CREDENTIALE_INVALIDE') {
          sesiune.inchide('expirat');
        } else if (e.status === 403 && cod === 'CONT_BLOCAT') {
          sesiune.inchide('blocat');
        }
      }
      return throwError(() => e);
    }),
  );
};
