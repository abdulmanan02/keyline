import Link from "next/link";

import { addSlotAction, removeSlotAction } from "@/app/actions/visits";
import { ActionForm } from "@/components/action-form";
import { styles } from "@/components/styles";
import { getPageContext } from "@/lib/context";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/labels";

export default async function AvailabilityPage() {
  const actor = await getPageContext(["PARTNER"]);
  const slots = await db.$withRls(actor, (tx) =>
    tx.visitSlot.findMany({
      where: { organizationId: actor.organizationId, endsAt: { gt: new Date() } },
      orderBy: { startsAt: "asc" },
    }),
  );

  return (
    <>
      <h1 className="text-2xl font-semibold">Availability</h1>
      <p className={`mt-1 ${styles.muted}`}>Times you can visit, in UK time.</p>
      {slots.length === 0 ? (
        <p className={`mt-4 ${styles.muted}`}>No times offered yet.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {slots.map((slot) => (
            <li key={slot.id} className={`flex items-start justify-between gap-3 ${styles.card}`}>
              <span>{formatDateTime(slot.startsAt)}</span>
              {slot.requestId ? (
                <Link href={`/requests/${slot.requestId}`} className={styles.link}>
                  Booked
                </Link>
              ) : (
                <ActionForm action={removeSlotAction} submitLabel="Remove" secondary>
                  <input type="hidden" name="slotId" value={slot.id} />
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      )}
      <h2 className="mt-8 mb-3 text-lg font-semibold">Offer a time</h2>
      <ActionForm action={addSlotAction} submitLabel="Add time">
        <label className={styles.label}>
          Start
          <input name="start" type="datetime-local" required className={styles.input} />
        </label>
        <label className={styles.label}>
          Length
          <select name="minutes" defaultValue="60" className={styles.input}>
            <option value="30">30 minutes</option>
            <option value="60">1 hour</option>
            <option value="120">2 hours</option>
            <option value="240">4 hours</option>
          </select>
        </label>
      </ActionForm>
    </>
  );
}
