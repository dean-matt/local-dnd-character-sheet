import type {
  CharacterDefinition,
  CharacterDerived,
  CharacterRecord,
  CharacterState,
  RollRecord,
} from "@dnd/character";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterRecord, derivedRecord, stateRecord } from "../../../../test/records.ts";
import { stubFetchByUrl } from "../../../../test/stubFetch.ts";
import { Actions } from "./Actions.tsx";

function renderActions(
  edition: "classic" | "one",
  derived: CharacterDerived = derivedRecord(),
  definition: Partial<CharacterDefinition> = {},
) {
  const base: CharacterRecord = characterRecord("1", "Vex");
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Actions
        character={{ ...base, definition: { ...base.definition, edition, ...definition } }}
        derived={derived}
      />
    </QueryClientProvider>,
  );
  return screen.getByRole("region", { name: "Actions" });
}

const names = (group: HTMLElement) =>
  within(group)
    .getAllByRole("button")
    .map((b) => b.textContent);

const WOLF = {
  type: "monster",
  name: "Wolf",
  source: "MM",
  edition: "classic",
  json: {
    name: "Wolf",
    source: "MM",
    size: ["M"],
    type: "beast",
    ac: [{ ac: 13, from: ["natural armor"] }],
    hp: { average: 11, formula: "2d8 + 2" },
    speed: { walk: 40 },
    str: 12,
    dex: 15,
    con: 12,
    int: 3,
    wis: 12,
    cha: 6,
    cr: "1/4",
    trait: [
      { name: "Keen Hearing and Smell", entries: ["Hears and smells keenly."] },
      { name: "Pack Tactics", entries: ["Hunts in a {@b pack}."] },
    ],
  },
};

afterEach(() => vi.unstubAllGlobals());

