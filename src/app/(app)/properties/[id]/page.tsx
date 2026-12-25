import { notFound } from "next/navigation";

import { createUnitAction, deleteUnitAction, updatePropertyAction } from "@/app/actions/properties";
import { ActionForm } from "@/components/action-form";
import { PropertyFields } from "@/components/property-fields";
import { styles } from "@/components/styles";
import { getPageContext } from "@/lib/context";
import { db } from "@/lib/db";
import { STAFF_ROLES } from "@/lib/roles";

export default async function PropertyPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await getPageContext(STAFF_ROLES);
  const { id } = await params;
  const property = await db.$withRls(actor, (tx) =>
    tx.property.findFirst({
      where: { id, organizationId: actor.organizationId },
      include: { units: { orderBy: { label: "asc" } } },
    }),
  );
  if (!property) notFound();

  return (
    <>
      <h1 className="text-2xl font-semibold">{property.name}</h1>

      <h2 className="mt-6 mb-3 text-lg font-semibold">Units</h2>
      {property.units.length === 0 ? (
        <p className={styles.muted}>No units yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {property.units.map((unit) => (
            <li key={unit.id} className={`flex items-start justify-between gap-3 ${styles.card}`}>
              <span>{unit.label}</span>
              <ActionForm action={deleteUnitAction} submitLabel="Remove" secondary>
                <input type="hidden" name="unitId" value={unit.id} />
              </ActionForm>
            </li>
          ))}
        </ul>
      )}
      <ActionForm
        action={createUnitAction}
        submitLabel="Add unit"
        className="mt-3 flex flex-col gap-3"
      >
        <input type="hidden" name="propertyId" value={property.id} />
        <label className={styles.label}>
          New unit label
          <input name="label" required className={styles.input} />
        </label>
      </ActionForm>

      <h2 className="mt-8 mb-3 text-lg font-semibold">Details</h2>
      <ActionForm action={updatePropertyAction} submitLabel="Save">
        <input type="hidden" name="propertyId" value={property.id} />
        <PropertyFields values={property} />
      </ActionForm>
    </>
  );
}
