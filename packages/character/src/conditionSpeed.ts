import { reducedSpeed, type Term } from "@dnd/rules";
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
 * What moving costs a Prone character walking `walk` feet, as breakdown rows: standing up costs
 * half the speed, rounded down, which a speed of 0 cannot pay, and crawling an extra foot per
 * foot. None while the character is not Prone.
 */
export function proneMovement(
  walk: number,
  conditions: readonly { name: string }[] = [],
): { label: string; value: string }[] {
  if (!conditions.some(({ name }) => name === "Prone")) return [];
  return [
    {
      label: "Stand up",
      value: walk === 0 ? "can't" : `${reducedSpeed({ base: walk, halved: true })} ft.`,
    },
    { label: "Crawl", value: "2 ft. per ft. (3 in difficult terrain)" },
  ];
}
