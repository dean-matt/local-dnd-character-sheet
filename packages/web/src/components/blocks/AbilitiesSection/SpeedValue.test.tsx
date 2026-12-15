import type { CharacterDerived } from "@dnd/character";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { characterRecord, derivedRecord, stateRecord } from "../../../test/records.ts";
import { renderWithClient } from "../../../test/renderWithClient.tsx";
import { stubFetchByUrl } from "../../../test/stubFetch.ts";
import { SaveOverride } from "../../overrideContext.ts";
import { SpeedValue } from "./SpeedValue.tsx";

type Speed = CharacterDerived["speed"];

const computed: Speed = {
  computed: { walk: 30, swim: 30 },
  manual: null,
  terms: [{ label: "Elf", value: 30 }],
};

/** The open breakdown's Walking speed column. */
const walkingColumn = () =>
  within(screen.getByRole("group", { name: "Speed breakdown" }))
    .getByRole("heading", { name: /^Walking speed/ })
    .closest("section");

/** The Strength 8 Warlock carrying `carried` pounds, with the encumbrance option set or not. */
function tile(
  speed: Speed,
  { encumbrance = false, carried = 0, edition = "one" as "classic" | "one" } = {},
) {
  const { definition } = characterRecord("1", "Vex");
  const withRules = { ...definition, edition, houseRules: { encumbrance } };
  return (
    <SpeedValue
      characterId="1"
      definition={withRules}
      derived={{ ...derivedRecord(withRules), speed, carriedWeight: carried }}
    />
  );
}

function onPage(
  speed: Speed,
  load?: { encumbrance?: boolean; carried?: number; edition?: "classic" | "one" },
  exhaustion = 0,
  conditions: string[] = [],
) {
  const record = stateRecord();
  stubFetchByUrl({
    "/api/characters/1/state": {
      ...record,
      state: {
        ...record.state,
        exhaustion,
        conditions: conditions.map((name) => ({ name, source: "XPHB" })),
      },
    },
  });
  const save = vi.fn().mockResolvedValue(undefined);
  renderWithClient(<SaveOverride.Provider value={save}>{tile(speed, load)}</SaveOverride.Provider>);
  return save;
}

