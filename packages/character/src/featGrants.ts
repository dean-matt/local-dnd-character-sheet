/**
 * What the character's feats grant through the fields races and items carry, read from each
 * `feats` entry's row and its picks, and what the features it holds record. The definition
 * stores none of it, so removing a feat or feature takes back exactly what it granted and
 * nothing the race or the player gave as well.
 */
import { ABILITIES, PROFICIENCY_LEVELS, type ProficiencyLevel } from "@dnd/rules";
import type {
  CharacterCatalog,
  DefenseTrait,
  FeatGrantTrait,
  FeatOffer,
  FeatPickField,
  SenseGrant,
} from "./catalog.ts";
import type { CharacterDerived, FeatGrants } from "./characterDerived.ts";
import type { CharacterDefinition } from "./definition.ts";
import {
  type FeatureMechanics,
  featureOffers,
  HUMANOID_ENEMY,
  mechanicsOfKind,
  offersFor,
} from "./featureMechanics.ts";
import { heldFeatures } from "./heldFeatures.ts";
import { entryKey, featureKey, itemKey, refKey, spellBlockKey } from "./keys.ts";
import { type Ability, type ContentRef, catalogRef } from "./refs.ts";
import { derivedValue } from "./resolve.ts";
import { classLevels } from "./summaries.ts";

type Picks = CharacterDefinition["feats"][number]["picks"];
type Picked = Record<FeatPickField, string[]>;

const FIELDS: readonly FeatPickField[] = [
  "savingThrows",
  "skills",
  "expertise",
  "tools",
  "languages",
  "weapons",
  "resist",
  "enemy",
  "terrain",
  "option",
];

export type FeatPick = { field: FeatPickField; name: string };

/**
 * The picks each of `offers` takes from `picks`: each offer, in order, takes up to its count
 * of the names stored under its fields that it offers. A pick no offer takes grants nothing.
 * An offer of any tool of a kind takes any tool name, since the kind a tool is lives in its
 * item row and not here; only the sheet's control holds a pick to the kind. Carrying the
 * kinds on the offer and the tool rows on the catalog is the way out. Two offers sharing a
 * field read its names in offer order, so a name stored for the later one fills the earlier
 * first: a weapon stored for Path of the Kensei's any-weapon pick fills its melee or ranged
 * pick if that one is open, and the any-weapon pick reads empty though the weapons granted
 * are the same. Keying a pick by its offer is the way out. A field the offer names in
 * `orAny` takes any name, past `from`.
 */
export function allocatePicks(offers: readonly FeatOffer[], picks: Picks): FeatPick[][] {
  const left = new Map(FIELDS.map((field) => [field, [...(picks?.[field] ?? [])]]));
  return offers.map((offer) => {
    const taken: FeatPick[] = [];
    const open = offer.orAny ?? [];
    for (const field of new Set([...offer.fields, ...open])) {
      left.set(
        field,
        (left.get(field) ?? []).filter((name) => {
          if (taken.length === offer.count) return true;
          if (!open.includes(field) && offer.from !== null && !offer.from.includes(name))
            return true;
          taken.push({ field, name });
          return false;
        }),
      );
    }
    return taken;
  });
}

/**
 * The names the picks stored for the held feature `entry` take into `field` at class level
 * `level`, the feature's own where left out, an enemy pick of `HUMANOID_ENEMY` replaced by the
 * races it names; none for a feature with no class key.
 */
export function pickedNamesOf(
  definition: Partial<Pick<CharacterDefinition, "featureChoices">>,
  entry: FeatureMechanics,
  field: FeatPickField,
  level?: number,
): string[] {
  if (!("className" in entry.ref)) return [];
  const key = featureKey(entry.ref);
  const stored = definition.featureChoices?.find((choice) => featureKey(choice.feature) === key);
  const races = stored?.picks?.humanoids ?? [];
  return allocatePicks(featureOffers(entry, level), stored?.picks)
    .flat()
    .filter((pick) => pick.field === field)
    .flatMap(({ field, name }) =>
      field === "enemy" && name === HUMANOID_ENEMY && races.length > 0 ? races : [name],
    );
}

