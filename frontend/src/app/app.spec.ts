import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { legaturiCont, Navigare, SECTIUNI } from './navigare';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), provideHttpClient()],
    }).compileComponents();
  });

  it('afiseaza logo-ul cu legatura spre harta in afara paginii Harta', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const logo = fixture.nativeElement.querySelector('app-logo a') as HTMLAnchorElement;
    expect(logo.textContent).toContain('PeUndeAmFost');
    expect(logo.getAttribute('href')).toBe('/harta');
  });
});

describe('Navigare', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Navigare],
      providers: [provideRouter(routes), provideHttpClient()],
    }).compileComponents();
  });

  const texte = (el: HTMLElement, selector: string) =>
    Array.from(el.querySelectorAll(selector)).map((a) => a.textContent?.trim());

  const autentifica = () =>
    localStorage.setItem(
      'pua.sesiune',
      JSON.stringify({
        token: ['h', btoa(JSON.stringify({ exp: Date.now() / 1000 + 3600 })), 's'].join('.'),
        utilizator: { id: 1, email: 'ana@exemplu.ro', nume_afisat: 'Ana', rol: 'user' },
      }),
    );

  afterEach(() => localStorage.clear());

  it('vizitatorul vede doar paginile publice', async () => {
    const fixture = TestBed.createComponent(Navigare);
    await fixture.whenStable();
    expect(texte(fixture.nativeElement, '.pastila a')).toEqual([]);
    (fixture.nativeElement.querySelector('.buton-meniu') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(texte(fixture.nativeElement, '.meniu a')).toEqual([
      'Hărți publice',
      'Despre',
      'Intră în cont',
    ]);
  });

  it('dupa autentificare arata sectiunile si iesirea din cont', async () => {
    autentifica();
    const fixture = TestBed.createComponent(Navigare);
    fixture.componentRef.setInput('compact', true);
    await fixture.whenStable();
    (fixture.nativeElement.querySelector('.buton-meniu') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(texte(fixture.nativeElement, '.meniu a')).toEqual(
      [...SECTIUNI, ...legaturiCont(true, false)].map((s) => s.text),
    );
    expect(texte(fixture.nativeElement, '.meniu .cine .nume')).toEqual(['Ana']);
    expect(texte(fixture.nativeElement, '.meniu .iesi')).toEqual(['Ieși din cont']);
  });

  it('Admin apare doar pentru rolul admin', () => {
    expect(legaturiCont(true, true).map((l) => l.cale)).toContain('/admin');
    expect(legaturiCont(true, false).map((l) => l.cale)).not.toContain('/admin');
  });
});
