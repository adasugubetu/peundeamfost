import { citesteStare, STARE_INITIALA } from './optiuni-straturi';

describe('citesteStare', () => {
  it('porneste cu toate straturile si fundalul Atlas', () => {
    expect(citesteStare(null, false)).toEqual(STARE_INITIALA);
  });

  it('pastreaza alegerile salvate', () => {
    const stare = citesteStare(JSON.stringify({ fundal: 'osm', traseu: false }), false);
    expect(stare.fundal).toBe('osm');
    expect(stare.traseu).toBe(false);
    expect(stare.locuri).toBe(true);
  });

  it('nu alege Modern Antique fara cheie', () => {
    expect(citesteStare(JSON.stringify({ fundal: 'antic' }), false).fundal).toBe('atlas');
    expect(citesteStare(JSON.stringify({ fundal: 'antic' }), true).fundal).toBe('antic');
  });

  it('ignora valorile stricate', () => {
    expect(citesteStare('nu e json', false)).toEqual(STARE_INITIALA);
    expect(citesteStare(JSON.stringify({ fundal: 'x', locuri: 'da' }), false)).toEqual(
      STARE_INITIALA,
    );
  });
});
