import {
  HOMEBREW_SOURCE,
  homebrewClassInputSchema,
  homebrewClassRecordSchema,
  homebrewSubclassInputSchema,
  sameSubclassParent,
  subclassParentLabel,
} from "@dnd/catalog";
import {
  type CharacterDefinition,
  type EntryRef,
  orphanedPickGrantors,
  type PickNamer,
  pickGrantorsOf,
  picksFor,
} from "@dnd/character";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { z } from "zod";
import { charactersQuery } from "../../hooks/useCharacters.ts";
import type { HomebrewCollection } from "../../hooks/useHomebrew.ts";
import type { HomebrewRow } from "../../lib/homebrewListing.ts";
import { refusedHolders } from "../../lib/refusedHolders.ts";
import type { HomebrewDraft } from "./homebrewDraft.ts";

/** What a draft would change under the characters holding a stored row, in a hold's words. */
interface HeldChange {
  /** Follows "{name} is held by these characters, ". */
  consequence: string;
  /** Follows "A held {noun} keeps ". */
  kept: string;
  /** Whether a character with `definition` holds what the change would break. */
  holds: (definition: CharacterDefinition) => boolean;
}

/** A stored row a character can hold, and the change of a draft that holders refuse. */
interface HeldRow {
  id: string;
  name: string;
  noun: string;
  /** `undefined` where `input` does not parse or keeps what holders rely on. */
  changeOf: (input: unknown) => HeldChange | undefined;
}

const parentOfSchema = z.object({ parent: homebrewSubclassInputSchema.shape.parent });

type Holds = (definition: CharacterDefinition) => boolean;

/** Whether a character cites row `id` among the refs `refsOf` reads from its definition. */
const holding =
  (id: string, refsOf: (definition: CharacterDefinition) => (EntryRef | undefined)[]): Holds =>
  (definition) =>
    refsOf(definition).some(
      (ref) => ref !== undefined && "homebrewId" in ref && ref.homebrewId === id,
    );

const levelRefs = (definition: CharacterDefinition) =>
  definition.levels.flatMap((level) => [level.class, level.subclass]);

const namedSchema = z.object({ name: z.string() });
const entriesSchema = z.object({ entries: z.unknown() });
const featuresSchema = z.object({
  features: z.array(z.object({ name: z.string(), level: z.number() })).default([]),
});

/**
 * The change of a draft that renames, moves or drops a feature a holder picked spells for,
 * which names it by `(name, source)`: `stored` as a pick names the stored row, `next` the
 * draft, `undefined` where the draft does not parse.
 */
function pickChange(
  holds: Holds,
  stored: PickNamer,
  next: PickNamer | undefined,
  words: Omit<HeldChange, "holds">,
): HeldChange | undefined {
  if (!next) return undefined;
  const lost = orphanedPickGrantors(
    pickGrantorsOf(stored, HOMEBREW_SOURCE),
    pickGrantorsOf(next, HOMEBREW_SOURCE),
  );
  if (lost.length === 0) return undefined;
  return {
    ...words,
    holds: (definition) => holds(definition) && picksFor(definition.spells, lost),
  };
}

const FEATURE_PICK_WORDS = {
  consequence:
    "who picked spells for its features, so it keeps its name and each of those features its name and level. Keep them, or add new features beside them.",
  kept: "its name and each feature a spell was picked for",
};

/** A feat's or option's change of name, where a holder picked spells for it. */
function namePickRow(
  record: HomebrewRow,
  noun: string,
  kind: "feat" | "optionalFeature",
  holds: Holds,
): HeldRow {
  return {
    id: record.id,
    name: record.name,
    noun,
    changeOf: (input) => {
      const next = namedSchema.safeParse(input).data?.name;
      return pickChange(
        holds,
        { kind, name: record.name },
        next === undefined ? undefined : { kind, name: next },
        {
          consequence: `who picked spells for it, so it keeps its name. Keep ${record.name}, or add ${/^[aeiou]/.test(noun) ? "an" : "a"} ${noun} with the new name.`,
          kept: "the name a spell was picked for",
        },
      );
    },
  };
}

/** A race's or subrace's renamed or dropped trait, where a holder picked spells for it. */
function traitPickRow(record: HomebrewRow, noun: string, holds: Holds): HeldRow {
  return {
    id: record.id,
    name: record.name,
    noun,
    changeOf: (input) => {
      const next = entriesSchema.safeParse(input).data;
      return pickChange(
        holds,
        { kind: "race", entries: entriesSchema.safeParse(record.json).data?.entries },
        next && { kind: "race", entries: next.entries },
        {
          consequence:
            "who picked spells for its traits, so each of those traits keeps its name. Keep them, or add a new trait beside them.",
          kept: "each trait a spell was picked for",
        },
      );
    },
  };
}

/** A stored subclass as the listing hands it to the editor, its parent moved into `json`. */
const storedSubclassSchema = z.object({
  id: z.string(),
  name: z.string(),
  className: z.string(),
  classSource: z.string(),
  classId: z.string().optional(),
  json: parentOfSchema,
});

