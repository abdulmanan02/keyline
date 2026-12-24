import type { DefaultSession } from "next-auth";

import type { MembershipSummary } from "@/lib/membership";

declare module "next-auth" {
  interface Session {
    user: { id: string } & DefaultSession["user"];
    activeMembership: MembershipSummary | null;
    memberships: MembershipSummary[];
  }
}
