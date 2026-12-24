"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";

import { db } from "@/lib/db";
import { requireRole } from "@/lib/guards";

const inputSchema = z.object({ organizationId: z.string().min(1) });

export async function switchOrganization(formData: FormData) {
  const { organizationId } = inputSchema.parse(Object.fromEntries(formData));
  await requireRole(organizationId, ["OWNER", "MANAGER", "TENANT", "PARTNER"]);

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
