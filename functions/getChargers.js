import { getSyncStatus, readChargers } from "./db.js";
import { findNearbyChargers } from "./nearby.js";
import { jsonResponse } from "./responses.js";

export async function handler(event) {
  try {
    const { town = "", verification, minConnectors, lat, lon, radiusKm } = event.queryStringParameters ?? {};
    if (verification !== undefined && !["verified", "unverified", "unknown"].includes(verification)) {
      return jsonResponse(400, { message: "Nepoznat status verifikacije." });
    }
    if (minConnectors !== undefined &&
        (!/^[1-9]\d*$/.test(minConnectors) || !Number.isSafeInteger(Number(minConnectors)))) {
      return jsonResponse(400, { message: "Minimum priključaka mora biti pozitivan ceo broj." });
    }

    const nearby = event.routeKey === "GET /chargers/nearby" ||
      (event.rawPath ?? event.path ?? "").endsWith("/chargers/nearby");
    if (nearby && (!lat?.trim() || !lon?.trim() ||
        !(Math.abs(Number(lat)) <= 90 && Math.abs(Number(lon)) <= 180) ||
        !["10", "20", "30", "50"].includes(radiusKm))) {
      return jsonResponse(400, { message: "Potrebne su ispravne koordinate i poluprečnik od 10, 20, 30 ili 50 km." });
    }
    const dataStatus = await getSyncStatus();

    // Hide partial writes until the first full import succeeds.
    let chargers = dataStatus === "ready"
      ? await readChargers(nearby ? "" : town, verification, minConnectors)
      : [];
    if (nearby) chargers = findNearbyChargers(chargers, Number(lat), Number(lon), Number(radiusKm));
    return jsonResponse(200, { dataStatus, count: chargers.length, chargers });
  } catch (error) {
    console.error("Could not load chargers", error.name);
    return jsonResponse(500, { message: "Greška pri učitavanju podataka. Pokušajte ponovo." });
  }
}
