const EARTH_RADIUS_KM = 6371;
const RADIANS_PER_DEGREE = Math.PI / 180;

function distanceKmBetween(latitude, longitude, charger) {
  const latDelta = (charger.latitude - latitude) * RADIANS_PER_DEGREE;
  const lonDelta = (charger.longitude - longitude) * RADIANS_PER_DEGREE;
  const a = Math.sin(latDelta / 2) ** 2
    + Math.cos(latitude * RADIANS_PER_DEGREE) * Math.cos(charger.latitude * RADIANS_PER_DEGREE)
    * Math.sin(lonDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function findNearbyChargers(chargers, latitude, longitude, radiusKm) {
  const results = [];
  for (const charger of chargers) {
    const distanceKm = distanceKmBetween(latitude, longitude, charger);
    if (distanceKm <= radiusKm) results.push({ ...charger, distanceKm });
  }
  return results.sort((a, b) => a.distanceKm - b.distanceKm);
}
