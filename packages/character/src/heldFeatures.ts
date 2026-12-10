/**
 * The features with recorded mechanics that a character holds: each catalog feat and option,
 * the traits its race and subrace give, and each class or subclass feature its level has reached. A subclass
 * feature is recorded under its subclass's short name, so `SUBCLASS_NAMES` maps it to the
 * full name a level stores.
 */

import { type CastEffect, castEffectOf } from "./castEffects.ts";
import type { HomebrewFeature, HomebrewGranted } from "./catalog.ts";
import type { CharacterDefinition } from "./definition.ts";
import { FEATURE_MECHANICS } from "./featureMechanicRecords.ts";
import {
  type EffectEnd,
  type FeatureMechanics,
  featureMechanicsKey,
  featureOffers,
  type Mechanic,
  mechanicsOfKind,
  offersFor,
  type SpellPick,
} from "./featureMechanics.ts";
import type { HouseRules } from "./houseRules.ts";
import { classFeatureUsesKey, entryKey, featureKey, featureUsesKey, refKey } from "./keys.ts";
import type { NamedEffect } from "./ongoingEffects.ts";
import { type Ability, type ContentRef, catalogRef, type FeatureKey } from "./refs.ts";
import { houseRule as houseRuleOf } from "./resolve.ts";
import { classLevels, totalLevel } from "./summaries.ts";

