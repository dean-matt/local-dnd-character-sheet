import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { setRolling } from "../../../lib/rolling.ts";
import { LevelGainEdit } from "./LevelGainEdit.tsx";

const props = {
  level: 2,
  die: 8 as const,
  entry: {},
  draft: undefined,
  onDraft: () => {},
  refused: false,
};

describe("LevelGainEdit", () => {
  it("offers the roll while rolling is on and not while off", () => {
    const { unmount } = render(<LevelGainEdit {...props} />);
    expect(screen.getByRole("button", { name: "Roll (d8)" })).toBeVisible();
    unmount();

    setRolling(false);
    render(<LevelGainEdit {...props} />);
    expect(screen.queryByRole("button", { name: /^(Roll|Reroll)/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Average/ })).toBeVisible();
  });
});
