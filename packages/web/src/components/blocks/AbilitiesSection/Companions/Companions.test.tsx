import type { CharacterDerived, CharacterRecord } from "@dnd/character";
import { QueryClient, QueryClientProvider, skipToken, useQuery } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterKey } from "../../../../hooks/characterKeys.ts";
import { characterRecord, derivedRecord } from "../../../../test/records.ts";
import { stubFetchByUrl } from "../../../../test/stubFetch.ts";
import { Companions } from "./Companions.tsx";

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
const LAND = { name: "Beast of the Land", source: "TCE" };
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
};

const withCompanions = (companions: CharacterDerived["companions"]): CharacterDerived => ({
  ...derivedRecord(),
  proficiencyBonus: derived(3),
  companions,
});

/** Reads the character from the cache, as the sheet does, so a write's response reaches it. */
function Seeded({ id, block }: { id: string; block: CharacterDerived }) {
  const { data } = useQuery<CharacterRecord>({ queryKey: characterKey(id), queryFn: skipToken });
  return data ? <Companions character={data} derived={block} /> : null;
}

function renderCompanions(block: CharacterDerived, character = characterRecord("1", "Vex")) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData(characterKey(character.id), character);
  render(
    <QueryClientProvider client={client}>
      <Seeded id={character.id} block={block} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Companions", () => {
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

  it("renders nothing for a character no feature grants a creature", () => {
    renderCompanions(withCompanions([]));
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });
});
