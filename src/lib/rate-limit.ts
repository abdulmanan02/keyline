import { createHmac } from "node:crypto";

import type { PrismaClient } from "@prisma/client";

/** Every limit in one place: how many, in how many seconds. */
export const LIMITS = {
  // Sign-in links: enough to mistype and retry, not enough to flood someone's inbox.
  signInByEmail: { limit: 5, seconds: 15 * 60 },
  signInByAddress: { limit: 30, seconds: 15 * 60 },
  webhookByAddress: { limit: 300, seconds: 60 },
  // Each photo takes up storage whether or not a request is ever sent with it.
  uploadByUser: { limit: 60, seconds: 60 * 60 },
  // Every assistant message costs money.
  assistantBurst: { limit: 20, seconds: 5 * 60 },
  assistantDaily: { limit: 200, seconds: 24 * 60 * 60 },
} as const;

export type LimitName = keyof typeof LIMITS;

type Db = Pick<PrismaClient, "$queryRaw">;

/** Count this attempt. `retryAfter` is in seconds, and is 0 while under the limit. */
export async function rateLimit(db: Db, name: LimitName, subject: string, secret: string) {
  const { limit, seconds } = LIMITS[name];
  const key = createHmac("sha256", secret).update(`${name}:${subject}`).digest("base64url");
  const [row] = await db.$queryRaw<{ hits: number }[]>`
    SELECT rate_limit_hit(${key}, ${seconds}::int) AS hits`;
  const ok = row.hits <= limit;
  return { ok, retryAfter: ok ? 0 : seconds - (Math.floor(Date.now() / 1000) % seconds) };
}

/**
 * The caller's IP address, as the proxy in front of the app reports it. Vercel overwrites this
 * header, so it cannot be forged there; self-hosting needs a proxy that does the same.
 */
export function clientAddress(headers: Headers) {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export function tooManyRequests(retryAfter: number) {
  return Response.json(
    { error: "Too many requests. Please try again shortly." },
    { status: 429, headers: { "retry-after": String(retryAfter) } },
  );
}
