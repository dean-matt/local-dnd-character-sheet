import type { CharacterFeatures } from "@dnd/catalog";
import type { CharacterDerived, CharacterState } from "@dnd/character";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setRolling } from "../../../lib/rolling.ts";
import { characterRecord, derivedRecord, stateRecord } from "../../../test/records.ts";
import { renderWithClient } from "../../../test/renderWithClient.tsx";
import { FeaturesSection } from "./FeaturesSection.tsx";

const RELENTLESS = "trait|catalog|Half-Orc|PHB|Relentless Endurance";

const FEATURES: CharacterFeatures = {
  groups: [
    {
      origin: "class",
      name: "Fighter",
      features: [
        {
          resolved: true,
          name: "Second Wind",
          source: "PHB",
          level: 1,
          entries: [],
          uses: { key: "feature|Fighter|PHB|||1|PHB|Second Wind", count: 1, reset: "short" },
        },
        { resolved: true, name: "Fighting Style", source: "PHB", level: 1, entries: [] },
      ],
    },
    {
      origin: "race",
      name: "Half-Orc",
      features: [
        {
          resolved: true,
          name: "Relentless Endurance",
          source: "PHB",
          entries: [],
          uses: { key: RELENTLESS, count: 2, reset: "long" },
        },
      ],
    },
    {
      origin: "feat",
      features: [
        {
          resolved: true,
          name: "Lucky",
          source: "PHB",
          level: 4,
          entries: [],
          uses: { key: "feat|PHB|Lucky", count: 3, reset: "long" },
        },
      ],
    },
  ],
};

/**
 * The section over a stand-in API that keeps each state write and answers later reads with it.
 * A null `derived` stands for the derived block still loading; `responses` answers other reads
 * by URL.
 */
function renderFeatures(
  state: Partial<CharacterState> = {},
  derived: CharacterDerived | null = derivedRecord(),
  features: CharacterFeatures = FEATURES,
  responses: Record<string, unknown> = {},
) {
  let stored = { ...stateRecord(), state: { ...stateRecord().state, ...state } };
  const writes: CharacterState[] = [];
  const rolls: { label: string; total: number }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/characters/1/features") return new Response(JSON.stringify(features));
      if (url in responses) return Response.json(responses[url]);
      if (url === "/api/characters/1/rolls" && init?.method === "POST") {
        const roll = JSON.parse(String(init.body));
        rolls.push(roll);
        const entry = { ...roll, id: 1, characterId: "1", characterName: "Vex" };
        return Response.json({ ...entry, rolledAt: "2024-01-01T00:00:00.000Z" });
      }
      if (url !== "/api/characters/1/state") return new Response("{}", { status: 404 });
      if (init?.method === "PUT") {
        const written = JSON.parse(String(init.body));
        writes.push(written);
        stored = { ...stored, state: written };
      }
      return new Response(JSON.stringify(stored));
    }),
  );
  const render = () =>
    renderWithClient(
      <FeaturesSection character={characterRecord("1", "Vex")} derived={derived ?? undefined} />,
    );
  const view = render();
  return {
    writes,
    rolls,
    reload() {
      view.unmount();
      render();
    },
  };
}

const row = (name: string) => screen.getByText(name).closest("li") as HTMLElement;

afterEach(() => vi.unstubAllGlobals());

describe("a feature's save DC", () => {
  it("shows the DC the feature sets beside its name, and nothing on a feature that sets none", async () => {
    const derived = derivedRecord();
    renderFeatures(
      {},
      {
        ...derived,
        featureDcs: [
          {
            feature: { name: "Second Wind", source: "PHB" },
            label: "Maneuver",
            saveDc: { computed: 15, manual: 17, terms: [] },
          },
        ],
      },
    );

    await waitFor(() => expect(row("Second Wind")).toHaveTextContent("Maneuver DC17"));
    expect(row("Fighting Style")).not.toHaveTextContent("DC");
  });

  it("leaves out a label that is the feature's own name, and keeps the full accessible name", async () => {
    const derived = derivedRecord();
    renderFeatures(
      {},
      {
        ...derived,
        featureDcs: [
          {
            feature: { name: "Second Wind", source: "PHB" },
            label: "Second Wind",
            saveDc: { computed: 15, manual: null, terms: [{ label: "Base", value: 15 }] },
          },
        ],
      },
    );

    await waitFor(() => expect(row("Second Wind")).toHaveTextContent("DC15"));
    expect(row("Second Wind")).not.toHaveTextContent("Second Wind DC");
    expect(
      within(row("Second Wind")).getByRole("button", { name: /^Second Wind DC 15/ }),
    ).toBeInTheDocument();
  });
});

