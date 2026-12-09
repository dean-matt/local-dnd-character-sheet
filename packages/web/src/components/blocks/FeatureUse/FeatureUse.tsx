import type { BeastShape, FeatureGroup, LimitedUses } from "@dnd/catalog";
import {
  ACTION_TURN_MARK,
  type ActionType,
  actionAdded,
  actionAddedBy,
  type CharacterDerived,
  type CharacterRecord,
  type CharacterState,
  type ConversionOption,
  conversionOptions,
  convertedState,
  effectRunning,
  effectStarted,
  isWildShape,
  TURN_LABELS,
  turnMarkSpent,
} from "@dnd/character";
import { useRef, useState } from "react";
import { useAnnouncedStateWrite } from "../../../hooks/useAnnouncedStateWrite.ts";
import { useCharacterState } from "../../../hooks/useCharacterState.ts";
import { useFeatureRestore } from "../../../hooks/useFeatureRestore.ts";
import {
  amountSpent,
  type FeatureResource,
  featureResource,
} from "../../../lib/featureResource.ts";
import { FORM_ENDED } from "../../../lib/formEnded.ts";
import { choiceBlocked, chosenValue, restoreChoice } from "../../../lib/restoreChoice.ts";
import { Announcer } from "../../Announcer.tsx";
import { RestoreChoiceSelect } from "../../RestoreChoiceSelect.tsx";
import { RestoreResults } from "../../RestoreResults.tsx";
import { AmountInput } from "./AmountInput.tsx";
import { ConvertDialog } from "./ConvertDialog.tsx";
import { tradeWords } from "./tradeWords.ts";
import { WildShapeUse } from "./WildShapeUse.tsx";

const BUTTON =
  "h-6 rounded-control border border-border bg-surface px-2 font-semibold text-label hover:bg-subtle aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

/** `used`, with what is left of a counted resource after spending `amount` of it. */
function countLeft(resource: FeatureResource | null, amount: number, used: string) {
  return resource?.total != null && resource.left != null
    ? `${used}: ${resource.left - amount} of ${resource.total} left`
    : used;
}

/** Why a feature that adds an action cannot add a second this turn; null for one that adds none. */
const addedBlocked = (addsAction: boolean, state: CharacterState, name: string) =>
  addsAction && actionAddedBy(state, name) ? `${name} already used this turn` : null;

const waitsOnEvent = (derived: CharacterDerived, feature: { name: string; source: string }) =>
  derived.featureRestores.some(
    (restore) =>
      restore.on !== undefined &&
      restore.feature.name === feature.name &&
      restore.feature.source === feature.source,
  );

/** The beasts a feature's use can become: a Wild Shape's limits, null for any other feature. */
const beastShapes = (derived: CharacterDerived, feature: { name: string; source: string }) =>
  isWildShape(feature) ? derived.wildShape : null;

const becoming = (beast?: BeastShape) => beast && `become ${beast.name}`;

const effectOf = (derived: CharacterDerived, feature: { name: string; source: string }) =>
  derived.startableFeatures.find(
    ({ name, source }) => name === feature.name && source === feature.source,
  );

/**
 * The effect a use spending `amount` starts. Only the least spend starts one, as Empty Body's
 * 8 ki is Astral Projection; a ranged cost whose every amount starts one would need its record
 * to say so.
 */
const startedBy = (
  effect: CharacterDerived["startableFeatures"][number] | undefined,
  resource: FeatureResource | null,
  amount: number,
) => (resource && amount !== resource.min ? undefined : effect);

/** Why a feature whose effect starts with its use cannot start it now; undefined for one with no effect. */
const effectBlocked = (
  effect: CharacterDerived["startableFeatures"][number] | undefined,
  state: CharacterState,
) => effect && (effectRunning(state, effect.name) ? `${effect.name} is running` : effect.blockedBy);