const open = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("SpeedValue", () => {
  it("saves a mode no race grants under its own key", async () => {
    const save = onPage(computed);
    open("Speed 30");
    const burrow = screen.getByRole("textbox", { name: "Burrow speed override" });
    expect(burrow).toHaveValue("");
    fireEvent.change(burrow, { target: { value: "15" } });
    fireEvent.blur(burrow);
    await waitFor(() => expect(save).toHaveBeenCalledWith("speed.burrow", 15));
  });

  it("drops a mode's override when its field is cleared", async () => {
    const save = onPage({ ...computed, manual: { walk: 30, swim: 60 } });
    open("Speed 30");
    const swim = screen.getByRole("textbox", { name: "Swim speed override" });
    expect(swim).toHaveValue("60");
    fireEvent.change(swim, { target: { value: "" } });
    fireEvent.blur(swim);
    await waitFor(() => expect(save).toHaveBeenCalledWith("speed.swim", null));
  });

  it("marks the walking speed and each other mode only where that mode is overridden", () => {
    onPage({ ...computed, manual: { walk: 25, swim: 30 } });
    expect(
      screen.getByRole("button", { name: "Speed 25, overridden from 30" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/swim 30 ft\./)).not.toHaveTextContent("overridden");
    open("Speed 25, overridden from 30");
    const breakdown = screen.getByRole("group", { name: "Speed breakdown" });
    expect(
      within(breakdown).getByRole("heading", { name: "Walking speed25 ft." }).closest("section"),
    ).toHaveTextContent(/^Walking speed25 ft\.Computed value was 30 ft\.$/);
    expect(within(breakdown).getByText("30 ft.").tagName).toBe("S");
    expect(breakdown).not.toHaveTextContent("Elf");
  });

  it("clears a mode typed back to its computed value rather than pinning it unmarked", async () => {
    const save = onPage({ ...computed, manual: { walk: 25, swim: 30 } });
    open("Speed 25, overridden from 30");
    const walk = screen.getByRole("textbox", { name: "Walk speed override" });
    fireEvent.change(walk, { target: { value: "30" } });
    fireEvent.blur(walk);
    await waitFor(() => expect(save).toHaveBeenCalledWith("speed.walk", null));
  });

  it("shows a mode a whole-speed override leaves out at its computed value, field and tile alike", () => {
    onPage({ computed: { walk: 30, fly: 60 }, manual: { walk: 25 }, terms: [] });
    expect(screen.getByText(/fly 60 ft\./)).not.toHaveTextContent("overridden");
    open("Speed 25, overridden from 30");
    expect(screen.getByRole("textbox", { name: "Fly speed override" })).toHaveValue("60");
  });

  it("marks another mode's override beside it", () => {
    onPage({ ...computed, manual: { walk: 30, swim: 30, fly: 10 } });
    expect(screen.getByText(/fly 10 ft\./)).toHaveTextContent("overridden from none");
  });

  it("refuses a negative speed rather than saving one the block drops", async () => {
    const save = onPage(computed);
    open("Speed 30");
    const walk = screen.getByRole("textbox", { name: "Walk speed override" });
    fireEvent.change(walk, { target: { value: "-5" } });
    await waitFor(() => expect(walk).toHaveAttribute("aria-invalid", "true"));
    expect(save).not.toHaveBeenCalled();
  });

  it("shows the terms and no override field off the character page", () => {
    renderWithClient(tile(computed));
    open("Speed 30");
    const breakdown = screen.getByRole("group", { name: "Speed breakdown" });
    expect(breakdown).toHaveTextContent(/^Walking speed30 ft\.Elf30$/);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByText("Override, in feet")).not.toBeInTheDocument();
  });

  it("lists the walking speed's terms when only another mode is overridden", () => {
    onPage({ ...computed, manual: { walk: 30, swim: 20 } });
    open("Speed 30");
    expect(screen.getByRole("group", { name: "Speed breakdown" })).toHaveTextContent(
      /^Walking speed30 ft\.Elf30Override, in feet/,
    );
  });

  it("puts a field for every mode in the footer, each named by its mode", () => {
    onPage(computed);
    open("Speed 30");
    const breakdown = screen.getByRole("group", { name: "Speed breakdown" });
    expect(within(breakdown).getByText("Override, in feet")).toBeInTheDocument();
    for (const mode of ["Walk", "Burrow", "Climb", "Fly", "Swim"])
      expect(
        within(breakdown).getByRole("textbox", { name: `${mode} speed override` }),
      ).toBeInTheDocument();
  });

  it("takes the encumbrance option's reduction off every mode and names it in the breakdown", () => {
    onPage(computed, { encumbrance: true, carried: 41 });
    expect(screen.getByText(/swim 20 ft\./)).not.toHaveTextContent("overridden");
    open("Speed 20");
    expect(screen.getByRole("group", { name: "Speed breakdown" })).toHaveTextContent(
      "Elf30Encumbrance-10",
    );
  });

  it("leaves the speed alone under the same load without the option", () => {
    onPage(computed, { carried: 81 });
    open("Speed 30");
    expect(screen.getByRole("group", { name: "Speed breakdown" })).not.toHaveTextContent(
      "Encumbrance",
    );
  });

  it("reduces an override, while its field still edits the speed before the load", () => {
    onPage({ ...computed, manual: { walk: 40, swim: 30 } }, { encumbrance: true, carried: 81 });
    open("Speed 20, overridden from 10");
    expect(screen.getByRole("group", { name: "Speed breakdown" })).toHaveTextContent(
      /^Walking speed20 ft\.Computed value was 10 ft\.Override40Encumbrance-20Override, in feet/,
    );
    expect(screen.getByRole("textbox", { name: "Walk speed override" })).toHaveValue("40");
  });

  it("halves the speed at classic exhaustion level 2 and names the level", async () => {
    onPage(computed, { edition: "classic" }, 2);
    expect(await screen.findByText("15")).toBeInTheDocument();
    open("Speed 15");
    expect(walkingColumn()).toHaveTextContent("Exhaustion 2: speed halved");
  });

  it("makes the speed 0 at classic exhaustion level 5", async () => {
    onPage(computed, { edition: "classic" }, 5);
    expect(await screen.findByText(/swim 0 ft\./)).toBeInTheDocument();
    open("Speed 0");
    expect(walkingColumn()).toHaveTextContent("Exhaustion 5: speed 0");
  });

  it("leaves a classic character's speed alone at level 1", () => {
    onPage(computed, { edition: "classic" }, 1);
    expect(screen.getByText(/swim 30 ft\./)).toBeInTheDocument();
  });

  it("takes 5 feet per level off a 2024 character's speed and names the level", async () => {
    onPage(computed, { edition: "one" }, 2);
    expect(await screen.findByText(/swim 20 ft\./)).toBeInTheDocument();
    open("Speed 20");
    expect(walkingColumn()).toHaveTextContent("Exhaustion 2: speed -10 ft");
  });

  it("leaves a 2024 character's speed alone at level 0", () => {
    onPage(computed, { edition: "one" }, 0);
    expect(screen.getByText(/swim 30 ft\./)).toBeInTheDocument();
  });

  it("names what standing up and crawling cost a Prone character at the speed shown", async () => {
    onPage(computed, { edition: "one" }, 1, ["Prone"]);
    expect(await screen.findByText(/swim 25 ft\./)).toBeInTheDocument();
    open("Speed 25");
    const breakdown = screen.getByRole("group", { name: "Speed breakdown" });
    expect(breakdown).toHaveTextContent("Stand up12 ft.");
    expect(breakdown).toHaveTextContent("Crawl2 ft. per ft. (3 in difficult terrain)");
  });

  it("names no Prone cost while the character is not Prone", async () => {
    onPage(computed, { edition: "classic" }, 2, ["Poisoned"]);
    expect(await screen.findByText(/swim 15 ft\./)).toBeInTheDocument();
    open("Speed 15");
    expect(screen.queryByText("Crawl")).not.toBeInTheDocument();
  });
});
