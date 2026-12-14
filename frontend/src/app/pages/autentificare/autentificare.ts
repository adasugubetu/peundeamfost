import { Component, computed, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { caleSigura, citesteEroare, Sesiune } from '../../auth/sesiune';

type Mod = 'intrare' | 'cont-nou';
type Camp = 'email' | 'nume_afisat' | 'parola';

const PAROLA_MIN = 8;

@Component({
  selector: 'app-autentificare',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './autentificare.html',
  styleUrl: './autentificare.scss',
})
export class Autentificare {
  readonly mod = input<Mod, string | undefined>('intrare', {
    transform: (v) => (v === 'cont-nou' ? 'cont-nou' : 'intrare'),
  });
  readonly motiv = input<string>();
  readonly inapoi = input<string>();

  private readonly sesiune = inject(Sesiune);
  private readonly router = inject(Router);

  protected readonly contNou = computed(() => this.mod() === 'cont-nou');
  protected readonly seTrimite = signal(false);
  protected readonly eroare = signal<string | null>(null);
  protected readonly eroriServer = signal<Partial<Record<Camp, string>>>({});
  protected readonly incercat = signal(false);
  protected readonly parolaMin = PAROLA_MIN;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    nume_afisat: [''],
    parola: ['', Validators.required],
  });

  protected eroareCamp(camp: Camp): string | null {
    const server = this.eroriServer()[camp];
    if (server) {
      return server;
    }
    if (!this.incercat()) {
      return null;
    }
    const valoare = this.form.controls[camp].value.trim();
    switch (camp) {
      case 'email':
        if (!valoare) {
          return 'Scrie adresa de email.';
        }
        return this.form.controls.email.hasError('email')
          ? 'Adresa de email nu pare corectă.'
          : null;
      case 'nume_afisat':
        if (!this.contNou()) {
          return null;
        }
        return valoare.length < 2 || valoare.length > 50 ? 'Între 2 și 50 de caractere.' : null;
      case 'parola':
        if (!this.form.controls.parola.value) {
          return 'Scrie parola.';
        }
        return this.contNou() && this.form.controls.parola.value.length < PAROLA_MIN
          ? `Minimum ${PAROLA_MIN} caractere.`
          : null;
    }
  }

  protected schimbaMod(): void {
    this.eroare.set(null);
    this.eroriServer.set({});
    this.incercat.set(false);
  }

  protected async trimite(): Promise<void> {
    this.incercat.set(true);
    this.eroare.set(null);
    this.eroriServer.set({});
    const campuri: Camp[] = [
      'email',
      'parola',
      ...(this.contNou() ? ['nume_afisat' as const] : []),
    ];
    if (campuri.some((c) => this.eroareCamp(c))) {
      return;
    }
    const { email, nume_afisat, parola } = this.form.getRawValue();
    this.seTrimite.set(true);
    try {
      if (this.contNou()) {
        await this.sesiune.inregistrare(email.trim(), nume_afisat.trim(), parola);
      } else {
        await this.sesiune.autentificare(email.trim(), parola);
      }
      await this.router.navigateByUrl(caleSigura(this.inapoi()));
    } catch (e) {
      const { mesaj, campuri: peCampuri } = citesteEroare(
        e,
        'Nu am putut intra în cont. Încearcă din nou.',
      );
      const cunoscute = Object.fromEntries(
        Object.entries(peCampuri).filter(([c]) => campuri.includes(c as Camp)),
      ) as Partial<Record<Camp, string>>;
      this.eroriServer.set(
        Object.fromEntries(
          Object.entries(cunoscute).map(([c, m]) => [
            c,
            m.charAt(0).toUpperCase() + m.slice(1) + '.',
          ]),
        ),
      );
      this.eroare.set(Object.keys(cunoscute).length ? null : mesaj);
    } finally {
      this.seTrimite.set(false);
    }
  }
}