export const SUBCLASS_NAMES = new Map([
  ["Ancestral Guardian|XGE", "Path of the Ancestral Guardian|XGE"],
  ["Aberrant Mind|TCE", "Aberrant Mind|TCE"],
  ["Archfey|PHB", "The Archfey|PHB"],
  ["Illusion|PHB", "School of Illusion|PHB"],
  ["Sun Soul|XGE", "Way of the Sun Soul|XGE"],
  ["Forge|XGE", "Forge Domain|XGE"],
  ["Draconic|PHB", "Draconic Bloodline|PHB"],
  ["Draconic|XPHB", "Draconic Sorcery|XPHB"],
  ["Dance|XPHB", "College of Dance|XPHB"],
  ["Wild Heart|XPHB", "Path of the Wild Heart|XPHB"],
  ["Zealot|XPHB", "Path of the Zealot|XPHB"],
  ["Trickery|XPHB", "Trickery Domain|XPHB"],
  ["Moon|XPHB", "Circle of the Moon|XPHB"],
  ["Glory|XPHB", "Oath of Glory|XPHB"],
  ["Vengeance|XPHB", "Oath of Vengeance|XPHB"],
  ["Fey Wanderer|XPHB", "Fey Wanderer|XPHB"],
  ["Gloom Stalker|XPHB", "Gloom Stalker|XPHB"],
  ["Assassin|XPHB", "Assassin|XPHB"],
  ["Soulknife|XPHB", "Soulknife|XPHB"],
  ["Thief|XPHB", "Thief|XPHB"],
  ["Aberrant|XPHB", "Aberrant Sorcery|XPHB"],
  ["Wild Magic|XPHB", "Wild Magic Sorcery|XPHB"],
  ["Great Old One|XPHB", "Great Old One Patron|XPHB"],
  ["Abjurer|XPHB", "Abjurer|XPHB"],
  ["Valor|XPHB", "College of Valor|XPHB"],
  ["Mercy|XPHB", "Warrior of Mercy|XPHB"],
  ["Battle Master|XPHB", "Battle Master|XPHB"],
  ["Archfey|XPHB", "Archfey Patron|XPHB"],
  ["Diviner|XPHB", "Diviner|XPHB"],
  ["Shadow|XPHB", "Warrior of Shadow|XPHB"],
  ["Glamour|XPHB", "College of Glamour|XPHB"],
  ["Sea|XPHB", "Circle of the Sea|XPHB"],
  ["Stars|XPHB", "Circle of the Stars|XPHB"],
  ["Elements|XPHB", "Warrior of the Elements|XPHB"],
  ["Psi Warrior|XPHB", "Psi Warrior|XPHB"],
  ["Arcane Trickster|XPHB", "Arcane Trickster|XPHB"],
  ["Clockwork|XPHB", "Clockwork Sorcery|XPHB"],
  ["Ancients|XPHB", "Oath of the Ancients|XPHB"],
  ["Celestial|XPHB", "Celestial Patron|XPHB"],
  ["Light|XPHB", "Light Domain|XPHB"],
  ["World Tree|XPHB", "Path of the World Tree|XPHB"],
  ["Lore|XPHB", "College of Lore|XPHB"],
  ["Hunter|PHB", "Hunter|PHB"],
  ["Life|PHB", "Life Domain|PHB"],
  ["Nature|PHB", "Nature Domain|PHB"],
  ["Tempest|PHB", "Tempest Domain|PHB"],
  ["War|PHB", "War Domain|PHB"],
  ["Order|TCE", "Order Domain|TCE"],
  ["Twilight|TCE", "Twilight Domain|TCE"],
  ["Grave|XGE", "Grave Domain|XGE"],
  ["Peace|TCE", "Peace Domain|TCE"],
  ["Valor|PHB", "College of Valor|PHB"],
  ["Swords|XGE", "College of Swords|XGE"],
  ["Champion|PHB", "Champion|PHB"],
  ["Samurai|XGE", "Samurai|XGE"],
  ["Rune Knight|TCE", "Rune Knight|TCE"],
  ["Mercy|TCE", "Way of Mercy|TCE"],
  ["Drunken Master|XGE", "Way of the Drunken Master|XGE"],
  ["Assassin|PHB", "Assassin|PHB"],
  ["Mastermind|XGE", "Mastermind|XGE"],
  ["Scout|XGE", "Scout|XGE"],
  ["Hexblade|XGE", "The Hexblade|XGE"],
  ["Bladesinging|TCE", "Bladesinging|TCE"],
  ["Alchemist|TCE", "Alchemist|TCE"],
  ["Artillerist|TCE", "Artillerist|TCE"],
  ["Battle Smith|TCE", "Battle Smith|TCE"],
  ["Battle Smith|EFA", "Battle Smith|EFA"],
  ["Reanimator|RHW", "Reanimator|RHW"],
  ["Alchemist|EFA", "Alchemist|EFA"],
  ["Armorer|EFA", "Armorer|EFA"],
  ["Artillerist|EFA", "Artillerist|EFA"],
  ["Cartographer|EFA", "Cartographer|EFA"],
  ["Moon|FRHoF", "College of the Moon|FRHoF"],
  ["Spirits|RHW", "College of Spirits|RHW"],
  ["Knowledge|FRHoF", "Knowledge Domain|FRHoF"],
  ["Grave|RHW", "Grave Domain|RHW"],
  ["Banneret|FRHoF", "Banneret|FRHoF"],
  ["Noble Genies|FRHoF", "Oath of the Noble Genies|FRHoF"],
  ["Winter Walker|FRHoF", "Winter Walker|FRHoF"],
  ["Hollow Warden|RHW", "Hollow Warden|RHW"],
  ["Scion of the Three|FRHoF", "Scion of the Three|FRHoF"],
  ["Phantom|RHW", "Phantom|RHW"],
  ["Spellfire|FRHoF", "Spellfire Sorcery|FRHoF"],
  ["Shadow|RHW", "Shadow Sorcery|RHW"],
  ["Undead|RHW", "Undead Patron|RHW"],
  ["Bladesinger|FRHoF", "Bladesinger|FRHoF"],
  ["Armorer|TCE", "Armorer|TCE"],
  ["Gloom Stalker|XGE", "Gloom Stalker|XGE"],
  ["Glory|TCE", "Oath of Glory|TCE"],
  ["Shadow|XGE", "Shadow Magic|XGE"],
  ["Totem Warrior|PHB", "Path of the Totem Warrior|PHB"],
  ["Necromancy|PHB", "School of Necromancy|PHB"],
  ["Storm|XGE", "Storm Sorcery|XGE"],
  ["Lore|PHB", "College of Lore|PHB"],
  ["Knowledge|PHB", "Knowledge Domain|PHB"],
  ["Cavalier|XGE", "Cavalier|XGE"],
  ["Arcane Archer|XGE", "Arcane Archer|XGE"],
  ["Devotion|PHB", "Oath of Devotion|PHB"],
  ["Devotion|XPHB", "Oath of Devotion|XPHB"],
  ["Vengeance|PHB", "Oath of Vengeance|PHB"],
  ["Land|PHB", "Circle of the Land|PHB"],
  ["Thief|PHB", "Thief|PHB"],
  ["Shadow|PHB", "Way of Shadow|PHB"],
  ["Four Elements|PHB", "Way of the Four Elements|PHB"],
  ["Open Hand|PHB", "Way of the Open Hand|PHB"],
  ["Wild|PHB", "Wild Magic|PHB"],
  ["Champion|XPHB", "Champion|XPHB"],
  ["Hunter|XPHB", "Hunter|XPHB"],
  ["Berserker|XPHB", "Path of the Berserker|XPHB"],
  ["Life|XPHB", "Life Domain|XPHB"],
  ["Land|XPHB", "Circle of the Land|XPHB"],
  ["Open Hand|PHB", "Way of the Open Hand|PHB"],
  ["Open Hand|XPHB", "Warrior of the Open Hand|XPHB"],
  ["Fiend|PHB", "The Fiend|PHB"],
  ["Fiend|XPHB", "Fiend Patron|XPHB"],
  ["Light|PHB", "Light Domain|PHB"],
  ["Divination|PHB", "School of Divination|PHB"],
  ["Evocation|PHB", "School of Evocation|PHB"],
  ["Evoker|XPHB", "Evoker|XPHB"],
  ["Trickery|PHB", "Trickery Domain|PHB"],
  ["Zealot|XGE", "Path of the Zealot|XGE"],
  ["Whispers|XGE", "College of Whispers|XGE"],
  ["Spores|TCE", "Circle of Spores|TCE"],
  ["Battle Master|PHB", "Battle Master|PHB"],
  ["Eldritch Knight|PHB", "Eldritch Knight|PHB"],
  ["Beast Master|PHB", "Beast Master|PHB"],
  ["Beast Master|XPHB", "Beast Master|XPHB"],
  ["Psi Warrior|TCE", "Psi Warrior|TCE"],
  ["Kensei|XGE", "Way of the Kensei|XGE"],
  ["Astral Self|TCE", "Way of the Astral Self|TCE"],
  ["Horizon Walker|XGE", "Horizon Walker|XGE"],
  ["Monster Slayer|XGE", "Monster Slayer|XGE"],
  ["Fey Wanderer|TCE", "Fey Wanderer|TCE"],
  ["Swarmkeeper|TCE", "Swarmkeeper|TCE"],
  ["Genie|TCE", "The Genie|TCE"],
  ["Abjuration|PHB", "School of Abjuration|PHB"],
  ["Ancients|PHB", "Oath of the Ancients|PHB"],
  ["Beast|TCE", "Path of the Beast|TCE"],
  ["Celestial|XGE", "The Celestial|XGE"],
  ["Clockwork Soul|TCE", "Clockwork Soul|TCE"],
  ["Conjuration|PHB", "School of Conjuration|PHB"],
  ["Creation|TCE", "College of Creation|TCE"],
  ["Divine Soul|XGE", "Divine Soul|XGE"],
  ["Dreams|XGE", "Circle of Dreams|XGE"],
  ["Fathomless|TCE", "The Fathomless|TCE"],
  ["Glamour|XGE", "College of Glamour|XGE"],
  ["Moon|PHB", "Circle of the Moon|PHB"],
  ["Redemption|XGE", "Oath of Redemption|XGE"],
  ["War|XGE", "War Magic|XGE"],
  ["Shepherd|XGE", "Circle of the Shepherd|XGE"],
  ["Stars|TCE", "Circle of Stars|TCE"],
  ["Storm Herald|XGE", "Path of the Storm Herald|XGE"],
  ["Transmutation|PHB", "School of Transmutation|PHB"],
  ["Wild Magic|TCE", "Path of Wild Magic|TCE"],
  ["Wildfire|TCE", "Circle of Wildfire|TCE"],
  ["Wild|PHB", "Wild Magic|PHB"],
  ["Eloquence|TCE", "College of Eloquence|TCE"],
  ["Inquisitive|XGE", "Inquisitive|XGE"],
  ["Phantom|TCE", "Phantom|TCE"],
  ["Soulknife|TCE", "Soulknife|TCE"],
  ["Scribes|TCE", "Order of Scribes|TCE"],
  ["Conquest|XGE", "Oath of Conquest|XGE"],
  ["Watchers|TCE", "Oath of the Watchers|TCE"],
  ["Shadow|PHB", "Way of Shadow|PHB"],
  ["Swashbuckler|XGE", "Swashbuckler|XGE"],
  ["Arcane Trickster|PHB", "Arcane Trickster|PHB"],
  ["Great Old One|PHB", "The Great Old One|PHB"],
  ["Enchantment|PHB", "School of Enchantment|PHB"],
  ["Berserker|PHB", "Path of the Berserker|PHB"],
  ["Ambition (PSA)|PSA", "Ambition Domain (PSA)|PSA"],
  ["Knowledge (PSA)|PSA", "Knowledge Domain (PSA)|PSA"],
  ["Solidarity (PSA)|PSA", "Solidarity Domain (PSA)|PSA"],
  ["Strength (PSA)|PSA", "Strength Domain (PSA)|PSA"],
  ["Zeal (PSA)|PSA", "Zeal Domain (PSA)|PSA"],
  ["Death|DMG", "Death Domain|DMG"],
  ["Oathbreaker|DMG", "Oathbreaker|DMG"],
  ["Ascendant Dragon|FTD", "Way of the Ascendant Dragon|FTD"],
  ["Drakewarden|FTD", "Drakewarden|FTD"],
  ["Giant|BGG", "Path of the Giant|BGG"],
  ["Lunar|DSotDQ", "Lunar Sorcery|DSotDQ"],
  ["Pyromancer (PSK)|PSK", "Pyromancer (PSK)|PSK"],
  ["Spirits|VRGR", "College of Spirits|VRGR"],
  ["Undead|VRGR", "The Undead|VRGR"],
  ["Battlerager|SCAG", "Path of the Battlerager|SCAG"],
  ["Arcana|SCAG", "Arcana Domain|SCAG"],
  ["Purple Dragon Knight (Banneret)|SCAG", "Purple Dragon Knight (Banneret)|SCAG"],
  ["Long Death|SCAG", "Way of the Long Death|SCAG"],
  ["Crown|SCAG", "Oath of the Crown|SCAG"],
  ["Undying|SCAG", "The Undying|SCAG"],
  ["Echo Knight|EGW", "Echo Knight|EGW"],
  ["Chronurgy|EGW", "Chronurgy Magic|EGW"],
  ["Graviturgy|EGW", "Graviturgy Magic|EGW"],
  ["Avatar|UATheMysticClass", "Order of the Avatar|UATheMysticClass"],
  ["Awakened|UATheMysticClass", "Order of the Awakened|UATheMysticClass"],
  ["Immortal|UATheMysticClass", "Order of the Immortal|UATheMysticClass"],
  ["Nomad|UATheMysticClass", "Order of the Nomad|UATheMysticClass"],
  ["Soul Knife|UATheMysticClass", "Order of the Soul Knife|UATheMysticClass"],
  ["Wu Jen|UATheMysticClass", "Order of the Wu Jen|UATheMysticClass"],
]);

