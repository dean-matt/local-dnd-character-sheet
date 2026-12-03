import { Navigate, useParams } from "react-router";
import { ErrorState } from "../ErrorState.tsx";
import { useListedPages } from "../hooks/useListedPages.ts";
import { LoadingState } from "../LoadingState.tsx";

export function CharacterRedirect() {
  const { id = "" } = useParams();
  const { query, pages, pending } = useListedPages(id);

  if (pending) return <LoadingState label="Loading pages…" />;
  if (query.isError) return <ErrorState error={query.error} />;

  const [first] = pages;
  if (!first) {
    return (
      <section>
        <h1 className="font-semibold text-2xl">No pages to show</h1>
        <p className="mt-2 text-muted text-row">
          Every page is hidden or deleted. Manage pages, in the sidebar, shows one again, adds a
          page or restores the defaults.
        </p>
      </section>
    );
  }
  return <Navigate to={`/characters/${id}/p/${first.slug}`} replace />;
}
