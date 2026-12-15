import {
  type CharacterDerived,
  type CharacterRecord,
  type CharacterState,
  characterDefinitionSchema,
} from "@dnd/character";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterKey, characterStateKey } from "../../../../hooks/characterKeys.ts";
import { monsterRowQuery } from "../../../../hooks/useMonsterRow.ts";
import { setRolling } from "../../../../lib/rolling.ts";
import { characterRecord, derivedRecord, stateRecord } from "../../../../test/records.ts";
import { renderWithClient } from "../../../../test/renderWithClient.tsx";
import { stubFetchByUrl } from "../../../../test/stubFetch.ts";
import { SaveOverride } from "../../../overrideContext.ts";
import { OnRolled, RollingFor } from "../../../rollerContext.ts";
import { Attacks } from "./Attacks.tsx";

/** Vex with a longsword in hand and a dagger in the pack. */
function vex() {
  const record = characterRecord("1", "Vex");
  const definition = characterDefinitionSchema.parse({
    ...record.definition,
    inventory: [
      { ref: { name: "Longsword", source: "PHB" }, equipped: true },
      { ref: { name: "Dagger", source: "PHB" } },
    ],
  });
  return { ...record, definition };
}

const attack = (entry: number, bonus: number): CharacterDerived["attacks"][number] => ({
  entry,
  ability: "str",
  attackBonus: { computed: bonus, manual: null, terms: [{ label: "Strength", value: bonus }] },
  critThreshold: { computed: 20, manual: null, terms: [] },
  damage: {
    dice: "1d8",
    type: "slashing",
    modifier: { computed: -1, manual: null, terms: [{ label: "Strength", value: -1 }] },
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

const unarmedStrike: CharacterDerived["unarmedStrike"] = {
  featureDamage: [],
  attackBonus: {
    computed: 5,
    manual: null,
    terms: [
      { label: "Strength", value: 3 },
      { label: "Proficiency", value: 2 },
    ],
  },
  critThreshold: { computed: 20, manual: null, terms: [] },
  damage: {
    dice: "1d1",
    type: "bludgeoning",
    modifier: { computed: 0, manual: null, terms: [] },
  },
  options: [],
};

function renderAttacks(derived: CharacterDerived) {
  stubFetchByUrl({
    "/api/characters/1/inventory": {
      items: [{ name: "Longsword" }, { name: "Dagger" }],
    },
  });
  renderWithClient(<Attacks character={vex()} derived={derived} />);
}

const longsword = () =>
  within(screen.getByRole("rowheader", { name: /^Longsword/ }).closest("tbody") as HTMLElement);

/** The row, with its Roll options popover opened first. */
function opened(row: () => ReturnType<typeof within>) {
  const closed = row().queryByRole("button", {
    name: /roll options( \(\d+ on\))?$/,
    expanded: false,
  });
  if (closed) fireEvent.click(closed);
  return row();
}

const rowOf = (name: string) => () =>
  within(
    screen
      .getByRole("rowheader", { name: new RegExp(`^${name.replace(/[()]/g, "\\$&")}`) })
      .closest("tbody") as HTMLElement,
  );

/** The mode control of an attack, its row's Roll options popover opened once its roll shows. */
async function modeGroup(row: string) {
  await screen.findByRole("button", { name: new RegExp(`^Roll ${row} attack`) });
  opened(rowOf(row));
  return screen.getByRole("group", { name: `${row} attack mode` });
}

/** An option in a row's opened popover, once it can be taken. */
const option = (row: () => ReturnType<typeof within>, name: string | RegExp) =>
  waitFor(() => {
    const button = opened(row).getByRole("button", { name });
    expect(button).toBeEnabled();
    return button;
  });

/** The mode a mode control has pressed. */
const pressedIn = (group: HTMLElement) => within(group).getByRole("button", { pressed: true });

const rows = () =>
  within(screen.getByRole("region", { name: "Attacks & Spellcasting" })).getAllByRole("row");

afterEach(() => vi.unstubAllGlobals());

describe("Attacks", () => {
  it("lists each equipped weapon's bonus and damage, then each class's spell attack", async () => {
    renderAttacks({ ...derivedRecord(), attacks: [attack(0, 5), attack(1, 2)] });

    expect(await screen.findByRole("rowheader", { name: "Longsword" })).toBeInTheDocument();
    expect(rows().map((row) => row.textContent)).toEqual([
      "NameTo hitDamageRoll options",
      "Longsword+51d8-1 slashing",
      "Unarmed Strike+11d1-1 bludgeoning",
      "Warlock spell attack+5—None",
    ]);
  });

  describe("the off-hand attack", () => {
    const offHand: CharacterDerived["offHandAttack"] = {
      ...attack(1, 2),
      nick: false,
      damage: {
        dice: "1d4",
        type: "piercing",
        modifier: { computed: 0, manual: null, terms: [{ label: "Off-hand", value: 0 }] },
      },
    };

    it("shows a bonus-action row for the second light weapon, without the positive modifier", async () => {
      renderAttacks({
        ...derivedRecord(),
        attacks: [attack(0, 5), attack(1, 2)],
        offHandAttack: offHand,
      });

      const row = (await screen.findByRole("rowheader", { name: /^Dagger \(off-hand\)/ })).closest(
        "tr",
      ) as HTMLElement;
      expect(row).toHaveTextContent("Bonus action");
      expect(row).toHaveTextContent("+21d4 piercing");
    });

    it("shows no row without one", async () => {
      renderAttacks({ ...derivedRecord(), attacks: [attack(0, 5), attack(1, 2)] });
      await screen.findByRole("rowheader", { name: "Longsword" });
      expect(screen.queryByText(/off-hand/)).toBeNull();
    });
  });

  it("shows the lowered critical threshold beside the damage, and nothing at 20", async () => {
    const crits = { computed: 19, manual: null, terms: [] };
    renderAttacks({
      ...derivedRecord(),
      attacks: [{ ...attack(0, 5), critThreshold: crits }, attack(1, 2)],
    });

    expect(await screen.findByRole("rowheader", { name: "Longsword" })).toBeInTheDocument();
    expect(rows().map((row) => row.textContent)).toContain("Longsword+51d8-1 slashingCrit 19–20");
  });

  it("marks each attack bonus with the advantage or disadvantage an item grants on attack rolls", async () => {
    renderAttacks({
      ...derivedRecord(),
      attacks: [attack(0, 5)],
      rollEffects: {
        computed: [
          { source: "Oathbow", mode: "disadvantage", roll: "attack" },
          { source: "Boots of Elvenkind", mode: "advantage", roll: "skill", target: "Stealth" },
        ],
        manual: null,
        terms: [],
      },
    });

    expect(await screen.findByRole("rowheader", { name: "Longsword" })).toBeInTheDocument();
    expect(rows().map((row) => row.textContent)).toEqual([
      "NameTo hitDamageRoll options",
      "Longsword+5DIS1d8-1 slashing",
      "Unarmed Strike+1DIS1d1-1 bludgeoning",
      "Warlock spell attack+5DIS—None",
    ]);
  });

  it("marks only the attacks that use the ability an effect names", async () => {
    renderAttacks({
      ...derivedRecord(),
      attacks: [attack(0, 5)],
      rollEffects: {
        computed: (["str", "dex", "con"] as const).map((target) => ({
          source: "Heavily encumbered",
          mode: "disadvantage" as const,
          roll: "attack" as const,
          target,
        })),
        manual: null,
        terms: [],
      },
    });

    expect(await screen.findByRole("rowheader", { name: "Longsword" })).toBeInTheDocument();
    expect(rows().map((row) => row.textContent)).toEqual([
      "NameTo hitDamageRoll options",
      "Longsword+5DIS1d8-1 slashing",
      "Unarmed Strike+1DIS1d1-1 bludgeoning",
      "Warlock spell attack+5—None",
    ]);
  });

  it("notes under each spell attack that armor worn without proficiency stops casting", async () => {
    renderAttacks({
      ...derivedRecord(),
      attacks: [attack(0, 5)],
      castingBlockedBy: ["Plate Armor"],
    });

    expect(
      await screen.findByRole("rowheader", { name: /^Warlock spell attack/ }),
    ).toHaveTextContent("Can't cast spells while wearing Plate Armor without proficiency.");
    expect(screen.getByRole("rowheader", { name: "Longsword" })).not.toHaveTextContent("cast");
  });

  it("opens a weapon's attack terms from its bonus", async () => {
    renderAttacks({ ...derivedRecord(), attacks: [attack(0, 5)] });

    fireEvent.click(await screen.findByRole("button", { name: "Longsword attack breakdown" }));
    expect(screen.getByRole("group", { name: "Longsword attack breakdown" })).toHaveTextContent(
      "Attack bonus+5Strength+5",
    );
  });

  it("names the mastery a chosen weapon has, linked to its rules text", async () => {
    const topple = { name: "Topple", source: "XPHB" };
    const fetchMock = stubFetchByUrl({
      "/api/characters/1/inventory": { items: [{ name: "Longsword" }, { name: "Dagger" }] },
      "/api/refs/resolve": {
        refs: [
          {
            ...topple,
            entries: ["Push the target over."],
            path: "/catalog/itemMastery/Topple/XPHB",
          },
        ],
      },
    });
    renderWithClient(
      <Attacks
        character={vex()}
        derived={{ ...derivedRecord(), attacks: [{ ...attack(0, 5), mastery: [topple] }] }}
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Topple" }));
    expect(screen.getByRole("rowheader", { name: /Mastery: Topple/ })).toBeInTheDocument();
    expect(
      JSON.parse(
        String(fetchMock.mock.calls.find(([url]) => url === "/api/refs/resolve")?.[1]?.body),
      ).refs,
    ).toEqual([{ tag: "itemMastery", name: "Topple", source: "XPHB" }]);
    expect(screen.getByText("Push the target over.")).toBeInTheDocument();
  });

  it("names no mastery on a weapon that has none", async () => {
    renderAttacks({ ...derivedRecord(), attacks: [attack(0, 5)] });

    expect(await screen.findByRole("rowheader", { name: "Longsword" })).toBeInTheDocument();
    expect(screen.queryByText(/Mastery/)).not.toBeInTheDocument();
  });

  it("shows a ranged weapon's range, its ammunition with the count left, and a firearm's reload", async () => {
    renderAttacks({
      ...derivedRecord(),
      attacks: [
        {
          ...attack(0, 5),
          range: { normal: 80, long: 320 },
          ammunition: { type: "arrow|phb", stacks: [{ entry: 1, quantity: 12 }] },
          reload: 2,
        },
      ],
    });

    const row = await screen.findByRole("rowheader", { name: /Longsword/ });
    expect(row).toHaveTextContent("Range 80/320 ft");
    expect(row).toHaveTextContent("Ammunition: arrow (12 left)");
    expect(row).toHaveTextContent("Reload 2");
  });

  it("shows no range, ammunition or reload on a weapon that states none", async () => {
    renderAttacks({ ...derivedRecord(), attacks: [attack(0, 5)] });

    expect(await screen.findByRole("rowheader", { name: "Longsword" })).toBeInTheDocument();
    expect(screen.queryByText(/Range|Ammunition|Reload/)).not.toBeInTheDocument();
  });

  it("lists the advantage and disadvantage on an attack in its breakdown, with the net, and none where no effect applies", async () => {
    const effects = {
      computed: [{ source: "Oathbow", mode: "disadvantage" as const, roll: "attack" as const }],
      manual: null,
      terms: [],
    };
    renderAttacks({ ...derivedRecord(), attacks: [attack(0, 5)], rollEffects: effects });

    fireEvent.click(await screen.findByRole("button", { name: "Longsword attack breakdown" }));
    const breakdown = screen.getByRole("group", { name: "Longsword attack breakdown" });
    expect(within(breakdown).getByText("Oathbow")).toBeVisible();
    expect(breakdown).toHaveTextContent("Roll modeDisadvantageDIS");
  });

  it("lists no advantage or disadvantage in a breakdown where no effect applies", async () => {
    renderAttacks({ ...derivedRecord(), attacks: [attack(0, 5)] });

    fireEvent.click(await screen.findByRole("button", { name: "Longsword attack breakdown" }));
    const breakdown = screen.getByRole("group", { name: "Longsword attack breakdown" });
    expect(breakdown).not.toHaveTextContent(/advantage/i);
  });

  it("lists the advantage and disadvantage on a class's spell attack in its breakdown, with the net", async () => {
    renderAttacks({
      ...derivedRecord(),
      rollEffects: {
        computed: [{ source: "Oathbow", mode: "disadvantage", roll: "attack" }],
        manual: null,
        terms: [],
      },
    });

    fireEvent.click(await screen.findByRole("button", { name: "Warlock spell attack breakdown" }));
    const breakdown = screen.getByRole("group", { name: "Warlock spell attack breakdown" });
    expect(within(breakdown).getByText("Oathbow")).toBeVisible();
    expect(breakdown).toHaveTextContent("Roll modeDisadvantageDIS");
  });

  it("names the condition on a conditional effect in an attack's breakdown", async () => {
    renderAttacks({
      ...derivedRecord(),
      attacks: [attack(0, 5)],
      rollEffects: {
        computed: [
          {
            source: "Oathbow",
            mode: "advantage",
            roll: "attack",
            condition: "against a sworn enemy",
          },
        ],
        manual: null,
        terms: [],
      },
    });

    fireEvent.click(await screen.findByRole("button", { name: "Longsword attack breakdown" }));
    expect(screen.getByRole("group", { name: "Longsword attack breakdown" })).toHaveTextContent(
      "Advantage: Oathbowagainst a sworn enemy",
    );
  });

  it("opens a class's spell attack terms from its bonus", async () => {
    renderAttacks(derivedRecord());

    fireEvent.click(await screen.findByRole("button", { name: "Warlock spell attack breakdown" }));
    expect(screen.getByRole("group", { name: "Warlock spell attack breakdown" })).toHaveTextContent(
      "Charisma+3Proficiency+2",
    );
  });

  it("lists an unarmed strike when nothing is equipped and nothing casts", async () => {
    renderAttacks({ ...derivedRecord(), spellcasting: [], attacks: [attack(1, 2)], unarmedStrike });

    expect(await screen.findByRole("rowheader", { name: "Unarmed Strike" })).toBeInTheDocument();
    expect(rows().map((row) => row.textContent)).toEqual([
      "NameTo hitDamageRoll options",
      "Unarmed Strike+51d1 bludgeoning",
    ]);
  });

  it("opens the unarmed strike's bonus terms", async () => {
    renderAttacks({ ...derivedRecord(), attacks: [], unarmedStrike });

    fireEvent.click(await screen.findByRole("button", { name: "Unarmed Strike attack breakdown" }));
    expect(
      screen.getByRole("group", { name: "Unarmed Strike attack breakdown" }),
    ).toHaveTextContent("Strength+3Proficiency+2");
  });

  it("saves an unarmed strike's bonus, damage modifier and critical threshold under its own key", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    stubFetchByUrl({ "/api/characters/1/inventory": { items: [] } });
    renderWithClient(
      <SaveOverride.Provider value={save}>
        <Attacks character={vex()} derived={{ ...derivedRecord(), attacks: [], unarmedStrike }} />
      </SaveOverride.Provider>,
    );

    const edit = async (part: string, fields: readonly (readonly [string, string])[]) => {
      fireEvent.click(
        await screen.findByRole("button", { name: `Unarmed Strike ${part} breakdown` }),
      );
      for (const [name, value] of fields) {
        fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });
      }
      fireEvent.keyDown(screen.getByRole("group", { name: `Unarmed Strike ${part} breakdown` }), {
        key: "Escape",
      });
    };
    await edit("attack", [
      ["Unarmed Strike attack bonus override", "7"],
      ["Unarmed Strike critical hit threshold override", "19"],
    ]);
    await edit("damage", [["Unarmed Strike damage modifier override", "2"]]);
    await waitFor(() => {
      expect(save).toHaveBeenCalledWith("unarmedStrike.attackBonus", 7);
      expect(save).toHaveBeenCalledWith("unarmedStrike.damage.modifier", 2);
      expect(save).toHaveBeenCalledWith("unarmedStrike.critThreshold", 19);
    });
  });

  describe("roll buttons", () => {
    const logged = {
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
    };

    function renderRolling(
      derived: CharacterDerived,
      status = 201,
      conditions: { name: string; source: string }[] = [],
      houseRules: Record<string, string> = {},
      held: Partial<CharacterState> = {},
    ) {
      const onRolled = vi.fn();
      const posts: Record<string, unknown>[] = [];
      const puts: CharacterState[] = [];
      const play = stateRecord();
      stubFetchByUrl({
        "/api/characters/1/inventory": { items: [{ name: "Longsword" }] },
        "/api/characters/1/state": { ...play, state: { ...play.state, conditions, ...held } },
      });
      const base = globalThis.fetch;
      vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "PUT") puts.push(JSON.parse(String(init.body)));
        if (String(url) !== "/api/characters/1/rolls") return base(url, init);
        if (init?.method === "POST") posts.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify(logged), { status });
      });
      const character = {
        ...vex(),
        definition: characterDefinitionSchema.parse({ ...vex().definition, houseRules }),
      };
      const client = new QueryClient();
      client.setQueryData(characterKey("1"), character);
      render(
        <QueryClientProvider client={client}>
          <RollingFor value="1">
            <OnRolled value={onRolled}>
              <Attacks character={character} derived={derived} />
            </OnRolled>
          </RollingFor>
        </QueryClientProvider>,
      );
      return { posts, puts, onRolled };
    }

    it("rolls a weapon's attack and damage and a spell attack, each labelled, typed and from its origin", async () => {
      const { posts } = renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] });
      fireEvent.click(await screen.findByRole("button", { name: "Roll Longsword attack" }));
      fireEvent.click(screen.getByRole("button", { name: "Roll Longsword damage" }));
      fireEvent.click(screen.getByRole("button", { name: "Roll Warlock spell attack" }));

      await waitFor(() => expect(posts).toHaveLength(3));
      expect(posts.map((post) => [post.label, post.notation, post.type, post.origin])).toEqual([
        ["Longsword attack", "1d20+5", "attack", "Longsword"],
        ["Longsword damage", "1d8-1", "damage", "Longsword"],
        ["Warlock spell attack", "1d20+5", "spell-attack", "Warlock"],
      ]);
    });

    it("shows each attack bonus and damage without a roll button once rolling is off", async () => {
      setRolling(false);
      renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] });

      expect(await screen.findByText("1d8-1")).toBeInTheDocument();
      expect(screen.getByText("slashing")).toBeInTheDocument();
      expect(screen.getByText("1d8-1").closest(".border-accent")).toBeNull();
      for (const bonus of screen.getAllByText("+5"))
        expect(bonus.closest(".border-accent")).toBeNull();
      expect(screen.queryByRole("button", { name: /^Roll / })).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /roll options( \(\d+ on\))?$/ }),
      ).not.toBeInTheDocument();
    });

    it("rolls the unarmed strike's attack and damage, each labelled and from its origin", async () => {
      const { posts } = renderRolling({ ...derivedRecord(), attacks: [], unarmedStrike });
      fireEvent.click(await screen.findByRole("button", { name: "Roll Unarmed Strike attack" }));
      fireEvent.click(screen.getByRole("button", { name: "Roll Unarmed Strike damage" }));

      await waitFor(() => expect(posts).toHaveLength(2));
      expect(posts.map((post) => [post.label, post.notation, post.type, post.origin])).toEqual([
        ["Unarmed Strike attack", "1d20+5", "attack", "Unarmed Strike"],
        ["Unarmed Strike damage", "1d1", "damage", "Unarmed Strike"],
      ]);
    });

    it("rolls the off-hand attack and damage, each labelled and from its origin", async () => {
      const offHandAttack: CharacterDerived["offHandAttack"] = {
        ...attack(1, 2),
        nick: false,
        damage: {
          dice: "1d4",
          type: "piercing",
          modifier: { computed: 0, manual: null, terms: [] },
        },
      };
      const { posts } = renderRolling({
        ...derivedRecord(),
        attacks: [attack(0, 5), attack(1, 2)],
        offHandAttack,
      });
      fireEvent.click(await screen.findByRole("button", { name: "Roll Dagger (off-hand) attack" }));
      fireEvent.click(screen.getByRole("button", { name: "Roll Dagger (off-hand) damage" }));

      await waitFor(() => expect(posts).toHaveLength(2));
      expect(posts.map((post) => [post.label, post.type, post.origin])).toEqual([
        ["Dagger (off-hand) attack", "attack", "Dagger (off-hand)"],
        ["Dagger (off-hand) damage", "damage", "Dagger (off-hand)"],
      ]);
    });

    it("rolls a die the player names with the attack, as its own signed term", async () => {
      const { posts } = renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] });
      await screen.findByRole("button", { name: "Roll Longsword attack" });
      fireEvent.click(opened(longsword).getByRole("button", { name: "Bonus die" }));
      fireEvent.change(longsword().getByRole("textbox", { name: "Longsword attack extra die" }), {
        target: { value: "+1d4" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Roll Longsword attack" }));

      await waitFor(() => expect(posts).toHaveLength(1));
      const [post] = posts as { notation: string; dice: { faces: number; sign: number }[] }[];
      expect(post?.notation).toBe("1d20+1d4+5");
      expect(post?.dice.map(({ faces, sign }) => [faces, sign])).toEqual([
        [20, 1],
        [4, 1],
      ]);
    });

    it("calls out a natural 20 and doubles the damage dice, not the modifier, once", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.99);
      const { posts } = renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] });
      const mark = await option(longsword, "Critical hit");
      expect(mark).not.toBePressed();
      fireEvent.click(screen.getByRole("button", { name: "Roll Longsword attack" }));

      await waitFor(() => expect(mark).toBePressed());
      expect(await screen.findByText(/: 25, critical hit$/)).toHaveAttribute("role", "status");
      const damage = screen.getByRole("button", { name: "Roll Longsword damage" });
      expect(damage).toHaveTextContent(/^1d8-1 slashingCRIT$/);
      fireEvent.click(damage);

      await waitFor(() => expect(posts).toHaveLength(2));
      expect(posts[1]).toMatchObject({ critical: true, modifier: -1, total: 15 });
      expect(posts[1]?.dice).toHaveLength(2);
      await waitFor(() => expect(mark).not.toBePressed());
      expect(damage).toHaveTextContent(/^1d8-1 slashing$/);
    });

    it("adds an item's extra damage to the damage roll for the target alignment chosen", async () => {
      const holy = {
        ...attack(0, 5),
        extraDamage: [
          { source: "Holy Avenger", dice: "1d6", type: "radiant", targetAlignment: "CE" },
        ],
      };
      const { posts } = renderRolling({ ...derivedRecord(), attacks: [holy] });
      const roll = await screen.findByRole("button", { name: "Roll Longsword damage" });
      fireEvent.click(roll);
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({ notation: "1d8-1" });

      fireEvent.change(longsword().getByRole("combobox", { name: "Target alignment" }), {
        target: { value: "CE" },
      });
      expect(
        longsword().getByRole("option", { name: "Chaotic Evil (+1d6 radiant)" }),
      ).toBeVisible();
      fireEvent.click(
        await screen.findByRole("button", { name: "Roll Longsword damage and 1d6 radiant" }),
      );
      await waitFor(() => expect(posts).toHaveLength(2));
      expect(posts[1]).toMatchObject({ notation: "1d8+1d6-1" });
      expect(posts[1]?.dice).toHaveLength(2);

      fireEvent.click(opened(longsword).getByRole("button", { name: "Critical hit" }));
      fireEvent.click(
        await screen.findByRole("button", { name: "Roll Longsword damage and 1d6 radiant" }),
      );
      await waitFor(() => expect(posts).toHaveLength(3));
      expect(posts[2]).toMatchObject({ critical: true, notation: "1d8+1d6-1" });
      expect(posts[2]?.dice).toHaveLength(4);
    });

    it("offers no target alignment where no item deals extra damage", async () => {
      renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] });
      await option(longsword, "Critical hit");
      expect(longsword().queryByRole("combobox", { name: "Target alignment" })).toBeNull();
    });

    it("calls out a roll at a lowered threshold", async () => {
      const lowered = {
        ...attack(0, 5),
        critThreshold: { computed: 19, manual: null, terms: [] },
      };
      vi.spyOn(Math, "random").mockReturnValue(0.9);
      renderRolling({ ...derivedRecord(), attacks: [lowered] });
      fireEvent.click(await screen.findByRole("button", { name: "Roll Longsword attack" }));
      await waitFor(() =>
        expect(opened(longsword).getByRole("button", { name: "Critical hit" })).toBePressed(),
      );
    });

    it("calls out a roll at the threshold a trade taken lowers, and adds no term for it", async () => {
      const curse = {
        source: "Hexblade's Curse",
        attack: 0,
        damage: 0,
        critical: 19,
        dice: null,
        afterRoll: false,
        condition: "against your cursed target",
      };
      vi.spyOn(Math, "random").mockReturnValue(0.9);
      const { posts } = renderRolling({
        ...derivedRecord(),
        attacks: [{ ...attack(0, 5), options: [curse] }],
      });
      const mark = await option(longsword, "Critical hit");
      fireEvent.click(screen.getByRole("button", { name: "Roll Longsword attack" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(mark).not.toBePressed();

      fireEvent.click(
        opened(longsword).getByRole("button", {
          name: "Hexblade's Curse crit 19–20, against your cursed target",
        }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Roll Longsword attack" }));
      await waitFor(() => expect(mark).toBePressed());
      expect(posts[1]).toMatchObject({ terms: [{ source: "Strength", value: 5 }] });
    });

    it("takes one size of a feature's trade at a time", async () => {
      const blade = (bonus: number) => ({
        source: "Sharpen the Blade",
        attack: bonus,
        damage: bonus,
        critical: null,
        dice: null,
        afterRoll: false,
        condition: `${bonus} ki`,
      });
      const { posts } = renderRolling({
        ...derivedRecord(),
        attacks: [{ ...attack(0, 5), options: [blade(1), blade(2), blade(3)] }],
      });
      const two = await opened(longsword).findByRole("button", {
        name: "Sharpen the Blade +2/+2, 2 ki",
      });
      const three = opened(longsword).getByRole("button", {
        name: "Sharpen the Blade +3/+3, 3 ki",
      });
      fireEvent.click(three);
      fireEvent.click(two);
      expect(two).toBePressed();
      expect(three).not.toBePressed();
      expect(
        opened(longsword).getByRole("button", { name: "Sharpen the Blade +1/+1, 1 ki" }),
      ).not.toBePressed();
      fireEvent.click(screen.getByRole("button", { name: "Roll Longsword attack" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({
        terms: [
          { source: "Strength", value: 5 },
          { source: "Sharpen the Blade", value: 2 },
        ],
      });
    });

    it("rolls a die a feature adds with the d20 when taken, and untakes a once-a-turn die once the attack is logged", async () => {
      const bolster = {
        source: "Emboldening Bond",
        attack: 0,
        damage: 0,
        critical: null,
        dice: "1d3",
        afterRoll: false,
        oncePerTurn: true,
        condition: "once a turn while a bonded creature is within 30 feet",
      };
      const { posts } = renderRolling({
        ...derivedRecord(),
        attacks: [{ ...attack(0, 5), options: [bolster] }],
      });
      const taken = await opened(longsword).findByRole("button", {
        name: "Emboldening Bond +1d3, once a turn while a bonded creature is within 30 feet",
      });
      fireEvent.click(taken);
      fireEvent.click(
        screen.getByRole("button", { name: "Roll Longsword attack with Emboldening Bond" }),
      );
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]?.notation).toMatch(/^1d20\+1d3\+5$/);
      await waitFor(() => expect(taken).not.toBePressed());
    });

    it("keeps a die ticked for as long as its feature lasts", async () => {
      const bolster = {
        source: "Bolstering Magic",
        attack: 0,
        damage: 0,
        critical: null,
        dice: "1d3",
        afterRoll: false,
        condition: "for the 10 minutes Bolstering Magic lasts on you",
      };
      const { posts } = renderRolling({
        ...derivedRecord(),
        attacks: [{ ...attack(0, 5), options: [bolster] }],
      });
      const taken = await opened(longsword).findByRole("button", {
        name: "Bolstering Magic +1d3, for the 10 minutes Bolstering Magic lasts on you",
      });
      fireEvent.click(taken);
      const roll = screen.getByRole("button", {
        name: "Roll Longsword attack with Bolstering Magic",
      });
      fireEvent.click(roll);
      await waitFor(() => expect(posts).toHaveLength(1));
      fireEvent.click(roll);
      await waitFor(() => expect(posts).toHaveLength(2));
      expect(posts[1]?.notation).toMatch(/^1d20\+1d3\+5$/);
      expect(taken).toBePressed();
    });

    it("adds a bonus or die to the attack that landed, logging the new total once per feature", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0);
      const after = (source: string, attack: number, dice: string | null) => ({
        source,
        attack,
        damage: 0,
        critical: null,
        dice,
        afterRoll: true,
        condition: "after a miss",
      });
      const { posts } = renderRolling({
        ...derivedRecord(),
        attacks: [
          {
            ...attack(0, 5),
            options: [after("Guided Strike", 10, null), after("Favored by the Gods", 0, "2d4")],
          },
        ],
      });
      expect(screen.queryByRole("button", { name: /^Add Guided Strike/ })).toBeNull();
      await longsword().findByRole("button", { name: "Roll Longsword attack" });
      fireEvent.click(screen.getByRole("button", { name: "Roll Longsword attack" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      const roll = posts[0] as { total: number };
      fireEvent.click(await longsword().findByRole("button", { name: /^Add Guided Strike/ }));
      await waitFor(() => expect(posts).toHaveLength(2));
      expect(posts[1]).toMatchObject({
        type: "attack",
        label: "Longsword attack with Guided Strike",
        total: roll.total + 10,
        modifier: 15,
      });
      await waitFor(() =>
        expect(screen.queryByRole("button", { name: /^Add Guided Strike/ })).toBeNull(),
      );
      fireEvent.click(longsword().getByRole("button", { name: /^Add Favored by the Gods/ }));
      await waitFor(() => expect(posts).toHaveLength(3));
      expect(posts[2]).toMatchObject({
        label: "Longsword attack with Guided Strike and Favored by the Gods",
        total: roll.total + 10 + 2,
      });
    });

    it("logs an after-roll bonus once however often its button is clicked", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0);
      const { posts } = renderRolling({
        ...derivedRecord(),
        attacks: [
          {
            ...attack(0, 5),
            options: [
              {
                source: "Guided Strike",
                attack: 10,
                damage: 0,
                critical: null,
                dice: null,
                afterRoll: true,
                condition: "after a miss",
              },
            ],
          },
        ],
      });
      fireEvent.click(await screen.findByRole("button", { name: "Roll Longsword attack" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      const add = await longsword().findByRole("button", { name: /^Add Guided Strike/ });
      fireEvent.click(add);
      fireEvent.click(add);
      await waitFor(() => expect(posts).toHaveLength(2));
      await waitFor(() =>
        expect(screen.queryByRole("button", { name: /^Add Guided Strike/ })).toBeNull(),
      );
      expect(posts).toHaveLength(2);
    });

    it("does not call out a roll one below a lowered threshold", async () => {
      const lowered = {
        ...attack(0, 5),
        critThreshold: { computed: 19, manual: null, terms: [] },
      };
      vi.spyOn(Math, "random").mockReturnValue(0.85);
      const { posts } = renderRolling({ ...derivedRecord(), attacks: [lowered] });
      fireEvent.click(await screen.findByRole("button", { name: "Roll Longsword attack" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(opened(longsword).getByRole("button", { name: "Critical hit" })).not.toBePressed();
    });

    it("calls out a spell attack's natural 20 and clears it on the next roll", async () => {
      const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
      const { posts } = renderRolling({ ...derivedRecord(), attacks: [] });
      const roll = await screen.findByRole("button", { name: "Roll Warlock spell attack" });
      fireEvent.click(roll);
      expect(await screen.findByText("Critical hit", { selector: "p" })).toBeVisible();

      random.mockReturnValue(0.5);
      fireEvent.click(roll);
      await waitFor(() => expect(posts).toHaveLength(2));
      await waitFor(() => expect(screen.queryByText("Critical hit", { selector: "p" })).toBeNull());
    });

    it("does not call out a roll below the threshold", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.9);
      const { posts } = renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] });
      fireEvent.click(await screen.findByRole("button", { name: "Roll Longsword attack" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(opened(longsword).getByRole("button", { name: "Critical hit" })).not.toBePressed();
    });

    it("doubles the damage dice of a roll marked critical by hand", async () => {
      const { posts } = renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] });
      fireEvent.click(await option(longsword, "Critical hit"));
      fireEvent.click(screen.getByRole("button", { name: "Roll Longsword damage" }));

      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({ critical: true, modifier: -1 });
      expect(posts[0]?.dice).toHaveLength(2);
    });

    it("counts one set of the damage dice at its maximum on a critical where the table plays it", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0);
      const { posts } = renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] }, 201, [], {
        criticalHit: "maximum",
      });
      fireEvent.click(await option(longsword, "Critical hit"));
      fireEvent.click(screen.getByRole("button", { name: "Roll Longsword damage" }));

      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({ critical: true, total: 8, modifier: -1 });
      expect(posts[0]).toMatchObject({ dice: [{ value: 8 }, { value: 1 }] });
    });

    it("rerolls a low damage die once and logs both dice where a feature rerolls", async () => {
      vi.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValue(0.9);
      const withStyle = attack(0, 5);
      const { posts } = renderRolling({
        ...derivedRecord(),
        attacks: [
          {
            ...withStyle,
            damage: {
              ...(withStyle.damage as NonNullable<typeof withStyle.damage>),
              lowDice: { source: "Great Weapon Fighting", atMost: 2 },
            },
          },
        ],
      });
      fireEvent.click(await screen.findByRole("button", { name: /Roll Longsword damage/ }));

      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({
        dice: [
          { value: 1, kept: false },
          { value: 8, kept: true },
        ],
        total: 7,
      });
      expect(posts[0]).not.toHaveProperty("lowDice");
    });

    it("counts a low damage die as the raised number and logs the die as rolled", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0);
      const withStyle = attack(0, 5);
      const { posts } = renderRolling({
        ...derivedRecord(),
        attacks: [
          {
            ...withStyle,
            damage: {
              ...(withStyle.damage as NonNullable<typeof withStyle.damage>),
              lowDice: { source: "Great Weapon Fighting", atMost: 2, as: 3 },
            },
          },
        ],
      });
      fireEvent.click(await screen.findByRole("button", { name: /Roll Longsword damage/ }));

      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({ dice: [{ value: 1, kept: true, counts: 3 }], total: 2 });
    });

    const styled = (lowDice: { source: string; atMost: number; as?: number }) => {
      const base = attack(0, 5);
      return {
        ...base,
        damage: { ...(base.damage as NonNullable<typeof base.damage>), lowDice },
        featureDamage: [sneakAttack],
      };
    };

    it("rerolls the weapon's low die and not an extra damage die rolled with it", async () => {
      vi.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValueOnce(0.9).mockReturnValue(0);
      const { posts } = renderRolling({
        ...derivedRecord(),
        attacks: [styled({ source: "Great Weapon Fighting", atMost: 2 })],
      });
      fireEvent.click(await option(longsword, "Sneak Attack +3d6, with advantage"));
      fireEvent.click(screen.getByRole("button", { name: /Roll Longsword damage/ }));

      await waitFor(() => expect(posts).toHaveLength(1));
      const dice = (posts[0]?.dice ?? []) as { faces: number; value: number; kept: boolean }[];
      expect(dice.filter(({ faces }) => faces === 8)).toMatchObject([
        { value: 1, kept: false },
        { value: 8, kept: true },
      ]);
      expect(dice.filter(({ faces }) => faces === 6)).toMatchObject([
        { value: 1, kept: true },
        { value: 1, kept: true },
        { value: 1, kept: true },
      ]);
    });

    it("raises the weapon's low dice on a critical hit and not an extra damage die", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0);
      const { posts } = renderRolling({
        ...derivedRecord(),
        attacks: [styled({ source: "Great Weapon Fighting", atMost: 2, as: 3 })],
      });
      fireEvent.click(await option(longsword, "Sneak Attack +3d6, with advantage"));
      fireEvent.click(opened(longsword).getByRole("button", { name: "Critical hit" }));
      fireEvent.click(screen.getByRole("button", { name: /Roll Longsword damage/ }));

      await waitFor(() => expect(posts).toHaveLength(1));
      const dice = (posts[0]?.dice ?? []) as { faces: number; counts?: number }[];
      expect(dice.filter(({ faces }) => faces === 8).map(({ counts }) => counts)).toEqual([3, 3]);
      expect(
        dice.filter(({ faces }) => faces === 6).every(({ counts }) => counts === undefined),
      ).toBe(true);
      expect(posts[0]).toMatchObject({ total: 3 + 3 + 6 - 1 });
    });

    describe("Brutal Critical", () => {
      const brutal = () => {
        const base = attack(0, 5);
        return {
          ...base,
          damage: {
            ...(base.damage as NonNullable<typeof base.damage>),
            criticalDice: { source: "Brutal Critical (2 dice)", dice: 2 },
          },
        };
      };

      it("rolls its dice once more on a critical hit", async () => {
        vi.spyOn(Math, "random").mockReturnValue(0);
        const { posts } = renderRolling({ ...derivedRecord(), attacks: [brutal()] });
        fireEvent.click(await option(longsword, "Critical hit"));
        fireEvent.click(screen.getByRole("button", { name: /Roll Longsword damage/ }));

        await waitFor(() => expect(posts).toHaveLength(1));
        expect((posts[0]?.dice as unknown[] | undefined)?.length).toBe(4);
        expect(posts[0]).toMatchObject({
          label: expect.stringContaining("Brutal Critical (2 dice)"),
        });
      });

      it("rolls nothing extra without a critical hit", async () => {
        vi.spyOn(Math, "random").mockReturnValue(0);
        const { posts } = renderRolling({ ...derivedRecord(), attacks: [brutal()] });
        fireEvent.click(await screen.findByRole("button", { name: /Roll Longsword damage/ }));

        await waitFor(() => expect(posts).toHaveLength(1));
        expect((posts[0]?.dice as unknown[] | undefined)?.length).toBe(1);
        expect(posts[0]?.label).not.toContain("Brutal Critical");
      });
    });

    describe("flanking", () => {
      it("offers none as printed", async () => {
        renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] });
        await screen.findByRole("button", { name: "Roll Longsword attack" });
        expect(opened(longsword).queryByRole("button", { name: "Flanking" })).toBeNull();
      });

      it("offers none on a weapon that states a range", async () => {
        renderRolling(
          {
            ...derivedRecord(),
            attacks: [{ ...attack(0, 5), range: { normal: 20, long: 60 } }],
          },
          201,
          [],
          { flanking: "advantage" },
        );
        await screen.findByRole("button", { name: "Roll Longsword attack" });
        expect(opened(longsword).queryByRole("button", { name: "Flanking" })).toBeNull();
      });

      it("offers none on a weapon that fires ammunition", async () => {
        renderRolling(
          {
            ...derivedRecord(),
            attacks: [
              {
                ...attack(0, 5),
                ammunition: { type: "arrow|phb", stacks: [{ entry: 1, quantity: 5 }] },
              },
            ],
          },
          201,
          [],
          { flanking: "advantage" },
        );
        await screen.findByRole("button", { name: "Roll Longsword attack" });
        expect(opened(longsword).queryByRole("button", { name: "Flanking" })).toBeNull();
      });

      it("gives advantage that nets against a condition's disadvantage", async () => {
        renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] }, 201, [], {
          flanking: "advantage",
        });
        const mode = await modeGroup("Longsword");
        fireEvent.click(opened(longsword).getByRole("button", { name: "Flanking" }));
        expect(pressedIn(mode)).toHaveTextContent("Advantage");
        expect(mode).toHaveAccessibleDescription("Flanking: advantage");
      });

      it("cancels against a poisoned character's disadvantage", async () => {
        renderRolling(
          { ...derivedRecord(), attacks: [attack(0, 5)] },
          201,
          [{ name: "Poisoned", source: "x" }],
          { flanking: "advantage" },
        );
        const mode = await modeGroup("Longsword");
        await waitFor(() => expect(pressedIn(mode)).toHaveTextContent("Disadvantage"));
        fireEvent.click(opened(longsword).getByRole("button", { name: "Flanking" }));
        expect(pressedIn(mode)).toHaveTextContent("Normal");
      });

      it("offers flanking on the unarmed strike's attack roll", async () => {
        renderRolling({ ...derivedRecord(), attacks: [], unarmedStrike }, 201, [], {
          flanking: "advantage",
        });
        const mode = await modeGroup("Unarmed Strike");
        fireEvent.click(screen.getByRole("button", { name: "Flanking" }));
        expect(pressedIn(mode)).toHaveTextContent("Advantage");
      });

      it("adds 2 and names it in the logged roll", async () => {
        vi.spyOn(Math, "random").mockReturnValue(0);
        const { posts } = renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] }, 201, [], {
          flanking: "bonus",
        });
        fireEvent.click(await option(longsword, "Flanking"));
        fireEvent.click(
          screen.getByRole("button", { name: "Roll Longsword attack while flanking +2" }),
        );

        await waitFor(() => expect(posts).toHaveLength(1));
        expect(posts[0]).toMatchObject({
          label: "Longsword attack while flanking +2",
          notation: "1d20+7",
          modifier: 7,
          terms: [
            { source: "Strength", value: 5 },
            { source: "Flanking", value: 2 },
          ],
          total: 8,
        });
        expect(await screen.findByText("Longsword attack while flanking +2: 8")).toHaveAttribute(
          "role",
          "status",
        );
        expect(longsword().getByRole("button", { name: "Flanking" })).not.toBePressed();
      });
    });

    it("applies a feature's trade a player takes to the attack and its damage, until the damage is logged", async () => {
      const sharpshooter = {
        source: "Sharpshooter",
        attack: -5,
        damage: 10,
        critical: null,
        dice: null,
        afterRoll: false,
        condition: "before the attack",
      };
      const { posts } = renderRolling({
        ...derivedRecord(),
        attacks: [{ ...attack(0, 5), options: [sharpshooter] }],
      });
      const trade = await opened(longsword).findByRole("button", {
        name: "Sharpshooter -5/+10, before the attack",
      });
      expect(trade).toHaveTextContent(/^Sharpshooterbefore the attack-5\/\+10$/);
      fireEvent.click(trade);
      expect(screen.getByRole("button", { name: "Roll Longsword attack" })).toHaveTextContent(
        /^\+0$/,
      );
      expect(
        screen.getByRole("button", { name: "Roll Longsword damage with Sharpshooter" }),
      ).toHaveTextContent(/^1d8\+9 slashing$/);
      expect(
        longsword().getByRole("button", { name: "Longsword roll options (1 on)" })
          .firstElementChild,
      ).toHaveClass("border-accent");
      fireEvent.click(screen.getByRole("button", { name: "Roll Longsword attack" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({
        notation: "1d20",
        terms: [
          { source: "Strength", value: 5 },
          { source: "Sharpshooter", value: -5 },
        ],
      });
      expect(trade).toBePressed();
      fireEvent.click(
        screen.getByRole("button", { name: "Roll Longsword damage with Sharpshooter" }),
      );

      await waitFor(() => expect(posts).toHaveLength(2));
      expect(posts[1]).toMatchObject({ notation: "1d8+9", modifier: 9 });
      await waitFor(() => expect(trade).not.toBePressed());
    });

    const sneakAttack = {
      source: "Sneak Attack",
      dice: "3d6",
      bonus: 0,
      type: null,
      offer: { condition: "with advantage", oncePerTurn: true, slot: null },
    };

    it("adds a feature's damage the player takes to the damage roll, until it is logged", async () => {
      const { posts, puts } = renderRolling({
        ...derivedRecord(),
        attacks: [{ ...attack(0, 5), featureDamage: [sneakAttack] }],
      });
      const offer = await opened(longsword).findByRole("button", {
        name: "Sneak Attack +3d6, with advantage",
      });
      fireEvent.click(offer);
      fireEvent.click(
        screen.getByRole("button", { name: "Roll Longsword damage with Sneak Attack" }),
      );

      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({ notation: "1d8+3d6-1" });
      expect(puts).toEqual([]);
      await waitFor(() => expect(offer).not.toBePressed());
    });

    it("lists each die the damage roll throws, with its source, in the damage breakdown", async () => {
      renderRolling({
        ...derivedRecord(),
        attacks: [{ ...attack(0, 5), featureDamage: [sneakAttack] }],
      });
      fireEvent.click(
        await opened(longsword).findByRole("button", { name: "Sneak Attack +3d6, with advantage" }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Longsword damage breakdown" }));
      const dice = screen.getByRole("heading", { name: "Damage dice1d8+3d6" }).closest("section");
      expect(dice).toHaveTextContent(/^Damage dice1d8\+3d6Weapon1d8.*Sneak Attack3d6$/);
    });

    it("names a held weapon's grip on its damage dice", async () => {
      renderRolling({
        ...derivedRecord(),
        attacks: [{ ...attack(0, 5), grip: { held: "two-handed", twoHandedBlocked: false } }],
      });
      fireEvent.click(await screen.findByRole("button", { name: "Longsword damage breakdown" }));
      expect(
        screen.getByRole("heading", { name: "Damage dice1d8" }).closest("section"),
      ).toHaveTextContent(/^Damage dice1d8Weapon, two-handed1d8 slashing$/);
    });

    it("offers a once-a-turn feature once a turn while an encounter runs", async () => {
      const { posts, puts } = renderRolling(
        { ...derivedRecord(), attacks: [{ ...attack(0, 5), featureDamage: [sneakAttack] }] },
        201,
        [],
        {},
        { encounter: { round: 1, initiative: null } },
      );
      fireEvent.click(await option(longsword, /^Sneak Attack/));
      fireEvent.click(
        screen.getByRole("button", { name: "Roll Longsword damage with Sneak Attack" }),
      );
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(puts[0]?.turn.features).toEqual(["Sneak Attack"]);
    });

    it("notes a once-a-turn feature used this turn in place of offering it", async () => {
      renderRolling(
        { ...derivedRecord(), attacks: [{ ...attack(0, 5), featureDamage: [sneakAttack] }] },
        201,
        [],
        {},
        {
          encounter: { round: 1, initiative: null },
          turn: { ...stateRecord().state.turn, features: ["Sneak Attack"] },
        },
      );
      expect(await opened(longsword).findByText("Sneak Attack used this turn")).toBeInTheDocument();
      expect(opened(longsword).queryByRole("button", { name: /^Sneak Attack/ })).toBeNull();
    });

    it("adds damage that always lands to the roll and the cell", async () => {
      const smite = {
        source: "Improved Divine Smite",
        dice: "1d8",
        bonus: 0,
        type: "radiant",
        offer: null,
      };
      const { posts } = renderRolling({
        ...derivedRecord(),
        attacks: [{ ...attack(0, 5), featureDamage: [smite] }],
      });
      expect(
        await opened(longsword).findByText("+1d8 radiant Improved Divine Smite"),
      ).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "Roll Longsword damage" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({ notation: "1d8+1d8-1" });
    });

    it("spends the slot Divine Smite takes and scales its dice by the slot's level", async () => {
      const smite = {
        source: "Divine Smite",
        dice: "2d8",
        bonus: 0,
        type: "radiant",
        offer: {
          condition: "on a melee weapon hit",
          oncePerTurn: false,
          slot: { max: 5, versus: "an undead or a fiend" },
        },
      };
      const { posts, puts } = renderRolling({
        ...derivedRecord(),
        spellSlots: [
          { level: 1, total: { computed: 4, manual: null, terms: [] } },
          { level: 3, total: { computed: 2, manual: null, terms: [] } },
        ],
        attacks: [{ ...attack(0, 5), featureDamage: [smite] }],
      });
      fireEvent.click(await option(longsword, /^Divine Smite/));
      fireEvent.change(longsword().getByRole("combobox", { name: "Divine Smite slot" }), {
        target: { value: "slot:3" },
      });
      fireEvent.click(
        opened(longsword).getByRole("button", { name: "Against an undead or a fiend" }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Roll Longsword damage with Divine Smite" }),
      );

      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({ notation: "1d8+5d8-1" });
      expect(puts[0]?.spellSlots).toContainEqual({ level: 3, total: 2, expended: 1 });
    });

    it("spends a pact slot alone on Eldritch Smite, asking nothing about the target", async () => {
      const smite = {
        source: "Eldritch Smite",
        dice: "2d8",
        bonus: 0,
        type: "force",
        offer: {
          condition: "with your pact weapon",
          oncePerTurn: true,
          slot: { max: 6, pact: true as const },
        },
      };
      const { posts, puts } = renderRolling({
        ...derivedRecord(),
        spellSlots: [{ level: 1, total: { computed: 4, manual: null, terms: [] } }],
        pactSlots: { level: 3, total: { computed: 2, manual: null, terms: [] } },
        attacks: [{ ...attack(0, 5), featureDamage: [smite] }],
      });
      fireEvent.click(await option(longsword, /^Eldritch Smite \+4d8/));
      const slot = longsword().getByRole("combobox", { name: "Eldritch Smite slot" });
      expect(
        within(slot)
          .getAllByRole("option")
          .map((option) => option.textContent),
      ).toEqual(["Level 3 pact (2 left)"]);
      expect(opened(longsword).queryByRole("button", { name: /^Against/ })).toBeNull();
      fireEvent.click(
        screen.getByRole("button", { name: "Roll Longsword damage with Eldritch Smite" }),
      );

      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({ notation: "1d8+4d8-1" });
      expect(puts[0]?.pactSlots).toEqual({ level: 3, total: 2, expended: 1 });
    });

    it("names the pact slot Eldritch Smite lacks while spell slots remain", async () => {
      const smite = {
        source: "Eldritch Smite",
        dice: "2d8",
        bonus: 0,
        type: "force",
        offer: {
          condition: "with your pact weapon",
          oncePerTurn: true,
          slot: { max: 6, pact: true as const },
        },
      };
      renderRolling({
        ...derivedRecord(),
        spellSlots: [{ level: 1, total: { computed: 4, manual: null, terms: [] } }],
        pactSlots: null,
        attacks: [{ ...attack(0, 5), featureDamage: [smite] }],
      });
      expect(await opened(longsword).findByText("No pact slot left")).toBeInTheDocument();
      expect(opened(longsword).getByRole("button", { name: /^Eldritch Smite/ })).toBeDisabled();
    });

    it("applies each slot-spending feature taken on one hit, spending a slot for each", async () => {
      const slotOffer = (source: string, pact?: true) => ({
        source,
        dice: "2d8",
        bonus: 0,
        type: null,
        offer: {
          condition: "on a hit",
          oncePerTurn: false,
          slot: { max: 5, ...(pact && { pact }) },
        },
      });
      const { posts, puts } = renderRolling({
        ...derivedRecord(),
        spellSlots: [{ level: 1, total: { computed: 4, manual: null, terms: [] } }],
        pactSlots: { level: 3, total: { computed: 2, manual: null, terms: [] } },
        attacks: [
          {
            ...attack(0, 5),
            featureDamage: [slotOffer("Divine Smite"), slotOffer("Eldritch Smite", true)],
          },
        ],
      });
      fireEvent.click(await option(longsword, /^Divine Smite/));
      fireEvent.click(opened(longsword).getByRole("button", { name: /^Eldritch Smite/ }));
      expect(opened(longsword).getByRole("button", { name: /^Divine Smite/ })).toBePressed();
      expect(opened(longsword).getByRole("button", { name: /^Eldritch Smite/ })).toBePressed();
      fireEvent.click(
        screen.getByRole("button", {
          name: "Roll Longsword damage with Divine Smite with Eldritch Smite",
        }),
      );

      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({ notation: "1d8+2d8+4d8-1" });
      expect(puts[0]?.spellSlots).toContainEqual({ level: 1, total: 4, expended: 1 });
      expect(puts[0]?.pactSlots).toEqual({ level: 3, total: 2, expended: 1 });
    });

    it("refuses the roll's slots and spends none when a second smite finds its slot gone", async () => {
      const smite = (source: string) => ({
        source,
        dice: "2d8",
        bonus: 0,
        type: "radiant",
        offer: { condition: "on a hit", oncePerTurn: false, slot: { max: 5 } },
      });
      const { posts, puts } = renderRolling({
        ...derivedRecord(),
        spellSlots: [{ level: 1, total: { computed: 1, manual: null, terms: [] } }],
        pactSlots: null,
        attacks: [{ ...attack(0, 5), featureDamage: [smite("Divine Smite"), smite("Holy Smite")] }],
      });
      fireEvent.click(await option(longsword, /^Divine Smite/));
      fireEvent.click(opened(longsword).getByRole("button", { name: /^Holy Smite/ }));
      fireEvent.click(
        screen.getByRole("button", {
          name: "Roll Longsword damage with Divine Smite with Holy Smite",
        }),
      );

      expect(await screen.findAllByText(/Holy Smite was not used/)).not.toHaveLength(0);
      expect(puts).toHaveLength(0);
      expect(posts).toHaveLength(0);
    });

    it("shows and adds a feature's dice with the flat amount it adds to them", async () => {
      const harm = {
        source: "Hand of Harm",
        dice: "1d6",
        bonus: 2,
        type: "necrotic",
        offer: { condition: "spending 1 ki point", oncePerTurn: true, slot: null },
      };
      const { posts } = renderRolling({
        ...derivedRecord(),
        attacks: [{ ...attack(0, 5), featureDamage: [harm] }],
      });
      fireEvent.click(
        await opened(longsword).findByRole("button", {
          name: "Hand of Harm +1d6+2 necrotic, spending 1 ki point",
        }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Roll Longsword damage with Hand of Harm" }),
      );
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({ notation: "1d8+1d6+1" });
    });

    it("drops a smite taken on a row once no slot is left, and still rolls the row's damage", async () => {
      const smite = {
        source: "Divine Smite",
        dice: "2d8",
        bonus: 0,
        type: "radiant",
        offer: {
          condition: "on a melee weapon hit",
          oncePerTurn: false,
          slot: { max: 5, versus: "an undead or a fiend" },
        },
      };
      const { posts, puts } = renderRolling({
        ...derivedRecord(),
        spellSlots: [{ level: 1, total: { computed: 1, manual: null, terms: [] } }],
        pactSlots: null,
        attacks: [{ ...attack(0, 5), featureDamage: [smite] }],
        unarmedStrike: { ...unarmedStrike, featureDamage: [smite] },
      });
      const served = globalThis.fetch;
      vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
        const response = await served(url, init);
        return init?.method === "PUT"
          ? Response.json({ ...stateRecord(), state: puts.at(-1) })
          : response;
      });
      const unarmed = () =>
        within(
          screen
            .getByRole("rowheader", { name: /^Unarmed Strike/ })
            .closest("tbody") as HTMLElement,
        );
      fireEvent.click(await option(longsword, /^Divine Smite/));
      fireEvent.click(opened(unarmed).getByRole("button", { name: /^Divine Smite/ }));
      fireEvent.click(
        screen.getByRole("button", { name: "Roll Longsword damage with Divine Smite" }),
      );
      await waitFor(() => expect(puts).toHaveLength(1));

      expect(await unarmed().findByText("No spell slot left")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Roll Unarmed Strike damage" }));
      await waitFor(() => expect(posts).toHaveLength(2));
      expect(posts[1]).toMatchObject({ label: "Unarmed Strike damage", notation: "1d1" });
      expect(puts).toHaveLength(1);
    });

    it("offers no trade on a row with no damage to roll", async () => {
      const trade = {
        source: "Sharpshooter",
        attack: -5,
        damage: 10,
        critical: null,
        dice: null,
        afterRoll: false,
        condition: "before",
      };
      renderRolling({
        ...derivedRecord(),
        attacks: [{ ...attack(0, 5), damage: null, options: [trade] }],
      });
      await screen.findByRole("button", { name: "Roll Longsword attack" });
      expect(opened(longsword).queryByRole("button", { name: /Sharpshooter/ })).toBeNull();
    });

    const effects = (...list: CharacterDerived["rollEffects"]["computed"]) => ({
      computed: list,
      manual: null,
      terms: [],
    });

    it("counts the options on and clears them once the attack is logged", async () => {
      const { posts } = renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] });
      const mode = await modeGroup("Longsword");
      expect(longsword().getByRole("button", { name: "Longsword roll options" })).toBeVisible();
      fireEvent.click(within(mode).getByRole("button", { name: "Advantage" }));
      fireEvent.click(longsword().getByRole("button", { name: "Bonus die" }));
      const extra = longsword().getByRole("textbox", { name: "Longsword attack extra die" });
      fireEvent.change(extra, { target: { value: "+1d4" } });
      expect(
        longsword().getByRole("button", { name: "Longsword roll options (2 on)" }),
      ).toHaveTextContent("2");
      fireEvent.click(screen.getByRole("button", { name: "Roll Longsword attack with advantage" }));

      await waitFor(() => expect(posts).toHaveLength(1));
      await waitFor(() => expect(pressedIn(mode)).toHaveTextContent("Normal"));
      expect(longsword().queryByRole("textbox", { name: "Longsword attack extra die" })).toBeNull();
      expect(longsword().getByRole("button", { name: "Longsword roll options" })).toHaveTextContent(
        /^$/,
      );
    });

    it("gives the To hit column room for a roll button with the widest badge", async () => {
      renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] });
      await screen.findByRole("button", { name: "Roll Longsword attack" });
      const table = screen.getByRole("table");
      expect(table.querySelectorAll("col")[1]).toHaveClass("w-32");
    });

    it("lays an attack's Roll options out as Roll mode, To hit and Damage columns", async () => {
      renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] });
      await modeGroup("Longsword");
      const popover = longsword().getByRole("group", { name: "Longsword roll options" });
      const headings = within(popover)
        .getAllByRole("heading")
        .map((heading) => heading.textContent);
      expect(headings).toEqual(["Roll modeNormal", "To hitNone on", "DamageNone on"]);
      fireEvent.click(within(popover).getByRole("button", { name: "Critical hit" }));
      expect(within(popover).getByRole("heading", { name: /^Damage/ })).toHaveTextContent("1 on");
      expect(within(popover).getByRole("heading", { name: /^To hit/ })).toHaveTextContent(
        "None on",
      );
    });

    it("counts a ticked Flanking in the To hit column and not in Damage", async () => {
      renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] }, 201, [], {
        flanking: "advantage",
      });
      await modeGroup("Longsword");
      const popover = () =>
        within(longsword().getByRole("group", { name: "Longsword roll options" }));
      fireEvent.click(popover().getByRole("button", { name: "Flanking" }));
      expect(popover().getByRole("heading", { name: /^To hit/ })).toHaveTextContent("1 on");
      expect(popover().getByRole("heading", { name: /^Damage/ })).toHaveTextContent("None on");
    });

    it("keeps its Roll options popover open while options change, and the count after it closes", async () => {
      renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] });
      const mode = await modeGroup("Longsword");
      fireEvent.click(longsword().getByRole("button", { name: "Bonus die" }));
      fireEvent.change(longsword().getByRole("textbox", { name: "Longsword attack extra die" }), {
        target: { value: "+1d4" },
      });
      expect(longsword().getByRole("group", { name: "Longsword roll options" })).toBeVisible();
      expect(mode).toBeVisible();
      const button = longsword().getByRole("button", { name: "Longsword roll options (1 on)" });
      fireEvent.keyDown(button, { key: "Escape" });
      expect(longsword().queryByRole("group", { name: "Longsword roll options" })).toBeNull();
      expect(button).toHaveAttribute("aria-expanded", "false");
      expect(button).toHaveTextContent("1");
      expect(button.firstElementChild).toHaveClass("in-aria-expanded:bg-accent-tint");
    });

    it("rolls two dice and records the mode and the discarded die when rolled with advantage", async () => {
      const { posts } = renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] });
      const mode = await modeGroup("Longsword");
      expect(pressedIn(mode)).toHaveTextContent("Normal");
      fireEvent.click(within(mode).getByRole("button", { name: "Advantage" }));
      const roll = screen.getByRole("button", { name: "Roll Longsword attack with advantage" });
      expect(roll).toHaveTextContent(/^\+5ADV$/);
      fireEvent.click(roll);

      await waitFor(() => expect(posts).toHaveLength(1));
      const [post] = posts as { mode: string; dice: { kept: boolean }[] }[];
      expect(post?.mode).toBe("advantage");
      expect(post?.dice.map(({ kept }) => kept).sort()).toEqual([false, true]);
      expect(await screen.findByText(/^Longsword attack with advantage: \d+$/)).toHaveAttribute(
        "role",
        "status",
      );
    });

    it("starts on the net of what holds, and names every source, a conditional one too", async () => {
      renderRolling({
        ...derivedRecord(),
        attacks: [attack(0, 5)],
        rollEffects: effects(
          { source: "Oathbow", mode: "advantage", roll: "attack" },
          { source: "Ring", mode: "disadvantage", roll: "attack", condition: "in sunlight" },
        ),
      });
      const mode = await modeGroup("Longsword");
      expect(pressedIn(mode)).toHaveTextContent("Advantage");
      expect(mode).toHaveAccessibleDescription(
        "Oathbow: advantage; Ring: disadvantage in sunlight",
      );
    });

    it("offers a normal roll where advantage and disadvantage cancel", async () => {
      renderRolling({
        ...derivedRecord(),
        attacks: [attack(0, 5)],
        rollEffects: effects(
          { source: "Oathbow", mode: "advantage", roll: "attack" },
          { source: "Armor", mode: "disadvantage", roll: "attack" },
        ),
      });
      expect(pressedIn(await modeGroup("Longsword"))).toHaveTextContent("Normal");
      const badge = within(screen.getByRole("button", { name: "Roll Longsword attack" })).getByText(
        "ADV/DIS",
      );
      expect(badge).toHaveClass("line-through");
    });

    it("adds a held Bardic Inspiration die taken in the panel, and spends it once logged", async () => {
      const { posts, puts } = renderRolling(
        { ...derivedRecord(), attacks: [attack(0, 5)] },
        201,
        [],
        {},
        { bardicInspiration: 6 },
      );
      const inspiration = await option(longsword, "Bardic Inspiration d6");
      fireEvent.click(inspiration);
      const roll = screen.getByRole("button", { name: "Roll Longsword attack" });
      expect(roll).toHaveTextContent(/^\+5\+1d6$/);
      fireEvent.click(roll);

      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({ notation: "1d20+1d6+5" });
      await waitFor(() => expect(puts.at(-1)?.bardicInspiration).toBeNull());
    });

    it("starts a poisoned character's attack on disadvantage", async () => {
      const { posts } = renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] }, 201, [
        { name: "Poisoned", source: "XPHB" },
      ]);
      const mode = await modeGroup("Longsword");
      await waitFor(() => expect(pressedIn(mode)).toHaveTextContent("Disadvantage"));
      expect(mode).toHaveAccessibleDescription("Poisoned: disadvantage");
      const roll = screen.getByRole("button", { name: "Roll Longsword attack with disadvantage" });
      expect(roll).toHaveTextContent(/^\+5DIS$/);
      fireEvent.click(roll);
      await waitFor(() => expect(posts[0]?.mode).toBe("disadvantage"));
    });

    it("has no damage button on a weapon with no damage", async () => {
      renderRolling({ ...derivedRecord(), attacks: [{ ...attack(0, 5), damage: null }] });
      await screen.findByRole("button", { name: "Roll Longsword attack" });
      expect(longsword().queryByRole("button", { name: /damage$/ })).toBeNull();
    });

    it("hands the recorded entry to the layout and announces the total without moving focus", async () => {
      const { onRolled } = renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] });
      const button = await screen.findByRole("button", { name: "Roll Longsword damage" });
      button.focus();
      fireEvent.click(button);
      await waitFor(() => expect(onRolled).toHaveBeenCalledWith(logged));
      expect(await screen.findByText(/^Longsword damage: \d+$/)).toHaveAttribute("role", "status");
      expect(button).toHaveFocus();
    });

    it("announces a roll the server could not record as not logged", async () => {
      renderRolling({ ...derivedRecord(), attacks: [attack(0, 5)] }, 500);
      fireEvent.click(await screen.findByRole("button", { name: "Roll Longsword attack" }));
      expect(await screen.findByText(/^Longsword attack: \d+, not logged$/)).toBeInTheDocument();
    });

    it("shows no roll button where no character is open to record to", async () => {
      renderAttacks({ ...derivedRecord(), attacks: [attack(0, 5)] });
      await screen.findByRole("rowheader", { name: "Longsword" });
      expect(screen.queryByRole("button", { name: /^Roll / })).toBeNull();
    });
  });

  describe("while Polymorphed", () => {
    // The fields the attacks and statistics read are upstream's own, at the pinned tag.
    const COMBAT = { ac: [12], cr: "7", speed: { walk: 40 } };
    const SCORES = { str: 23, dex: 14, con: 18, int: 7, wis: 12, cha: 7 };
    const giantApe = {
      type: "monster",
      name: "Giant Ape",
      source: "MM",
      edition: "classic" as const,
      json: {
        ...SCORES,
        ...COMBAT,
        action: [
          { name: "Multiattack", entries: ["The ape makes two fist attacks."] },
          {
            name: "Fist",
            entries: ["{@atk mw} {@hit 9} to hit. {@h}22 ({@damage 3d10 + 6}) bludgeoning damage."],
          },
          {
            name: "Rock",
            entries: ["{@atk rw} {@hit 9} to hit. {@h}30 ({@damage 7d6 + 6}) bludgeoning damage."],
          },
        ],
      },
    };
    const giantSpider = {
      type: "monster",
      name: "Giant Spider",
      source: "XMM",
      edition: "one" as const,
      json: {
        ...SCORES,
        ...COMBAT,
        action: [
          {
            name: "Bite",
            entries: [
              "{@atkr m} {@hit 5}, reach 5 ft. {@h}7 ({@damage 1d8 + 3}) Piercing damage plus 7 ({@damage 2d6}) Poison damage.",
            ],
          },
        ],
      },
    };

    /** Each row's name, bonus and damage, leaving out the roll controls. */
    const listed = () =>
      rows()
        .filter((row) => within(row).queryByRole("rowheader"))
        .map((row) =>
          [within(row).getByRole("rowheader"), ...within(row).getAllByRole("cell").slice(0, 2)].map(
            (cell) => cell.textContent,
          ),
        );

    function renderPolymorphed(
      monster: typeof giantApe | typeof giantSpider,
      held: Partial<CharacterState> = {},
      character: CharacterRecord = vex(),
      derived: Partial<CharacterDerived> = {},
      spells: Record<string, unknown>[] = [],
    ) {
      const posts: Record<string, unknown>[] = [];
      const writes: string[] = [];
      const play = stateRecord();
      const form = { name: monster.name, source: monster.source };
      const state = { ...play, state: { ...play.state, polymorph: form, ...held } };
      const listed: Record<string, unknown> = {
        "/api/characters/1/inventory": { items: [{ name: "Longsword" }] },
        "/api/characters/1/spells": { spells },
      };
      vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method && init.method !== "GET") writes.push(`${init.method} ${url}`);
        if (String(url) === "/api/characters/1/rolls") {
          posts.push(JSON.parse(String(init?.body)));
          return Response.json({ id: posts.length, characterId: "1", total: 9, dice: [] });
        }
        return Response.json(listed[String(url)] ?? state);
      });
      const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
      client.setQueryData(characterKey("1"), character);
      client.setQueryData(characterStateKey("1"), state);
      client.setQueryData(monsterRowQuery(form).queryKey, monster);
      render(
        <QueryClientProvider client={client}>
          <RollingFor value="1">
            <Attacks
              character={character}
              derived={{
                ...derivedRecord(),
                attacks: [attack(0, 5)],
                unarmedStrike,
                weaponMasteryLimit: { computed: 1, manual: null, terms: [] },
                rollEffects: {
                  computed: [{ source: "Oathbow", mode: "advantage", roll: "attack" }],
                  manual: null,
                  terms: [],
                },
                ...derived,
              }}
            />
          </RollingFor>
        </QueryClientProvider>,
      );
      const endForm = () =>
        act(() => {
          client.setQueryData(characterStateKey("1"), play);
        });
      return { posts, writes, endForm };
    }

    it("lists and rolls the form's attacks in place of the character's own", async () => {
      const { posts } = renderPolymorphed(giantApe, {
        temporaryModifiers: [
          { name: "Bless", target: { kind: "attackRolls" }, amount: 1, endsOn: null },
        ],
      });

      await screen.findByRole("rowheader", { name: "Fist" });
      expect(listed()).toEqual([
        ["Fist", "+10, from Giant Ape", "3d10+6 bludgeoning"],
        ["Rock", "+10, from Giant Ape", "7d6+6 bludgeoning"],
      ]);
      fireEvent.click(screen.getByRole("button", { name: "Roll Fist attack" }));
      fireEvent.click(screen.getByRole("button", { name: "Roll Fist damage" }));

      await waitFor(() => expect(posts).toHaveLength(2));
      expect(posts.map((post) => [post.label, post.notation, post.type, post.origin])).toEqual([
        ["Fist attack", "1d20+10", "attack", "Fist"],
        ["Fist damage", "3d10+6", "damage", "Fist"],
      ]);
    });

    it("opens a form attack's breakdown with the advantage and disadvantage on it", async () => {
      renderPolymorphed(giantApe, { conditions: [{ name: "Poisoned", source: "XPHB" }] });

      fireEvent.click(await screen.findByRole("button", { name: "Fist attack breakdown" }));
      const breakdown = screen.getByRole("group", { name: "Fist attack breakdown" });
      expect(within(breakdown).getByText("Poisoned")).toBeVisible();
      expect(breakdown).toHaveTextContent("Roll modeDisadvantageDIS");
    });

    it("opens a form attack's damage breakdown: the stat block's dice and bonus, with no override", async () => {
      renderPolymorphed(giantApe);

      fireEvent.click(await screen.findByRole("button", { name: "Fist damage breakdown" }));
      const breakdown = screen.getByRole("group", { name: "Fist damage breakdown" });
      const [dice, modifier] = within(breakdown).getAllByRole("heading");
      expect(dice?.closest("section")).toHaveTextContent(
        /^Damage dice3d10Giant Ape3d10 bludgeoning$/,
      );
      expect(modifier?.closest("section")).toHaveTextContent(/^Damage modifier\+6Giant Ape\+6$/);
      expect(within(breakdown).queryByRole("textbox")).toBeNull();
    });

    it("lists each part of a form attack's damage with its type, and tells their bonuses apart", async () => {
      renderPolymorphed(giantSpider);

      fireEvent.click(await screen.findByRole("button", { name: "Bite damage breakdown" }));
      const breakdown = screen.getByRole("group", { name: "Bite damage breakdown" });
      const [dice, modifier] = within(breakdown).getAllByRole("heading");
      expect(dice?.closest("section")).toHaveTextContent(
        /^Damage dice1d8\+2d6Giant Spider1d8 piercingGiant Spider2d6 poison$/,
      );
      expect(modifier?.closest("section")).toHaveTextContent(
        /^Damage modifier\+3Giant Spider, piercing\+3$/,
      );
    });

    it("leaves the damage modifier column out of a form attack with no flat bonus", async () => {
      renderPolymorphed({
        ...giantApe,
        json: {
          ...giantApe.json,
          action: [
            {
              name: "Fist",
              entries: ["{@atk mw} {@hit 9} to hit. {@h}16 ({@damage 3d10}) bludgeoning damage."],
            },
          ],
        },
      });

      fireEvent.click(await screen.findByRole("button", { name: "Fist damage breakdown" }));
      const breakdown = screen.getByRole("group", { name: "Fist damage breakdown" });
      expect(
        within(breakdown)
          .getAllByRole("heading")
          .map((h) => h.textContent),
      ).toEqual(["Damage dice3d10"]);
    });

    it("lists a Wild Shape beast's attacks in place of the druid's own, in either edition", async () => {
      const own = vex();
      const classic = {
        ...own,
        edition: "classic" as const,
        definition: { ...own.definition, edition: "classic" as const },
      };
      const shape = { name: giantSpider.name, source: giantSpider.source };
      renderPolymorphed(giantSpider, { polymorph: null, wildShape: shape }, classic);

      await screen.findByRole("rowheader", { name: "Bite" });
      expect(listed()).toEqual([
        ["Bite", "+5, from Giant Spider", "1d8+3 piercing plus 2d6 poison"],
      ]);
      cleanup();

      renderPolymorphed(giantSpider, { polymorph: null, wildShape: shape });
      await screen.findByRole("rowheader", { name: "Bite" });
      expect(screen.queryByRole("rowheader", { name: /^Unarmed Strike/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("rowheader", { name: "Longsword" })).not.toBeInTheDocument();
    });

    it("keeps the character's own attacks in a collapsed group, dimmed and locked", async () => {
      const { posts } = renderPolymorphed(giantApe);
      const group = await screen.findByRole("button", {
        name: /'s attacks, unavailable while polymorphed \(3\)$/,
      });

      expect(group).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("rowheader", { name: "Longsword" })).toBeNull();
      fireEvent.click(group);

      expect(group).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByText(/^Polymorph melds .*'s gear into the form\./)).toBeVisible();
      expect(screen.getByRole("rowheader", { name: "Longsword" }).closest("tbody")).toHaveClass(
        "opacity-50",
      );
      expect(screen.getByRole("button", { name: /^Roll Longsword attack/ })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Roll Longsword damage" })).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: /^Roll Longsword attack/ }));
      expect(posts).toEqual([]);
      expect(screen.getByRole("button", { name: "Roll Fist attack" })).toBeEnabled();
    });

    it("names a 2014 Wild Shape beast in the group of the druid's attacks", async () => {
      const own = vex();
      const classic = {
        ...own,
        edition: "classic" as const,
        definition: { ...own.definition, edition: "classic" as const },
      };
      const shape = { name: giantSpider.name, source: giantSpider.source };
      renderPolymorphed(giantSpider, { polymorph: null, wildShape: shape }, classic);

      fireEvent.click(
        await screen.findByRole("button", {
          name: /'s attacks, unavailable as Giant Spider \(3\)$/,
        }),
      );
      expect(
        screen.getByText(/^Giant Spider can't wield a weapon or cast\. These return when/),
      ).toBeVisible();
    });

    it("keeps the spell attack of a class Beast Spells reaches out of the locked group", async () => {
      const own = vex();
      const classic = {
        ...own,
        edition: "classic" as const,
        definition: { ...own.definition, edition: "classic" as const },
      };
      const shape = { name: giantSpider.name, source: giantSpider.source };
      renderPolymorphed(giantSpider, { polymorph: null, wildShape: shape }, classic, {
        beastSpells: "classic",
        spellcasting: derivedRecord().spellcasting.flatMap((warlock) => [
          warlock,
          { ...warlock, class: { name: "Druid", source: "PHB" } },
        ]),
      });

      expect(await screen.findByRole("rowheader", { name: /^Druid spell attack/ })).toBeVisible();
      fireEvent.click(
        screen.getByRole("button", { name: /'s attacks, unavailable as Giant Spider \(3\)$/ }),
      );
      expect(
        screen.getByText(
          /^Giant Spider can't wield a weapon or cast what Beast Spells leaves out\. These return/,
        ),
      ).toBeVisible();
      expect(
        screen.getByRole("rowheader", { name: /^Warlock spell attack/ }).closest("tbody"),
      ).toHaveClass("opacity-50");
    });

    it("keeps the ready spells of a class Beast Spells reaches out of the locked group, and counts the rest in it", async () => {
      const own = vex();
      const classic = {
        ...own,
        edition: "classic" as const,
        definition: { ...own.definition, edition: "classic" as const },
      };
      const shape = { name: giantSpider.name, source: giantSpider.source };
      const druid = { name: "Druid", source: "PHB" };
      const casters = derivedRecord().spellcasting;
      const cantrip = (name: string, origin: { name: string; source: string }) => ({
        resolved: true,
        name,
        source: "PHB",
        prepared: false,
        level: 0,
        school: "V",
        concentration: false,
        ritual: false,
        entries: [],
        origin,
      });
      renderPolymorphed(
        giantSpider,
        { polymorph: null, wildShape: shape },
        classic,
        {
          beastSpells: "classic",
          spellcasting: [...casters, ...casters.map((caster) => ({ ...caster, class: druid }))],
        },
        [
          cantrip("Shillelagh", druid),
          cantrip("Eldritch Blast", { name: "Warlock", source: "XPHB" }),
        ],
      );

      expect(await screen.findByRole("button", { name: "Shillelagh" })).toBeEnabled();
      expect(screen.queryByRole("button", { name: "Eldritch Blast" })).toBeNull();
      fireEvent.click(
        screen.getByRole("button", { name: /'s attacks, unavailable as Giant Spider \(4\)$/ }),
      );
      expect(screen.getByRole("button", { name: "Eldritch Blast" }).closest("tbody")).toHaveClass(
        "opacity-50",
      );
    });

    it("doubles the dice of the next damage roll of the row that scored a critical hit, once", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.99);
      const { posts } = renderPolymorphed(giantApe);
      const fist = () => within(screen.getByRole("rowheader", { name: "Fist" }).closest("tr")!);
      fireEvent.click(await screen.findByRole("button", { name: "Roll Fist attack" }));
      expect(await fist().findByText("Critical hit")).toBeVisible();
      expect(screen.getByRole("button", { name: "Roll Fist damage" })).toHaveTextContent(/CRIT$/);

      fireEvent.click(screen.getByRole("button", { name: "Roll Rock damage" }));
      await waitFor(() => expect(posts).toHaveLength(2));
      fireEvent.click(screen.getByRole("button", { name: "Roll Fist damage" }));
      await waitFor(() => expect(posts).toHaveLength(3));
      fireEvent.click(screen.getByRole("button", { name: "Roll Fist damage" }));
      await waitFor(() => expect(posts).toHaveLength(4));

      expect(
        posts.slice(1).map((post) => [post.label, post.critical, (post.dice as []).length]),
      ).toEqual([
        ["Rock damage", false, 7],
        ["Fist damage", true, 6],
        ["Fist damage", false, 3],
      ]);
      expect(fist().queryByText("Critical hit")).toBeNull();
    });

    it("lists a hit's flat damage and offers no damage roll for it", async () => {
      const cat = {
        ...giantApe,
        name: "Cat",
        json: {
          ...SCORES,
          ...COMBAT,
          action: [
            {
              name: "Claws",
              entries: ["{@atk mw} {@hit 0} to hit, reach 5 ft. {@h}1 slashing damage."],
            },
          ],
        },
      };
      renderPolymorphed(cat);

      await screen.findByRole("rowheader", { name: "Claws" });
      expect(listed()).toEqual([["Claws", "+0, from Cat", "1 slashing"]]);
      expect(screen.getByRole("button", { name: "Roll Claws attack" })).toBeVisible();
      expect(screen.queryByRole("button", { name: "Roll Claws damage" })).toBeNull();
    });

    it("offers no roll options on a form's attacks once rolling is off", async () => {
      setRolling(false);
      renderPolymorphed(giantApe);

      await screen.findByRole("rowheader", { name: "Fist" });
      expect(screen.queryByRole("button", { name: /roll options( \(\d+ on\))?$/ })).toBeNull();
    });

    it("rolls with a condition another creature put on the character, not its own features' effects", async () => {
      renderPolymorphed(giantApe, { conditions: [{ name: "Poisoned", source: "XPHB" }] });

      expect(pressedIn(await modeGroup("Fist"))).toHaveTextContent("Disadvantage");
    });

    it("lists the character's own attacks and mastery picks again once a 2024 form ends, writing nothing", async () => {
      const { posts, writes, endForm } = renderPolymorphed(giantSpider);

      await screen.findByRole("rowheader", { name: "Bite" });
      expect(screen.queryByRole("heading", { name: "Weapon mastery" })).toBeNull();
      expect(listed()).toEqual([
        ["Bite", "+5, from Giant Spider", "1d8+3 piercing plus 2d6 poison"],
      ]);
      fireEvent.click(screen.getByRole("button", { name: "Roll Bite damage" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({ notation: "1d8+2d6+3" });

      endForm();
      await screen.findByRole("rowheader", { name: "Longsword" });
      expect(screen.queryByRole("button", { name: /unavailable/ })).toBeNull();
      expect(screen.getByRole("heading", { name: "Weapon mastery" })).toBeVisible();
      expect(listed().map(([name]) => name)).toEqual([
        "Longsword",
        "Unarmed Strike",
        "Warlock spell attack",
      ]);
      fireEvent.click(screen.getByRole("button", { name: /^Roll Longsword attack/ }));
      await waitFor(() => expect(posts).toHaveLength(2));
      expect(posts[1]).toMatchObject({ notation: "1d20+5" });
      expect(writes).toEqual(["POST /api/characters/1/rolls", "POST /api/characters/1/rolls"]);
    });
  });

  describe("the spells the character has ready", () => {
    const spell = (fields: Record<string, unknown>) => ({
      resolved: true,
      source: "PHB",
      prepared: false,
      level: 0,
      school: "V",
      concentration: false,
      ritual: false,
      entries: [`${fields.name} rules text.`],
      ...fields,
    });
    const spells = [
      spell({
        name: "Eldritch Blast",
        attack: true,
        damageDice: "1d10",
        damageTypes: ["force"],
        damageTiers: [{ level: 5, dice: "2d10" }],
      }),
      spell({
        name: "Burning Hands",
        level: 1,
        prepared: true,
        saves: ["dex"],
        damageDice: "3d6",
        damageUpcast: "1d6",
        damageTypes: ["fire"],
      }),
      spell({ name: "Sleep", level: 1 }),
      spell({ name: "Shield", level: 1, prepared: true }),
      spell({ name: "Fly", level: 3, prepared: true, fromItem: "Winged Boots" }),
      spell({ name: "Misty Step", level: 2, prepared: true, granted: true, fromGrantor: "Fey" }),
    ];
    const preparing = (derived: CharacterDerived): CharacterDerived => ({
      ...derived,
      spellcasting: derived.spellcasting.map((caster) => ({
        ...caster,
        saveDc: { computed: 13, manual: null, terms: [] },
        preparedSpells: { computed: 2, manual: null, terms: [] },
      })),
      spellSlots: [{ level: 1, total: { computed: 2, manual: null, terms: [] } }],
      pactSlots: null,
      spellModifiers: [
        {
          source: "Agonizing Blast",
          on: "damage",
          bonus: 3,
          plusSlotLevel: false,
          dice: null,
          spells: { spell: "Eldritch Blast" },
          offer: null,
        },
      ],
    });

    function renderSpells(derived = preparing(derivedRecord()), listed = spells) {
      const posts: Record<string, unknown>[] = [];
      const play = stateRecord();
      const base = stubFetchByUrl({
        "/api/characters/1/inventory": { items: [{ name: "Longsword" }] },
        "/api/characters/1/state": play,
        "/api/characters/1/spells": { spells: listed },
      });
      vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
        if (String(url) !== "/api/characters/1/rolls") return base(url, init);
        posts.push(JSON.parse(String(init?.body)));
        return new Response("{}", { status: 500 });
      });
      const client = new QueryClient();
      client.setQueryData(characterKey("1"), vex());
      render(
        <QueryClientProvider client={client}>
          <RollingFor value="1">
            <Attacks character={vex()} derived={derived} />
          </RollingFor>
        </QueryClientProvider>,
      );
      return { posts };
    }

    it("lists each ready spell by level after the class's spell attack, with its attack or save and damage", async () => {
      renderSpells();

      await screen.findByRole("button", { name: "Eldritch Blast" });
      expect(screen.getByRole("heading", { level: 4, name: "1st Level" })).toBeVisible();
      expect(screen.queryByRole("columnheader", { name: "1st Level" })).toBeNull();
      const cells = (row: HTMLElement) =>
        [...(row as HTMLTableRowElement).cells].map(
          (cell, i) => (i === 0 ? (cell.firstElementChild ?? cell) : cell).textContent,
        );
      expect(
        rows()
          .slice(1)
          .map((row) => cells(row).slice(0, 3)),
      ).toEqual([
        ["Unarmed Strike", "+1", "1d1-1 bludgeoning"],
        ["Warlock spell attack", "+5", "—None"],
        ["Cantrips"],
        ["Eldritch Blast", "+5", "1d10+3 force"],
        ["1st Level"],
        ["Burning Hands", "DC 13 DEX", "3d6 fire"],
        ["Shield", "—None", "—None"],
      ]);
    });

    it("opens a ready spell attack's breakdown with the advantage and disadvantage on it", async () => {
      renderSpells({
        ...preparing(derivedRecord()),
        rollEffects: {
          computed: [{ source: "Oathbow", mode: "disadvantage", roll: "attack" }],
          manual: null,
          terms: [],
        },
      });

      fireEvent.click(
        await screen.findByRole("button", { name: "Eldritch Blast attack breakdown" }),
      );
      const breakdown = screen.getByRole("group", { name: "Eldritch Blast attack breakdown" });
      expect(within(breakdown).getByText("Oathbow")).toBeVisible();
      expect(breakdown).toHaveTextContent("Roll modeDisadvantageDIS");
    });

    it("offers no spell attack info where the bonus has no terms and no effect applies", async () => {
      const derived = preparing(derivedRecord());
      renderSpells({
        ...derived,
        spellcasting: derived.spellcasting.map((caster) => ({
          ...caster,
          attackBonus: { computed: 5, manual: null, terms: [] },
        })),
      });

      await screen.findByRole("rowheader", { name: /^Eldritch Blast/ });
      expect(screen.queryByRole("button", { name: "Eldritch Blast attack breakdown" })).toBeNull();
    });

    it("offers no roll options on a spell row once rolling is off", async () => {
      setRolling(false);
      renderSpells();

      await screen.findByRole("rowheader", { name: /^Eldritch Blast/ });
      expect(screen.queryByRole("button", { name: /roll options( \(\d+ on\))?$/ })).toBeNull();
    });

    it("keeps a spell's die apart from two damage types, and counts a cantrip's beams", async () => {
      renderSpells(preparing(derivedRecord()), [
        spell({ ...spells[0], beamTiers: [{ level: 1, count: 2 }] }),
        spell({
          name: "Ice Storm",
          level: 1,
          prepared: true,
          saves: ["dex"],
          damageDice: "2d8",
          damageTypes: ["bludgeoning", "cold"],
        }),
      ]);

      const row = (name: string) =>
        within(screen.getByRole("row", { name: new RegExp(`^${name}`) })).getAllByRole("cell");
      await screen.findByRole("button", { name: "Ice Storm" });
      expect(row("Ice Storm")[1]).toHaveTextContent(/^2d8 bludgeoning, cold$/);
      expect(row("Eldritch Blast")[1]).toHaveTextContent(/^1d10\+3 force · 2 beams$/);
    });

    it("opens a spell's damage breakdown: its dice with their type, and its flat bonus with its source", async () => {
      renderSpells();
      fireEvent.click(
        await screen.findByRole("button", { name: "Eldritch Blast damage breakdown" }),
      );
      const popover = screen.getByRole("group", { name: "Eldritch Blast damage breakdown" });
      const [dice, modifier] = within(popover).getAllByRole("heading");
      expect(dice?.closest("section")).toHaveTextContent(
        /^Damage dice1d10Eldritch Blast1d10 force$/,
      );
      expect(modifier?.closest("section")).toHaveTextContent(
        /^Damage modifier\+3Agonizing Blast\+3$/,
      );
      expect(within(popover).queryByRole("textbox")).toBeNull();
    });

    it("keeps a spell's die apart from two damage types in its damage breakdown", async () => {
      renderSpells(preparing(derivedRecord()), [
        spell({
          name: "Ice Storm",
          level: 4,
          prepared: true,
          saves: ["dex"],
          damageDice: "2d8",
          damageTypes: ["bludgeoning", "cold"],
        }),
      ]);
      fireEvent.click(await screen.findByRole("button", { name: "Ice Storm damage breakdown" }));
      const popover = screen.getByRole("group", { name: "Ice Storm damage breakdown" });
      expect(within(popover).getAllByRole("heading")[0]?.closest("section")).toHaveTextContent(
        /^Damage dice2d8Ice Storm2d8 · bludgeoning, cold$/,
      );
    });

    it("lists the dice an always-on bonus adds, with its source, in a spell's damage breakdown", async () => {
      const derived = preparing(derivedRecord());
      renderSpells({
        ...derived,
        spellModifiers: [
          ...derived.spellModifiers,
          {
            source: "Hex Bond",
            on: "damage",
            bonus: 0,
            plusSlotLevel: false,
            dice: "1d6",
            spells: { spell: "Eldritch Blast" },
            offer: null,
          },
        ],
      });
      fireEvent.click(
        await screen.findByRole("button", { name: "Eldritch Blast damage breakdown" }),
      );
      const popover = screen.getByRole("group", { name: "Eldritch Blast damage breakdown" });
      expect(within(popover).getAllByRole("heading")[0]?.closest("section")).toHaveTextContent(
        /^Damage dice1d10\+1d6Eldritch Blast1d10 forceHex Bond1d6$/,
      );
    });

    it("leaves the damage modifier column out of a spell's breakdown with no flat bonus", async () => {
      renderSpells();
      fireEvent.click(
        await screen.findByRole("button", { name: "Burning Hands damage breakdown" }),
      );
      const popover = screen.getByRole("group", { name: "Burning Hands damage breakdown" });
      expect(
        within(popover)
          .getAllByRole("heading")
          .map((h) => h.textContent),
      ).toEqual(["Damage dice3d6"]);
    });

    it("marks a spell's damage critical after a natural 20 on its attack", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.99);
      renderSpells();
      const damage = await screen.findByRole("button", {
        name: "Roll Eldritch Blast damage (Agonizing Blast)",
      });
      expect(damage).not.toHaveTextContent(/CRIT$/);
      fireEvent.click(screen.getByRole("button", { name: "Roll Eldritch Blast attack" }));
      await waitFor(() => expect(damage).toHaveTextContent(/CRIT$/));
    });

    it("rolls a spell's attack and its damage with the bonuses that always apply", async () => {
      const { posts } = renderSpells();
      fireEvent.click(await screen.findByRole("button", { name: "Roll Eldritch Blast attack" }));
      fireEvent.click(
        screen.getByRole("button", { name: "Roll Eldritch Blast damage (Agonizing Blast)" }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Roll Burning Hands damage" }));

      await waitFor(() => expect(posts).toHaveLength(3));
      expect(posts.map((post) => [post.label, post.notation, post.type, post.origin])).toEqual([
        ["Eldritch Blast attack", "1d20+5", "spell-attack", "Eldritch Blast"],
        ["Eldritch Blast damage (Agonizing Blast)", "1d10+3", "spell-damage", "Eldritch Blast"],
        ["Burning Hands damage", "3d6", "spell-damage", "Burning Hands"],
      ]);
      expect(screen.queryByRole("button", { name: "Roll Burning Hands attack" })).toBeNull();
    });

    it("rolls each beam's damage on its own, doubling every beam's dice after a natural 20", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.99);
      const { posts } = renderSpells(preparing(derivedRecord()), [
        spell({ ...spells[0], beamTiers: [{ level: 1, count: 2 }] }),
      ]);
      fireEvent.click(await screen.findByRole("button", { name: "Roll Eldritch Blast attack" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      fireEvent.click(
        screen.getByRole("button", {
          name: "Roll Eldritch Blast damage, 2 beams (Agonizing Blast)",
        }),
      );

      await waitFor(() => expect(posts).toHaveLength(3));
      expect(posts.slice(1).map((post) => [post.label, post.notation, post.critical])).toEqual([
        ["Eldritch Blast damage, beam 1 (Agonizing Blast)", "1d10+3", true],
        ["Eldritch Blast damage, beam 2 (Agonizing Blast)", "1d10+3", true],
      ]);
      await waitFor(() =>
        expect(
          screen.getByText(
            /^Eldritch Blast damage, 2 beams \(Agonizing Blast\) as a critical hit:/,
          ),
        ).toHaveTextContent("beam 1 23, not logged, beam 2 23, not logged"),
      );
    });

    it("ignores a click on the damage dice while the beams roll, then rolls again once they settle", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0);
      const { posts } = renderSpells(preparing(derivedRecord()), [
        spell({ ...spells[0], beamTiers: [{ level: 1, count: 2 }] }),
      ]);
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const answer = globalThis.fetch;
      vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
        if (String(url).endsWith("/rolls")) await held;
        return answer(url, init);
      });
      const dice = await screen.findByRole("button", {
        name: "Roll Eldritch Blast damage, 2 beams (Agonizing Blast)",
      });
      fireEvent.click(dice);
      fireEvent.click(dice);
      expect(dice).toHaveAttribute("aria-disabled", "true");
      release();

      await waitFor(() => expect(dice).not.toHaveAttribute("aria-disabled"));
      expect(posts.map((post) => post.label)).toEqual([
        "Eldritch Blast damage, beam 1 (Agonizing Blast)",
        "Eldritch Blast damage, beam 2 (Agonizing Blast)",
      ]);
      expect(
        screen.getByText(/^Eldritch Blast damage, 2 beams \(Agonizing Blast\):/),
      ).toHaveTextContent(/: beam 1 4, not logged, beam 2 4, not logged$/);
      fireEvent.click(dice);
      await waitFor(() => expect(posts).toHaveLength(4));
    });

    it("makes the damage dice available again when a beam's notation does not parse", async () => {
      const { posts } = renderSpells(preparing(derivedRecord()), [
        spell({ ...spells[0], damageDice: "1dx", beamTiers: [{ level: 1, count: 2 }] }),
      ]);
      const dice = await screen.findByRole("button", {
        name: "Roll Eldritch Blast damage, 2 beams (Agonizing Blast)",
      });
      fireEvent.click(dice);

      await screen.findByText(/^Eldritch Blast damage, 2 beams \(Agonizing Blast\): /);
      expect(dice).not.toHaveAttribute("aria-disabled");
      expect(posts).toHaveLength(0);
    });

    it("casts a spell from its row, offering the higher slot levels it allows", async () => {
      renderSpells({
        ...preparing(derivedRecord()),
        spellSlots: [
          { level: 1, total: { computed: 2, manual: null, terms: [] } },
          { level: 2, total: { computed: 1, manual: null, terms: [] } },
        ],
      });
      fireEvent.click(await screen.findByRole("button", { name: "Cast Burning Hands" }));

      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByText(/level 2/i)).toBeInTheDocument();
    });

    it("opens a spell's rules text from its name", async () => {
      renderSpells();
      fireEvent.click(await screen.findByRole("button", { name: "Burning Hands" }));

      const dialog = await screen.findByRole("dialog", { name: "Burning Hands" });
      expect(within(dialog).getByText("Burning Hands rules text.")).toBeVisible();
    });
  });
});
