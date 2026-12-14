import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes)],
    }).compileComponents();
  });

  it('se creeaza', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('afiseaza meniul principal cu toate sectiunile', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const elemente = fixture.nativeElement.querySelectorAll('calcite-menu-item');
    // text vine fie ca proprietate ([text]), fie ca atribut (text="...")
    const texte = Array.from(elemente).map(
      (e) => (e as HTMLElement & { text?: string }).text ?? (e as HTMLElement).getAttribute('text'),
    );
    expect(texte).toEqual([
      'Hartă',
      'Călătorii',
      'Catalog',
      'Dashboard',
      'Prieteni',
      'Admin',
      'Hărți publice',
      'Autentificare',
    ]);
  });
});
