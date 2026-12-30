import { API_URL, getChargers, getNearbyChargers } from "./api.js";
import { clearMarkers, clearSearchCircle, onPointSelected, openCharger, showMarkers, showSearchCircle, showSerbia } from "./map.js";
import { clearList, showResults, showStatus } from "./results.js";

const townInput = document.querySelector("#town");
const searchForm = document.querySelector("#search");
const mode = document.querySelector("#mode");
const radius = document.querySelector("#radius");
const locationNote = document.querySelector("#location-note");
let center;
let locationRequest = 0;

let activeRequest;

function searchNear(point) {
  locationRequest++;
  locationNote.textContent = "";
  center = point;
  showSearchCircle(center, Number(radius.value));
  loadChargers("");
}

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
    const filters = {
      verification: document.querySelector("#verification").value,
      minConnectors: document.querySelector("#min-connectors").value,
    };
    const options = { nearby: Boolean(center), town, filtered: Boolean(filters.verification || filters.minConnectors) };
    const data = center
      ? await getNearbyChargers(center, radius.value, filters, signal)
      : await getChargers(town, filters, signal);
    if (signal.aborted) return;

    if (data.dataStatus === "ready") showMarkers(data.chargers, options);
    else clearMarkers();
    showResults(data, options, openCharger);
  } catch (error) {
    if (signal.aborted) return;
    clearMarkers();
    clearList();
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
  clearSearchCircle();
  clearMarkers();
  clearList();
  locationNote.textContent = "";
  document.querySelector(".town-field").hidden = near;
  document.querySelector("#near-controls").hidden = !near;
  document.querySelector("#near-panel").hidden = !near;
  document.querySelector("#workspace").classList.toggle("with-nearby", near);
  if (near) {
    showSerbia();
    showStatus("Kliknite na mapu ili izaberite svoju lokaciju.", "ready");
  } else loadChargers(townInput.value.trim());
});

onPointSelected(point => {
  if (mode.value === "nearby") searchNear(point);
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
    if (request === locationRequest) searchNear({ lat: position.coords.latitude, lng: position.coords.longitude });
  }, unavailable, { timeout: 10000 });
});

loadChargers("");
