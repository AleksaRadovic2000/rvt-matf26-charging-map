const API_URL = new URLSearchParams(location.search).get("api");
const SERBIA = L.latLngBounds([42.2, 18.8], [46.2, 23.1]);
const statusLine = document.querySelector("#status");
const townInput = document.querySelector("#town");
const searchForm = document.querySelector("#search");

const map = L.map("map", { zoomControl: false, zoomSnap: 0.25 }).fitBounds(SERBIA);
L.control.zoom({ zoomInTitle: "Uvećaj mapu", zoomOutTitle: "Umanji mapu" }).addTo(map);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
}).addTo(map);
const markers = (L.markerClusterGroup ? L.markerClusterGroup({
  maxClusterRadius: 42,
  showCoverageOnHover: false,
  animate: false,
  iconCreateFunction(cluster) {
    const count = cluster.getChildCount();
    return L.divIcon({
      className: "charger-cluster",
      html: `<span aria-label="Broj punjača u grupi: ${count}">${count}</span>`,
      iconSize: [40, 40],
    });
  },
}) : L.featureGroup()).addTo(map);
const verificationLabels = {
  verified: "Verifikovan",
  unverified: "Nije verifikovan",
  unknown: "Nepoznat status",
};

const pins = {};
for (const status of Object.keys(verificationLabels)) {
  pins[status] = L.divIcon({
    className: `charger-pin ${status}`,
    iconSize: [28, 34],
    iconAnchor: [14, 33],
    popupAnchor: [0, -31],
  });
}

const legend = L.control({ position: "bottomleft" });
legend.onAdd = () => {
  const box = L.DomUtil.create("div", "verification-legend");
  L.DomUtil.create("strong", "", box).textContent = "Status verifikacije";
  for (const [status, label] of Object.entries(verificationLabels)) {
    L.DomUtil.create("div", status, box).textContent = label;
  }
  L.DomEvent.disableClickPropagation(box);
  return box;
};
legend.addTo(map);

function sizePins() {
  map.getContainer().classList.toggle("overview", map.getZoom() < 10);
}
map.on("zoomend", sizePins);
sizePins();

// Long status messages and the mobile keyboard can change the map's available height.
new ResizeObserver(() => map.invalidateSize()).observe(map.getContainer());

function showStatus(message, state) {
  statusLine.textContent = message;
  statusLine.dataset.state = state;
}

const plurals = new Intl.PluralRules("sr-Latn");

function connectorText(charger) {
  const count = charger.connectorCount;
  if (count == null || !charger.connectorCountPartial) return count;

  const forms = {
    one: "evidentiran priključak",
    few: "evidentirana priključka",
    other: "evidentiranih priključaka",
  };
  return `${count} ${forms[plurals.select(count)]} · nepotpuni podaci`;
}

function popupFor(charger) {
  const details = document.createElement("article");
  const heading = document.createElement("h2");
  heading.textContent = charger.title ?? "N/A";
  const fields = document.createElement("dl");
  const verified = charger.isRecentlyVerified;
  const values = [
    ["Adresa", charger.addressLine1],
    ["Grad", charger.townRaw],
    ["Poštanski broj", charger.postcode],
    ["Broj priključaka", connectorText(charger)],
    ["Verifikovan", verified == null ? null : verified ? "Da" : "Ne"],
    ["OCM ID", charger.chargerId],
  ];
  for (const [label, value] of values) {
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = value ?? "N/A";
    fields.append(term, description);
  }
  details.append(heading, fields);
  return details;
}

const mode = document.querySelector("#mode");
const radius = document.querySelector("#radius");
const nearbyList = document.querySelector("#near-list");
const locationNote = document.querySelector("#location-note");
const selection = L.layerGroup().addTo(map);
const distanceFormat = new Intl.NumberFormat("sr-Latn", { maximumFractionDigits: 1 });
let center;
let locationRequest = 0;

function searchNear(point) {
  locationRequest++;
  locationNote.textContent = "";
  center = point;
  selection.clearLayers();
  const circle = L.circle(center, {
    radius: Number(radius.value) * 1000, color: "#1265b0", weight: 2, fillOpacity: 0.08, interactive: false,
  }).addTo(selection);
  L.circleMarker(center, { radius: 5, color: "white", fillColor: "#1265b0", fillOpacity: 1, interactive: false }).addTo(selection);
  map.fitBounds(circle.getBounds(), { padding: [16, 16], animate: false });
  loadChargers("");
}

function addNearbyResult(charger, marker) {
  const item = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = `${charger.title ?? charger.chargerId} · ${distanceFormat.format(charger.distanceKm)} km`;
  button.addEventListener("click", () => {
    if (markers.zoomToShowLayer) markers.zoomToShowLayer(marker, () => marker.openPopup());
    else {
      map.panTo(marker.getLatLng());
      marker.openPopup();
    }
  });
  item.append(button);
  nearbyList.append(item);
}

