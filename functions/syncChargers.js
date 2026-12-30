import { setSyncStatus, writeChargers } from "./db.js";
import { fetchChargers, toItem } from "./ocm.js";

export { fetchChargers, toItem };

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
