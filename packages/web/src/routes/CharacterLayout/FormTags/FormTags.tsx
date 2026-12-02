import { useRef, useState } from "react";
import { Announcer } from "../../../components/Announcer.tsx";
import { useAnnouncedStateWrite } from "../../../hooks/useAnnouncedStateWrite.ts";
import { useCharacterState } from "../../../hooks/useCharacterState.ts";
import { FORM_ENDED } from "../../../lib/formEnded.ts";
import { FormTag } from "./FormTag.tsx";
import { heldForms } from "./heldForms.ts";

/**
 * A header tag per form the character holds, naming it on every page. It opens the form's stat
 * block, a Wild Shape's with the druid's own mental scores, and an End control that ends the
 * form in one announced state write. The announcement and focus live here, since the ended
 * form's tag unmounts: focus moves to the next control in the header.
 */
export function FormTags({ characterId }: { characterId: string }) {
  const state = useCharacterState(characterId).data?.state;
  const replace = useAnnouncedStateWrite(characterId);
  const anchor = useRef<HTMLSpanElement>(null);
  // The write is shared, so its error belongs only to the tag whose end failed.
  const [failed, setFailed] = useState<keyof typeof FORM_ENDED>();

  async function end(kind: keyof typeof FORM_ENDED, name: string) {
    if (replace.writing) return false;
    const ended = FORM_ENDED[kind];
    setFailed(undefined);
    const landed = await replace.write(ended.state, ended.text(name));
    if (!landed) setFailed(kind);
    if (landed) {
      setTimeout(() => {
        const header = anchor.current?.closest("[data-header-actions]");
        header?.querySelector<HTMLElement>("button, a")?.focus();
      }, 0);
    }
    return landed;
  }

  return (
    <>
      <span ref={anchor} hidden />
      {state &&
        heldForms(state).map((held) => (
          <FormTag
            key={held.kind}
            characterId={characterId}
            held={held}
            busy={replace.writing}
            error={failed === held.kind ? replace.error?.message : undefined}
            onEnd={() => end(held.kind, held.form.name)}
          />
        ))}
      <Announcer announced={replace.announced} />
    </>
  );
}
