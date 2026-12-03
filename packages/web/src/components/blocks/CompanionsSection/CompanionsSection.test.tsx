import {
  type CharacterDerived,
  type CharacterRecord,
  type CharacterState,
  featureKey,
} from "@dnd/character";
import { QueryClient, QueryClientProvider, skipToken, useQuery } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterKey } from "../../../hooks/characterKeys.ts";
import { characterRecord, derivedRecord, stateRecord } from "../../../test/records.ts";
import { stubFetchByUrl } from "../../../test/stubFetch.ts";
import { RollingFor } from "../../rollerContext.ts";
import { CompanionsSection } from "./CompanionsSection.tsx";

const derived = (value: number) => ({ computed: value, manual: null, terms: [] });

const STEEL_DEFENDER = {
  name: "Steel Defender",
  source: "TCE",
  className: "Artificer",
  classSource: "TCE",
  subclass: { shortName: "Battle Smith", source: "TCE" },
  level: 3,
};
const PRIMAL_COMPANION = {
  name: "Primal Companion",
  source: "TCE",
  className: "Ranger",
  classSource: "PHB",
  subclass: { shortName: "Beast Master", source: "PHB" },
  level: 3,
};
const RANGERS_COMPANION = {
  name: "Ranger's Companion",
  source: "PHB",
  className: "Ranger",
  classSource: "PHB",
  subclass: { shortName: "Beast Master", source: "PHB" },
  level: 3,
};
const LAND = { name: "Beast of the Land", source: "TCE" };
const WOLF = { name: "Wolf", source: "MM" };
const SKY = { name: "Beast of the Sky", source: "TCE" };

// Every field but the prose is upstream's own, at the pinned tag.
const row = (name: string, json: Record<string, unknown>) => ({
  type: "monster",
  name,
  source: "TCE",
  edition: "classic",
  json: { name, source: "TCE", hp: { special: "Grows with your level." }, ...json },
});
const MONSTERS = {
  "/api/catalog/monster/Steel%20Defender/TCE": row("Steel Defender", {
    ac: [{ ac: 15, from: ["natural armor"] }],
    save: { dex: "+1 plus PB", con: "+2 plus PB" },
    action: [{ name: "Force-Empowered Rend", entries: ["{@hitYourSpellAttack} to hit."] }],
  }),
  "/api/catalog/monster/Beast%20of%20the%20Land/TCE": row("Beast of the Land", {
    ac: [{ special: "13 + PB (natural armor)" }],
  }),
  "/api/catalog/monster/Beast%20of%20the%20Sky/TCE": row("Beast of the Sky", {
    ac: [{ special: "13 + PB (natural armor)" }],
  }),
  "/api/catalog/monster/Wolf/MM": {
    ...row("Wolf", {
      source: "MM",
      ac: [{ ac: 13, from: ["natural armor"] }],
      hp: { average: 11, formula: "2d8 + 2" },
      skill: { perception: "+3", stealth: "+4" },
      action: [
        { name: "Bite", entries: ["{@hit 4} to hit. {@h}7 ({@damage 2d4 + 2}) piercing damage."] },
      ],
    }),
    source: "MM",
  },
  "/api/beasts?edition=classic&maxCr=0.25&swim=true&fly=true&maxSize=medium": {
    items: [{ ...WOLF, cr: "1/4", hp: 11 }],
  },
};

const rangersCompanion = (minimum: number) => ({
  feature: RANGERS_COMPANION,
  maxCr: 0.25,
  maxSize: "medium" as const,
  minimumHitPoints: derived(minimum),
});

const withCompanions = (
  companions: CharacterDerived["companions"],
  beastCompanions: CharacterDerived["beastCompanions"] = [],
): CharacterDerived => ({
  ...derivedRecord(),
  proficiencyBonus: derived(3),
  companions,
  beastCompanions,
});

