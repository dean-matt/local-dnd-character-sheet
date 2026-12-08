import { openContentDb } from "../content.ts";

/**
 * Every tag a catalog humanoid carries, each once: a plain tag, or the `tag` of one with a
 * prefix, so `High elf` reads `elf`. Spans both editions, since a tag is a name and not a row.
 */
export function listHumanoidTags(dataDir: string): string[] {
  const db = openContentDb(dataDir);
  try {
    const rows = db
      .prepare(
        `SELECT DISTINCT
           CASE WHEN tag.type = 'object' THEN json_extract(tag.value, '$.tag') ELSE tag.value END
             AS name
         FROM entities, json_each(entities.json, '$.type.tags') AS tag
         WHERE entities.type = 'monster'
           AND json_extract(entities.json, '$.type.type') = 'humanoid'`,
      )
      .all() as { name: unknown }[];
    return rows.flatMap(({ name }) => (typeof name === "string" ? [name] : []));
  } finally {
    db.close();
  }
}
