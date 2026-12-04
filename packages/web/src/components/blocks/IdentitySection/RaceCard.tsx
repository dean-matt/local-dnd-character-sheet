import {
  type CharacterDefinition,
  type CharacterRecord,
  catalogRef,
  entryKey,
  houseRule,
  raceSummary,
} from "@dnd/character";
import { useHeldSave } from "../../../hooks/useHeldSave.ts";
import { useHomebrewNames } from "../../../hooks/useHomebrewNames.ts";
import { useRaceFeat } from "../../../hooks/useRaceFeat.ts";
import { useRaceRows } from "../../../hooks/useRaceRows.ts";
import { RACE_FIELD, withDeparture } from "../../../lib/departures.ts";
import { increaseSource } from "../../../lib/grantorIncreases.ts";
import { withOriginPick, withoutOriginFeat } from "../../../lib/originFeats.ts";
import { titleCase } from "../../../lib/proficiencyGrants.ts";
import { raceChoices } from "../../../lib/raceChoices.ts";
import { searchHitKey } from "../../../lib/searchHitKey.ts";
import { subraceLabel, subraceRef, takenPlain } from "../../../lib/subraceItems.ts";
import { Card } from "../../Card.tsx";
import { ChoicePills } from "../../ChoicePills.tsx";
import { FormField } from "../../FormField.tsx";
import { RaceFeatChoice } from "../../RaceFeatChoice.tsx";
import { Select } from "../../Select.tsx";
import { ChangeablePick } from "./ChangeablePick.tsx";
import { OriginIncreases } from "./OriginIncreases.tsx";
import { OriginSpellBlocks } from "./OriginSpellBlocks.tsx";

/**
 * The race, changed through the picker, its subrace where the race has named ones,
 * and what the race leaves open: its size, its resistance, its feat, its increases and which of
 * its spell blocks applies. A new race drops the subrace, the feat the old row granted and any note that the old one
 * was typed past the catalog; what it grants is left for the player to apply, a feat it grants outright included.
 */
export function RaceCard({ character }: { character: CharacterRecord }) {
  const names = useHomebrewNames();
  const { definition } = character;
  const write = useHeldSave(character.id, "Race");
  const { race, subrace, size, raceResistance } = definition;
  const { catalogRace, raceRow, subraces, json, read } = useRaceRows(
    race,
    subrace,
    definition.edition,
  );
  const catalogSubrace = catalogRef(subrace);
  // True once the row `json` is read from has loaded, or where no row is read.
  const ready = catalogRace ? (catalogSubrace ? subraces.isSuccess : raceRow.isSuccess) : read;
  const rows = subraces.data?.items ?? [];
  const plain = takenPlain(rows);
  const named = rows.filter((row) => row.name !== "");
  const { sizes, resistances } = raceChoices(json);
  const feat = useRaceFeat(definition, json, ready);

  return (
    <Card title="Race">
      <div className="flex flex-col gap-2">
        <ChangeablePick
          noun="race"
          value={raceSummary(definition, names)}
          edition={definition.edition}
          type="race"
          onPick={(ref) => {
            if (entryKey(ref) === entryKey(race)) return;
            write("race", (latest) => ({
              ...latest,
              race: ref,
              subrace: undefined,
              feats: withoutOriginFeat(latest.feats, "race"),
              departures: withDeparture(latest.departures, RACE_FIELD),
            }));
          }}
        />
        {named.length > 0 && (
          <FormField label="Subrace">
            {(control) => (
              <Select
                {...control}
                options={[
                  { value: "", label: plain ? "None" : "Choose a subrace" },
                  ...named.map((row) => ({
                    value: entryKey(subraceRef(row)),
                    label: subraceLabel(row),
                  })),
                ]}
                value={subrace ? entryKey(subrace) : ""}
                onChange={(value) => {
                  const row = named.find((each) => entryKey(subraceRef(each)) === value);
                  write("subrace", (latest) => ({
                    ...latest,
                    subrace: row && subraceRef(row),
                    feats: withoutOriginFeat(latest.feats, "race"),
                  }));
                }}
              />
            )}
          </FormField>
        )}
        {sizes.length > 0 && (
          <ChoicePills
            legend="Size"
            prompting={!sizes.some((each) => each === size)}
            options={sizes.map((each) => ({ value: each, label: titleCase(each) }))}
            value={size}
            onChange={(value) =>
              write("size", (latest) => ({
                ...latest,
                size: value as CharacterDefinition["size"],
              }))
            }
          />
        )}
        {resistances.length > 0 && (
          <ChoicePills
            legend="Damage resistance"
            prompting={!resistances.includes(raceResistance ?? "")}
            options={resistances.map((each) => ({ value: each, label: titleCase(each) }))}
            value={raceResistance}
            onChange={(value) =>
              write("raceResistance", (latest) => ({ ...latest, raceResistance: value }))
            }
          />
        )}
        <RaceFeatChoice
          feats={definition.feats}
          offers={feat.grantor && !feat.offers?.fixed ? feat.offers : undefined}
          onChoose={(key) => {
            const grantor = feat.grantor;
            const row = feat.offers?.options.find((each) => searchHitKey(each) === key);
            if (row && grantor)
              write("feats", (latest) => ({
                ...latest,
                feats: withOriginPick(latest.feats, grantor, row),
              }));
          }}
        />
        {ready && (
          <OriginIncreases
            definition={definition}
            source={increaseSource(
              "race",
              raceSummary(definition, names),
              json,
              houseRule(definition, "customOrigin"),
            )}
            write={write}
          />
        )}
        <OriginSpellBlocks
          definition={definition}
          row={
            catalogRace &&
            (catalogSubrace
              ? { grantor: "subrace", ref: catalogSubrace, parent: catalogRace }
              : { grantor: "race", ref: catalogRace })
          }
          kinds={["race", "subrace"]}
          write={write}
        />
      </div>
    </Card>
  );
}
