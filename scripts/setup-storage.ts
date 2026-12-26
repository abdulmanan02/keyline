import { CreateBucketCommand, PutBucketCorsCommand } from "@aws-sdk/client-s3";

import { parseStorageEnv } from "../src/env";
import { createS3Client } from "../src/lib/storage";

// Creates the photo bucket and lets the browser upload to it from the app's origin.
async function main() {
  const env = parseStorageEnv(process.env);
  const client = createS3Client(env);
  const Bucket = env.S3_BUCKET;

  await client.send(new CreateBucketCommand({ Bucket })).catch((error: unknown) => {
    const name = error instanceof Error ? error.name : "";
    if (name !== "BucketAlreadyOwnedByYou" && name !== "BucketAlreadyExists") throw error;
  });
  await client.send(
    new PutBucketCorsCommand({
      Bucket,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: [new URL(env.APP_URL).origin],
            AllowedMethods: ["PUT"],
            AllowedHeaders: ["content-type"],
          },
        ],
      },
    }),
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
