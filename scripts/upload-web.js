import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const endpoint = process.env.AWS_ENDPOINT_URL;
if (endpoint !== "http://ministack:4566") {
  throw new Error("Run the local upload with the project's bin/npm wrapper.");
}

const bucket = "ev-chargers-web-local";
const files = {
  "api.js": "text/javascript",
  "map.js": "text/javascript",
  "results.js": "text/javascript",
  "app.js": "text/javascript",
  "style.css": "text/css",
  "index.html": "text/html",
};

// The local API ID can change when MiniStack is recreated.
const routes = execFileSync("npm", ["run", "url", "--silent"], { encoding: "utf8" });
const api = routes.match(/^GET\s+(http:\/\/[^\s]+\/chargers)\s*$/m)?.[1];
if (!api) throw new Error("Could not find GET /chargers. Deploy the local stack first.");

// MiniStack expects the bucket in the request path. Publish the entry page last.
const s3 = new S3Client({ endpoint, forcePathStyle: true });
for (const [file, type] of Object.entries(files)) {
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: file,
      Body: await readFile(`web/${file}`),
      ContentType: `${type}; charset=utf-8`,
    }),
  );
  console.log("Uploaded", file);
}

const website = new URL(`http://${bucket}.s3-website.localhost:4566/index.html`);
website.searchParams.set("api", api);
console.log("Open", website.href);
