import { HOMEBREW_SOURCE } from "@dnd/catalog";
import type { CharacterDerived, CharacterRecord, EntryRef } from "@dnd/character";
import { catalogRef, classLevels, entryKey, spellPickKey } from "@dnd/character";
import { characterSpellsKey } from "../../../hooks/characterKeys.ts";
import { useCharacterSpells } from "../../../hooks/useCharacterSpells.ts";
import { type SpellGrantorRef, useGrantedSpells } from "../../../hooks/useGrantedSpells.ts";
import { useHeldSave } from "../../../hooks/useHeldSave.ts";
import { useHomebrewEffects } from "../../../hooks/useHomebrewEffects.ts";
import { useRowWrites } from "../../../hooks/useRowWrites.ts";
import { featurePickRows, owesPick, pickOffered } from "../../../lib/featureSpellPicks.ts";
import {
  type BlockGrantor,
  heldSpellGrantors,
  type PickGrantor,
  spellGrantorsOf,
  withChosenBlock,
  withSpellBlock,
} from "../../../lib/spellGrantors.ts";
import {
  cantripsOf,
  type Offer,
  type PickedSpell,
  rowPicks,
  spellsOf,
} from "../../../lib/spellPicks.ts";

const sameGrantor = (a: PickGrantor | undefined, b: PickGrantor) =>
  !!a && spellPickKey(a) === spellPickKey(b);

/** The class a pick made for a catalog class feature was learned through; none for a homebrew class's or any other row's. */
const originOf = (pickedFor: PickGrantor) =>
  pickedFor.kind === "classFeature" && pickedFor.class.source !== HOMEBREW_SOURCE
    ? { origin: pickedFor.class }
    : {};

/** Each catalog subclass the character holds, at its class's level, with the block chosen for it. */
const subclassGrantors = (definition: CharacterRecord["definition"]): SpellGrantorRef[] =>
  classLevels(definition).flatMap(({ class: cls, subclass, level }) => {
    const parent = catalogRef(cls);
    const ref = catalogRef(subclass);
    return parent && ref
      ? [withChosenBlock({ grantor: "subclass", ref, parent, level }, definition.spellBlocks)]
      : [];
  });

/**
 * The spells the feats, optional features and class features the character holds leave to a
 * pick, and which of them it has not made: each row owing a pick, and each row whose
 * alternative block, such as Magic Initiate's class, is still to choose. A row holding every
 * pick it owes appears in none. A class feature that picks from the spellbook, as Spell
 * Mastery does, marks a spell already known rather than adding one. `strays` holds the spells
 * picked for a pick its feature no longer offers. The writes land in the definition, so each
 * enters the undo log.
 */