/**
 * Whether a mechanic `entry` records holds for the character's `option` picks: always where it
 * names no `option`, otherwise where the pick on `entry`, or on the held feature `pickedOn`
 * names among `features`, is that option.
 */
export function optionPicked(
  definition: Partial<Pick<CharacterDefinition, "featureChoices">>,
  features: readonly { ref: ContentRef; entry: FeatureMechanics }[],
  entry: FeatureMechanics,
  { option, pickedOn }: { option?: string; pickedOn?: ContentRef },
): boolean {
  if (!option) return true;
  const on = pickedOn
    ? features
        .filter(({ ref }) => ref.name === pickedOn.name && ref.source === pickedOn.source)
        .map((held) => held.entry)
    : [entry];
  return on.some((held) => pickedNamesOf(definition, held, "option").includes(option));
}

/**
 * The position of the block the character chose among the alternative spell blocks of the
 * subclass the held feature `entry` belongs to; none for a feature of no subclass, or no choice.
 */
function subclassBlock(definition: CharacterDefinition, entry: FeatureMechanics) {
  const { ref } = entry;
  if (!("className" in ref) || !ref.subclass) return undefined;
  const group = classLevels(definition).find(
    (held) => entryKey(held.class) === entryKey({ name: ref.className, source: ref.classSource }),
  );
  const cls = catalogRef(group?.class);
  const subclass = catalogRef(group?.subclass);
  if (!cls || !subclass) return undefined;
  const key = spellBlockKey({ kind: "subclass", ref: subclass, class: cls });
  return definition.spellBlocks.find(({ grantor }) => spellBlockKey(grantor) === key)?.block;
}

function acceptedPicks(offers: readonly FeatOffer[], picks: Picks): Picked {
  const accepted = Object.fromEntries(FIELDS.map((field) => [field, [] as string[]])) as Picked;
  for (const { field, name } of allocatePicks(offers, picks).flat()) accepted[field].push(name);
  return accepted;
}

type Held = { trait: FeatGrantTrait; picked: Picked };

const NO_PICKS = Object.fromEntries(FIELDS.map((field) => [field, []])) as unknown as Picked;

const grantTrait = (name: string, grant: Partial<FeatGrantTrait> = {}): FeatGrantTrait => ({
  name,
  savingThrows: [],
  skills: [],
  expertise: [],
  tools: [],
  languages: [],
  armor: [],
  weapons: [],
  resist: [],
  immune: [],
  conditionImmune: [],
  senses: [],
  offers: [],
  ...grant,
});

/**
 * The picks a held feature offers, taken from what the definition stores for it. A pick of
 * skills that carries expertise lands in `expertise` as well, which lands only on a skill the
 * character is proficient in, and the pick just made is. `savingThrows` are those the character
 * holds without this feature, which a pick offered only to the proficient reads.
 */
function pickedBy(
  definition: CharacterDefinition,
  { entry, levels }: { entry: FeatureMechanics; levels: number },
  savingThrows: readonly Ability[],
): Held[] {
  const offers = offersFor(featureOffers(entry, levels), savingThrows);
  if (offers.length === 0 || !("className" in entry.ref)) return [];
  const key = featureKey(entry.ref);
  const stored = definition.featureChoices.find(({ feature }) => featureKey(feature) === key);
  const taken = allocatePicks(offers, stored?.picks);
  const picked = Object.fromEntries(FIELDS.map((field) => [field, []])) as unknown as Picked;
  offers.forEach((offer, at) => {
    for (const { field, name } of taken[at] ?? []) {
      if (field === "resist" || field === "enemy" || field === "terrain" || field === "option")
        continue;
      picked[field].push(name);
      if (offer.expertise) picked.expertise.push(name);
    }
  });
  return [{ trait: grantTrait(entry.ref.name), picked }];
}

/**
 * The proficiencies each class, subclass or race feature records, read like a feat's traits and
 * cited by the feature's name. `feats` are the feats' own, which a feature's pick offered to the
 * proficient reads beside the stored saving throws and every other feature's.
 */
