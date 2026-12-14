import { formatInterval, stele } from './format';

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
});
