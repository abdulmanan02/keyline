import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { signOutAction } from "@/app/actions/session";
import { auth } from "@/auth";
import { OrganizationSwitcher } from "@/components/organization-switcher";
import { styles } from "@/components/styles";
import { isStaff } from "@/lib/roles";

export default async function AppLayout({ children }: Readonly<{ children: ReactNode }>) {
  const session = await auth();
  if (!session?.user) redirect("/signin");
  const { activeMembership, memberships } = session;
  const staff = activeMembership !== null && isStaff(activeMembership.role);

  return (
    <div className="mx-auto max-w-3xl px-6 py-4">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3">
        <nav className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link href="/" className="font-semibold">
            Keyline
          </Link>
          {activeMembership && (
            <Link href="/requests" className={styles.link}>
              Requests
            </Link>
          )}
          {activeMembership && (
            <Link href="/assistant" className={styles.link}>
              Assistant
            </Link>
          )}
          {activeMembership?.role === "PARTNER" && (
            <Link href="/availability" className={styles.link}>
              Availability
            </Link>
          )}
          {staff && (
            <Link href="/triage" className={styles.link}>
              Triage
            </Link>
          )}
          {staff && (
            <Link href="/properties" className={styles.link}>
              Properties
            </Link>
          )}
        </nav>
        <div className="flex flex-wrap items-center gap-3">
          {activeMembership && (
            <OrganizationSwitcher
              memberships={memberships}
              activeOrganizationId={activeMembership.organizationId}
            />
          )}
          <form action={signOutAction}>
            <button type="submit" className={styles.secondaryButton}>
              Sign out
            </button>
          </form>
        </div>
      </header>
      {/* People paste long links and serial numbers. */}
      <main className="py-6 wrap-anywhere">{children}</main>
    </div>
  );
}
