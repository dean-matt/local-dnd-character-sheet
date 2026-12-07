import {
  type CharacterDerived,
  type CharacterRecord,
  type CharacterState,
  concentrationCheck,
  concentrationEnded,
  countedForm,
  damagedState,
  deathSaveStatus,
  derivedValue,
  healedState,
  holdsNonmagicalDefense,
  isRaging,
} from "@dnd/character";
import { useState } from "react";
import { useAnnouncedStateWrite } from "../../../../hooks/useAnnouncedStateWrite.ts";
import { useReturnFocus } from "../../../../hooks/useReturnFocus.ts";
import { capitalize } from "../../../../lib/capitalize.ts";
import { DAMAGE_TYPE_NAMES } from "../../../../lib/defenseVocabulary.ts";
import { BUTTON, parseAmount } from "../../../../lib/hitPointAmount.ts";
import { Announcer } from "../../../Announcer.tsx";
import { FormField } from "../../../FormField.tsx";
import { InputField } from "../../../InputField.tsx";
import { Modal } from "../../../Modal.tsx";
import { ModalEntry } from "../../../ModalEntry.tsx";
import { Select } from "../../../Select.tsx";
import { signed } from "../../signed.ts";

type Changed = ReturnType<typeof healedState>;
type Damaged = ReturnType<typeof damagedState>;

const UNTYPED = "";

const DAMAGE_TYPES = [{ value: UNTYPED, label: "Untyped" }, ...DAMAGE_TYPE_NAMES];

const VERBS = { immunity: "reduced", resistance: "halved", vulnerability: "doubled" } as const;

const conjunction = new Intl.ListFormat("en", { type: "conjunction" });

/** What the defenses did to typed damage, or nothing where none changed it. */
function defended(type: string, entered: number, { amount, applied }: Damaged) {
  const [only] = applied;
  if (only === undefined) return undefined;
  const verb = applied.length === 1 ? VERBS[only] : "changed";
  return `${capitalize(type)} ${conjunction.format(applied)} ${verb} ${entered} damage to ${amount}.`;
}

/** What a notice depends on: it shows only while these stand, so an undo or a rest drops it. */
function standing(state: CharacterState, status?: string) {
  const { current, temporary } = state.hitPoints;
  return `${current} ${temporary} ${countedForm(state)?.hitPoints.current} ${status}`;
}

/** What a concentration prompt depends on: the hit points it followed and the spell held. */
function concentrating(state: CharacterState, status?: string) {
  return `${standing(state, status)} ${JSON.stringify(state.concentration)}`;
}

/**
 * The amount field, the damage type and, at 0 hit points, Critical hit with Damage and Heal,
 * which write what `damagedState` or `healedState` returns. Each is one state write. Typed
 * damage names the defense that changed it, and offers Magical where the sheet holds a
 * defense only nonmagical damage meets; damage a defense reduces to nothing writes nothing. Damage that leaves the character dead asks first. Damage that leaves the character
 * at 0 ends concentration and any rage in the same write, and says so; above 0 it shows a
 * concentrating character the Constitution save it calls for, with End concentration, one write, and Keep, which
 * writes nothing. A notice lasts only while the hit
 * points, temporary hit points and death-save status it read stand, and the concentration
 * prompt while those and the spell held stand. A failed write keeps the amount and names the
 * error, and the card goes on showing what the server holds, since the cache takes only a write
 * that lands.
 */
