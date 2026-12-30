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

export async function handler(event) {
  try {
    const { town = "", verification, minConnectors } = event.queryStringParameters ?? {};
    if (verification !== undefined && !["verified", "unverified", "unknown"].includes(verification)) {
      return jsonResponse(400, { message: "Nepoznat status verifikacije." });
    }
    if (minConnectors !== undefined &&
        (!/^[1-9]\d*$/.test(minConnectors) || !Number.isSafeInteger(Number(minConnectors)))) {
      return jsonResponse(400, { message: "Minimum priključaka mora biti pozitivan ceo broj." });
    }

    const { Item } = await db.send(new GetCommand({
      TableName: SYNC_STATUS_TABLE_NAME,
      Key: SYNC_STATUS_KEY,
      ConsistentRead: true,
    }));
    const dataStatus = Item?.dataStatus ?? "initializing";

    // Hide partial writes until the first full import succeeds.
    const chargers = dataStatus === "ready"
      ? await readChargers(town, verification, minConnectors)
      : [];
    return jsonResponse(200, { dataStatus, count: chargers.length, chargers });
  } catch (error) {
    console.error("Could not load chargers", error.name);
    return jsonResponse(500, { message: "Greška pri učitavanju podataka. Pokušajte ponovo." });
  }
}