/** Vex as a 2014 character, with the beast Ranger's Companion took where `options` names one. */
const ranger = (options: { name: string; source: string }[] = []): CharacterRecord => {
  const record = characterRecord("1", "Vex");
  return {
    ...record,
    edition: "classic",
    definition: {
      ...record.definition,
      edition: "classic",
      featureChoices: options.length > 0 ? [{ feature: RANGERS_COMPANION, options }] : [],
    },
  };
};

/** Reads the character from the cache, as the sheet does, so a write's response reaches it. */
function Seeded({ id, block }: { id: string; block: CharacterDerived }) {
  const { data } = useQuery<CharacterRecord>({ queryKey: characterKey(id), queryFn: skipToken });
  return data ? <CompanionsSection character={data} derived={block} /> : null;
}

function renderCompanions(
  block: CharacterDerived,
  character: CharacterRecord = characterRecord("1", "Vex"),
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData(characterKey(character.id), character);
  render(
    <QueryClientProvider client={client}>
      <RollingFor value={character.id}>
        <Seeded id={character.id} block={block} />
      </RollingFor>
    </QueryClientProvider>,
  );
}

/** `stubFetchByUrl` over `MONSTERS`, with the play state holding `damage` and taking a write. */
function stubWithState(damage: CharacterState["companionDamage"]) {
  let record = stateRecord();
  record = { ...record, state: { ...record.state, companionDamage: damage } };
  const byUrl = stubFetchByUrl(MONSTERS);
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) !== "/api/characters/1/state") return byUrl(input, init);
    if (init?.method === "PUT") record = { ...record, state: JSON.parse(String(init.body)) };
    return new Response(JSON.stringify(record), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const writtenState = (fetchMock: ReturnType<typeof stubWithState>) =>
  fetchMock.mock.calls
    .filter(([url, init]) => url === "/api/characters/1/state" && init?.method === "PUT")
    .map(([, init]) => JSON.parse(String(init?.body)));

const loggedRolls = (fetchMock: ReturnType<typeof stubFetchByUrl>) =>
  fetchMock.mock.calls
    .filter(([url, init]) => url === "/api/characters/1/rolls" && init?.method === "POST")
    .map(([, init]) => JSON.parse(String(init?.body)));

afterEach(() => {
  vi.unstubAllGlobals();
});

const STEEL_DEFENDER_COMPANION = {
  feature: STEEL_DEFENDER,
  attackBonus: derived(7),
  creatures: [
    { ref: { name: "Steel Defender", source: "TCE" }, hitPoints: derived(30), hitDice: "5d8" },
  ],
};

describe("CompanionsSection", () => {
  it("puts each feature companion under Feature Companions, then Summoned Creatures with Add and each summon", async () => {
    const wolf = { id: "a", creature: WOLF, hitPoints: { current: 11, maximum: 11 } };
    const record = stateRecord();
    stubFetchByUrl({
      ...MONSTERS,
      "/api/characters/1/state": { ...record, state: { ...record.state, summons: [wolf] } },
    });
    renderCompanions(withCompanions([STEEL_DEFENDER_COMPANION]));

    const granted = await screen.findByRole("region", { name: "Feature Companions" });
    expect(within(granted).getByRole("region", { name: "Steel Defender" })).toBeInTheDocument();
    const summoned = await screen.findByRole("region", { name: "Summoned Creatures" });
    expect(
      within(summoned).getByRole("button", { name: "Add a summoned creature" }),
    ).toBeInTheDocument();
    expect(within(summoned).getByRole("region", { name: "Wolf" })).toBeInTheDocument();
    expect(granted.compareDocumentPosition(summoned)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("shows the Steel Defender's stat block scaled by the character's level and proficiency bonus", async () => {
    stubFetchByUrl(MONSTERS);
    renderCompanions(
      withCompanions([
        {
          feature: STEEL_DEFENDER,
          attackBonus: derived(7),
          creatures: [
            {
              ref: { name: "Steel Defender", source: "TCE" },
              hitPoints: derived(30),
              hitDice: "5d8",
            },
          ],
        },
      ]),
    );

    const card = within(await screen.findByRole("region", { name: "Steel Defender" }));
    expect((await card.findByText("Hit Points")).parentElement).toHaveTextContent(
      "Hit Points 30 (5d8)",
    );
    expect(card.getByText("Armor Class").parentElement).toHaveTextContent("Armor Class 15");
    expect(card.getByText("Saving Throws").parentElement).toHaveTextContent("Dex +4, Con +5");
    expect(card.getByText("Force-Empowered Rend").parentElement).toHaveTextContent("+7 to hit.");
  });

  it("asks which beast Primal Companion grants, then shows the one picked and saves the pick", async () => {
    const fetchMock = stubFetchByUrl(MONSTERS);
    const companion = {
      feature: PRIMAL_COMPANION,
      attackBonus: derived(5),
      creatures: [
        { ref: LAND, hitPoints: derived(20), hitDice: "3d8" },
        { ref: SKY, hitPoints: derived(16), hitDice: "3d6" },
      ],
    };
    renderCompanions(withCompanions([companion]));

    const card = within(screen.getByRole("region", { name: "Primal Companion" }));
    expect(card.getByText("Choose which creature Primal Companion grants.")).toBeInTheDocument();
    fireEvent.click(card.getByRole("combobox", { name: "Primal Companion choice" }));
    fireEvent.click(screen.getByRole("option", { name: "Beast of the Sky" }));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([url, init]) => url === "/api/characters/1" && init?.body),
      ).toBe(true),
    );
    const [, init] = fetchMock.mock.calls.find(([url]) => url === "/api/characters/1") ?? [];
    expect(JSON.parse(String(init?.body)).featureChoices).toEqual([
      { feature: PRIMAL_COMPANION, options: [SKY] },
    ]);
  });

  it("shows the beast the character picked", async () => {
    stubFetchByUrl(MONSTERS);
    const record = characterRecord("1", "Vex");
    renderCompanions(
      withCompanions([
        {
          feature: PRIMAL_COMPANION,
          attackBonus: derived(5),
          creatures: [
            { ref: LAND, hitPoints: derived(20), hitDice: "3d8" },
            { ref: SKY, hitPoints: derived(16), hitDice: "3d6" },
          ],
        },
      ]),
      {
        ...record,
        definition: {
          ...record.definition,
          featureChoices: [{ feature: PRIMAL_COMPANION, options: [LAND] }],
        },
      },
    );

    const card = within(screen.getByRole("region", { name: "Beast of the Land" }));
    expect((await card.findByText("Hit Points")).parentElement).toHaveTextContent("20 (3d8)");
    expect(card.getByText("Armor Class").parentElement).toHaveTextContent("16 (natural armor)");
  });

  it("shows the 2024 Primal Companion's beast under Feature Companions with the ranger's Wisdom, and rolls under its name", async () => {
    const feature = {
      ...PRIMAL_COMPANION,
      source: "XPHB",
      classSource: "XPHB",
      subclass: { shortName: "Beast Master", source: "XPHB" },
    };
    const land = { name: "Beast of the Land", source: "XPHB" };
    const fetchMock = stubFetchByUrl({
      ...MONSTERS,
      "/api/catalog/monster/Beast%20of%20the%20Land/XPHB": {
        ...row("Beast of the Land", {
          source: "XPHB",
          ac: [{ special: "13 plus your Wisdom modifier" }],
          str: 14,
          dex: 14,
          con: 15,
          int: 8,
          wis: 14,
          cha: 11,
          trait: [
            {
              name: "Primal Bond",
              entries: ["Add your Proficiency Bonus to any ability check or saving throw."],
            },
          ],
          action: [
            {
              name: "Beast's Strike",
              entries: [
                "{@atkr m} {@hitYourSpellAttack Bonus equals your spell attack modifier}, reach 5 ft. {@h}{@damage 1d8 + 2} plus your Wisdom modifier Slashing damage.",
              ],
            },
          ],
        }),
        source: "XPHB",
        edition: "one",
      },
    });
    const block = withCompanions([
      {
        feature,
        attackBonus: derived(5),
        creatures: [{ ref: land, hitPoints: derived(20), hitDice: "3d8" }],
      },
    ]);
    renderCompanions(
      { ...block, abilityModifiers: { ...block.abilityModifiers, wis: derived(3) } },
      characterRecord("1", "Vex"),
    );

    const granted = await screen.findByRole("region", { name: "Feature Companions" });
    const card = within(within(granted).getByRole("region", { name: "Beast of the Land" }));
    expect((await card.findByText("Hit Points")).parentElement).toHaveTextContent("20 (3d8)");
    expect(card.getByText("Armor Class").parentElement).toHaveTextContent("Armor Class 16");
    expect(card.getByText("Saving Throws").parentElement).toHaveTextContent(
      "Str +5, Dex +5, Con +5, Int +2, Wis +5, Cha +3",
    );
    fireEvent.click(card.getByRole("button", { name: "Roll +5" }));
    fireEvent.click(card.getByRole("button", { name: "Roll 1d8 + 5" }));

    await waitFor(() =>
      expect(loggedRolls(fetchMock)).toEqual([
        expect.objectContaining({
          type: "attack",
          origin: "Beast of the Land",
          notation: "1d20+5",
        }),
        expect.objectContaining({ type: "damage", origin: "Beast of the Land", notation: "1d8+5" }),
      ]),
    );
  });

  it("offers Ranger's Companion the Medium or smaller beasts of rating 1/4 or lower, and saves the pick", async () => {
    const fetchMock = stubFetchByUrl({ ...MONSTERS, "/api/characters/1": ranger([WOLF]) });
    renderCompanions(withCompanions([], [rangersCompanion(12)]), ranger());

    const card = within(screen.getByRole("region", { name: "Ranger's Companion" }));
    expect(card.getByText("Choose the beast Ranger's Companion grants.")).toBeInTheDocument();
    fireEvent.click(card.getByRole("button", { name: "Choose the Ranger's Companion beast" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Medium or smaller, CR 1/4 or lower")).toBeInTheDocument();
    fireEvent.click(await dialog.findByRole("combobox", { name: "Beast" }));
    fireEvent.click(dialog.getByRole("option", { name: /^Wolf/ }));
    fireEvent.click(dialog.getByRole("button", { name: "Choose" }));

    expect(await screen.findByRole("region", { name: "Wolf" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const [, init] = fetchMock.mock.calls.find(([url]) => url === "/api/characters/1") ?? [];
    expect(JSON.parse(String(init?.body)).featureChoices).toEqual([
      { feature: RANGERS_COMPANION, options: [WOLF] },
    ]);
  });

  it("shows the beast Ranger's Companion picked with the proficiency bonus added, and the higher hit points", async () => {
    stubFetchByUrl(MONSTERS);
    renderCompanions(withCompanions([], [rangersCompanion(20)]), ranger([WOLF]));

    const card = within(screen.getByRole("region", { name: "Wolf" }));
    expect((await card.findByText("Hit Points")).parentElement).toHaveTextContent("Hit Points 20");
    expect(card.getByText("Armor Class").parentElement).toHaveTextContent("16 (natural armor)");
    expect(card.getByText("Skills").parentElement).toHaveTextContent("Perception +6, Stealth +7");
    expect(card.getByText("Bite").parentElement).toHaveTextContent("+7 to hit. Hit: 10 (2d4 + 5)");
  });

  it("rolls the Steel Defender's attack with the summoner's attack bonus, logged under its name", async () => {
    const fetchMock = stubFetchByUrl(MONSTERS);
    renderCompanions(
      withCompanions([
        {
          feature: STEEL_DEFENDER,
          attackBonus: derived(7),
          creatures: [{ ref: { name: "Steel Defender", source: "TCE" }, hitPoints: derived(30) }],
        },
      ]),
    );

    const card = within(await screen.findByRole("region", { name: "Steel Defender" }));
    fireEvent.click(await card.findByRole("button", { name: "Roll +7" }));

    await waitFor(() =>
      expect(loggedRolls(fetchMock)).toEqual([
        expect.objectContaining({ type: "attack", origin: "Steel Defender", notation: "1d20+7" }),
      ]),
    );
  });

  it("rolls the companion beast's attack and damage with the proficiency bonus added, logged under its name", async () => {
    const fetchMock = stubFetchByUrl(MONSTERS);
    renderCompanions(withCompanions([], [rangersCompanion(20)]), ranger([WOLF]));

    const card = within(screen.getByRole("region", { name: "Wolf" }));
    fireEvent.click(await card.findByRole("button", { name: "Roll +7" }));
    fireEvent.click(card.getByRole("button", { name: "Roll 2d4 + 5" }));

    await waitFor(() =>
      expect(loggedRolls(fetchMock)).toEqual([
        expect.objectContaining({ type: "attack", origin: "Wolf", notation: "1d20+7" }),
        expect.objectContaining({ type: "damage", origin: "Wolf", notation: "2d4+5" }),
      ]),
    );
  });

  it("shows the Steel Defender's stored hit points beside its maximum, and damages it", async () => {
    const key = featureKey(STEEL_DEFENDER);
    const creature = { name: "Steel Defender", source: "TCE" };
    const fetchMock = stubWithState([{ key, creature, damage: 12 }]);
    renderCompanions(
      withCompanions([
        {
          feature: STEEL_DEFENDER,
          attackBonus: derived(7),
          creatures: [
            {
              ref: { name: "Steel Defender", source: "TCE" },
              hitPoints: derived(30),
              hitDice: "5d8",
            },
          ],
        },
      ]),
    );

    const card = within(await screen.findByRole("region", { name: "Steel Defender" }));
    expect(await card.findByText("18 / 30 hit points")).toBeInTheDocument();
    fireEvent.change(card.getByRole("spinbutton", { name: "Steel Defender hit point amount" }), {
      target: { value: "5" },
    });
    fireEvent.click(card.getByRole("button", { name: "Damage Steel Defender" }));

    expect(await card.findByText("13 / 30 hit points")).toBeInTheDocument();
    expect(writtenState(fetchMock).map((state) => state.companionDamage)).toEqual([
      [{ key, creature, damage: 17 }],
    ]);
  });

  it("heals Ranger's Companion's beast no higher than its maximum, storing no damage at full", async () => {
    const key = featureKey(RANGERS_COMPANION);
    const fetchMock = stubWithState([{ key, creature: WOLF, damage: 5 }]);
    renderCompanions(withCompanions([], [rangersCompanion(20)]), ranger([WOLF]));

    const card = within(screen.getByRole("region", { name: "Wolf" }));
    expect(await card.findByText("15 / 20 hit points")).toBeInTheDocument();
    fireEvent.change(card.getByRole("spinbutton", { name: "Wolf hit point amount" }), {
      target: { value: "10" },
    });
    fireEvent.click(card.getByRole("button", { name: "Heal Wolf" }));

    expect(await card.findByText("20 / 20 hit points")).toBeInTheDocument();
    expect(writtenState(fetchMock).map((state) => state.companionDamage)).toEqual([[]]);
  });

  it("shows a newly picked beast at full, though the beast it replaced took damage", async () => {
    const panther = { name: "Panther", source: "MM" };
    stubWithState([{ key: featureKey(RANGERS_COMPANION), creature: panther, damage: 5 }]);
    renderCompanions(withCompanions([], [rangersCompanion(20)]), ranger([WOLF]));

    const card = within(screen.getByRole("region", { name: "Wolf" }));
    expect(await card.findByText("20 / 20 hit points")).toBeInTheDocument();
  });

  it("shows no Feature Companions heading for a character no feature grants a creature", async () => {
    stubFetchByUrl({ ...MONSTERS, "/api/characters/1/state": stateRecord() });
    renderCompanions(withCompanions([]));

    expect(await screen.findByRole("region", { name: "Summoned Creatures" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Feature Companions" })).not.toBeInTheDocument();
    expect(screen.getByText("None summoned.")).toBeInTheDocument();
  });
});
