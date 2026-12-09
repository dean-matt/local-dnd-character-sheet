import type {
  AdvantageMode,
  AdvantageRoll,
  CasterProgression,
  HitDie,
  PreparationRule,
  Sense,
  Size,
  SpellSlotTotal,
  Weapon,
} from "@dnd/rules";
import type { AbilityGrant } from "./abilityScore.ts";
import type { Speed } from "./characterDerived.ts";
import type { Mechanic } from "./featureMechanics.ts";
import type { Ability, ContentRef, FeatureKey } from "./refs.ts";

/** One catalog skill row a derived block iterates: its ability, since a character stores none. */
/** `flat` marks a homebrew skill whose base is the number the character holds beside its level. */
export type SkillTrait = { ref: ContentRef; ability: Ability | "flat" };

/**
 * What one suit of armor or shield contributes to armor class once equipped: its own
 * number, and which Dexterity rule it grants. `"shield"` stacks with worn armor rather
 * than replacing it. `category` is also what an armor proficiency names.
 */
export type ArmorTrait = {
  name: string;
  category: "light" | "medium" | "heavy" | "shield";
  armorClass: number;
};

/**
 * What one weapon row attacks with: the fields `weaponAttack` reads, and the category and
 * name a weapon proficiency and a weapon mastery match. `bonus` is a magic weapon's, each
 * roll's bonus summed from every field upstream states it in; `reference` is the row that
 * granted it.
 */
export type WeaponTrait = Weapon & {
  name: string;
  /** The mastery properties the row states, or its base item's: `Topple` (XPHB). */
  mastery?: readonly ContentRef[];
  category: "simple" | "martial" | null;
  /** Feet, from the row's `range`; a thrown melee weapon states one too. */
  range?: { normal: number; long: number };
  /** The ammunition's uid as upstream writes it, lowercase: `arrow|phb`, or `energy cell` with no source. */
  ammoType?: string;
  reload?: number;
  damageType: string | null;
  bonus: { attack: number; damage: number; reference?: ContentRef };
};

/** What a race or item row grants, each damage type or condition lowercased as upstream writes it. */
export type DefenseTrait = {
  resist: readonly string[];
  immune: readonly string[];
  conditionImmune: readonly string[];
  vulnerable: readonly string[];
};

/** A race's grant, and the damage types a `choose` offers, from which the definition picks one. */
type RaceDefenseTrait = DefenseTrait & { resistChoice: readonly string[] };

export type SenseGrant = { name: Sense; range: number };

/** A definition field a feat's pick lands in, as `feats[].picks` keys it. */
export type FeatPickField =
  | "savingThrows"
  | "skills"
  | "expertise"
  | "tools"
  | "languages"
  | "weapons"
  | "resist"
  | "enemy"
  | "terrain"
  | "option";

/**
 * One pick a feat offers: `count` names, each landing in one of `fields`. `from` holds the
 * names lowercased, or is `null` where any of the field's own pool will do. A pick of tools
 * may name the `types` of tool it takes.
 */
export type FeatOffer = {
  fields: readonly FeatPickField[];
  count: number;
  from: readonly string[] | null;
  types?: readonly string[];
  /** A pick of saving throws offered only to a character already proficient in this one. */
  ifProficientIn?: Ability;
  /** Fields the pick may instead take any name of its own pool in, past `from`. */
  orAny?: readonly FeatPickField[];
};

/**
 * What a feat grants through the fields races and items carry, each name lowercased as
 * upstream writes it, the picks it offers, and the name its grants cite.
 */
export type FeatGrantTrait = {
  name: string;
  savingThrows: readonly string[];
  skills: readonly string[];
  expertise: readonly string[];
  tools: readonly string[];
  languages: readonly string[];
  armor: readonly string[];
  weapons: readonly string[];
  resist: readonly string[];
  immune: readonly string[];
  conditionImmune: readonly string[];
  senses: readonly SenseGrant[];
  offers: readonly FeatOffer[];
};

/** The ammunition uids an inventory entry stands for, each with how many one unit of the entry holds. */
export type AmmunitionTrait = readonly { uid: string; count: number }[];

/** An item's grant, the name its chip cites, and whether it waits on attunement. */
export type ItemDefenseTrait = DefenseTrait & { name: string; requiresAttunement: boolean };

/** An item's senses, the name its chip cites, and whether it waits on attunement. */
export type ItemSenseTrait = {
  name: string;
  requiresAttunement: boolean;
  senses: readonly SenseGrant[];
};