export function HitPointChange({
  character,
  derived,
  state,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
  state: CharacterState;
}) {
  const replace = useAnnouncedStateWrite(character.id);
  const [typed, setTyped] = useState("");
  const [damageType, setDamageType] = useState(UNTYPED);
  const [magical, setMagical] = useState(false);
  const [criticalAt, setCriticalAt] = useState<string>();
  const [invalid, setInvalid] = useState<string>();
  const [confirming, setConfirming] = useState<{ changed: Damaged; defense?: string }>();
  const [notice, setNotice] = useState<{ text: string; read: string }>();
  const [ending, setEnding] = useState(false);
  const [saving, setSaving] = useState<{ dc: number; save: number; read: string }>();
  const [messages, setMessages] = useState<HTMLElement | null>(null);
  const damageButton = useReturnFocus<HTMLButtonElement>(confirming !== undefined);
  const maximum = derivedValue(derived.hitPointMaximum);
  const status = deathSaveStatus(derived, state);
  const read = standing(state, status);
  const shown = notice?.read === read ? notice : undefined;
  const atZero = (state.hitPoints.current ?? maximum) === 0;
  const critical = atZero && criticalAt === read;
  const prompt = saving?.read === concentrating(state, status) ? saving : undefined;

  async function write(after: CharacterState, text: string) {
    setEnding(false);
    if (!(await replace.write(after, text))) return false;
    setTyped("");
    setNotice(undefined);
    return true;
  }

  /** The forms damage ended, then the hit points it or healing left, a form's where one stands. */
  function hitPointWords(after: CharacterState) {
    const reverted = (["polymorph", "wildShape"] as const).flatMap((key) => {
      const was = state[key];
      return was && !after[key] ? [`Reverted from ${was.name}.`] : [];
    });
    const counted = countedForm(after);
    const left = counted
      ? `${counted.form.name}: ${counted.hitPoints.current} hit points.`
      : `${after.hitPoints.current ?? maximum} hit points.`;
    return [...reverted, left].join(" ");
  }

  function writeHitPoints({ state: after }: Changed) {
    return write(after, hitPointWords(after));
  }

  /**
   * The damage, with the defense that changed it shown until the state it left changes, and
   * the concentration save it calls for while the character still holds a spell.
   */
  async function writeDamage({ state: after, amount }: Damaged, defense?: string) {
    const outcome = deathSaveStatus(derived, after);
    const check = after.concentration && concentrationCheck(character.definition, derived, amount);
    const text = [
      defense,
      hitPointWords(after),
      check && `DC ${check.dc} Constitution save to keep concentration.`,
      state.concentration && !after.concentration && "Concentration ended.",
      isRaging(state) && !isRaging(after) && "Rage ended.",
    ];
    if (!(await write(after, text.filter(Boolean).join(" ")))) return;
    setDamageType(UNTYPED);
    setMagical(false);
    setCriticalAt(undefined);
    if (check) setSaving({ ...check, read: concentrating(after, outcome) });
    if (defense) {
      setNotice({ text: defense, read: standing(after, outcome) });
    }
  }

  /** For a prompt control the answer removes, so focus does not fall to the page. */
  async function answerConcentration(end: boolean) {
    if (replace.writing) return;
    if (end) {
      setEnding(true);
      if (!(await replace.write(concentrationEnded(state), "Concentration ended."))) return;
    } else {
      replace.announce("Concentration kept.");
    }
    setSaving(undefined);
    damageButton.current?.focus();
  }

  function say(text: string) {
    setNotice({ text, read });
    replace.announce(text);
  }

  function damage(entered: number) {
    const type = damageType === UNTYPED ? undefined : damageType;
    const changed = damagedState(character.definition, derived, state, entered, {
      type,
      critical,
      magical,
    });
    const defense = type && defended(type, entered, changed);
    if (changed.amount === 0) {
      setTyped("");
      setDamageType(UNTYPED);
      setMagical(false);
      setCriticalAt(undefined);
      say(`${defense} Hit points are unchanged.`);
      return;
    }
    // Damage to the dead changes nothing, so there is nothing to confirm.
    if (
      changed.outcome === "dead" &&
      state.deathSaves.failures < changed.state.deathSaves.failures
    ) {
      setConfirming({ changed, defense });
      return;
    }
    writeDamage(changed, defense);
  }

  function apply(kind: "damage" | "heal") {
    if (replace.writing) return;
    setNotice(undefined);
    const parsed = parseAmount(typed);
    if ("error" in parsed) {
      setInvalid(parsed.error);
      return;
    }
    if (kind === "heal") {
      writeHitPoints(healedState(derived, state, parsed.amount));
      return;
    }
    damage(parsed.amount);
  }

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-2">
        <InputField
          label="Hit point amount"
          labelHidden
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          placeholder="0"
          value={typed}
          error={invalid}
          messageSlot={{ into: messages }}
          onChange={(event) => {
            setTyped(event.target.value);
            setInvalid(undefined);
            setNotice(undefined);
          }}
          className="w-16"
        />
        <FormField label="Damage type" labelHidden className="w-32">
          {(control) => (
            <Select
              {...control}
              aria-disabled={replace.writing}
              value={damageType}
              options={DAMAGE_TYPES}
              onChange={setDamageType}
            />
          )}
        </FormField>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          ref={damageButton}
          type="button"
          aria-disabled={replace.writing}
          onClick={() => apply("damage")}
          className={`${BUTTON} border-accent text-accent-text`}
        >
          <span aria-hidden="true">− </span>Damage
        </button>
        {damageType !== UNTYPED && holdsNonmagicalDefense(character.definition, derived) && (
          <label className="flex items-center gap-1.5 text-row">
            <input
              type="checkbox"
              checked={magical}
              aria-disabled={replace.writing}
              className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              onChange={() => !replace.writing && setMagical(!magical)}
            />
            Magical
          </label>
        )}
        {atZero && (
          <label className="flex items-center gap-1.5 text-row">
            <input
              type="checkbox"
              checked={critical}
              aria-disabled={replace.writing}
              className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              onChange={() => !replace.writing && setCriticalAt(critical ? undefined : read)}
            />
            Critical hit
          </label>
        )}
        <button
          type="button"
          aria-disabled={replace.writing}
          onClick={() => apply("heal")}
          className={`${BUTTON} border-positive text-positive`}
        >
          <span aria-hidden="true">+ </span>Heal
        </button>
      </div>
      <div ref={setMessages} className="flex w-0 min-w-full flex-col">
        {replace.error && (
          <p role="alert" className="mt-1 text-error text-row">
            {ending ? "Concentration was not ended" : "Hit points were not changed"}:{" "}
            {replace.error.message}
          </p>
        )}
        {shown && <p className="mt-1 text-secondary text-row">{shown.text}</p>}
        {prompt && (
          <div className="mt-1 flex flex-wrap items-center gap-2 text-row">
            <p>
              <span className="text-muted">Concentration: </span>DC {prompt.dc} Constitution save,{" "}
              {signed(prompt.save)}
            </p>
            <button
              type="button"
              aria-disabled={replace.writing}
              onClick={() => answerConcentration(true)}
              className={`${BUTTON} border-border`}
            >
              End concentration
            </button>
            <button
              type="button"
              aria-disabled={replace.writing}
              aria-label="Keep concentration"
              onClick={() => answerConcentration(false)}
              className={`${BUTTON} border-border`}
            >
              Keep
            </button>
          </div>
        )}
      </div>
      <Announcer announced={replace.announced} />
      {confirming && (
        <Modal onClose={() => !replace.writing && setConfirming(undefined)} size="narrow">
          <ModalEntry
            title={`${confirming.changed.amount} damage kills ${character.name}`}
            footer={
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-disabled={replace.writing}
                  onClick={() => !replace.writing && setConfirming(undefined)}
                  className="min-h-11 rounded-control px-3.5 font-semibold text-row hover:bg-subtle aria-disabled:cursor-not-allowed aria-disabled:text-muted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  aria-disabled={replace.writing}
                  onClick={async () => {
                    if (replace.writing) return;
                    await writeDamage(confirming.changed, confirming.defense);
                    setConfirming(undefined);
                  }}
                  className="min-h-11 rounded-control bg-accent px-3.5 font-semibold text-row text-white hover:bg-accent-hover aria-disabled:cursor-not-allowed aria-disabled:bg-subtle aria-disabled:text-muted"
                >
                  Apply the damage
                </button>
              </div>
            }
          >
            {confirming.defense && <p>{confirming.defense}</p>}
            <p>
              {character.name} dies. Clearing a death save failure brings them back, still at 0 hit
              points.
            </p>
          </ModalEntry>
        </Modal>
      )}
    </div>
  );
}
