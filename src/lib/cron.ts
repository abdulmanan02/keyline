import { createHash, timingSafeEqual } from "node:crypto";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** True when the request carries `Authorization: Bearer <secret>`. */
export function hasCronSecret(request: Request, secret: string) {
  const header = request.headers.get("authorization") ?? "";
  // Comparing digests takes the same time whatever the input's length or content.
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}
