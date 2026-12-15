import type { RollEffectEntry } from "@dnd/character";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SaveOverride } from "../overrideContext.ts";
import { RollBreakdown } from "./RollBreakdown.tsx";
import { signed } from "./signed.ts";

const bonus = (computed: number, manual: number | null = null) => ({
  computed,
  manual,
  terms: [
    { label: "Dexterity", value: 3 },
    { label: "Proficiency bonus", value: computed - 3 },
  ],
});
const crit = { computed: 19, manual: null, terms: [{ label: "Improved Critical", value: 19 }] };
const effect = (
  mode: RollEffectEntry["mode"],
  source: string,
  condition?: string,
): RollEffectEntry => ({ mode, source, roll: "attack", ...(condition ? { condition } : {}) });

const modifier = (overrides: { value?: ReturnType<typeof bonus>; key?: string } = {}) => ({
  title: "Modifier",
  name: "Stealth check",
  value: overrides.value ?? bonus(6),
  format: signed,
  overrideKey: overrides.key,
});

describe("RollBreakdown", () => {
  it("heads each column with its title and its figure, and lists its terms signed", () => {
    render(
      <RollBreakdown
        columns={[
          { ...modifier(), title: "Attack bonus" },
          { title: "Critical hit on", name: "crit", value: crit, format: String },
        ]}
        effects={[]}
      />,
    );
    const attack = screen.getByRole("heading", { name: "Attack bonus+6" });
    expect(attack.closest("section")).toHaveTextContent("Dexterity+3Proficiency bonus+3");
    const critical = screen.getByRole("heading", { name: "Critical hit on19" });
    expect(critical.closest("section")).toHaveTextContent("Improved Critical19");
  });

  it("has no Roll mode column where no effect applies", () => {
    render(<RollBreakdown columns={[modifier()]} effects={[]} />);
    expect(screen.queryByRole("heading", { name: /Roll mode/ })).not.toBeInTheDocument();
  });

  it("heads Roll mode with the net chip and lists each source with its chip and condition", () => {
    render(
      <RollBreakdown
        columns={[modifier()]}
        effects={[
          effect("advantage", "Pass without Trace"),
          effect("advantage", "Danger Sense", "against effects you can see"),
        ]}
      />,
    );
    const mode = screen.getByRole("heading", { name: /Roll mode/ });
    expect(within(mode).getByText("ADV*")).toBeVisible();
    const sources = mode.closest("section") as HTMLElement;
    expect(sources).toHaveTextContent("Advantage: Pass without Trace");
    expect(sources).toHaveTextContent("Advantage: Danger Senseagainst effects you can see");
    expect(within(sources).getAllByText("ADV")).toHaveLength(1);
    expect(within(sources).getAllByText("ADV*")).toHaveLength(2);
  });

  it("puts each source's chip on the right of its name", () => {
    render(
      <RollBreakdown columns={[modifier()]} effects={[effect("disadvantage", "Scale Mail")]} />,
    );
    const mode = screen
      .getByRole("heading", { name: /Roll mode/ })
      .closest("section") as HTMLElement;
    const row = within(mode).getByRole("listitem");
    expect(row.lastElementChild).toHaveTextContent(/^DIS$/);
    expect(row.firstElementChild).toHaveTextContent("Scale Mail");
  });

  it("strikes the chip through where advantage and disadvantage cancel", () => {
    render(
      <RollBreakdown
        columns={[modifier()]}
        effects={[effect("advantage", "Pass without Trace"), effect("disadvantage", "Scale Mail")]}
      />,
    );
    const mode = screen.getByRole("heading", { name: /Roll mode/ });
    expect(within(mode).getByText("ADV/DIS")).toHaveClass("line-through");
    expect(mode).toHaveTextContent("Advantage and disadvantage cancel");
  });

  it("repeats no name and no sentence under the chip", () => {
    render(
      <RollBreakdown
        columns={[modifier()]}
        effects={[effect("advantage", "Pass without Trace")]}
      />,
    );
    expect(screen.queryByText(/Stealth/)).not.toBeInTheDocument();
  });

  it("names the computed value, struck through, in place of the terms of an overridden one", () => {
    render(<RollBreakdown columns={[modifier({ value: bonus(6, 9) })]} effects={[]} />);
    expect(screen.getByRole("heading", { name: "Modifier+9" })).toBeVisible();
    expect(screen.getByText("+6").tagName).toBe("S");
    expect(screen.queryByText("Dexterity")).not.toBeInTheDocument();
  });

  it("offers a field for each column with an override key, in a footer, where the page saves one", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(
      <SaveOverride.Provider value={save}>
        <RollBreakdown
          columns={[
            { ...modifier({ key: "attacks.k#0.attackBonus" }), title: "Attack bonus", name: "Bow" },
            { title: "Critical hit on", name: "Bow crit", value: crit, format: String },
          ]}
          effects={[]}
        />
      </SaveOverride.Provider>,
    );
    const field = screen.getByRole("textbox", { name: "Bow override" });
    expect(screen.queryByRole("textbox", { name: "Bow crit override" })).not.toBeInTheDocument();
    fireEvent.change(field, { target: { value: "8" } });
    fireEvent.blur(field);
    await waitFor(() => expect(save).toHaveBeenCalledWith("attacks.k#0.attackBonus", 8));
  });

  it("labels each footer field with its column's title, and a lone one plain Override", () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { unmount } = render(
      <SaveOverride.Provider value={save}>
        <RollBreakdown
          columns={[
            { ...modifier({ key: "a.attackBonus" }), title: "Attack bonus", name: "Bow bonus" },
            {
              title: "Critical hit on",
              name: "Bow crit",
              value: crit,
              format: String,
              overrideKey: "a.critThreshold",
            },
          ]}
          effects={[]}
        />
      </SaveOverride.Provider>,
    );
    expect(screen.getByText("Attack bonus override")).toBeVisible();
    expect(screen.getByText("Critical hit on override")).toBeVisible();
    expect(screen.getAllByRole("textbox")).toHaveLength(2);
    unmount();

    render(
      <SaveOverride.Provider value={save}>
        <RollBreakdown columns={[modifier({ key: "skills.stealth" })]} effects={[]} />
      </SaveOverride.Provider>,
    );
    expect(screen.getByText("Override")).toBeVisible();
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
  });

  it("offers no field where the page saves no override", () => {
    render(<RollBreakdown columns={[modifier({ key: "skills.stealth" })]} effects={[]} />);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});