/**
 * `state` as the beast picked, where one was. A 2014 form has hit points of its own, at full. A
 * 2024 one has none, and grants `temporary` hit points in place of any fewer held, the druid's
 * own staying as they were.
 */
const shapedAs = (
  state: CharacterState,
  beast?: BeastShape,
  temporary?: number,
): CharacterState => {
  if (!beast) return state;
  const form = { name: beast.name, source: beast.source };
  if (temporary === undefined) {
    return {
      ...state,
      wildShape: { ...form, hitPoints: { current: beast.hp, maximum: beast.hp } },
    };
  }
  return {
    ...state,
    wildShape: form,
    hitPoints: { ...state.hitPoints, temporary: Math.max(state.hitPoints.temporary, temporary) },
  };
};

/** What a 2024 shape did to the temporary hit points, in words. */
const temporaryWords = (held: number, granted: number) =>
  held >= granted
    ? `kept ${held} temporary hit points over ${granted}`
    : `gained ${granted} temporary hit points`;

/**
 * A held feature's resource and its Use control; a feature whose effect waits on an event, such
 * as reducing a creature to 0 hit points, offers Apply, which lands the effect without a spend,
 * and takes the spell's level, and whether it is a Necromancy spell, where the amount reads them.
 * A Use spends the resource, if any, marks
 * the feature's action type spent on the Turn Economy, adds an action to the turn where the
 * feature does, as Action Surge does, and lands what the feature restores,
 * as one announced state write, then logs what it rolled. A feature that trades between a
 * pool and spell slots offers Convert instead, whose pick lands with the spend and the mark in
 * the same one write. A Wild Shape offers the beasts it allows instead, whose pick lands as
 * the form with the spend and the mark in the same one write; a 2024 one offers the forms the
 * druid knows and grants the temporary hit points itself. Nothing shows until state loads,
 * since the count left is read from it. `showCount` false leaves the count to a control beside
 * it that already shows it.
 */
