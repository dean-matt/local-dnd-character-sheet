/** The numbers a form that replaces a creature's statistics, such as Polymorph's, takes from a monster row. */
import {
  ABILITIES,
  abilityModifier,
  challengeRatingValue,
  creatureProficiencyBonus,
} from "@dnd/rules";
import { isRecord, list } from "./entry-text.ts";

type Ability = (typeof ABILITIES)[number];

const SPEED_MODES = ["walk", "burrow", "climb", "fly", "swim"] as const;

type Speed = { walk: number } & Partial<Record<(typeof SPEED_MODES)[number], number>>;

/** An initiative bonus, and the Advantage or Disadvantage it rolls with, if any. */
type Initiative = { bonus: number; mode?: "advantage" | "disadvantage" };

/**
 * One damage roll of a hit: its dice, such as `3d10`, empty where it deals a flat number, the
 * flat number added, and the lowercased type, such as `necrotic or radiant`.
 */
type Damage = { dice: string; bonus: number; type: string };

/**
 * An action that makes an attack roll: its name as printed, markup included, its to-hit
 * bonus, and the damage rolls of a hit, joined by "plus"; empty where the hit's wording is
 * not read, such as a type the attacker chooses.
 */
type MonsterAttack = { name: string; bonus: number; damage: Damage[] };

/**
 * A monster's six scores, the saves and skills its stat block lists, skills by lowercased
 * name, its armor class, proficiency bonus, initiative and speed, and its attacks.
 */
export type MonsterStatistics = {
  scores: Record<Ability, number>;
  saves: Partial<Record<Ability, number>>;
  skills: Record<string, number>;
  armorClass: number;
  proficiencyBonus: number;
  initiative: Initiative;
  speed: Speed;
  attacks: MonsterAttack[];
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

/** `3d10 + 6` as its dice and its flat number; undefined where it is not dice and numbers added. */
function damageRoll(notation: string): { dice: string; bonus: number } | undefined {
  const plain = notation.replace(/\s/g, "");
  if (!/^\d*d\d+(?:[+-](?:\d*d\d+|\d+))*$/.test(plain)) return undefined;
  const terms = plain.match(/[+-]?[^+-]+/g) ?? [];
  const dice = terms.filter((term) => term.includes("d")).join("");
  const bonus = terms.filter((term) => !term.includes("d")).reduce((sum, n) => sum + Number(n), 0);
  return { dice: dice.replace(/^\+/, ""), bonus };
}

const ATTACK = /^\{@atkr? [^}]+\} \{@hit (-?\d+)\}/;
/** `7 ({@damage 2d6})`, `{@damage 2d6}` or a flat `1`, then its type, which may be a choice of two. */
const ROLL = String.raw`(?:\d+ \(\{@damage ([^}]+)\}\)|\{@damage ([^}]+)\}|(\d+)) (\w+(?: or \w+)?) damage`;
const HIT = new RegExp(String.raw`^\{@h\}${ROLL}`);
const PLUS = new RegExp(`^ plus ${ROLL}`);

/** The damage a hit deals and each roll "plus" adds to it; a versatile "or" and a save's damage are not a hit's. */
function hitDamage(text: string): Damage[] {
  const at = text.indexOf("{@h}");
  let rest = at < 0 ? "" : text.slice(at);
  const rolls: Damage[] = [];
  for (let match = HIT.exec(rest); match; match = PLUS.exec(rest)) {
    const [, averaged, bare, flat, type = ""] = match;
    const roll = flat ? { dice: "", bonus: Number(flat) } : damageRoll(averaged ?? bare ?? "");
    if (!roll) return [];
    rolls.push({ ...roll, type: type.toLowerCase() });
    rest = rest.slice(match[0].length);
  }
  return rolls;
}

/**
 * The actions that make an attack roll with a printed bonus. One whose bonus scales with a
 * summoner's, such as `PB + {@hit 3}`, is not read.
 */
function monsterAttacks(actions: unknown): MonsterAttack[] {
  return list(actions).flatMap((action) => {
    if (!isRecord(action) || typeof action.name !== "string") return [];
    const text = list(action.entries)[0];
    const attack = typeof text === "string" ? ATTACK.exec(text) : null;
    if (!attack) return [];
    return [{ name: action.name, bonus: Number(attack[1]), damage: hitDamage(attack.input) }];
  });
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
    attacks: monsterAttacks(json.action),
  };
}
