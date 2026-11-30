/** The rounds an effect has left in the encounter, nothing where it has none, compact beside its End control. */
export function RoundsLeft({ rounds }: { rounds: number | null }) {
  if (rounds === null) return null;
  return (
    <span
      className="text-muted text-row tabular-nums"
      title={`${rounds} ${rounds === 1 ? "round" : "rounds"} left`}
    >
      {rounds} rd
    </span>
  );
}
