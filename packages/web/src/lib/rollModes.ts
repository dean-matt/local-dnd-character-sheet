import type { ComponentProps } from "react";
import type { RollBonusButton } from "../components/RollBonusButton.tsx";

export type Mode = NonNullable<ComponentProps<typeof RollBonusButton>["mode"]>;

/** Each mode a roll can be made in, with its short and full names. */
export const MODES: readonly { value: Mode; text: string; label: string }[] = [
  { value: "normal", text: "Normal", label: "Normal" },
  { value: "advantage", text: "Adv", label: "Advantage" },
  { value: "disadvantage", text: "Dis", label: "Disadvantage" },
];
