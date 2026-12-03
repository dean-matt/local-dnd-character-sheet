/**
 * A class-granted creature's stat block scaled to the character it serves. A summoned one, such as
 * the Steel Defender, has upstream write what scales as text: `13 + PB` for an armor class, `+1
 * plus PB` for a save, `{@damage 1d8 + PB}` for damage, `{@hitYourSpellAttack}` for an attack
 * bonus, and its hit points as a sentence. Each `PB` becomes the proficiency bonus, summed into
 * the number before it; the attack bonus becomes the summoner's, and the hit points the number
 * given. A 2024 one, such as the Primal Companion's beast, writes `13 plus your Wisdom modifier`
 * and `{@damage 1d8 + 2} plus your Wisdom modifier`, each summed with the summoner's modifier,
 * and a trait that adds the proficiency bonus to its checks and saves. A beast companion, such as the Ranger's Companion's, is a plain beast whose numbers
 * the proficiency bonus raises. A spell's summon, such as Summon Beast's Bestial Spirit, writes
 * what scales with the level cast: `summonSpellLevel` in a roll, and the armor class and hit points
 * as text.
 */
import { ABILITIES, abilityModifier } from "@dnd/rules";
import { z } from "zod";
import { monsterHitPoints } from "./beast-shape.ts";
import type { Entries } from "./entry.ts";
import { isRecord } from "./entry-text.ts";
import { monsterEntries } from "./monster.ts";

type Json = Record<string, unknown>;
type Ability = (typeof ABILITIES)[number];

/**
 * What the summoner brings: a null `attackBonus` leaves upstream's own words for it,
 * `armorClassBonus` raises each armor class the block prints, and `abilityModifier` fills each
 * `your Wisdom modifier` the block names.
 */
export type SummonScale = {
  proficiencyBonus: number;
  attackBonus: number | null;
  hitPoints: number;
  hitDice?: string;
  armorClassBonus?: number;
  abilityModifier?: (ability: Ability) => number;
};

const ABILITY_NAMES: Record<string, Ability> = {
  Strength: "str",
  Dexterity: "dex",
  Constitution: "con",
  Intelligence: "int",
  Wisdom: "wis",
  Charisma: "cha",
};
const YOUR_MODIFIER = String.raw`\s*(?:\+|plus)\s*your (${Object.keys(ABILITY_NAMES).join("|")}) modifier`;
/** `{@damage 1d8 + 2} plus your Wisdom modifier`: a roll the summoner's modifier adds to. */
const ROLL_WITH_MODIFIER = new RegExp(String.raw`\{@(damage|dice) ([^}|]+)\}${YOUR_MODIFIER}`, "g");
/** `13 plus your Wisdom modifier`, from the first number not preceded by a digit or `d`. */
const NUMBER_WITH_MODIFIER = new RegExp(String.raw`(?<![\dd])(\d+)${YOUR_MODIFIER}`, "g");

function withModifiers(text: string, abilityModifier: (ability: Ability) => number): string {
  const modifier = (name: string) => abilityModifier(ABILITY_NAMES[name] as Ability);
  return text
    .replace(
      ROLL_WITH_MODIFIER,
      (_, tag: string, dice: string, name: string) =>
        `{@${tag} ${raisedDamage(dice, modifier(name))}}`,
    )
    .replace(NUMBER_WITH_MODIFIER, (_, n: string, name: string) => `${Number(n) + modifier(name)}`);
}

/** A trait such as Primal Bond: `Add your Proficiency Bonus to any ability check or saving throw`. */
const CHECKS_AND_SAVES = /Proficiency Bonus\}? to any ability check or saving throw/;

/**
 * Where a trait adds the proficiency bonus to every check and save, each save it then makes,
 * and a passive Perception raised by it.
 */
