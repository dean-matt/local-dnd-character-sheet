import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SaveOverride } from "../../../overrideContext.ts";
import type { Attack } from "../../attack.ts";
import { AttackBreakdown } from "./AttackBreakdown.tsx";

const plain = { manual: null, terms: [] };
const attack = (overrides: { modifier?: number; crit?: number } = {}): Attack => ({
  entry: 0,
  ability: "str",
  attackBonus: { computed: 5, ...plain },
  critThreshold: { computed: 20, ...plain, manual: overrides.crit ?? null },
  damage: {
    dice: "1d8",
    type: "slashing",
    modifier: { computed: 3, ...plain, manual: overrides.modifier ?? null },
  },
  grip: null,
  mastery: [],
  graze: null,
  toppleDc: null,
  cleaveModifier: null,
  range: null,
  ammunition: null,
  reload: null,
  options: [],
  featureDamage: [],
});

describe("AttackBreakdown", () => {
  it("saves the attack bonus and the critical threshold under the weapon's key", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(
      <SaveOverride.Provider value={save}>
        <AttackBreakdown
          name="Longsword"
          attack={attack()}
          overrideKey="attacks.k#0"
          part="attack"
        />
      </SaveOverride.Provider>,
    );
    expect(
      screen.queryByRole("textbox", { name: "Longsword damage modifier override" }),
    ).toBeNull();
    for (const [name, value] of [
      ["Longsword attack bonus override", "7"],
      ["Longsword critical hit threshold override", "19"],
    ] as const) {
      const field = screen.getByRole("textbox", { name });
      fireEvent.change(field, { target: { value } });
      fireEvent.blur(field);
    }
    await waitFor(() => {
      expect(save).toHaveBeenCalledWith("attacks.k#0.attackBonus", 7);
      expect(save).toHaveBeenCalledWith("attacks.k#0.critThreshold", 19);
    });
  });

  it("saves the damage modifier alone under the weapon's key", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(
      <SaveOverride.Provider value={save}>
        <AttackBreakdown
          name="Longsword"
          attack={attack()}
          overrideKey="attacks.k#0"
          part="damage"
        />
      </SaveOverride.Provider>,
    );
    expect(screen.queryByRole("textbox", { name: "Longsword attack bonus override" })).toBeNull();
    const field = screen.getByRole("textbox", { name: "Longsword damage modifier override" });
    fireEvent.change(field, { target: { value: "5" } });
    fireEvent.blur(field);
    await waitFor(() => expect(save).toHaveBeenCalledWith("attacks.k#0.damage.modifier", 5));
  });

  it("heads the damage column Damage modifier and lists its terms signed", () => {
    render(
      <AttackBreakdown
        name="Longsword"
        attack={{
          ...attack(),
          damage: {
            dice: "1d8",
            type: "slashing",
            modifier: { computed: 3, manual: null, terms: [{ label: "Strength", value: 3 }] },
          },
        }}
        overrideKey="attacks.k#0"
        part="damage"
      />,
    );
    const heading = screen.getByRole("heading", { name: "Damage modifier+3" });
    expect(heading.closest("section")).toHaveTextContent("Strength+3");
  });

  it("strikes the computed damage modifier through once it is overridden", () => {
    render(
      <SaveOverride.Provider value={vi.fn()}>
        <AttackBreakdown
          name="Longsword"
          attack={attack({ modifier: 5 })}
          overrideKey="attacks.k#0"
          part="damage"
        />
      </SaveOverride.Provider>,
    );
    expect(screen.getByRole("heading", { name: "Damage modifier+5" })).toBeInTheDocument();
    expect(screen.getByText("+3").tagName).toBe("S");
    const field = screen.getByRole("textbox", { name: "Longsword damage modifier override" });
    expect(field.closest("section")).toBeNull();
  });

  it("leads the damage breakdown with the dice and labels its field for the column it overrides", () => {
    render(
      <SaveOverride.Provider value={vi.fn()}>
        <AttackBreakdown
          name="Longsword"
          attack={attack()}
          overrideKey="attacks.k#0"
          part="damage"
          dice={{ total: "1d8+2d6", parts: [{ label: "Weapon", value: "1d8 slashing" }] }}
        />
      </SaveOverride.Provider>,
    );
    const headings = screen.getAllByRole("heading").map((heading) => heading.textContent);
    expect(headings).toEqual(["Damage dice1d8+2d6", "Damage modifier+3"]);
    expect(screen.getByText("Damage modifier override")).toBeInTheDocument();
  });
});
