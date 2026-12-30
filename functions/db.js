import { setTimeout as delay } from "node:timers/promises";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { BatchWriteCommand, DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";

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
