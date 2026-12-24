import type { Role } from "@prisma/client";

import { auth } from "@/auth";
import { db } from "@/lib/db";

export class UnauthorizedError extends Error {
  readonly status = 401;
  override name = "UnauthorizedError";
}

export class ForbiddenError extends Error {
  readonly status = 403;
  override name = "ForbiddenError";
}

/**
 * Call at the top of every server action and route handler that touches organization data.
 * Reads the membership from the database so a role change applies immediately.
 */
export async function requireRole(organizationId: string, roles: readonly Role[]) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) throw new UnauthorizedError("Sign in required");

  // Prisma drops undefined filters, so reject a missing id before querying.
  if (!organizationId) throw new ForbiddenError("Not allowed");

  const membership = await db.$withRls({ userId, organizationId }, (tx) =>
    tx.membership.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
    }),
  );
  if (!membership || !roles.includes(membership.role)) throw new ForbiddenError("Not allowed");

  return { userId, organizationId, role: membership.role };
}

/** For route handlers: turn a guard failure into a response and rethrow anything else. */
export function guardErrorResponse(error: unknown): Response {
  if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  throw error;
}
