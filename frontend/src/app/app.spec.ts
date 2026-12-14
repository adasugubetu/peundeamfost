import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { LEGATURI_CONT, Navigare, SECTIUNI } from './navigare';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes)],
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
      providers: [provideRouter(routes)],
    }).compileComponents();
  });

  const texte = (el: HTMLElement, selector: string) =>
    Array.from(el.querySelectorAll(selector)).map((a) => a.textContent?.trim());

  it('arata sectiunile principale ca pastila pe desktop', async () => {
    const fixture = TestBed.createComponent(Navigare);
    await fixture.whenStable();
    expect(texte(fixture.nativeElement, '.pastila a')).toEqual(SECTIUNI.map((s) => s.text));
  });

  it('pune toate paginile in meniu cand e compact', async () => {
    const fixture = TestBed.createComponent(Navigare);
    fixture.componentRef.setInput('compact', true);
    await fixture.whenStable();
    (fixture.nativeElement.querySelector('.buton-meniu') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(texte(fixture.nativeElement, '.meniu a')).toEqual(
      [...SECTIUNI, ...LEGATURI_CONT].map((s) => s.text),
    );
  });
});
