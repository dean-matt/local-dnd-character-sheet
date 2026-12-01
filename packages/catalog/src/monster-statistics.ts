/** The numbers a form that replaces a creature's statistics, such as Polymorph's, takes from a monster row. */
import { ABILITIES } from "@dnd/rules";
import { isRecord } from "./entry-text.ts";

type Ability = (typeof ABILITIES)[number];

/** A monster's six scores, and the saves and skills its stat block lists, skills by lowercased name. */
export type MonsterStatistics = {
  scores: Record<Ability, number>;
  saves: Partial<Record<Ability, number>>;
  skills: Record<string, number>;
};

/**
 * A listed bonus as a number: `+9`, or `+4 (+6 while in snake form)`, which reads its first
 * figure. Text that scales, such as `+2 plus PB`, is a summoner's and reads as unlisted.
 */
function bonus(value: unknown): number | undefined {
  const match = typeof value === "string" ? /^([+-]?\d+)(?:\s*\(.*\))?$/.exec(value.trim()) : null;
  return match ? Number(match[1]) : undefined;
}

function listed(json: unknown): Record<string, number> {
  if (!isRecord(json)) return {};
  return Object.fromEntries(
    Object.entries(json).flatMap(([name, value]) => {
      const number = bonus(value);
      return number === undefined ? [] : [[name.toLowerCase(), number]];
    }),
  );
}

/**
 * The statistics of a monster in the 5etools bestiary shape, or null where it prints a score
 * that is not a plain number. `skill.other`, a choice among skills, is no listed skill.
 */
export function monsterStatistics(json: unknown): MonsterStatistics | null {
  if (!isRecord(json)) return null;
  const scores: Partial<Record<Ability, number>> = {};
  for (const ability of ABILITIES) {
    const score = json[ability];
    if (typeof score !== "number" || !Number.isInteger(score)) return null;
    scores[ability] = score;
  }
  const saves = listed(json.save);
  return {
    scores: scores as Record<Ability, number>,
    saves: Object.fromEntries(
      ABILITIES.flatMap((ability) => {
        const save = saves[ability];
        return save === undefined ? [] : [[ability, save]];
      }),
    ),
    skills: listed(json.skill),
  };
}
