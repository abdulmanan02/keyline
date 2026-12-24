import { PrismaClient } from "@prisma/client";

import { rlsExtension } from "@/lib/rls";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** Client without row level security context. Only for tables that have no policies (Auth.js). */
export const prisma = globalForPrisma.prisma ?? new PrismaClient();

// Reuse one client across hot reloads in development.
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

/** Use `db.$withRls(...)` for anything that touches tenant tables. */
export const db = prisma.$extends(rlsExtension);