describe("Actions", () => {
  it("groups the standard actions by the kind of action they take", () => {
    stubFetchByUrl({});
    const card = renderActions("one");

    const groups = within(card)
      .getAllByRole("heading", { level: 4 })
      .map((h) => h.textContent);
    expect(groups).toEqual(["action", "bonus action", "reaction", "free"]);
    const action = within(card).getByRole("heading", { name: "action" }).nextElementSibling;
    expect(names(action as HTMLElement)).toContain("Dash");
    expect(names(action as HTMLElement)).toContain("Utilize");
    const reaction = within(card).getByRole("heading", { name: "reaction" }).nextElementSibling;
    expect(names(reaction as HTMLElement)).toEqual(["Opportunity Attack"]);
  });

  it("lists the actions of the character's edition", () => {
    stubFetchByUrl({});
    const classic = renderActions("classic");
    expect(within(classic).getByRole("button", { name: "Use an Object" })).toBeInTheDocument();
    expect(within(classic).queryByRole("button", { name: "Utilize" })).toBeNull();
  });

  it("opens an action's rules text from a button the keyboard reaches", async () => {
    const fetchMock = stubFetchByUrl({
      "/api/refs/resolve": {
        refs: [{ name: "Dash", source: "XPHB", entries: ["Gain extra Speed."] }],
      },
    });
    const card = renderActions("one");
    const dash = within(card).getByRole("button", { name: "Dash" });
    expect(dash.tagName).toBe("BUTTON");
    fireEvent.click(dash);

    expect(await screen.findByText("Gain extra Speed.")).toBeInTheDocument();
    expect(
      JSON.parse(String(fetchMock.mock.calls.find((call) => call[1]?.body)?.[1]?.body)).refs,
    ).toEqual([{ tag: "action", name: "Dash", source: "XPHB" }]);
  });

  it("says how many attacks the Attack action allows where a feature raises it", () => {
    stubFetchByUrl({});
    const turn = (attacks: number, pactAttacks: number | null) => ({
      ...derivedRecord(),
      turn: { ...derivedRecord().turn, attacks, pactAttacks },
    });
    const attack = (card: HTMLElement) =>
      within(card).getByRole("button", { name: "Attack" }).closest("li");

    expect(attack(renderActions("classic", turn(3, null)))).toHaveTextContent("Attack3 attacks");
    cleanup();
    expect(attack(renderActions("classic", turn(1, 2)))).toHaveTextContent(
      "2 attacks with the pact weapon",
    );
    cleanup();
    expect(attack(renderActions("classic"))).toHaveTextContent(/^Attack$/);
    cleanup();
    const conditional = {
      ...derivedRecord(),
      turn: {
        ...derivedRecord().turn,
        attacks: 2,
        conditionalAttacks: [
          { feature: "Distant Strike", attacks: 3, option: "against a third creature" },
        ],
      },
    };
    expect(attack(renderActions("classic", conditional))).toHaveTextContent(
      "2 attacks; 3 attacks against a third creature (Distant Strike)",
    );
  });

  it("lists each action a feature lets the character take as a bonus action, and why", async () => {
    const fetchMock = stubFetchByUrl({});
    const card = renderActions("classic", {
      ...derivedRecord(),
      turn: {
        ...derivedRecord().turn,
        bonusActions: [{ action: "Dash", features: ["Cunning Action", "Step of the Wind"] }],
      },
    });
    const bonus = within(card).getByRole("heading", { name: "bonus action" })
      .nextElementSibling as HTMLElement;
    expect(names(bonus)).toEqual(["Two-Weapon Fighting", "Dash"]);
    const dash = within(bonus).getByRole("button", { name: "Dash" });
    expect(dash.closest("li")).toHaveTextContent("via Cunning Action, Step of the Wind");

    fireEvent.click(dash);
    await waitFor(() =>
      expect(
        JSON.parse(String(fetchMock.mock.calls.find((call) => call[1]?.body)?.[1]?.body)).refs,
      ).toEqual([{ tag: "action", name: "Dash", source: "PHB" }]),
    );
  });

  it("lists a held feature under its action type with its rules text one click away", async () => {
    stubFetchByUrl({
      "/api/characters/1/features": {
        groups: [
          {
            origin: "class",
            name: "Fighter",
            features: [
              {
                resolved: true,
                name: "Second Wind",
                source: "XPHB",
                level: 1,
                entries: ["Regain hit points."],
              },
              {
                resolved: true,
                name: "Second Wind",
                source: "XPHB",
                level: 5,
                entries: ["Regain hit points."],
              },
              {
                resolved: true,
                name: "Fighting Style",
                source: "XPHB",
                level: 1,
                entries: ["Pick one."],
              },
              { resolved: false, name: "Action Surge", source: "XPHB" },
            ],
          },
        ],
      },
    });
    const card = renderActions("one");

    const bonus = (await within(card).findByRole("button", { name: "Second Wind" })).closest("ul");
    expect(names(bonus as HTMLElement)).toEqual(["Two-Weapon Fighting", "Second Wind"]);
    expect(within(card).queryByRole("button", { name: "Fighting Style" })).toBeNull();
    expect(within(card).queryByRole("button", { name: "Action Surge" })).toBeNull();

    const button = within(card).getByRole("button", { name: "Second Wind" });
    expect(button.tagName).toBe("BUTTON");
    fireEvent.click(button);
    expect(await screen.findByText("Regain hit points.")).toBeInTheDocument();
  });

  it("shows the save DC a held feature sets beside its name", async () => {
    stubFetchByUrl({
      "/api/characters/1/features": {
        groups: [
          {
            origin: "class",
            name: "Monk",
            features: [
              {
                resolved: true,
                name: "Stunning Strike",
                source: "PHB",
                level: 5,
                entries: ["Stun the target."],
              },
            ],
          },
        ],
      },
    });
    const derived = derivedRecord();
    const card = renderActions("classic", {
      ...derived,
      featureDcs: [
        {
          feature: { name: "Stunning Strike", source: "PHB" },
          label: "Ki",
          saveDc: { computed: 14, manual: null, terms: [] },
        },
      ],
    });

    const row = (await within(card).findByRole("button", { name: "Stunning Strike" })).closest(
      "li",
    );
    expect(row).toHaveTextContent("Ki DC");
    expect(within(row as HTMLElement).getByText("14")).toBeInTheDocument();
  });

  it("shows only DC when the save DC's label is the feature's own name", async () => {
    stubFetchByUrl({
      "/api/characters/1/features": {
        groups: [
          {
            origin: "class",
            name: "Monk",
            features: [
              {
                resolved: true,
                name: "Stunning Strike",
                source: "PHB",
                level: 5,
                entries: ["Stun the target."],
              },
            ],
          },
        ],
      },
    });
    const derived = derivedRecord();
    const card = renderActions("classic", {
      ...derived,
      featureDcs: [
        {
          feature: { name: "Stunning Strike", source: "PHB" },
          label: "Stunning Strike",
          saveDc: { computed: 14, manual: null, terms: [{ label: "Base", value: 14 }] },
        },
      ],
    });

    const row = (await within(card).findByRole("button", { name: "Stunning Strike" })).closest(
      "li",
    ) as HTMLElement;
    expect(row).toHaveTextContent(/^Stunning Strike\s*DC\s*14/);
    expect(row).not.toHaveTextContent("Stunning Strike DC");
    expect(within(row).getByRole("button", { name: /^Stunning Strike DC 14/ })).toBeInTheDocument();
  });

  describe("while a form holds the character", () => {
    const FEATURES = {
      groups: [
        {
          origin: "class",
          name: "Fighter",
          features: [
            { resolved: true, name: "Second Wind", source: "XPHB", level: 1, entries: [] },
          ],
        },
      ],
    };

    function renderHeld(
      edition: "classic" | "one",
      held: Partial<CharacterState>,
      beastSpells: CharacterDerived["beastSpells"] = null,
      monster: typeof WOLF = WOLF,
    ) {
      stubFetchByUrl({
        "/api/characters/1/state": {
          ...stateRecord(),
          state: { ...stateRecord().state, ...held },
        },
        "/api/catalog/monster/Wolf/MM": monster,
        "/api/characters/1/features": FEATURES,
      });
      return renderActions(edition, {
        ...derivedRecord(),
        turn: {
          ...derivedRecord().turn,
          attacks: 2,
          bonusActions: [{ action: "Dash", features: ["Cunning Action"] }],
        },
        beastSpells,
      });
    }

    const reason = async (card: HTMLElement, name: string) => {
      fireEvent.focus(
        await within(card).findByRole("button", { name: `Why ${name} is unavailable` }),
      );
      const popover = await screen.findByRole("group", { name });
      expect(within(popover).getByRole("heading")).toHaveTextContent(/^Locked$/);
      return within(popover).getByRole("paragraph").textContent;
    };

    it("locks what a Polymorph rules out with the reason, and leaves the rest available", async () => {
      const card = renderHeld("one", { polymorph: { name: "Wolf", source: "MM" } });

      expect(await reason(card, "Magic")).toBe("Can't cast spells while polymorphed");
      expect(await reason(card, "Utilize")).toBe("Can't use hands while polymorphed");
      expect(await reason(card, "Influence")).toBe("Can't speak while polymorphed");
      expect(await reason(card, "Second Wind")).toBe("Polymorph replaces Vex's features");
      // Cunning Action's Dash locks with the feature; the standard Dash stays available.
      expect(within(card).getAllByRole("button", { name: "Why Dash is unavailable" })).toHaveLength(
        1,
      );
      expect(within(card).queryByRole("button", { name: /^Use Second Wind/ })).toBeNull();
      expect(within(card).getByRole("button", { name: "Attack" }).closest("li")).toHaveTextContent(
        /^Attack$/,
      );
      for (const name of ["Attack", "Dodge", "Hide", "Opportunity Attack"]) {
        expect(
          within(card).queryByRole("button", { name: `Why ${name} is unavailable` }),
        ).toBeNull();
      }
    });

    it("keeps a 2014 Wild Shape's features and locks what needs hands", async () => {
      const card = renderHeld("classic", { wildShape: { name: "Wolf", source: "MM" } });

      expect(await reason(card, "Cast a Spell")).toBe("Can't cast spells in beast form");
      expect(await reason(card, "Use an Object")).toBe("Can't use hands in beast form");
      expect(await reason(card, "Two-Weapon Fighting")).toBe("Can't use hands in beast form");
      expect(within(card).getByRole("button", { name: "Attack" }).closest("li")).toHaveTextContent(
        "2 attacks",
      );
      for (const name of ["Second Wind", "Dash", "Hide"]) {
        expect(
          within(card).queryByRole("button", { name: `Why ${name} is unavailable` }),
        ).toBeNull();
      }
    });

    it("leaves Cast a Spell available to a 2014 Wild Shape with Beast Spells", async () => {
      const card = renderHeld("classic", { wildShape: { name: "Wolf", source: "MM" } }, "classic");

      expect(await reason(card, "Use an Object")).toBe("Can't use hands in beast form");
      expect(
        within(card).queryByRole("button", { name: "Why Cast a Spell is unavailable" }),
      ).toBeNull();
    });

    it("ends with the form's traits, each named, marked as the form's and beside its text", async () => {
      const card = renderHeld("one", { polymorph: { name: "Wolf", source: "MM" } });

      const heading = await within(card).findByRole("heading", { name: "Traits" });
      const list = heading.nextElementSibling as HTMLElement;
      expect(heading.parentElement).toBe(heading.parentElement?.parentElement?.lastElementChild);
      const terms = within(list).getAllByRole("term");
      expect(terms.map((term) => term.textContent)).toEqual([
        "Keen Hearing and Smell, from Wolf",
        "Pack Tactics, from Wolf",
      ]);
      expect(within(terms[1] as HTMLElement).getByTitle("From Wolf")).toBeInTheDocument();
      expect(within(list).getAllByRole("definition")[1]).toHaveTextContent("Hunts in a pack.");
    });

    it("shows no Traits heading for a form with no traits", async () => {
      const card = renderHeld("one", { polymorph: { name: "Wolf", source: "MM" } }, null, {
        ...WOLF,
        json: { ...WOLF.json, trait: [] },
      });

      expect(await reason(card, "Magic")).toBe("Can't cast spells while polymorphed");
      expect(within(card).queryByRole("heading", { name: "Traits" })).toBeNull();
    });

    it("locks nothing in the character's own form", async () => {
      const card = renderHeld("one", {});

      await within(card).findByRole("button", { name: "Second Wind" });
      expect(within(card).queryByRole("button", { name: /is unavailable$/ })).toBeNull();
    });
  });

  describe("Use", () => {
    const SECOND_WIND = {
      resolved: true,
      name: "Second Wind",
      source: "XPHB",
      level: 1,
      entries: [],
    };
    const FIGHTER = { name: "Fighter", source: "XPHB" };

    function renderUse(
      feature: object,
      {
        expended = 0,
        maximum = 2,
        restores = [],
        hitPoints = { current: null, temporary: 0 },
        turn = derivedRecord().turn,
        poolKey = "second_wind",
        slots = [],
        wildShape = null,
        form = null,
        edition = "one",
        failWrites = false,
        known = [],
      }: {
        expended?: number;
        maximum?: number;
        restores?: CharacterDerived["featureRestores"];
        hitPoints?: CharacterState["hitPoints"];
        turn?: CharacterDerived["turn"];
        poolKey?: string;
        slots?: CharacterState["spellSlots"];
        wildShape?: CharacterDerived["wildShape"];
        form?: CharacterState["wildShape"];
        edition?: "classic" | "one";
        failWrites?: boolean;
        known?: { name: string; source: string }[];
      } = {},
    ) {
      let stored = stateRecord();
      stored = {
        ...stored,
        state: {
          ...stored.state,
          hitPoints,
          spellSlots: slots,
          classResources: [{ class: FIGHTER, key: poolKey, maximum, expended }],
          wildShape: form,
        },
      };
      const writes: CharacterState[] = [];
      const rolls: RollRecord[] = [];
      const read = (url: string) => {
        if (url.includes("/beasts?")) return { items: BEASTS };
        if (url.endsWith("/catalog/monster/Wolf/MM")) return WOLF;
        if (!url.endsWith("/features")) return stored;
        return {
          groups: [{ origin: "class", name: "Fighter", class: FIGHTER, features: [feature] }],
        };
      };
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          if (init?.method === "POST") {
            const roll = JSON.parse(String(init.body));
            rolls.push(roll);
            return Response.json({
              ...roll,
              id: rolls.length,
              characterId: "1",
              characterName: "Vex",
              rolledAt: "2024-01-01T00:00:00.000Z",
            });
          }
          if (init?.method === "PUT" && failWrites) {
            return Response.json({ error: "disk full" }, { status: 500 });
          }
          if (init?.method === "PUT") {
            const written = JSON.parse(String(init.body));
            writes.push(written);
            stored = { ...stored, state: written };
            return Response.json(stored);
          }
          return Response.json(read(String(input)));
        }),
      );
      const derived: CharacterDerived = {
        ...derivedRecord(),
        hitPointMaximum: { computed: 40, manual: null, terms: [] },
        featureRestores: restores,
        spellSlots: slots.map(({ level, total }) => ({
          level,
          total: { computed: total, manual: null, terms: [] },
        })),
        turn,
        wildShape,
        classResources: [
          {
            class: FIGHTER,
            key: poolKey,
            maximum: { computed: maximum, manual: null, terms: [] },
          },
        ],
      };
      const card = renderActions(edition, derived, { knownForms: known });
      return { card, writes, rolls };
    }

    const WILD_SHAPE = {
      ...SECOND_WIND,
      name: "Wild Shape",
      source: "PHB",
      uses: { key: "feature|Druid|PHB|Wild Shape", count: 2, reset: "short" },
    };
    const BEASTS = [
      { name: "Cat", source: "MM", cr: "0", hp: 2 },
      { name: "Wolf", source: "MM", cr: "1/4", hp: 11 },
    ];
    const LIMITS = { maxCr: 0.25, swim: false, fly: false };

    it("offers the beasts within Wild Shape's limits, and takes the pick with the use in one write", async () => {
      const fetches = () => vi.mocked(fetch).mock.calls.map(([input]) => String(input));
      const { card, writes } = renderUse(WILD_SHAPE, { wildShape: LIMITS, edition: "classic" });
      fireEvent.click(await within(card).findByRole("button", { name: "Use Wild Shape" }));

      const dialog = await screen.findByRole("dialog");
      expect(dialog).toHaveTextContent("CR 1/4 or lower, no swimming or flying speed");
      fireEvent.click(await within(dialog).findByRole("combobox", { name: "Beast" }));
      expect(fetches()).toContainEqual(
        expect.stringContaining("/beasts?edition=classic&maxCr=0.25&swim=false&fly=false"),
      );
      fireEvent.click(within(dialog).getByRole("option", { name: /^Wolf/ }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Transform" }));

      const row = (await within(card).findByText("As Wolf")).closest("li");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(writes).toHaveLength(1);
      expect(writes[0]?.wildShape).toEqual({
        name: "Wolf",
        source: "MM",
        hitPoints: { current: 11, maximum: 11 },
      });
      expect(writes[0]?.featureUses).toEqual([
        { key: "feature|Druid|PHB|Wild Shape", expended: 1 },
      ]);
      expect(writes[0]?.turn.action).toBe(true);
      expect(row).toHaveTextContent("Wild Shape used to become Wolf: 1 of 2 left. Action spent.");
    });

    it("shapes a 2024 druid into a known form, granting temporary hit points and keeping their own", async () => {
      const { card, writes } = renderUse(
        { ...WILD_SHAPE, source: "XPHB", uses: { ...WILD_SHAPE.uses, reset: "long" } },
        {
          wildShape: { maxCr: 0.25, swim: true, fly: false, known: 4, temporary: 6 },
          hitPoints: { current: 17, temporary: 2 },
          known: [{ name: "Wolf", source: "MM" }],
        },
      );
      fireEvent.click(await within(card).findByRole("button", { name: "Use Wild Shape" }));

      const dialog = await screen.findByRole("dialog");
      fireEvent.click(await within(dialog).findByRole("combobox", { name: "Beast" }));
      expect(within(dialog).queryByRole("option", { name: /^Cat/ })).toBeNull();
      fireEvent.click(within(dialog).getByRole("option", { name: /^Wolf/ }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Transform" }));

      const row = (await within(card).findByText("As Wolf")).closest("li");
      expect(writes).toHaveLength(1);
      expect(writes[0]?.wildShape).toEqual({ name: "Wolf", source: "MM" });
      expect(writes[0]?.hitPoints).toEqual({ current: 17, temporary: 6 });
      expect(row).toHaveTextContent("Wild Shape used to become Wolf: 1 of 2 left.");
      expect(row).toHaveTextContent("Wild Shape: gained 6 temporary hit points.");
    });

    it("keeps the temporary hit points a 2024 druid already holds when they are more", async () => {
      const { card, writes } = renderUse(
        { ...WILD_SHAPE, source: "XPHB" },
        {
          wildShape: { maxCr: 0.25, swim: true, fly: false, known: 4, temporary: 6 },
          hitPoints: { current: 17, temporary: 9 },
          known: [{ name: "Wolf", source: "MM" }],
        },
      );
      fireEvent.click(await within(card).findByRole("button", { name: "Use Wild Shape" }));
      const dialog = await screen.findByRole("dialog");
      fireEvent.click(await within(dialog).findByRole("combobox", { name: "Beast" }));
      fireEvent.click(within(dialog).getByRole("option", { name: /^Wolf/ }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Transform" }));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.hitPoints.temporary).toBe(9);
    });

    it("reverts to the character's own form in one write, and drops the form's traits", async () => {
      const { card, writes } = renderUse(WILD_SHAPE, {
        wildShape: LIMITS,
        form: { name: "Wolf", source: "MM" },
      });
      expect(await within(card).findByRole("heading", { name: "Traits" })).toBeInTheDocument();
      fireEvent.click(await within(card).findByRole("button", { name: "Revert from Wolf" }));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.wildShape).toBeNull();
      expect(writes[0]?.featureUses).toEqual([]);
      await waitFor(() =>
        expect(within(card).queryByRole("button", { name: "Revert from Wolf" })).toBeNull(),
      );
      expect(within(card).queryByRole("heading", { name: "Traits" })).toBeNull();
      expect(within(card).queryByText("Pack Tactics")).toBeNull();
    });

    it("shows a failed Transform once, in the dialog", async () => {
      const { card } = renderUse(WILD_SHAPE, { wildShape: LIMITS, failWrites: true });
      fireEvent.click(await within(card).findByRole("button", { name: "Use Wild Shape" }));
      const dialog = await screen.findByRole("dialog");
      fireEvent.click(await within(dialog).findByRole("combobox", { name: "Beast" }));
      fireEvent.click(within(dialog).getByRole("option", { name: /^Wolf/ }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Transform" }));

      const alert = await within(dialog).findByRole("alert");
      expect(alert).toHaveTextContent("Wild Shape was not used: disk full");
      expect(screen.getAllByRole("alert", { hidden: true })).toEqual([alert]);
    });

    it("spends the pool and the action type in one write, and announces it", async () => {
      const { card, writes } = renderUse(SECOND_WIND);
      const row = (await within(card).findByRole("button", { name: "Use Second Wind" })).closest(
        "li",
      ) as HTMLElement;
      expect(row).toHaveTextContent("2 / 2 Long rest");

      fireEvent.click(within(row).getByRole("button", { name: "Use Second Wind" }));

      await waitFor(() => expect(row).toHaveTextContent("1 / 2 Long rest"));
      expect(writes).toHaveLength(1);
      expect(writes[0]?.classResources[0]?.expended).toBe(1);
      expect(writes[0]?.turn.bonusAction).toBe(true);
      expect(within(row).getByRole("status")).toHaveTextContent(
        "Second Wind used: 1 of 2 left. Bonus action spent.",
      );
    });

    it("spends a chosen amount of a cost that varies, listed as a free action", async () => {
      const twinned = {
        resolved: true,
        name: "Twinned Spell",
        source: "PHB",
        level: 3,
        entries: [],
      };
      const { card, writes } = renderUse(twinned, { poolKey: "sorcery_points", maximum: 5 });
      const row = (await within(card).findByRole("button", { name: "Use Twinned Spell" })).closest(
        "li",
      ) as HTMLElement;
      expect(row).toHaveTextContent("5 / 5");

      fireEvent.change(within(row).getByLabelText("Amount to spend on Twinned Spell"), {
        target: { value: "3" },
      });
      fireEvent.click(within(row).getByRole("button", { name: "Use Twinned Spell" }));

      await waitFor(() => expect(row).toHaveTextContent("2 / 5"));
      expect(writes[0]?.classResources[0]?.expended).toBe(3);
      expect(writes[0]?.turn.bonusAction).toBe(false);
      expect(within(row).getByRole("status")).toHaveTextContent("Twinned Spell used: 2 of 5 left.");
    });

    it("adds an action to the turn in the spend's one write where the feature does", async () => {
      const surge = { name: "Action Surge", source: "XPHB" };
      const { card, writes } = renderUse(
        {
          ...SECOND_WIND,
          ...surge,
          uses: { key: "feature|Fighter|XPHB|Action Surge", count: 1, reset: "short" },
        },
        { turn: { ...derivedRecord().turn, addsAction: [surge] } },
      );
      const use = await within(card).findByRole("button", { name: "Use Action Surge" });
      fireEvent.click(use);

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.turn.addedActions).toEqual([false]);
      expect(writes[0]?.featureUses).toEqual([
        { key: "feature|Fighter|XPHB|Action Surge", expended: 1 },
      ]);
      expect(within(use.closest("li") as HTMLElement).getByRole("status")).toHaveTextContent(
        "Action Surge used: 0 of 1 left. Action added to the turn.",
      );
    });

    it("refuses a second added action in one turn while uses remain", async () => {
      const surge = { name: "Action Surge", source: "XPHB" };
      const { card, writes } = renderUse(
        {
          ...SECOND_WIND,
          ...surge,
          uses: { key: "feature|Fighter|XPHB|Action Surge", count: 2, reset: "short" },
        },
        { turn: { ...derivedRecord().turn, addsAction: [surge] } },
      );
      const use = await within(card).findByRole("button", { name: "Use Action Surge" });
      fireEvent.click(use);
      await waitFor(() => expect(use).toHaveAttribute("aria-disabled", "true"));
      expect(use).toHaveAttribute("title", "Action Surge already used this turn");
      fireEvent.click(use);
      expect(writes).toHaveLength(1);
      expect(writes[0]?.turn.addedActions).toEqual([false]);
    });

    it("refuses a use at 0 left", async () => {
      const { card, writes } = renderUse(SECOND_WIND, { expended: 2 });
      const use = await within(card).findByRole("button", { name: "Use Second Wind" });
      expect(use).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(use);
      expect(writes).toHaveLength(0);
    });

    it("spends a feature's own limited uses where no pool backs it", async () => {
      const { card, writes } = renderUse({
        ...SECOND_WIND,
        source: "PHB",
        uses: { key: "feature|Fighter|PHB|Second Wind", count: 1, reset: "short" },
      });
      const use = await within(card).findByRole("button", { name: "Use Second Wind" });
      expect(use.closest("li")).toHaveTextContent("1 / 1 Short rest");
      fireEvent.click(use);
      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.featureUses).toEqual([
        { key: "feature|Fighter|PHB|Second Wind", expended: 1 },
      ]);
      expect(writes[0]?.turn.bonusAction).toBe(true);
    });

    const restore = (
      name: string,
      source: string,
      rest: Partial<CharacterDerived["featureRestores"][number]>,
    ): CharacterDerived["featureRestores"][number] => ({
      feature: { name, source },
      kind: "heal",
      dice: null,
      bonus: 1,
      others: false,
      ...rest,
    });

    it("heals by the roll in the spend's one write, then logs the roll under the feature", async () => {
      const { card, writes, rolls } = renderUse(SECOND_WIND, {
        hitPoints: { current: 10, temporary: 0 },
        restores: [restore("Second Wind", "XPHB", { dice: "1d10", bonus: 5 })],
      });
      fireEvent.click(await within(card).findByRole("button", { name: "Use Second Wind" }));

      await waitFor(() => expect(rolls).toHaveLength(1));
      expect(writes).toHaveLength(1);
      expect(rolls[0]).toMatchObject({ type: "healing", label: "Second Wind", notation: "1d10+5" });
      const healed = rolls[0]?.total ?? 0;
      expect(healed).toBeGreaterThanOrEqual(6);
      expect(writes[0]?.hitPoints.current).toBe(10 + healed);
      expect(writes[0]?.classResources[0]?.expended).toBe(1);
      expect(writes[0]?.turn.bonusAction).toBe(true);
      const row = within(card).getByRole("button", { name: "Use Second Wind" }).closest("li");
      expect(within(row as HTMLElement).getByRole("status")).toHaveTextContent(
        `Second Wind: regained ${healed} hit points.`,
      );
    });

    it("applies a feature that waits on an event in one write, spending nothing", async () => {
      const blessing = { ...SECOND_WIND, name: "Dark One's Blessing", source: "PHB" };
      const { card, writes, rolls } = renderUse(blessing, {
        hitPoints: { current: 10, temporary: 3 },
        restores: [
          restore("Dark One's Blessing", "PHB", { kind: "tempHp", bonus: 7, on: "zeroHp" }),
        ],
      });
      expect(within(card).queryByRole("button", { name: "Use Dark One's Blessing" })).toBeNull();
      const apply = await within(card).findByRole("button", { name: "Apply Dark One's Blessing" });
      fireEvent.click(apply);

      await waitFor(() => expect(rolls).toHaveLength(1));
      expect(writes).toHaveLength(1);
      expect(writes[0]?.hitPoints).toEqual({ current: 10, temporary: 7 });
      expect(writes[0]?.classResources[0]?.expended).toBe(0);
      expect(rolls[0]).toMatchObject({ type: "temporary-hp", label: "Dark One's Blessing" });
      expect(within(apply.closest("li") as HTMLElement).getByRole("status")).toHaveTextContent(
        "Dark One's Blessing: gained 7 temporary hit points.",
      );
    });

    it("applies Grim Harvest at the spell's level and school, spending no slot, up to the maximum", async () => {
      const harvest = { ...SECOND_WIND, name: "Grim Harvest", source: "PHB" };
      const { card, writes, rolls } = renderUse(harvest, {
        hitPoints: { current: 30, temporary: 0 },
        restores: [
          restore("Grim Harvest", "PHB", {
            bonus: 2,
            on: "spellKill",
            per: { unit: "spellLevel", most: null, necromancy: 3 },
          }),
        ],
      });
      const level = await within(card).findByRole("combobox", {
        name: "Level of the spell for Grim Harvest",
      });
      expect(
        within(level)
          .getAllByRole("option")
          .map((option) => option.textContent),
      ).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((each) => `Level ${each}`));
      fireEvent.change(level, { target: { value: "3" } });
      fireEvent.click(within(card).getByRole("checkbox", { name: "Necromancy spell" }));
      const apply = within(card).getByRole("button", { name: "Apply Grim Harvest" });
      expect(apply).toHaveAttribute("aria-disabled", "false");
      fireEvent.click(apply);

      await waitFor(() => expect(rolls).toHaveLength(1));
      expect(writes).toHaveLength(1);
      expect(writes[0]?.hitPoints.current).toBe(39);
      expect(writes[0]?.spellSlots).toEqual([]);
      expect(rolls[0]).toMatchObject({ type: "healing", label: "Grim Harvest", total: 9 });
      expect(within(apply.closest("li") as HTMLElement).getByRole("status")).toHaveTextContent(
        "Grim Harvest: regained 9 hit points from a level 3 Necromancy spell.",
      );

      fireEvent.change(level, { target: { value: "9" } });
      fireEvent.click(apply);
      await waitFor(() => expect(writes).toHaveLength(2));
      expect(writes[1]?.hitPoints.current, "at the maximum").toBeNull();
    });

    it("shows a heal on another creature without healing the character", async () => {
      const spark = { ...SECOND_WIND, name: "Divine Spark" };
      const { card, writes, rolls } = renderUse(spark, {
        hitPoints: { current: 10, temporary: 0 },
        restores: [restore("Divine Spark", "XPHB", { dice: "1d8", bonus: 3, others: true })],
      });
      const use = await within(card).findByRole("button", { name: "Use Divine Spark" });
      fireEvent.click(use);

      await waitFor(() => expect(rolls).toHaveLength(1));
      expect(writes[0]?.hitPoints).toEqual({ current: 10, temporary: 0 });
      expect(within(use.closest("li") as HTMLElement).getByRole("status")).toHaveTextContent(
        `Divine Spark: ${rolls[0]?.total} hit points to restore to another creature.`,
      );
    });

    it("shows temporary hit points for another creature without granting them", async () => {
      const mantle = { ...SECOND_WIND, name: "Mantle of Inspiration", source: "XGE" };
      const gives = [
        restore("Mantle of Inspiration", "XGE", { kind: "tempHp", bonus: 8, others: true }),
      ];
      const { card, writes, rolls } = renderUse(mantle, {
        hitPoints: { current: 10, temporary: 0 },
        restores: gives,
      });
      const use = await within(card).findByRole("button", { name: "Use Mantle of Inspiration" });
      fireEvent.click(use);

      await waitFor(() => expect(rolls).toHaveLength(1));
      expect(writes[0]?.hitPoints).toEqual({ current: 10, temporary: 0 });
      expect(rolls[0]).toMatchObject({ type: "temporary-hp", label: "Mantle of Inspiration" });
      expect(within(use.closest("li") as HTMLElement).getByRole("status")).toHaveTextContent(
        "Mantle of Inspiration: 8 temporary hit points to give another creature.",
      );
    });

    it("expends the slot level the player picks and heals 1d8 for each of its levels", async () => {
      const wildShape = { ...SECOND_WIND, name: "Combat Wild Shape", source: "PHB" };
      const { card, writes, rolls } = renderUse(wildShape, {
        hitPoints: { current: 10, temporary: 0 },
        slots: [
          { level: 1, total: 2, expended: 0 },
          { level: 3, total: 1, expended: 0 },
          { level: 4, total: 1, expended: 1 },
        ],
        restores: [
          restore("Combat Wild Shape", "PHB", {
            dice: "1d8",
            bonus: 0,
            per: { unit: "slotLevel", most: null },
          }),
        ],
      });
      const pick = await within(card).findByRole("combobox", {
        name: "Spell slot level to expend for Combat Wild Shape",
      });
      expect(
        within(pick)
          .getAllByRole("option")
          .map((option) => option.textContent),
      ).toEqual(["Level 1", "Level 3"]);
      fireEvent.change(pick, { target: { value: "3" } });
      fireEvent.click(within(card).getByRole("button", { name: "Use Combat Wild Shape" }));

      await waitFor(() => expect(rolls).toHaveLength(1));
      expect(rolls[0]).toMatchObject({ type: "healing", notation: "3d8" });
      expect(writes[0]?.spellSlots).toEqual([
        { level: 1, total: 2, expended: 0 },
        { level: 3, total: 1, expended: 1 },
        { level: 4, total: 1, expended: 1 },
      ]);
      expect(writes[0]?.hitPoints.current).toBe(10 + (rolls[0]?.total ?? 0));
      expect(writes[0]?.turn.bonusAction).toBe(true);
    });

    it("refuses Combat Wild Shape with no slot left", async () => {
      const wildShape = { ...SECOND_WIND, name: "Combat Wild Shape", source: "PHB" };
      const { card } = renderUse(wildShape, {
        slots: [{ level: 1, total: 2, expended: 2 }],
        restores: [
          restore("Combat Wild Shape", "PHB", {
            dice: "1d8",
            bonus: 0,
            per: { unit: "slotLevel", most: null },
          }),
        ],
      });
      expect(
        await within(card).findByRole("button", { name: "Use Combat Wild Shape" }),
      ).toHaveAttribute("aria-disabled", "true");
    });

    it("grants temporary hit points", async () => {
      const tireless = { ...SECOND_WIND, name: "Tireless" };
      const gives = [restore("Tireless", "XPHB", { kind: "tempHp", bonus: 7 })];
      const low = renderUse(tireless, {
        hitPoints: { current: 10, temporary: 3 },
        restores: gives,
      });
      fireEvent.click(await within(low.card).findByRole("button", { name: "Use Tireless" }));
      await waitFor(() => expect(low.rolls).toHaveLength(1));
      expect(low.writes[0]?.hitPoints).toEqual({ current: 10, temporary: 7 });
      expect(low.rolls[0]).toMatchObject({ type: "temporary-hp", notation: "7", total: 7 });
    });

    it("keeps temporary hit points higher than a feature grants", async () => {
      const tireless = { ...SECOND_WIND, name: "Tireless" };
      const gives = [restore("Tireless", "XPHB", { kind: "tempHp", bonus: 7 })];
      const { card, writes } = renderUse(tireless, {
        hitPoints: { current: 10, temporary: 9 },
        restores: gives,
      });
      fireEvent.click(await within(card).findByRole("button", { name: "Use Tireless" }));
      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.hitPoints).toEqual({ current: 10, temporary: 9 });
    });
  });

  describe("Convert", () => {
    const SORCERER = { name: "Sorcerer", source: "PHB" };
    const FONT = { resolved: true, name: "Font of Magic", source: "PHB", level: 2, entries: [] };
    const total = (computed: number) => ({ computed, manual: null, terms: [] });

    function renderConvert(points: number, slots: CharacterState["spellSlots"]) {
      let stored = stateRecord();
      stored = {
        ...stored,
        state: {
          ...stored.state,
          spellSlots: slots,
          classResources: [
            { class: SORCERER, key: "sorcery_points", maximum: 3, expended: 3 - points },
          ],
        },
      };
      const writes: CharacterState[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          if (init?.method === "PUT") {
            const written = JSON.parse(String(init.body));
            writes.push(written);
            stored = { ...stored, state: written };
            return Response.json(stored);
          }
          if (String(input).endsWith("/features")) {
            return Response.json({
              groups: [{ origin: "class", name: "Sorcerer", class: SORCERER, features: [FONT] }],
            });
          }
          return Response.json(stored);
        }),
      );
      const derived: CharacterDerived = {
        ...derivedRecord(),
        spellSlots: [
          { level: 1, total: total(4) },
          { level: 2, total: total(2) },
        ],
        classResources: [{ class: SORCERER, key: "sorcery_points", maximum: total(3) }],
        featureConversions: [
          {
            feature: { name: "Font of Magic", source: "PHB" },
            class: SORCERER,
            pool: "sorcery_points",
            costs: [2, 3, 5, 6, 7],
            refund: true,
          },
        ],
      };
      return { card: renderActions("classic", derived), writes };
    }

    it("refills a slot from the points, with the bonus action, in one write", async () => {
      const { card, writes } = renderConvert(2, [{ level: 1, total: 4, expended: 1 }]);
      fireEvent.click(
        await within(card).findByRole("button", { name: "Convert with Font of Magic" }),
      );
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByRole("radio", { name: /Regain a level 2 slot/ })).toBeDisabled();
      expect(dialog).toHaveTextContent(
        "Regain a level 2 slot for 3 sorcery points (Sorcery points: 2 left, 3 needed.)",
      );
      fireEvent.click(within(dialog).getByRole("radio", { name: /Regain a level 1 slot/ }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Convert" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(writes).toHaveLength(1);
      expect(writes[0]?.spellSlots).toEqual([{ level: 1, total: 4, expended: 0 }]);
      expect(writes[0]?.classResources[0]?.expended).toBe(3);
      expect(writes[0]?.turn.bonusAction).toBe(true);
      expect(within(card).getByRole("status")).toHaveTextContent(
        "Font of Magic used to regain a level 1 slot for 2 sorcery points. Bonus action spent.",
      );
    });

    it("expends a slot for points, gaining no more than the pool spent", async () => {
      const { card, writes } = renderConvert(2, []);
      fireEvent.click(
        await within(card).findByRole("button", { name: "Convert with Font of Magic" }),
      );
      const dialog = await screen.findByRole("dialog");
      fireEvent.click(
        within(dialog).getByRole("radio", { name: "Expend a level 2 slot for 1 sorcery point" }),
      );
      fireEvent.click(within(dialog).getByRole("button", { name: "Convert" }));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.spellSlots).toEqual([{ level: 2, total: 2, expended: 1 }]);
      expect(writes[0]?.classResources[0]?.expended).toBe(0);
    });

    it("spends a feature's own use once with the trade, in one write", async () => {
      const CLERIC = { name: "Cleric", source: "PHB" };
      const HARNESS = "Channel Divinity: Harness Divine Power";
      const key = `feature|Cleric|PHB|${HARNESS}`;
      let stored = stateRecord();
      stored = {
        ...stored,
        state: { ...stored.state, spellSlots: [{ level: 1, total: 4, expended: 1 }] },
      };
      const writes: CharacterState[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          if (init?.method === "PUT") {
            const written = JSON.parse(String(init.body));
            writes.push(written);
            stored = { ...stored, state: written };
            return Response.json(stored);
          }
          if (String(input).endsWith("/features")) {
            const feature = {
              resolved: true,
              name: HARNESS,
              source: "TCE",
              level: 2,
              entries: [],
              uses: { key, count: 1, reset: "long" },
            };
            return Response.json({
              groups: [{ origin: "class", name: "Cleric", class: CLERIC, features: [feature] }],
            });
          }
          return Response.json(stored);
        }),
      );
      const derived: CharacterDerived = {
        ...derivedRecord(),
        spellSlots: [{ level: 1, total: total(4) }],
        featureConversions: [
          {
            feature: { name: HARNESS, source: "TCE" },
            class: CLERIC,
            pool: "channel_divinity",
            costs: [1],
            refund: false,
          },
        ],
      };
      const card = renderActions("classic", derived);
      const opener = await within(card).findByRole("button", { name: `Convert with ${HARNESS}` });
      expect(opener.closest("li")).toHaveTextContent("1 / 1 Long rest");
      fireEvent.click(opener);
      const dialog = await screen.findByRole("dialog");
      fireEvent.click(within(dialog).getByRole("radio", { name: /Regain a level 1 slot/ }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Convert" }));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.spellSlots).toEqual([{ level: 1, total: 4, expended: 0 }]);
      expect(writes[0]?.featureUses).toEqual([{ key, expended: 1 }]);
      expect(writes[0]?.turn.bonusAction).toBe(true);
      await waitFor(() =>
        expect(
          within(card).getByRole("button", { name: `Convert with ${HARNESS}` }),
        ).toHaveAttribute("aria-disabled", "true"),
      );
    });
  });
});
