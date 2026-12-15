import type { CharacterSpells } from "@dnd/catalog";
import type { CharacterDerived, CharacterReferences } from "@dnd/character";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterStateKey } from "../../../hooks/characterKeys.ts";
import { characterRecord, derivedRecord, stateRecord } from "../../../test/records.ts";
import { stubFetch, stubFetchByUrl } from "../../../test/stubFetch.ts";
import { SpellsSection } from "./SpellsSection.tsx";

const SPELLS: CharacterSpells = {
  spells: [
    {
      resolved: true,
      name: "Hex",
      source: "XPHB",
      prepared: true,
      level: 1,
      school: "E",
      concentration: true,
      ritual: false,
      time: [
        { number: 1, unit: "bonus" },
        {
          number: 1,
          unit: "reaction",
          condition: "which you take when {@spell magic missile} hits",
        },
      ],
      range: { type: "point", distance: { type: "feet", amount: 90 } },
      components: { v: true, s: true, m: "the petrified eye of a newt" },
      duration: [{ type: "timed", duration: { type: "hour", amount: 1 }, concentration: true }],
      damageDice: "1d6",
      damageTypes: ["necrotic"],
      entries: ["Deal an extra {@damage 1d6} necrotic damage."],
    },
    {
      resolved: true,
      name: "Eldritch Blast",
      source: "XPHB",
      prepared: false,
      level: 0,
      school: "V",
      concentration: false,
      ritual: false,
      damageDice: "4d6",
      damageTypes: ["fire", "radiant"],
      entries: [],
    },
    {
      resolved: true,
      name: "Glimmer",
      prepared: false,
      level: 0,
      school: "V",
      concentration: false,
      ritual: true,
      entries: [],
    },
    { resolved: false, name: "Lost Spell", source: "PHB", prepared: false },
  ],
};

const computed = (value: number) => ({ computed: value, manual: null, terms: [] });