export function useOwedSpellPicks(
  character: CharacterRecord,
  homebrew: CharacterDerived["homebrewSpellPicks"],
) {
  const { definition } = character;
  const spells = useCharacterSpells(character.id);
  const homebrewEffects = useHomebrewEffects();
  const grantors = [
    ...heldSpellGrantors(definition, Math.max(1, definition.levels.length)),
    ...subclassGrantors(definition),
  ];
  const { lists, failed } = useGrantedSpells(grantors);
  const write = useHeldSave(character.id, "Spells");
  const { hold } = useRowWrites(characterSpellsKey(character.id));

  const offers: Offer[] = (lists ?? []).flatMap(({ picks, blocks }, index) => {
    const row = grantors[index];
    return row ? [{ row, blocks, picks }] : [];
  });
  // The projection lists the definition's spells in order, which is where a pick's level is read.
  const picked: PickedSpell[] = definition.spells.flatMap(({ ref, pickedFor, prepared }, index) => {
    const found = spells.data?.spells[index];
    if (!pickedFor || !found) return [];
    return [
      {
        ref,
        name: found.name,
        prepared,
        pickedFor,
        ...(found.resolved && { level: found.level }),
      },
    ];
  });
  const allFeatureRows = featurePickRows({ ...definition, homebrewEffects }, picked, homebrew);
  // A subclass's own grant is what a pick waiting on a spell known elsewhere replaces.
  const elsewhere = useGrantedSpells(
    allFeatureRows.some(({ pick }) => pick.ifKnown !== undefined)
      ? spellGrantorsOf(definition).filter(({ grantor }) => grantor !== "subclass")
      : [],
  );
  const known = new Set(
    [
      ...definition.spells.flatMap(({ ref, granted }) =>
        granted || "homebrewId" in ref ? [] : [ref.name],
      ),
      ...(elsewhere.lists ?? []).flatMap(({ spells: given }) => given.map(({ name }) => name)),
    ].map((name) => name.toLowerCase()),
  );
  const rows = rowPicks(offers, picked).filter(
    (row) =>
      cantripsOf(row.picked).length < row.owed.cantrips ||
      spellsOf(row.picked).length < row.owed.spells,
  );
  const featureRows = allFeatureRows.filter((row) => pickOffered(row, known) && owesPick(row));
  const strays = allFeatureRows
    .filter((row) => !pickOffered(row, known) && row.picked.length > 0)
    .map(({ feature, pickedFor, pick, picked: spells }) => ({
      key: `${spellPickKey(pickedFor)}|${pick.level}`,
      by: feature.name,
      pickedFor,
      spells,
    }));
  const owing = new Set(rows.map(({ row }) => `${row.grantor}|${entryKey(row.ref)}`));
  const choosing = offers.filter(
    ({ row, blocks }) =>
      blocks.length > 0 &&
      (row.grantor === "subclass" ||
        row.block === undefined ||
        owing.has(`${row.grantor}|${entryKey(row.ref)}`)),
  );
  const held = new Set(definition.spells.map(({ ref }) => entryKey(ref)));
  // What a pick from the spellbook may name: a spell the character knows that no row claims.
  const book = new Set(
    definition.spells.flatMap((entry) =>
      entry.pickedFor || entry.granted ? [] : [entryKey(entry.ref)],
    ),
  );
  const edit = (
    key: string,
    change: (latest: CharacterRecord["definition"]) => CharacterRecord["definition"],
  ) => hold(() => write(key, change));

  return {
    rows,
    featureRows,
    strays,
    choosing,
    held,
    book,
    ready: lists !== undefined && elsewhere.lists !== undefined && spells.data !== undefined,
    failed: failed || elsewhere.failed || spells.isError,
    chooseBlock: (grantor: BlockGrantor, block: number) =>
      edit(`block:${JSON.stringify(grantor)}`, (latest) => ({
        ...latest,
        spellBlocks: withSpellBlock(latest.spellBlocks, grantor, block),
      })),
    add: (ref: EntryRef, pickedFor: PickGrantor) =>
      edit(`pick:${JSON.stringify([ref, pickedFor])}`, (latest) => ({
        ...latest,
        // A row's spell is always ready, so it lands prepared whatever the class does.
        spells: latest.spells.some((entry) => entryKey(entry.ref) === entryKey(ref))
          ? latest.spells
          : [...latest.spells, { ref, prepared: true, pickedFor }],
      })),
    pickForFeature: (ref: EntryRef, pickedFor: PickGrantor, fromBook: boolean) =>
      edit(`pick:${JSON.stringify([ref, pickedFor])}`, (latest) => {
        const known = latest.spells.some((entry) => entryKey(entry.ref) === entryKey(ref));
        if (!fromBook) {
          return {
            ...latest,
            spells: known
              ? latest.spells
              : [...latest.spells, { ref, prepared: true, ...originOf(pickedFor), pickedFor }],
          };
        }
        return {
          ...latest,
          spells: latest.spells.map((entry) =>
            entryKey(entry.ref) === entryKey(ref) && !entry.pickedFor && !entry.granted
              ? { ...entry, pickedFor }
              : entry,
          ),
        };
      }),
    unpickForFeature: (ref: EntryRef, pickedFor: PickGrantor, fromBook: boolean) =>
      edit(`drop:${JSON.stringify([ref, pickedFor])}`, (latest) => ({
        ...latest,
        spells: fromBook
          ? latest.spells.map(({ pickedFor: by, ...entry }) =>
              entryKey(entry.ref) === entryKey(ref) && sameGrantor(by, pickedFor)
                ? entry
                : { ...entry, ...(by && { pickedFor: by }) },
            )
          : latest.spells.filter(
              (entry) =>
                !(entryKey(entry.ref) === entryKey(ref) && sameGrantor(entry.pickedFor, pickedFor)),
            ),
      })),
    remove: (ref: EntryRef, pickedFor: PickGrantor) =>
      edit(`drop:${JSON.stringify([ref, pickedFor])}`, (latest) => ({
        ...latest,
        spells: latest.spells.filter(
          (entry) =>
            !(entryKey(entry.ref) === entryKey(ref) && sameGrantor(entry.pickedFor, pickedFor)),
        ),
      })),
  };
}
