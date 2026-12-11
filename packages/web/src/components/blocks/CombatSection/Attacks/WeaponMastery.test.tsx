import {
  type CharacterDerived,
  type CharacterState,
  type CharacterStateRecord,
  characterDefinitionSchema,
} from "@dnd/character";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterKey, characterStateKey } from "../../../../hooks/characterKeys.ts";
import { characterRecord, derivedRecord, stateRecord } from "../../../../test/records.ts";
import { OnRolled, RollingFor } from "../../../rollerContext.ts";
import { Attacks } from "./Attacks.tsx";

const XPHB = (name: string) => ({ name, source: "XPHB" });
const ENCOUNTER = { encounter: { round: 2, initiative: null } };

const weapon = (
  entry: number,
  mastery: string[],
  more: Partial<CharacterDerived["attacks"][number]> = {},
): CharacterDerived["attacks"][number] => ({
  entry,
  ability: "str",
  attackBonus: { computed: 5, manual: null, terms: [] },
  critThreshold: { computed: 20, manual: null, terms: [] },
  damage: {
    dice: "1d12",
    type: "slashing",
    modifier: { computed: 3, manual: null, terms: [{ label: "Strength", value: 3 }] },
  },
  grip: null,
  mastery: mastery.map(XPHB),
  graze: null,
  toppleDc: null,
  cleaveModifier: null,
  range: null,
  ammunition: null,
  reload: null,
  options: [],
  featureDamage: [],
  ...more,
});

function derived(more: Partial<CharacterDerived>): CharacterDerived {
  const base = derivedRecord();
  return {
    ...base,
    spellcasting: [],
    abilityModifiers: { ...base.abilityModifiers, str: { computed: 3, manual: null, terms: [] } },
    ...more,
  };
}

let posts: Record<string, unknown>[] = [];
let puts: CharacterState[] = [];

function renderMastery(block: CharacterDerived, held: Partial<CharacterState> = {}) {
  posts = [];
  puts = [];
  const record = characterRecord("1", "Vex");
  const character = {
    ...record,
    definition: characterDefinitionSchema.parse({
      ...record.definition,
      edition: "one",
      inventory: [
        { ref: XPHB("Greataxe"), equipped: true },
        { ref: XPHB("Dagger"), equipped: true },
      ],
    }),
  };
  let play: CharacterStateRecord = {
    ...stateRecord(),
    state: { ...stateRecord().state, ...held },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/inventory")) {
        return Response.json({ items: [{ name: "Greataxe" }, { name: "Dagger" }] });
      }
      if (url.endsWith("/rolls")) {
        posts.push(JSON.parse(String(init?.body)));
        return Response.json(
          {
            id: 1,
            characterId: "1",
            characterName: "Vex",
            rolledAt: "2026-01-01T00:00:00.000Z",
            label: "x",
            notation: "x",
            total: 9,
            dice: [],
            modifier: 0,
            critical: false,
          },
          { status: 201 },
        );
      }
      if (url.endsWith("/state") && init?.method === "PUT") {
        const state = JSON.parse(String(init.body));
        puts.push(state);
        play = { ...play, state };
        return Response.json(play);
      }
      if (url.endsWith("/state")) return Response.json(play);
      return Response.json({ refs: [] });
    }),
  );
  const client = new QueryClient();
  client.setQueryData(characterKey("1"), character);
  client.setQueryData(characterStateKey("1"), play);
  render(
    <QueryClientProvider client={client}>
      <RollingFor value="1">
        <OnRolled value={vi.fn()}>
          <Attacks character={character} derived={block} />
        </OnRolled>
      </RollingFor>
    </QueryClientProvider>,
  );
}

/** A row with its Roll options popover opened. */
async function rowOf(name: RegExp) {
  const row = within(
    (await screen.findByRole("rowheader", { name })).closest("tbody") as HTMLElement,
  );
  const closed = row.queryByRole("button", { name: /roll options$/, expanded: false });
  if (closed) fireEvent.click(closed);
  return row;
}

/** The mode a row's attack roll has pressed. */
const modeOf = (row: ReturnType<typeof within>, attack: string) =>
  within(row.getByRole("group", { name: `${attack} attack mode` })).getByRole("button", {
    pressed: true,
  });

afterEach(() => vi.unstubAllGlobals());

