import type { SheetSpell } from "@dnd/catalog";
import type { CharacterDerived, CharacterState, RollRecord } from "@dnd/character";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterKey } from "../../../hooks/characterKeys.ts";
import { setRolling } from "../../../lib/rolling.ts";
import { characterRecord, derivedRecord, stateRecord } from "../../../test/records.ts";
import { CastSpell } from "./CastSpell.tsx";

const computed = (value: number) => ({ computed: value, manual: null, terms: [] });

const derived: CharacterDerived = {
  ...derivedRecord(),
  spellSlots: [
    { level: 1, total: computed(4) },
    { level: 2, total: computed(2) },
    { level: 3, total: computed(1) },
  ],
  pactSlots: null,
};

type Resolved = Extract<SheetSpell, { resolved: true }>;

const spell = (name: string, level: number, more: Partial<Resolved> = {}): Resolved => ({
  resolved: true,
  name,
  source: "XPHB",
  prepared: true,
  level,
  school: "V",
  concentration: false,
  ritual: false,
  entries: [],
  ...more,
});

let posted: RollRecord[] = [];
let refuseRolls = false;
/** Where set, each roll's log answers only once it settles. */
let holdRolls: Promise<void> | undefined;
let cache: QueryClient;
let bothWrites: { definition: { inventory: { quantity: number }[] }; state: CharacterState }[] = [];

const HEX = { name: "Hex", source: "XPHB" };

async function answerRoll(init: RequestInit) {
  await holdRolls;
  if (refuseRolls) return new Response("{}", { status: 500 });
  const roll = JSON.parse(String(init.body)) as RollRecord;
  posted.push(roll);
  return Response.json(
    {
      ...roll,
      id: posted.length,
      characterId: "1",
      characterName: "Ada",
      rolledAt: "2026-01-01T00:00:00.000Z",
    },
    { status: 201 },
  );
}

const inventoryAnswer = (held: { name: string; quantity: number }[]) =>
  Response.json({
    items: held.map(({ name, quantity }) => ({
      resolved: false,
      name,
      source: "XPHB",
      quantity,
      carried: true,
      equipped: false,
      attuned: false,
    })),
  });

const WOLF = { name: "Wolf", source: "MM" };

/** A roll's log, or the summon dialog's reads: the spell cast, which summons a Wolf alone. */
function rollOrSummonAnswer(url: string, init: RequestInit | undefined, cast: Resolved) {
  if (init?.method === "POST" && url.endsWith("/rolls")) return answerRoll(init);
  if (url.endsWith("/spells")) return Response.json({ spells: [cast] });
  if (url.includes("/summons?")) return Response.json({ items: [WOLF] });
  if (url.endsWith("/catalog/monster/Wolf/MM")) {
    const json = { ...WOLF, hp: { average: 11, formula: "2d8 + 2" } };
    return Response.json({ type: "monster", ...WOLF, edition: "classic", json });
  }
  if (url.endsWith("/refs/resolve")) return Response.json({ error: "none" }, { status: 404 });
  return undefined;
}

/**
 * Renders the button over a stand-in API that keeps each state write and answers reads with it.
 * `refuse`, where given, answers each write in its place and keeps nothing.
 */
function renderCast(
  cast: Resolved,
  state: Partial<CharacterState> = {},
  sheet: CharacterDerived = derived,
  refuse?: () => Promise<Response>,
  waiveComponents = false,
  held: { name: string; quantity: number }[] = [],
  houseRules: Record<string, string> = {},
) {
  const inventory = held.map(({ name, quantity }) => ({
    ref: { name, source: "XPHB" },
    quantity,
    carried: true,
    equipped: false,
    attuned: false,
  }));
  const base = characterRecord("1", "Ada");
  const character = {
    ...base,
    definition: { ...base.definition, inventory, houseRules },
  };
  let stored = { ...stateRecord(), state: { ...stateRecord().state, ...state } };
  const writes: CharacterState[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(_input);
      const answered = rollOrSummonAnswer(url, init, cast);
      if (answered) return answered;
      if (url.endsWith("/inventory")) return inventoryAnswer(held);
      if (init?.method === "PUT" && url.endsWith("/definition-and-state")) {
        if (refuse) return refuse();
        const body = JSON.parse(String(init.body));
        bothWrites.push(body);
        writes.push(body.state);
        stored = { ...stored, state: body.state };
        return Response.json({
          character: { ...character, definition: body.definition },
          state: stored,
        });
      }
      if (init?.method === "PUT") {
        if (refuse) return refuse();
        const written = JSON.parse(String(init.body));
        writes.push(written);
        stored = { ...stored, state: written };
      }
      return new Response(JSON.stringify(stored), { status: 200 });
    }),
  );
  const client = new QueryClient();
  cache = client;
  client.setQueryData(characterKey("1"), character);
  render(
    <CastSpell
      characterId="1"
      derived={sheet}
      characterLevel={5}
      waiveComponents={waiveComponents}
      spell={cast}
    />,
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  return writes;
}

async function openDialog(name: string) {
  const button = screen.getByRole("button", { name: `Cast ${name}` });
  await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled"));
  fireEvent.click(button);
  return within(screen.getByRole("dialog"));
}

const castButton = (dialog: ReturnType<typeof within>) =>
  dialog.getByRole("button", { name: "Cast" });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  posted = [];
  refuseRolls = false;
  holdRolls = undefined;
  bothWrites = [];
});

/** Holds each roll's log until the returned function lets them through. */
function holdRollLogs() {
  let release = () => {};
  holdRolls = new Promise((resolve) => {
    release = resolve;
  });
  return release;
}

