import NotFound from "./(app)/not-found";

/** For addresses outside the application, which have no page frame around them. */
export default function RootNotFound() {
  return (
    <main className="mx-auto max-w-3xl p-6">
      <NotFound />
    </main>
  );
}
