import { type Edition, reducedSpeed, type Term } from "@dnd/rules";
import type { Speed } from "./characterDerived.ts";
import type { TermReference } from "./derivedField.ts";

/** `speed` with every mode at 0 while the character is Restrained, one term per mode it zeroed. */
export function speedWithConditions(
  speed: Speed,
  conditions: readonly { name: string }[],
): { speed: Speed; terms: Term<TermReference>[] } {
  if (!conditions.some(({ name }) => name === "Restrained")) return { speed, terms: [] };
  const zeroed: Speed = { ...speed };
  const terms: Term<TermReference>[] = [];
  for (const mode of Object.keys(speed) as (keyof Speed)[]) {
    const before = speed[mode] ?? 0;
    zeroed[mode] = 0;
    if (before > 0) terms.push({ label: `Restrained: ${mode} ${before} to 0`, value: -before });
  }
  return { speed: zeroed, terms };
}

/**
 * What moving costs a Prone character walking `walk` feet, in its edition's words: crawling
 * costs an extra foot per foot, and standing up half the speed, rounded down, which a speed
 * of 0 cannot pay. Undefined while the character is not Prone.
 */
export function proneMovement(
  conditions: readonly { name: string }[],
  edition: Edition,
  walk: number,
): string | undefined {
  if (!conditions.some(({ name }) => name === "Prone")) return undefined;
  const crawl = "Prone: crawling costs 1 extra foot per foot, 2 in difficult terrain.";
  const half = reducedSpeed({ base: walk, halved: true });
  const rise =
    edition === "one"
      ? walk === 0
        ? "You can't right yourself at Speed 0."
        : `Righting yourself costs ${half} ft., half your Speed rounded down, and ends Prone.`
      : walk === 0
        ? "You can't stand up at speed 0."
        : `Standing up costs ${half} ft., half your speed, and ends Prone.`;
  return `${crawl} ${rise}`;
}
