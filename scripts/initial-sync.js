import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";

const endpoint = process.env.AWS_ENDPOINT_URL;
if (endpoint !== "http://ministack:4566") {
  throw new Error("Run the local deploy with the project's bin/npm wrapper.");
}

const lambda = new LambdaClient({ endpoint });
const result = await lambda.send(
  new InvokeCommand({
    FunctionName: "ev-chargers-local-syncChargers",
    Payload: JSON.stringify({ trigger: "initial" }),
  }),
);

// Keep the local site available while the next scheduled run retries the import.
if (result.FunctionError) {
  console.warn("Initial charger sync failed. The schedule will retry in five minutes. Check the syncChargers logs.");
} else {
  console.log("Initial charger sync completed:", JSON.parse(Buffer.from(result.Payload).toString("utf8")));
}
