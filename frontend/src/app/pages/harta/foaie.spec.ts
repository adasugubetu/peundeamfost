import { ceaMaiApropiata, INALTIME_ASCUNS, inaltimePentru, urmatoareaStare } from './foaie';

describe('foaia de jos', () => {
  it('calculeaza inaltimea pentru fiecare stare', () => {
    expect(inaltimePentru('ascuns', 800)).toBe(INALTIME_ASCUNS);
    expect(inaltimePentru('jumatate', 800)).toBe(400);
    expect(inaltimePentru('tot', 800)).toBe(744);
  });

  it('nu coboara sub inaltimea starii ascunse pe ecrane mici', () => {
    expect(inaltimePentru('jumatate', 120)).toBe(INALTIME_ASCUNS);
  });

  it('se opreste in cea mai apropiata stare dupa tragere', () => {
    expect(ceaMaiApropiata(150, 800)).toBe('ascuns');
    expect(ceaMaiApropiata(450, 800)).toBe('jumatate');
    expect(ceaMaiApropiata(700, 800)).toBe('tot');
  });

  it('trece prin stari la apasarea manerului', () => {
    expect(urmatoareaStare('ascuns')).toBe('jumatate');
    expect(urmatoareaStare('jumatate')).toBe('tot');
    expect(urmatoareaStare('tot')).toBe('ascuns');
  });
});
