import type { FeatOffer, SearchHit } from "@dnd/catalog";
import {
  ABILITIES,
  ABILITY_LABEL,
  type Ability,
  type CharacterDefinition,
  type CharacterDerived,
  derivedValue,
  type FeatPick,
  HUMANOID_ENEMY,
  offersFor,
} from "@dnd/character";
import { useCatalogSearch } from "../hooks/useCatalogSearch.ts";
import { useHumanoidRaces } from "../hooks/useHumanoidRaces.ts";
import { capitalize } from "../lib/capitalize.ts";
import { pickSlots, pickValue, withHumanoids, withPick } from "../lib/featPicks.ts";
import { titleCase } from "../lib/proficiencyGrants.ts";
import { FormField } from "./FormField.tsx";
import { MultiSelect } from "./MultiSelect.tsx";
import { Select } from "./Select.tsx";

type Picks = CharacterDefinition["feats"][number]["picks"];

type Option = { value: string; label: string };

const FIELD_LABEL: Record<FeatPick["field"], string> = {
  savingThrows: "saving throw",
  skills: "skill",
  expertise: "expertise",
  tools: "tool",
  languages: "language",
  weapons: "weapon",
  resist: "resistance",
  enemy: "enemy type",
  terrain: "favored terrain",
  option: "option",
};

const option = (pick: FeatPick, label: string): Option => ({ value: pickValue(pick), label });

const HUMANOID_RACES = 2;

const isHumanoids = (pick: FeatPick | undefined) =>
  pick?.field === "enemy" && pick.name === HUMANOID_ENEMY;

/** A listed name's label: a saving throw's ability, the humanoid alternative, or the name. */
function listedLabel(pick: FeatPick): string {
  if (pick.field === "savingThrows") return ABILITY_LABEL[pick.name as Ability];
  return isHumanoids(pick) ? "Two humanoid races" : titleCase(pick.name);
}

const isProficient = ({ level }: { level: string }) =>
  level === "proficient" || level === "expertise";

/** The lowercased names of the tools the character stores proficiency in or a feature grants. */
function proficientTools(
  derived: CharacterDerived | undefined,
  proficiencies: CharacterDefinition["proficiencies"],
): Set<string> {
  return new Set([
    ...proficiencies.tools.filter(isProficient).map(({ name }) => name.toLowerCase()),
    ...(derived ? derivedValue(derived.featGrants).tools.map(({ name }) => name) : []),
  ]);
}

/** The names a pick of `field` may take where its offer names none. */
function pool(
  field: FeatPick["field"],
  offer: FeatOffer,
  derived: CharacterDerived | undefined,
  proficiencies: CharacterDefinition["proficiencies"],
  hits: { tools: readonly SearchHit[]; languages: readonly SearchHit[] },
): Option[] {
  const skills = derived?.skills.map(({ ref }) => ref.name) ?? [];
  const granted = derived
    ? [...derivedValue(derived.featGrants).skills, ...derivedValue(derived.itemGrants).skills]
    : [];
  const proficient = new Set(
    [...proficiencies.skills.filter(isProficient), ...granted].map(({ ref }) => ref.name),
  );
  const named = (names: readonly string[]) =>
    names.map((name) => option({ field, name: name.toLowerCase() }, name));
  switch (field) {
    case "skills":
      return named(skills);
    case "expertise":
      return named(skills.filter((name) => proficient.has(name)));
    case "tools":
      return named(
        hits.tools
          .filter((hit) => !offer.types || (hit.item?.tool && offer.types.includes(hit.item.tool)))
          .map((hit) => hit.name),
      );
    case "languages":
      return named(hits.languages.map((hit) => hit.name));
    case "savingThrows":
      return ABILITIES.map((ability) => option({ field, name: ability }, ABILITY_LABEL[ability]));
    case "weapons":
    case "resist":
    case "enemy":
    case "terrain":
    case "option":
      return [];
  }
}

/** The fields an offer's slot takes a name in: its own, then those open to any name. */
const offerFields = (offer: FeatOffer) => [...new Set([...offer.fields, ...(offer.orAny ?? [])])];

/**
 * The options an offer's slot gives, its named ones first, each field's pool after.
 * `tools` are those the character is proficient with, which a listed expertise may name.
 */
