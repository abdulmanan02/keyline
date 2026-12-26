import { PrismaAdapter } from "@auth/prisma-adapter";
import { headers } from "next/headers";
import NextAuth from "next-auth";
import type { Provider } from "next-auth/providers";
import GitHub from "next-auth/providers/github";
import Nodemailer from "next-auth/providers/nodemailer";

import { parseEnv } from "@/env";
import { db, prisma } from "@/lib/db";
import { smtpOptions } from "@/lib/mail/smtp";
import { pickActiveMembership } from "@/lib/membership";
import { clientAddress, rateLimit } from "@/lib/rate-limit";

const env = parseEnv(process.env);

export const githubEnabled = Boolean(env.AUTH_GITHUB_ID);

const providers: Provider[] = [
  Nodemailer({
    server: smtpOptions(env),
    from: env.EMAIL_FROM,
  }),
];
if (githubEnabled) providers.push(GitHub);

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "database" },
  pages: { signIn: "/signin" },
  providers,
  callbacks: {
    // Runs before a sign-in link is sent, whether it was asked for by the form or the API.
    async signIn({ user, email }) {
      if (!email?.verificationRequest) return true;
      const address = user.email?.toLowerCase() ?? "";
      const from = clientAddress(await headers());
      const byAddress = await rateLimit(prisma, "signInByAddress", from, env.AUTH_SECRET);
      const byEmail =
        byAddress.ok && (await rateLimit(prisma, "signInByEmail", address, env.AUTH_SECRET));
      return byEmail && byEmail.ok ? true : "/signin?error=TooManyRequests";
    },
    async session({ session, user }) {
      const rows = await db.$withRls({ userId: user.id }, (tx) =>
        tx.membership.findMany({
          where: { userId: user.id },
          include: { organization: { select: { name: true } } },
          orderBy: { createdAt: "asc" },
        }),
      );
      const memberships = rows.map((row) => ({
        organizationId: row.organizationId,
        organizationName: row.organization.name,
        role: row.role,
      }));
      const activeId =
        "activeOrganizationId" in session ? String(session.activeOrganizationId) : null;

      // Build the object field by field so the session token never reaches the client.
      return {
        expires: session.expires,
        user: { id: user.id, name: user.name, email: user.email, image: user.image },
        memberships,
        activeMembership: pickActiveMembership(memberships, activeId),
      };
    },
  },
});