describe("FeatureUses", () => {
  it("shows a class, race and chosen feature's uses left, out of its count, and its rest", async () => {
    renderFeatures({ featureUses: [{ key: RELENTLESS, expended: 1 }] });

    await waitFor(() => expect(row("Second Wind")).toHaveTextContent("1 / 1 Short rest"));
    expect(row("Relentless Endurance")).toHaveTextContent("1 / 2 Long rest");
    expect(row("Lucky")).toHaveTextContent("3 / 3 Long rest");
  });

  it("offers nothing on a feature with no limited uses", async () => {
    renderFeatures();

    await waitFor(() => expect(row("Second Wind")).toHaveTextContent("1 / 1"));
    expect(row("Fighting Style")).not.toHaveTextContent(/\d \/ \d/);
    expect(within(row("Fighting Style")).queryByRole("button", { name: /use of/ })).toBeNull();
  });

  it("spends a use, and the count left survives a reload", async () => {
    const { writes, reload } = renderFeatures({ featureUses: [{ key: RELENTLESS, expended: 1 }] });
    await waitFor(() => expect(row("Lucky")).toHaveTextContent("3 / 3"));

    fireEvent.click(within(row("Lucky")).getByRole("button", { name: "Spend a use of Lucky" }));

    await waitFor(() => expect(row("Lucky")).toHaveTextContent("2 / 3"));
    expect(writes[0]?.featureUses).toEqual([
      { key: RELENTLESS, expended: 1 },
      { key: "feat|PHB|Lucky", expended: 1 },
    ]);
    reload();
    await waitFor(() => expect(row("Lucky")).toHaveTextContent("2 / 3 Long rest"));
  });

  it("spends a use in a card filtered to its limited uses as it does unfiltered", async () => {
    const { writes } = renderFeatures();
    await waitFor(() => expect(row("Second Wind")).toHaveTextContent("1 / 1"));
    const classes = within(
      screen
        .getByRole("heading", { level: 3, name: "Class Features" })
        .closest("section") as HTMLElement,
    );
    fireEvent.click(classes.getByRole("button", { name: /^Filter / }));
    fireEvent.click(classes.getByLabelText("Has limited uses"));
    expect(classes.queryByText("Fighting Style")).toBeNull();

    fireEvent.click(classes.getByRole("button", { name: "Spend a use of Second Wind" }));

    await waitFor(() => expect(row("Second Wind")).toHaveTextContent("0 / 1"));
    expect(writes[0]?.featureUses).toEqual([
      { key: "feature|Fighter|PHB|||1|PHB|Second Wind", expended: 1 },
    ]);
    expect(classes.getByLabelText("Has limited uses")).toBeChecked();
  });

  it("offers no spend once every use is gone, and restores one", async () => {
    const { writes } = renderFeatures({ featureUses: [{ key: RELENTLESS, expended: 2 }] });
    await waitFor(() => expect(row("Relentless Endurance")).toHaveTextContent("0 / 2"));
    const relentless = within(row("Relentless Endurance"));
    const spend = relentless.getByRole("button", { name: "Spend a use of Relentless Endurance" });
    expect(spend).toHaveAttribute("aria-disabled", "true");

    fireEvent.click(spend);
    fireEvent.click(
      relentless.getByRole("button", { name: "Restore a use of Relentless Endurance" }),
    );

    await waitFor(() => expect(row("Relentless Endurance")).toHaveTextContent("1 / 2"));
    expect(writes).toHaveLength(1);
  });

  it("lands what a spent feature restores in the spend's one write, then logs it", async () => {
    const derived: CharacterDerived = {
      ...derivedRecord(),
      featureRestores: [
        {
          feature: { name: "Relentless Endurance", source: "PHB" },
          kind: "heal",
          dice: null,
          bonus: 1,
          others: false,
        },
      ],
    };
    const { writes, rolls } = renderFeatures({ hitPoints: { current: 0, temporary: 0 } }, derived);
    await waitFor(() => expect(row("Relentless Endurance")).toHaveTextContent("2 / 2"));

    fireEvent.click(
      within(row("Relentless Endurance")).getByRole("button", {
        name: "Spend a use of Relentless Endurance",
      }),
    );

    await waitFor(() => expect(rolls).toHaveLength(1));
    expect(writes).toHaveLength(1);
    expect(writes[0]?.hitPoints.current).toBe(1);
    expect(writes[0]?.featureUses).toEqual([{ key: RELENTLESS, expended: 1 }]);
    expect(rolls[0]).toMatchObject({ label: "Relentless Endurance", total: 1 });
    expect(within(row("Relentless Endurance")).getByRole("status")).toHaveTextContent(
      "Relentless Endurance: 1 of 2 left. Relentless Endurance: regained 1 hit point.",
    );
  });

  it("takes the dice typed with rolling off, adds the bonus as the roll would and logs nothing", async () => {
    setRolling(false);
    const derived: CharacterDerived = {
      ...derivedRecord(),
      featureRestores: [
        {
          feature: { name: "Relentless Endurance", source: "PHB" },
          kind: "heal",
          dice: "1d6",
          bonus: 1,
          others: false,
        },
      ],
    };
    const { writes, rolls } = renderFeatures({ hitPoints: { current: 0, temporary: 0 } }, derived);
    await waitFor(() => expect(row("Relentless Endurance")).toHaveTextContent("2 / 2"));
    const feature = within(row("Relentless Endurance"));
    const spend = feature.getByRole("button", { name: "Spend a use of Relentless Endurance" });
    expect(spend).toHaveAttribute("aria-disabled", "true");

    fireEvent.change(
      feature.getByRole("spinbutton", { name: "Relentless Endurance healing result" }),
      { target: { value: "3" } },
    );
    fireEvent.click(spend);

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.hitPoints.current).toBe(4);
    expect(writes[0]?.featureUses).toEqual([{ key: RELENTLESS, expended: 1 }]);
    expect(rolls).toEqual([]);
  });

  it("gives the amount once for each creature the player picks, up to the most", async () => {
    const derived: CharacterDerived = {
      ...derivedRecord(),
      featureRestores: [
        {
          feature: { name: "Relentless Endurance", source: "PHB" },
          kind: "tempHp",
          dice: null,
          bonus: 5,
          others: false,
          per: { unit: "creature", most: 3 },
        },
      ],
    };
    const { writes, rolls } = renderFeatures({ hitPoints: { current: 5, temporary: 0 } }, derived);
    await waitFor(() => expect(row("Relentless Endurance")).toHaveTextContent("2 / 2"));
    const relentless = within(row("Relentless Endurance"));
    const pick = relentless.getByRole("combobox", {
      name: "Creatures that accept for Relentless Endurance",
    });
    expect(within(pick).getAllByRole("option")).toHaveLength(3);

    fireEvent.change(pick, { target: { value: "2" } });
    fireEvent.click(
      relentless.getByRole("button", { name: "Spend a use of Relentless Endurance" }),
    );

    await waitFor(() => expect(rolls).toHaveLength(1));
    expect(writes[0]?.hitPoints.temporary).toBe(10);
    expect(rolls[0]).toMatchObject({ label: "Relentless Endurance", total: 10 });
    expect(relentless.getByRole("status")).toHaveTextContent(
      "Relentless Endurance: gained 10 temporary hit points for 2 creatures.",
    );
  });

  it("rolls what a feature without uses restores, from the dice the player spends", async () => {
    const derived: CharacterDerived = {
      ...derivedRecord(),
      featureRestores: [
        {
          feature: { name: "Fighting Style", source: "PHB" },
          kind: "heal",
          dice: null,
          bonus: 3,
          others: true,
          per: { unit: "die", most: 2 },
        },
      ],
    };
    const { writes, rolls } = renderFeatures({}, derived);
    await waitFor(() => expect(row("Fighting Style")).toBeVisible());
    const style = within(row("Fighting Style"));
    fireEvent.change(
      await style.findByRole("combobox", { name: "Dice to spend for Fighting Style" }),
      { target: { value: "2" } },
    );
    fireEvent.click(style.getByRole("button", { name: "Roll Fighting Style" }));

    await waitFor(() => expect(rolls).toHaveLength(1));
    expect(rolls[0]).toMatchObject({ label: "Fighting Style", total: 6 });
    expect(writes[0]?.featureUses).toEqual(stateRecord().state.featureUses);
    expect(style.getByRole("status")).toHaveTextContent(
      "Fighting Style: 6 hit points to restore to another creature from 2 dice.",
    );
  });

  describe("a restore that draws from a pool of dice", () => {
    const warlock = { name: "Warlock", source: "PHB" };
    const pool = (expended: number): Partial<CharacterState> => ({
      classResources: [{ class: warlock, key: "healing_light", maximum: 5, expended }],
    });
    const derived: CharacterDerived = {
      ...derivedRecord(),
      classResources: [
        {
          class: warlock,
          key: "healing_light",
          maximum: { computed: 5, manual: null, terms: [] },
          die: 6,
        },
      ],
      featureRestores: [
        {
          feature: { name: "Fighting Style", source: "PHB" },
          kind: "heal",
          dice: "1d6",
          bonus: 0,
          others: true,
          per: { unit: "die", most: 4, pool: "healing_light" },
        },
      ],
    };
    const options = (style: ReturnType<typeof within>) =>
      style
        .getByRole("combobox", { name: "Dice to spend for Fighting Style" })
        .querySelectorAll("option");

    it("spends the dice rolled, keeps them spent after a reload, and offers no more than remain", async () => {
      const { writes, rolls, reload } = renderFeatures(pool(2), derived);
      await waitFor(() => expect(row("Fighting Style")).toBeVisible());
      const style = within(row("Fighting Style"));
      expect([...(await style.findByRole("combobox")).querySelectorAll("option")]).toHaveLength(3);
      fireEvent.change(style.getByRole("combobox"), { target: { value: "3" } });
      fireEvent.click(style.getByRole("button", { name: "Roll Fighting Style" }));

      await waitFor(() => expect(rolls).toHaveLength(1));
      expect(rolls[0]?.label).toBe("Fighting Style");
      expect(writes[0]?.classResources).toEqual([
        { class: warlock, key: "healing_light", maximum: 5, expended: 5 },
      ]);

      reload();
      await waitFor(() => expect(row("Fighting Style")).toBeVisible());
      const again = within(row("Fighting Style"));
      expect(await again.findByText("No dice left in the pool.")).toBeVisible();
      expect(again.getByRole("button", { name: "Roll Fighting Style" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      expect(options(again)).toHaveLength(0);
    });

    it("spends the dice once when the feature restores twice", async () => {
      const [first] = derived.featureRestores;
      if (!first) throw new Error("no restore");
      const twice: CharacterDerived = {
        ...derived,
        featureRestores: [first, { ...first, kind: "tempHp" }],
      };
      const { writes, rolls } = renderFeatures(pool(0), twice);
      await waitFor(() => expect(row("Fighting Style")).toBeVisible());
      const style = within(row("Fighting Style"));
      fireEvent.change(await style.findByRole("combobox"), { target: { value: "2" } });
      fireEvent.click(style.getByRole("button", { name: "Roll Fighting Style" }));

      await waitFor(() => expect(rolls).toHaveLength(2));
      expect(writes[0]?.classResources).toEqual([
        { class: warlock, key: "healing_light", maximum: 5, expended: 2 },
      ]);
    });

    it("offers only the dice that remain", async () => {
      renderFeatures(pool(3), derived);
      await waitFor(() => expect(row("Fighting Style")).toBeVisible());
      expect(options(within(row("Fighting Style")))).toHaveLength(2);
    });
  });

  it("adds the Hit Dice the player says the target has", async () => {
    const derived: CharacterDerived = {
      ...derivedRecord(),
      featureRestores: [
        {
          feature: { name: "Fighting Style", source: "PHB" },
          kind: "heal",
          dice: null,
          bonus: 4,
          others: true,
          per: { unit: "targetHitDie", most: null },
        },
      ],
    };
    const { rolls } = renderFeatures({}, derived);
    await waitFor(() => expect(row("Fighting Style")).toBeVisible());
    const style = within(row("Fighting Style"));
    fireEvent.change(
      await style.findByRole("combobox", { name: "Hit Dice the target has for Fighting Style" }),
      { target: { value: "7" } },
    );
    fireEvent.click(style.getByRole("button", { name: "Roll Fighting Style" }));

    await waitFor(() => expect(rolls).toHaveLength(1));
    expect(rolls[0]).toMatchObject({ label: "Fighting Style", total: 11 });
    expect(style.getByRole("status")).toHaveTextContent(
      "Fighting Style: 11 hit points to restore to another creature for a target with 7 Hit Dice.",
    );
  });

  it("offers no spend until the derived block that holds what it restores loads", async () => {
    const { writes } = renderFeatures({}, null);
    await waitFor(() => expect(row("Second Wind")).toHaveTextContent("1 / 1"));
    const spend = within(row("Second Wind")).getByRole("button", {
      name: "Spend a use of Second Wind",
    });
    expect(spend).toHaveAttribute("aria-disabled", "true");

    fireEvent.click(spend);

    expect(row("Second Wind")).toHaveTextContent("1 / 1");
    expect(writes).toHaveLength(0);
  });

  describe("slot recovery", () => {
    const ARCANE = "feature|Wizard|PHB|||1|PHB|Arcane Recovery";
    const WIZARD: CharacterFeatures = {
      groups: [
        {
          origin: "class",
          name: "Wizard",
          features: [
            {
              resolved: true,
              name: "Arcane Recovery",
              source: "PHB",
              level: 1,
              entries: [],
              uses: { key: ARCANE, count: 1, reset: "long" },
            },
          ],
        },
      ],
    };
    const derived = (): CharacterDerived => ({
      ...derivedRecord(),
      spellSlots: [1, 2, 3].map((level) => ({
        level,
        total: { computed: 2, manual: null, terms: [] },
      })),
      slotRecoveries: [
        { feature: { name: "Arcane Recovery", source: "PHB" }, budget: 2, maxLevel: 5 },
      ],
    });
    const expended = [
      { level: 1, total: 2, expended: 2 },
      { level: 2, total: 2, expended: 1 },
      { level: 3, total: 2, expended: 1 },
    ];

    it("recovers the picked slots and spends the use in one write", async () => {
      const { writes } = renderFeatures({ spellSlots: expended }, derived(), WIZARD);
      fireEvent.click(
        await screen.findByRole("button", { name: "Recover slots with Arcane Recovery" }),
      );
      const dialog = await screen.findByRole("dialog");
      expect(dialog).not.toHaveTextContent("Level 4");
      fireEvent.change(within(dialog).getByLabelText(/Level 1 slots/), { target: { value: "2" } });
      fireEvent.click(within(dialog).getByRole("button", { name: "Recover" }));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.spellSlots).toEqual([
        { level: 1, total: 2, expended: 0 },
        { level: 2, total: 2, expended: 1 },
        { level: 3, total: 2, expended: 1 },
      ]);
      expect(writes[0]?.featureUses).toEqual([{ key: ARCANE, expended: 1 }]);
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    it("refuses a pick past the budget", async () => {
      const { writes } = renderFeatures({ spellSlots: expended }, derived(), WIZARD);
      fireEvent.click(
        await screen.findByRole("button", { name: "Recover slots with Arcane Recovery" }),
      );
      const dialog = await screen.findByRole("dialog");
      fireEvent.change(within(dialog).getByLabelText(/Level 3 slots/), { target: { value: "1" } });
      expect(dialog).toHaveTextContent("3 of 2 slot levels");
      fireEvent.click(within(dialog).getByRole("button", { name: "Recover" }));
      expect(writes).toHaveLength(0);
    });

    it("offers no recovery once the use is spent", async () => {
      renderFeatures(
        { spellSlots: expended, featureUses: [{ key: ARCANE, expended: 1 }] },
        derived(),
        WIZARD,
      );
      expect(
        await screen.findByRole("button", { name: "Recover slots with Arcane Recovery" }),
      ).toHaveAttribute("aria-disabled", "true");
    });
  });
  describe("regain", () => {
    const ELDRITCH = "feature|Warlock|PHB|||20|PHB|Eldritch Master";
    const PSI = "feature|Fighter|PHB|Psi Warrior|TCE|3|TCE|Psionic Power";
    const PSI_REGAIN = `${PSI}|recovery`;
    const feature = (name: string, level: number, uses: object[]): CharacterFeatures => ({
      groups: [
        {
          origin: name === "Psionic Power" ? "subclass" : "class",
          name: "Owner",
          features: [
            {
              resolved: true,
              name,
              source: name === "Psionic Power" ? "TCE" : "PHB",
              level,
              entries: [],
              uses: uses[0] as never,
              ...(uses[1] && { otherUses: [uses[1] as never] }),
            },
          ],
        },
      ],
    });
    const limited = (
      name: string,
      source: string,
      origin: "class" | "subclass",
      level: number,
      uses: { key: string; count: number; reset: "short" | "long"; part?: "recovery" },
    ) => ({ feature: { name, source }, origin, level, ...uses });

    it("regains every expended pact slot and spends the use in one write", async () => {
      const derived: CharacterDerived = {
        ...derivedRecord(),
        pactSlots: { level: 5, total: { computed: 4, manual: null, terms: [] } },
        regains: [
          {
            feature: { name: "Eldritch Master", source: "PHB" },
            usesKey: "feature|Warlock|PHB|||20|PHB|Eldritch Master",
            class: { name: "Warlock", source: "PHB" },
            target: "pactSlots",
          },
        ],
      };
      const uses = { key: ELDRITCH, count: 1, reset: "long" as const };
      const { writes } = renderFeatures(
        { pactSlots: { level: 5, total: 4, expended: 3 } },
        derived,
        feature("Eldritch Master", 20, [uses]),
      );
      fireEvent.click(await screen.findByRole("button", { name: "Regain with Eldritch Master" }));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.pactSlots?.expended).toBe(0);
      expect(writes[0]?.featureUses).toEqual([{ key: ELDRITCH, expended: 1 }]);
    });

    it("offers nothing to regain while nothing is expended", async () => {
      const derived: CharacterDerived = {
        ...derivedRecord(),
        pactSlots: { level: 5, total: { computed: 4, manual: null, terms: [] } },
        regains: [
          {
            feature: { name: "Eldritch Master", source: "PHB" },
            usesKey: "feature|Warlock|PHB|||20|PHB|Eldritch Master",
            class: { name: "Warlock", source: "PHB" },
            target: "pactSlots",
          },
        ],
      };
      const { writes } = renderFeatures(
        { pactSlots: { level: 5, total: 4, expended: 0 } },
        derived,
        feature("Eldritch Master", 20, [{ key: ELDRITCH, count: 1, reset: "long" }]),
      );
      const button = await screen.findByRole("button", { name: "Regain with Eldritch Master" });
      expect(button).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(button);
      expect(writes).toHaveLength(0);
    });

    it("regains a Psionic Energy die from the recovery count alone", async () => {
      const main = { key: PSI, count: 6, reset: "long" as const };
      const part = {
        key: PSI_REGAIN,
        count: 1,
        reset: "short" as const,
        part: "recovery" as const,
      };
      const derived: CharacterDerived = {
        ...derivedRecord(),
        limitedUses: [
          limited("Psionic Power", "TCE", "subclass", 3, main),
          limited("Psionic Power", "TCE", "subclass", 3, part),
        ],
        regains: [
          {
            feature: { name: "Psionic Power", source: "TCE" },
            usesKey: "feature|Fighter|TCE|Psi Warrior|TCE|3|TCE|Psionic Power",
            class: { name: "Fighter", source: "PHB" },
            target: "uses",
            count: 1,
          },
        ],
      };
      const { writes } = renderFeatures(
        { featureUses: [{ key: PSI, expended: 4 }] },
        derived,
        feature("Psionic Power", 3, [main, part]),
      );
      const buttons = await screen.findAllByRole("button", { name: "Regain with Psionic Power" });
      expect(buttons).toHaveLength(1);
      fireEvent.click(buttons[0] as HTMLElement);

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.featureUses).toEqual(
        expect.arrayContaining([
          { key: PSI, expended: 3 },
          { key: PSI_REGAIN, expended: 1 },
        ]),
      );
    });
  });

  describe("refresh", () => {
    const IMPLOSION = "feature|Sorcerer|XPHB|Aberrant|XPHB|18|XPHB|Warping Implosion";
    const OWNER = { name: "Sorcerer", source: "XPHB" };
    const features: CharacterFeatures = {
      groups: [
        {
          origin: "subclass",
          name: "Aberrant Sorcery",
          features: [
            {
              resolved: true,
              name: "Warping Implosion",
              source: "XPHB",
              level: 18,
              entries: [],
              uses: { key: IMPLOSION, count: 1, reset: "long" },
            },
          ],
        },
      ],
    };
    const derived: CharacterDerived = {
      ...derivedRecord(),
      classResources: [
        {
          class: OWNER,
          key: "sorcery_points",
          maximum: { computed: 18, manual: null, terms: [] },
          resets: "long",
        },
      ] as CharacterDerived["classResources"],
      limitedUses: [
        {
          feature: { name: "Warping Implosion", source: "XPHB" },
          origin: "subclass",
          level: 18,
          key: IMPLOSION,
          count: 1,
          reset: "long",
        },
      ],
      refreshes: [
        {
          feature: { name: "Warping Implosion", source: "XPHB" },
          usesKey: "feature|Sorcerer|XPHB|Aberrant|XPHB|18|XPHB|Warping Implosion",
          class: OWNER,
          spends: { pool: "sorcery_points", count: 5 },
        },
      ],
    };
    const pool = (expended: number) => ({
      class: OWNER,
      key: "sorcery_points",
      maximum: 18,
      expended,
    });
    const button = () => screen.findByRole("button", { name: /^Restore Warping Implosion with/ });

    it("restores the use and spends the points in one write", async () => {
      const { writes } = renderFeatures(
        { featureUses: [{ key: IMPLOSION, expended: 1 }], classResources: [pool(2)] },
        derived,
        features,
      );
      fireEvent.click(await button());

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.featureUses).toEqual([{ key: IMPLOSION, expended: 0 }]);
      expect(writes[0]?.classResources).toEqual([pool(7)]);
    });

    it("offers no restore without the points to pay, or with no use spent", async () => {
      const broke = renderFeatures(
        { featureUses: [{ key: IMPLOSION, expended: 1 }], classResources: [pool(16)] },
        derived,
        features,
      );
      const poor = await button();
      expect(poor).toHaveAttribute("aria-disabled", "true");
      expect(poor).toHaveAttribute("title", "Sorcery points: 2 left, 5 needed");
      expect(poor).toHaveAccessibleDescription("Sorcery points: 2 left, 5 needed");
      fireEvent.click(poor);
      expect(broke.writes).toHaveLength(0);
    });

    it("offers no restore while no use is spent", async () => {
      const { writes } = renderFeatures({}, derived, features);
      const unspent = await button();
      expect(unspent).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(unspent);
      expect(writes).toHaveLength(0);
    });
  });

  describe("a homebrew feat or optional feature", () => {
    const STREAK = "feat|HB|Lucky Streak";
    const BARGAIN = "optionalFeature|HB|Patron's Bargain";
    const HOMEBREW: CharacterFeatures = {
      groups: [
        {
          origin: "feat",
          features: [{ resolved: true, name: "Lucky Streak", level: 4, entries: [] }],
        },
        {
          origin: "optionalFeature",
          features: [{ resolved: true, name: "Patron's Bargain", featureType: "EI", entries: [] }],
        },
      ],
    };
    const derived: CharacterDerived = {
      ...derivedRecord(),
      pactSlots: { level: 5, total: { computed: 4, manual: null, terms: [] } },
      limitedUses: [
        {
          feature: { name: "Lucky Streak", source: "HB" },
          origin: "feat",
          level: null,
          key: STREAK,
          count: 2,
          reset: "long",
        },
        {
          feature: { name: "Patron's Bargain", source: "HB" },
          origin: "optionalFeature",
          level: null,
          key: BARGAIN,
          count: 1,
          reset: "long",
        },
      ],
      regains: [
        {
          feature: { name: "Patron's Bargain", source: "HB" },
          usesKey: "optionalFeature|HB|Patron's Bargain",
          target: "pactSlots",
        },
      ],
    };

    it("shows the uses its recorded mechanic counts, and spends one", async () => {
      const { writes } = renderFeatures({}, derived, HOMEBREW);
      await waitFor(() => expect(row("Lucky Streak")).toHaveTextContent("2 / 2 Long rest"));

      fireEvent.click(
        within(row("Lucky Streak")).getByRole("button", { name: "Spend a use of Lucky Streak" }),
      );

      await waitFor(() => expect(row("Lucky Streak")).toHaveTextContent("1 / 2"));
      expect(writes[0]?.featureUses).toEqual([{ key: STREAK, expended: 1 }]);
    });

    it("regains what its recorded regain names and spends the use in one write", async () => {
      const { writes } = renderFeatures(
        { pactSlots: { level: 5, total: 4, expended: 3 } },
        derived,
        HOMEBREW,
      );
      fireEvent.click(await screen.findByRole("button", { name: "Regain with Patron's Bargain" }));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.pactSlots?.expended).toBe(0);
      expect(writes[0]?.featureUses).toEqual([{ key: BARGAIN, expended: 1 }]);
    });

    it("shows the save DC its recorded mechanic sets", async () => {
      renderFeatures(
        {},
        {
          ...derived,
          featureDcs: [
            {
              feature: { name: "Lucky Streak", source: "HB" },
              label: "Lucky Streak",
              saveDc: { computed: 14, manual: null, terms: [] },
            },
          ],
        },
        HOMEBREW,
      );

      await waitFor(() => expect(row("Lucky Streak")).toHaveTextContent("DC14"));
      expect(row("Patron's Bargain")).not.toHaveTextContent("DC");
    });

    it("starts the effect its recorded mechanic runs", async () => {
      const { writes } = renderFeatures(
        {},
        {
          ...derived,
          startableFeatures: [{ name: "Lucky Streak", source: "HB", endsOn: [], blockedBy: null }],
        },
        HOMEBREW,
      );

      fireEvent.click(await screen.findByRole("button", { name: "Start Lucky Streak" }));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.activeEffects).toEqual([{ name: "Lucky Streak" }]);
      expect(writes[0]?.featureUses).toEqual([{ key: STREAK, expended: 1 }]);
    });
  });

  describe("the Use the Actions card offers", () => {
    const FIGHTER = { name: "Fighter", source: "XPHB" };
    const SECOND_WIND = {
      resolved: true as const,
      name: "Second Wind",
      source: "XPHB",
      level: 1,
      entries: [],
    };
    const USES = { key: "feature|Druid|PHB|Wild Shape", count: 2, reset: "short" as const };
    const ONE: CharacterFeatures = {
      groups: [
        {
          origin: "class",
          name: "Fighter",
          class: FIGHTER,
          features: [
            SECOND_WIND,
            { ...SECOND_WIND, name: "Wild Shape", source: "PHB", uses: USES },
            { ...SECOND_WIND, name: "Fighting Style" },
          ],
        },
      ],
    };
    const pooled = (expended: number): Partial<CharacterState> => ({
      hitPoints: { current: 10, temporary: 0 },
      classResources: [{ class: FIGHTER, key: "second_wind", maximum: 2, expended }],
    });
    const DERIVED: CharacterDerived = {
      ...derivedRecord(),
      hitPointMaximum: { computed: 40, manual: null, terms: [] },
      classResources: [
        { class: FIGHTER, key: "second_wind", maximum: { computed: 2, manual: null, terms: [] } },
      ],
      featureRestores: [
        {
          feature: { name: "Second Wind", source: "XPHB" },
          kind: "heal",
          dice: null,
          bonus: 5,
          others: false,
        },
      ],
      wildShape: { maxCr: 0.25, swim: false, fly: false },
    };

    it("shows a Use on each feature the Actions card offers one for, and on no other", async () => {
      renderFeatures(pooled(0), DERIVED, ONE);

      expect(await screen.findByRole("button", { name: "Use Second Wind" })).toBeVisible();
      expect(screen.getByRole("button", { name: "Use Wild Shape" })).toBeVisible();
      expect(within(row("Fighting Style")).queryByRole("button", { name: /^Use / })).toBeNull();
    });

    it("spends the pool and the action type and heals, in the one write the Actions card makes", async () => {
      const { writes, rolls } = renderFeatures(pooled(0), DERIVED, ONE);
      fireEvent.click(await screen.findByRole("button", { name: "Use Second Wind" }));

      await waitFor(() => expect(rolls).toHaveLength(1));
      expect(writes).toHaveLength(1);
      expect(writes[0]?.classResources[0]?.expended).toBe(1);
      expect(writes[0]?.turn.bonusAction).toBe(true);
      expect(writes[0]?.hitPoints.current).toBe(15);
      expect(within(row("Second Wind")).getByRole("status")).toHaveTextContent(
        "Second Wind used: 1 of 2 left. Bonus action spent. Second Wind: regained 5 hit points.",
      );
    });

    it("spends a feature's own use beside its counters, which show the count once", async () => {
      const { writes } = renderFeatures(pooled(0), DERIVED, ONE);
      await screen.findByText("Wild Shape");
      const wildShape = row("Wild Shape");
      await waitFor(() => expect(wildShape).toHaveTextContent("2 / 2 Short rest"));
      expect(wildShape.textContent?.match(/2 \/ 2/g)).toHaveLength(1);

      fireEvent.click(within(wildShape).getByRole("button", { name: "Use Wild Shape" }));
      const dialog = await screen.findByRole("dialog");
      expect(dialog).toHaveTextContent("CR 1/4 or lower, no swimming or flying speed");
      expect(writes).toHaveLength(0);
    });

    it("refuses a use at 0 left and says why", async () => {
      const { writes } = renderFeatures(pooled(2), DERIVED, ONE);
      const use = await screen.findByRole("button", { name: "Use Second Wind" });

      expect(use).toHaveAttribute("aria-disabled", "true");
      expect(use).toHaveAttribute("title", "No use left.");
      fireEvent.click(use);
      expect(writes).toHaveLength(0);
    });

    it("starts a feature's effect with its Use, the row's one control that spends, and ends it", async () => {
      const DRUID = { name: "Druid", source: "PHB" };
      const ENTITY: CharacterFeatures = {
        groups: [
          {
            origin: "subclass",
            name: "Spores",
            class: DRUID,
            features: [{ ...SECOND_WIND, name: "Symbiotic Entity", source: "TCE", level: 2 }],
          },
        ],
      };
      const { writes } = renderFeatures(
        { classResources: [{ class: DRUID, key: "wild_shape", maximum: 2, expended: 0 }] },
        {
          ...derivedRecord(),
          classResources: [
            { class: DRUID, key: "wild_shape", maximum: { computed: 2, manual: null, terms: [] } },
          ],
          startableFeatures: [
            { name: "Symbiotic Entity", source: "TCE", endsOn: [], rounds: 100, blockedBy: null },
          ],
        },
        ENTITY,
      );
      const use = await screen.findByRole("button", { name: "Use Symbiotic Entity" });
      expect(screen.queryByRole("button", { name: "Start Symbiotic Entity" })).toBeNull();

      fireEvent.click(use);
      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.activeEffects).toEqual([{ name: "Symbiotic Entity" }]);
      expect(writes[0]?.classResources[0]?.expended).toBe(1);
      expect(writes[0]?.turn.action).toBe(true);
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Use Symbiotic Entity" })).toHaveAttribute(
          "title",
          "Symbiotic Entity is running",
        ),
      );

      fireEvent.click(screen.getByRole("button", { name: "End Symbiotic Entity" }));
      await waitFor(() => expect(writes).toHaveLength(2));
      expect(writes[1]?.activeEffects).toEqual([]);
      expect(writes[1]?.classResources[0]?.expended).toBe(1);
    });

    it("starts an effect only from the least spend, so Empty Body's 8 ki starts none", async () => {
      const MONK = { name: "Monk", source: "PHB" };
      const EMPTY_BODY: CharacterFeatures = {
        groups: [
          {
            origin: "class",
            name: "Monk",
            class: MONK,
            features: [{ ...SECOND_WIND, name: "Empty Body", source: "PHB", level: 18 }],
          },
        ],
      };
      const { writes } = renderFeatures(
        {
          classResources: [{ class: MONK, key: "ki_points", maximum: 18, expended: 0 }],
        },
        {
          ...derivedRecord(),
          classResources: [
            { class: MONK, key: "ki_points", maximum: { computed: 18, manual: null, terms: [] } },
          ],
          startableFeatures: [
            { name: "Empty Body", source: "PHB", endsOn: [], rounds: 10, blockedBy: null },
          ],
        },
        EMPTY_BODY,
      );
      const use = await screen.findByRole("button", { name: "Use Empty Body" });
      fireEvent.change(screen.getByRole("spinbutton", { name: "Amount to spend on Empty Body" }), {
        target: { value: "8" },
      });
      fireEvent.click(use);
      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.classResources[0]?.expended).toBe(8);
      expect(writes[0]?.activeEffects).toEqual([]);

      fireEvent.change(screen.getByRole("spinbutton", { name: "Amount to spend on Empty Body" }), {
        target: { value: "4" },
      });
      fireEvent.click(use);
      await waitFor(() => expect(writes).toHaveLength(2));
      expect(writes[1]?.classResources[0]?.expended).toBe(12);
      expect(writes[1]?.activeEffects).toEqual([{ name: "Empty Body" }]);
    });

    it("offers no Use while a Polymorph replaces the character's features", async () => {
      renderFeatures({ ...pooled(0), polymorph: { name: "Wolf", source: "MM" } }, DERIVED, ONE, {
        "/api/catalog/monster/Wolf/MM": {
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
          },
        },
      });

      await waitFor(() => expect(row("Wild Shape")).toHaveTextContent("2 / 2"));
      await waitFor(() => expect(screen.queryAllByRole("button", { name: /^Use / })).toEqual([]));
    });
  });
});
