import { PutObjectCommand } from "@aws-sdk/client-s3";
import { beforeAll, describe, expect, it } from "vitest";

import { testDatabaseUrls } from "../../test/database-urls";
import { parseEnv } from "../env";
import { createS3Client, createStorage } from "./storage";

testDatabaseUrls(); // loads .env
const env = parseEnv(process.env);
const storage = createStorage(env);

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const key = () => `test/${crypto.randomUUID()}`;

const put = (url: string, body: Uint8Array<ArrayBuffer>, type = "image/png") =>
  fetch(url, { method: "PUT", body, headers: { "content-type": type } });

describe("photo storage", () => {
  beforeAll(async () => {
    // Fails with a clear message if `pnpm storage:setup` has not been run.
    await createS3Client(env).send(
      new PutObjectCommand({ Bucket: env.S3_BUCKET, Key: "test/ready", Body: "ok" }),
    );
  });

  it("accepts the upload that was signed for", async () => {
    const id = key();
    const response = await put(await storage.uploadUrl(id, "image/png", png.length), png);
    expect(response.status).toBe(200);
    await expect(storage.verifyPhoto(id)).resolves.toMatchObject({
      contentType: "image/png",
      size: png.length,
    });
    expect((await fetch(await storage.downloadUrl(id))).status).toBe(200);
  });

  it("refuses a different size or type from the one signed", async () => {
    const url = await storage.uploadUrl(key(), "image/png", png.length);
    expect((await put(url, new Uint8Array(png.length + 1))).ok).toBe(false);
    expect((await put(url, png, "text/html")).ok).toBe(false);
  });

  it("deletes a file whose contents are not the photo it claimed to be", async () => {
    const id = key();
    const html = new Uint8Array(new TextEncoder().encode("<script>x</script>"));
    await put(await storage.uploadUrl(id, "image/png", html.length), html);
    await expect(storage.verifyPhoto(id)).rejects.toThrow("not a valid");
    await expect(storage.verifyPhoto(id)).rejects.toThrow("did not finish");
  });

  it("is not readable without a signature", async () => {
    const anonymous = await fetch(`${env.S3_ENDPOINT}/${env.S3_BUCKET}/test/ready`);
    expect(anonymous.status).toBe(403);
  });
});