/** The skills an item grants, lowercased as upstream writes them, and whether it waits on attunement. */
export type ItemSkillTrait = {
  name: string;
  requiresAttunement: boolean;
  skills: readonly string[];
  expertise: readonly string[];
};

/** An item's effect on scores, and whether it waits on attunement. */
export type ItemAbilityTrait = AbilityGrant & { requiresAttunement: boolean };

export type SpeedMode = keyof Speed;

/**
 * An item's `modifySpeed`. `static` sets a mode, `equal` makes it match another, `multiply`
 * scales it and `bonus` adds feet to one mode or, under `*`, to every mode the character has.
 */
export type SpeedModifier = {
  static?: Partial<Record<SpeedMode, number>>;
  equal?: Partial<Record<SpeedMode, SpeedMode>>;
  multiply?: Partial<Record<SpeedMode, number>>;
  bonus?: Partial<Record<SpeedMode | "*", number>>;
};

/**
 * What an item adds to armor class, saves, spell numbers, ability checks and the proficiency
 * bonus, the speeds it changes, the lowest d20 that crits with it, and whether it grants a
 * proficiency or a language, which upstream flags without naming. Whether it waits on
 * attunement rides along.
 */
export type ItemBonusTrait = {
  name: string;
  requiresAttunement: boolean;
  ac: number;
  save: number;
  concentration: number;
  spellAttack: number;
  spellSaveDc: number;
  spellDamage: number;
  abilityCheck: number;
  proficiencyBonus: number;
  grantsProficiency: boolean;
  grantsLanguage: boolean;
  critThreshold?: number;
  speed?: SpeedModifier;
  /** Bonuses of equipped items sharing a `group` add up to at most `cap`. */
  stack?: { group: string; cap: number };
  /** Added to the named class resource's maximum, for a character with that class. */
  resourceBonus?: { resource: string; amount: number; class: string };
  /** Dice a weapon deals besides its own against a target of this alignment code. */
  extraDamage?: { dice: string; type: string; targetAlignment: string };
};

/**
 * What worn armor costs its wearer: `stealth` imposes disadvantage on Stealth checks, and
 * `strength` is the score under which it cuts the wearer's walking speed.
 */
export type ArmorBurdenTrait = {
  name: string;
  requiresAttunement: boolean;
  stealth: boolean;
  strength?: number;
};

/**
 * One effect an item grants on a roll. `target` is the ability a save or check applies to,
 * absent for all of them, and a skill's name for a skill; `condition` is the short text of a
 * conditional effect, absent for one that always applies.
 */
type RollEffect = {
  mode: AdvantageMode;
  roll: AdvantageRoll;
  target?: string;
  condition?: string;
};

/** An item's advantage and disadvantage effects, whether it waits on attunement. */
export type ItemAdvantageTrait = {
  name: string;
  requiresAttunement: boolean;
  effects: readonly RollEffect[];
};

/**
 * What a container item holds. `weight` is the pounds it takes, absent where it states none
 * in pounds; `items` the most it takes of each thing, keyed `name|source` lowercased.
 */
export type ContainerTrait = {
  name: string;
  weightless: boolean;
  weight?: number;
  items: Readonly<Record<string, number>>;
};

/** A homebrew feat's or optional feature's mechanics, read from its row's `json`. */
export type HomebrewFeature = { ref: ContentRef; mechanics: Mechanic[] };

/**
 * A homebrew class feature, subclass feature or race trait the character holds, its mechanics
 * read from the row. A class or subclass feature carries its whole key, which `usesKey` names;
 * a trait, its `(name, source)`.
 */
export type HomebrewGranted = {
  origin: "class" | "subclass" | "race";
  ref: FeatureKey | ContentRef;
  /** Levels in the class that gives it, or the total level for a trait. */
  levels: number;
  mechanics: Mechanic[];
  /** Its entry in the state's `featureUses`. */
  usesKey: string;
};

/**
 * The catalog facts a derived block needs, each already resolved by the caller from
 * `content.db` or homebrew — never a raw 5etools shape, which is a catalog schema's job
 * to parse. Keyed the way the field that reads it already keys a lookup: `hitDice` and
 * `spellcastingAbilities` by `entryKey` of a `levels` entry's class, and `armor`,
 * `weights`, `weapons`, `itemDefenses`, `itemAbilities`, `itemBonuses`, `itemAdvantages`,
 * `armorBurdens` and `containers` by `itemKey` of the entry, the way `carriedWeight`
 * reads it.
 */
