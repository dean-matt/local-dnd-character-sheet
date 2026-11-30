import type { RollRecord } from "@dnd/character";

/** One die of a logged roll: struck through where discarded, and showing what it counts as where a feature raised it. */
export function LoggedDie({ die, extra }: { die: RollRecord["dice"][number]; extra: boolean }) {
  return (
    <span
      className={die.kept ? "" : "line-through"}
      title={`d${die.faces}${die.kept ? "" : ", discarded"}${die.counts === undefined ? "" : `, counts as ${die.counts}`}`}
    >
      {extra ? `${die.sign < 0 ? "−" : "+"} d${die.faces} ${die.value}` : die.value}
      {die.counts !== undefined && (
        <>
          <span aria-hidden="true">→{die.counts}</span>
          <span className="sr-only"> counts as {die.counts}</span>
        </>
      )}
      {!die.kept && <span className="sr-only"> discarded</span>}
    </span>
  );
}
