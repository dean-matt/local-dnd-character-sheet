import {
  type CharacterDerived,
  type CharacterRecord,
  type CharacterStateRecord,
  deriveCharacter,
  entryKey,
  type ItemAbilityTrait,
} from "@dnd/character";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterKey, characterStateKey } from "../../../hooks/characterKeys.ts";
import { useReplaceCharacterState } from "../../../hooks/useReplaceCharacterState.ts";
import { characterRecord, stateRecord } from "../../../test/records.ts";
import { renderWithClient } from "../../../test/renderWithClient.tsx";
import { saveToasts } from "../../../test/saveToasts.ts";
import { OnRolled, RollingFor } from "../../rollerContext.ts";
import { SaveToasts } from "../../SaveToasts.tsx";
import { AbilitiesSection } from "./AbilitiesSection.tsx";

const WARLOCK = { name: "Warlock", source: "XPHB" };
const STEALTH = { name: "Stealth", source: "XPHB" };
const DECEPTION = { name: "Deception", source: "XPHB" };
const PERCEPTION = { name: "Perception", source: "XPHB" };
const ARCANA = { name: "Arcana", source: "XPHB" };
const FIEND = { name: "Fiend Patron", source: "XPHB" };

/** `characterRecord`'s Warlock at level 3 with a patron, two skills and two saves. */
function warlock(): CharacterRecord {
  const record = characterRecord("1", "Vex");
  return {
    ...record,
    level: 3,
    definition: {
      ...record.definition,
      levels: [{ class: WARLOCK }, { class: WARLOCK }, { class: WARLOCK, subclass: FIEND }],
      proficiencies: {
        ...record.definition.proficiencies,
        savingThrows: ["wis", "cha"],
        skills: [
          { ref: DECEPTION, level: "proficient" },
          { ref: STEALTH, level: "expertise" },
        ],
      },
    },
  };
}

function derivedFor(
  record: CharacterRecord,
  itemAbilities = new Map<string, ItemAbilityTrait>(),
): CharacterDerived {
  return deriveCharacter(record.definition, {
    hitDice: new Map([[entryKey(WARLOCK), 8]]),
    spellcastingAbilities: new Map([[entryKey(WARLOCK), "cha"]]),
    casterTables: new Map(),
    skills: [
      { ref: STEALTH, ability: "dex" },
      { ref: DECEPTION, ability: "cha" },
      { ref: PERCEPTION, ability: "wis" },
      { ref: ARCANA, ability: "int" },
    ],
    sizes: ["medium"],
    speed: { walk: 30, fly: 40 },
    armor: new Map(),
    weights: new Map([...itemAbilities.keys()].map((key) => [key, 0])),
    weapons: new Map(),
    raceDefenses: { resist: [], resistChoice: [], immune: [], conditionImmune: [], vulnerable: [] },
    raceSenses: [],
    itemSenses: new Map(),
    itemSkills: new Map(),
    itemDefenses: new Map(),
    itemAbilities,
    itemBonuses: new Map(),
    itemAdvantages: new Map(),
    armorBurdens: new Map(),
    ammunition: new Map(),
    containers: new Map(),
    featGrants: new Map(),
    homebrewFeatures: new Map(),
    homebrewGranted: [],
    homebrewEffects: new Map(),
    weaponMasteryKinds: new Map(),
    classResources: new Map(),
  });
}

function renderSection(
  record = warlock(),
  derived = derivedFor(record),
  exhaustion = 0,
  conditions: string[] = [],
) {
  stubRules([], exhaustion, conditions);
  renderWithClient(
    <>
      <AbilitiesSection character={record} derived={derived} />
      <SaveToasts />
    </>,
  );
}

/** A row's text with the aria-hidden decoration dropped, as a screen reader reaches it. */
function spoken(element: HTMLElement): string {
  const clone = element.cloneNode(true) as HTMLElement;
  for (const hidden of clone.querySelectorAll("[aria-hidden='true']")) hidden.remove();
  return clone.textContent ?? "";
}

const card = (name: string) => within(screen.getByRole("region", { name }));

/** The list row that names `name` on `region`'s card. */
const rowOf = (region: string, name: string) =>
  card(region).getByText(name).closest("li") as HTMLElement;