/** The features section's group a held feature shows in; an effect of a spell cast on the character shows in none. */
type HeldOrigin = "class" | "subclass" | "race" | "feat" | "optionalFeature" | "spell";

export type Held = {
  ref: ContentRef;
  origin: HeldOrigin;
  entry: FeatureMechanics;
  /** Levels in the class a subclass feature belongs to, or the character's total level. */
  levels: number;
  /** Its entry in the state's `featureUses`, as the features the API resolves key it. */
  usesKey: string;
  /** Set where a homebrew effect replaces the mechanics recorded for the feature. */
  homebrew?: true;
  /** Set where the feature is a homebrew row's own, whose mechanics the row records. */
  own?: true;
  /**
   * Set where a homebrew race trait's effect is held by its uses key: it shares its name with its
   * subrace's, or its effect was started under the key while it did.
   */
  keyed?: true;
};

const BY_KEY = new Map(FEATURE_MECHANICS.map((entry) => [featureMechanicsKey(entry), entry]));

/** The mechanics a table's homebrew effect rules for each catalog feature, keyed by its `refKey`. */
type HomebrewEffects = ReadonlyMap<string, readonly Mechanic[]>;

/** `entry` with the mechanics a homebrew effect rules for `ref` in place of its recorded ones. */
function ruled(entry: FeatureMechanics, ref: ContentRef, effects?: HomebrewEffects) {
  const mechanics = effects?.get(refKey(ref));
  if (!mechanics) return entry;
  const { narrative: _, ...rest } = entry;
  return { ...rest, mechanics: [...mechanics] };
}

