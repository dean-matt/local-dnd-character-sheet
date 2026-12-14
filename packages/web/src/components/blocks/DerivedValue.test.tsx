import { characterDerivedSchema, type Derived } from "@dnd/character";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { SaveOverride } from "../overrideContext.ts";
import { DerivedValue } from "./DerivedValue.tsx";
import { signed } from "./signed.ts";

const computed: Derived<number> = {
  computed: 15,
  manual: null,
  terms: [
    { label: "Base", value: 10 },
    { label: "Dexterity", value: 5 },
  ],
};
const overridden: Derived<number> = { ...computed, manual: 18 };

function onPage(ui: ReactElement) {
  const save = vi.fn().mockResolvedValue(undefined);
  render(<SaveOverride.Provider value={save}>{ui}</SaveOverride.Provider>);
  return save;
}

const open = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("DerivedValue", () => {
  it("saves a typed override under its key", async () => {
    const save = onPage(
      <DerivedValue name="Armor Class" value={computed} format={String} overrideKey="armorClass" />,
    );
    open("Armor Class 15");
    const field = screen.getByRole("textbox", { name: "Armor Class override" });
    expect(field).toHaveValue("15");
    fireEvent.change(field, { target: { value: "18" } });
    fireEvent.blur(field);
    await waitFor(() => expect(save).toHaveBeenCalledWith("armorClass", 18));
  });

  it("drops the override when the field is cleared", async () => {
    const save = onPage(
      <DerivedValue
        name="Armor Class"
        value={overridden}
        format={String}
        overrideKey="armorClass"
      />,
    );
    open("Armor Class 18, overridden from 15");
    const field = screen.getByRole("textbox", { name: "Armor Class override" });
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.blur(field);
    await waitFor(() => expect(save).toHaveBeenCalledWith("armorClass", null));
  });

  it("refuses a value the field's own schema refuses, rather than saving one that never shows", async () => {
    const save = onPage(
      <DerivedValue
        name="Hit point maximum"
        value={computed}
        format={String}
        overrideKey="hitPointMaximum"
        schema={characterDerivedSchema.shape.hitPointMaximum.shape.computed}
      />,
    );
    open("Hit point maximum 15");
    const field = screen.getByRole("textbox", { name: "Hit point maximum override" });
    fireEvent.change(field, { target: { value: "0" } });
    await waitFor(() => expect(field).toHaveAttribute("aria-invalid", "true"));
    expect(save).not.toHaveBeenCalled();
  });

  it("names the computed value in place of terms that no longer add up", () => {
    onPage(
      <DerivedValue
        name="Armor Class"
        value={overridden}
        format={String}
        overrideKey="armorClass"
      />,
    );
    open("Armor Class 18, overridden from 15");
    const breakdown = screen.getByRole("group", { name: "Armor Class breakdown" });
    expect(breakdown).toHaveTextContent("Computed value was 15");
    expect(breakdown).not.toHaveTextContent("Dexterity");
  });

  it("shows the terms and no override field off the character page", () => {
    render(
      <DerivedValue name="Armor Class" value={computed} format={String} overrideKey="armorClass" />,
    );
    open("Armor Class 15");
    expect(screen.getByRole("group", { name: "Armor Class breakdown" })).toHaveTextContent(
      "Dexterity5",
    );
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("heads a signed value's column Modifier and lists its terms signed", () => {
    const initiative = { computed: 3, manual: null, terms: [{ label: "Dexterity", value: 3 }] };
    render(<DerivedValue name="Initiative" value={initiative} format={signed} />);
    open("Initiative +3");
    const heading = screen.getByRole("heading", { name: "Modifier+3" });
    expect(heading.closest("section")).toHaveTextContent("Dexterity+3");
  });

  it("heads any other value's column Total, without repeating the value's name", () => {
    render(<DerivedValue name="Armor Class" value={computed} format={String} />);
    open("Armor Class 15");
    const breakdown = screen.getByRole("group", { name: "Armor Class breakdown" });
    expect(screen.getByRole("heading", { name: "Total15" })).toBeInTheDocument();
    expect(breakdown).not.toHaveTextContent("Armor Class");
  });

  it("puts the override field in a footer beneath the column", () => {
    onPage(
      <DerivedValue name="Armor Class" value={computed} format={String} overrideKey="armorClass" />,
    );
    open("Armor Class 15");
    const field = screen.getByRole("textbox", { name: "Armor Class override" });
    expect(field.closest("section")).toBeNull();
  });

  it("names the character's own value and the compared bonuses, signed, inside the column", () => {
    onPage(
      <DerivedValue
        name="Armor Class"
        value={{ computed: 11, manual: null, terms: [{ label: "Natural armor", value: 11 }] }}
        format={String}
        overrideKey="armorClass"
        from={{ form: "Brown Bear", own: computed, compared: { own: 4, form: 5 } }}
      />,
    );
    open("Armor Class 11");
    const column = screen.getByRole("heading", { name: "Total11" }).closest("section");
    expect(column).toHaveTextContent("Own 15, back when Brown Bear ends.");
    expect(column).toHaveTextContent("Modifier and proficiency +4, Brown Bear's stat block +5");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});
