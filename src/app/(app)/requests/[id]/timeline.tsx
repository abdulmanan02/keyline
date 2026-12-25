import type { RequestEvent } from "@prisma/client";

import { styles } from "@/components/styles";
import { formatDateTime, label } from "@/lib/labels";

type Event = RequestEvent & { actor: { name: string | null; email: string } | null };

function summary(event: Event) {
  if (event.type === "COMMENT") return "commented";
  if (event.type === "ATTACHMENT") return "added a photo";
  if (!event.fromStatus) return "raised the request";
  return `moved it to ${label(event.toStatus ?? "").toLowerCase()}`;
}

export function Timeline({ events }: { events: Event[] }) {
  return (
    <ol className="flex flex-col gap-3 border-l border-gray-200 pl-4">
      {events.map((event) => (
        <li key={event.id}>
          <p className={styles.muted}>
            <span className="font-medium text-gray-900">
              {event.actor?.name ?? event.actor?.email ?? "System"}
            </span>{" "}
            {summary(event)} · {formatDateTime(event.createdAt)}
          </p>
          {event.body && <p className="mt-1 whitespace-pre-wrap">{event.body}</p>}
          {event.type === "ATTACHMENT" && (
            // A plain img: the source is a signed redirect that next/image cannot optimise.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/attachments/${event.id}`}
              alt="Photo attached to this request"
              className="mt-2 max-h-64 rounded border border-gray-200"
            />
          )}
        </li>
      ))}
    </ol>
  );
}