/** What a catalog feat or optional feature records, or an empty record where only a homebrew effect rules for it. */
const pickedEntry = (ref: ContentRef, effects?: HomebrewEffects): FeatureMechanics | undefined =>
  BY_KEY.get(refKey(ref)) ?? (effects?.has(refKey(ref)) ? { ref, mechanics: [] } : undefined);

/** The spells a feature's mechanics have the player pick. */
export const spellPicks = (entry: FeatureMechanics): SpellPick[] =>
  mechanicsOfKind(entry, "spells").flatMap((mechanic) => mechanic.picks ?? []);

/**
 * The picks a class or subclass feature asks the player for at class level `level`, the
 * feature's own where left out; none where it records none, or where it is an optional class
 * feature `houseRules` leave out.
 */
export const featurePickOffers = (
  feature: FeatureKey,
  effects?: HomebrewEffects,
  savingThrows?: readonly Ability[],
  { level, houseRules = {} }: { level?: number; houseRules?: HouseRules } = {},
) => {
  const entry = BY_KEY.get(featureKey(feature));
  const offers =
    entry && (!entry.houseRule || houseRuleOf({ houseRules }, entry.houseRule))
      ? featureOffers(ruled(entry, feature, effects), level)
      : [];
  return savingThrows ? offersFor(offers, savingThrows) : offers;
};

