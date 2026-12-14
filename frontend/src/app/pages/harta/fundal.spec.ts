import { alegeFundal, FUNDAL_ARCGIS } from './fundal';

describe('alegeFundal', () => {
  it('foloseste Modern Antique cand exista cheie', () => {
    expect(alegeFundal('AAPT-cheie')).toBe(FUNDAL_ARCGIS);
  });

  it('cade pe OSM fara cheie', () => {
    expect(alegeFundal('')).toBe('osm');
    expect(alegeFundal('   ')).toBe('osm');
  });
});
