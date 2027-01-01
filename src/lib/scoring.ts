export type LatLng = { lat: number; lng: number };

const EARTH_RADIUS_KM = 6371;

/** Great-circle distance between two points on Earth, in kilometres. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * The round's rule: whoever guessed closest to the real place gets the point.
 * An exact tie gives each tied player the point; no guesses means no winner.
 */
export function pickWinners(guesses: { playerId: string; distanceKm: number }[]): string[] {
  if (guesses.length === 0) return [];
  const best = Math.min(...guesses.map((g) => g.distanceKm));
  return guesses.filter((g) => g.distanceKm === best).map((g) => g.playerId);
}

export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${Math.round(km).toLocaleString("en-US")} km`;
}
