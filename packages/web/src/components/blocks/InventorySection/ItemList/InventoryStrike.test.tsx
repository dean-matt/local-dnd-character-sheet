import {
  type CharacterDerived,
  type CharacterState,
  characterDefinitionSchema,
} from "@dnd/character";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterKey } from "../../../../hooks/characterKeys.ts";
import { characterRecord, derivedRecord, stateRecord } from "../../../../test/records.ts";
import { stubFetchByUrl } from "../../../../test/stubFetch.ts";
import { RollingFor } from "../../../rollerContext.ts";
import { InventoryStrike } from "./InventoryStrike.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const longsword: CharacterDerived["attacks"][number] = {
  entry: 0,
  ability: "str",
  attackBonus: { computed: 5, manual: null, terms: [{ label: "Strength", value: 5 }] },
  critThreshold: { computed: 19, manual: null, terms: [] },
  damage: {
    dice: "1d8",
    type: "slashing",
    modifier: { computed: 3, manual: null, terms: [{ label: "Strength", value: 3 }] },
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
} as unknown as CharacterDerived["attacks"][number];

const sneakAttack = {
  source: "Sneak Attack",
  dice: "3d6",
  bonus: 0,
  type: null,
  offer: { condition: "with advantage", oncePerTurn: true, slot: null },
};

function renderStrike(attack = longsword, state: Partial<CharacterState> = {}) {
  const posts: Record<string, unknown>[] = [];
  const play = stateRecord();
  stubFetchByUrl({
    "/api/characters/1/inventory": { items: [{ name: "Longsword" }] },
    "/api/characters/1/state": { ...play, state: { ...play.state, ...state } },
  });
  const base = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
    if (String(url) !== "/api/characters/1/rolls") return base(url, init);
    if (init?.method === "POST") posts.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ id: 1, total: 9, dice: [] }), { status: 201 });
  });
  const record = characterRecord("1", "Vex");
  const character = {
    ...record,
    definition: characterDefinitionSchema.parse({
      ...record.definition,
      inventory: [{ ref: { name: "Longsword", source: "PHB" }, equipped: true }],
    }),
  };
  const derived = { ...derivedRecord(), attacks: [attack] };
  const client = new QueryClient();
  client.setQueryData(characterKey("1"), character);
  render(
    <QueryClientProvider client={client}>
      <RollingFor value="1">
        <InventoryStrike character={character} derived={derived} attack={attack} name="Longsword" />
      </RollingFor>
    </QueryClientProvider>,
  );
  return { posts };
}

