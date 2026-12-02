import type { SearchHit } from "@dnd/catalog";
import { type CharacterRecord, type CharacterState, catalogRef } from "@dnd/character";
import { useEffect, useRef, useState } from "react";
import { FORM_ENDED } from "../../../../lib/formEnded.ts";
import { CatalogPicker } from "../../../CatalogPicker/CatalogPicker.tsx";

const BUTTON =
  "h-8 rounded-control border border-border bg-surface px-3 font-semibold text-row hover:bg-subtle aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

type Form = Omit<NonNullable<CharacterState["polymorph"]>, "hitPoints">;

const TRUE_POLYMORPH = "True Polymorph";

const homebrewRefused = (hit: SearchHit) =>
  "source" in hit ? undefined : "A homebrew monster cannot be taken as a form";

/**
 * The catalog monster another creature's spell, such as Polymorph, turned the character into,
 * with a control that ends it, or a picker over the edition's catalog monsters that sets one. A
 * 2024 character also names the spell, since a 2024 Polymorph ends when its temporary hit points
 * run out and True Polymorph does not.
 * `onSet` and `onEnd` each make one write, announced with the text given, and resolve whether it
 * landed. A form picked while another write is pending shows at once and is written once it settles.
 */
export function PolymorphField({
  edition,
  held,
  busy,
  onSet,
  onEnd,
}: {
  edition: CharacterRecord["edition"];
  held: CharacterState["polymorph"];
  busy: boolean;
  onSet: (form: Form, announced: string) => Promise<boolean>;
  onEnd: (announced: string) => Promise<boolean>;
}) {
  // Where focus goes, once, after a set or an end, so an undo that changes `held` leaves it be.
  const [focusNext, setFocusNext] = useState<"end" | "picker">();
  const root = useRef<HTMLDivElement>(null);
  const [queued, setQueued] = useState<Form>();
  const [spell, setSpell] = useState<Form["spell"]>();
  const sending = useRef(false);
  useEffect(() => {
    if (focusNext === undefined || (focusNext === "end") !== (held !== null)) return;
    root.current?.querySelector<HTMLElement>("button, [role='combobox']")?.focus();
    setFocusNext(undefined);
  }, [focusNext, held]);

  useEffect(() => {
    if (busy || !queued || sending.current) return;
    sending.current = true;
    onSet(queued, `Polymorphed into ${queued.name}`).then((landed) => {
      sending.current = false;
      setQueued(undefined);
      if (landed) setFocusNext("end");
    });
  }, [busy, queued, onSet]);

  async function endHeld() {
    if (!busy && held && (await onEnd(FORM_ENDED.polymorph.text(held.name))))
      setFocusNext("picker");
  }

  const shown = held ?? queued;

  return shown ? (
    <div ref={root} className="mt-2 flex items-center gap-2">
      <p className="min-w-0 flex-1 text-row">
        <span className="text-muted">Polymorphed into </span>
        <span className="font-semibold">{shown.name}</span>
        {shown.spell && <span className="text-muted"> ({shown.spell})</span>}
      </p>
      <button type="button" aria-disabled={busy || !held} onClick={endHeld} className={BUTTON}>
        End form
      </button>
    </div>
  ) : (
    <div ref={root} className="mt-2 flex flex-wrap items-center gap-2">
      {edition === "one" && (
        <select
          aria-label="Spell that sets the form"
          value={spell ?? "Polymorph"}
          onChange={(event) =>
            setSpell(event.target.value === TRUE_POLYMORPH ? TRUE_POLYMORPH : undefined)
          }
          className="h-8 rounded-control border border-border bg-surface px-1 text-row"
        >
          <option value="Polymorph">Polymorph</option>
          <option value={TRUE_POLYMORPH}>{TRUE_POLYMORPH}</option>
        </select>
      )}
      <div className="min-w-0 flex-1">
        <CatalogPicker
          label="Polymorphed into a monster"
          labelHidden
          edition={edition}
          type="monster"
          unavailableReason={homebrewRefused}
          onPick={(ref) => {
            const form = catalogRef(ref);
            if (form) setQueued(spell ? { ...form, spell } : form);
          }}
          placeholder="Polymorphed into…"
        />
      </div>
    </div>
  );
}
