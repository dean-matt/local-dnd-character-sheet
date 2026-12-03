import type { CharacterRecord, ContentRef, Summon } from "@dnd/character";
import { useState } from "react";
import { ChoicePills } from "../../ChoicePills.tsx";
import { InputField } from "../../InputField.tsx";
import { Modal } from "../../Modal.tsx";
import { ModalEntry } from "../../ModalEntry.tsx";
import { summonOf, typedMaximum } from "./newSummon.ts";
import { SummonHitPointField } from "./SummonHitPointField.tsx";
import { SummonMonsterField } from "./SummonMonsterField.tsx";
import { SummonSpellFields } from "./SummonSpellFields.tsx";
import { useStatBlockHitPoints } from "./useStatBlockHitPoints.ts";
import { useSummonChoice } from "./useSummonChoice.ts";

const PRIMARY =
  "min-h-11 rounded-control bg-accent px-3.5 font-semibold text-row text-white hover:bg-accent-hover aria-disabled:cursor-not-allowed aria-disabled:bg-subtle aria-disabled:text-muted";

const SECONDARY =
  "min-h-11 rounded-control px-3.5 font-semibold text-row hover:bg-subtle aria-disabled:cursor-not-allowed aria-disabled:text-muted";

/**
 * Adds a summoned creature: one a spell the character casts summons, at the level cast, or any
 * catalog monster of the edition. A spell offers the stat blocks that name it as their summoner
 * and the creatures its text lists, such as Find Familiar's forms and, for a warlock with Pact of
 * the Chain, the pact's. The hit point maximum starts at the stat block's for that level and can
 * be typed over, as where a stat block prints one figure per version. `spell` starts the dialog on
 * that spell where the character casts it, cast at `level` where given. The caller makes the write `onAdd` asks for and closes
 * the dialog once it lands; `error` says why it did not.
 */
export function SummonDialog({
  character,
  spell: chosen,
  level: castAt,
  busy,
  error,
  onAdd,
  onClose,
}: {
  character: CharacterRecord;
  spell?: ContentRef | undefined;
  level?: number | undefined;
  busy: boolean;
  error: string | undefined;
  onAdd: (summon: Summon) => void;
  onClose: () => void;
}) {
  const { castable, bySpell, spell, level, forms, loading, creature, monster, set } =
    useSummonChoice(character.id, chosen, castAt);
  const [typedName, setTypedName] = useState("");
  const [typedHp, setTypedHp] = useState<string>();
  const computed = useStatBlockHitPoints(creature, level);
  const hpText = typedHp ?? (computed.value === null ? "" : String(computed.value));
  const maximum = typedMaximum(hpText);
  const ready = creature !== undefined && maximum !== null && !busy;

  /** A change to what is summoned drops a typed maximum, which was the last creature's. */
  const choosing =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setTypedHp(undefined);
    };

  function add() {
    if (ready) onAdd(summonOf(creature, typedName, spell && { spell, level }, maximum));
  }

  return (
    <Modal onClose={() => !busy && onClose()} size="narrow">
      <ModalEntry
        title="Add a summoned creature"
        footer={
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-disabled={busy}
              onClick={() => !busy && onClose()}
              className={SECONDARY}
            >
              Cancel
            </button>
            <button type="button" aria-disabled={!ready} onClick={add} className={PRIMARY}>
              Add
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-2.5">
          {castable.length > 0 && (
            <ChoicePills
              legend="Summoned by"
              options={[
                { value: "spell", label: "A spell" },
                { value: "monster", label: "Any monster" },
              ]}
              value={bySpell ? "spell" : "monster"}
              onChange={choosing(set.mode)}
            />
          )}
          {spell && level !== undefined ? (
            <SummonSpellFields
              castable={castable}
              spell={spell}
              level={level}
              forms={forms}
              loading={loading}
              creature={creature}
              onSpell={choosing(set.spell)}
              onLevel={choosing(set.level)}
              onForm={choosing(set.form)}
            />
          ) : (
            <SummonMonsterField
              edition={character.edition}
              monster={monster}
              onPick={choosing(set.monster)}
            />
          )}
          <InputField
            label="Name (optional)"
            value={typedName}
            placeholder={creature?.name}
            onChange={(event) => setTypedName(event.target.value)}
          />
          <SummonHitPointField
            text={hpText}
            invalid={hpText.trim() !== "" && maximum === null}
            unprinted={creature !== undefined && computed.loaded && computed.value === null}
            onChange={setTypedHp}
          />
          {error && (
            <p role="alert" className="text-error text-row">
              {error}
            </p>
          )}
        </div>
      </ModalEntry>
    </Modal>
  );
}
