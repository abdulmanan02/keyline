import { PrismaAdapter } from "@auth/prisma-adapter";
import NextAuth from "next-auth";
import type { Provider } from "next-auth/providers";
import GitHub from "next-auth/providers/github";
import Nodemailer from "next-auth/providers/nodemailer";

import { parseEnv } from "@/env";
import { db } from "@/lib/db";

const env = parseEnv(process.env);

export const githubEnabled = Boolean(env.AUTH_GITHUB_ID);

const providers: Provider[] = [
  Nodemailer({
    server: { host: env.EMAIL_SERVER_HOST, port: env.EMAIL_SERVER_PORT },
    from: env.EMAIL_FROM,
  }),
];
if (githubEnabled) providers.push(GitHub);

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(db),
  session: { strategy: "database" },
  pages: { signIn: "/signin" },
  providers,
});