/** The spell picks a class or subclass feature asks the player for, none where it records none. */
export const featureSpellPickOffers = (
  feature: FeatureKey,
  effects?: HomebrewEffects,
): SpellPick[] => {
  const entry = BY_KEY.get(featureKey(feature));
  return entry ? spellPicks(ruled(entry, feature, effects)) : [];
};

/**
 * How many spells `cls`'s table counts among its spells known by class level `level` that its
 * features have the player pick, such as a Bard's Magical Secrets, which the ordinary picks
 * leave out.
 */
export const tableCountedPicks = (cls: ContentRef, level: number): number =>
  FEATURE_MECHANICS.reduce((total, entry) => {
    const { ref } = entry;
    if (!("className" in ref) || ref.subclass || ref.level > level) return total;
    if (ref.className !== cls.name || ref.classSource !== cls.source) return total;
    return (
      total + spellPicks(entry).reduce((sum, pick) => sum + (pick.counted ? pick.count : 0), 0)
    );
  }, 0);

/**
 * What a feat or optional feature records of the spells it grants: how their cast is limited,
 * and the one count of uses it keeps itself where that count is fixed, which a cast of its one
 * spell then spends.
 */
export function spellGrantRecord(
  ref: ContentRef,
  effects?: HomebrewEffects,
): {
  casting?: "slot" | "atWill";
  uses?: { count: number; reset: "short" | "long" };
} {
  const recorded = pickedEntry(ref, effects);
  if (!recorded) return {};
  const entry = ruled(recorded, ref, effects);
  const { casting } = mechanicsOfKind(entry, "spells")[0] ?? {};
  const [uses] = mechanicsOfKind(entry, "uses").flatMap(({ count, reset, part, scales }) =>
    typeof count === "number" && reset !== "manual" && !part && !scales ? [{ count, reset }] : [],
  );
  return { ...(casting && { casting }), ...(uses && { uses }) };
}

