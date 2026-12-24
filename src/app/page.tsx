import { redirect } from "next/navigation";

import { OrganizationSwitcher } from "@/app/organization-switcher";
import { auth, signOut } from "@/auth";

async function signOutAction() {
  "use server";
  await signOut({ redirectTo: "/signin" });
}

export default async function HomePage() {
  const session = await auth();
  if (!session?.user) redirect("/signin");

  const { activeMembership, memberships } = session;

  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-semibold">Keyline</h1>
      <p className="mt-2 text-gray-600">Signed in as {session.user.email}</p>
      {activeMembership ? (
        <>
          <OrganizationSwitcher
            memberships={memberships}
            activeOrganizationId={activeMembership.organizationId}
          />
          <p className="mt-2 text-sm text-gray-600">Role: {activeMembership.role}</p>
        </>
      ) : (
        <p className="mt-4">You are not a member of any organization yet.</p>
      )}
      <form action={signOutAction} className="mt-4">
        <button type="submit" className="rounded border border-gray-300 px-3 py-2">
          Sign out
        </button>
      </form>
    </main>
  );
}
