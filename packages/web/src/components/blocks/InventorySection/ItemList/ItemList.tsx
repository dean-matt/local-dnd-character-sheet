import { isConsumable, type SheetItem } from "@dnd/catalog";
import {
  type CharacterDerived,
  type CharacterRecord,
  type CharacterState,
  effectsEndedBy,
  houseRule,
  isRaging,
  mergedInto,
  rageEnded,
} from "@dnd/character";
import { useState } from "react";
import { ErrorState } from "../../../../ErrorState.tsx";
import { characterInventoryKey } from "../../../../hooks/characterKeys.ts";
import { useCharacterInventory } from "../../../../hooks/useCharacterInventory.ts";
import { useCharacterState } from "../../../../hooks/useCharacterState.ts";
import { useHeldSave } from "../../../../hooks/useHeldSave.ts";
import { useReplaceCharacterState } from "../../../../hooks/useReplaceCharacterState.ts";
import { useReplaceDefinitionAndState } from "../../../../hooks/useReplaceDefinitionAndState.ts";
import { useRowWrites } from "../../../../hooks/useRowWrites.ts";
import { useSaveToast } from "../../../../hooks/useSaveToast.ts";
import { useUpdateCharacterDefinition } from "../../../../hooks/useUpdateCharacterDefinition.ts";
import { LoadingState } from "../../../../LoadingState.tsx";
import { withItem } from "../../../../lib/addedEntries.ts";
import {
  editInventoryEntry,
  type InventoryEntry,
  placeInventoryEntry,
} from "../../../../lib/editInventoryEntry.ts";
import { Announcer } from "../../../Announcer.tsx";
import { Card } from "../../../Card.tsx";
import { EmptyNote } from "../../../EmptyNote.tsx";
import { ChipFacet } from "../../../Filter/ChipFacet.tsx";
import { FilterButton } from "../../../Filter/FilterButton.tsx";
import { matchesFacets, useFacetPicks } from "../../../Filter/facets.ts";
import { AddItemButton } from "./AddItemButton.tsx";
import { activated, activationOf } from "./activateItem.ts";
import { drunk } from "./drinkItem.ts";
import { ItemActivate } from "./ItemActivate.tsx";
import { ItemCharges } from "./ItemCharges.tsx";
import { ItemDrink } from "./ItemDrink.tsx";
import { ItemPicks } from "./ItemPicks.tsx";
import { ItemUse } from "./ItemUse.tsx";
import { GROUP_FACETS, GROUPS, groupOf } from "./itemGroups.ts";
import { PlaceField } from "./PlaceField.tsx";
import { QuantityField } from "./QuantityField.tsx";
import { ResolvedItemRow } from "./ResolvedItemRow/ResolvedItemRow.tsx";
import { UnresolvedItemRow } from "./UnresolvedItemRow.tsx";

type EntryChange = (entry: InventoryEntry) => InventoryEntry | null;

type Donned = "medium" | "heavy" | "shield";

const isDonned = (category: string | undefined): category is Donned =>
  category === "medium" || category === "heavy" || category === "shield";

const endedNames = (before: CharacterState, after: CharacterState) =>
  before.activeEffects
    .filter(({ name }) => !after.activeEffects.some((effect) => effect.name === name))
    .map(({ name }) => name);

