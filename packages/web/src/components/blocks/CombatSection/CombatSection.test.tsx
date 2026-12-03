import type { CharacterStateRecord } from "@dnd/character";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterKey, characterStateKey } from "../../../hooks/characterKeys.ts";
import { monsterRowQuery } from "../../../hooks/useMonsterRow.ts";
import { characterRecord, derivedRecord, stateRecord } from "../../../test/records.ts";
import { renderWithClient } from "../../../test/renderWithClient.tsx";
import { AbilitiesSection } from "../AbilitiesSection/AbilitiesSection.tsx";
import { CombatSection } from "./CombatSection.tsx";

const COMBAT_CARDS = ["Encounter", "Turn Economy", "Actions", "Attacks & Spellcasting"];

afterEach(() => vi.unstubAllGlobals());

function stubReads() {
  const reads: Record<string, unknown> = {
    "/api/characters/1/state": stateRecord(),
    "/api/characters/1/inventory": { items: [] },
    "/api/characters/1/features": { groups: [] },
  };
  vi.stubGlobal(
    "fetch",
    async (url: RequestInfo | URL) => new Response(JSON.stringify(reads[String(url)] ?? [])),
  );
}

describe("CombatSection", () => {
  it("waits for the character and its derived block", () => {
    renderWithClient(<CombatSection character={characterRecord("1", "Vex")} derived={undefined} />);
    expect(screen.getByText("Combat isn't available yet.")).toBeInTheDocument();
  });

  it("holds the in-combat cards, which the Abilities section no longer shows", async () => {
    stubReads();
    const character = characterRecord("1", "Vex");
    const derived = derivedRecord(character.definition);
    const { unmount } = renderWithClient(<CombatSection character={character} derived={derived} />);
    for (const name of COMBAT_CARDS) {
      expect(await screen.findByRole("region", { name })).toBeInTheDocument();
    }
    unmount();

    renderWithClient(<AbilitiesSection character={character} derived={derived} />);
    for (const name of COMBAT_CARDS) {
      expect(screen.queryByRole("region", { name })).not.toBeInTheDocument();
    }
    expect(screen.getByRole("region", { name: "Saving Throws" })).toBeInTheDocument();
  });

  it.each([
    ["none", []],
    [
      "one",
      [
        {
          id: "a",
          creature: { name: "Wolf", source: "MM" },
          hitPoints: { current: 11, maximum: 11 },
        },
      ],
    ],
  ])("opens the summon dialog from Add summon with %s summoned", async (_, summons) => {
    const record = stateRecord();
    vi.stubGlobal("fetch", async (url: RequestInfo | URL) =>
      String(url) === "/api/characters/1/state"
        ? new Response(JSON.stringify({ ...record, state: { ...record.state, summons } }))
        : new Response(JSON.stringify({ error: "not stubbed" }), { status: 404 }),
    );
    const character = characterRecord("1", "Vex");
    renderWithClient(
      <CombatSection character={character} derived={derivedRecord(character.definition)} />,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Add summon" }));
    expect(
      await screen.findByRole("dialog", { name: "Add a summoned creature" }),
    ).toBeInTheDocument();
  });

  it("rolls the form's initiative while Polymorphed, and the character's own once it ends", async () => {
    // The fields the bonus reads are the 2024 Giant Ape's, at the pinned tag.
    const giantApe = {
      type: "monster",
      name: "Giant Ape",
      source: "XMM",
      edition: "one" as const,
      json: {
        str: 23,
        dex: 14,
        con: 18,
        int: 7,
        wis: 12,
        cha: 7,
        ac: [12],
        cr: "7",
        speed: { walk: 40, climb: 40 },
        initiative: { proficiency: 1 },
      },
    };
    let state: CharacterStateRecord = {
      ...stateRecord(),
      state: { ...stateRecord().state, polymorph: { name: "Giant Ape", source: "XMM" } },
    };
    const notations: string[] = [];
    vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const sent = JSON.parse(String(init.body));
        notations.push(sent.roll.notation);
        state = { ...state, state: sent.state };
        return Response.json({ character, state });
      }
      if (String(url) === "/api/catalog/monster/Giant%20Ape/XMM") return Response.json(giantApe);
      if (String(url) === "/api/characters/1/state") return Response.json(state);
      return Response.json([]);
    });
    const character = characterRecord("1", "Vex");
    const derived = derivedRecord(character.definition);
    // Seeded and never stale, so the first render already holds the form and no refetch lands
    // over the writes below.
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(characterKey("1"), character);
    client.setQueryData(characterStateKey("1"), state);
    client.setQueryData(monsterRowQuery(state.state.polymorph).queryKey, giantApe);
    render(
      <QueryClientProvider client={client}>
        <CombatSection
          character={character}
          derived={{ ...derived, initiative: { computed: 1, manual: 7, terms: [] } }}
        />
      </QueryClientProvider>,
    );
    const roll = async (count: number) => {
      fireEvent.click(screen.getByRole("button", { name: /^(Roll|Reroll) initiative$/ }));
      await waitFor(() => expect(notations).toHaveLength(count));
    };

    await roll(1);
    // The write invalidates the state, and a refetch landing after the edit below would bring
    // the form back.
    await waitFor(() =>
      expect(client.isMutating() + client.isFetching({ queryKey: characterStateKey("1") })).toBe(0),
    );
    expect(screen.getByRole("button", { name: "Reroll initiative" })).toBeInTheDocument();
    act(() => {
      state = stateRecord();
      client.setQueryData(characterStateKey("1"), state);
    });
    // The state that drops the form also drops the encounter, so the button's name changes in
    // the same render the form leaves.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Roll initiative" })).toBeInTheDocument(),
    );
    await roll(2);

    expect(notations).toEqual(["1d20+5", "1d20+7"]);
  });
});