function renderSection(
  derived: CharacterDerived = derivedRecord(),
  spells: CharacterSpells = SPELLS,
  references?: CharacterReferences,
) {
  const fetchMock = stubFetchByUrl({
    "/api/characters/1/spells": spells,
    "/api/characters/1/state": stateRecord(),
    ...(references && { "/api/characters/1/references": references }),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SpellsSection character={characterRecord("1", "Vex")} derived={derived} />
    </QueryClientProvider>,
  );
  return fetchMock;
}

const card = (name: string) =>
  within(screen.getByRole("heading", { level: 3, name }).closest("section") as HTMLElement);

afterEach(() => {
  vi.unstubAllGlobals();
});

function lockNote(popover: HTMLElement) {
  expect(within(popover).getByRole("heading")).toHaveTextContent(/^Locked$/);
  return within(popover).getByRole("paragraph").textContent;
}

describe("SpellsSection", () => {
  it("shows each casting class's save DC, attack bonus and prepared count", async () => {
    renderSection();

    const warlock = card("Warlock · Charisma");
    expect(warlock.getByText("Spell Save DC").nextSibling).toHaveTextContent("13");
    expect(warlock.getByText("Spell Attack Bonus").nextSibling).toHaveTextContent("+5");
    expect(warlock.getByText("Spells Prepared").nextSibling).toHaveTextContent("2");
    await screen.findByText("Hex");
  });

  it("shows one set of numbers per class for a multiclassed caster", async () => {
    const [warlock] = derivedRecord().spellcasting;
    renderSection({
      ...derivedRecord(),
      spellcasting: [
        warlock as CharacterDerived["spellcasting"][number],
        {
          class: { name: "Wizard", source: "XPHB" },
          ability: "int",
          saveDc: computed(10),
          attackBonus: computed(2),
        },
      ],
    });

    expect(card("Wizard · Intelligence").getByText("Spell Save DC").nextSibling).toHaveTextContent(
      "10",
    );
    expect(card("Wizard · Intelligence").queryByText("Spells Prepared")).toBeNull();
    await screen.findByText("Hex");
  });

  it("says the character can't cast while wearing armor without proficiency, naming it", async () => {
    renderSection({ ...derivedRecord(), castingBlockedBy: ["Plate Armor", "Shield"] });

    expect(
      await screen.findByText(
        "Can't cast spells while wearing Plate Armor and Shield without proficiency.",
      ),
    ).toBeInTheDocument();
  });

  it("notes that a raging character can't cast or concentrate, and leaves the controls enabled", async () => {
    const raging = {
      ...stateRecord(),
      state: { ...stateRecord().state, activeEffects: [{ name: "Rage" }] },
    };
    stubFetchByUrl({
      "/api/characters/1/spells": SPELLS,
      "/api/characters/1/state": raging,
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <SpellsSection character={characterRecord("1", "Vex")} derived={derivedRecord()} />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText("Can't cast spells or concentrate while raging."),
    ).toBeInTheDocument();
    await screen.findByText("Hex");
    for (const control of screen.getAllByRole("button")) expect(control).toBeEnabled();
  });

  describe("in a form", () => {
    const WOLF = { name: "Wolf", source: "MM", hitPoints: { current: 11, maximum: 11 } };

    const DRUID = { name: "Druid", source: "PHB" };

    /** Vex in the form `held`; `druid` makes Vex a druid, whose spells 2014 Beast Spells covers. */
    function renderInForm(
      held: Record<string, unknown>,
      beastSpells: CharacterDerived["beastSpells"] = null,
      spells: CharacterSpells = SPELLS,
      { druid = false, houseRules = {} }: { druid?: boolean; houseRules?: object } = {},
    ) {
      const inForm = { ...stateRecord(), state: { ...stateRecord().state, ...held } };
      const fetchMock = stubFetchByUrl({
        "/api/characters/1/spells": spells,
        "/api/characters/1/state": inForm,
      });
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const base = characterRecord("1", "Vex");
      const character = {
        ...base,
        definition: {
          ...base.definition,
          houseRules,
          ...(druid && { levels: [{ class: DRUID }] }),
        },
      };
      const derived = druid ? derivedRecord(character.definition, DRUID) : derivedRecord();
      render(
        <QueryClientProvider client={client}>
          <SpellsSection character={character} derived={{ ...derived, beastSpells }} />
        </QueryClientProvider>,
      );
      return { client, inForm, fetchMock };
    }

    type Resolved = Extract<CharacterSpells["spells"][number], { resolved: true }>;
    const material = (name: string, m: NonNullable<Resolved["components"]>["m"]): Resolved => ({
      ...(SPELLS.spells[0] as Resolved),
      name,
      components: { v: true, s: true, m },
    });

    it("notes the form rules out casting while concentration continues", async () => {
      renderInForm({
        wildShape: WOLF,
        concentration: { spell: { name: "Faerie Fire", source: "PHB" }, level: 1 },
      });
      expect(
        await screen.findByText(
          "Can't cast spells as Wolf. Concentration on Faerie Fire continues.",
        ),
      ).toBeInTheDocument();
      cleanup();

      renderInForm({ polymorph: WOLF });
      expect(
        await screen.findByText(
          "Can't cast spells or speak while polymorphed into Wolf. Concentration continues.",
        ),
      ).toBeInTheDocument();
    });

    it("locks every spell's Cast with the reason, and keeps the numbers and list readable", async () => {
      renderInForm({ polymorph: WOLF });

      const locked = await screen.findByRole("button", {
        name: "Cast Hex, Can't cast spells while polymorphed",
      });
      expect(
        screen.getByRole("button", {
          name: "Cast Eldritch Blast, Can't cast spells while polymorphed",
        }),
      ).toBeVisible();
      expect(screen.queryByRole("button", { name: /^Cast \w+( \w+)?$/ })).toBeNull();
      fireEvent.focus(locked);
      expect(lockNote(await screen.findByRole("group", { name: "Cast Hex" }))).toBe(
        "Can't cast spells while polymorphed",
      );
      expect(card("Warlock · Charisma").getByText("Spell Save DC").nextSibling).toHaveTextContent(
        "13",
      );
      expect(card("Known Spells").getByText("Eldritch Blast")).toBeVisible();
    });

    it("restores casting once the form ends", async () => {
      const { client, inForm } = renderInForm({ wildShape: WOLF });
      await screen.findByRole("button", { name: "Cast Hex, Can't cast spells in beast form" });

      client.setQueryData(characterStateKey("1"), {
        ...inForm,
        state: { ...inForm.state, wildShape: null },
      });

      expect(await screen.findByRole("button", { name: "Cast Hex" })).toBeEnabled();
      expect(screen.queryByText(/Concentration continues/)).toBeNull();
    });
    describe("under Beast Spells", () => {
      it("notes the druid casts in the form", async () => {
        renderInForm({ wildShape: WOLF }, "classic");
        expect(
          await screen.findByText("Beast Spells allows casting as Wolf. Concentration continues."),
        ).toBeInTheDocument();
      });

      it("casts a permitted spell, spending a slot", async () => {
        const { fetchMock } = renderInForm({ wildShape: WOLF }, "one");
        const cast = await screen.findByRole("button", { name: "Cast Hex" });
        await waitFor(() => expect(cast).not.toHaveAttribute("aria-disabled"));
        fireEvent.click(cast);
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cast" }));

        await waitFor(() =>
          expect(fetchMock).toHaveBeenCalledWith(
            "/api/characters/1/state",
            expect.objectContaining({ method: "PUT" }),
          ),
        );
        const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
        expect(JSON.parse(String(put?.[1]?.body)).pactSlots).toMatchObject({ expended: 1 });
      });

      it("locks a 2014 spell with any material component, saying why", async () => {
        renderInForm({ wildShape: WOLF }, "classic", SPELLS, { druid: true });
        const locked = await screen.findByRole("button", {
          name: "Cast Hex, Beast Spells can't provide material components",
        });
        fireEvent.focus(locked);
        expect(lockNote(await screen.findByRole("group", { name: "Cast Hex" }))).toBe(
          "Beast Spells can't provide material components",
        );
        expect(screen.getByRole("button", { name: "Cast Eldritch Blast" })).toBeVisible();
      });

      it("locks a 2014 spell of a class other than the druid's", async () => {
        renderInForm({ wildShape: WOLF }, "classic");
        expect(
          await screen.findByRole("button", {
            name: "Cast Eldritch Blast, Beast Spells covers only druid spells",
          }),
        ).toBeVisible();
      });

      it("leaves a material component unlocked where the house rule waives it", async () => {
        renderInForm({ wildShape: WOLF }, "classic", SPELLS, {
          druid: true,
          houseRules: { waiveMaterialComponents: true },
        });
        expect(await screen.findByRole("button", { name: "Cast Hex" })).toBeVisible();
      });

      it("locks a 2024 spell whose material component has a cost or is consumed", async () => {
        const why =
          "Beast Spells can't provide a material component with a cost or one the spell consumes";
        renderInForm({ wildShape: WOLF }, "one", {
          spells: [
            ...SPELLS.spells,
            material("Identify", { text: "a pearl worth 100+ GP", cost: 10000 }),
            material("Goodberry", { text: "a sprig of mistletoe", consume: true }),
          ],
        });

        const identify = await screen.findByRole("button", { name: `Cast Identify, ${why}` });
        expect(screen.getByRole("button", { name: `Cast Goodberry, ${why}` })).toBeVisible();
        expect(screen.getByRole("button", { name: "Cast Hex" })).toBeVisible();
        fireEvent.focus(identify);
        expect(lockNote(await screen.findByRole("group", { name: "Cast Identify" }))).toBe(why);
      });

      it("still locks everything while polymorphed", async () => {
        renderInForm({ polymorph: WOLF, wildShape: WOLF }, "one");
        expect(
          await screen.findByRole("button", {
            name: "Cast Hex, Can't cast spells while polymorphed",
          }),
        ).toBeVisible();
      });
    });
  });

  it("shows no raging note while calm", async () => {
    renderSection();
    await screen.findByText("Hex");
    expect(screen.queryByText(/while raging/)).toBeNull();
  });

  it("shows a spell damage card only while an item adds to it", async () => {
    renderSection(derivedRecord());
    expect(screen.queryByText("Spell Damage Bonus")).toBeNull();
    cleanup();

    renderSection({ ...derivedRecord(), spellDamageBonus: computed(1) });
    expect(card("Spell Damage").getByText("Spell Damage Bonus").nextSibling).toHaveTextContent(
      "+1",
    );
    await screen.findByText("Hex");
  });

  it("shows each level's slot total, pact slots in the same row shape", async () => {
    renderSection({
      ...derivedRecord(),
      spellSlots: [
        { level: 1, total: computed(4) },
        { level: 2, total: { computed: 3, manual: 2, terms: [] } },
      ],
    });

    await screen.findByRole("heading", { level: 3, name: "Spell Slots" });
    const slots = card("Spell Slots");
    const row = (spoken: string) => slots.getByText(`${spoken} slots`).closest("li") as HTMLElement;
    expect(row("1st Level")).toHaveTextContent("1st Level slots4");
    expect(row("2nd Level")).toHaveTextContent("overridden from 3");
    expect(row("Pact Magic, 1st Level")).toHaveTextContent("Pact Magic, 1st Level slots1");
    expect(row("Pact Magic, 1st Level")).toHaveTextContent("Pact 1st");
    await screen.findByText("Hex");
  });

  it("lists every spell in one card under level subheadings, cantrips first", async () => {
    renderSection();

    await screen.findByText("Hex");
    const known = card("Known Spells");
    const headings = known.getAllByRole("heading", { level: 4 }).map((h) => h.textContent);
    expect(headings).toEqual(["Cantrips", "1st Level", "Not found"]);

    const hex = screen.getByText("Hex").closest("li") as HTMLElement;
    const school = within(hex).getByText("Enchantment");
    const prepared = within(hex).getByText("Prepared");
    expect(school.compareDocumentPosition(prepared)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(hex).toHaveTextContent("Concentration");
    expect(hex).not.toHaveTextContent("Ritual");
    expect(hex).not.toHaveTextContent("90 feet");
    expect(hex).toHaveTextContent("Deal an extra 1d6 necrotic damage.");
  });

  it("puts a spell's casting facts in its detail modal", async () => {
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "Hex" }));

    const modal = within(screen.getByRole("dialog", { name: "Hex" }));
    expect(modal.getByText(/Casting time:/).parentElement).toHaveTextContent(
      "Casting time: 1 bonus action or 1 reaction, which you take when magic missile hits.",
    );
    expect(modal.getByText(/Range:/).parentElement).toHaveTextContent("Range: 90 feet.");
    expect(modal.getByText(/Components:/).parentElement).toHaveTextContent(
      "Components: V, S, M (the petrified eye of a newt).",
    );
    expect(modal.getByText(/Duration:/).parentElement).toHaveTextContent("Duration: Up to 1 hour.");
  });

  it("tells a known spell from a prepared one and marks a homebrew spell", async () => {
    renderSection();

    const blast = (await screen.findByText("Eldritch Blast")).closest("li") as HTMLElement;
    expect(blast).toHaveTextContent("Known");
    expect(blast).not.toHaveTextContent("Homebrew");

    const glimmer = screen.getByText("Glimmer").closest("li") as HTMLElement;
    expect(glimmer).toHaveTextContent("Homebrew");
    expect(glimmer).toHaveTextContent("Ritual");
  });

  it("pairs a damage roll with its type only where the spell deals one", async () => {
    renderSection();

    const hex = (await screen.findByText("Hex")).closest("li") as HTMLElement;
    expect(hex).toHaveTextContent("1d6 necrotic");
    const blast = screen.getByText("Eldritch Blast").closest("li") as HTMLElement;
    expect(within(blast).getByText("4d6")).toBeInTheDocument();
    expect(within(blast).getByText("fire, radiant")).toBeInTheDocument();
  });

  it("renders a spell's text through the token renderer", async () => {
    renderSection();

    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Hex" }));
    const modal = screen.getByRole("dialog", { name: "Hex" });
    expect(modal).toHaveTextContent("Deal an extra 1d6 necrotic damage.");
    expect(modal).not.toHaveTextContent("{@damage");
  });

  it("shows a reference that resolves to nothing by its stored name, marked", async () => {
    renderSection();

    const row = (await screen.findByText("Lost Spell")).closest("li") as HTMLElement;
    expect(row).toHaveTextContent("Not found in the catalog");
    expect(
      within(row)
        .getAllByRole("button")
        .map((button) => button.ariaLabel),
    ).toEqual(["Remove Lost Spell"]);
  });

  it("names the row a renamed reference became, without showing it", async () => {
    renderSection(derivedRecord(), SPELLS, {
      unresolved: [
        {
          field: "spells[3].ref",
          kind: "spell",
          ref: { name: "Lost Spell", source: "PHB" },
          renamedTo: { name: "Found Spell", source: "XPHB" },
        },
      ],
    });

    const row = (await screen.findByText("Lost Spell")).closest("li") as HTMLElement;
    expect(await within(row).findByText("Renamed to Found Spell (XPHB)")).toBeInTheDocument();
    expect(row).not.toHaveTextContent("Not found in the catalog");
    expect(
      within(row)
        .getAllByRole("button")
        .map((button) => button.ariaLabel),
    ).toEqual(["Remove Lost Spell"]);
  });

  it("reads the rename off the spell's own field, not another entry of the same name", async () => {
    const lost = { resolved: false, name: "Lost Spell", source: "PHB", prepared: false } as const;
    renderSection(
      derivedRecord(),
      { spells: [lost, { ...lost, prepared: true }] },
      {
        unresolved: [
          {
            field: "spells[0].ref",
            kind: "spell",
            ref: { name: "Lost Spell", source: "PHB" },
            renamedTo: { name: "Found Spell", source: "XPHB" },
          },
          { field: "spells[1].ref", kind: "spell", ref: { name: "Lost Spell", source: "PHB" } },
        ],
      },
    );

    await screen.findByText("Renamed to Found Spell (XPHB)");
    const [known, prepared] = screen
      .getAllByText("Lost Spell")
      .map((name) => name.closest("li") as HTMLElement);
    expect(known).toHaveTextContent("Renamed to Found Spell (XPHB)");
    expect(prepared).toHaveTextContent("Not found in the catalog");
  });

  it("asks for no reference report where every spell resolves", async () => {
    const fetchMock = renderSection(derivedRecord(), { spells: SPELLS.spells.slice(0, -1) });

    await screen.findByText("Hex");
    expect(fetchMock.mock.calls.map(([url]) => String(url))).not.toContain(
      "/api/characters/1/references",
    );
  });

  const NON_CASTER = { ...derivedRecord(), spellcasting: [], spellSlots: [], pactSlots: null };

  it("shows no spell view for a character who does not cast and is granted nothing", async () => {
    renderSection(NON_CASTER, { spells: [] });

    expect(await screen.findByText("Vex doesn't cast spells.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
  });

  it("asks a non-casting Arcane Archer which cantrip its subclass grants", async () => {
    const fighter = { name: "Fighter", source: "PHB" };
    const archer = { name: "Arcane Archer", source: "XGE" };
    const base = characterRecord("1", "Vex");
    const record = {
      ...base,
      definition: {
        ...base.definition,
        levels: [{ class: fighter, subclass: archer }, { class: fighter }, { class: fighter }],
      },
    };
    const grants =
      "/api/spells/granted?grantor=subclass&name=Arcane+Archer&source=XGE&level=3&parentName=Fighter&parentSource=PHB";
    const blocks = ["Prestidigitation", "Druidcraft"];
    stubFetchByUrl({
      "/api/characters/1/spells": { spells: [] },
      "/api/characters/1/state": stateRecord(),
      [grants]: {
        spells: [],
        blocks,
        picks: { cantrips: 0, spells: 0, learned: 0, alternatives: true },
      },
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <SpellsSection character={record} derived={NON_CASTER} />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("button", { name: "Druidcraft" })).toBeInTheDocument();
    expect(screen.getByText("Vex doesn't cast spells.")).toBeInTheDocument();
  });

  it("lists what a non-caster's equipped items and subclass grant", async () => {
    const [hex] = SPELLS.spells;
    renderSection(NON_CASTER, {
      spells: [
        { ...hex, granted: true, fromItem: "Wand of Hexing" },
        { ...hex, name: "Darkness", granted: true, fromGrantor: "Way of Shadow" },
      ] as CharacterSpells["spells"],
    });

    expect(
      await screen.findByRole("heading", { level: 3, name: "Known Spells" }),
    ).toBeInTheDocument();
    expect(card("Known Spells").getByText("Hex")).toBeInTheDocument();
    expect(card("Known Spells").getByText("Darkness")).toBeInTheDocument();
    expect(screen.queryByText("Vex doesn't cast spells.")).toBeNull();
  });

  it("waits on a non-caster's grants, then reports a failed read", async () => {
    stubFetch(
      new Response(JSON.stringify({ error: "No character with that id" }), { status: 404 }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <SpellsSection character={characterRecord("1", "Vex")} derived={NON_CASTER} />
      </QueryClientProvider>,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Loading spells…");
    expect(await screen.findByRole("alert")).toHaveTextContent("No character with that id");
    expect(screen.queryByText("Vex doesn't cast spells.")).toBeNull();
  });

  it("says so when a caster has no spells yet", async () => {
    renderSection(derivedRecord(), { spells: [] });

    expect(await screen.findByText("Vex has no spells yet.")).toBeInTheDocument();
  });

  it("reports a failed read", async () => {
    stubFetch(
      new Response(JSON.stringify({ error: "No character with that id" }), { status: 404 }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <SpellsSection character={characterRecord("1", "Vex")} derived={derivedRecord()} />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("No character with that id");
  });
});