describe("CastSpell", () => {
  it("names a consumed, costly component and its cost before the cast", async () => {
    renderCast(
      spell("Revivify", 3, {
        components: {
          v: true,
          s: true,
          m: {
            text: "a diamond worth 300+ GP, which the spell consumes",
            cost: 30000,
            consume: true,
          },
        },
      }),
    );
    const dialog = await openDialog("Revivify");

    expect(
      dialog.getByText("Consumes a diamond worth 300+ GP, which the spell consumes (300 gp)."),
    ).toBeInTheDocument();
  });

  it("names no consumed component where the house rule waives material components", async () => {
    renderCast(
      spell("Revivify", 3, {
        components: {
          v: true,
          s: true,
          m: { text: "a diamond worth 300+ GP", cost: 30000, consume: true },
        },
      }),
      {},
      derived,
      undefined,
      true,
    );
    const dialog = await openDialog("Revivify");

    expect(dialog.queryByText(/Consumes/)).toBeNull();
  });

  describe("a consumed, costly component", () => {
    const revivify = spell("Revivify", 3, {
      components: {
        v: true,
        s: true,
        m: { text: "a diamond worth 300+ GP", cost: 30000, consume: true },
      },
    });
    const diamond = { name: "Diamond", quantity: 2 };

    async function pick(held: { name: string; quantity: number }[], choice: string) {
      const writes = renderCast(revivify, {}, derived, undefined, false, held);
      const dialog = await openDialog("Revivify");
      await waitFor(() => expect(dialog.getAllByRole("option").length).toBeGreaterThan(2));
      if (choice) {
        fireEvent.change(dialog.getByLabelText("Spend from the inventory"), {
          target: { value: choice },
        });
      }
      return { writes, dialog };
    }

    it("refuses the cast until the player picks an entry or casts without one", async () => {
      const { dialog } = await pick([diamond], "");

      expect(castButton(dialog)).toHaveAttribute("aria-disabled", "true");
    });

    it("spends one from the entry in the same write as the cast, announced", async () => {
      const { writes, dialog } = await pick([diamond], "0");
      fireEvent.click(castButton(dialog));

      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(
          "Cast Revivify with a level 3 slot, 0 left; spent one Diamond",
        ),
      );
      expect(bothWrites).toHaveLength(1);
      expect(bothWrites[0]?.definition.inventory.map((entry) => entry.quantity)).toEqual([1]);
      expect(writes[0]?.spellSlots).toEqual([{ level: 3, total: 1, expended: 1 }]);
    });

    it("removes an entry at quantity 1", async () => {
      const { dialog } = await pick([{ name: "Diamond", quantity: 1 }], "0");
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(bothWrites).toHaveLength(1));
      expect(bothWrites[0]?.definition.inventory).toEqual([]);
    });

    it("keeps the dialog open, naming the item, where the chosen entry is gone", async () => {
      const { writes, dialog } = await pick([diamond], "0");
      const key = characterKey("1");
      const record = cache.getQueryData<{ definition: object }>(key);
      cache.setQueryData(key, { ...record, definition: { ...record?.definition, inventory: [] } });
      fireEvent.click(castButton(dialog));

      expect(await dialog.findByRole("alert")).toHaveTextContent(
        "that item is no longer in the inventory",
      );
      expect(writes).toEqual([]);
      expect(bothWrites).toEqual([]);
    });

    it("casts without spending one, as a state write alone", async () => {
      const { writes, dialog } = await pick([diamond], "none");
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(bothWrites).toEqual([]);
    });

    it("keeps the dialog open and the inventory as it was on a failed write", async () => {
      renderCast(
        revivify,
        {},
        derived,
        async () => Response.json({ error: "disk full" }, { status: 500 }),
        false,
        [diamond],
      );
      const dialog = await openDialog("Revivify");
      await waitFor(() => expect(dialog.getAllByRole("option").length).toBeGreaterThan(2));
      fireEvent.change(dialog.getByLabelText("Spend from the inventory"), {
        target: { value: "0" },
      });
      fireEvent.click(castButton(dialog));

      expect(await dialog.findByRole("alert")).toHaveTextContent(
        "Revivify was not cast: disk full",
      );
      expect(bothWrites).toEqual([]);
    });

    it("offers no entry to spend where the house rule waives components", async () => {
      renderCast(revivify, {}, derived, undefined, true, [diamond]);
      const dialog = await openDialog("Revivify");

      expect(dialog.queryByLabelText("Spend from the inventory")).toBeNull();
      fireEvent.click(castButton(dialog));
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Cast Revivify"));
      expect(bothWrites).toEqual([]);
    });
  });

  it("names no component for a spell that consumes none", async () => {
    renderCast(spell("Shatter", 2, { components: { v: true, m: "a chip of mica" } }));
    const dialog = await openDialog("Shatter");

    expect(dialog.queryByText(/Consumes/)).toBeNull();
  });

  it("offers each slot level from the spell's own up, refusing one with none left", async () => {
    renderCast(spell("Shatter", 2), { spellSlots: [{ level: 2, total: 2, expended: 2 }] });
    const dialog = await openDialog("Shatter");

    const radios = dialog.getAllByRole("radio");
    expect(radios.map((radio) => radio.parentElement?.textContent)).toEqual([
      "Level 2 slot, none left",
      "Level 3 slot, 1 left",
    ]);
    expect(radios[0]).toBeDisabled();
    expect(radios[1]).toBeChecked();
  });

  it("spends the chosen slot in one write, announced, and hands focus back", async () => {
    const writes = renderCast(spell("Magic Missile", 1));
    const dialog = await openDialog("Magic Missile");
    fireEvent.click(dialog.getByRole("radio", { name: "Level 2 slot, 2 left" }));
    fireEvent.click(castButton(dialog));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Cast Magic Missile with a level 2 slot, 1 left",
      ),
    );
    expect(writes).toHaveLength(1);
    expect(writes[0]?.spellSlots).toEqual([{ level: 2, total: 2, expended: 1 }]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Cast Magic Missile" })).toHaveFocus();
  });

  it("opens the summon dialog on a summoning spell at the level cast, and a cancel keeps the cast and summons nothing", async () => {
    const writes = renderCast(spell("Find Familiar", 1, { entries: ["Forms: {@creature owl}."] }));
    const dialog = await openDialog("Find Familiar");
    fireEvent.click(dialog.getByRole("radio", { name: "Level 2 slot, 2 left" }));
    fireEvent.click(castButton(dialog));

    const summon = within(await screen.findByRole("dialog", { name: "Add a summoned creature" }));
    expect(await summon.findByRole("combobox", { name: "Spell" })).toHaveTextContent(
      "Find Familiar",
    );
    expect(summon.getByRole("combobox", { name: "Cast at level" })).toHaveTextContent("2");
    fireEvent.click(summon.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(writes).toEqual([
      expect.objectContaining({ spellSlots: [{ level: 2, total: 2, expended: 1 }], summons: [] }),
    ]);
    expect(screen.getByRole("button", { name: "Cast Find Familiar" })).toHaveFocus();
  });

  it("summons the creature picked after the cast, in a write of its own", async () => {
    const writes = renderCast(spell("Find Familiar", 1, { entries: ["Forms: {@creature wolf}."] }));
    const dialog = await openDialog("Find Familiar");
    fireEvent.click(dialog.getByRole("radio", { name: "Level 2 slot, 2 left" }));
    fireEvent.click(castButton(dialog));

    const summon = within(await screen.findByRole("dialog", { name: "Add a summoned creature" }));
    await waitFor(() =>
      expect(summon.getByRole("spinbutton", { name: "Hit point maximum" })).toHaveValue(11),
    );
    fireEvent.click(summon.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[0]?.summons).toEqual([]);
    expect(writes[1]?.summons).toEqual([
      {
        id: expect.any(String),
        creature: WOLF,
        spell: { ref: { name: "Find Familiar", source: "XPHB" }, level: 2 },
        hitPoints: { current: 11, maximum: 11 },
      },
    ]);
    expect(writes[1]?.spellSlots).toEqual(writes[0]?.spellSlots);
  });

  it("casts a cantrip with no slot and writes nothing", async () => {
    const writes = renderCast(spell("Fire Bolt", 0));
    const dialog = await openDialog("Fire Bolt");

    expect(dialog.queryAllByRole("radio")).toEqual([]);
    expect(dialog.getByText("A cantrip spends no slot.")).toBeInTheDocument();
    fireEvent.click(castButton(dialog));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Cast Fire Bolt"));
    expect(writes).toEqual([]);
  });

  it("offers a ritual cast beside the slots, which spends no slot", async () => {
    const writes = renderCast(spell("Detect Magic", 1, { ritual: true, concentration: true }));
    const dialog = await openDialog("Detect Magic");
    fireEvent.click(dialog.getByRole("radio", { name: "As a ritual, spending no slot" }));
    fireEvent.click(castButton(dialog));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Cast Detect Magic as a ritual; concentrating on Detect Magic",
      ),
    );
    expect(writes[0]?.spellSlots).toEqual([]);
    expect(writes[0]?.concentration).toEqual({
      spell: { name: "Detect Magic", source: "XPHB" },
      level: 1,
    });
  });

  it("offers the pact slot at its own level for a spell of that level or lower", async () => {
    const writes = renderCast(
      spell("Hellish Rebuke", 1),
      {},
      { ...derived, spellSlots: [], pactSlots: { level: 3, total: computed(2) } },
    );
    const dialog = await openDialog("Hellish Rebuke");
    expect(dialog.getByRole("radio", { name: "Pact slot, level 3, 2 left" })).toBeChecked();
    fireEvent.click(castButton(dialog));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.pactSlots).toEqual({ level: 3, total: 2, expended: 1 });
  });

  describe("a spell a feature casts for ki", () => {
    const monk = { name: "Monk", source: "PHB" };
    const sheet: CharacterDerived = {
      ...derived,
      classResources: [{ class: monk, key: "ki_points", maximum: computed(5) }],
    };
    const darkness = spell("Darkness", 2, {
      source: "PHB",
      cost: { amount: 2, resource: "Ki" },
    });

    it("offers the ki cast beside the slots and spends the ki, not a slot", async () => {
      const writes = renderCast(
        darkness,
        {
          spellSlots: [{ level: 2, total: 2, expended: 0 }],
          classResources: [{ class: monk, key: "ki_points", maximum: 5, expended: 1 }],
        },
        sheet,
      );
      const dialog = await openDialog("Darkness");
      expect(dialog.getByRole("radio", { name: "Ki points, 2 to cast, 4 left" })).toBeChecked();
      expect(dialog.getByRole("radio", { name: "Level 2 slot, 2 left" })).toBeInTheDocument();
      fireEvent.click(castButton(dialog));

      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(
          "Cast Darkness spending 2 ki points, 2 left",
        ),
      );
      expect(writes[0]?.classResources).toEqual([
        { class: monk, key: "ki_points", maximum: 5, expended: 3 },
      ]);
      expect(writes[0]?.spellSlots?.every(({ expended }) => expended === 0)).toBe(true);
    });

    it("refuses the ki cast with too little ki left", async () => {
      renderCast(
        darkness,
        { classResources: [{ class: monk, key: "ki_points", maximum: 5, expended: 4 }] },
        { ...sheet, spellSlots: [] },
      );
      const dialog = await openDialog("Darkness");
      expect(dialog.getByRole("radio", { name: "Ki points, 2 to cast, 1 left" })).toBeDisabled();
      expect(castButton(dialog)).toHaveAttribute("aria-disabled", "true");
    });
  });

  describe("a spell a feature casts by spending a use", () => {
    const key = "spell|race|PHB|Drow|Faerie Fire";
    const faerieFire = spell("Faerie Fire", 1, { uses: { key, count: 1, reset: "long" } });

    it("offers the use's cast first and spends the use, not a slot", async () => {
      const writes = renderCast(faerieFire, {
        spellSlots: [{ level: 1, total: 4, expended: 0 }],
      });
      const dialog = await openDialog("Faerie Fire");
      expect(dialog.getByRole("radio", { name: "Cast without a slot, 1 left" })).toBeChecked();
      expect(dialog.getByRole("radio", { name: "Level 1 slot, 4 left" })).toBeInTheDocument();
      fireEvent.click(castButton(dialog));

      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(
          "Cast Faerie Fire spending a use, 0 left",
        ),
      );
      expect(writes[0]?.featureUses).toEqual([{ key, expended: 1 }]);
      expect(writes[0]?.spellSlots?.every(({ expended }) => expended === 0)).toBe(true);
    });

    it("refuses the use's cast once spent, leaving the slots", async () => {
      renderCast(faerieFire, { featureUses: [{ key, expended: 1 }] });
      const dialog = await openDialog("Faerie Fire");
      expect(dialog.getByRole("radio", { name: "Cast without a slot, none left" })).toBeDisabled();
      expect(dialog.getByRole("radio", { name: "Level 1 slot, 4 left" })).toBeChecked();
    });

    it("spends the uses of the class feature a spell was picked for", async () => {
      const arcanum = { name: "Mystic Arcanum (6th level)", source: "PHB" };
      const arcanumKey = "feature|Warlock|PHB|||11|PHB|Mystic Arcanum (6th level)";
      const sheet: CharacterDerived = {
        ...derived,
        limitedUses: [
          {
            feature: arcanum,
            origin: "class",
            level: 11,
            key: arcanumKey,
            count: 1,
            reset: "long",
          },
        ],
      };
      const writes = renderCast(
        spell("Mass Suggestion", 6, {
          pickedFor: { kind: "classFeature", ref: arcanum, level: 11 },
        }),
        {},
        sheet,
      );
      const dialog = await openDialog("Mass Suggestion");
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.featureUses).toEqual([{ key: arcanumKey, expended: 1 }]);
    });
  });

  it("names the concentration it ends, then spends and concentrates in one write", async () => {
    const writes = renderCast(spell("Bless", 1, { concentration: true }), {
      concentration: { spell: HEX, level: 1 },
    });
    const dialog = await openDialog("Bless");
    expect(dialog.getByText("Ends concentration on Hex.")).toBeInTheDocument();
    fireEvent.click(castButton(dialog));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Cast Bless with a level 1 slot, 3 left; concentrating on Bless; Hex ended",
      ),
    );
    expect(writes).toHaveLength(1);
    expect(writes[0]?.spellSlots).toEqual([{ level: 1, total: 4, expended: 1 }]);
    expect(writes[0]?.concentration).toEqual({
      spell: { name: "Bless", source: "XPHB" },
      level: 1,
    });
  });

  it("leaves each part out where it is switched off", async () => {
    const writes = renderCast(spell("Bless", 1, { concentration: true }), {
      spellSlots: [{ level: 1, total: 4, expended: 4 }],
    });
    let dialog = await openDialog("Bless");
    fireEvent.click(dialog.getByRole("checkbox", { name: "Spend the slot" }));
    fireEvent.click(dialog.getByRole("radio", { name: "Level 1 slot, none left" }));
    fireEvent.click(castButton(dialog));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.spellSlots).toEqual([{ level: 1, total: 4, expended: 4 }]);
    expect(writes[0]?.concentration).toEqual({
      spell: { name: "Bless", source: "XPHB" },
      level: 1,
    });

    dialog = await openDialog("Bless");
    fireEvent.click(dialog.getByRole("checkbox", { name: "Concentrate" }));
    fireEvent.click(castButton(dialog));
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1]?.spellSlots).toEqual([
      { level: 1, total: 4, expended: 4 },
      { level: 2, total: 2, expended: 1 },
    ]);
  });

  it("closes on Cancel with nothing written", async () => {
    const writes = renderCast(spell("Shield", 1));
    const dialog = await openDialog("Shield");
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(writes).toEqual([]);
  });

  it("keeps the dialog open on a failed write, naming the error and announcing nothing", async () => {
    renderCast(spell("Shield", 1), {}, derived, async () =>
      Response.json({ error: "disk full" }, { status: 500 }),
    );
    const dialog = await openDialog("Shield");
    fireEvent.click(castButton(dialog));

    expect(await dialog.findByRole("alert")).toHaveTextContent("Shield was not cast: disk full");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("holds the dialog open on Cancel while the write is in flight", async () => {
    renderCast(spell("Shield", 1), {}, derived, () => new Promise<Response>(() => {}));
    const dialog = await openDialog("Shield");
    fireEvent.click(castButton(dialog));
    const cancel = dialog.getByRole("button", { name: "Cancel" });
    await waitFor(() => expect(cancel).toHaveAttribute("aria-disabled", "true"));
    fireEvent.click(cancel);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("names a spell no slot can cast and refuses the cast", async () => {
    renderCast(spell("Fireball", 4));
    const dialog = await openDialog("Fireball");

    expect(dialog.getByRole("alert")).toHaveTextContent("No spell slot can cast Fireball.");
    expect(dialog.queryAllByRole("radio")).toEqual([]);
    expect(castButton(dialog)).toHaveAttribute("aria-disabled", "true");
  });

  describe("rolling", () => {
    const withCaster: CharacterDerived = {
      ...derived,
      spellcasting: [
        {
          class: { name: "Wizard", source: "XPHB" },
          ability: "int",
          saveDc: computed(14),
          attackBonus: computed(6),
        },
      ],
    };
    const fireBolt = spell("Fire Bolt", 0, {
      attack: true,
      damageDice: "1d10",
      damageTiers: [
        { level: 1, dice: "1d10" },
        { level: 5, dice: "2d10" },
      ],
    });
    const fireball = spell("Fireball", 3, { damageDice: "8d6", damageUpcast: "1d6" });

    it("rolls a cantrip's attack and its damage at the character's level, logging each", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0);
      renderCast(fireBolt, {}, withCaster);
      const dialog = await openDialog("Fire Bolt");
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(posted).toHaveLength(2));
      expect(posted).toMatchObject([
        {
          type: "spell-attack",
          label: "Fire Bolt attack",
          origin: "Fire Bolt",
          notation: "1d20+6",
        },
        { type: "spell-damage", label: "Fire Bolt damage", origin: "Fire Bolt", notation: "2d10" },
      ]);
      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Cast Fire Bolt; attack 7, damage 2"),
      );
    });

    it("rolls a spell's damage at the slot level it is cast at, and no attack where it makes none", async () => {
      renderCast(fireball, {}, withCaster);
      const dialog = await openDialog("Fireball");
      fireEvent.click(dialog.getByRole("radio", { name: "Level 3 slot, 1 left" }));
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(posted).toHaveLength(1));
      expect(posted[0]).toMatchObject({ type: "spell-damage", notation: "8d6" });
    });

    it("upcasts the damage by each level above the spell's", async () => {
      renderCast(
        fireball,
        { spellSlots: [{ level: 3, total: 1, expended: 1 }] },
        {
          ...withCaster,
          spellSlots: [
            { level: 3, total: computed(1) },
            { level: 5, total: computed(1) },
          ],
        },
      );
      const dialog = await openDialog("Fireball");
      fireEvent.click(dialog.getByRole("radio", { name: "Level 5 slot, 1 left" }));
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(posted).toHaveLength(1));
      expect(posted[0]).toMatchObject({ notation: "10d6" });
    });

    const modifier = (
      source: string,
      extra: Partial<CharacterDerived["spellModifiers"][number]>,
    ) => ({
      source,
      on: "damage" as const,
      bonus: 0,
      plusSlotLevel: false,
      dice: null,
      spells: {},
      offer: null,
      ...extra,
    });

    it("adds a feature's bonus to the damage roll, naming the feature in the label and terms", async () => {
      renderCast(
        fireBolt,
        {},
        {
          ...withCaster,
          spellModifiers: [
            modifier("Potent Spellcasting", { bonus: 3, spells: { cantrip: true } }),
          ],
        },
      );
      const dialog = await openDialog("Fire Bolt");
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(posted).toHaveLength(2));
      expect(posted[1]).toMatchObject({
        label: "Fire Bolt damage (Potent Spellcasting)",
        notation: "2d10+3",
        terms: [{ source: "Potent Spellcasting", value: 3 }],
      });
    });

    it("leaves out a feature that reaches other spells", async () => {
      renderCast(
        fireball,
        {},
        {
          ...withCaster,
          spellModifiers: [
            modifier("Potent Spellcasting", { bonus: 3, spells: { cantrip: true } }),
          ],
        },
      );
      const dialog = await openDialog("Fireball");
      fireEvent.click(dialog.getByRole("radio", { name: "Level 3 slot, 1 left" }));
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(posted).toHaveLength(1));
      expect(posted[0]).toMatchObject({ label: "Fireball damage", notation: "8d6" });
    });

    it("reaches a spell that names no class with a bonus filtered to the class that casts it", async () => {
      renderCast(
        fireball,
        {},
        {
          ...withCaster,
          spellModifiers: [
            modifier("Empowered Evocation", { bonus: 4, spells: { class: "Wizard" } }),
          ],
        },
      );
      const dialog = await openDialog("Fireball");
      fireEvent.click(dialog.getByRole("radio", { name: "Level 3 slot, 1 left" }));
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(posted).toHaveLength(1));
      expect(posted[0]).toMatchObject({ notation: "8d6+4" });
    });

    it("writes a negative offered bonus with its sign once", async () => {
      renderCast(
        fireball,
        {},
        {
          ...withCaster,
          spellModifiers: [modifier("Empowered Evocation", { bonus: -1, offer: "one roll" })],
        },
      );
      const dialog = await openDialog("Fireball");

      expect(dialog.getByText("Empowered Evocation -1")).toBeInTheDocument();
    });

    it("adds an offered bonus only once the player takes it", async () => {
      const offered = {
        ...withCaster,
        spellModifiers: [
          modifier("Arcane Firearm", {
            dice: "1d8",
            offer: "the spell is cast through your firearm",
          }),
        ],
      };
      renderCast(fireball, {}, offered);
      let dialog = await openDialog("Fireball");
      fireEvent.click(dialog.getByRole("radio", { name: "Level 3 slot, 1 left" }));
      fireEvent.click(castButton(dialog));
      await waitFor(() => expect(posted).toHaveLength(1));
      expect(posted[0]).toMatchObject({ notation: "8d6" });
      cleanup();

      posted = [];
      renderCast(fireball, {}, offered);
      dialog = await openDialog("Fireball");
      fireEvent.click(dialog.getByRole("radio", { name: "Level 3 slot, 1 left" }));
      fireEvent.click(dialog.getByRole("checkbox", { name: /Arcane Firearm/ }));
      fireEvent.click(castButton(dialog));
      await waitFor(() => expect(posted).toHaveLength(1));
      expect(posted[0]).toMatchObject({
        label: "Fireball damage (Arcane Firearm)",
        notation: "8d6+1d8",
      });
    });

    it("rolls a healing spell's dice with the casting ability modifier and the level-scaled bonus", async () => {
      const cure = spell("Cure Wounds", 1, {
        healingDice: "1d8",
        healingUpcast: "1d8",
        healingModifier: true,
      });
      renderCast(
        cure,
        {},
        {
          ...withCaster,
          abilityModifiers: { ...withCaster.abilityModifiers, int: computed(3) },
          spellModifiers: [
            modifier("Disciple of Life", {
              on: "healing",
              bonus: 2,
              plusSlotLevel: true,
              spells: { minLevel: 1 },
            }),
          ],
        },
      );
      const dialog = await openDialog("Cure Wounds");
      fireEvent.click(dialog.getByRole("radio", { name: "Level 2 slot, 2 left" }));
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(posted).toHaveLength(1));
      expect(posted[0]).toMatchObject({
        type: "healing",
        label: "Cure Wounds healing (Disciple of Life)",
        notation: "2d8+7",
        terms: [
          { source: "Spellcasting ability", value: 3 },
          { source: "Disciple of Life", value: 4 },
        ],
      });
    });

    describe("a healing spell with a flat part", () => {
      const lifeCleric: CharacterDerived = {
        ...withCaster,
        spellSlots: [
          { level: 6, total: computed(1) },
          { level: 7, total: computed(1) },
        ],
        spellModifiers: [
          modifier("Disciple of Life", {
            on: "healing",
            bonus: 2,
            plusSlotLevel: true,
            spells: { minLevel: 1 },
          }),
        ],
      };

      it("logs a flat amount, upcast and raised by a feature that names it", async () => {
        renderCast(spell("Heal", 6, { healingDice: "70", healingUpcast: "10" }), {}, lifeCleric);
        const dialog = await openDialog("Heal");
        fireEvent.click(dialog.getByRole("radio", { name: "Level 7 slot, 1 left" }));
        fireEvent.click(castButton(dialog));

        await waitFor(() => expect(posted).toHaveLength(1));
        expect(posted[0]).toMatchObject({
          type: "healing",
          label: "Heal healing (Disciple of Life)",
          total: 89,
          dice: [],
          terms: [{ source: "Disciple of Life", value: 9 }],
        });
        await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/healing 89/));
      });

      it("heals by a flat amount with rolling off, and logs nothing", async () => {
        setRolling(false);
        const writes = renderCast(
          spell("Heal", 6, { healingDice: "70", healingUpcast: "10" }),
          {},
          lifeCleric,
        );
        const dialog = await openDialog("Heal");
        fireEvent.click(dialog.getByRole("radio", { name: "Level 7 slot, 1 left" }));
        fireEvent.click(castButton(dialog));

        await waitFor(() => expect(writes).toHaveLength(1));
        await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/healing 89/));
        expect(posted).toEqual([]);
      });

      it("rolls dice with a flat part, adding a feature's bonus", async () => {
        vi.spyOn(Math, "random").mockReturnValue(0);
        renderCast(spell("Regenerate", 7, { healingDice: "4d8+15" }), {}, lifeCleric);
        const dialog = await openDialog("Regenerate");
        fireEvent.click(castButton(dialog));

        await waitFor(() => expect(posted).toHaveLength(1));
        expect(posted[0]).toMatchObject({
          label: "Regenerate healing (Disciple of Life)",
          notation: "4d8+24",
          total: 28,
          terms: [{ source: "Disciple of Life", value: 9 }],
        });
      });
    });

    it("heals the character by the roll, at the level cast, in the one write that spends the slot", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0);
      const cure = spell("Cure Wounds", 1, { healingDice: "1d8", healingUpcast: "1d8" });
      const writes = renderCast(cure, { hitPoints: { current: 5, temporary: 0 } });
      const dialog = await openDialog("Cure Wounds");
      fireEvent.click(dialog.getByRole("radio", { name: "Level 2 slot, 2 left" }));
      fireEvent.click(dialog.getByRole("checkbox", { name: "Heal me" }));
      fireEvent.click(castButton(dialog));

      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(/regained 2 hit points/),
      );
      expect(writes).toHaveLength(1);
      expect(writes[0]?.hitPoints.current).toBe(7);
      expect(writes[0]?.spellSlots).toEqual([{ level: 2, total: 2, expended: 1 }]);
      expect(posted).toMatchObject([{ type: "healing", notation: "2d8" }]);
    });

    it("ignores a second press of Cast while the healing rolls, landing the one roll it logs", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.5);
      const release = holdRollLogs();
      const cure = spell("Cure Wounds", 1, { healingDice: "1d8" });
      const writes = renderCast(cure, { hitPoints: { current: 1, temporary: 0 } });
      const dialog = await openDialog("Cure Wounds");
      fireEvent.click(dialog.getByRole("checkbox", { name: "Heal me" }));
      fireEvent.click(castButton(dialog));
      fireEvent.click(castButton(dialog));
      expect(castButton(dialog)).toHaveAttribute("aria-disabled", "true");
      release();

      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(/regained 5 hit points/),
      );
      expect(posted).toMatchObject([{ type: "healing", total: 5 }]);
      expect(writes).toHaveLength(1);
      expect(writes[0]?.hitPoints.current).toBe(6);
    });

    it("cancels a cast on the character dismissed while it rolls, spending and landing nothing", async () => {
      const release = holdRollLogs();
      const cure = spell("Cure Wounds", 1, { healingDice: "1d8" });
      const writes = renderCast(cure, { hitPoints: { current: 1, temporary: 0 } });
      const dialog = await openDialog("Cure Wounds");
      fireEvent.click(dialog.getByRole("checkbox", { name: "Heal me" }));
      fireEvent.click(castButton(dialog));
      fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      release();

      const cast = screen.getByRole("button", { name: "Cast Cure Wounds" });
      await waitFor(() => expect(cast).not.toHaveAttribute("aria-disabled"));
      expect(posted).toMatchObject([{ type: "healing" }]);
      expect(writes).toHaveLength(0);
      expect((await openDialog("Cure Wounds")).queryByRole("alert")).toBeNull();
    });

    it("heals by the dice typed with rolling off, at the level cast, and logs nothing", async () => {
      setRolling(false);
      const cure = spell("Cure Wounds", 1, { healingDice: "1d8", healingUpcast: "1d8" });
      const writes = renderCast(cure, { hitPoints: { current: 5, temporary: 0 } });
      const dialog = await openDialog("Cure Wounds");
      fireEvent.click(dialog.getByRole("radio", { name: "Level 2 slot, 2 left" }));
      expect(dialog.queryByRole("checkbox", { name: /^Roll/ })).toBeNull();
      fireEvent.click(dialog.getByRole("checkbox", { name: "Heal me" }));
      expect(castButton(dialog)).toHaveAttribute("aria-disabled", "true");
      fireEvent.change(dialog.getByRole("spinbutton", { name: "Healing dice result" }), {
        target: { value: "4" },
      });
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.hitPoints.current).toBe(9);
      expect(writes[0]?.spellSlots).toEqual([{ level: 2, total: 2, expended: 1 }]);
      expect(posted).toEqual([]);
    });

    it("leaves the hit points alone where the spell does not target the character", async () => {
      const cure = spell("Cure Wounds", 1, { healingDice: "1d8" });
      const writes = renderCast(cure, { hitPoints: { current: 5, temporary: 0 } });
      const dialog = await openDialog("Cure Wounds");
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.hitPoints.current).toBe(5);
    });

    it("offers no self target for a healing spell nothing records", async () => {
      renderCast(spell("Goodberry", 1, { healingDice: "1d4" }));
      const dialog = await openDialog("Goodberry");

      expect(dialog.queryByRole("checkbox", { name: "Heal me" })).toBeNull();
    });

    it("offers no cast on the character for a spell that records no ongoing effect", async () => {
      renderCast(spell("Fireball", 3));
      const dialog = await openDialog("Fireball");

      expect(dialog.queryByRole("checkbox", { name: /Cast on me/ })).toBeNull();
    });

    it("starts the ongoing effect in the one write that spends the slot and concentrates", async () => {
      const haste = spell("Haste", 3, { concentration: true });
      const writes = renderCast(haste);
      const dialog = await openDialog("Haste");
      fireEvent.click(dialog.getByRole("checkbox", { name: "Cast on me, applying its effect" }));
      fireEvent.click(castButton(dialog));

      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(/Haste running on you/),
      );
      expect(writes).toHaveLength(1);
      expect(writes[0]?.activeEffects).toEqual([
        { name: "Haste", spell: { name: "Haste", source: "XPHB" } },
      ]);
      expect(writes[0]?.concentration).toMatchObject({ spell: { name: "Haste" }, level: 3 });
      expect(writes[0]?.spellSlots).toEqual([{ level: 3, total: 1, expended: 1 }]);
    });

    it("concentrates on a concentration spell whose effect is applied, even once unticked", async () => {
      const writes = renderCast(spell("Haste", 3, { concentration: true }));
      const dialog = await openDialog("Haste");
      fireEvent.click(dialog.getByRole("checkbox", { name: "Concentrate" }));
      fireEvent.click(dialog.getByRole("checkbox", { name: "Cast on me, applying its effect" }));
      fireEvent.click(dialog.getByRole("checkbox", { name: "Concentrate" }));
      expect(dialog.getByRole("checkbox", { name: "Concentrate" })).toBeChecked();
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.concentration).toMatchObject({ spell: { name: "Haste" }, level: 3 });
      expect(writes[0]?.activeEffects).toHaveLength(1);
    });

    it("starts no effect until the spell is cast on the character", async () => {
      const writes = renderCast(spell("Haste", 3, { concentration: true }));
      const dialog = await openDialog("Haste");
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.activeEffects).toEqual([]);
    });

    describe("from an item", () => {
      const wand = {
        item: "Wand of Warding",
        entry: 0,
        level: 3,
        dc: 15,
        spend: { kind: "charges" as const, cost: 2, max: 7 },
      };
      const held = [{ name: "Wand of Warding", quantity: 1 }];
      const haste = (itemCasts: Resolved["itemCasts"]) =>
        spell("Haste", 3, { concentration: true, itemCasts });
      const itemOption = /Wand of Warding, level 3, DC 15, 2 charges \(7 of 7 left\)/;

      it("offers the item's cast first, at its level and DC, with the charges left", async () => {
        renderCast(haste([wand]), {}, derived, undefined, false, held);
        const dialog = await openDialog("Haste");

        const [first] = dialog.getAllByRole("radio");
        expect(first).toBeChecked();
        expect(dialog.getByRole("radio", { name: itemOption })).toBe(first);
        expect(dialog.getByRole("radio", { name: /Level 3 slot/ })).toBeInTheDocument();
      });

      it("spends the charges and no slot, starting the effect and giving the entry an id, in one write", async () => {
        const writes = renderCast(haste([wand]), {}, derived, undefined, false, held);
        const dialog = await openDialog("Haste");
        fireEvent.click(dialog.getByRole("checkbox", { name: "Cast on me, applying its effect" }));
        fireEvent.click(castButton(dialog));

        await waitFor(() =>
          expect(screen.getByRole("status")).toHaveTextContent(
            "Cast Haste from Wand of Warding at level 3, spending 2 charges, 5 left",
          ),
        );
        expect(writes).toHaveLength(1);
        expect(writes[0]?.activeEffects).toEqual([
          { name: "Haste", spell: { name: "Haste", source: "XPHB" } },
        ]);
        expect(writes[0]?.spellSlots).toEqual([]);
        const [written] = bothWrites[0]?.definition.inventory ?? [];
        const id = (written as { id?: string } | undefined)?.id;
        expect(id).toEqual(expect.any(String));
        expect(writes[0]?.itemCharges).toEqual([{ id, expended: 2 }]);
      });

      it("lists a level more for each extra charge, each spending its own", async () => {
        const writes = renderCast(
          haste([{ ...wand, id: "wand", spend: { ...wand.spend, cost: 1, extra: 1 } }]),
          {},
          derived,
          undefined,
          false,
          held,
        );
        const dialog = await openDialog("Haste");
        fireEvent.click(dialog.getByRole("radio", { name: /level 4, DC 15, 2 charges/ }));
        fireEvent.click(castButton(dialog));

        await waitFor(() => expect(writes).toHaveLength(1));
        expect(writes[0]?.itemCharges).toEqual([{ id: "wand", expended: 2 }]);
        expect(writes[0]?.concentration).toMatchObject({ level: 4 });
      });

      it("keeps the item's id where it has one, counting charges already spent", async () => {
        const writes = renderCast(
          haste([{ ...wand, id: "wand" }]),
          { itemCharges: [{ id: "wand", expended: 3 }] },
          derived,
          undefined,
          false,
          held,
        );
        const dialog = await openDialog("Haste");
        expect(
          dialog.getByRole("radio", { name: /2 charges \(4 of 7 left\)/ }),
        ).toBeInTheDocument();
        fireEvent.click(castButton(dialog));

        await waitFor(() => expect(writes).toHaveLength(1));
        expect(writes[0]?.itemCharges).toEqual([{ id: "wand", expended: 5 }]);
        expect(bothWrites).toHaveLength(0);
      });

      it("refuses a cast the item has too few charges for, and offers the slot instead", async () => {
        renderCast(
          haste([{ ...wand, id: "wand" }]),
          { itemCharges: [{ id: "wand", expended: 6 }] },
          derived,
          undefined,
          false,
          held,
        );
        const dialog = await openDialog("Haste");

        expect(dialog.getByRole("radio", { name: /1 of 7 left/ })).toBeDisabled();
        expect(dialog.getByRole("radio", { name: /Level 3 slot/ })).toBeChecked();
      });

      it("spends nothing for a free cast, and no slot with it", async () => {
        const writes = renderCast(
          haste([{ item: "Ring", entry: 0, level: 3, spend: { kind: "free" } }]),
          {},
          derived,
          undefined,
          false,
          held,
        );
        const dialog = await openDialog("Haste");
        expect(
          dialog.getByRole("radio", { name: /Ring, level 3, spending nothing/ }),
        ).toBeChecked();
        fireEvent.click(castButton(dialog));

        await waitFor(() => expect(writes).toHaveLength(1));
        expect(writes[0]?.spellSlots).toEqual([]);
        expect(writes[0]?.itemCharges).toEqual([]);
      });
    });

    it("asks which effect where the spell has several, and starts the one chosen", async () => {
      const writes = renderCast(spell("Protection from Energy", 3, { concentration: true }));
      const dialog = await openDialog("Protection from Energy");
      fireEvent.click(dialog.getByRole("checkbox", { name: "Cast on me, applying its effect" }));
      fireEvent.change(dialog.getByRole("combobox", { name: "Effect" }), {
        target: { value: "Protection from Energy (cold)" },
      });
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.activeEffects).toEqual([
        {
          name: "Protection from Energy (cold)",
          spell: { name: "Protection from Energy", source: "XPHB" },
        },
      ]);
    });

    it("grants a temporary hit point spell's rolled amount, keeping the higher of old and new", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0);
      const falseLife = spell("False Life", 1, { tempHpDice: "2d4+4", tempHpUpcast: "5" });
      const writes = renderCast(falseLife, { hitPoints: { current: 5, temporary: 20 } });
      const dialog = await openDialog("False Life");
      fireEvent.click(dialog.getByRole("checkbox", { name: "Give me the temporary hit points" }));
      fireEvent.click(castButton(dialog));

      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(/kept 20 temporary hit points over 6/),
      );
      expect(writes[0]?.hitPoints.temporary).toBe(20);
      expect(posted).toMatchObject([{ type: "temporary-hp", notation: "2d4+4" }]);
    });

    it("grants a flat temporary hit point amount, raised by the slot level, with no roll", async () => {
      const armor = spell("Armor of Agathys", 1, { tempHpDice: "5", tempHpUpcast: "5" });
      const writes = renderCast(armor);
      const dialog = await openDialog("Armor of Agathys");
      fireEvent.click(dialog.getByRole("radio", { name: "Level 3 slot, 1 left" }));
      fireEvent.click(dialog.getByRole("checkbox", { name: "Give me the temporary hit points" }));
      expect(dialog.queryByRole("checkbox", { name: "Roll temporary hit points" })).toBeNull();
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.hitPoints.temporary).toBe(15);
      expect(posted).toEqual([]);
    });

    it("leaves the temporary hit points alone until the spell is aimed at the character", async () => {
      const armor = spell("Armor of Agathys", 1, { tempHpDice: "5", tempHpUpcast: "5" });
      const writes = renderCast(armor, { hitPoints: { current: 5, temporary: 2 } });
      const dialog = await openDialog("Armor of Agathys");
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.hitPoints.temporary).toBe(2);
    });

    it("casts nothing where the amount to land cannot be rolled", async () => {
      const cure = spell("Cure Wounds", 1, { healingDice: "not dice" });
      const writes = renderCast(cure, { hitPoints: { current: 5, temporary: 0 } });
      const dialog = await openDialog("Cure Wounds");
      fireEvent.click(dialog.getByRole("checkbox", { name: "Heal me" }));
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(dialog.getByText(/could not be rolled/)).toBeTruthy());
      expect(writes).toEqual([]);
    });

    it("calls out a natural 20 on the attack as a critical hit", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.99);
      renderCast(fireBolt, {}, withCaster);
      const dialog = await openDialog("Fire Bolt");
      fireEvent.click(castButton(dialog));

      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(
          "Cast Fire Bolt; attack 26, critical hit, damage 40",
        ),
      );
      expect(posted.map((post) => post.type)).toEqual(["spell-attack", "spell-damage"]);
      expect(posted[1]).toMatchObject({ critical: true });
      expect(posted[1]?.dice).toHaveLength(4);
    });

    it("counts one set of the damage dice at its maximum on a critical where the table plays it", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.99);
      renderCast(fireBolt, {}, withCaster, undefined, false, [], { criticalHit: "maximum" });
      const dialog = await openDialog("Fire Bolt");
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(posted).toHaveLength(2));
      expect(posted[1]).toMatchObject({ critical: true });
      expect(posted[1]?.dice).toHaveLength(4);
      expect(posted[1]?.dice.map((die) => die.value)).toEqual([10, 10, 10, 10]);
    });

    describe("a spell of several beams", () => {
      const blast = spell("Eldritch Blast", 0, {
        attack: true,
        damageDice: "1d10",
        beamTiers: [{ level: 5, count: 2 }],
      });
      const agonizing = modifier("Agonizing Blast", {
        bonus: 3,
        spells: { spell: "Eldritch Blast" },
      });

      it("rolls each beam's damage on its own, numbered, with the bonus on each", async () => {
        vi.spyOn(Math, "random").mockReturnValue(0);
        renderCast(blast, {}, { ...withCaster, spellModifiers: [agonizing] });
        const dialog = await openDialog("Eldritch Blast");
        fireEvent.click(castButton(dialog));

        await waitFor(() => expect(posted).toHaveLength(3));
        expect(posted.slice(1)).toMatchObject([
          {
            type: "spell-damage",
            label: "Eldritch Blast damage, beam 1 (Agonizing Blast)",
            notation: "1d10+3",
            terms: [{ source: "Agonizing Blast", value: 3 }],
          },
          { label: "Eldritch Blast damage, beam 2 (Agonizing Blast)", notation: "1d10+3" },
        ]);
        await waitFor(() =>
          expect(screen.getByRole("status")).toHaveTextContent(
            "Cast Eldritch Blast; attack 7, beam 1 damage 4, beam 2 damage 4",
          ),
        );
      });

      it("adds a bonus taken to one damage roll to the first beam alone", async () => {
        renderCast(
          blast,
          {},
          {
            ...withCaster,
            spellModifiers: [
              modifier("Empowered Evocation", {
                bonus: 4,
                offer: "to one damage roll of the spell",
              }),
            ],
          },
        );
        const dialog = await openDialog("Eldritch Blast");
        fireEvent.click(dialog.getByRole("checkbox", { name: /Empowered Evocation/ }));
        fireEvent.click(castButton(dialog));

        await waitFor(() => expect(posted).toHaveLength(3));
        expect(posted.slice(1).map((post) => post.notation)).toEqual(["1d10+4", "1d10"]);
      });

      it("starts no second cast until every roll of the first is logged and announced", async () => {
        vi.spyOn(Math, "random").mockReturnValue(0);
        const release = holdRollLogs();
        renderCast(blast, {}, withCaster);
        fireEvent.click(castButton(await openDialog("Eldritch Blast")));

        const cast = screen.getByRole("button", { name: "Cast Eldritch Blast" });
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(cast).toHaveAttribute("aria-disabled", "true");
        fireEvent.click(cast);
        expect(screen.queryByRole("dialog")).toBeNull();
        release();

        await waitFor(() =>
          expect(screen.getByRole("status")).toHaveTextContent(
            "Cast Eldritch Blast; attack 7, beam 1 damage 1, beam 2 damage 1",
          ),
        );
        expect(posted.map((post) => post.label)).toEqual([
          "Eldritch Blast attack",
          "Eldritch Blast damage, beam 1",
          "Eldritch Blast damage, beam 2",
        ]);
        fireEvent.click(castButton(await openDialog("Eldritch Blast")));
        await waitFor(() => expect(posted).toHaveLength(6));
      });

      it("doubles the dice of every beam on a natural 20", async () => {
        vi.spyOn(Math, "random").mockReturnValue(0.99);
        renderCast(blast, {}, withCaster);
        const dialog = await openDialog("Eldritch Blast");
        fireEvent.click(castButton(dialog));

        await waitFor(() => expect(posted).toHaveLength(3));
        for (const beam of posted.slice(1)) {
          expect(beam).toMatchObject({ type: "spell-damage", critical: true });
          expect(beam.dice).toHaveLength(2);
        }
      });
    });

    it("leaves the damage dice undoubled when the attack is not a natural 20", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.5);
      renderCast(fireBolt, {}, withCaster);
      const dialog = await openDialog("Fire Bolt");
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(posted).toHaveLength(2));
      expect(posted[1]).toMatchObject({ type: "spell-damage", critical: false });
      expect(posted[1]?.dice).toHaveLength(2);
    });

    const twoCasters: CharacterDerived = {
      ...withCaster,
      spellcasting: [
        ...withCaster.spellcasting,
        {
          class: { name: "Cleric", source: "XPHB" },
          ability: "wis",
          saveDc: computed(8),
          attackBonus: computed(-1),
        },
      ],
    };

    it("rolls with the bonus of the class the spell came from, signed where negative", async () => {
      renderCast({ ...fireBolt, origin: { name: "Cleric", source: "XPHB" } }, {}, twoCasters);
      const dialog = await openDialog("Fire Bolt");
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(posted).toHaveLength(2));
      expect(posted[0]).toMatchObject({ type: "spell-attack", notation: "1d20-1" });
    });

    it("falls back to the first casting class where the spell names none", async () => {
      renderCast(fireBolt, {}, twoCasters);
      const dialog = await openDialog("Fire Bolt");
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(posted).toHaveLength(2));
      expect(posted[0]).toMatchObject({ notation: "1d20+6" });
    });

    it("announces a roll that fails to log as not logged", async () => {
      refuseRolls = true;
      vi.spyOn(Math, "random").mockReturnValue(0);
      renderCast(fireBolt, {}, withCaster);
      const dialog = await openDialog("Fire Bolt");
      fireEvent.click(castButton(dialog));

      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(
          "attack 7, not logged, damage 2, not logged",
        ),
      );
    });

    it("rolls no attack for a character with no spellcasting, damage alone where printed", async () => {
      renderCast(fireBolt, {}, { ...derived, spellcasting: [] });
      const dialog = await openDialog("Fire Bolt");
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(posted).toHaveLength(1));
      expect(posted[0]).toMatchObject({ type: "spell-damage" });
    });

    it("rolls nothing where the roll is switched off", async () => {
      renderCast(fireBolt, {}, withCaster);
      const dialog = await openDialog("Fire Bolt");
      fireEvent.click(dialog.getByRole("checkbox", { name: "Roll attack and damage" }));
      fireEvent.click(castButton(dialog));

      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Cast Fire Bolt"));
      expect(screen.getByRole("status")).not.toHaveTextContent("attack");
      expect(posted).toEqual([]);
    });

    it("offers no roll for a spell with neither an attack nor damage", async () => {
      renderCast(spell("Shield", 1), {}, withCaster);
      const dialog = await openDialog("Shield");

      expect(dialog.queryByRole("checkbox", { name: "Roll attack and damage" })).toBeNull();
    });
  });
});