describe("weapon mastery on an attack", () => {
  it("offers Graze's damage on a miss", async () => {
    renderMastery(derived({ attacks: [weapon(0, ["Graze"], { graze: 3 })] }));

    expect(await screen.findByRole("rowheader", { name: /^Greataxe/ })).toHaveTextContent(
      "Mastery: Graze · 3 slashing damage on a miss",
    );
  });

  it("works out nothing for a property of that name from another source", async () => {
    renderMastery(
      derived({ attacks: [weapon(0, [], { mastery: [{ name: "Vex", source: "Homebrew" }] })] }),
      ENCOUNTER,
    );

    expect(await screen.findByRole("rowheader", { name: /^Greataxe/ })).toHaveTextContent(
      "Mastery: Vex",
    );
    expect(screen.queryByRole("button", { name: "Mark a Greataxe hit with Vex" })).toBeNull();
  });

  it("shows Topple's save DC", async () => {
    const toppleDc = { computed: 14, manual: null, terms: [] };
    renderMastery(derived({ attacks: [weapon(0, ["Topple"], { toppleDc })] }));

    expect(await screen.findByRole("rowheader", { name: /^Greataxe/ })).toHaveTextContent(
      "Mastery: Topple · DC 14 Constitution save",
    );
  });

  describe("Vex", () => {
    const vexing = derived({ attacks: [weapon(0, ["Vex"])] });

    it("starts on a marked hit and gives the next attack advantage, which the roll takes", async () => {
      renderMastery(vexing, ENCOUNTER);
      fireEvent.click(await screen.findByRole("button", { name: "Mark a Greataxe hit with Vex" }));
      await waitFor(() => expect(puts).toHaveLength(1));
      expect(puts[0]?.activeEffects).toEqual([{ name: "Vex", round: 2 }]);

      const unarmed = await rowOf(/^Unarmed Strike/);
      await waitFor(() => expect(modeOf(unarmed, "Unarmed Strike")).toHaveTextContent("Advantage"));
      fireEvent.click(
        screen.getByRole("button", { name: "Roll Unarmed Strike attack with advantage" }),
      );
      await waitFor(() => expect(puts).toHaveLength(2));
      expect(posts[0]).toMatchObject({ mode: "advantage" });
      expect(puts[1]?.activeEffects).toEqual([]);
    });

    it("stays waiting when the player unticks it for an attack on another creature", async () => {
      renderMastery(vexing, { activeEffects: [{ name: "Vex" }] });
      const row = await rowOf(/^Greataxe/);
      fireEvent.click(row.getByRole("button", { name: "Vex", pressed: true }));
      expect(modeOf(row, "Greataxe")).toHaveTextContent("Normal");
      fireEvent.click(row.getByRole("button", { name: "Roll Greataxe attack" }));

      await row.findByText(/^Greataxe attack: \d+/);
      // A take would be written as soon as the logged roll reports back, which the line above
      // shows; its write starts well inside 50 ms, and nothing signals that it does not.
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(puts).toEqual([]);
    });

    it("offers no advantage before a hit is marked", async () => {
      renderMastery(vexing);
      const row = await rowOf(/^Greataxe/);
      expect(row.queryByRole("button", { name: "Vex" })).toBeNull();
      expect(modeOf(row, "Greataxe")).toHaveTextContent("Normal");
    });
  });

  describe("Cleave", () => {
    const cleaveModifier = { computed: 0, manual: null, terms: [{ label: "Cleave", value: 0 }] };
    const cleaving = derived({ attacks: [weapon(0, ["Cleave"], { cleaveModifier })] });

    it("offers a second attack whose damage leaves out the ability modifier, spent once a turn", async () => {
      renderMastery(cleaving, ENCOUNTER);
      const row = await rowOf(/^Greataxe \(Cleave\)/);
      expect(
        row.getByText("A second creature within 5 feet of the first, once a turn"),
      ).toBeVisible();
      expect(
        screen.getByRole("rowheader", { name: /^Greataxe \(Cleave\)/ }).closest("tr"),
      ).toHaveTextContent("+51d12 slashing");

      fireEvent.click(row.getByRole("button", { name: "Roll Greataxe (Cleave) attack" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({ notation: "1d20+5" });
      expect(puts[0]?.turn.features).toEqual(["Cleave"]);
      expect(await row.findByText("Used this turn")).toBeVisible();

      fireEvent.click(row.getByRole("button", { name: "Roll Greataxe (Cleave) damage" }));
      await waitFor(() => expect(posts).toHaveLength(2));
      expect(posts[1]).toMatchObject({ notation: "1d12" });
    });

    it("rolls no second Cleave attack in a turn that used it", async () => {
      renderMastery(cleaving, {
        ...ENCOUNTER,
        turn: { ...stateRecord().state.turn, features: ["Cleave"] },
      });
      const row = await rowOf(/^Greataxe \(Cleave\)/);
      expect(screen.getByRole("rowheader", { name: /^Greataxe Mastery/ })).toHaveTextContent(
        "Cleave · used this turn",
      );
      fireEvent.click(row.getByRole("button", { name: "Roll Greataxe (Cleave) attack" }));

      expect(await screen.findByText("Cleave is already used this turn")).toBeInTheDocument();
      expect(posts).toEqual([]);
    });

    it("adds no row to a weapon without Cleave", async () => {
      renderMastery(derived({ attacks: [weapon(0, ["Topple"])] }));
      await screen.findByRole("rowheader", { name: /^Greataxe/ });
      expect(screen.queryByText(/Cleave/)).toBeNull();
    });
  });

  describe("Nick", () => {
    const offHand = (mastery: string[]) =>
      weapon(1, mastery, {
        damage: {
          dice: "1d4",
          type: "piercing",
          modifier: { computed: 0, manual: null, terms: [{ label: "Off-hand", value: 0 }] },
        },
      });

    it("makes the off-hand attack part of the Attack action once a turn", async () => {
      renderMastery(
        derived({
          attacks: [weapon(0, []), offHand(["Nick"])],
          offHandAttack: { ...offHand([]), nick: true },
        }),
        ENCOUNTER,
      );
      const row = await rowOf(/^Dagger \(off-hand\)/);
      expect(row.getByText("Part of the Attack action with Nick, once a turn")).toBeVisible();

      fireEvent.click(row.getByRole("button", { name: "Roll Dagger (off-hand) attack" }));
      await waitFor(() => expect(puts).toHaveLength(1));
      expect(puts[0]?.turn.features).toEqual(["Nick"]);
      expect(await row.findByText("Bonus action")).toBeVisible();
    });

    it("leaves the off-hand attack a bonus action without Nick", async () => {
      renderMastery(
        derived({
          attacks: [weapon(0, []), offHand(["Vex"])],
          offHandAttack: { ...offHand(["Vex"]), nick: false },
        }),
        ENCOUNTER,
      );
      const row = await rowOf(/^Dagger \(off-hand\)/);
      expect(row.getByText("Bonus action")).toBeVisible();
      fireEvent.click(row.getByRole("button", { name: "Roll Dagger (off-hand) attack" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(puts).toEqual([]);
    });
  });
});