const SUBCLASS_FEATURES = FEATURE_MECHANICS.flatMap((entry) => {
  const { ref } = entry;
  if (!("className" in ref) || !ref.subclass) return [];
  const subclass = SUBCLASS_NAMES.get(`${ref.subclass.shortName}|${ref.subclass.source}`);
  return subclass
    ? [
        {
          entry,
          ref: { name: ref.name, source: ref.source },
          key: `${ref.className}|${ref.classSource}|${subclass}`,
          origin: "subclass" as const,
          level: ref.level,
          usesKey: classFeatureUsesKey(ref),
        },
      ]
    : [];
});

const CLASS_FEATURES = FEATURE_MECHANICS.flatMap((entry) => {
  const { ref } = entry;
  return "className" in ref && !ref.subclass
    ? [
        {
          entry,
          ref: { name: ref.name, source: ref.source },
          key: `${ref.className}|${ref.classSource}`,
          origin: "class" as const,
          level: ref.level,
          usesKey: classFeatureUsesKey(ref),
        },
      ]
    : [];
});

const RACE_FEATURES = FEATURE_MECHANICS.flatMap((entry) =>
  entry.races ? [{ entry, ref: entry.ref as ContentRef, owners: entry.races }] : [],
);

export type HoldsFeatures = Partial<Pick<CharacterDefinition, "featureChoices" | "houseRules">> &
  Pick<CharacterDefinition, "feats" | "optionalFeatures" | "race" | "subrace" | "levels"> & {
    /** The key, or else the name, of each effect the state's `activeEffects` holds; none where absent. */
    started?: ReadonlySet<string>;
    /** The effects of spells cast on the character and of items used on them that run, as the state's `activeEffects` holds them; none where absent. */
    cast?: readonly CastEffect[];
    /** The recorded mechanics of each homebrew feat and option the character holds, keyed by `homebrewId`. */
    homebrewFeatures?: ReadonlyMap<string, HomebrewFeature>;
    /** The homebrew class and subclass features and race traits the character holds that record mechanics. */
    homebrewGranted?: readonly HomebrewGranted[];
    /** The mechanics a homebrew effect rules for a catalog feature, keyed by its `refKey`, in place of the recorded ones. */
    homebrewEffects?: HomebrewEffects;
  };

function pickedFeatures(definition: HoldsFeatures, levels: number): Held[] {
  return [
    ...definition.feats.map(({ ref }) => ({ ref, origin: "feat" as const })),
    ...definition.optionalFeatures.map(({ ref }) => ({ ref, origin: "optionalFeature" as const })),
  ].flatMap(({ ref, origin }) => {
    const homebrew =
      "homebrewId" in ref ? definition.homebrewFeatures?.get(ref.homebrewId) : undefined;
    const catalog = homebrew?.ref ?? catalogRef(ref);
    const entry = homebrew
      ? { ref: homebrew.ref, mechanics: homebrew.mechanics }
      : catalog && pickedEntry(catalog, definition.homebrewEffects);
    if (!catalog || !entry) return [];
    const usesKey = featureUsesKey([origin, catalog.source], catalog.name);
    return [
      { ref: catalog, origin, entry, levels, usesKey, ...(homebrew && { own: true as const }) },
    ];
  });
}

/** `entry` without the mechanics a shared trait scopes to races the character is not. */
function ownedBy(entry: FeatureMechanics, owners: string[]): FeatureMechanics {
  const { mechanics } = entry;
  const mine = mechanics?.filter(
    (mechanic) =>
      !("races" in mechanic && mechanic.races) ||
      mechanic.races.some((owner) => owners.includes(owner)),
  );
  return mine?.length === mechanics?.length ? entry : { ...entry, mechanics: mine };
}