export type CharacterCatalog = {
  hitDice: ReadonlyMap<string, HitDie>;
  /**
   * Keyed like `hitDice`: how many kinds of weapon the class's Weapon Mastery lets the
   * character use at their level in it, absent for a class without the feature.
   */
  weaponMasteryKinds: ReadonlyMap<string, number>;
  /** Absent for a class that grants no spellcasting, such as a Fighter with no casting subclass. */
  spellcastingAbilities: ReadonlyMap<string, Ability>;
  /**
   * Keyed like `spellcastingAbilities`, and absent for a class with no slot table, such
   * as Way of the Four Elements, which casts with neither slots nor a prepared list.
   */
  casterTables: ReadonlyMap<string, CasterTable>;
  /**
   * Keyed like `hitDice`: the class table's resource cells at the character's level in the
   * class, as `class_resources` stores them, absent for a class whose table prints none.
   */
  classResources: ReadonlyMap<string, readonly ClassResourceCell[]>;
  skills: readonly SkillTrait[];
  /** Every size the race offers, never empty; the definition's `size` picks among them. */
  sizes: readonly Size[];
  speed: Speed;
  armor: ReadonlyMap<string, ArmorTrait>;
  weights: ReadonlyMap<string, number | null>;
  /** Absent for an item that is not a weapon. */
  weapons: ReadonlyMap<string, WeaponTrait>;
  /** The race's, or the subrace row's, which already holds its race's. */
  raceDefenses: RaceDefenseTrait;
  /** The race's, or the subrace row's, which already holds its race's. */
  raceSenses: readonly SenseGrant[];
  /** Keyed like `weapons`, and absent for an item that grants no sense. */
  itemSenses: ReadonlyMap<string, ItemSenseTrait>;
  itemSkills: ReadonlyMap<string, ItemSkillTrait>;
  /** Keyed like `weapons`, and absent for an item that grants nothing. */
  itemDefenses: ReadonlyMap<string, ItemDefenseTrait>;
  /** Keyed like `weapons`, and absent for an item that changes no score. */
  itemAbilities: ReadonlyMap<string, ItemAbilityTrait>;
  /** Keyed like `weapons`, and absent for an item that adds to no armor class, save or spell number. */
  itemBonuses: ReadonlyMap<string, ItemBonusTrait>;
  /** Keyed like `weapons`, and absent for an item that grants no advantage or disadvantage. */
  itemAdvantages: ReadonlyMap<string, ItemAdvantageTrait>;
  /** Keyed like `weapons`, and absent for an item that states neither a Stealth penalty nor a Strength requirement. */
  armorBurdens: ReadonlyMap<string, ArmorBurdenTrait>;
  /** Keyed by `entryKey` of a `feats` entry's feat, and absent for a feat no row answers. */
  featGrants: ReadonlyMap<string, FeatGrantTrait>;
  /** Keyed by `homebrewId`, for each homebrew feat or optional feature the character holds that records mechanics. */
  homebrewFeatures: ReadonlyMap<string, HomebrewFeature>;
  /** Each homebrew class feature, subclass feature and race trait the character holds that records mechanics. */
  homebrewGranted: readonly HomebrewGranted[];
  /** Keyed by `refKey` of a catalog feature, the mechanics a homebrew effect rules for it in place of its recorded ones. */
  homebrewEffects: ReadonlyMap<string, readonly Mechanic[]>;
  /** Keyed like `weapons`, and absent for an entry that is not ammunition. */
  ammunition: ReadonlyMap<string, AmmunitionTrait>;
  /** Keyed like `weapons`, and absent for an item that holds nothing. */
  containers: ReadonlyMap<string, ContainerTrait>;
};

/** One column of a class table at one level: `rages` and `3`, or `martial_arts` and `1d6`. */
export type ClassResourceCell = {
  key: string;
  value: string;
  /** Set on a homebrew resource, whose key is free text; `resets` is the rest that restores it, or null where it sets none. */
  homebrew?: { resets: "short" | "long" | null };
};

/**
 * How a class counts the spells it may prepare: the `classic` arithmetic `rule`, or the
 * `one` count its table prints at the character's level in it.
 */
export type Preparation = { rule: PreparationRule } | { printed: number };

/**
 * One casting class's slot table, read at the character's level in that class. `slots`
 * is its own table's row, or its subclass's for an Eldritch Knight.
 */
export type CasterTable = {
  progression: CasterProgression;
  slots: readonly SpellSlotTotal[];
  preparation?: Preparation;
};
