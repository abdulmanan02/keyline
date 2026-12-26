import { randomBytes } from "node:crypto";

import type { PrismaClient, Role } from "@prisma/client";

import { demoAccount } from "@/lib/demo";
import { DomainError } from "@/lib/errors";

const DEMO_SESSION_MS = 2 * 60 * 60 * 1000;

/** A short session for a seeded demo account, without an email round trip. */
export async function createDemoSession(
  db: Pick<PrismaClient, "user" | "session">,
  role: Role,
  now = new Date(),
) {
  const { id, email } = demoAccount(role);
  // Both must match, so a real account can never be signed in this way.
  const user = await db.user.findFirst({ where: { id, email }, select: { id: true } });
  if (!user) throw new DomainError("The demo data is not loaded");

  const sessionToken = randomBytes(32).toString("hex");
  const expires = new Date(now.getTime() + DEMO_SESSION_MS);
  await db.session.create({ data: { sessionToken, userId: user.id, expires } });
  return { sessionToken, expires };
}
