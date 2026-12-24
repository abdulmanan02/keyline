"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";

import { auth } from "@/auth";
import { db } from "@/lib/db";

const inputSchema = z.object({ organizationId: z.string().min(1) });

export async function switchOrganization(formData: FormData) {
  const { organizationId } = inputSchema.parse(Object.fromEntries(formData));
  const session = await auth();
  if (!session?.memberships.some((m) => m.organizationId === organizationId)) {
    throw new Error("You do not belong to that organization");
  }

  const jar = await cookies();
  const sessionToken = (jar.get("__Secure-authjs.session-token") ?? jar.get("authjs.session-token"))
    ?.value;
  if (!sessionToken) throw new Error("No session");

  await db.session.update({
    where: { sessionToken },
    data: { activeOrganizationId: organizationId },
  });
  revalidatePath("/", "layout");
}
