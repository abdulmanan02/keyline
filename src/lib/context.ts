import type { Role } from "@prisma/client";
import { notFound, redirect } from "next/navigation";

import { auth } from "@/auth";
import { requireRole } from "@/lib/guards";
import type { Actor } from "@/lib/roles";

/** For pages: send signed-out users to sign in, and hide pages the role may not use. */
export async function getPageContext(roles: readonly Role[]): Promise<Actor> {
  const session = await auth();
  if (!session?.user) redirect("/signin");
  if (!session.activeMembership) redirect("/");

  const { organizationId, role } = session.activeMembership;
  if (!roles.includes(role)) notFound();
  return { userId: session.user.id, organizationId, role };
}

/** For server actions: throws unless the user holds one of the roles in the active organization. */
export async function getActionContext(roles: readonly Role[]): Promise<Actor> {
  const session = await auth();
  return requireRole(session?.activeMembership?.organizationId ?? "", roles);
}
