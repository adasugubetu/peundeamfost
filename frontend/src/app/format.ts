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
