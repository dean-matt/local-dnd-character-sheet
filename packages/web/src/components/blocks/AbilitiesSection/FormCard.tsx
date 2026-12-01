import type { catalogRowRecordSchema } from "@dnd/catalog";
import type { ContentRef } from "@dnd/character";
import type { ReactNode } from "react";
import type { z } from "zod";
import { useMonsterRow } from "../../../hooks/useMonsterRow.ts";
import { Card } from "../../Card.tsx";
import { MonsterRow } from "./MonsterRow.tsx";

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
  const monster = useMonsterRow(form);
  if (!form) return null;
  return (
    <Card title={title(form.name)}>
      <MonsterRow name={form.name} monster={monster} body={body} />
    </Card>
  );
}
