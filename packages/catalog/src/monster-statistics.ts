/** The numbers a form that replaces a creature's statistics, such as Polymorph's, takes from a monster row. */
import {
  ABILITIES,
  abilityModifier,
  challengeRatingValue,
  creatureProficiencyBonus,
} from "@dnd/rules";
import { isRecord } from "./entry-text.ts";

type Ability = (typeof ABILITIES)[number];

const SPEED_MODES = ["walk", "burrow", "climb", "fly", "swim"] as const;

type Speed = { walk: number } & Partial<Record<(typeof SPEED_MODES)[number], number>>;

/** An initiative bonus, and the Advantage or Disadvantage it rolls with, if any. */
type Initiative = { bonus: number; mode?: "advantage" | "disadvantage" };

/**
 * A monster's six scores, the saves and skills its stat block lists, skills by lowercased
 * name, and its armor class, proficiency bonus, initiative and speed.
 */
export type MonsterStatistics = {
  scores: Record<Ability, number>;
  saves: Partial<Record<Ability, number>>;
  skills: Record<string, number>;
  armorClass: number;
  proficiencyBonus: number;
  initiative: Initiative;
  speed: Speed;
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

/** The rating a proficiency bonus comes from: the plain one, not a lair's or a coven's. NaN where there is none. */
function plainRating(cr: unknown): number {
  const plain = isRecord(cr) ? cr.cr : cr;
  return typeof plain === "string" || typeof plain === "number"
    ? challengeRatingValue(`${plain}`)
    : Number.NaN;
}

const MODES: Record<string, Initiative["mode"]> = { adv: "advantage", dis: "disadvantage" };

/**
 * A stated initiative bonus, or the Dexterity modifier plus a multiple of the proficiency
 * bonus. An absent field is plain Dexterity. Null where neither reads as a number.
 */
export function monsterInitiative(json: Record<string, unknown>): Initiative | null {
  const stated = json.initiative ?? {};
  if (typeof stated === "number") return { bonus: stated };
  if (!isRecord(stated) || typeof json.dex !== "number") return null;
  const proficiency = typeof stated.proficiency === "number" ? stated.proficiency : 0;
  const proficient =
    proficiency === 0 ? 0 : proficiency * creatureProficiencyBonus(plainRating(json.cr));
  const total = abilityModifier(json.dex) + proficient;
  if (!Number.isFinite(total)) return null;
  const mode = MODES[`${stated.advantageMode}`];
  return mode ? { bonus: total, mode } : { bonus: total };
}

/** The first armor class printed, which any other qualifies. */
function armorClass(ac: unknown): number | undefined {
  const first = Array.isArray(ac) ? ac[0] : undefined;
  const value = isRecord(first) ? first.ac : first;
  return typeof value === "number" ? value : undefined;
}

/** Each mode's plain feet; an alternate or a choice of speeds is not read. No walking speed is 0. */
function speed(json: unknown): Speed | undefined {
  if (!isRecord(json)) return undefined;
  const modes = SPEED_MODES.flatMap((mode) => {
    const value = json[mode];
    const feet = isRecord(value) ? value.number : value;
    return typeof feet === "number" ? [[mode, feet]] : [];
  });
  return { walk: 0, ...Object.fromEntries(modes) };
}

/**
 * The statistics of a monster in the 5etools bestiary shape, or null where it prints a score,
 * an armor class, a challenge rating or a speed that is not a plain number. `skill.other`, a
 * choice among skills, is no listed skill.
 */
export function monsterStatistics(json: unknown): MonsterStatistics | null {
  if (!isRecord(json)) return null;
  const scores: Partial<Record<Ability, number>> = {};
  for (const ability of ABILITIES) {
    const score = json[ability];
    if (typeof score !== "number" || !Number.isInteger(score)) return null;
    scores[ability] = score;
  }
  const ac = armorClass(json.ac);
  const rating = plainRating(json.cr);
  const initiative = monsterInitiative(json);
  const speeds = speed(json.speed);
  if (ac === undefined || Number.isNaN(rating) || !initiative || !speeds) return null;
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
    armorClass: ac,
    proficiencyBonus: creatureProficiencyBonus(rating),
    initiative,
    speed: speeds,
  };
}