const ownersOf = (race: ContentRef, subrace?: ContentRef) => [
  refKey(race),
  ...(subrace ? [`${refKey(race)}|${refKey(subrace)}`] : []),
];

/**
 * How often each spell a race or subrace grants is cast without a slot where its trait records
 * the count that upstream's `additionalSpells` omits. A race holding two such traits of different
 * counts reads the first, a ceiling no race reaches.
 */
export function raceSpellCasts(race: ContentRef, subrace?: ContentRef) {
  const owners = ownersOf(race, subrace);
  for (const feature of RACE_FEATURES) {
    if (!feature.owners.some((owner) => owners.includes(owner))) continue;
    const casts = mechanicsOfKind(ownedBy(feature.entry, owners), "spells").find(
      (mechanic) => mechanic.casts,
    )?.casts;
    if (casts) return casts;
  }
  return undefined;
}

/**
 * The spells the features a character holds teach by name, each with the feature that does and the
 * casts without a slot the feature records.
 */
export const learnedSpells = (
  definition: HoldsFeatures,
): { feature: string; spell: string; casts?: NonNullable<ReturnType<typeof raceSpellCasts>> }[] =>
  heldFeatures(definition).flatMap(({ ref, entry }) =>
    mechanicsOfKind(entry, "spells").flatMap(({ learns = [], learnedAt = 1, casts }) =>
      totalLevel(definition) >= learnedAt
        ? learns.map((spell) => ({ feature: ref.name, spell, casts }))
        : [],
    ),
  );

function raceTraits(definition: HoldsFeatures, levels: number): Held[] {
  const race = catalogRef(definition.race);
  if (!race) return [];
  const owners = ownersOf(race, catalogRef(definition.subrace));
  return RACE_FEATURES.filter(
    (feature) =>
      feature.owners.some((owner) => owners.includes(owner)) &&
      levels >= (feature.entry.level ?? 1),
  ).map(({ ref, entry }) => ({
    ref,
    origin: "race" as const,
    entry: ownedBy(entry, owners),
    levels,
    usesKey: featureUsesKey(["trait", entryKey(definition.race)], ref.name),
  }));
}

const optionTaken = (definition: HoldsFeatures, { ref, offeredBy, houseRule }: FeatureMechanics) =>
  (!houseRule || houseRuleOf({ houseRules: definition.houseRules ?? {} }, houseRule)) &&
  (!offeredBy ||
    (definition.featureChoices ?? []).some(
      (choice) =>
        featureKey(choice.feature) === featureKey(offeredBy) &&
        choice.options.some((option) => option.name === ref.name && option.source === ref.source),
    ));

function classFeatures(definition: HoldsFeatures): Held[] {
  return classLevels(definition).flatMap((group) => {
    if ("homebrewId" in group.class) return [];
    const classKey = refKey(group.class);
    const subclass = catalogRef(group.subclass);
    const subclassKey = subclass && `${classKey}|${refKey(subclass)}`;
    return [
      ...CLASS_FEATURES.filter((feature) => feature.key === classKey),
      ...SUBCLASS_FEATURES.filter((feature) => feature.key === subclassKey),
    ]
      .filter((feature) => group.level >= feature.level && optionTaken(definition, feature.entry))
      .map(({ ref, origin, entry, usesKey }) => ({
        ref,
        origin,
        entry,
        levels: group.level,
        usesKey,
      }));
  });
}

function homebrewGranted(definition: HoldsFeatures): Held[] {
  return (definition.homebrewGranted ?? []).map(({ ref, origin, levels, mechanics, usesKey }) => ({
    ref: { name: ref.name, source: ref.source },
    origin,
    entry: { ref, mechanics },
    levels,
    usesKey,
    own: true as const,
  }));
}

/** `held` with the mechanics a homebrew effect rules for it in place of its recorded ones. */
function withHomebrewEffect(held: Held, effects?: HomebrewEffects): Held {
  const entry = ruled(held.entry, held.ref, effects);
  return entry === held.entry ? held : { ...held, entry, homebrew: true };
}

