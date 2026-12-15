import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OverrideMarks } from "./OverrideMarks.tsx";

const derived = (computed: number, manual: number | null) => ({ computed, manual, terms: [] });

describe("OverrideMarks", () => {
  it("marks each overridden number with what it computed, and nothing for the rest", () => {
    render(
      <OverrideMarks
        fields={[
          { what: "damage modifier", value: derived(3, 5), format: (n) => `+${n}` },
          { what: "critical hit on", value: derived(20, 19), format: String },
          { what: "attack bonus", value: derived(5, null), format: String },
          { what: "nothing", value: undefined, format: String },
        ]}
      />,
    );
    expect(screen.getByTitle("Overridden; computed damage modifier +3")).toBeInTheDocument();
    expect(screen.getByTitle("Overridden; computed critical hit on 20")).toBeInTheDocument();
    expect(screen.queryByTitle(/attack bonus/)).toBeNull();
  });
});
