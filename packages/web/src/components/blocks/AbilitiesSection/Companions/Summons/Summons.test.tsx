import type { CharacterDerived, CharacterState, Summon } from "@dnd/character";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterRecord, derivedRecord, stateRecord } from "../../../../../test/records.ts";
import { stubFetchByUrl } from "../../../../../test/stubFetch.ts";
import { RollingFor } from "../../../../rollerContext.ts";
import { Summons } from "./Summons.tsx";

const derived = (value: number) => ({ computed: value, manual: null, terms: [] });

const DRUID = { name: "Druid", source: "PHB" };
const LAND = { name: "Bestial Spirit (Land)", source: "TCE" };
const BAT = { name: "Bat", source: "MM" };
const IMP = { name: "Imp", source: "MM" };
const WOLF = { name: "Wolf", source: "MM" };

const spell = (name: string, level: number, entries: string[]) => ({
  resolved: true,
  name,
  source: name === "Summon Beast" ? "TCE" : "PHB",
  prepared: true,
  origin: DRUID,
  level,
  school: "C",
  concentration: false,
  ritual: false,
  time: [{ number: 1, unit: "action" }],
  range: { type: "point", distance: { type: "feet", amount: 90 } },
  components: { v: true, s: true },
  duration: [{ type: "timed", duration: { type: "hour", amount: 1 } }],
  entries,
});

// Every field but the prose is upstream's own, at the pinned tag.
const monster = (ref: { name: string; source: string }, json: Record<string, unknown>) => ({
  type: "monster",
  ...ref,
  edition: "classic",
  json: { ...ref, ...json },
});

const BASE: Record<string, unknown> = {
  "/api/characters/1/spells": {
    spells: [
      spell("Summon Beast", 2, ["Uses the {@creature Bestial Spirit|TCE} stat block."]),
      spell("Find Familiar", 1, ["Forms: {@creature bat}."]),
      spell("Fireball", 3, ["A bright streak."]),
    ],
  },
  "/api/characters/1/features": { groups: [] },
  "/api/summons?spell=Summon+Beast&source=TCE": {
    items: [{ name: "Bestial Spirit", source: "TCE" }, LAND],
  },
  "/api/summons?spell=Find+Familiar&source=PHB": { items: [] },
  "/api/catalog/monster/Bestial%20Spirit%20(Land)/TCE": monster(LAND, {
    ac: [{ special: "11 + the level of the spell (natural armor)" }],
    hp: { special: "30 + 5 for each spell level above 2nd" },
    action: [
      {
        name: "Maul",
        entries: [
          "{@atk mw} {@hitYourSpellAttack} to hit. {@h}{@damage 1d8 + 4 + summonSpellLevel} piercing damage.",
        ],
      },
    ],
  }),
  "/api/catalog/monster/Bestial%20Spirit/TCE": monster(
    { name: "Bestial Spirit", source: "TCE" },
    {
      hp: {
        special: "20 (Air only) or 30 (Land and Water only) + 5 for each spell level above 2nd",
      },
    },
  ),
  "/api/catalog/monster/Bat/MM": monster(BAT, { hp: { average: 1, formula: "1d4 - 1" } }),
  "/api/catalog/monster/Imp/MM": monster(IMP, { hp: { average: 10, formula: "3d4 + 3" } }),
  "/api/catalog/monster/Wolf/MM": monster(WOLF, { hp: { average: 11, formula: "2d8 + 2" } }),
};

/** A Druid casting with a spell attack bonus of +6. */
const druid = (): CharacterDerived => ({
  ...derivedRecord(),
  spellcasting: [{ class: DRUID, ability: "wis", saveDc: derived(14), attackBonus: derived(6) }],
});

/** `stubFetchByUrl` over `bodies`, with the play state holding `summons` and taking a write. */
function stub(summons: CharacterState["summons"], bodies: Record<string, unknown> = {}) {
  let record = stateRecord();
  record = { ...record, state: { ...record.state, summons } };
  const byUrl = stubFetchByUrl({ ...BASE, ...bodies });
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) !== "/api/characters/1/state") return byUrl(input, init);
    if (init?.method === "PUT") record = { ...record, state: JSON.parse(String(init.body)) };
    return new Response(JSON.stringify(record), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const writtenSummons = (fetchMock: ReturnType<typeof stub>): Summon[][] =>
  fetchMock.mock.calls
    .filter(([url, init]) => url === "/api/characters/1/state" && init?.method === "PUT")
    .map(([, init]) => JSON.parse(String(init?.body)).summons);

const loggedRolls = (fetchMock: ReturnType<typeof stub>) =>
  fetchMock.mock.calls
    .filter(([url, init]) => url === "/api/characters/1/rolls" && init?.method === "POST")
    .map(([, init]) => JSON.parse(String(init?.body)));

function renderSummons(block: CharacterDerived = druid()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <RollingFor value="1">
        <Summons character={characterRecord("1", "Vex")} derived={block} />
      </RollingFor>
    </QueryClientProvider>,
  );
}