describe("InventoryStrike", () => {
  it("rolls the attack and the damage from the first two parts, each labelled and typed", async () => {
    const { posts } = renderStrike();
    fireEvent.click(await screen.findByRole("button", { name: "Roll Longsword attack" }));
    fireEvent.click(screen.getByRole("button", { name: "Roll Longsword damage" }));

    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts.map((post) => [post.label, post.notation, post.type, post.origin])).toEqual([
      ["Longsword attack", "1d20+5", "attack", "Longsword"],
      ["Longsword damage", "1d8+3", "damage", "Longsword"],
    ]);
  });

  it("leaves the damage type off the damage roll, which the row's chips name", async () => {
    renderStrike();
    const damage = await screen.findByRole("button", { name: "Roll Longsword damage" });
    expect(damage).toHaveTextContent(/^1d8\+3$/);
  });

  it("opens one breakdown of the attack and the damage from the third part", async () => {
    renderStrike();
    fireEvent.click(await screen.findByRole("button", { name: "Longsword breakdown" }));
    const breakdown = screen.getByRole("group", { name: "Longsword breakdown" });
    expect(
      within(breakdown)
        .getAllByRole("heading")
        .map(({ textContent }) => textContent),
    ).toEqual(["Attack bonus+5", "Critical hit on19", "Damage dice1d8", "Damage modifier+3"]);
  });

  it("offers a feature's damage in its Roll options and adds it to the damage roll", async () => {
    const { posts } = renderStrike({ ...longsword, featureDamage: [sneakAttack] });
    fireEvent.click(await screen.findByRole("button", { name: /^Longsword roll options/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Sneak Attack +3d6, with advantage" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Roll Longsword damage with Sneak Attack" }),
    );

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({ notation: "1d8+3d6+3" });
  });

  it("rolls nothing while a form holds the character, and still opens its breakdown", async () => {
    renderStrike(longsword, {
      wildShape: { name: "Wolf", source: "MM", hitPoints: { current: 11, maximum: 11 } },
    } as Partial<CharacterState>);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Roll Longsword attack" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Roll Longsword damage" })).toBeDisabled();
    });
    expect(screen.getByRole("button", { name: "Longsword breakdown" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Longsword breakdown" }));
    expect(screen.getByRole("group", { name: "Longsword breakdown" })).toHaveTextContent(
      "Can't be wielded in Wolf form",
    );
    expect(screen.queryByRole("button", { name: /roll options/ })).toBeNull();
  });

  describe("firing ammunition", () => {
    const bow = (quantity: number) =>
      ({
        ...longsword,
        ability: "dex",
        damage: null,
        ammunition: {
          type: "arrow|phb",
          stacks: quantity ? [{ entry: 1, quantity }] : [],
        },
      }) as unknown as CharacterDerived["attacks"][number];

    function renderBow(quantity: number) {
      const posts: unknown[] = [];
      const writes: { definition: { inventory: { quantity?: number }[] } }[] = [];
      const play = stateRecord();
      const record = characterRecord("1", "Vex");
      const character = {
        ...record,
        definition: characterDefinitionSchema.parse({
          ...record.definition,
          inventory: [
            { ref: { name: "Shortbow", source: "PHB" }, equipped: true },
            ...(quantity ? [{ ref: { name: "Arrow", source: "PHB" }, quantity }] : []),
          ],
        }),
      };
      stubFetchByUrl({
        "/api/characters/1/inventory": { items: [{ name: "Shortbow" }, { name: "Arrow" }] },
        "/api/characters/1/state": play,
      });
      const base = globalThis.fetch;
      vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        const body = init?.body && JSON.parse(String(init.body));
        if (String(input).endsWith("/rolls")) {
          posts.push(body);
          return Response.json({ id: 1, total: 9, dice: [] }, { status: 201 });
        }
        if (init?.method !== "PUT") return base(input, init);
        writes.push(body);
        return Response.json({
          character: { ...character, definition: body.definition },
          state: play,
        });
      });
      const client = new QueryClient();
      client.setQueryData(characterKey("1"), character);
      const tree = (attack: CharacterDerived["attacks"][number]) => (
        <QueryClientProvider client={client}>
          <RollingFor value="1">
            <InventoryStrike
              character={character}
              derived={{ ...derivedRecord(), attacks: [attack] }}
              attack={attack}
              name="Shortbow"
            />
          </RollingFor>
        </QueryClientProvider>
      );
      const { rerender } = render(tree(bow(quantity)));
      return { posts, writes, restock: (more: number) => rerender(tree(bow(more))) };
    }

    const fire = async () =>
      fireEvent.click(await screen.findByRole("button", { name: "Roll Shortbow attack" }));

    it("spends one piece with the attack roll, as the Attacks card does", async () => {
      const { posts, writes } = renderBow(3);
      await fire();

      await waitFor(() => expect(posts).toHaveLength(1));
      expect(writes).toHaveLength(1);
      expect(writes[0]?.definition.inventory[1]?.quantity).toBe(2);
    });

    it("refuses the roll at none left, and drops the refusal once ammunition is added", async () => {
      const { posts, restock } = renderBow(0);
      await fire();

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Shortbow has no ammunition left to fire.",
      );
      expect(posts).toHaveLength(0);
      restock(5);
      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    });
  });
});
