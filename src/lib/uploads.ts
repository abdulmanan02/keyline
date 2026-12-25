import { z } from "zod";

import type { Actor } from "@/lib/roles";

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const MAX_PHOTOS = 5;

export const uploadRequest = z.object({
  contentType: z.enum(PHOTO_TYPES, "Photos must be JPEG, PNG or WebP"),
  size: z
    .number()
    .int()
    .positive("That file is empty")
    .max(MAX_PHOTO_BYTES, "Each photo must be 5 MB or smaller"),
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function newUploadKey({ organizationId, userId }: Actor) {
  return `${organizationId}/${userId}/${crypto.randomUUID()}`;
}

/** True only for a key this user was given in this organization. */
export function isOwnUploadKey({ organizationId, userId }: Actor, key: string) {
  const prefix = `${organizationId}/${userId}/`;
  return key.startsWith(prefix) && UUID.test(key.slice(prefix.length));
}

/** What the first bytes of a file say it is, whatever the client claimed. */
export function sniffImageType(bytes: Uint8Array): PhotoType | null {
  const startsWith = (signature: number[], offset = 0) =>
    signature.every((byte, i) => bytes[offset + i] === byte);

  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  // "RIFF" then, after a four byte length, "WEBP".
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) {
    return "image/webp";
  }
  return null;
}
