import { catalogRowRecordSchema } from "@dnd/catalog";
import type { ContentRef } from "@dnd/character";
import { skipToken, useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { z } from "zod";
import { ErrorState } from "../../../ErrorState.tsx";
import { LoadingState } from "../../../LoadingState.tsx";
import { apiGet } from "../../../lib/api.ts";
import { retryUnlessClientError } from "../../../lib/retryUnlessClientError.ts";
import { Card } from "../../Card.tsx";

/**
 * A card holding what `body` makes of a form's catalog monster row, the form the character has
 * taken; nothing renders, and no row is read, while `form` is null.
 */
export function FormCard({
  form,
  title,
  body,
}: {
  form: ContentRef | null;
  title: (name: string) => string;
  body: (monster: z.infer<typeof catalogRowRecordSchema>) => ReactNode;
}) {
  const monster = useQuery({
    queryKey: ["catalog", "monster", form?.name, form?.source],
    queryFn: form
      ? () =>
          apiGet(
            `/catalog/monster/${encodeURIComponent(form.name)}/${encodeURIComponent(form.source)}`,
            catalogRowRecordSchema,
          )
      : skipToken,
    retry: retryUnlessClientError,
  });
  if (!form) return null;
  return (
    <Card title={title(form.name)}>
      {monster.isPending ? (
        <LoadingState label={`Loading ${form.name}…`} />
      ) : monster.isError ? (
        <ErrorState error={monster.error} />
      ) : (
        body(monster.data)
      )}
    </Card>
  );
}