function bondedChecksAndSaves(json: Json, proficiencyBonus: number): Json {
  if (!Array.isArray(json.trait) || !CHECKS_AND_SAVES.test(JSON.stringify(json.trait))) return {};
  const save = Object.fromEntries(
    ABILITIES.flatMap((ability) => {
      const score = json[ability];
      return typeof score === "number"
        ? [[ability, signed(abilityModifier(score) + proficiencyBonus)]]
        : [];
    }),
  );
  return {
    save,
    ...(typeof json.passive === "number" && { passive: json.passive + proficiencyBonus }),
  };
}

/** `(PB × 2)` reads as `PB × 2`, so the patterns below need no parentheses. */
const BRACKETED_PB = /\(\s*(PB(?:\s*×\s*\d+)?)\s*\)/g;
/**
 * A run of whole numbers joined by `+` or `plus` and ending in `PB` or a multiple of it. The run
 * starts at the first number not preceded by a digit or `d`, so `1d8 + 2 + PB` keeps its die.
 */
const SUM_WITH_PB =
  /(?<![\dd])([+-]?)(\d+)((?:\s*(?:\+|plus)\s*\d+)*)\s*(?:\+|plus)\s*PB\b(?:\s*×\s*(\d+))?/g;
const BARE_PB = /\bPB\b(?:\s*×\s*(\d+))?/g;

function scaledText(text: string, { proficiencyBonus, attackBonus }: SummonScale): string {
  const pb = (times: string | undefined) => proficiencyBonus * (times ? Number(times) : 1);
  const summed = text
    .replace(BRACKETED_PB, "$1")
    .replace(SUM_WITH_PB, (_, sign: string, first: string, rest: string, times) => {
      const total =
        (sign === "-" ? -1 : 1) * Number(first) +
        [...rest.matchAll(/\d+/g)].reduce((sum, [n]) => sum + Number(n), 0) +
        pb(times);
      return sign && total >= 0 ? `+${total}` : `${total}`;
    });
  const bare = summed.replace(BARE_PB, (_, times) => `${pb(times)}`);
  return attackBonus === null
    ? bare
    : bare.replace(/\{@hitYourSpellAttack(?:\s[^}]*)?\}/g, `{@hit ${attackBonus}}`);
}

function mapStrings(value: unknown, change: (text: string) => string): unknown {
  if (typeof value === "string") return change(value);
  if (Array.isArray(value)) return value.map((each) => mapStrings(each, change));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, each]) => [key, mapStrings(each, change)]),
  );
}

/** Upstream's armor class is a number, `{ ac }`, or `{ special }` text that opens with one. */
function raisedArmorClass(ac: unknown, bonus: number): unknown {
  if (typeof ac === "number") return ac + bonus;
  if (typeof ac !== "object" || ac === null) return ac;
  if ("ac" in ac && typeof ac.ac === "number") return { ...ac, ac: ac.ac + bonus };
  if ("special" in ac && typeof ac.special === "string") {
    return { ...ac, special: ac.special.replace(/^\d+/, (n) => `${Number(n) + bonus}`) };
  }
  return ac;
}

export function summonEntries(json: Json, scale: SummonScale): Entries {
  const { hitPoints, hitDice, armorClassBonus, abilityModifier, proficiencyBonus } = scale;
  const block = mapStrings(json, (text) => {
    const scaled = scaledText(text, scale);
    return abilityModifier ? withModifiers(scaled, abilityModifier) : scaled;
  }) as Json;
  return monsterEntries({
    ...block,
    ...bondedChecksAndSaves(json, proficiencyBonus),
    ...(armorClassBonus &&
      Array.isArray(block.ac) && {
        ac: block.ac.map((ac) => raisedArmorClass(ac, armorClassBonus)),
      }),
    hp: { average: hitPoints, ...(hitDice && { formula: hitDice }) },
  });
}

/** A catalog monster a spell summons, as `GET /summons` lists them. */
export const summonsResponseSchema = z.strictObject({
  items: z.array(z.strictObject({ name: z.string().min(1), source: z.string().min(1) })),
});

