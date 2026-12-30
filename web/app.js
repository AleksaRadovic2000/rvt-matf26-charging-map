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

function showChargers(data, town, filtered) {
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
    map.fitBounds(SERBIA);
    return;
  }

  for (const charger of data.chargers) {
    const title = charger.title ?? `Punjač ${charger.chargerId}`;
    const verified = charger.isRecentlyVerified;
    const status = verified == null ? "unknown" : verified ? "verified" : "unverified";
    L.marker([charger.latitude, charger.longitude], {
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
  }

  const count = data.chargers.length;
  const messages = {
    one: `Prikazan ${count} punjač`,
    few: `Prikazana ${count} punjača`,
    other: `Prikazano ${count} punjača`,
  };
  showStatus(messages[plurals.select(count)], "ready");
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
    showStatus("Greška pri učitavanju podataka. Pokušajte ponovo.", "error");
    console.error("Could not load chargers", error.message);
  }
}

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (window.matchMedia("(pointer: coarse)").matches) townInput.blur();
  loadChargers(townInput.value.trim());
});

loadChargers("");