export function FeatureUse({
  character,
  derived,
  name,
  source,
  type,
  group,
  uses,
  usesOf,
  showCount = true,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
  name: string;
  source: string;
  type: ActionType;
  group: Pick<FeatureGroup, "class">;
  uses: LimitedUses | undefined;
  usesOf?: (name: string) => LimitedUses | undefined;
  showCount?: boolean;
}) {
  const play = useCharacterState(character.id);
  const replace = useAnnouncedStateWrite(character.id);
  const { restore, entry } = useFeatureRestore(character.id);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [necromancy, setNecromancy] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const mark = ACTION_TURN_MARK[type];
  if (!play.isSuccess) return null;

  const stored = play.data.state;
  const resource = featureResource(
    derived,
    stored,
    character.definition.edition,
    { name, source, uses },
    group,
    usesOf,
  );
  const triggered = waitsOnEvent(derived, { name, source });
  const effect = effectOf(derived, { name, source });
  if (!resource && !mark && !triggered && !effect) return null;

  const amount = amountSpent(resource, chosen);
  const starting = startedBy(effect, resource, amount);
  const choice = restoreChoice(derived, stored, { name, source });
  const count = chosenValue(choice, picked);
  const entering = entry(derived, { name, source }, count);

  const addsAction = derived.turn.addsAction.some(
    (feature) => feature.name === name && feature.source === source,
  );
  const blocked =
    resource?.blocked ??
    effectBlocked(starting, stored) ??
    choiceBlocked(choice) ??
    addedBlocked(addsAction, stored, name);
  const disabled = replace.writing || blocked !== null || entering.waiting;
  const counted = resource?.total != null;
  const verb = triggered ? "Apply" : "Use";
  const conversion = derived.featureConversions.find(
    ({ feature }) => feature.name === name && feature.source === source,
  );
  const shapes = beastShapes(derived, { name, source });
  const spent = () => {
    const after = resource ? resource.spend(stored, amount) : stored;
    const marked = mark ? turnMarkSpent(after, mark) : after;
    const started = starting ? effectStarted(marked, name) : marked;
    return addsAction ? actionAdded(started, name) : started;
  };
  const usedWords = (trade?: string) => {
    const used = `${name} used${trade ? ` to ${trade}` : ""}`;
    return [
      countLeft(resource, amount, used),
      ...(mark ? [`${TURN_LABELS[mark]} spent`] : []),
      ...(addsAction ? ["Action added to the turn"] : []),
      ...(starting ? [`${name} started`] : []),
    ];
  };

  async function use(beast?: BeastShape) {
    if (disabled) return false;
    const temporary = shapes?.temporary;
    const restored =
      temporary === undefined
        ? restore(derived, { name, source }, shapedAs(spent(), beast), count, necromancy)
        : {
            state: shapedAs(spent(), beast, temporary),
            text: [`${name}: ${temporaryWords(stored.hitPoints.temporary, temporary)}`],
            log: () => {},
          };
    const parts = [...(triggered ? [] : usedWords(becoming(beast))), ...restored.text];
    const landed = await replace.write(restored.state, `${parts.join(". ")}.`);
    if (landed) restored.log();
    return landed;
  }

  async function revert() {
    const form = stored.wildShape;
    if (replace.writing || !form) return;
    await replace.write(FORM_ENDED.wildShape.state(stored), FORM_ENDED.wildShape.text(form.name));
  }

  function closeConvert() {
    setDialogOpen(false);
    opener.current?.focus();
  }

  async function convert(option: ConversionOption) {
    if (!conversion || replace.writing) return;
    const after = convertedState(derived, spent(), conversion, option);
    const trade = tradeWords(option, conversion.pool).toLowerCase();
    if (await replace.write(after, `${usedWords(trade).join(". ")}.`)) closeConvert();
  }

  const control = shapes ? (
    <WildShapeUse
      character={character}
      limits={shapes}
      form={stored.wildShape}
      blocked={blocked}
      busy={replace.writing}
      error={replace.error?.message}
      open={dialogOpen}
      onOpenChange={setDialogOpen}
      onChoose={use}
      onRevert={revert}
    />
  ) : (
    <button
      type="button"
      aria-label={`${verb} ${name}`}
      title={blocked ?? verb}
      aria-disabled={disabled}
      onClick={() => use()}
      className={BUTTON}
    >
      {verb}
    </button>
  );

  return (
    <span className="flex items-center gap-1.5">
      {resource && showCount && (
        <span className="text-row">
          {counted ? `${resource.left} / ${resource.total}` : "Unlimited"}
          {resource.rest && <span className="text-muted"> {resource.rest}</span>}
        </span>
      )}
      <AmountInput name={name} resource={resource} amount={amount} onChange={setChosen} />
      <RestoreChoiceSelect
        name={name}
        choice={choice}
        value={count}
        onChange={setPicked}
        necromancy={necromancy}
        onNecromancy={setNecromancy}
      />
      <RestoreResults name={name} entry={entering} />
      {conversion ? (
        <button
          ref={opener}
          type="button"
          aria-label={`Convert with ${name}`}
          title={blocked ?? "Convert"}
          aria-disabled={disabled}
          onClick={() => !disabled && setDialogOpen(true)}
          className={BUTTON}
        >
          Convert
        </button>
      ) : (
        control
      )}
      {conversion && dialogOpen && (
        <ConvertDialog
          name={name}
          pool={conversion.pool}
          options={conversionOptions(derived, stored, conversion)}
          busy={replace.writing}
          error={replace.error?.message}
          onConvert={convert}
          onClose={closeConvert}
        />
      )}
      {replace.error && !dialogOpen && (
        <span role="alert" className="text-error text-row">
          {name} was not changed: {replace.error.message}
        </span>
      )}
      <Announcer announced={replace.announced} />
    </span>
  );
}
