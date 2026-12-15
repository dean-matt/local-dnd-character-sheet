/** Whether a hit point maximum term is one level's, which `maxHitPoints` labels `Level N:`. */
export const isLevelTerm = ({ label }: { label: string }) => /^Level \d+:/.test(label);

/**
 * One level's parts from the label `maxHitPoints` gives it: the level, the die, the face it took
 * and the Constitution modifier. `undefined` where the label is in some other shape.
 */
export function levelTermParts({ label }: { label: string }) {
  const match = /^Level (\d+): d(\d+) \w+ (\d+) ([+-]\d+) Con/.exec(label);
  if (!match) return undefined;
  const [, level, die, face, con] = match;
  return { level: Number(level), die: Number(die), face: Number(face), con: Number(con) };
}