function featureTraits(definition: CharacterDefinition, feats: readonly Held[]): Held[] {
  const features = heldFeatures(definition);
  const fixed = features.flatMap(({ ref, entry }) =>
    mechanicsOfKind(entry, "proficiency").map((grant) => ({
      picked: NO_PICKS,
      trait: grantTrait(ref.name, {
        savingThrows: grant.savingThrows ?? [],
        skills: grant.skills ?? [],
        expertise: grant.expertise ?? [],
        tools: grant.tools ?? [],
        armor: grant.armor ?? [],
        weapons: grant.weapons ?? [],
      }),
    })),
  );
  const heldWithout = (name: string): Ability[] => [
    ...definition.proficiencies.savingThrows,
    ...[...feats, ...fixed]
      .filter(({ trait }) => trait.name !== name)
      .flatMap(({ trait }) => trait.savingThrows.filter(isAbility)),
  ];
  return [
    ...fixed,
    ...features.flatMap((held) => pickedBy(definition, held, heldWithout(held.ref.name))),
  ];
}

/** Each name once, in the order first granted, with every feat that grants it. */
function gathered(held: readonly Held[], names: (feat: Held) => readonly string[]) {
  const from = new Map<string, string[]>();
  for (const feat of held) {
    for (const name of names(feat)) {
      const labels = from.get(name) ?? [];
      if (!labels.includes(feat.trait.name)) labels.push(feat.trait.name);
      from.set(name, labels);
    }
  }
  return [...from].map(([name, labels]) => ({ name, from: labels }));
}

const isAbility = (name: string): name is Ability =>
  (ABILITIES as readonly string[]).includes(name);

const rank = (level: ProficiencyLevel) => PROFICIENCY_LEVELS.indexOf(level);

type SkillGrant = { ref: ContentRef; level: ProficiencyLevel; from: string[] };

function raiseSkill(
  granted: Map<string, SkillGrant>,
  ref: ContentRef | undefined,
  level: ProficiencyLevel,
  from: string,
): void {
  if (!ref) return;
  const entry = granted.get(refKey(ref)) ?? { ref, level, from: [] };
  if (rank(level) > rank(entry.level)) entry.level = level;
  if (!entry.from.includes(from)) entry.from.push(from);
  granted.set(refKey(ref), entry);
}

/** What one feat or item names for skills; `picked*` holds the player's picks, which an item has none of. */
type SkillSource = {
  name: string;
  skills: readonly string[];
  expertise: readonly string[];
  pickedSkills: readonly string[];
  pickedExpertise: readonly string[];
};

/**
 * The skills `own` raise, each at the highest level they raise it to. Expertise lands only
 * on a skill the character is proficient in, whether the definition, `own` or `other` gave
 * the proficiency. A source that names one skill under both its proficiency and its
 * expertise, as `Aberrant Anatomy` (RHW) names Perception, grants expertise only where
 * something else already gave the proficiency.
 */
function grantedSkills(
  definition: CharacterDefinition,
  catalog: CharacterCatalog,
  own: readonly SkillSource[],
  other: readonly SkillSource[],
): FeatGrants["skills"] {
  const rows = new Map(catalog.skills.map(({ ref }) => [ref.name.toLowerCase(), ref]));
  const stored = new Set(
    definition.proficiencies.skills
      .filter((skill) => rank(skill.level) >= rank("proficient"))
      .map((skill) => skill.ref.name.toLowerCase()),
  );
  const proficient = (name: string, besides?: SkillSource) =>
    stored.has(name) ||
    [...own, ...other].some(
      (source) =>
        (source !== besides && source.skills.includes(name)) || source.pickedSkills.includes(name),
    );
  const granted = new Map<string, SkillGrant>();
  for (const source of own) {
    for (const name of [...source.skills, ...source.pickedSkills]) {
      raiseSkill(granted, rows.get(name), "proficient", source.name);
    }
  }
  const expertise = own.flatMap((source) => [
    ...source.pickedExpertise.map((name) => ({ name, source, besides: undefined })),
    ...source.expertise.map((name) => ({
      name,
      source,
      besides: source.skills.includes(name) ? source : undefined,
    })),
  ]);
  for (const { name, source, besides } of expertise) {
    if (proficient(name, besides)) raiseSkill(granted, rows.get(name), "expertise", source.name);
  }
  return [...granted.values()].map(({ ref, level, from }) => ({
    ref,
    level: level === "expertise" ? "expertise" : "proficient",
    from,
  }));
}

