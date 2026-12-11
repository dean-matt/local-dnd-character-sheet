import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ModeBadge } from "../ModeBadge.tsx";
import { RollEffectBadge } from "./RollEffectBadge.tsx";

const badge = (mode: "advantage" | "disadvantage" | "cancel", conditional = false) => {
  render(<RollEffectBadge mode={mode} conditional={conditional} />);
  return screen.getByText(/^(ADV|DIS)/);
};

describe("RollEffectBadge", () => {
  it("fills advantage in the accent and names it", () => {
    const chip = badge("advantage");
    expect(chip).toHaveTextContent(/^ADV$/);
    expect(chip).toHaveClass("bg-accent");
  });

  it("fills disadvantage in ink, never the accent", () => {
    const chip = badge("disadvantage");
    expect(chip).toHaveTextContent(/^DIS$/);
    expect(chip).toHaveClass("bg-ink");
    expect(chip).not.toHaveClass("bg-accent");
  });

  it("draws a cancel gray and struck through", () => {
    const chip = badge("cancel");
    expect(chip).toHaveTextContent(/^ADV\/DIS$/);
    expect(chip).toHaveClass("bg-subtle", "line-through");
    expect(chip).not.toHaveClass("bg-accent");
  });

  it.each([
    ["advantage", "border-accent"],
    ["disadvantage", "border-ink"],
    ["cancel", "border-secondary"],
  ] as const)("outlines a conditional %s with an asterisk, in its own color", (mode, border) => {
    const chip = badge(mode, true);
    expect(chip).toHaveTextContent(/\*$/);
    expect(chip).toHaveClass("bg-surface", border);
  });
});

describe("ModeBadge", () => {
  it("colors each mode as the chip does, and a critical hit in the accent", () => {
    render(
      <>
        <ModeBadge mode="advantage" />
        <ModeBadge mode="disadvantage" />
        <ModeBadge mode="cancel" />
        <ModeBadge mode="critical" />
      </>,
    );
    expect(screen.getByText("ADV")).toHaveClass("bg-accent");
    expect(screen.getByText("DIS")).toHaveClass("bg-ink");
    expect(screen.getByText("ADV/DIS")).toHaveClass("bg-subtle", "line-through");
    expect(screen.getByText("CRIT")).toHaveClass("bg-accent");
  });
});
