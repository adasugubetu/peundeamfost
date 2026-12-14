import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { Utilizator } from '../date/modele';

const CHEIE = 'pua.sesiune';
// setTimeout nu accepta intervale mai mari de ~24,8 zile
const TIMEOUT_MAXIM_MS = 2_147_483_647;

export interface DateSesiune {
  token: string;
  utilizator: Utilizator;
}

export type MotivIesire = 'expirat' | 'blocat';

export function expiraLa(token: string): number | null {
  try {
    const parte = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const continut = JSON.parse(atob(parte)) as { exp?: unknown };
    return typeof continut.exp === 'number' ? continut.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function citesteSesiune(text: string | null, acum: number): DateSesiune | null {
  if (!text) {
    return null;
  }
  try {
    const d = JSON.parse(text) as Partial<DateSesiune>;
    if (typeof d.token !== 'string' || typeof d.utilizator?.id !== 'number') {
      return null;
    }
    const exp = expiraLa(d.token);
    return exp !== null && exp > acum ? (d as DateSesiune) : null;
  } catch {
    return null;
  }
}

// adresa de intoarcere dupa autentificare: doar cai interne ale aplicatiei
export function caleSigura(cale: string | null | undefined): string {
  return cale &&
    cale.startsWith('/') &&
    !cale.startsWith('//') &&
    !cale.startsWith('/autentificare')
    ? cale
    : '/harta';
}

export interface EroareApi {
  mesaj: string;
  campuri: Record<string, string>;
}

export function citesteEroare(e: unknown, implicit: string): EroareApi {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) {
      return {
        mesaj: 'Nu ne putem conecta la server. Verifică conexiunea și încearcă din nou.',
        campuri: {},
      };
    }
    if (e.status === 429) {
      return { mesaj: 'Prea multe încercări. Așteaptă un minut și încearcă din nou.', campuri: {} };
    }
    const eroare = (e.error as { eroare?: { mesaj?: string; campuri?: Record<string, string> } })
      ?.eroare;
    if (eroare?.mesaj) {
      return { mesaj: eroare.mesaj, campuri: eroare.campuri ?? {} };
    }
  }
  return { mesaj: implicit, campuri: {} };
}

@Injectable({ providedIn: 'root' })
export class Sesiune {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly stare = signal<DateSesiune | null>(null);
  private cronometru: ReturnType<typeof setTimeout> | null = null;

  readonly token = computed(() => this.stare()?.token ?? null);
  readonly utilizator = computed(() => this.stare()?.utilizator ?? null);
  readonly autentificat = computed(() => this.stare() !== null);
  readonly esteAdmin = computed(() => this.utilizator()?.rol === 'admin');

  constructor() {
    const salvata = citesteSesiune(localStorage.getItem(CHEIE), Date.now());
    if (salvata) {
      this.porneste(salvata);
    } else {
      localStorage.removeItem(CHEIE);
    }
  }

  async autentificare(email: string, parola: string): Promise<void> {
    const r = await firstValueFrom(
      this.http.post<DateSesiune>(`${environment.apiUrl}/auth/autentificare`, { email, parola }),
    );
    this.porneste(r);
  }

  async inregistrare(email: string, nume_afisat: string, parola: string): Promise<void> {
    const r = await firstValueFrom(
      this.http.post<DateSesiune>(`${environment.apiUrl}/auth/inregistrare`, {
        email,
        nume_afisat,
        parola,
      }),
    );
    this.porneste(r);
  }

  deconectare(): void {
    this.sterge();
    void this.router.navigate(['/autentificare']);
  }

  // tokenul nu mai e bun (expirat, revocat, cont blocat): inapoi la autentificare, apoi pe aceeasi pagina
  inchide(motiv: MotivIesire): void {
    if (!this.stare()) {
      return;
    }
    this.sterge();
    void this.router.navigate(['/autentificare'], {
      queryParams: { motiv, inapoi: caleSigura(this.router.url) },
    });
  }

  private porneste(d: DateSesiune): void {
    this.stare.set(d);
    localStorage.setItem(CHEIE, JSON.stringify(d));
    this.opresteCronometrul();
    const exp = expiraLa(d.token);
    if (exp !== null) {
      const ramas = Math.min(Math.max(exp - Date.now(), 0), TIMEOUT_MAXIM_MS);
      this.cronometru = setTimeout(() => this.inchide('expirat'), ramas);
    }
  }

  private sterge(): void {
    this.opresteCronometrul();
    this.stare.set(null);
    localStorage.removeItem(CHEIE);
  }

  private opresteCronometrul(): void {
    if (this.cronometru !== null) {
      clearTimeout(this.cronometru);
      this.cronometru = null;
    }
  }
}
