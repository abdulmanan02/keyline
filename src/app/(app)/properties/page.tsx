import Link from "next/link";

import { createPropertyAction } from "@/app/actions/properties";
import { ActionForm } from "@/components/action-form";
import { PropertyFields } from "@/components/property-fields";
import { styles } from "@/components/styles";
import { getPageContext } from "@/lib/context";
import { db } from "@/lib/db";
import { STAFF_ROLES } from "@/lib/roles";

export default async function PropertiesPage() {
  const actor = await getPageContext(STAFF_ROLES);
  const properties = await db.$withRls(actor, (tx) =>
    tx.property.findMany({
      where: { organizationId: actor.organizationId },
      include: { _count: { select: { units: true } } },
      orderBy: { name: "asc" },
    }),
  );

  return (
    <>
      <h1 className="text-2xl font-semibold">Properties</h1>
      {properties.length === 0 ? (
        <p className={`mt-4 ${styles.muted}`}>No properties yet.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {properties.map((property) => (
            <li key={property.id} className={styles.card}>
              <Link href={`/properties/${property.id}`} className={styles.link}>
                {property.name}
              </Link>
              <p className={styles.muted}>
                {property.addressLine}, {property.city} {property.postcode} ·{" "}
                {property._count.units} {property._count.units === 1 ? "unit" : "units"}
              </p>
            </li>
          ))}
        </ul>
      )}
      <h2 className="mt-8 mb-3 text-lg font-semibold">Add a property</h2>
      <ActionForm action={createPropertyAction} submitLabel="Add property">
        <PropertyFields />
      </ActionForm>
    </>
  );
}
