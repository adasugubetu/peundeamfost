import { formatCoordonate, formatInterval, stele } from './format';

describe('format', () => {
  it('scrie intervalul scurt cand e aceeasi luna', () => {
    expect(formatInterval('2026-07-12', '2026-07-19')).toBe('12–19 iul.');
  });

  it('se descurca fara una dintre date', () => {
    expect(formatInterval('2026-07-12', null)).toBe('12 iul.');
    expect(formatInterval(null, null)).toBe('');
  });

  it('deseneaza ratingul din 5 stele', () => {
    expect(stele(4)).toBe('★★★★☆');
    expect(stele(null)).toBe('');
  });

  it('scrie coordonatele cu virgula si punctele cardinale', () => {
    expect(formatCoordonate(25.58871, 45.64272)).toBe('45,6427° N, 25,5887° E');
    expect(formatCoordonate(-70.5, -33.25)).toBe('33,2500° S, 70,5000° V');
  });
});
