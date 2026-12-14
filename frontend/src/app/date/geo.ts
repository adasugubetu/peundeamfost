const RAZA_PAMANT_KM = 6371;

export function distantaKm(
  a: { lon: number; lat: number },
  b: { lon: number; lat: number },
): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * RAZA_PAMANT_KM * Math.asin(Math.sqrt(h));
}

export function lungimeTraseuKm(puncte: { lon: number; lat: number }[]): number {
  let total = 0;
  for (let i = 1; i < puncte.length; i++) {
    total += distantaKm(puncte[i - 1], puncte[i]);
  }
  return total;
}