async function choose(dialog: ReturnType<typeof within>, field: string, option: string) {
  fireEvent.click(await dialog.findByRole("combobox", { name: field }));
  const escaped = option.replace(/[()]/g, "\\$&");
  fireEvent.click(await dialog.findByRole("option", { name: new RegExp(`^${escaped}`) }));
}

async function openDialog() {
  fireEvent.click(await screen.findByRole("button", { name: "Add a summoned creature" }));
  return within(await screen.findByRole("dialog"));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Summons", () => {
  it("adds a spell's summon at the level cast, named, in one write at its hit points for that level", async () => {
    const fetchMock = stub([]);
    renderSummons();

    const dialog = await openDialog();
    expect(await dialog.findByRole("combobox", { name: "Spell" })).toHaveTextContent(
      "Summon Beast",
    );
    await choose(dialog, "Cast at level", "4");
    await choose(dialog, "Creature", "Bestial Spirit (Land)");
    await waitFor(() =>
      expect(dialog.getByRole("spinbutton", { name: "Hit point maximum" })).toHaveValue(40),
    );
    fireEvent.change(dialog.getByRole("textbox", { name: "Name (optional)" }), {
      target: { value: "Rex" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(writtenSummons(fetchMock)).toEqual([
      [
        {
          id: expect.any(String),
          creature: LAND,
          name: "Rex",
          spell: { ref: { name: "Summon Beast", source: "TCE" }, level: 4 },
          hitPoints: { current: 40, maximum: 40 },
        },
      ],
    ]);
  });

  it("asks for the hit points of a stat block that prints one figure per version", async () => {
    stub([]);
    renderSummons();

    const dialog = await openDialog();
    expect(await dialog.findByRole("combobox", { name: "Creature" })).toHaveTextContent(
      "Bestial Spirit",
    );
    expect(
      await dialog.findByText("The stat block prints no single figure; enter it."),
    ).toBeVisible();
    expect(dialog.getByRole("button", { name: "Add" })).toHaveAttribute("aria-disabled", "true");
  });

  it("shows the summon at the level cast, damages it, and rolls its attack under its name", async () => {
    const rex: Summon = {
      id: "a",
      creature: LAND,
      name: "Rex",
      spell: { ref: { name: "Summon Beast", source: "TCE" }, level: 4 },
      hitPoints: { current: 40, maximum: 40 },
    };
    const fetchMock = stub([rex]);
    renderSummons();

    const card = within(await screen.findByRole("region", { name: "Rex" }));
    expect(await card.findByText("40 / 40 hit points")).toBeInTheDocument();
    expect(card.getByText(/15 \(natural armor\)/)).toBeInTheDocument();
    fireEvent.change(card.getByRole("spinbutton", { name: "Rex hit point amount" }), {
      target: { value: "15" },
    });
    fireEvent.click(card.getByRole("button", { name: "Damage Rex" }));
    expect(await card.findByText("25 / 40 hit points")).toBeInTheDocument();
    expect(writtenSummons(fetchMock)).toEqual([
      [{ ...rex, hitPoints: { current: 25, maximum: 40 } }],
    ]);

    fireEvent.click(card.getByRole("button", { name: "Roll +6" }));
    fireEvent.click(card.getByRole("button", { name: "Roll 1d8 + 8" }));
    await waitFor(() =>
      expect(loggedRolls(fetchMock)).toEqual([
        expect.objectContaining({ type: "attack", origin: "Rex", notation: "1d20+6" }),
        expect.objectContaining({ type: "damage", origin: "Rex", notation: "1d8+8" }),
      ]),
    );
  });

  it("shows a stat block added with no spell as printed, at the hit points typed", async () => {
    stub([
      { id: "a", creature: LAND, hitPoints: { current: 35, maximum: 35 } },
      { id: "b", creature: WOLF, hitPoints: { current: 15, maximum: 15 } },
    ]);
    renderSummons();

    const land = within(await screen.findByRole("region", { name: LAND.name }));
    expect(await land.findByText(/11 \+ the level of the spell/)).toBeInTheDocument();
    expect(land.queryByText(/^11 \(natural armor\)/)).not.toBeInTheDocument();
    expect(land.queryByText(/for each spell level/)).not.toBeInTheDocument();
    const wolf = within(screen.getByRole("region", { name: WOLF.name }));
    expect(await wolf.findByText(/^15$/)).toBeInTheDocument();
    expect(wolf.queryByText(/2d8 \+ 2/)).not.toBeInTheDocument();
  });

  it("dismisses one creature in one write, leaving the other", async () => {
    const wolf: Summon = { id: "a", creature: WOLF, hitPoints: { current: 11, maximum: 11 } };
    const bat: Summon = { id: "b", creature: BAT, hitPoints: { current: 1, maximum: 1 } };
    const fetchMock = stub([wolf, bat]);
    renderSummons();

    fireEvent.click(await screen.findByRole("button", { name: "Dismiss Wolf" }));

    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Wolf" })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("region", { name: "Bat" })).toBeInTheDocument();
    expect(writtenSummons(fetchMock)).toEqual([[bat]]);
  });

  it("adds any catalog monster where the character casts no summoning spell", async () => {
    const fetchMock = stub([], {
      "/api/characters/1/spells": { spells: [] },
      "/api/search?edition=one&q=wol&limit=20&type=monster": {
        items: [{ type: "monster", ...WOLF, edition: "one" }],
        total: 1,
        limit: 20,
        offset: 0,
      },
    });
    renderSummons();

    const dialog = await openDialog();
    fireEvent.change(await dialog.findByRole("combobox", { name: "Monster" }), {
      target: { value: "wol" },
    });
    fireEvent.click(await dialog.findByRole("option", { name: /Wolf/ }));
    await waitFor(() =>
      expect(dialog.getByRole("spinbutton", { name: "Hit point maximum" })).toHaveValue(11),
    );
    expect(dialog.queryByRole("combobox", { name: "Spell" })).not.toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Add" }));

    await waitFor(() =>
      expect(writtenSummons(fetchMock)).toEqual([
        [{ id: expect.any(String), creature: WOLF, hitPoints: { current: 11, maximum: 11 } }],
      ]),
    );
  });

  describe("a familiar", () => {
    const pact = {
      groups: [
        {
          origin: "optionalFeature",
          features: [
            {
              resolved: true,
              name: "Pact of the Chain",
              source: "PHB",
              featureType: "PB",
              entries: ["Special forms: {@creature imp}."],
            },
          ],
        },
      ],
    };
    const resolved = (refs: { name: string; source: string }[]) => ({
      refs: refs.map((ref) => ({ ...ref, entries: [] })),
    });

    async function familiarForms() {
      const dialog = await openDialog();
      await choose(dialog, "Spell", "Find Familiar");
      fireEvent.click(await dialog.findByRole("combobox", { name: "Creature" }));
      return (await dialog.findAllByRole("option")).map((option) => option.textContent);
    }

    it("takes Find Familiar's listed forms", async () => {
      const fetchMock = stub([], { "/api/refs/resolve": resolved([BAT]) });
      renderSummons();

      expect(await familiarForms()).toEqual(["Bat — MM"]);
      const asked = fetchMock.mock.calls.filter(([url]) => url === "/api/refs/resolve");
      expect(JSON.parse(String(asked.at(-1)?.[1]?.body))).toEqual({
        refs: [{ tag: "creature", name: "bat" }],
      });
    });

    it("adds Pact of the Chain's special forms for a warlock who holds it", async () => {
      const fetchMock = stub([], {
        "/api/characters/1/features": pact,
        "/api/refs/resolve": resolved([BAT, IMP]),
      });
      renderSummons();

      expect(await familiarForms()).toEqual(["Bat — MM", "Imp — MM"]);
      const asked = fetchMock.mock.calls.filter(([url]) => url === "/api/refs/resolve");
      expect(JSON.parse(String(asked.at(-1)?.[1]?.body))).toEqual({
        refs: [
          { tag: "creature", name: "bat" },
          { tag: "creature", name: "imp" },
        ],
      });
    });
  });
});