function offerOptions(
  offer: FeatOffer,
  pools: (field: FeatPick["field"]) => Option[],
  tools: ReadonlySet<string>,
): Option[] {
  const listed = offer.fields.flatMap((field) => {
    // Expertise needs the proficiency, so a listed skill or tool the character lacks is not offered.
    const proficient =
      field === "expertise" ? new Set(pools(field).map(({ value }) => value)) : undefined;
    return (offer.from ?? [])
      .filter(
        (name) => !proficient || proficient.has(pickValue({ field, name })) || tools.has(name),
      )
      .map((name) => option({ field, name }, listedLabel({ field, name })));
  });
  const any =
    offer.from === null || offer.types
      ? offerFields(offer).flatMap(pools)
      : (offer.orAny ?? []).flatMap(pools);
  const seen = new Set<string>();
  return [...listed, ...any].filter(({ value }) => !seen.has(value) && seen.add(value));
}

export interface OfferFieldsProps {
  /** What the picks are for, such as a feat's or a feature's name, in each control's label. */
  name: string;
  edition: CharacterDefinition["edition"];
  proficiencies: CharacterDefinition["proficiencies"];
  derived: CharacterDerived | undefined;
  offers: readonly (FeatOffer & { ifProficientIn?: Ability })[];
  picks: Picks;
  /** Called with a key naming the slot, for a save that tells slots apart, and the change to `picks`. */
  onChange: (slot: string, change: (picks: Picks) => Picks) => void;
}

/**
 * One control for each slot of each offer open to the character's saving throws, filled from
 * `picks`. A name another slot of the same field holds is not offered again, and a pick stays
 * shown while the list it came from loads or after it leaves it. A favored enemy of two
 * humanoid races adds a list of the catalog's humanoid races that also takes a typed name.
 */
export function OfferFields({
  name,
  edition,
  proficiencies,
  derived,
  offers: offered,
  picks,
  onChange,
}: OfferFieldsProps) {
  const offers = offersFor(offered, proficiencies.savingThrows);
  const wants = (field: FeatPick["field"]) =>
    offers.some(
      (offer) =>
        offer.orAny?.includes(field) ||
        (offer.fields.includes(field) && (offer.from === null || offer.types)),
    );
  const search = { edition, query: "", limit: 200 };
  const tools = useCatalogSearch({
    ...search,
    type: "item",
    listAll: wants("tools"),
    filters: { kind: "tool", rarity: "none" },
  });
  const languages = useCatalogSearch({ ...search, type: "language", listAll: wants("languages") });
  const hits = { tools: tools.data?.items ?? [], languages: languages.data?.items ?? [] };
  const slots = pickSlots(offers, picks);
  const humanoids = useHumanoidRaces(slots.flat().some(isHumanoids));
  const races = picks?.humanoids ?? [];
  const raceOptions = [...new Set([...(humanoids.data?.items ?? []), ...races])]
    .sort()
    .map((race) => ({ value: race, label: titleCase(race) }));
  const tooled = proficientTools(derived, proficiencies);
  return offers.map((offer, at) => {
    const options = offerOptions(
      offer,
      (field) => pool(field, offer, derived, proficiencies, hits),
      tooled,
    );
    return slots[at]?.map((held, slot) => {
      const field = offerFields(offer)
        .map((each) => FIELD_LABEL[each])
        .join(" or ");
      const value = held ? pickValue(held) : `Choose ${field}`;
      const elsewhere = new Set(
        slots
          .flat()
          .filter((pick) => pick && pick !== held)
          .map((pick) => pickValue(pick as FeatPick)),
      );
      const count = offer.count;
      return [
        <FormField
          // biome-ignore lint/suspicious/noArrayIndexKey: a slot is its position.
          key={`${at}-${slot}`}
          label={`${name} ${field}${count > 1 ? `, ${slot + 1} of ${count}` : ""}`}
          labelHidden
        >
          {(control) => (
            <Select
              {...control}
              title={capitalize(field)}
              options={[
                ...(held && !options.some((each) => each.value === value)
                  ? [option(held, listedLabel(held))]
                  : []),
                ...options.filter((each) => each.value === value || !elsewhere.has(each.value)),
              ]}
              value={value}
              onChange={(next) =>
                onChange(`${at}|${slot}`, (latest) => withPick(offers, latest, at, slot, next))
              }
            />
          )}
        </FormField>,
        isHumanoids(held) && (
          <MultiSelect
            // biome-ignore lint/suspicious/noArrayIndexKey: a slot is its position.
            key={`${at}-${slot}-races`}
            label="Humanoid races"
            noun="races"
            inForm
            title="Humanoid races"
            placeholder={`Choose ${HUMANOID_RACES} races`}
            max={HUMANOID_RACES}
            addable
            options={raceOptions}
            selected={races}
            onChange={(next) =>
              onChange(`${at}|${slot}|races`, (latest) => withHumanoids(latest, next))
            }
          />
        ),
      ];
    });
  });
}
