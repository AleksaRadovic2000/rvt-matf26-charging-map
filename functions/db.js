import { setTimeout as delay } from "node:timers/promises";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { BatchWriteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";

import { normalizeTown } from "./towns.js";

export const db = DynamoDBDocumentClient.from(new DynamoDBClient());
export const TABLE_NAME = process.env.TABLE_NAME;
export const SYNC_STATUS_TABLE_NAME = process.env.SYNC_STATUS_TABLE_NAME;
export const SYNC_STATUS_KEY = { statusId: "sync" };

// DynamoDB accepts up to 25 writes per request and can return a subset for retry.
const BATCH_SIZE = 25;
const MAX_RETRIES = 3;

export async function writeChargers(items) {
  for (let start = 0; start < items.length; start += BATCH_SIZE) {
    let pending = items.slice(start, start + BATCH_SIZE).map((Item) => ({ PutRequest: { Item } }));
    for (let attempt = 0; pending.length > 0; attempt++) {
      if (attempt > MAX_RETRIES) {
        throw new Error(`DynamoDB left ${pending.length} charger writes unprocessed`);
      }
      if (attempt > 0) await delay(100 * 2 ** (attempt - 1));

      const result = await db.send(new BatchWriteCommand({ RequestItems: { [TABLE_NAME]: pending } }));
      pending = result.UnprocessedItems?.[TABLE_NAME] ?? [];
    }
  }
}

export async function setSyncStatus(dataStatus) {
  const request = {
    TableName: SYNC_STATUS_TABLE_NAME,
    Item: { ...SYNC_STATUS_KEY, dataStatus },
  };

  // A failed refresh must never hide data from a successful import.
  if (dataStatus === "initialImportFailed") {
    request.ConditionExpression = "attribute_not_exists(statusId) OR dataStatus <> :ready";
    request.ExpressionAttributeValues = { ":ready": "ready" };
  }

  try {
    await db.send(new PutCommand(request));
  } catch (error) {
    if (dataStatus === "initialImportFailed" && error.name === "ConditionalCheckFailedException") return;
    throw error;
  }
}

export async function getSyncStatus() {
  const { Item } = await db.send(new GetCommand({
    TableName: SYNC_STATUS_TABLE_NAME,
    Key: SYNC_STATUS_KEY,
    ConsistentRead: true,
  }));
  return Item?.dataStatus ?? "initializing";
}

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

export async function readChargers(input, verification, minimum) {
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