/**
 * Hit points a spell's summon prints for the level cast: `40 + 10 for each spell level above 4th`,
 * `5 + 10 per spell level`, or a plain number. Null where it prints none of these, such as the
 * `20 (Air only) or 30 (Land and Water only)` of a stat block whose versions each print one.
 */
export function spellSummonHitPoints(json: Json, level: number): number | null {
  const hp = isRecord(json.hp) ? json.hp.special : undefined;
  if (typeof hp !== "string") return monsterHitPoints(json);
  const above = /^(\d+) \+ (\d+) for each spell level above (\d+)/.exec(hp);
  if (above) return Number(above[1]) + Number(above[2]) * Math.max(level - Number(above[3]), 0);
  const per = /^(\d+) \+ (\d+) per spell level/.exec(hp);
  if (per) return Number(per[1]) + Number(per[2]) * level;
  return monsterHitPoints(json);
}

/** `1d8 + 4 + summonSpellLevel` at level 3 reads `1d8 + 7`; `(summonSpellLevel - 3)d6` at 5, `2d6`. */
function spellLevelNotation(notation: string, level: number): string {
  return notation
    .replace(/\(\s*summonSpellLevel\s*-\s*(\d+)\s*\)/g, (_, n: string) => `${level - Number(n)}`)
    .replace(/summonSpellLevel/g, `${level}`)
    .replace(/(\d*d\d+)((?:\s*\+\s*\d+)+)$/, (_, dice: string, sum: string) => {
      const total = [...sum.matchAll(/\d+/g)].reduce((all, [n]) => all + Number(n), 0);
      return `${dice} + ${total}`;
    });
}

/** A roll that names the spell's level, with its display text, which prints the lowest level's, dropped. */
const SPELL_LEVEL_ROLL = /\{@(damage|dice) ([^}|]*summonSpellLevel[^}|]*)(?:\|[^}]*)?\}/g;

/** An armor class of `11 + the spell's level` or `10 + 1 per spell level`, summed at `level`. */
const spellLevelArmorClass = (text: string, level: number) =>
  text
    .replace(
      /^(\d+) \+ (?:the level of the spell|the spell's level)/,
      (_, base: string) => `${Number(base) + level}`,
    )
    .replace(
      /^(\d+) \+ (\d+) per spell level/,
      (_, base: string, per: string) => `${Number(base) + Number(per) * level}`,
    );

/**
 * A spell's summon, such as the Bestial Spirit Summon Beast calls, at the level it was cast: each
 * roll that names the spell's level summed, the armor class and `hitPoints` for that level, Hit
 * Dice where the hit points name a die per level, and the caster's spell attack bonus on each
 * attack where `attackBonus` is not null. A stat block that names no spell level, or one with a
 * null `level` because no spell summoned it, reads as printed but for `hitPoints`.
 */
export function spellSummonEntries(
  json: Json,
  {
    level,
    attackBonus,
    hitPoints,
    edition,
  }: {
    level: number | null;
    attackBonus: number | null;
    hitPoints: number;
    edition?: string | null;
  },
): Entries {
  const block = mapStrings(json, (text) => {
    const rolled =
      level === null
        ? text
        : text.replace(
            SPELL_LEVEL_ROLL,
            (_, tag: string, notation: string) =>
              `{@${tag} ${spellLevelNotation(notation, level)}}`,
          );
    return attackBonus === null
      ? rolled
      : rolled.replace(/\{@hitYourSpellAttack(?:\s[^}]*)?\}/g, `{@hit ${attackBonus}}`);
  }) as Json;
  const hp = isRecord(json.hp) ? json.hp : {};
  const die = typeof hp.special === "string" ? /\[d(\d+)s\]/.exec(hp.special)?.[1] : undefined;
  const formula =
    die && level !== null
      ? `${level}d${die}`
      : hp.average === hitPoints && typeof hp.formula === "string"
        ? hp.formula
        : undefined;
  return monsterEntries(
    {
      ...block,
      ...(level !== null &&
        Array.isArray(block.ac) && {
          ac: block.ac.map((ac) =>
            isRecord(ac) && typeof ac.special === "string"
              ? { ...ac, special: spellLevelArmorClass(ac.special, level) }
              : ac,
          ),
        }),
      hp: { average: hitPoints, ...(formula && { formula }) },
    },
    edition,
  );
}

