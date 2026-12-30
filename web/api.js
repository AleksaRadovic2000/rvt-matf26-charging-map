export const API_URL = new URLSearchParams(location.search).get("api");

async function requestChargers(route, params, signal) {
  const url = new URL(API_URL);
  const base = url.pathname.replace(/\/+$/, "");
  const path = base.endsWith("/chargers") ? base : base + "/chargers";
  url.pathname = path + route;
  url.search = "";
  for (const [key, value] of Object.entries(params)) {
    if (value !== "") url.searchParams.set(key, value);
  }
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  if (data.dataStatus !== "initializing" && data.dataStatus !== "initialImportFailed" &&
      (data.dataStatus !== "ready" || !Array.isArray(data.chargers) || data.count !== data.chargers.length)) {
    throw new Error("Unexpected charger response");
  }
  return data;
}

export function getChargers(town, filters, signal) {
  return requestChargers("", { town, ...filters }, signal);
}

export function getNearbyChargers(center, radiusKm, filters, signal) {
  return requestChargers("/nearby", { lat: center.lat, lon: center.lng, radiusKm, ...filters }, signal);
}
