import { caleSigura, citesteSesiune, expiraLa } from './sesiune';

const token = (exp: number) =>
  ['h', btoa(JSON.stringify({ sub: '1', rol: 'user', exp })), 's'].join('.');

const utilizator = {
  id: 1,
  email: 'ana@exemplu.ro',
  nume_afisat: 'Ana',
  rol: 'user' as const,
  vizibilitate_harta: 'privat' as const,
};

describe('sesiune', () => {
  it('citeste expirarea din token', () => {
    expect(expiraLa(token(2_000_000_000))).toBe(2_000_000_000_000);
    expect(expiraLa('nu-e-token')).toBeNull();
  });

  it('pastreaza doar sesiunile neexpirate', () => {
    const acum = 1_900_000_000_000;
    const valida = JSON.stringify({ token: token(2_000_000_000), utilizator });
    const expirata = JSON.stringify({ token: token(1_800_000_000), utilizator });
    expect(citesteSesiune(valida, acum)?.utilizator.nume_afisat).toBe('Ana');
    expect(citesteSesiune(expirata, acum)).toBeNull();
    expect(citesteSesiune('{stricat', acum)).toBeNull();
    expect(citesteSesiune(null, acum)).toBeNull();
  });

  it('se intoarce doar pe cai interne', () => {
    expect(caleSigura('/calatorii')).toBe('/calatorii');
    expect(caleSigura('//rau.example')).toBe('/harta');
    expect(caleSigura('https://rau.example')).toBe('/harta');
    expect(caleSigura('/autentificare?mod=cont-nou')).toBe('/harta');
    expect(caleSigura(undefined)).toBe('/harta');
  });
});
