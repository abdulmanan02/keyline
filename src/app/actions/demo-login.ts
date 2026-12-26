"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { parseEnv } from "@/env";
import { prisma } from "@/lib/db";
import { DEMO_ROLES } from "@/lib/demo";
import { ForbiddenError } from "@/lib/guards";
import { clientAddress, rateLimit } from "@/lib/rate-limit";
import { createDemoSession } from "@/server/demo-login";

export async function demoSignIn(formData: FormData) {
  const env = parseEnv(process.env);
  // The buttons are hidden when this is off, but an action can be called without them.
  if (!env.DEMO_LOGINS) throw new ForbiddenError("Not allowed");
  const role = z.enum(DEMO_ROLES).parse(formData.get("role"));

  const from = clientAddress(await headers());
  const rate = await rateLimit(prisma, "signInByAddress", from, env.AUTH_SECRET);
  if (!rate.ok) redirect("/signin?error=TooManyRequests");

  const { sessionToken, expires } = await createDemoSession(prisma, role);
  // The cookie Auth.js reads, named as it names it.
  const secure = new URL(env.APP_URL).protocol === "https:";
  (await cookies()).set(`${secure ? "__Secure-" : ""}authjs.session-token`, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure,
    expires,
  });
  redirect("/");
}
