const statusLine = document.querySelector("#status");
const nearbyList = document.querySelector("#near-list");
const distanceFormat = new Intl.NumberFormat("sr-Latn", { maximumFractionDigits: 1 });
const plurals = new Intl.PluralRules("sr-Latn");

export function showStatus(message, state) {
  statusLine.textContent = message;
  statusLine.dataset.state = state;
}

export function clearList() {
  nearbyList.replaceChildren();
}

function addNearbyResult(charger, openCharger) {
  const item = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = `${charger.title ?? charger.chargerId} · ${distanceFormat.format(charger.distanceKm)} km`;
  button.addEventListener("click", () => openCharger(charger.chargerId));
  item.append(button);
  nearbyList.append(item);
}

export function showResults(data, { nearby, town, filtered }, openCharger) {
  clearList();
  if (data.dataStatus === "initializing") {
    showStatus("Podaci se prvi put učitavaju. Osvežite stranicu za nekoliko minuta.", "loading");
    return;
  }
  if (data.dataStatus === "initialImportFailed") {
    showStatus("Podaci još nisu dostupni. Osvežite stranicu za nekoliko minuta.", "error");
    return;
  }
  if (data.count === 0) {
    let message = "Nema punjača za prikaz.";
    if (town) message = "Nema punjača za uneti grad.";
    if (filtered) message = "Nema punjača za izabrane filtere.";
    if (nearby) message = "Nema punjača za izabrani krug i filtere.";
    showStatus(`0 · ${message}`, "empty");
    return;
  }
  if (nearby) {
    for (const charger of data.chargers) addNearbyResult(charger, openCharger);
  }
  const count = data.chargers.length;
  const messages = {
    one: `Prikazan ${count} punjač`,
    few: `Prikazana ${count} punjača`,
    other: `Prikazano ${count} punjača`,
  };
  showStatus(messages[plurals.select(count)], "ready");
}