export function ItemList({
  character,
  derived,
}: {
  character: CharacterRecord;
  derived: CharacterDerived | undefined;
}) {
  const inventory = useCharacterInventory(character.id);
  const filters = { Weapons: useFacetPicks(), Armor: useFacetPicks(), Gear: useFacetPicks() };
  const write = useHeldSave(character.id, "Inventory");
  // A count saves through its own field, which reports its own failure.
  const counts = useUpdateCharacterDefinition(character.id);
  const state = useCharacterState(character.id);
  const replaceState = useReplaceCharacterState(character.id);
  const [ending, setEnding] = useState<{ category: Donned; failure: string }>();
  /** Ends each running effect that donning armor of `category` ends: a 2024 rage in heavy armor, and a feature's effect by its `endsOn`. */
  const endEffects = async (category: Donned) => {
    const rageEnds = character.edition === "one" && category === "heavy";
    const startable = (derived?.startableFeatures ?? []).filter(({ endsOn }) =>
      endsOn.includes(category),
    );
    // Clears only this category's failure, so another category's stays up with its Retry.
    const settled = () =>
      setEnding((failed) => (failed?.category === category ? undefined : failed));
    if (!rageEnds && startable.length === 0) return settled();
    const stored = state.data?.state;
    if (!stored) {
      setEnding({ category, failure: "Couldn't end effects: the character's state hasn't loaded" });
      return;
    }
    const after = effectsEndedBy(
      rageEnds && isRaging(stored) ? rageEnded(stored) : stored,
      startable,
      category,
    );
    const ended = endedNames(stored, after);
    if (ended.length === 0) return settled();
    try {
      await replaceState.mutateAsync(after);
      settled();
    } catch (error) {
      setEnding({
        category,
        failure: `Couldn't end ${ended.join(", ")}: ${(error as Error).message}`,
      });
    }
  };
  useSaveToast("Effects", ending?.failure, ending && (() => endEffects(ending.category)), ending);
  const { settled, hold, writing } = useRowWrites(characterInventoryKey(character.id));
  const busy = writing || inventory.isFetching;
  const mergedFor = (item: { equipped: boolean }) =>
    state.data ? mergedInto(state.data.state, item) : null;
  const drawn = character.definition.inventory;
  const edit = (index: number, change: EntryChange) => {
    const entry = drawn[index];
    if (!entry || !settled()) return;
    return hold(() =>
      write(`row:${index}`, (latest) => editInventoryEntry(latest, index, entry, change)),
    );
  };
  const place = (index: number, holder: number | null) => {
    const entry = drawn[index];
    const container = holder === null ? undefined : drawn[holder];
    if (!entry || (holder !== null && !container) || !settled()) return;
    hold(() =>
      write(`row:${index}`, (latest) =>
        placeInventoryEntry(
          latest,
          index,
          entry,
          container && holder !== null ? { index: holder, drawn: container } : null,
        ),
      ),
    );
  };
  // One level deep: a container on offer is not itself inside another, and an item that
  // holds others is offered none.
  const holdersFor = (index: number) => {
    const entry = drawn[index];
    if (!entry || drawn.some((other) => entry.id && other.inside === entry.id)) return [];
    return (derived?.containers ?? [])
      .filter((container) => container.entry !== index && !drawn[container.entry]?.inside)
      .map(({ entry: at, name }) => ({ index: at, name }));
  };
  const saveEntry = async (index: number, change: EntryChange) => {
    const entry = drawn[index];
    if (!entry) return;
    if (!settled()) throw new Error("wait for the last change to save, then retry");
    await hold(() =>
      counts.mutateAsync((latest) => editInventoryEntry(latest, index, entry, change)),
    );
  };
  const [announced, setAnnounced] = useState({ text: "", count: 0 });
  const [useFailure, setUseFailure] = useState<string>();
  useSaveToast("Use", useFailure);
  // Announced here, not by the row, which unmounts with the last item.
  const speak = (text: string) => setAnnounced(({ count }) => ({ text, count: count + 1 }));
  const use = async (index: number, name: string) => {
    const entry = drawn[index];
    if (!entry || !settled()) return;
    const left = entry.quantity - 1;
    try {
      await hold(() =>
        counts.mutateAsync({
          ownUndoEntry: true,
          edit: (latest) =>
            editInventoryEntry(latest, index, entry, (at) =>
              at.quantity > 1 ? { ...at, quantity: at.quantity - 1 } : null,
            ),
        }),
      );
    } catch (error) {
      setUseFailure(`${name} was not used: ${(error as Error).message}`);
      speak(`${name} was not used`);
      return;
    }
    setUseFailure(undefined);
    speak(left > 0 ? `Used ${name}, ${left} left` : `Used ${name}, none left`);
  };
  const both = useReplaceDefinitionAndState(character.id);
  /** Drinks one on the character: the amount lands, the turn mark is spent and one is used up, in one write and one undo entry with the roll. */
  const drink = async (index: number, item: Extract<SheetItem, { resolved: true }>) => {
    const entry = drawn[index];
    const stored = state.data?.state;
    if (!entry || !item.effect || !derived || !stored || !settled()) return;
    let said = "";
    try {
      const result = drunk(item.name, item.effect, character.definition, derived);
      await hold(() =>
        both.mutateAsync({
          state: (latest) => {
            const landed = result.after(latest);
            said = landed.said;
            return landed.state;
          },
          edit: (latest) =>
            editInventoryEntry(latest, index, entry, (at) =>
              at.quantity > 1 ? { ...at, quantity: at.quantity - 1 } : null,
            ),
          roll: result.roll,
        }),
      );
    } catch (error) {
      setUseFailure(`${item.name} was not drunk: ${(error as Error).message}`);
      speak(`${item.name} was not drunk`);
      return;
    }
    setUseFailure(undefined);
    speak(entry.quantity > 1 ? `${said}, ${entry.quantity - 1} left` : `${said}, none left`);
  };
  /** Uses an item's recorded effect on the character: the effect starts and the charge or use is spent, in one write and one undo entry. */
  const activate = async (index: number, item: Extract<SheetItem, { resolved: true }>) => {
    const entry = drawn[index];
    const found = activationOf(item);
    if (!entry || !found || found.blocked || !settled()) return;
    const { activation } = found;
    try {
      const result = activated(item, activation, drawn, entry);
      await hold(() =>
        both.mutateAsync({
          state: result.state,
          edit: (latest) => editInventoryEntry(latest, index, entry, result.change),
        }),
      );
    } catch (error) {
      setUseFailure(`${item.name} was not activated: ${(error as Error).message}`);
      speak(`${item.name} was not activated`);
      return;
    }
    setUseFailure(undefined);
    speak(`Activated ${item.name}, ${activation.name} running on you`);
  };
  const add = (entry: Pick<InventoryEntry, "ref" | "variant" | "variantOverride">) =>
    write(`add:${JSON.stringify([entry.ref, entry.variant])}`, (latest) => withItem(latest, entry));

  if (inventory.isPending) return <LoadingState label="Loading inventory…" />;
  if (inventory.isError) return <ErrorState error={inventory.error} />;
  const placementField = (index: number, name: string) => {
    const holders = holdersFor(index);
    const inside = drawn[index]?.inside;
    const current = inside ? drawn.findIndex((entry) => entry.id === inside) : -1;
    if (holders.length === 0 && current < 0) return null;
    return (
      <PlaceField
        name={name}
        holders={holders}
        current={current < 0 ? null : current}
        onChange={(holder) => place(index, holder)}
        busy={busy}
      />
    );
  };
  const picksFor = (index: number, item: Extract<SheetItem, { resolved: true }>) => {
    const entry = drawn[index];
    const { abilities, proficiency, language } = item.offers;
    if (!entry || !(abilities || proficiency || language)) return null;
    return (
      <ItemPicks
        item={item}
        entry={entry}
        edition={character.edition}
        busy={busy}
        onAbilities={(abilityPicks) =>
          edit(index, (at) => ({
            ...at,
            abilityPicks: abilityPicks.length ? abilityPicks : undefined,
          }))
        }
        onProficiency={(pick) =>
          saveEntry(index, (at) => ({ ...at, proficiencyPick: pick || undefined }))
        }
        onLanguage={(languagePick) => edit(index, (at) => ({ ...at, languagePick }))}
      />
    );
  };
  const controlsFor = (index: number, item: Extract<SheetItem, { resolved: true }>) => {
    const found = activationOf(item);
    const consumable = item.carried && isConsumable(item.type?.abbreviation);
    if (!found && !consumable) return null;
    return (
      <>
        {found && !found.blocked && (
          <ItemActivate name={item.name} busy={busy} onActivate={() => activate(index, item)} />
        )}
        {consumable && item.effect && (
          <ItemDrink name={item.name} busy={busy} onDrink={() => drink(index, item)} />
        )}
        {consumable && <ItemUse name={item.name} busy={busy} onUse={() => use(index, item.name)} />}
      </>
    );
  };
  const gated = houseRule(character.definition, "requireEquipProficiency");
  const equipRequires = (index: number) =>
    gated ? derived?.unproficientItems.find((item) => item.entry === index)?.requires : undefined;
  const entries = inventory.data.items.map((item, index) => ({ item, index }));
  const cards = GROUPS.map((group) => {
    const held = entries.filter(({ item }) => groupOf(item) === group);
    const facets = GROUP_FACETS[group];
    const filter = filters[group];
    const rows = held.filter(({ item }) => matchesFacets(item, facets, filter.picks));
    return (
      <Card
        key={group}
        title={group}
        action={
          <span className="flex items-center gap-1">
            <FilterButton label={group} active={filter.active} onReset={filter.reset}>
              {facets.map(({ key, label, valuesOf }) => (
                <ChipFacet
                  key={key}
                  label={label}
                  options={[...new Set(held.flatMap(({ item }) => valuesOf(item)))].sort()}
                  picked={filter.picks[key] ?? []}
                  onChange={(next) => filter.set(key, next)}
                />
              ))}
            </FilterButton>
            <AddItemButton group={group} edition={character.edition} onAdd={add} />
          </span>
        }
      >
        {rows.length === 0 ? (
          <EmptyNote>
            {held.length === 0 ? `No ${group.toLowerCase()}.` : "Nothing matches the filter."}
          </EmptyNote>
        ) : (
          <ul
            aria-busy={busy}
            className="flex flex-col gap-2 aria-busy:cursor-wait aria-busy:opacity-60"
          >
            {/* The key is the definition's index, since two entries may hold the same item. */}
            {rows.map(({ item, index }) =>
              item.resolved ? (
                <ResolvedItemRow
                  key={index}
                  item={item}
                  attack={derived?.attacks.find((attack) => attack.entry === index)}
                  quantity={
                    <QuantityField
                      name={item.name}
                      quantity={item.quantity}
                      onSave={(quantity) => saveEntry(index, (entry) => ({ ...entry, quantity }))}
                    />
                  }
                  charges={
                    item.charges && (
                      <ItemCharges
                        character={character}
                        index={index}
                        name={item.name}
                        charges={item.charges}
                        busy={busy}
                        onMax={(chargesMax) =>
                          saveEntry(index, (entry) => ({ ...entry, chargesMax }))
                        }
                      />
                    )
                  }
                  use={controlsFor(index, item)}
                  placement={placementField(index, item.name)}
                  picks={picksFor(index, item)}
                  busy={busy}
                  equipRequires={equipRequires(index)}
                  merged={mergedFor(item)}
                  onGrip={(grip) => edit(index, (entry) => ({ ...entry, grip }))}
                  onEquip={(equipped) => {
                    edit(index, (entry) => ({
                      ...entry,
                      equipped,
                      carried: entry.carried || equipped,
                    }))?.then((landed) => {
                      const category = item.armor?.category;
                      if (landed && equipped && isDonned(category)) endEffects(category);
                    });
                  }}
                  onAttune={(on) => edit(index, (entry) => ({ ...entry, attuned: on }))}
                  onRemove={() => edit(index, () => null)}
                />
              ) : (
                <UnresolvedItemRow
                  key={index}
                  item={item}
                  index={index}
                  characterId={character.id}
                  busy={busy}
                  merged={mergedFor(item)}
                  onRemove={() => edit(index, () => null)}
                />
              ),
            )}
          </ul>
        )}
      </Card>
    );
  });
  // A third of the content column fits a row's controls only from xl, beside the sidebar.
  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
      {cards}
      <Announcer announced={announced} />
    </div>
  );
}
