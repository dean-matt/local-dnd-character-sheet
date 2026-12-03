import { useCharacterState } from "../../../hooks/useCharacterState.ts";

/**
 * Says what gear the form the character `name` holds has merged, all of it under a Polymorph and
 * what is worn or wielded under a Wild Shape, as `mergedInto` decides; nothing in their own form.
 */
export function MergedGearNote({ id, name }: { id: string; name: string }) {
  const stored = useCharacterState(id).data?.state;
  const form = stored?.polymorph ?? stored?.wildShape;
  if (!stored || !form) return null;
  const gear = stored.polymorph ? "gear" : "worn and wielded gear";
  return (
    <p className="text-accent-text text-label">
      {name}'s {gear} has merged into {form.name}. It has no effect until the form ends.
    </p>
  );
}
