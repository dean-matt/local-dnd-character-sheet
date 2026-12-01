import type { catalogRowRecordSchema } from "@dnd/catalog";
import type { ReactNode } from "react";
import type { z } from "zod";
import { ErrorState } from "../../../ErrorState.tsx";
import type { useMonsterRow } from "../../../hooks/useMonsterRow.ts";
import { LoadingState } from "../../../LoadingState.tsx";

/** What `body` makes of the monster row `name` names, once it loads. */
export function MonsterRow({
  name,
  monster,
  body,
}: {
  name: string;
  monster: ReturnType<typeof useMonsterRow>;
  body: (monster: z.infer<typeof catalogRowRecordSchema>) => ReactNode;
}) {
  if (monster.isPending) return <LoadingState label={`Loading ${name}…`} />;
  if (monster.isError) return <ErrorState error={monster.error} />;
  return body(monster.data);
}