const signed = (value: number) => (value < 0 ? `${value}` : `+${value}`);

/** A printed bonus, `+4`, raised by `bonus`; text that opens with no number stays as it is. */
const raisedBonus = (printed: unknown, bonus: number) =>
  typeof printed === "string"
    ? printed.replace(/^[+-]?\d+/, (n) => signed(Number(n) + bonus))
    : printed;

const raisedBonuses = (bonuses: unknown, bonus: number) =>
  typeof bonuses === "object" && bonuses !== null
    ? Object.fromEntries(
        Object.entries(bonuses).map(([key, printed]) => [key, raisedBonus(printed, bonus)]),
      )
    : bonuses;

/** A dice expression, `2d4 + 2`, with `bonus` summed into its modifier. */
function raisedDamage(dice: string, bonus: number): string {
  const [, roll = dice, sign, modifier] = /^(.*?)(?:\s*([+-])\s*(\d+))?$/.exec(dice) ?? [];
  const total = (sign === "-" ? -1 : 1) * Number(modifier ?? 0) + bonus;
  return total === 0 ? roll : `${roll} ${total < 0 ? "-" : "+"} ${Math.abs(total)}`;
}

/**
 * The damage a hit deals, `{@h}7 ({@damage 2d4 + 2}) piercing damage`, or a flat `{@h}1 slashing
 * damage`. Damage the hit adds with `plus` is no damage roll of the beast's own, so it stays as
 * printed.
 */
const HIT_DAMAGE = /\{@h\}(\d+)(?: \(\{@damage ([^}|]+)\}\))?(?= [A-Za-z]+ damage)/g;

function companionText(text: string, bonus: number): string {
  return text
    .replace(/\{@hit (-?\d+)/g, (_, n: string) => `{@hit ${Number(n) + bonus}`)
    .replace(HIT_DAMAGE, (_, average: string, dice: string | undefined) => {
      const raised = `${Number(average) + bonus}`;
      return `{@h}${dice ? `${raised} ({@damage ${raisedDamage(dice, bonus)}})` : raised}`;
    });
}

/** A beast companion's hit point maximum: its own or `minimumHitPoints`, whichever is higher. */
export const beastCompanionHitPoints = (json: Json, minimumHitPoints: number) =>
  Math.max(monsterHitPoints(json) ?? 0, minimumHitPoints);

/**
 * A beast companion's stat block, as Ranger's Companion (PHB) grants one: the proficiency bonus
 * added to its armor class, attack rolls, damage rolls, the saving throws and skills it is
 * proficient in, and so to a passive Perception that reads a Perception skill; and its hit
 * points its own or `minimumHitPoints`, whichever is higher.
 */
export function beastCompanionEntries(
  json: Json,
  { proficiencyBonus, minimumHitPoints }: { proficiencyBonus: number; minimumHitPoints: number },
): Entries {
  const block = mapStrings(json, (text) => companionText(text, proficiencyBonus)) as Json;
  const skills = block.skill;
  const hitPoints = beastCompanionHitPoints(json, minimumHitPoints);
  return monsterEntries({
    ...block,
    ...(Array.isArray(block.ac) && {
      ac: block.ac.map((ac) => raisedArmorClass(ac, proficiencyBonus)),
    }),
    save: raisedBonuses(block.save, proficiencyBonus),
    skill: raisedBonuses(skills, proficiencyBonus),
    ...(typeof block.passive === "number" &&
      typeof skills === "object" &&
      skills !== null &&
      "perception" in skills && { passive: block.passive + proficiencyBonus }),
    ...(hitPoints > (monsterHitPoints(json) ?? 0) && { hp: { average: hitPoints } }),
  });
}
