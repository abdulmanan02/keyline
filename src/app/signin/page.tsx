import { z } from "zod";

import { demoSignIn } from "@/app/actions/demo-login";
import { githubEnabled, signIn } from "@/auth";
import { parseEnv } from "@/env";
import { DEMO_ROLES, demoAccount } from "@/lib/demo";

const emailSchema = z.email();

async function signInWithEmail(formData: FormData) {
  "use server";
  const email = emailSchema.parse(formData.get("email"));
  await signIn("nodemailer", { email, redirectTo: "/" });
}

async function signInWithGitHub() {
  "use server";
  await signIn("github", { redirectTo: "/" });
}

/** Why Auth.js, or our own rate limit, sent someone back here. */
function explain(error: string) {
  switch (error) {
    case "TooManyRequests":
      return "Too many sign-in attempts. Please wait a few minutes and try again.";
    case "OAuthAccountNotLinked":
      return "There is already an account with that email. Use the sign-in link below instead.";
    default:
      return "Sign-in did not work. Please try again.";
  }
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const env = parseEnv(process.env);

  return (
    <main className="mx-auto max-w-sm p-8">
      <h1 className="text-2xl font-semibold">Sign in to Keyline</h1>
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {explain(error)}
        </p>
      )}
      <form action={signInWithEmail} className="mt-6 flex flex-col gap-3">
        <label htmlFor="email" className="text-sm font-medium">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          className="rounded border border-gray-300 px-3 py-2"
        />
        <button type="submit" className="rounded bg-gray-900 px-3 py-2 text-white">
          Email me a sign-in link
        </button>
      </form>
      {env.DEMO_LOGINS && (
        <section aria-labelledby="demo" className="mt-8 border-t border-gray-200 pt-4">
          <h2 id="demo" className="text-sm font-medium">
            Try the demo
          </h2>
          <form action={demoSignIn} className="mt-2 grid grid-cols-2 gap-2">
            {DEMO_ROLES.map((role) => (
              <button
                key={role}
                type="submit"
                name="role"
                value={role}
                className="rounded border border-gray-300 px-3 py-2 text-sm"
              >
                Sign in as {demoAccount(role).label}
              </button>
            ))}
          </form>
        </section>
      )}
      {githubEnabled && (
        <form action={signInWithGitHub} className="mt-3">
          <button type="submit" className="w-full rounded border border-gray-300 px-3 py-2">
            Continue with GitHub
          </button>
        </form>
      )}
    </main>
  );
}