/**
 * The tools whose proficiency an expertise pick doubles, as a rogue's Expertise does for
 * thieves' tools: a picked name no skill answers, which lands only on a tool the character
 * stores proficiency in or something grants.
 */
function toolExpertise(
  definition: CharacterDefinition,
  catalog: CharacterCatalog,
  held: readonly Held[],
  tools: readonly { name: string }[],
): FeatGrants["toolExpertise"] {
  const skills = new Set(catalog.skills.map(({ ref }) => ref.name.toLowerCase()));
  const proficient = new Set([
    ...definition.proficiencies.tools
      .filter(({ level }) => rank(level) >= rank("proficient"))
      .map(({ name }) => name.toLowerCase()),
    ...tools.map(({ name }) => name),
  ]);
  return gathered(held, ({ picked }) =>
    picked.expertise.filter((name) => !skills.has(name) && proficient.has(name)),
  );
}

const featSource = ({ trait, picked }: Held): SkillSource => ({
  name: trait.name,
  skills: trait.skills,
  expertise: trait.expertise,
  pickedSkills: picked.skills,
  pickedExpertise: picked.expertise,
});

/** The items worn, attuned where they must be, that name a skill. */
function wornSkillSources(
  definition: CharacterDefinition,
  catalog: CharacterCatalog,
): SkillSource[] {
  return definition.inventory.flatMap((entry) => {
    const item = catalog.itemSkills.get(itemKey(entry));
    return item && entry.equipped && (entry.attuned || !item.requiresAttunement)
      ? [{ ...item, pickedSkills: [], pickedExpertise: [] }]
      : [];
  });
}

/**
 * What every feat the definition holds grants, and its resistances and immunities as a
 * defense grant each and its senses, cited by the feat's name. A feat no row answers grants
 * nothing. `itemSkills` holds the skills the worn items raise, kept apart so the sheet can
 * say which source granted what.
 */
export function featGrants(
  definition: CharacterDefinition,
  catalog: CharacterCatalog,
): {
  granted: FeatGrants;
  defenses: (DefenseTrait & { from: string; whileRaging?: true })[];
  senses: (SenseGrant & { from: string; raceBonus?: number })[];
  itemSkills: FeatGrants["skills"];
} {
  const feats = definition.feats.flatMap(({ ref, picks }): Held[] => {
    const trait = catalog.featGrants.get(entryKey(ref));
    return trait ? [{ trait, picked: acceptedPicks(trait.offers, picks) }] : [];
  });
  const held = [...feats, ...featureTraits(definition, feats)];
  const sources = held.map(featSource);
  const pick = definition.raceResistance;
  const racePick =
    pick !== undefined && catalog.raceDefenses.resistChoice.includes(pick) ? [pick] : [];
  const items = wornSkillSources(definition, catalog);
  const named = (field: "tools" | "languages") =>
    gathered(held, ({ trait, picked }) => [...trait[field], ...picked[field]]);
  return {
    granted: {
      savingThrows: gathered(held, ({ trait, picked }) => [
        ...trait.savingThrows,
        ...picked.savingThrows,
      ]).flatMap(({ name, from }) => (isAbility(name) ? [{ name, from }] : [])),
      skills: grantedSkills(definition, catalog, sources, items),
      tools: named("tools"),
      languages: named("languages"),
      armor: gathered(held, ({ trait }) => trait.armor),
      weapons: gathered(held, ({ trait, picked }) => [...trait.weapons, ...picked.weapons]),
      toolExpertise: toolExpertise(definition, catalog, held, named("tools")),
    },
    defenses: [
      ...held.map(({ trait, picked }) => ({
        resist: [...trait.resist, ...picked.resist],
        immune: trait.immune,
        conditionImmune: trait.conditionImmune,
        vulnerable: [],
        from: trait.name,
      })),
      ...heldFeatures(definition).flatMap(({ ref, entry }, _, features) =>
        mechanicsOfKind(entry, "defense")
          .filter(
            (grant) =>
              optionPicked(definition, features, entry, grant) &&
              (grant.spellBlock === undefined ||
                subclassBlock(definition, entry) === grant.spellBlock),
          )
          .map((grant) => ({
            resist: grant.resist ?? [],
            immune: [...(grant.immune ?? []), ...(grant.raceResistance ? racePick : [])],
            conditionImmune: grant.conditionImmune ?? [],
            vulnerable: [],
            from: ref.name,
            ...(grant.while === "raging" && { whileRaging: true as const }),
          })),
      ),
    ],
    senses: [
      ...held.flatMap(({ trait }) => trait.senses.map((sense) => ({ ...sense, from: trait.name }))),
      ...heldFeatures(definition).flatMap(({ ref, entry }, _, features) =>
        mechanicsOfKind(entry, "sense")
          .filter((sense) => optionPicked(definition, features, entry, sense))
          .map(({ name, range, raceBonus }) => ({
            name,
            range,
            from: ref.name,
            ...(raceBonus !== undefined && { raceBonus }),
          })),
      ),
    ],
    itemSkills: grantedSkills(definition, catalog, items, sources),
  };
}

