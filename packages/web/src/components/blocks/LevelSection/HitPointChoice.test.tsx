import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { setRolling } from "../../../lib/rolling.ts";
import { HitPointChoice } from "./HitPointChoice.tsx";

const props = {
  die: 8 as const,
  constitution: 2,
  method: "average" as const,
  rolled: undefined,
  onChange: () => {},
};

describe("HitPointChoice", () => {
  it("offers the roll while rolling is on and only the average and a typed value while off", () => {
    const { unmount } = render(<HitPointChoice {...props} />);
    expect(screen.getByRole("button", { name: "Roll (d8)" })).toBeVisible();
    unmount();

    setRolling(false);
    render(<HitPointChoice {...props} />);
    expect(screen.queryByRole("button", { name: /^(Roll|Reroll)/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Custom" })).toBeVisible();
  });
});
