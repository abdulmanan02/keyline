import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { parseEnv, type StorageEnv } from "../env";
import { DomainError } from "./errors";
import { MAX_PHOTO_BYTES, sniffImageType, type PhotoType } from "./uploads";

export function createS3Client(env: StorageEnv) {
  return new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
    forcePathStyle: true,
    // Not every S3-compatible store accepts the SDK's default checksums on presigned uploads.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

export function createStorage(env: StorageEnv) {
  const client = createS3Client(env);
  const Bucket = env.S3_BUCKET;

  return {
    /** A short-lived URL that accepts exactly this type and size. */
    uploadUrl(Key: string, ContentType: PhotoType, ContentLength: number) {
      return getSignedUrl(
        client,
        new PutObjectCommand({ Bucket, Key, ContentType, ContentLength }),
        { expiresIn: 300, signableHeaders: new Set(["content-type", "content-length"]) },
      );
    },

    /** Check what actually arrived. A file that fails is deleted. */
    async verifyPhoto(Key: string) {
      const head = await client.send(new HeadObjectCommand({ Bucket, Key })).catch(() => {
        throw new DomainError("A photo did not finish uploading");
      });
      const size = head.ContentLength ?? 0;
      let contentType: PhotoType | null = null;
      if (size > 0 && size <= MAX_PHOTO_BYTES) {
        const { Body } = await client.send(
          new GetObjectCommand({ Bucket, Key, Range: "bytes=0-11" }),
        );
        contentType = Body ? sniffImageType(await Body.transformToByteArray()) : null;
      }
      if (!contentType || contentType !== head.ContentType) {
        await client.send(new DeleteObjectCommand({ Bucket, Key }));
        throw new DomainError("A file was not a valid JPEG, PNG or WebP photo");
      }
      return { key: Key, contentType, size };
    },

    downloadUrl(Key: string) {
      return getSignedUrl(client, new GetObjectCommand({ Bucket, Key }), { expiresIn: 60 });
    },
  };
}

let storage: ReturnType<typeof createStorage> | undefined;

export function getStorage() {
  storage ??= createStorage(parseEnv(process.env));
  return storage;
}
