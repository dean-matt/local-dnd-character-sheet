import { useState } from "react";
import { type StateWrite, useReplaceCharacterState } from "./useReplaceCharacterState.ts";

/**
 * A state write that announces `text` once it lands; a function is read then, so it can name
 * what the write computed from the latest state. `write` resolves `true` when the write
 * landed and `false` when it failed or another write was still in flight; the mutation's own
 * `error` names a failure. `announced` feeds an `Announcer`, and `announce` speaks without a
 * write.
 */
export function useAnnouncedStateWrite(id: string) {
  const replace = useReplaceCharacterState(id);
  const [announced, setAnnounced] = useState({ text: "", count: 0 });

  function announce(text: string) {
    setAnnounced(({ count }) => ({ text, count: count + 1 }));
  }

  async function write(after: StateWrite, text: string | (() => string)) {
    if (replace.writing) return false;
    try {
      await replace.mutateAsync(after);
    } catch {
      return false;
    }
    announce(typeof text === "function" ? text() : text);
    return true;
  }

  return { ...replace, write, announce, announced };
}
