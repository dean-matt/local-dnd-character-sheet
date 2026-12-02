import { openContentDb } from "../content.ts";

export type SummonRow = { name: string; source: string };

/**
 * Every catalog monster whose stat block names `spell` of `source` as its summoner, its versions
 * among them, by name then source. Upstream's `summonedBySpell` is `Name|SOURCE`; case is ignored.
 * A scan of every monster's JSON, as the beasts list is: an index on the expression is the way
 * out if the bestiary outgrows it.
 */
export function listSummons(dataDir: string, spell: string, source: string): SummonRow[] {
  const db = openContentDb(dataDir);
  try {
    return db
      .prepare(
        `SELECT name, source FROM entities
         WHERE type = 'monster'
           AND lower(json_extract(json, '$.summonedBySpell')) = lower(? || '|' || ?)
         ORDER BY name, source`,
      )
      .all(spell, source) as SummonRow[];
  } finally {
    db.close();
  }
}
