import type { VisitSlot } from "@prisma/client";

import { bookVisitAction } from "@/app/actions/visits";
import { ActionForm } from "@/components/action-form";
import { styles } from "@/components/styles";
import { formatDateTime } from "@/lib/labels";

type Props = {
  requestId: string;
  visit: VisitSlot | null;
  canBook: boolean;
  slots: VisitSlot[];
};

export function Visit({ requestId, visit, canBook, slots }: Props) {
  if (!visit && !canBook) return null;

  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-semibold">Visit</h2>
      {visit ? (
        <p className={styles.card}>{formatDateTime(visit.startsAt)}</p>
      ) : slots.length === 0 ? (
        <p className={styles.muted}>The partner has not offered any times yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {slots.map((slot) => (
            <li key={slot.id} className={`flex items-start justify-between gap-3 ${styles.card}`}>
              <span>{formatDateTime(slot.startsAt)}</span>
              <ActionForm action={bookVisitAction} submitLabel="Book" secondary>
                <input type="hidden" name="requestId" value={requestId} />
                <input type="hidden" name="slotId" value={slot.id} />
              </ActionForm>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
