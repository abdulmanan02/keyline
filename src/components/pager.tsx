import Link from "next/link";

import { styles } from "@/components/styles";

type Props = {
  path: string;
  /** Filters to carry from page to page. */
  query?: URLSearchParams;
  cursor?: string;
  nextCursor: string | null;
};

/** Links to the first and the next page of a list that is read with a cursor. */
export function Pager({ path, query, cursor, nextCursor }: Props) {
  const href = (to?: string) => {
    const params = new URLSearchParams(query);
    if (to) params.set("cursor", to);
    return `${path}?${params}`;
  };

  return (
    <div className="mt-4 flex gap-4">
      {cursor && (
        <Link href={href()} className={styles.link}>
          First page
        </Link>
      )}
      {nextCursor && (
        <Link href={href(nextCursor)} className={styles.link}>
          Next page
        </Link>
      )}
    </div>
  );
}
