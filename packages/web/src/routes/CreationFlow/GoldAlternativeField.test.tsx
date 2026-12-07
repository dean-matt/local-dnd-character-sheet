import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { setRolling } from "../../lib/rolling.ts";
import { GoldAlternativeField } from "./GoldAlternativeField.tsx";

const gold = { dice: "5d4", multiplier: 10 };

describe("GoldAlternativeField", () => {
  it("takes the dice typed with rolling off, enabled only for a total in range", () => {
    setRolling(false);
    const onTake = vi.fn();
    render(<GoldAlternativeField gold={gold} taken={undefined} onTake={onTake} />);
    const take = screen.getByRole("checkbox");
    expect(take).toBeDisabled();

    fireEvent.change(screen.getByRole("spinbutton", { name: "5d4 result" }), {
      target: { value: "21" },
    });
    expect(take).toBeDisabled();

    fireEvent.change(screen.getByRole("spinbutton", { name: "5d4 result" }), {
      target: { value: "12" },
    });
    fireEvent.click(take);
    expect(onTake).toHaveBeenCalledWith(120);
  });
});