function showChargers(data, town, filtered) {
  nearbyList.replaceChildren();
  markers.clearLayers();
  if (data.dataStatus === "initializing") {
    showStatus("Podaci se prvi put učitavaju. Osvežite stranicu za nekoliko minuta.", "loading");
    return;
  }
  if (data.dataStatus === "initialImportFailed") {
    showStatus("Podaci još nisu dostupni. Osvežite stranicu za nekoliko minuta.", "error");
    return;
  }
  if (data.dataStatus !== "ready" || !Array.isArray(data.chargers) || data.count !== data.chargers.length) {
    throw new Error("Unexpected charger response");
  }
  if (data.count === 0) {
    const message = town ? "Nema punjača za uneti grad." : "Nema punjača za prikaz.";
    showStatus(filtered ? "0 · Nema punjača za izabrane filtere." : `0 · ${message}`, "empty");
    if (center) showStatus("0 · Nema punjača za izabrani krug i filtere.", "empty");
    else map.fitBounds(SERBIA);
    return;
  }

  for (const charger of data.chargers) {
    const title = charger.title ?? `Punjač ${charger.chargerId}`;
    const verified = charger.isRecentlyVerified;
    const status = verified == null ? "unknown" : verified ? "verified" : "unverified";
    const marker = L.marker([charger.latitude, charger.longitude], {
      icon: pins[status],
      title: `${title} · ${verificationLabels[status]}`,
    })
      .bindPopup(() => popupFor(charger), {
        className: "charger-popup",
        maxWidth: 290,
        maxHeight: map.getSize().y - 90,
        autoPanPaddingTopLeft: [64, 12],
        autoPanPaddingBottomRight: [12, 12],
      })
      .addTo(markers);
    if (center) addNearbyResult(charger, marker);
  }

  const count = data.chargers.length;
  const messages = {
    one: `Prikazan ${count} punjač`,
    few: `Prikazana ${count} punjača`,
    other: `Prikazano ${count} punjača`,
  };
  showStatus(messages[plurals.select(count)], "ready");
  if (center) return;
  const bounds = markers.getBounds();
  if (!town) bounds.extend(SERBIA);
  map.fitBounds(bounds, { padding: [36, 42], maxZoom: 16, animate: false });
}

let activeRequest;

async function loadChargers(town) {
  if (!API_URL) {
    showStatus("Dodaj ?api=<adresa API-ja> na kraj adrese stranice.", "error");
    return;
  }

  activeRequest?.abort();
  activeRequest = new AbortController();
  const { signal } = activeRequest;
  showStatus("Učitavanje punjača…", "loading");

  try {
    const url = new URL(API_URL);
    // Accept both the API base address and the full endpoint printed by npm run url.
    const path = url.pathname.replace(/\/+$/, "");
    url.pathname = path.endsWith("/chargers") ? path : path + "/chargers";
    url.search = "";
    if (center) {
      url.pathname += "/nearby";
      url.searchParams.set("lat", center.lat);
      url.searchParams.set("lon", center.lng);
      url.searchParams.set("radiusKm", radius.value);
    }
    if (town) url.searchParams.set("town", town);
    const verification = document.querySelector("#verification").value;
    const minimum = document.querySelector("#min-connectors").value;
    if (verification) url.searchParams.set("verification", verification);
    if (minimum) url.searchParams.set("minConnectors", minimum);

    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!signal.aborted) showChargers(data, town, Boolean(verification || minimum));
  } catch (error) {
    if (signal.aborted) return;
    markers.clearLayers();
    nearbyList.replaceChildren();
    showStatus("Greška pri učitavanju podataka. Pokušajte ponovo.", "error");
    console.error("Could not load chargers", error.message);
  }
}

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (window.matchMedia("(pointer: coarse)").matches) townInput.blur();
  if (mode.value === "town") loadChargers(townInput.value.trim());
  else if (center) searchNear(center);
});

mode.addEventListener("change", () => {
  const near = mode.value === "nearby";
  activeRequest?.abort();
  locationRequest++;
  center = null;
  selection.clearLayers();
  markers.clearLayers();
  nearbyList.replaceChildren();
  locationNote.textContent = "";
  document.querySelector(".town-field").hidden = near;
  document.querySelector("#near-controls").hidden = !near;
  document.querySelector("#near-panel").hidden = !near;
  document.querySelector("#workspace").classList.toggle("with-nearby", near);
  map.invalidateSize();
  if (near) {
    map.fitBounds(SERBIA);
    showStatus("Kliknite na mapu ili izaberite svoju lokaciju.", "ready");
  } else loadChargers(townInput.value.trim());
});

map.on("click", event => {
  if (mode.value === "nearby") searchNear(event.latlng.wrap());
});
radius.addEventListener("change", () => {
  if (center) searchNear(center);
});
document.querySelector("#locate").addEventListener("click", () => {
  const request = ++locationRequest;
  const unavailable = () => {
    if (request === locationRequest) locationNote.textContent = "Lokacija nije dostupna. Izaberite tačku na mapi.";
  };
  if (!navigator.geolocation) return unavailable();
  locationNote.textContent = "Traženje lokacije…";
  navigator.geolocation.getCurrentPosition(position => {
    if (request === locationRequest) searchNear(L.latLng(position.coords.latitude, position.coords.longitude));
  }, unavailable, { timeout: 10000 });
});

loadChargers("");
