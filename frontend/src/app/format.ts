const zi = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short', year: 'numeric' });
const ziLuna = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short' });

export function formatData(iso: string | null): string {
  return iso ? zi.format(new Date(iso)) : '';
}

export function formatInterval(inceput: string | null, sfarsit: string | null): string {
  if (!inceput || !sfarsit) {
    const una = inceput ?? sfarsit;
    return una ? ziLuna.format(new Date(una)) : '';
  }
  const a = new Date(inceput);
  const b = new Date(sfarsit);
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    return `${a.getDate()}–${ziLuna.format(b)}`;
  }
  return `${ziLuna.format(a)} – ${ziLuna.format(b)}`;
}

export function stele(rating: number | null): string {
  return rating ? '★'.repeat(rating) + '☆'.repeat(5 - rating) : '';
}

const grade = new Intl.NumberFormat('ro-RO', {
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
});

export function formatCoordonate(lon: number, lat: number): string {
  return `${grade.format(Math.abs(lat))}° ${lat < 0 ? 'S' : 'N'}, ${grade.format(Math.abs(lon))}° ${lon < 0 ? 'V' : 'E'}`;
}

// data de azi in fusul local, in formatul din input[type=date]
export function azi(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