function heldRowOf(
  collection: HomebrewCollection,
  record: HomebrewRow | undefined,
): HeldRow | undefined {
  if (collection === "classes") {
    const stored = homebrewClassRecordSchema.safeParse(record).data;
    if (!stored) return undefined;
    const die = `d${stored.hitDie}`;
    const features = featuresSchema.safeParse(record?.json).data?.features ?? [];
    const holds = holding(stored.id, levelRefs);
    return {
      id: stored.id,
      name: stored.name,
      noun: "class",
      changeOf: (input) => {
        const faces = homebrewClassInputSchema.safeParse(input).data?.hd.faces;
        if (faces !== undefined && faces !== stored.hitDie) {
          return {
            consequence: `so its hit die stays ${die}. Keep ${die}, or add a class with another name for the new die.`,
            kept: `its hit die, ${die}`,
            holds,
          };
        }
        const name = namedSchema.safeParse(input).data?.name;
        const next = featuresSchema.safeParse(input).data;
        return pickChange(
          holds,
          { kind: "class", name: stored.name, features },
          name === undefined || !next
            ? undefined
            : { kind: "class", name, features: next.features },
          FEATURE_PICK_WORDS,
        );
      },
    };
  }
  if (collection === "subclasses") {
    const stored = storedSubclassSchema.safeParse(record).data;
    if (!stored) return undefined;
    const parent = subclassParentLabel(stored);
    const owner = { name: stored.className, source: stored.classSource };
    const features = featuresSchema.safeParse(record?.json).data?.features ?? [];
    const holds = holding(stored.id, levelRefs);
    return {
      id: stored.id,
      name: stored.name,
      noun: "subclass",
      changeOf: (input) => {
        const next = parentOfSchema.safeParse(input).data?.parent;
        if (next !== undefined && !sameSubclassParent(next, stored.json.parent)) {
          return {
            consequence: `so it stays a subclass of ${parent}. Keep ${parent}, or add a new subclass to the other class.`,
            kept: `its parent class, ${parent}`,
            holds,
          };
        }
        const name = namedSchema.safeParse(input).data?.name;
        const draft = featuresSchema.safeParse(input).data;
        return pickChange(
          holds,
          { kind: "subclass", name: stored.name, class: owner, features },
          name === undefined || !draft
            ? undefined
            : { kind: "subclass", name, class: owner, features: draft.features },
          FEATURE_PICK_WORDS,
        );
      },
    };
  }
  if (!record) return undefined;
  const { id } = record;
  switch (collection) {
    case "feats":
      return namePickRow(
        record,
        "feat",
        "feat",
        holding(id, (d) => d.feats.map((f) => f.ref)),
      );
    case "optional-features":
      return namePickRow(
        record,
        "optional feature",
        "optionalFeature",
        holding(id, (d) => d.optionalFeatures.map((option) => option.ref)),
      );
    case "races":
      return traitPickRow(
        record,
        "race",
        holding(id, (d) => [d.race]),
      );
    case "subraces":
      return traitPickRow(
        record,
        "subrace",
        holding(id, (d) => [d.subrace]),
      );
    default:
      return undefined;
  }
}

/** A stored row whose draft changes what the characters holding it rely on. */
export interface HeldSaveHold extends Omit<HeldChange, "holds"> {
  name: string;
  noun: string;
  /** `undefined` where the holders failed to load. */
  characters: { id: string; name: string }[] | undefined;
  /** Reads the holders again; resolves `true` where the read succeeded. */
  retry: () => Promise<boolean>;
  checking: boolean;
}

/**
 * The hold on saving a stored homebrew row whose draft changes what its holders rely on (a
 * class's hit die, a subclass's parent class, the name of a feature a holder picked spells
 * for) while characters hold it, or could not be checked; `undefined` for any other kind, a
 * new row, a draft that keeps it or does not parse, while the holders first load, and where
 * none holds the row.
 * A change reads the holders again and leaves Save to the last list until that read lands,
 * which on a local API takes milliseconds; the server's refusal covers a save inside that gap.
 * Only the fields a kind is held by are read, and a class's own features but not its
 * subclasses'; the server walks the whole definition and refuses any holder this misses, so
 * the holders a refused save names stand in for a list that missed them.
 */
export function useHeldSaveHold(
  collection: HomebrewCollection,
  record: HomebrewRow | undefined,
  checked: HomebrewDraft<unknown>,
  failure: Error | null,
): HeldSaveHold | undefined {
  const stored = heldRowOf(collection, record);
  const holders = useQuery({ ...charactersQuery, enabled: stored !== undefined });
  const change = stored?.changeOf("input" in checked ? checked.input : undefined);
  const changing = change !== undefined;
  const { refetch } = holders;
  // A focus refetch misses a character added in a window that never hid this one.
  useEffect(() => {
    if (changing) void refetch();
  }, [changing, refetch]);
  if (!stored || !change) return undefined;
  const refused = refusedHolders(failure).characters;
  const held = holders.data
    ?.filter(({ definition }) => change.holds(definition))
    .map(({ id, name }) => ({ id, name }));
  const listed = held?.length ? held : undefined;
  const characters = listed ?? (refused.length ? refused : undefined);
  // A retry with no list yet puts the query back to pending, which must not read as a first load.
  const unchecked = holders.isError || (holders.isPending && holders.errorUpdateCount > 0);
  if (!characters && !unchecked) return undefined;
  const { holds: _holds, ...words } = change;
  return {
    ...words,
    name: stored.name,
    noun: stored.noun,
    characters,
    retry: () => refetch().then(({ isSuccess }) => isSuccess),
    checking: holders.isFetching,
  };
}