/** Opens the Roll options popover of the row that rolls `roll`, and returns it. */
const optionsPanel = (roll: string) => {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${roll} roll options`) }));
  return within(screen.getByRole("group", { name: `${roll} roll options` }));
};

/** One tile's term and value together, found by the full name a screen reader speaks. */
const tile = (region: string, name: string) =>
  card(region).getAllByText(name)[0]?.closest("div") as HTMLElement;

/** The button that opens a row's terms, which follows the one that opens its detail. */
const rowButton = (region: string, name: string) =>
  within(card(region).getByText(name).closest("li") as HTMLElement)
    .getAllByRole("button")
    .at(-1) as HTMLElement;

const nameButton = (region: string, name: string) =>
  within(card(region).getByText(name).closest("li") as HTMLElement).getByRole("button", { name });

/**
 * Answers the rules lookups a modal makes, and apart from them the state read `Vitals`
 * makes, the inventory read `Attacks` makes, the homebrew skills read the Skills card makes
 * and the homebrew name reads.
 */
function stubRules(
  entries: unknown[],
  exhaustion = 0,
  conditions: string[] = [],
  summons: CharacterStateRecord["state"]["summons"] = [],
) {
  const fetchMock = vi.fn(
    async (_url: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify({ refs: [{ name: "x", source: "XPHB", entries }] })),
  );
  const reads: Record<string, unknown> = {
    "/api/characters/1/state": {
      ...stateRecord(),
      state: {
        ...stateRecord().state,
        exhaustion,
        conditions: conditions.map((name) => ({ name, source: "XPHB" })),
        summons,
      },
    },
    "/api/characters/1/inventory": { items: [] },
    "/api/characters/1/features": { groups: [] },
    "/api/homebrew/skills": [],
    "/api/homebrew/races": [],
    "/api/homebrew/classes": [],
    "/api/homebrew/backgrounds": [],
    "/api/homebrew/feats": [],
    "/api/homebrew/subclasses": [],
    "/api/homebrew/subraces": [],
    "/api/homebrew/optional-features": [],
  };
  vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
    const path = String(url);
    return path in reads ? new Response(JSON.stringify(reads[path])) : fetchMock(url, init);
  });
  return fetchMock;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("AbilitiesSection", () => {
  it("degrades until both the character and its derived block have loaded", () => {
    renderWithClient(<AbilitiesSection character={warlock()} derived={undefined} />);
    expect(screen.getByText("Abilities isn't available yet.")).toBeInTheDocument();
  });

  it("shows no feature companion or summoned creature, which the Companions section holds", async () => {
    const record = warlock();
    const value = (computed: number) => ({ computed, manual: null, terms: [] });
    const steelDefender = {
      feature: {
        name: "Steel Defender",
        source: "TCE",
        className: "Artificer",
        classSource: "TCE",
        subclass: { shortName: "Battle Smith", source: "TCE" },
        level: 3,
      },
      attackBonus: value(7),
      creatures: [
        { ref: { name: "Steel Defender", source: "TCE" }, hitPoints: value(30), hitDice: "5d8" },
      ],
    };
    const wolf = {
      id: "a",
      creature: { name: "Wolf", source: "MM" },
      hitPoints: { current: 11, maximum: 11 },
    };
    stubRules([], 0, [], [wolf]);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AbilitiesSection
          character={record}
          derived={{ ...derivedFor(record), companions: [steelDefender] }}
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("region", { name: "Saving Throws" })).toBeInTheDocument();
    await waitFor(() => expect(client.getQueryData(characterStateKey("1"))).toBeDefined());
    expect(screen.queryByRole("region", { name: "Steel Defender" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Wolf" })).not.toBeInTheDocument();
    expect(screen.queryByText("Summoned Creatures")).not.toBeInTheDocument();
  });

  it("reads each ability as its name, an editable score and a signed modifier", () => {
    renderSection();

    expect(screen.getByRole("textbox", { name: "Strength score" })).toHaveValue("8");
    expect(screen.getByRole("textbox", { name: "Strength score" })).toHaveAttribute(
      "inputmode",
      "numeric",
    );
    expect(spoken(tile("Ability Scores", "Strength"))).toContain("Strength score-1");
    expect(screen.getByRole("textbox", { name: "Charisma score" })).toHaveValue("17");
    expect(spoken(tile("Ability Scores", "Charisma"))).toContain("Charisma score+3");
    const strength = within(tile("Ability Scores", "Strength"));
    expect(strength.queryByRole("button", { name: /^Roll Strength check/ })).toBeNull();
    expect(strength.queryByRole("button", { name: /roll options/ })).toBeNull();
  });

  it.each(["1e1", "0x1E", "+5"])(
    "refuses %s rather than saving the number it spells",
    async (raw) => {
      renderSection();

      const score = screen.getByRole("textbox", { name: "Strength score" });
      fireEvent.change(score, { target: { value: raw } });
      fireEvent.blur(score);

      expect(
        await saveToasts().findByText("Strength score: A score is a whole number from 1 to 30."),
      ).toBeInTheDocument();
    },
  );

  it("toasts a refused score, naming the ability and keeping what was typed, and adds nothing to the card", async () => {
    renderSection();

    const score = screen.getByRole("textbox", { name: "Strength score" });
    fireEvent.change(score, { target: { value: "31" } });
    fireEvent.blur(score);

    expect(
      await saveToasts().findByText("Strength score: A score is a whole number from 1 to 30."),
    ).toBeInTheDocument();
    expect(score).toHaveValue("31");
    expect(score).toHaveAttribute("aria-invalid", "true");
    expect(card("Ability Scores").queryByText(/A score is/)).not.toBeInTheDocument();
  });

  it("shows a score through its increases, and saves an edit to the base beneath them, kept within 1 to 30", async () => {
    const base = warlock();
    const record: CharacterRecord = {
      ...base,
      definition: {
        ...base.definition,
        abilityIncreases: [{ ability: "str", amount: 2, grantedBy: "race" }],
      },
    };
    stubRules([]);
    const reads = fetch;
    let saved: CharacterRecord["definition"] | undefined;
    vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== "PUT") return reads(url, init);
      saved = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ ...record, definition: saved }));
    });
    const client = new QueryClient();
    client.setQueryData(characterKey(record.id), record);
    render(
      <QueryClientProvider client={client}>
        <AbilitiesSection character={record} derived={derivedFor(record)} />
        <SaveToasts />
      </QueryClientProvider>,
    );

    const score = screen.getByRole("textbox", { name: "Strength score" });
    expect(score).toHaveValue("10");
    fireEvent.change(score, { target: { value: "2" } });
    fireEvent.blur(score);
    expect(
      await saveToasts().findByText(
        "Strength score: With +2 from increases, a score is a whole number from 3 to 32.",
      ),
    ).toBeInTheDocument();
    expect(saved).toBeUndefined();

    fireEvent.change(score, { target: { value: "13" } });
    fireEvent.blur(score);

    await waitFor(() => expect(saved?.abilityScores.str).toBe(11));
    expect(saved?.abilityIncreases).toEqual(record.definition.abilityIncreases);
  });

  it("lists a concentration save beside the saves only while the derived block has one", () => {
    const record = warlock();
    const derived = derivedFor(record);
    renderSection(record, derived);
    expect(card("Saving Throws").queryByText("Concentration")).toBeNull();
    cleanup();

    renderSection(record, {
      ...derived,
      concentrationSave: {
        computed: 4,
        manual: null,
        terms: [{ label: "Constitution", value: 4 }],
      },
    });
    expect(card("Saving Throws").getByText("Concentration")).toBeVisible();
  });

  it("takes each modifier from the derived block, not from the score", () => {
    const record = warlock();
    const derived = derivedFor(record);
    renderSection(record, {
      ...derived,
      abilityModifiers: {
        ...derived.abilityModifiers,
        dex: { computed: 3, manual: null, terms: [] },
      },
    });

    expect(within(tile("Ability Scores", "Dexterity")).getByText("+3")).toBeVisible();
  });

  const AMULET = { name: "Amulet of Health", source: "DMG" };
  it.each([
    ["a static score", { static: { con: 19 } }, {}, "set by Amulet of Health"],
    ["a capped bonus", { bonus: { con: 2 }, max: 20 }, {}, "set by Amulet of Health"],
    ["a plain bonus", { bonus: { con: 2 } }, {}, "set by Amulet of Health"],
    ["an override", {}, { "abilityScores.con": 18 }, "overridden"],
  ])(
    "draws a read-only box with an info icon naming the reason where %s holds the score, and never saves from it",
    async (_, trait, overrides, reason) => {
      const base = warlock();
      const record: CharacterRecord = {
        ...base,
        definition: {
          ...base.definition,
          overrides,
          inventory: [{ ref: AMULET, quantity: 1, carried: true, equipped: true, attuned: true }],
        },
      };
      const items = new Map<string, ItemAbilityTrait>([
        [
          entryKey(AMULET),
          { name: AMULET.name, requiresAttunement: true, static: {}, bonus: {}, ...trait },
        ],
      ]);
      const put = vi.fn();
      renderSection(record, derivedFor(record, items));
      const reads = fetch;
      vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "PUT") put();
        return reads(url, init);
      });

      const box = screen.getByRole("textbox", { name: "Constitution score" });
      expect(box).toHaveAttribute("readonly");
      expect(box).toHaveAccessibleDescription(
        `${reason}; change it with Score override in the details`,
      );
      const constitution = within(tile("Ability Scores", "Constitution"));
      expect(constitution.queryByText(reason)).not.toBeInTheDocument();
      const info = constitution.getByRole("button", {
        name: "Why the Constitution score is locked",
      });
      expect(info).toBeVisible();
      fireEvent.click(info);
      const note = constitution.getByRole("group", { name: "Constitution score" });
      expect(within(note).getByRole("heading")).toHaveTextContent(/^Locked$/);
      expect(within(note).getByRole("paragraph")).toHaveTextContent(reason);
      box.focus();
      expect(box).toHaveFocus();
      fireEvent.change(box, { target: { value: "12" } });
      fireEvent.blur(box);
      await act(async () => {});
      expect(put).not.toHaveBeenCalled();
      expect(screen.getAllByRole("textbox", { name: / score$/ })).toHaveLength(6);
      expect(screen.getByRole("textbox", { name: "Strength score" })).not.toHaveAttribute(
        "readonly",
      );
    },
  );

  it("names a save by its abbreviation, and a screen reader by its full name and proficiency", () => {
    renderSection();

    const saves = card("Saving Throws");
    expect(saves.getByText("CHA")).toBeVisible();
    expect(spoken(saves.getByText("Charisma").closest("li") as HTMLElement)).toBe(
      "Charisma, proficient+5",
    );
    expect(spoken(saves.getByText("Strength").closest("li") as HTMLElement)).toBe("Strength-1");
  });

  it("draws proficiency, half proficiency and expertise as distinct rings", () => {
    const record = warlock();
    const definition = {
      ...record.definition,
      proficiencies: {
        ...record.definition.proficiencies,
        skills: [
          { ref: DECEPTION, level: "proficient" as const },
          { ref: STEALTH, level: "expertise" as const },
          { ref: ARCANA, level: "half" as const },
        ],
      },
    };
    renderSection({ ...record, definition });

    const ring = (name: string) =>
      card("Skills").getByText(name).closest("li")?.querySelector("[title]")?.className;
    const classes = [ring("Perception"), ring("Deception"), ring("Stealth"), ring("Arcana")];
    expect(new Set(classes).size).toBe(4);
    expect(card("Skills").getByText("Stealth").closest("li")).toHaveTextContent(
      "Stealth, expertise",
    );
  });

  it("lists every skill the derived block scores, alphabetically, with its governing ability", () => {
    renderSection();

    const rows = card("Skills").getAllByRole("listitem");
    expect(rows.map((row) => spoken(row))).toEqual([
      "ArcanaIntelligence+0",
      "Deception, proficientCharisma+5",
      "PerceptionWisdom+1",
      "Stealth, expertiseDexterity+7",
    ]);
  });

  it("puts the passive scores in the Skills card, an absent one as absent", () => {
    renderSection();

    expect(screen.queryByRole("region", { name: "Passive Scores" })).not.toBeInTheDocument();
    const skills = card("Skills");
    expect(skills.getByText("Passive Perception").nextElementSibling).toHaveTextContent("11");
    expect(spoken(skills.getByText("Passive Insight").nextElementSibling as HTMLElement)).toBe(
      "None",
    );
  });

  it("shows four combat tiles, and every speed the character has", () => {
    renderSection();

    const combat = card("Combat");
    const value = (name: string) => tile("Combat", name);
    expect(spoken(value("Proficiency Bonus"))).toBe("Proficiency Bonus+2");
    expect(spoken(value("Armor Class"))).toBe("Armor Class13");
    expect(spoken(value("Initiative"))).toBe("Initiative+3");
    expect(value("Speed")).toHaveTextContent("30");
    expect(value("Speed")).toHaveTextContent("fly 40 ft.");
    expect(combat.queryByText(/Hit Point/)).not.toBeInTheDocument();
    expect(combat.queryByText(/Hit Dice/)).not.toBeInTheDocument();
  });

  it("opens the item terms behind a changed speed, and lists the items granting a proficiency or a language", async () => {
    const record = warlock();
    const derived = derivedFor(record);
    renderSection(record, {
      ...derived,
      speed: {
        ...derived.speed,
        terms: [{ label: "Boots of Speed: walk 30 to 60", value: 30 }],
      },
      itemGrants: {
        computed: {
          skills: [
            {
              ref: { name: "Stealth", source: "PHB" },
              level: "expertise",
              from: ["Mask of Shadows"],
            },
          ],
          proficiencies: [{ name: "Longbow", from: "Bracers of Archery" }],
          languages: [{ name: "Dwarvish", from: "Belt of Dwarvenkind" }],
          pending: [{ entry: 2, item: "Ring of Tongues", kind: "language" }],
        },
        manual: null,
        terms: [],
      },
    });

    screen.getByRole("button", { name: "Speed 30" }).focus();
    expect(await screen.findByRole("group", { name: "Speed breakdown" })).toHaveTextContent(
      "Boots of Speed: walk 30 to 6030",
    );
    const granted = card("Granted by items");
    expect(granted.getByText("Longbow (Bracers of Archery)")).toBeInTheDocument();
    expect(granted.getByText("Dwarvish (Belt of Dwarvenkind)")).toBeInTheDocument();
    expect(granted.getByText("Ring of Tongues (language)")).toBeInTheDocument();
    expect(granted.getByText("Stealth (Mask of Shadows)")).toBeInTheDocument();
  });

  it("lists what feats grant with the feats behind it, and marks a feat's save proficient", () => {
    const record = warlock();
    const derived = derivedFor(record);
    renderSection(record, {
      ...derived,
      featGrants: {
        computed: {
          savingThrows: [{ name: "con", from: ["Resilient"] }],
          skills: [
            { ref: PERCEPTION, level: "proficient", from: ["Observant"] },
            { ref: DECEPTION, level: "expertise", from: ["Skill Expert"] },
          ],
          tools: [{ name: "cook's utensils", from: ["Chef"] }],
          languages: [{ name: "sylvan", from: ["Fey Teleportation"] }],
          armor: [{ name: "medium", from: ["Moderately Armored"] }],
          weapons: [],
          toolExpertise: [{ name: "thieves' tools", from: ["Expertise"] }],
        },
        manual: null,
        terms: [],
      },
    });

    const granted = card("Granted by feats");
    expect(granted.getByText("Constitution (Resilient)")).toBeInTheDocument();
    expect(granted.getByText("Perception (Observant)")).toBeInTheDocument();
    expect(granted.getByText("Deception (Skill Expert)")).toBeInTheDocument();
    expect(granted.getByText("Cook's Utensils (Chef)")).toBeInTheDocument();
    expect(granted.getByText("Thieves' Tools (Expertise)")).toBeInTheDocument();
    expect(granted.getByText("Sylvan (Fey Teleportation)")).toBeInTheDocument();
    expect(granted.getByText("Medium (Moderately Armored)")).toBeInTheDocument();
    expect(granted.queryByText("Weapon")).not.toBeInTheDocument();
    const ring = (ability: string) =>
      card("Saving Throws").getByText(ability).closest("li")?.querySelector("[title]");
    expect(ring("CON")).toHaveAttribute("title", "Proficient");
    expect(ring("STR")).toHaveAttribute("title", "Not proficient");
  });

  it("marks the saves and skills an item grants advantage on with a badge, asterisked for a condition only the table can judge", () => {
    const record = warlock();
    const derived = derivedFor(record);
    renderSection(record, {
      ...derived,
      rollEffects: {
        computed: [
          {
            source: "Mantle of Spell Resistance",
            mode: "advantage",
            roll: "save",
            condition: "against spells",
          },
          { source: "Boots of Elvenkind", mode: "advantage", roll: "skill", target: "Stealth" },
          { source: "Cloak of the Mind", mode: "disadvantage", roll: "check", target: "cha" },
        ],
        manual: null,
        terms: [],
      },
    });

    expect(card("Saving Throws").getAllByText("ADV*")).toHaveLength(6);
    expect(rowOf("Skills", "Stealth")).toHaveTextContent("Stealth, expertisedexDexterityADV+7");
    expect(rowOf("Skills", "Deception")).toHaveTextContent(/DIS[+-]\d/);
    expect(rowOf("Skills", "Arcana")).not.toHaveTextContent(/ADV|DIS/);
  });

  it("marks initiative with a feature's advantage on it, and with a Dexterity check's", () => {
    const record = warlock();
    const derived = derivedFor(record);
    const effects = (computed: CharacterDerived["rollEffects"]["computed"]) =>
      renderSection(record, { ...derived, rollEffects: { computed, manual: null, terms: [] } });
    effects([{ source: "Remarkable Athlete", mode: "advantage", roll: "initiative" }]);
    expect(card("Combat").getByRole("button", { name: "Initiative: Advantage" })).toBeVisible();
    cleanup();

    effects([{ source: "Chain Mail", mode: "disadvantage", roll: "check", target: "dex" }]);
    expect(card("Combat").getByRole("button", { name: "Initiative: Disadvantage" })).toBeVisible();
  });

  describe("conditions", () => {
    it("marks every skill check while Poisoned, and no save", async () => {
      renderSection(warlock(), undefined, 0, ["Poisoned"]);

      await waitFor(() => expect(rowOf("Skills", "Deception")).toHaveTextContent(/DIS[+-]\d/));
      expect(card("Saving Throws").queryAllByText("DIS")).toHaveLength(0);
    });

    it("marks the Dexterity save alone while Restrained, and nothing once it is removed", async () => {
      renderSection(warlock(), undefined, 0, ["Restrained"]);

      await waitFor(() => expect(card("Saving Throws").getAllByText("DIS")).toHaveLength(1));
      expect(rowOf("Saving Throws", "Dexterity")).toHaveTextContent(/DIS[+-]\d/);
      cleanup();

      renderSection(warlock());
      expect(card("Saving Throws").queryAllByText("DIS")).toHaveLength(0);
    });
  });

  describe("exhaustion", () => {
    const classic = () => {
      const record = warlock();
      return {
        ...record,
        edition: "classic" as const,
        definition: { ...record.definition, edition: "classic" as const },
      };
    };

    it("marks every check at level 1 and names the level, leaving saves alone until level 3", async () => {
      renderSection(classic(), undefined, 1);

      await waitFor(() => expect(rowOf("Skills", "Deception")).toHaveTextContent(/DIS[+-]\d/));
      expect(card("Saving Throws").queryAllByText("DIS")).toHaveLength(0);
    });

    it("marks an ability tile's check at level 1", async () => {
      renderSection(classic(), undefined, 1);

      await waitFor(() =>
        expect(tile("Ability Scores", "Strength")).toHaveTextContent(/DIS[+-]\d/),
      );
    });

    it("marks every saving throw from level 3", async () => {
      renderSection(classic(), undefined, 3);

      await waitFor(() => expect(card("Saving Throws").getAllByText("DIS")).toHaveLength(6));
    });

    it("marks the concentration save from level 3 and initiative from level 1", async () => {
      const record = classic();
      const derived = derivedFor(record);
      const withConcentration = {
        ...derived,
        concentrationSave: { computed: 4, manual: null, terms: [] },
      };
      renderSection(record, withConcentration, 3);
      await waitFor(() =>
        expect(rowOf("Saving Throws", "Concentration")).toHaveTextContent(/DIS[+-]\d/),
      );
      cleanup();

      renderSection(record, withConcentration, 1);
      expect(
        await card("Combat").findByRole("button", { name: "Initiative: Disadvantage" }),
      ).toBeVisible();
    });

    it("keeps the concentration save's exhaustion disadvantage beside a condition that names another ability", async () => {
      const record = classic();
      renderSection(
        record,
        { ...derivedFor(record), concentrationSave: { computed: 4, manual: null, terms: [] } },
        3,
        ["Restrained"],
      );

      await waitFor(() =>
        expect(rowOf("Saving Throws", "Concentration")).toHaveTextContent(/DIS[+-]\d/),
      );
    });

    it("changes nothing at level 0 or for a 2024 character", async () => {
      renderSection(classic(), undefined, 0);
      await card("Skills").findByText("Deception");
      expect(card("Skills").queryAllByText("DIS")).toHaveLength(0);
      cleanup();
      renderSection(warlock(), undefined, 6);
      await card("Skills").findByText("Deception");
      expect(card("Skills").queryAllByText("DIS")).toHaveLength(0);
    });
  });

  it("lists each sense with its range and every source behind it, and leaves the card out while none is granted", () => {
    const record = warlock();
    const derived = derivedFor(record);
    renderSection(record, {
      ...derived,
      senses: {
        computed: [
          { name: "blindsight", range: 10, from: ["Blind Fighting"] },
          { name: "darkvision", range: 120, from: ["Elf (Wood)", "Helm of Devil's Sight"] },
        ],
        manual: null,
        terms: [],
      },
    });

    const senses = card("Senses");
    expect(senses.getByText("Blindsight")).toBeInTheDocument();
    expect(senses.getByText("10 ft. (Blind Fighting)")).toBeInTheDocument();
    expect(senses.getByText("120 ft. (Elf (Wood), Helm of Devil's Sight)")).toBeInTheDocument();
  });

  it("leaves out the senses card while no source grants a sense", () => {
    renderSection();

    expect(screen.queryByRole("region", { name: "Senses" })).not.toBeInTheDocument();
  });

  it("leaves out the granted-by-items card while no item grants anything", () => {
    renderSection();

    expect(screen.queryByRole("region", { name: "Granted by items" })).not.toBeInTheDocument();
  });

  it("tells an overridden value apart from a computed one", () => {
    const record = warlock();
    const derived = derivedFor(record);
    renderSection(record, { ...derived, armorClass: { ...derived.armorClass, manual: 18 } });

    expect(spoken(tile("Combat", "Armor Class"))).toBe("Armor Class18, overridden from 13");
  });

  it("opens a save's, a skill's and armor class's terms on focus, and leaves a termless value plain", async () => {
    const record = warlock();
    const derived = derivedFor(record);
    renderSection(record, {
      ...derived,
      initiative: { ...derived.initiative, terms: [] },
      armorClass: {
        computed: 13,
        manual: null,
        terms: [
          { label: "Base", value: 10 },
          { label: "Dexterity", value: 3 },
        ],
      },
    });

    rowButton("Saving Throws", "Charisma").focus();
    expect(await screen.findByRole("group", { name: "Charisma save breakdown" })).toHaveTextContent(
      "Charisma+3Proficiency+2",
    );

    rowButton("Skills", "Stealth").focus();
    expect(await screen.findByRole("group", { name: "Stealth check breakdown" })).toBeVisible();

    screen.getByRole("button", { name: "Armor Class 13" }).focus();
    expect(await screen.findByRole("group", { name: "Armor Class breakdown" })).toHaveTextContent(
      "Base10Dexterity3",
    );

    expect(screen.queryByRole("button", { name: /Initiative/ })).not.toBeInTheDocument();
  });

  it("records a skill's and a save's terms, exhaustion included, on the logged roll", async () => {
    const record = warlock();
    const derived = derivedFor(record);
    const terms = [
      { label: "Charisma", value: 3 },
      { label: "Exhaustion 1: -2", value: -2 },
    ];
    const fetchMock = stubRules([]);
    renderWithClient(
      <RollingFor value="1">
        <AbilitiesSection
          character={record}
          derived={{
            ...derived,
            skills: derived.skills.map((skill) =>
              skill.ref.name === "Deception"
                ? { ...skill, modifier: { computed: 1, manual: null, terms } }
                : skill,
            ),
            savingThrows: { ...derived.savingThrows, cha: { computed: 1, manual: null, terms } },
          }}
        />
      </RollingFor>,
    );

    const logged = () =>
      fetchMock.mock.calls
        .filter(([, init]) => init?.method === "POST")
        .map(([, init]) => JSON.parse(String(init?.body)));
    const expected = [
      { source: "Charisma", value: 3 },
      { source: "Exhaustion 1: -2", value: -2 },
    ];
    fireEvent.click(await screen.findByRole("button", { name: "Roll Deception check" }));
    await waitFor(() => expect(logged()).toHaveLength(1));
    expect(logged()[0]).toMatchObject({ type: "check", terms: expected });

    fireEvent.click(screen.getByRole("button", { name: "Roll Charisma saving throw" }));
    await waitFor(() => expect(logged()).toHaveLength(2));
    expect(logged()[1]).toMatchObject({ type: "save", terms: expected });
  });

  it("opens initiative's and the proficiency bonus's terms on focus", async () => {
    renderSection();

    screen.getByRole("button", { name: /^Initiative/ }).focus();
    expect(await screen.findByRole("group", { name: "Initiative breakdown" })).toBeVisible();

    screen.getByRole("button", { name: /^Proficiency Bonus/ }).focus();
    expect(await screen.findByRole("group", { name: "Proficiency Bonus breakdown" })).toBeVisible();
  });

  it("speaks an override on a value that also has terms", () => {
    const record = warlock();
    renderSection(record, {
      ...derivedFor(record),
      armorClass: { computed: 13, manual: 18, terms: [{ label: "Base", value: 10 }] },
    });
    expect(
      screen.getByRole("button", { name: "Armor Class 18, overridden from 13" }),
    ).toBeVisible();
  });

  it("shows a save's and a skill's total as text, its badge first, and no Roll options while nothing rolls", () => {
    const record = warlock();
    renderSection(record, {
      ...derivedFor(record),
      rollEffects: {
        computed: [
          { source: "Boots of Elvenkind", mode: "advantage", roll: "skill", target: "Stealth" },
        ],
        manual: null,
        terms: [],
      },
    });
    expect(spoken(rowOf("Skills", "Stealth"))).toMatch(/ADV\+7$/);
    expect(screen.queryByRole("button", { name: /roll options/ })).not.toBeInTheDocument();
    expect(card("Skills").queryByRole("button", { name: /^Roll / })).not.toBeInTheDocument();
  });

  it("names each advantage and disadvantage with its source in the breakdown, a conditional one included", async () => {
    const record = warlock();
    renderSection(record, {
      ...derivedFor(record),
      rollEffects: {
        computed: [
          {
            source: "Mantle of Spell Resistance",
            mode: "advantage",
            roll: "save",
            condition: "against spells",
          },
          { source: "Boots of Elvenkind", mode: "advantage", roll: "skill", target: "Stealth" },
        ],
        manual: null,
        terms: [],
      },
    });
    screen.getByRole("button", { name: "Stealth check breakdown" }).focus();
    const stealth = await screen.findByRole("group", { name: "Stealth check breakdown" });
    expect(stealth).toHaveTextContent("Advantage: Boots of Elvenkind");
    expect(stealth).toHaveTextContent("Roll modeAdvantageADV");

    screen.getByRole("button", { name: "Wisdom save breakdown" }).focus();
    const wisdom = await screen.findByRole("group", { name: "Wisdom save breakdown" });
    expect(wisdom).toHaveTextContent("Advantage: Mantle of Spell Resistanceagainst spells");
    expect(wisdom).toHaveTextContent("Advantage if every condition holds");
    expect(within(wisdom).getAllByText("ADV*")).toHaveLength(2);
  });

  it("marks an overridden save beside its total and offers the override in its breakdown", async () => {
    const record = warlock();
    const derived = derivedFor(record);
    renderSection(record, {
      ...derived,
      savingThrows: { ...derived.savingThrows, wis: { ...derived.savingThrows.wis, manual: -2 } },
    });
    expect(spoken(rowOf("Saving Throws", "Wisdom"))).toContain("-2, overridden from");
    screen.getByRole("button", { name: "Wisdom save breakdown" }).focus();
    const breakdown = await screen.findByRole("group", { name: "Wisdom save breakdown" });
    expect(breakdown).toHaveTextContent("Computed value was");
  });

  it("fills the skills down the first column, then the second", () => {
    renderSection();
    const [first = [], second = []] = card("Skills")
      .getAllByRole("list")
      .slice(0, 2)
      .map((list) =>
        within(list)
          .getAllByRole("listitem")
          .map(
            (item) =>
              within(item)
                .getAllByRole("button")
                .find((button) => button.textContent)?.textContent ?? "",
          ),
      );
    const names = [...first, ...second];
    expect(names.length).toBeGreaterThan(2);
    expect(names.every((name) => name.length > 0)).toBe(true);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(first).toHaveLength(Math.ceil(names.length / 2));
  });

  it("spells out every mark on the page, since a tooltip never reaches a touch reader", () => {
    renderSection();
    const legend = screen.getByText("Expertise").closest("p") as HTMLElement;
    expect(legend).toHaveTextContent(
      "Not proficientHalf proficiencyProficientExpertise* Overridden",
    );
  });

  it("edits the six scores, offers Add skill on the Skills card, and leaves every derived value read-only", () => {
    renderSection();
    expect(screen.getAllByRole("textbox")).toHaveLength(6);
    expect(
      within(screen.getByRole("region", { name: "Skills" })).getByRole("button", {
        name: "Add skill",
      }),
    ).toBeInTheDocument();
  });

  describe("detail modal", () => {
    it("opens a skill's terms and its catalog text, asking for the skill by its own source, with nothing to remove", async () => {
      const fetchMock = stubRules(["Stealth covers hiding."]);
      const record = warlock();
      renderWithClient(<AbilitiesSection character={record} derived={derivedFor(record)} />);

      fireEvent.click(nameButton("Skills", "Stealth"));

      const modal = within(screen.getByRole("dialog", { name: "Stealth" }));
      expect(modal.getByText("Expertise")).toBeVisible();
      expect(modal.getAllByText("+7")).toHaveLength(1);
      expect(modal.getByText("Total").nextElementSibling).toHaveTextContent("+7");
      expect(await modal.findByText("Stealth covers hiding.")).toBeVisible();
      expect(modal.queryByRole("button", { name: /^Remove/ })).toBeNull();
      const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
      expect(body.refs).toEqual([{ tag: "skill", name: "Stealth", source: "XPHB" }]);
    });

    it("opens a save from its name and an ability from its label", async () => {
      const fetchMock = stubRules(["Roll to resist."]);
      const record = warlock();
      renderWithClient(<AbilitiesSection character={record} derived={derivedFor(record)} />);

      fireEvent.click(nameButton("Saving Throws", "Charisma"));
      expect(await screen.findByText("Roll to resist.")).toBeVisible();
      expect(screen.getByRole("dialog", { name: "Charisma saving throw" })).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "Close" }));

      fireEvent.click(
        within(tile("Ability Scores", "Strength")).getByRole("button", { name: "Strength" }),
      );
      expect(screen.getByRole("dialog", { name: "Strength" })).toHaveTextContent("Score 8");
      const lookups = () => fetchMock.mock.calls.filter((call) => call[1]?.body !== undefined);
      await waitFor(() => expect(lookups()).toHaveLength(2));
      const asked = lookups().map((call) => JSON.parse(String(call[1]?.body)).refs[0]);
      expect(asked).toContainEqual({ tag: "variantrule", name: "Saving Throw", source: "XPHB" });
      expect(asked).toContainEqual({
        tag: "variantrule",
        name: "Ability Score and Modifier",
        source: "XPHB",
      });
    });

    it("names an overridden score's computed value rather than terms that no longer add up", () => {
      stubRules([]);
      const record = warlock();
      const overridden = {
        ...record,
        definition: { ...record.definition, overrides: { "abilityScores.str": 20 } },
      };
      renderWithClient(
        <AbilitiesSection character={overridden} derived={derivedFor(overridden)} />,
      );

      fireEvent.click(
        within(tile("Ability Scores", "Strength")).getByRole("button", { name: "Strength" }),
      );
      const dialog = screen.getByRole("dialog", { name: "Strength" });
      expect(dialog).toHaveTextContent("Score 20");
      expect(dialog).toHaveTextContent("Overridden from 8.");
      expect(dialog).toHaveTextContent("still read the computed score");
    });

    it("leaves a classic character's ability and save without rules text, and keeps its skill's", () => {
      const fetchMock = stubRules(["Roll to resist."]);
      const record = warlock();
      const classic = {
        ...record,
        definition: { ...record.definition, edition: "classic" as const },
      };
      renderWithClient(<AbilitiesSection character={classic} derived={derivedFor(classic)} />);

      fireEvent.click(nameButton("Saving Throws", "Charisma"));
      expect(screen.getByRole("dialog", { name: "Charisma saving throw" })).toBeVisible();
      expect(fetchMock).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Close" }));

      fireEvent.click(nameButton("Skills", "Stealth"));
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("keeps the formula popover and the modal on separate controls, each keyboard reachable", async () => {
      stubRules([]);
      const record = warlock();
      renderWithClient(<AbilitiesSection character={record} derived={derivedFor(record)} />);

      expect(nameButton("Skills", "Stealth")).not.toBe(rowButton("Skills", "Stealth"));

      rowButton("Skills", "Stealth").focus();
      expect(await screen.findByRole("group", { name: "Stealth check breakdown" })).toBeVisible();

      fireEvent.click(nameButton("Skills", "Stealth"));
      expect(screen.getByRole("dialog", { name: "Stealth" })).toBeVisible();
    });

    it("returns focus to the name when the modal closes", async () => {
      stubRules([]);
      const record = warlock();
      renderWithClient(<AbilitiesSection character={record} derived={derivedFor(record)} />);

      const name = nameButton("Skills", "Arcana");
      fireEvent.click(name);
      fireEvent.click(screen.getByRole("button", { name: "Close" }));

      await waitFor(() => expect(nameButton("Skills", "Arcana")).toHaveFocus());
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
      total: 14,
      dice: [],
      modifier: 0,
      critical: false,
    };

    /** Records each POST to the roll log, answering it with `status`. */
    function renderRolling(
      status = 201,
      record = warlock(),
      derived = derivedFor(record),
      bardicInspiration: 6 | 8 | 10 | 12 | null = null,
      aside: ReactNode = null,
      conditions: string[] = [],
    ) {
      const onRolled = vi.fn();
      stubRules([]);
      const base = globalThis.fetch;
      const posts: Record<string, unknown>[] = [];
      const stateWrites: Record<string, unknown>[] = [];
      let play = stateRecord();
      play = {
        ...play,
        state: {
          ...play.state,
          bardicInspiration,
          conditions: conditions.map((name) => ({ name, source: "XPHB" })),
        },
      };
      const answerState = (init?: RequestInit) => {
        if (init?.method === "PUT") {
          const sent = JSON.parse(String(init.body));
          stateWrites.push(sent);
          play = { ...play, state: sent };
        }
        return Response.json(play);
      };
      const answerRolls = (init?: RequestInit) => {
        if (init?.method === "POST") posts.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify(init?.method === "POST" ? logged : []), { status });
      };
      const answers: Record<string, (init?: RequestInit) => Response> = {
        "/api/characters/1/state": answerState,
        "/api/characters/1/rolls": answerRolls,
      };
      vi.stubGlobal(
        "fetch",
        async (url: RequestInfo | URL, init?: RequestInit) =>
          answers[String(url)]?.(init) ?? base(url, init),
      );
      renderWithClient(
        <RollingFor value="1">
          <OnRolled value={onRolled}>
            <AbilitiesSection character={record} derived={derived} />
            {aside}
          </OnRolled>
        </RollingFor>,
      );
      return { posts, onRolled, stateWrites };
    }

    it("rolls an ability check, a save and a skill with their derived bonus, labelling, typing and naming the origin of each roll", async () => {
      const { posts } = renderRolling();
      fireEvent.click(screen.getByRole("button", { name: "Roll Charisma check" }));
      fireEvent.click(screen.getByRole("button", { name: "Roll Wisdom saving throw" }));
      fireEvent.click(screen.getByRole("button", { name: "Roll Stealth check" }));

      await waitFor(() => expect(posts).toHaveLength(3));
      expect(posts.map((post) => post.label)).toEqual([
        "Charisma check",
        "Wisdom saving throw",
        "Stealth check",
      ]);
      expect(posts.map((post) => post.type)).toEqual(["check", "save", "check"]);
      expect(posts.map((post) => post.origin)).toEqual(["Charisma", "Wisdom", "Stealth"]);
      expect(posts.map((post) => post.modifier)).toEqual([3, 3, 7]);
      expect(posts.map((post) => post.notation)).toEqual(["1d20+3", "1d20+3", "1d20+7"]);
    });

    it("marks a Blinded character's checks FAIL*, and logs one as that failure without rolling", async () => {
      const { posts } = renderRolling(201, warlock(), undefined, null, null, ["Blinded"]);
      fireEvent.click(
        await screen.findByRole("button", {
          name: "Stealth check: fails if the check requires sight (Blinded)",
        }),
      );
      const popover = screen.getByRole("group", { name: "Stealth check automatic failure" });
      expect(within(popover).getByRole("heading")).toHaveTextContent(/^Automatic failure$/);
      expect(popover).toHaveTextContent("Fails if the check requires sight (Blinded)");
      fireEvent.click(within(popover).getByRole("button", { name: "Log failure" }));

      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]).toMatchObject({
        label: "Stealth check (automatic failure, Blinded)",
        type: "check",
        origin: "Stealth",
        dice: [],
      });
      expect(await screen.findByText("Stealth check: automatic failure, Blinded")).toHaveAttribute(
        "role",
        "status",
      );
      expect(
        screen.getByRole("button", {
          name: "Charisma check: fails if the check requires sight (Blinded)",
        }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /saving throw: fails/ })).not.toBeInTheDocument();
      expect(
        screen.queryByRole("checkbox", { name: /Fail if the check requires sight/ }),
      ).not.toBeInTheDocument();
    });

    it("marks no check FAIL* once Blinded is removed", async () => {
      renderRolling(201, warlock(), undefined, null, null, ["Poisoned"]);
      expect(
        await screen.findByRole("button", { name: "Roll Stealth check with disadvantage" }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /: fails / })).not.toBeInTheDocument();
    });

    it("offers a check, save or skill normal, advantage or disadvantage, and rolls the choice", async () => {
      const { posts } = renderRolling();
      for (const name of ["Charisma check", "Wisdom saving throw", "Stealth check"]) {
        const panel = optionsPanel(name);
        expect(panel.getByRole("button", { name: "Normal" })).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        fireEvent.click(panel.getByRole("button", { name: "Disadvantage" }));
        const roll = screen.getByRole("button", { name: `Roll ${name} with disadvantage` });
        expect(roll).toHaveTextContent(/^DIS[+-]\d+$/);
        fireEvent.click(roll);
      }
      await waitFor(() => expect(posts).toHaveLength(3));
      for (const post of posts as { mode: string; dice: unknown[] }[]) {
        expect(post.mode).toBe("disadvantage");
        expect(post.dice).toHaveLength(2);
      }
    });

    it("adds or subtracts a die the player names, rolled with the d20 and announced", async () => {
      const { posts } = renderRolling();
      const panel = optionsPanel("Stealth check");
      fireEvent.click(panel.getByRole("button", { name: "Bonus die" }));
      const extra = panel.getByRole("textbox", { name: "Stealth check extra die" });
      fireEvent.change(extra, { target: { value: "+1d4" } });
      fireEvent.click(screen.getByRole("button", { name: "Roll Stealth check" }));
      fireEvent.change(extra, { target: { value: "-1d4" } });
      fireEvent.click(screen.getByRole("button", { name: "Roll Stealth check" }));
      await waitFor(() => expect(posts).toHaveLength(2));
      const [added, taken] = posts as {
        notation: string;
        dice: { sign: number; faces: number }[];
      }[];
      expect(added?.notation).toMatch(/^1d20\+1d4\+\d+$/);
      expect(added?.dice.map((die) => [die.faces, die.sign])).toEqual([
        [20, 1],
        [4, 1],
      ]);
      expect(taken?.notation).toMatch(/^1d20-1d4\+\d+$/);
      expect(taken?.dice.map((die) => die.sign)).toEqual([1, -1]);
      expect(
        (await screen.findAllByText(/^Stealth check: \d+, including -?\d+ from -1d4$/))[0],
      ).toHaveAttribute("role", "status");
    });

    it("offers a held Bardic Inspiration die, rolls it with the d20 and clears it in one write", async () => {
      const { posts, stateWrites } = renderRolling(201, warlock(), undefined, 8);
      const panel = optionsPanel("Strength check");
      const offer = await panel.findByRole("button", { name: "Bardic Inspiration d8" });
      expect(offer).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(screen.getByRole("button", { name: "Roll Strength check" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]?.notation).toMatch(/^1d20[+-]\d+$/);
      expect(stateWrites).toHaveLength(0);

      fireEvent.click(offer);
      fireEvent.click(screen.getByRole("button", { name: "Roll Strength check" }));

      await waitFor(() => expect(posts).toHaveLength(2));
      expect(posts[1]?.notation).toMatch(/^1d20\+1d8[+-]\d+$/);
      await waitFor(() => expect(stateWrites).toHaveLength(1));
      expect(stateWrites[0]?.bardicInspiration).toBeNull();
      await waitFor(() =>
        expect(panel.queryByRole("button", { name: "Bardic Inspiration d8" })).toBeNull(),
      );
    });

    it("unticks the offer when the held die changes, so a die recorded later is not added unasked", async () => {
      function Hold() {
        const replace = useReplaceCharacterState("1");
        return (
          <button
            type="button"
            onClick={() => replace.mutate((latest) => ({ ...latest, bardicInspiration: 12 }))}
          >
            Hold d12
          </button>
        );
      }
      const { posts } = renderRolling(201, warlock(), undefined, 8, <Hold />);
      const panel = optionsPanel("Strength check");
      fireEvent.click(await panel.findByRole("button", { name: "Bardic Inspiration d8" }));

      fireEvent.click(screen.getByRole("button", { name: "Hold d12" }));
      const offer = await panel.findByRole("button", { name: "Bardic Inspiration d12" });
      expect(offer).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(screen.getByRole("button", { name: "Roll Strength check" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      expect(posts[0]?.notation).not.toContain("1d12");
      expect(posts[0]?.notation).not.toContain("1d8");
    });

    it("keeps the held die when the roll could not be logged", async () => {
      const { posts, stateWrites } = renderRolling(500, warlock(), undefined, 8);
      const panel = optionsPanel("Strength check");
      const offer = await panel.findByRole("button", { name: "Bardic Inspiration d8" });
      fireEvent.click(offer);
      fireEvent.click(screen.getByRole("button", { name: "Roll Strength check" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      await screen.findAllByText(/not logged/);
      expect(stateWrites).toHaveLength(0);
      expect(panel.getByRole("button", { name: "Bardic Inspiration d8" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });

    it("rolls nothing for an extra die that is not one, and says so", async () => {
      const { posts } = renderRolling();
      const panel = optionsPanel("Stealth check");
      fireEvent.click(panel.getByRole("button", { name: "Bonus die" }));
      const extra = panel.getByRole("textbox", { name: "Stealth check extra die" });
      fireEvent.change(extra, { target: { value: "bless" } });
      expect(extra).toHaveAttribute("aria-invalid", "true");
      fireEvent.click(screen.getByRole("button", { name: "Roll Stealth check" }));
      const messages = await screen.findAllByText(/"bless" is not a die/);
      expect(messages.some((message) => message.closest("[role=status]") !== null)).toBe(true);
      expect(extra).toHaveAccessibleDescription(/"bless" is not a die/);
      expect(posts).toHaveLength(0);
    });

    it("starts a skill on what its badge shows, lets the player change it, and cancels a pair", async () => {
      const record = warlock();
      const derived = derivedFor(record);
      const { posts } = renderRolling(201, record, {
        ...derived,
        rollEffects: {
          computed: [
            { source: "Boots of Elvenkind", mode: "advantage", roll: "skill", target: "Stealth" },
            { source: "Armor", mode: "advantage", roll: "skill", target: "Arcana" },
            { source: "Spell", mode: "disadvantage", roll: "skill", target: "Arcana" },
          ],
          manual: null,
          terms: [],
        },
      });
      const stealth = optionsPanel("Stealth check");
      expect(stealth.getByRole("button", { name: "Advantage" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(
        screen.getByRole("button", { name: "Roll Stealth check with advantage" }),
      ).toHaveTextContent(/^ADV\+\d+$/);
      const arcana = screen.getByRole("button", { name: "Roll Arcana check" });
      expect(arcana).toHaveTextContent(/^ADV\/DIS[+-]\d+$/);
      expect(optionsPanel("Arcana check").getByRole("button", { name: "Normal" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      fireEvent.click(screen.getByRole("button", { name: "Roll Stealth check with advantage" }));
      await waitFor(() => expect(posts[0]?.mode).toBe("advantage"));
      expect(
        (await screen.findAllByText(/^Stealth check with advantage: \d+$/))[0],
      ).toHaveAttribute("role", "status");
      fireEvent.click(stealth.getByRole("button", { name: "Normal" }));
      fireEvent.click(screen.getByRole("button", { name: "Roll Stealth check" }));
      await waitFor(() => expect(posts[1]?.mode).toBe("normal"));
    });

    it("offers a conditional advantage as a toggle, rolls with it only when on, then turns it off", async () => {
      const record = warlock();
      const derived = derivedFor(record);
      const { posts } = renderRolling(201, record, {
        ...derived,
        rollEffects: {
          computed: [
            {
              source: "Brave",
              mode: "advantage",
              roll: "save",
              condition: "against being frightened",
            },
          ],
          manual: null,
          terms: [],
        },
      });
      const panel = optionsPanel("Wisdom saving throw");
      const normal = panel.getByRole("button", { name: "Normal" });
      const brave = panel.getByRole("button", { name: "Brave: Adv against being frightened" });
      expect(normal).toHaveAttribute("aria-pressed", "true");
      const offered = screen.getByRole("button", {
        name: "Roll Wisdom saving throw, advantage offered on a condition",
      });
      expect(offered).toHaveTextContent(/^ADV\*[+-]\d+$/);
      fireEvent.click(offered);
      await waitFor(() => expect(posts[0]?.mode).toBe("normal"));

      fireEvent.click(brave);
      expect(panel.getByRole("button", { name: "Advantage" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Roll Wisdom saving throw with advantage" }),
      );
      await waitFor(() => expect(posts[1]?.mode).toBe("advantage"));
      await waitFor(() => expect(brave).toHaveAttribute("aria-pressed", "false"));
      expect(normal).toHaveAttribute("aria-pressed", "true");
    });

    it("offers the mode every conditional effect would give with the ones that hold", () => {
      const record = warlock();
      renderRolling(201, record, {
        ...derivedFor(record),
        rollEffects: {
          computed: [
            { source: "Boots of Elvenkind", mode: "advantage", roll: "skill", target: "Stealth" },
            {
              source: "Spell",
              mode: "disadvantage",
              roll: "skill",
              target: "Stealth",
              condition: "in dim light",
            },
          ],
          manual: null,
          terms: [],
        },
      });
      fireEvent.click(optionsPanel("Stealth check").getByRole("button", { name: "Normal" }));
      expect(
        screen.getByRole("button", {
          name: "Roll Stealth check, advantage and disadvantage offered on a condition",
        }),
      ).toHaveTextContent(/^ADV\/DIS\*[+-]\d+$/);
    });

    it("adds a ticked option's bonus to the roll as a term naming it", async () => {
      const record = warlock();
      const derived = derivedFor(record);
      const { posts } = renderRolling(201, record, {
        ...derived,
        rollOptions: {
          computed: [
            {
              source: "Hide in Plain Sight",
              value: 10,
              roll: "skill",
              target: "stealth",
              condition: "while camouflaged and still",
            },
          ],
          manual: null,
          terms: [],
        },
      });
      const panel = optionsPanel("Stealth check");
      expect(panel.getAllByRole("button", { name: /^Hide in Plain Sight/ })).toHaveLength(1);
      fireEvent.click(
        panel.getByRole("button", { name: "Hide in Plain Sight: +10 while camouflaged and still" }),
      );
      expect(screen.getByRole("button", { name: "Roll Stealth check" })).toHaveTextContent("+17");
      expect(
        screen.getByRole("button", { name: "Stealth check roll options (1 on)" }),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Roll Stealth check" }));
      await waitFor(() => expect(posts[0]?.notation).toBe("1d20+17"));
      expect(posts[0]?.terms).toContainEqual({ source: "Hide in Plain Sight", value: 10 });
    });

    it("rolls a ticked option's die with the d20 and leaves it off unticked", async () => {
      const record = warlock();
      const derived = derivedFor(record);
      const { posts } = renderRolling(201, record, {
        ...derived,
        rollOptions: {
          computed: [
            {
              source: "Sentinel's Intuition",
              dice: "1d4",
              roll: "skill",
              target: "stealth",
              condition: "roll a d4 and add it to the check",
            },
          ],
          manual: null,
          terms: [],
        },
      });
      const roll = screen.getByRole("button", { name: "Roll Stealth check" });
      fireEvent.click(roll);
      await waitFor(() => expect(posts[0]?.notation).toBe("1d20+7"));
      expect(
        screen.queryByRole("button", { name: /Sentinel's Intuition/ }),
      ).not.toBeInTheDocument();
      const box = optionsPanel("Stealth check").getByRole("button", {
        name: "Sentinel's Intuition: +1d4 roll a d4 and add it to the check",
      });
      expect(box).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(box);
      expect(roll).toHaveTextContent(/^\+7\+1d4$/);
      fireEvent.click(roll);
      await waitFor(() => expect(posts[1]?.notation).toBe("1d20+1d4+7"));
    });

    it("offers a die on every ability check, as Guidance gives one", async () => {
      const record = warlock();
      const derived = derivedFor(record);
      const { posts } = renderRolling(201, record, {
        ...derived,
        rollOptions: {
          computed: [
            {
              source: "Guidance",
              dice: "1d4",
              roll: "check",
              condition: "one ability check",
            },
          ],
          manual: null,
          terms: [],
        },
      });
      fireEvent.click(
        optionsPanel("Strength check").getByRole("button", {
          name: "Guidance: +1d4 one ability check",
        }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Roll Strength check" }));
      await waitFor(() => expect(posts[0]?.notation).toMatch(/^1d20\+1d4/));
    });

    it("rolls a save or skill from its total, with no mode select, extra die or checkbox on its row", () => {
      renderRolling();
      for (const roll of ["Wisdom saving throw", "Stealth check"]) {
        const button = screen.getByRole("button", { name: `Roll ${roll}` });
        expect(button).toHaveTextContent(/^[+-]\d+$/);
        const row = within(button.closest("li") as HTMLElement);
        expect(row.queryByRole("combobox")).not.toBeInTheDocument();
        expect(row.queryByRole("textbox")).not.toBeInTheDocument();
        expect(row.queryByRole("checkbox")).not.toBeInTheDocument();
      }
    });

    it("opens a row's Roll options in a popover on a click, not on hover or focus, which the button, Escape and a click outside close", () => {
      renderRolling();
      const toggle = screen.getByRole("button", { name: "Stealth check roll options" });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      const items = screen.getAllByRole("listitem").length;
      fireEvent.mouseEnter(toggle);
      fireEvent.focus(toggle);
      expect(screen.queryByRole("group", { name: "Stealth check roll options" })).toBeNull();
      fireEvent.click(toggle);
      expect(toggle).toHaveAttribute("aria-expanded", "true");
      const popover = screen.getByRole("group", { name: "Stealth check roll options" });
      expect(popover.closest("li")).toBe(toggle.closest("li"));
      expect(screen.getAllByRole("listitem")).toHaveLength(items);
      expect(screen.queryByRole("region", { name: "Stealth check roll options" })).toBeNull();
      expect(within(popover).getByRole("group", { name: "Stealth check mode" })).toBeVisible();
      fireEvent.click(toggle);
      expect(screen.queryByRole("group", { name: "Stealth check roll options" })).toBeNull();
      fireEvent.click(toggle);
      fireEvent.keyDown(toggle, { key: "Escape" });
      expect(screen.queryByRole("group", { name: "Stealth check roll options" })).toBeNull();
      expect(toggle).toHaveFocus();
      fireEvent.click(toggle);
      fireEvent.pointerDown(document.body);
      expect(screen.queryByRole("group", { name: "Stealth check roll options" })).toBeNull();
    });

    it("lays a row's Roll options out as a Roll mode column and an Adds column", () => {
      renderRolling();
      const panel = optionsPanel("Stealth check");
      expect(panel.getByRole("heading", { name: /^Roll mode/ })).toBeVisible();
      const adds = panel.getByRole("heading", { name: /^Adds/ });
      expect(adds).toHaveTextContent("None on");
      expect(panel.queryByText(/Changed from/)).toBeNull();
      expect(panel.queryByRole("contentinfo")).toBeNull();
      fireEvent.click(panel.getByRole("button", { name: "Bonus die" }));
      fireEvent.change(panel.getByRole("textbox", { name: "Stealth check extra die" }), {
        target: { value: "+1d4" },
      });
      expect(adds).toHaveTextContent("1 on");
    });

    it("says what a changed mode changed from, and puts it back with Reset", () => {
      renderRolling();
      const panel = optionsPanel("Stealth check");
      fireEvent.click(panel.getByRole("button", { name: "Advantage" }));
      expect(panel.getByText(/Changed from normal/)).toBeVisible();
      expect(panel.getByRole("heading", { name: /^Adds/ })).toHaveTextContent("None on");
      fireEvent.click(panel.getByRole("button", { name: "Reset" }));
      expect(panel.queryByText(/Changed from/)).toBeNull();
      expect(panel.getByRole("button", { name: "Normal" })).toBePressed();
    });

    it("unticks the bonus die row once a logged roll clears the die", async () => {
      const { posts } = renderRolling();
      const panel = optionsPanel("Stealth check");
      fireEvent.click(panel.getByRole("button", { name: "Bonus die" }));
      fireEvent.change(panel.getByRole("textbox", { name: "Stealth check extra die" }), {
        target: { value: "+1d4" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Roll Stealth check" }));
      await waitFor(() => expect(posts).toHaveLength(1));
      await waitFor(() =>
        expect(panel.getByRole("button", { name: "Bonus die" })).toHaveAttribute(
          "aria-pressed",
          "false",
        ),
      );
      expect(panel.queryByRole("textbox", { name: "Stealth check extra die" })).toBeNull();
    });

    it("shows the bonus die as a hint until ticked, and clears it when unticked", () => {
      renderRolling();
      const panel = optionsPanel("Stealth check");
      const row = panel.getByRole("button", { name: "Bonus die" });
      expect(row).toHaveAttribute("aria-pressed", "false");
      expect(panel.queryByRole("textbox", { name: "Stealth check extra die" })).toBeNull();
      fireEvent.click(row);
      const field = panel.getByRole("textbox", { name: "Stealth check extra die" });
      fireEvent.change(field, { target: { value: "+1d4" } });
      fireEvent.click(row);
      expect(panel.queryByRole("textbox", { name: "Stealth check extra die" })).toBeNull();
      fireEvent.click(row);
      expect(panel.getByRole("textbox", { name: "Stealth check extra die" })).toHaveValue("");
    });

    it("rolls with an override in place of the computed bonus", async () => {
      const record = warlock();
      const derived = derivedFor(record);
      const { posts } = renderRolling(201, record, {
        ...derived,
        savingThrows: { ...derived.savingThrows, wis: { ...derived.savingThrows.wis, manual: -2 } },
      });
      fireEvent.click(screen.getByRole("button", { name: "Roll Wisdom saving throw" }));
      await waitFor(() => expect(posts[0]).toMatchObject({ notation: "1d20-2", modifier: -2 }));
    });

    it("rolls an ability check from one split button with its breakdown and Roll options beside it", async () => {
      const { posts } = renderRolling();
      const strength = within(tile("Ability Scores", "Strength"));
      expect(strength.getByRole("button", { name: "Roll Strength check" })).toHaveTextContent(
        /^[+-]\d+$/,
      );
      expect(strength.getByRole("button", { name: "Strength check breakdown" })).toBeVisible();
      expect(strength.getByRole("button", { name: "Strength check roll options" })).toBeVisible();
      expect(strength.queryByRole("combobox", { name: "Strength check mode" })).toBeNull();
      expect(strength.queryByRole("button", { name: "Strength check dice options" })).toBeNull();
      fireEvent.click(strength.getByRole("button", { name: "Roll Strength check" }));
      await waitFor(() => expect(posts[0]).toMatchObject({ label: "Strength check" }));
    });

    it("lines a breakdown's right edge up with its info button, as the Roll options popover does", () => {
      renderRolling();
      fireEvent.click(screen.getByRole("button", { name: "Stealth check breakdown" }));
      expect(screen.getByRole("group", { name: "Stealth check breakdown" })).toHaveClass("right-0");
      fireEvent.click(
        within(tile("Ability Scores", "Strength")).getByRole("button", {
          name: "Strength check breakdown",
        }),
      );
      expect(screen.getByRole("group", { name: "Strength check breakdown" })).toHaveClass(
        "right-0",
      );
    });

    it("lists where an ability check's disadvantage comes from in its breakdown", async () => {
      renderRolling(201, warlock(), undefined, null, null, ["Poisoned"]);
      const strength = within(tile("Ability Scores", "Strength"));
      expect(
        await strength.findByRole("button", { name: "Roll Strength check with disadvantage" }),
      ).toHaveTextContent(/^DIS[+-]\d+$/);
      fireEvent.click(strength.getByRole("button", { name: "Strength check breakdown" }));
      const breakdown = within(screen.getByRole("group", { name: "Strength check breakdown" }));
      expect(breakdown.getByText("Modifier")).toBeVisible();
      expect(breakdown.getByText("Roll mode")).toBeVisible();
      expect(breakdown.getByText("Poisoned")).toBeVisible();
    });

    it("marks a Blinded character's ability check FAIL* beside its roll", async () => {
      renderRolling(201, warlock(), undefined, null, null, ["Blinded"]);
      const strength = within(tile("Ability Scores", "Strength"));
      expect(
        await strength.findByRole("button", {
          name: "Strength check: fails if the check requires sight (Blinded)",
        }),
      ).toBeVisible();
    });

    it("rolls an ability check with an override in place of its computed total, and says so", async () => {
      const record = warlock();
      const derived = derivedFor(record);
      const { posts } = renderRolling(201, record, {
        ...derived,
        abilityChecks: {
          ...derived.abilityChecks,
          str: { ...derived.abilityChecks.str, manual: 9 },
        },
      });
      const strength = within(tile("Ability Scores", "Strength"));
      expect(strength.getByRole("button", { name: "Roll Strength check" })).toHaveTextContent("+9");
      fireEvent.click(strength.getByRole("button", { name: "Roll Strength check" }));
      await waitFor(() => expect(posts[0]).toMatchObject({ notation: "1d20+9", modifier: 9 }));
      fireEvent.click(strength.getByRole("button", { name: "Strength check breakdown" }));
      expect(screen.getByRole("group", { name: "Strength check breakdown" })).toHaveTextContent(
        /Computed value was/,
      );
    });

    it("announces what was rolled and the total without moving focus", async () => {
      renderRolling();
      const button = screen.getByRole("button", { name: "Roll Stealth check" });
      button.focus();
      fireEvent.click(button);
      const status = (await screen.findAllByText(/^Stealth check: \d+$/))[0];
      expect(status).toHaveAttribute("role", "status");
      expect(button).toHaveFocus();
    });

    it("announces a roll the server could not record as not logged", async () => {
      renderRolling(500);
      fireEvent.click(screen.getByRole("button", { name: "Roll Stealth check" }));
      expect(await screen.findByText(/^Stealth check: \d+, not logged$/)).toBeInTheDocument();
    });

    it("hands the recorded entry to the layout so the Roll Log opens on it", async () => {
      const { onRolled } = renderRolling();
      fireEvent.click(screen.getByRole("button", { name: "Roll Stealth check" }));
      await waitFor(() => expect(onRolled).toHaveBeenCalledWith(logged));
    });

    it("announces a repeated roll of the same label and total again", async () => {
      renderRolling();
      const button = screen.getByRole("button", { name: "Roll Stealth check" });
      const status = () => button.nextElementSibling as HTMLElement;
      fireEvent.click(button);
      await waitFor(() => expect(status()).toHaveTextContent(/^Stealth check: \d+$/));
      const changes: string[] = [];
      new MutationObserver(() => changes.push(status().textContent ?? "")).observe(status(), {
        childList: true,
        characterData: true,
        subtree: true,
      });
      fireEvent.click(button);
      await waitFor(() => expect(changes).toContain(""));
      await waitFor(() => expect(changes.at(-1)).toMatch(/^Stealth check: \d+$/));
    });

    it("puts a row's roll button in the last column and an ability's under its tile's modifier", () => {
      renderRolling();
      const row = screen.getByRole("button", { name: "Roll Stealth check" }).closest("li");
      expect(row?.lastElementChild).toContainElement(
        screen.getByRole("button", { name: "Roll Stealth check" }),
      );
      const charisma = screen.getByRole("button", { name: "Roll Charisma check" });
      expect(charisma.closest("dd")?.lastElementChild).toContainElement(charisma);
      expect(
        charisma.closest("dd")?.closest("dl")?.querySelectorAll(":scope > div > :not(dt, dd)"),
      ).toHaveLength(0);
    });

    it("shows no roll button where no character's sheet is open", () => {
      renderSection();
      expect(screen.queryByRole("button", { name: /^Roll / })).toBeNull();
    });
  });

  describe("while Polymorphed", () => {
    // Every field the cards read is upstream's own, at the pinned tag.
    const GIANT_APE = {
      type: "monster",
      name: "Giant Ape",
      source: "MM",
      edition: "classic",
      json: {
        name: "Giant Ape",
        source: "MM",
        str: 23,
        dex: 14,
        con: 18,
        int: 7,
        wis: 12,
        cha: 7,
        skill: { athletics: "+9", perception: "+4" },
        ac: [12],
        cr: "7",
        speed: { walk: 40, climb: 40 },
      },
    };

    /** Vex Polymorphed into a Giant Ape, with Strength, Charisma save and armor class overrides stored. */
    function renderPolymorphed() {
      stubRules([]);
      const base = globalThis.fetch;
      const posts: Record<string, unknown>[] = [];
      let state: CharacterStateRecord = {
        ...stateRecord(),
        state: { ...stateRecord().state, polymorph: { name: "Giant Ape", source: "MM" } },
      };
      const answers: Record<string, (init?: RequestInit) => Response> = {
        "/api/characters/1/state": () => Response.json(state),
        "/api/catalog/monster/Giant%20Ape/MM": () => Response.json(GIANT_APE),
        "/api/characters/1/rolls": (init) => {
          if (init?.method === "POST") posts.push(JSON.parse(String(init.body)));
          return Response.json(
            init?.method === "POST"
              ? { id: 1, characterId: "1", rolledAt: "2026-01-01T00:00:00.000Z", total: 1 }
              : [],
            { status: init?.method === "POST" ? 201 : 200 },
          );
        },
      };
      vi.stubGlobal(
        "fetch",
        async (url: RequestInfo | URL, init?: RequestInit) =>
          answers[String(url)]?.(init) ?? base(url, init),
      );
      const record = warlock();
      const derived = derivedFor(record);
      const client = new QueryClient();
      render(
        <QueryClientProvider client={client}>
          <RollingFor value="1">
            <OnRolled value={vi.fn()}>
              <AbilitiesSection
                character={record}
                derived={{
                  ...derived,
                  abilityScores: {
                    ...derived.abilityScores,
                    str: { ...derived.abilityScores.str, manual: 15 },
                  },
                  savingThrows: {
                    ...derived.savingThrows,
                    cha: { ...derived.savingThrows.cha, manual: 9 },
                  },
                  armorClass: { ...derived.armorClass, manual: 18 },
                }}
              />
            </OnRolled>
          </RollingFor>
        </QueryClientProvider>,
      );
      const end = () => {
        state = stateRecord();
        client.setQueryData(characterStateKey("1"), state);
      };
      return { end, posts };
    }

    const row = (region: string, name: string) =>
      spoken(card(region).getByText(name).closest("li") as HTMLElement);

    it("shows the form's scores and modifiers in place of the character's and their overrides, and edits none", async () => {
      renderPolymorphed();

      expect(
        await screen.findByText("These are Giant Ape's scores until the form ends."),
      ).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Strength score" })).toHaveValue("23");
      expect(screen.getByRole("textbox", { name: "Strength score" })).toHaveAttribute("readonly");
      expect(spoken(tile("Ability Scores", "Strength"))).toContain(
        "Strength scoreset by Giant Ape+6, from Giant Ape",
      );
      expect(screen.getByRole("textbox", { name: "Intelligence score" })).toHaveValue("7");
      expect(screen.queryByRole("textbox", { name: /override/ })).not.toBeInTheDocument();
    });

    it("shows the form's listed skills, and its ability modifier for every other save and skill", async () => {
      renderPolymorphed();
      await screen.findByText(/^These are Giant Ape's scores/);

      expect(row("Saving Throws", "Charisma")).toContain("Charisma-2, from Giant Ape");
      expect(row("Saving Throws", "Constitution")).toContain("Constitution+4, from Giant Ape");
      expect(row("Saving Throws", "Wisdom")).not.toContain("proficient");
      expect(row("Skills", "Perception")).toBe("Perception, proficientWisdom+4, from Giant Ape");
      expect(row("Skills", "Stealth")).toBe("StealthDexterity+2, from Giant Ape");
      expect(row("Skills", "Deception")).toBe("DeceptionCharisma-2, from Giant Ape");
      expect(screen.queryByRole("button", { name: /Stealth proficiency/ })).not.toBeInTheDocument();
      expect(
        spoken(card("Skills").getByText("Passive Perception").parentElement as HTMLElement),
      ).toBe("Passive Perception14");
    });

    it("rolls the form's check, save and skill bonuses", async () => {
      const { posts } = renderPolymorphed();
      await screen.findByText(/^These are Giant Ape's scores/);

      fireEvent.click(screen.getByRole("button", { name: "Roll Strength check" }));
      fireEvent.click(screen.getByRole("button", { name: "Roll Constitution saving throw" }));
      fireEvent.click(screen.getByRole("button", { name: "Roll Perception check" }));

      await waitFor(() => expect(posts).toHaveLength(3));
      expect(posts.map((post) => post.modifier)).toEqual([6, 4, 4]);
    });

    it("names the form on a check it supplies and offers no override of it", async () => {
      renderPolymorphed();
      await screen.findByText(/^These are Giant Ape's scores/);
      const strength = within(tile("Ability Scores", "Strength"));
      fireEvent.click(strength.getByRole("button", { name: "Strength check breakdown" }));
      const breakdown = screen.getByRole("group", { name: "Strength check breakdown" });
      expect(breakdown).toHaveTextContent("Giant Ape");
      expect(within(breakdown).queryByRole("textbox")).toBeNull();
    });

    it("leaves an information popover outside a split roll button aligned to its start", async () => {
      renderPolymorphed();
      await screen.findByText(/^These are Giant Ape's scores/);
      fireEvent.focus(screen.getByRole("button", { name: /^Speed 40/ }));
      const speed = await screen.findByRole("group", { name: "Speed breakdown" });
      expect(speed).toHaveClass("left-0");
      expect(speed).not.toHaveClass("right-0");
    });

    const combat = (name: string) => spoken(tile("Combat", name));

    it("shows the form's armor class, proficiency bonus, initiative and speed, and edits none", async () => {
      renderPolymorphed();
      await screen.findByText(/^These are Giant Ape's scores/);

      expect(combat("Armor Class")).toBe("Armor Class12, from Giant Ape");
      expect(combat("Proficiency Bonus")).toBe("Proficiency Bonus+3, from Giant Ape");
      expect(combat("Initiative")).toBe("Initiative+2, from Giant Ape");
      expect(combat("Speed")).toContain("40");
      expect(combat("Speed")).toContain("climb 40 ft.");
      expect(combat("Speed")).not.toContain("fly");

      fireEvent.focus(screen.getByRole("button", { name: /^Speed 40/ }));
      expect(screen.queryByRole("textbox", { name: /speed override/ })).not.toBeInTheDocument();
      const speed = await screen.findByRole("group", { name: "Speed breakdown" });
      expect(
        within(speed)
          .getByRole("heading", { name: /^Walking speed/ })
          .closest("section"),
      ).toHaveTextContent("Own 30 ft., fly 40 ft., back when Giant Ape ends.");
    });

    it("returns to the character's own scores, overrides, saves and skills once the form ends", async () => {
      const { end } = renderPolymorphed();
      await screen.findByText(/^These are Giant Ape's scores/);

      act(end);

      await waitFor(() =>
        expect(screen.getByRole("textbox", { name: "Strength score" })).toHaveValue("15"),
      );
      expect(screen.queryByText(/^These are Giant Ape's scores/)).not.toBeInTheDocument();
      expect(row("Saving Throws", "Charisma")).toContain(
        "Charisma, proficient+9, overridden from +5",
      );
      expect(row("Skills", "Stealth")).toContain("Stealth, expertiseDexterity+7");
      expect(screen.getByRole("button", { name: /Stealth proficiency/ })).toBeInTheDocument();
      expect(combat("Armor Class")).toBe("Armor Class18, overridden from 13");
      expect(combat("Proficiency Bonus")).toBe("Proficiency Bonus+2");
      expect(combat("Initiative")).toBe("Initiative+3");
      expect(combat("Speed")).toContain("fly 40 ft.");
      expect(combat("Speed")).not.toContain("climb");
    });

    it("leads with the Ability Scores, with no card for the form", async () => {
      renderPolymorphed();
      await screen.findByText(/^These are Giant Ape's scores/);

      expect(screen.getAllByRole("region")[0]).toHaveAccessibleName("Ability Scores");
      expect(
        screen.queryByRole("region", { name: "Polymorphed into Giant Ape" }),
      ).not.toBeInTheDocument();
    });

    it("names the form's value and the character's own in a save's breakdown", async () => {
      renderPolymorphed();
      await screen.findByText(/^These are Giant Ape's scores/);

      fireEvent.focus(screen.getByRole("button", { name: "Constitution save breakdown" }));

      const breakdown = await screen.findByRole("group", { name: "Constitution save breakdown" });
      expect(breakdown).toHaveTextContent("Constitution+4");
      expect(breakdown).toHaveTextContent("Own +2, back when Giant Ape ends.");
    });

    it("adds the form to the legend and offers the character's own scores from the note", async () => {
      renderPolymorphed();
      await screen.findByText(/^These are Giant Ape's scores/);

      expect(screen.getByText("From Giant Ape")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Vex's own scores" }));
      const own = await screen.findByRole("group", { name: "Vex's own scores" });
      expect(within(own).getAllByRole("heading")).toHaveLength(6);
      const strength = within(own).getByRole("heading", { name: /^Strength\s*15$/ });
      expect(strength.closest("section")).toHaveTextContent(/^strStrength15Modifier-1$/);
    });
  });

  describe("while Wild Shaped", () => {
    // Every field the cards read is upstream's own, at the pinned tag.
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
        skill: { perception: "+3", stealth: "+4" },
        cr: "1/4",
      },
    };

    /** Vex, under the `edition` rules, Wild Shaped into a Wolf, with a Wisdom override stored. */
    function renderShaped(edition: "classic" | "one" = "classic") {
      stubRules([]);
      const base = globalThis.fetch;
      let state: CharacterStateRecord = {
        ...stateRecord(),
        state: { ...stateRecord().state, wildShape: { name: "Wolf", source: "MM" } },
      };
      const answers: Record<string, () => Response> = {
        "/api/characters/1/state": () => Response.json(state),
        "/api/catalog/monster/Wolf/MM": () => Response.json(WOLF),
      };
      vi.stubGlobal(
        "fetch",
        async (url: RequestInfo | URL, init?: RequestInit) =>
          answers[String(url)]?.() ?? base(url, init),
      );
      const own = warlock();
      const record = {
        ...own,
        edition,
        definition: { ...own.definition, edition },
      };
      const derived = derivedFor(record);
      const client = new QueryClient();
      render(
        <QueryClientProvider client={client}>
          <AbilitiesSection
            character={record}
            derived={{
              ...derived,
              abilityScores: {
                ...derived.abilityScores,
                wis: { ...derived.abilityScores.wis, manual: 18 },
                str: { ...derived.abilityScores.str, manual: 15 },
              },
            }}
          />
        </QueryClientProvider>,
      );
      const end = () => {
        state = stateRecord();
        client.setQueryData(characterStateKey("1"), state);
      };
      return { end };
    }

    const NOTE = "Strength, Dexterity and Constitution are Wolf's until the form ends.";
    const row = (region: string, name: string) =>
      spoken(card(region).getByText(name).closest("li") as HTMLElement);
    const combat = (name: string) => spoken(tile("Combat", name));

    it("shows the beast's physical scores and keeps the druid's mental ones, editable", async () => {
      renderShaped();

      expect(await screen.findByText(NOTE)).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Strength score" })).toHaveValue("12");
      expect(screen.getByRole("textbox", { name: "Strength score" })).toHaveAttribute("readonly");
      expect(spoken(tile("Ability Scores", "Dexterity"))).toContain("+2, from Wolf");
      expect(screen.getByRole("textbox", { name: "Wisdom score" })).toHaveValue("18");
      expect(spoken(tile("Ability Scores", "Wisdom"))).not.toContain("from Wolf");
    });

    it("shows the same under the 2024 rules, which keep the druid's hit points", async () => {
      renderShaped("one");

      expect(await screen.findByText(NOTE)).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Strength score" })).toHaveValue("12");
      expect(screen.getByRole("textbox", { name: "Wisdom score" })).toHaveValue("18");
      expect(combat("Armor Class")).toBe("Armor Class13, from Wolf");
      expect(row("Skills", "Stealth")).toBe("Stealth, expertiseDexterity+6, from Wolf");
    });

    it("shows the beast's armor class, speed and initiative, and the druid's proficiency bonus", async () => {
      renderShaped();
      await screen.findByText(NOTE);

      expect(combat("Armor Class")).toBe("Armor Class13, from Wolf");
      expect(combat("Initiative")).toBe("Initiative+2, from Wolf");
      expect(combat("Speed")).toContain("40");
      expect(combat("Speed")).toContain("from Wolf");
      expect(combat("Proficiency Bonus")).toBe("Proficiency Bonus+2");
    });

    it("keeps the druid's proficiencies on the beast's scores, gains the beast's, and names both bonuses", async () => {
      renderShaped();
      await screen.findByText(NOTE);

      expect(row("Skills", "Stealth")).toBe("Stealth, expertiseDexterity+6, from Wolf");
      expect(row("Skills", "Perception")).toBe("PerceptionWisdom+3, from Wolf");
      expect(row("Saving Throws", "Charisma")).not.toContain("from Wolf");
      expect(row("Saving Throws", "Strength")).toContain("Strength+1, from Wolf");

      fireEvent.focus(screen.getByRole("button", { name: "Stealth check breakdown" }));
      expect(
        await screen.findByRole("group", { name: "Stealth check breakdown" }),
      ).toHaveTextContent(
        "Modifier and proficiency +6, Wolf's stat block +4: modifier and proficiency apply.",
      );
      expect(screen.getByText("From Wolf")).toBeInTheDocument();
    });

    it("returns to the druid's own numbers and overrides once the form ends", async () => {
      const { end } = renderShaped();
      await screen.findByText(NOTE);

      act(end);

      await waitFor(() =>
        expect(screen.getByRole("textbox", { name: "Strength score" })).toHaveValue("15"),
      );
      expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
      expect(screen.queryByText(/from Wolf/)).not.toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Wisdom score" })).toHaveValue("18");
    });
  });
});
