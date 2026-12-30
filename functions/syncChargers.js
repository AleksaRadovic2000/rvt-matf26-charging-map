import { setSyncStatus, writeChargers } from "./db.js";
import { townFromAddress } from "./towns.js";

const OCM_URL = "https://api.openchargemap.io/v3/poi/";
const MAX_RESULTS = 100_000;
const REQUEST_TIMEOUT_MS = 15_000;

export async function fetchChargers() {
  const apiKey = process.env.OCM_API_KEY?.trim();
  if (!apiKey) throw new Error("OCM_API_KEY is missing");

  const url = new URL(OCM_URL);
  url.search = new URLSearchParams({
    countrycode: "RS",
    output: "json",
    maxresults: String(MAX_RESULTS),
    compact: "true",
    verbose: "false",
  });

  const response = await fetch(url, {
    headers: { "X-API-Key": apiKey, "User-Agent": "ev-chargers-matf/1.0" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    redirect: "error",
  });
  if (!response.ok) throw new Error("OCM request failed: HTTP " + response.status);

  const chargers = await response.json();
  if (
    !Array.isArray(chargers) ||
    chargers.some((record) => !record || typeof record !== "object" || Array.isArray(record))
  ) {
    throw new Error("Expected an array of OCM records");
  }
  if (chargers.length >= MAX_RESULTS) {
    throw new Error("OCM result limit reached. The response may be incomplete.");
  }
  return chargers;
}

function connectorFields(connections) {
  const quantities = Array.isArray(connections)
    ? connections.map((connection) => connection?.Quantity).filter((n) => Number.isSafeInteger(n) && n >= 0)
    : [];

  // A reported zero is distinct from a missing quantity.
  if (quantities.length === 0) return { connectorCountPartial: false };

  return {
    connectorCount: quantities.reduce((sum, quantity) => sum + quantity, 0),
    connectorCountPartial: quantities.length < connections.length,
  };
}

export function toItem(charger) {
  const id = charger?.ID;
  if (typeof id !== "string" && !Number.isSafeInteger(id)) return null;

  const chargerId = String(id).trim();
  const address = charger.AddressInfo;
  const latitude = address?.Latitude;
  const longitude = address?.Longitude;
  if (
    !chargerId ||
    !Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
    !Number.isFinite(longitude) || Math.abs(longitude) > 180
  ) {
    return null;
  }

  const item = {
    chargerId,
    latitude,
    longitude,
    ...townFromAddress(address),
    ...connectorFields(charger.Connections),
  };

  const descriptions = {
    title: address.Title,
    addressLine1: address.AddressLine1,
    postcode: Number.isSafeInteger(address.Postcode) ? String(address.Postcode) : address.Postcode,
  };
  for (const [name, value] of Object.entries(descriptions)) {
    if (typeof value === "string" && value.trim()) item[name] = value;
  }
  if (typeof charger.IsRecentlyVerified === "boolean") {
    item.isRecentlyVerified = charger.IsRecentlyVerified;
  }
  return item;
}

export async function handler(event) {
  const trigger = event?.trigger ?? "manual";
  console.log("Charger sync started", trigger);
  const summary = { fetched: 0, prepared: 0, skipped: 0, duplicates: 0 };
  try {
    const chargers = await fetchChargers();
    summary.fetched = chargers.length;

    // DynamoDB rejects a batch with duplicate keys. Keep the last valid record per ID.
    const byId = new Map();
    for (const charger of chargers) {
      const item = toItem(charger);
      if (!item) {
        summary.skipped++;
        continue;
      }
      if (byId.has(item.chargerId)) summary.duplicates++;
      byId.set(item.chargerId, item);
    }
    summary.prepared = byId.size;

    await writeChargers([...byId.values()]);
    await setSyncStatus("ready");
    console.log("Charger sync completed", trigger, summary);
    return summary;
  } catch (error) {
    console.error("Charger sync failed", trigger, summary, error.message);
    try {
      await setSyncStatus("initialImportFailed");
    } catch (statusError) {
      console.error("Could not record sync failure", statusError.name);
    }
    throw error;
  }
}
