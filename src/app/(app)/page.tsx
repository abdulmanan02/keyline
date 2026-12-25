import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { styles } from "@/components/styles";

export default async function HomePage() {
  const session = await auth();
  if (!session?.user) redirect("/signin");
  const { activeMembership } = session;

  return (
    <>
      <h1 className="text-2xl font-semibold">Keyline</h1>
      <p className="mt-2 text-gray-600">Signed in as {session.user.email}</p>
      {activeMembership ? (
        <p className={`mt-2 ${styles.muted}`}>Role: {activeMembership.role}</p>
      ) : (
        <p className="mt-4">You are not a member of any organization yet.</p>
      )}
    </>
  );
}
