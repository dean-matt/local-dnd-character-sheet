import type { Edition } from "@dnd/rules";
import { openContentDb } from "../content.ts";

export type BeastRow = { name: string; source: string; json: string };

/** Every catalog monster of `edition` typed a beast, swarms among them, by name then source. */
export function listBeasts(dataDir: string, edition: Edition): BeastRow[] {
  const db = openContentDb(dataDir);
  try {
    return db
      .prepare(
        `SELECT name, source, json FROM entities
         WHERE type = 'monster' AND edition = ?
           AND coalesce(json_extract(json, '$.type.type'), json_extract(json, '$.type')) = 'beast'
         ORDER BY name, source`,
      )
      .all(edition) as BeastRow[];
  } finally {
    db.close();
  }
}