/**
 * A skill's level from what the character stores and what feats grant: the higher of the
 * two, except that expertise stored `onGrant` counts only while a feat grants the skill.
 */
export function heldSkillLevel(
  stored: { level: ProficiencyLevel; onGrant?: true } | undefined,
  granted: ProficiencyLevel = "none",
): ProficiencyLevel {
  const own = stored?.onGrant && granted === "none" ? "none" : (stored?.level ?? "none");
  return rank(granted) > rank(own) ? granted : own;
}

/** The level each skill (by `refKey`) is granted at by feats and worn items, the higher where both grant it. */
export function grantedSkillLevels(derived: CharacterDerived): Map<string, ProficiencyLevel> {
  const levels = new Map<string, ProficiencyLevel>();
  const skills = [
    ...derivedValue(derived.featGrants).skills,
    ...derivedValue(derived.itemGrants).skills,
  ];
  for (const { ref, level } of skills)
    levels.set(refKey(ref), heldSkillLevel({ level }, levels.get(refKey(ref))));
  return levels;
}

/**
 * `definition` with what feats grant, and the skills worn items raise, added to the
 * proficiencies the sheet computes from: saving throws, skills at the highest of the stored
 * and granted levels, armor and weapons.
 */
export function withFeatGrants(
  definition: CharacterDefinition,
  granted: FeatGrants,
  itemSkills: FeatGrants["skills"],
): CharacterDefinition {
  const { proficiencies } = definition;
  const grants = new Map<string, FeatGrants["skills"][number]>();
  for (const skill of [...granted.skills, ...itemSkills]) {
    const held = grants.get(refKey(skill.ref));
    if (!held || rank(skill.level) > rank(held.level)) grants.set(refKey(skill.ref), skill);
  }
  const skills = new Map<string, { ref: ContentRef; level: ProficiencyLevel; flat?: number }>();
  for (const skill of [...proficiencies.skills, ...grants.values()]) {
    const key = refKey(skill.ref);
    const stored = proficiencies.skills.find((held) => refKey(held.ref) === key);
    const level = heldSkillLevel(stored, grants.get(key)?.level);
    const flat = stored?.flat;
    if (level !== "none" || flat !== undefined) {
      skills.set(key, { ref: skill.ref, level, ...(flat !== undefined && { flat }) });
    }
  }
  const names = (list: readonly string[], more: readonly { name: string }[]) => [
    ...list,
    ...more.map(({ name }) => name),
  ];
  return {
    ...definition,
    proficiencies: {
      ...proficiencies,
      savingThrows: [
        ...new Set([
          ...proficiencies.savingThrows,
          ...granted.savingThrows.map(({ name }) => name),
        ]),
      ],
      skills: [...skills.values()],
      armor: [...new Set(names(proficiencies.armor, granted.armor))],
      weapons: [...new Set(names(proficiencies.weapons, granted.weapons))],
    },
  };
}
