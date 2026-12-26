import { z } from "zod";

import { githubEnabled, signIn } from "@/auth";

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

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <main className="mx-auto max-w-sm p-8">
      <h1 className="text-2xl font-semibold">Sign in to Keyline</h1>
      {error === "TooManyRequests" && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          Too many sign-in attempts. Please wait a few minutes and try again.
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
