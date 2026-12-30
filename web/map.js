const SERBIA = L.latLngBounds([42.2, 18.8], [46.2, 23.1]);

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

const selection = L.layerGroup().addTo(map);
const markersById = new Map();

export function showSearchCircle(center, radiusKm) {
  selection.clearLayers();
  const circle = L.circle(center, {
    radius: radiusKm * 1000, color: "#1265b0", weight: 2, fillOpacity: 0.08, interactive: false,
  }).addTo(selection);
  L.circleMarker(center, { radius: 5, color: "white", fillColor: "#1265b0", fillOpacity: 1, interactive: false }).addTo(selection);
  map.fitBounds(circle.getBounds(), { padding: [16, 16], animate: false });
}

export function clearSearchCircle() {
  selection.clearLayers();
}

export function showSerbia() {
  map.fitBounds(SERBIA);
}

export function onPointSelected(select) {
  map.on("click", event => select(event.latlng.wrap()));
}

export function openCharger(id) {
  const marker = markersById.get(id);
  if (!marker) return;
  if (markers.zoomToShowLayer) markers.zoomToShowLayer(marker, () => marker.openPopup());
  else {
    map.panTo(marker.getLatLng());
    marker.openPopup();
  }
}

export function clearMarkers() {
  markers.clearLayers();
  markersById.clear();
}

export function showMarkers(chargers, { nearby, town }) {
  clearMarkers();
  for (const charger of chargers) {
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
    markersById.set(charger.chargerId, marker);
  }
  if (nearby) return;
  if (!chargers.length) {
    showSerbia();
    return;
  }
  const bounds = markers.getBounds();
  if (!town) bounds.extend(SERBIA);
  map.fitBounds(bounds, { padding: [36, 42], maxZoom: 16, animate: false });
}
