import { describe, expect, it } from "vitest";

import type { Actor } from "./roles";
import {
  isOwnUploadKey,
  MAX_PHOTO_BYTES,
  newUploadKey,
  sniffImageType,
  uploadRequest,
} from "./uploads";

const actor: Actor = { userId: "u1", organizationId: "o1", role: "TENANT" };

describe("uploadRequest", () => {
  it("accepts a photo within the limit", () => {
    const input = { contentType: "image/png", size: MAX_PHOTO_BYTES };
    expect(uploadRequest.safeParse(input).success).toBe(true);
  });

  it.each([
    { contentType: "image/svg+xml", size: 10 },
    { contentType: "image/png", size: MAX_PHOTO_BYTES + 1 },
    { contentType: "image/png", size: 0 },
  ])("rejects %o", (input) => {
    expect(uploadRequest.safeParse(input).success).toBe(false);
  });
});

describe("upload keys", () => {
  it("accepts the key just issued to the same user", () => {
    expect(isOwnUploadKey(actor, newUploadKey(actor))).toBe(true);
  });

  it("rejects another user's, another organization's and crafted keys", () => {
    const key = newUploadKey(actor);
    expect(isOwnUploadKey({ ...actor, userId: "u2" }, key)).toBe(false);
    expect(isOwnUploadKey({ ...actor, organizationId: "o2" }, key)).toBe(false);
    expect(isOwnUploadKey(actor, "o1/u1/../../o2/u9/file")).toBe(false);
  });
});

describe("sniffImageType", () => {
  it("recognises the accepted formats", () => {
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const webp = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(new Uint8Array(png))).toBe("image/png");
    expect(sniffImageType(new Uint8Array(webp))).toBe("image/webp");
  });

  it("returns null for anything else", () => {
    expect(sniffImageType(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});