/** The effect a held feature starts, as `activeEffects` holds it. */
const effectOf = ({ ref, usesKey, keyed }: Held): NamedEffect => ({
  name: ref.name,
  ...(keyed && { key: usesKey }),
});

/** `held` without the mechanics its effect's state rules out: `while: "active"` ones when it is not running, `while: "inactive"` ones when it is. */
function asStarted(held: Held, started: ReadonlySet<string>): Held {
  const { mechanics } = held.entry;
  if (!mechanics) return held;
  const { name, key } = effectOf(held);
  // An entry saved by name alone predates keys and runs both twins.
  const running = started.has(name) || (key !== undefined && started.has(key));
  const idle = running ? "inactive" : "active";
  const now = mechanics.filter((mechanic) => !("while" in mechanic) || mechanic.while !== idle);
  return now.length === mechanics.length
    ? held
    : { ...held, entry: { ...held.entry, mechanics: now } };
}

/**
 * Each feature once, the later source of a repeat winning. A homebrew row's own feature is
 * told apart by its uses key, since every homebrew feature shares one source: a race's trait
 * and its subrace's trait of the same name are two features.
 */
export function heldFeatures(definition: HoldsFeatures): Held[] {
  const levels = totalLevel(definition);
  const held = new Map<string, Held>();
  for (const feature of [
    ...pickedFeatures(definition, levels),
    ...raceTraits(definition, levels),
    ...classFeatures(definition),
    ...homebrewGranted(definition),
  ])
    held.set(
      feature.own ? feature.usesKey : featureMechanicsKey(feature.entry),
      withHomebrewEffect(feature, definition.homebrewEffects),
    );
  const started = definition.started ?? new Set();
  const isTrait = (feature: Held) => feature.own && feature.origin === "race";
  const traits = [...held.values()].filter(isTrait).map(({ ref }) => ref.name);
  // A trait whose twin is gone keeps its key while its keyed effect runs, so the effect can still end.
  const keyed = (feature: Held): Held =>
    isTrait(feature) &&
    (traits.indexOf(feature.ref.name) !== traits.lastIndexOf(feature.ref.name) ||
      started.has(feature.usesKey))
      ? { ...feature, keyed: true }
      : feature;
  return [
    ...[...held.values()].map((feature) => asStarted(keyed(feature), started)),
    ...castEffects(definition, levels),
  ];
}

/** The recorded effects of the spells cast on the character and the items used on them that still run, each held as a feature named for the effect. */
function castEffects(definition: HoldsFeatures, levels: number): Held[] {
  return (definition.cast ?? []).flatMap((cast) => {
    const found = castEffectOf(cast);
    if (!found) return [];
    const ref = { name: found.effect.name, source: found.grantor.source };
    return [
      {
        ref,
        origin: "spell" as const,
        entry: { ref, mechanics: found.effect.mechanics },
        levels,
        usesKey: featureUsesKey(["spell", found.grantor.source], found.grantor.name),
      },
    ];
  });
}

/**
 * The held features whose effect the player starts and ends, with what ends each early, and the
 * effects of spells cast on the character that still run, which a short rest ends unless they
 * `lasts` long.
 */
export const startableFeatures = (
  definition: HoldsFeatures,
): (ContentRef & { key?: string; endsOn: EffectEnd[]; rounds?: number; lasts?: "long" })[] => [
  ...heldFeatures(definition).flatMap((held) =>
    mechanicsOfKind(held.entry, "active").map(({ endsOn = [], rounds }) => ({
      ...held.ref,
      ...effectOf(held),
      endsOn,
      ...(rounds !== undefined && { rounds }),
    })),
  ),
  ...(definition.cast ?? []).flatMap((cast) => {
    const found = castEffectOf(cast);
    return found
      ? [
          {
            name: found.effect.name,
            source: found.grantor.source,
            endsOn: [],
            ...(found.effect.rounds !== undefined && { rounds: found.effect.rounds }),
            ...(found.effect.lasts && { lasts: found.effect.lasts }),
          },
        ]
      : [];
  }),
];
