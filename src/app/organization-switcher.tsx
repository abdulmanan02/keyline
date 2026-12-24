import { switchOrganization } from "@/app/actions/organization";
import type { MembershipSummary } from "@/lib/membership";

type Props = { memberships: MembershipSummary[]; activeOrganizationId: string };

export function OrganizationSwitcher({ memberships, activeOrganizationId }: Props) {
  return (
    <form action={switchOrganization} className="mt-4 flex items-center gap-2">
      <label htmlFor="organizationId" className="text-sm font-medium">
        Organization
      </label>
      <select
        key={activeOrganizationId}
        id="organizationId"
        name="organizationId"
        defaultValue={activeOrganizationId}
        className="rounded border border-gray-300 px-2 py-1"
      >
        {memberships.map((m) => (
          <option key={m.organizationId} value={m.organizationId}>
            {m.organizationName}
          </option>
        ))}
      </select>
      <button type="submit" className="rounded border border-gray-300 px-3 py-1">
        Switch
      </button>
    </form>
  );
}
