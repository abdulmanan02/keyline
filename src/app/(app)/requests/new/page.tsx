import { getPageContext } from "@/lib/context";
import { db } from "@/lib/db";
import { listUnitsForNewRequest } from "@/server/requests";

import { NewRequestForm } from "./new-request-form";

export default async function NewRequestPage() {
  const actor = await getPageContext(["OWNER", "MANAGER", "TENANT"]);
  const units = await db.$withRls(actor, (tx) => listUnitsForNewRequest(tx, actor));

  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">New maintenance request</h1>
      {units.length === 0 ? (
        <p>There is no unit you can raise a request for.</p>
      ) : (
        <NewRequestForm
          units={units.map((unit) => ({
            id: unit.id,
            name: `${unit.property.name}, ${unit.label}`,
          }))}
        />
      )}
    </>
  );
}
