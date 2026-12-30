import { GetCommand, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { db, TABLE_NAME, SYNC_STATUS_TABLE_NAME, SYNC_STATUS_KEY } from "./db.js";
import { jsonResponse } from "./responses.js";
import { normalizeTown } from "./towns.js";

function toCharger(item) {
  return {
    chargerId: item.chargerId,
    townRaw: item.townRaw ?? null,
    title: item.title ?? null,
    addressLine1: item.addressLine1 ?? null,
    postcode: item.postcode ?? null,
    latitude: item.latitude,
    longitude: item.longitude,
    connectorCount: item.connectorCount ?? null,
    connectorCountPartial: item.connectorCountPartial,
    isRecentlyVerified: item.isRecentlyVerified ?? null,
  };
}

async function readChargers(input, verification, minimum) {
  const town = normalizeTown(input);
  // A search such as "Municipality" has no usable key, but is not a blank search.
  if (input.trim() && !town) return [];

  const conditions = [];
  const values = {};
  if (verification === "unknown") {
    conditions.push("attribute_not_exists(isRecentlyVerified)");
  } else if (verification) {
    conditions.push("isRecentlyVerified = :verified");
    values[":verified"] = verification === "verified";
  }
  if (minimum !== undefined) {
    conditions.push("connectorCount >= :minimum");
    values[":minimum"] = Number(minimum);
  }
  if (town) values[":town"] = town;

  const chargers = [];
  let lastKey;
  do {
    const params = { TableName: TABLE_NAME, ExclusiveStartKey: lastKey };
    if (conditions.length) params.FilterExpression = conditions.join(" AND ");
    if (Object.keys(values).length) params.ExpressionAttributeValues = values;
    const command = town
      ? new QueryCommand({
          ...params,
          IndexName: "TownIndex",
          KeyConditionExpression: "town = :town",
        })
      : new ScanCommand(params);

    const page = await db.send(command);
    for (const item of page.Items) chargers.push(toCharger(item));
    lastKey = page.LastEvaluatedKey;
  } while (lastKey);

  return chargers;
}

function findNearbyChargers(chargers, latitude, longitude, radiusKm) {
  const rad = Math.PI / 180;
  const results = [];
  for (const charger of chargers) {
    const a = Math.sin((charger.latitude - latitude) * rad / 2) ** 2
      + Math.cos(latitude * rad) * Math.cos(charger.latitude * rad)
      * Math.sin((charger.longitude - longitude) * rad / 2) ** 2;
    const distanceKm = 2 * 6371 * Math.asin(Math.sqrt(Math.min(1, a)));
    if (distanceKm <= radiusKm) results.push({ ...charger, distanceKm });
  }
  return results.sort((a, b) => a.distanceKm - b.distanceKm);
}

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
    const { Item } = await db.send(new GetCommand({
      TableName: SYNC_STATUS_TABLE_NAME,
      Key: SYNC_STATUS_KEY,
      ConsistentRead: true,
    }));
    const dataStatus = Item?.dataStatus ?? "initializing";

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
