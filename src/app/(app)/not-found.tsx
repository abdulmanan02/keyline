import Link from "next/link";

import { styles } from "@/components/styles";

export default function NotFound() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Not found</h1>
      <p className="mt-2">There is nothing here, or it is not yours to see.</p>
      <Link href="/" className={`mt-4 inline-block ${styles.link}`}>
        Back to the start
      </Link>
    </>
  );
}
