import type { SheetFeature } from "@dnd/catalog";
import type { CharacterDefinition, CharacterRecord } from "@dnd/character";
import { QueryClient, QueryClientProvider, skipToken, useQuery } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterKey } from "../../../hooks/characterKeys.ts";
import { characterRecord, derivedRecord } from "../../../test/records.ts";
import { FeaturePicks } from "./FeaturePicks.tsx";

const ARCANA = { name: "Arcana", source: "XPHB" };
const HISTORY = { name: "History", source: "XPHB" };
const EXPERTISE = {
  name: "Expertise",
  source: "PHB",
  className: "Rogue",
  classSource: "PHB",
  level: 1,
};
const ELVISH = { type: "language", name: "Elvish", source: "PHB", edition: "classic" };
const PICKS: NonNullable<SheetFeature["picks"]> = {
  feature: EXPERTISE,
  offers: [{ fields: ["expertise"], count: 2, from: null }],
};

const base = (): CharacterRecord => {
  const record = characterRecord("1", "Vex");
  return {
    ...record,
    definition: {
      ...record.definition,
      proficiencies: {
        ...record.definition.proficiencies,
        skills: [
          { ref: ARCANA, level: "proficient" },
          { ref: HISTORY, level: "proficient" },
        ],
      },
    },
  };
};

const derivedFor = (record: CharacterRecord) => {
  const modifier = { computed: 0, manual: null, terms: [] };
  const skills = [ARCANA, HISTORY].map((ref) => ({
    ref,
    ability: "int" as const,
    modifier,
    passive: { ...modifier, computed: 10 },
  }));
  return { ...derivedRecord(record.definition), skills };
};

function stubApi(record: CharacterRecord) {
  const writes: CharacterDefinition[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (init?.method === "PUT") {
      const definition = JSON.parse(String(init.body)) as CharacterDefinition;
      writes.push(definition);
      return json({ ...record, definition });
    }
    if (url.startsWith("/api/search?")) {
      const items =
        new URL(url, "http://sheet").searchParams.get("type") === "language" ? [ELVISH] : [];
      return json({ items, total: items.length, limit: 200, offset: 0 });
    }
    if (url === "/api/humanoid-races") return json({ items: ["gnoll", "kuo-toa", "orc"] });
    return new Response(JSON.stringify({ error: `nothing at ${url}` }), { status: 404 });
  });
  return writes;
}

function Seeded({ name, picks }: { name: string; picks: typeof PICKS }) {
  const { data } = useQuery<CharacterRecord>({ queryKey: characterKey("1"), queryFn: skipToken });
  return data ? <FeaturePicks character={data} name={name} picks={picks} /> : null;
}

function renderSeeded(record: CharacterRecord, name = "Expertise", picks = PICKS) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData(characterKey("1"), record);
  client.setQueryData([...characterKey("1"), "derived"], derivedFor(record));
  render(
    <QueryClientProvider client={client}>
      <Seeded name={name} picks={picks} />
    </QueryClientProvider>,
  );
}

const pick = async (name: string, option: string) => {
  fireEvent.click(await screen.findByRole("combobox", { name }));
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: option }));
};

afterEach(() => vi.unstubAllGlobals());

describe("FeaturePicks", () => {
  it("saves each skill picked under the feature's key", async () => {
    const record = base();
    const writes = stubApi(record);
    renderSeeded(record);

    await pick("Expertise expertise, 1 of 2", "Arcana");
    await waitFor(() =>
      expect(writes.at(-1)?.featureChoices).toEqual([
        { feature: EXPERTISE, options: [], picks: { expertise: ["arcana"] } },
      ]),
    );
  });

  it("does not offer a skill the other slot holds", async () => {
    const record = base();
    record.definition.featureChoices = [
      { feature: EXPERTISE, options: [], picks: { expertise: ["arcana"] } },
    ];
    stubApi(record);
    renderSeeded(record);

    const control = await screen.findByRole("combobox", { name: "Expertise expertise, 2 of 2" });
    fireEvent.click(control);
    expect(
      within(screen.getByRole("listbox"))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["History"]);
  });

  it("saves a favored enemy picked from the offered names", async () => {
    const record = base();
    const writes = stubApi(record);
    const favoredEnemy = { ...EXPERTISE, name: "Favored Enemy", className: "Ranger" };
    renderSeeded(record, "Favored Enemy", {
      feature: favoredEnemy,
      offers: [{ fields: ["enemy"], count: 1, from: ["fey", "undead"] }],
    });

    await pick("Favored Enemy enemy type", "Undead");
    await waitFor(() =>
      expect(writes.at(-1)?.featureChoices).toEqual([
        { feature: favoredEnemy, options: [], picks: { enemy: ["undead"] } },
      ]),
    );
  });

  it("saves up to two humanoid races, listed or typed, and drops them for a type", async () => {
    const record = base();
    const writes = stubApi(record);
    const favoredEnemy = { ...EXPERTISE, name: "Favored Enemy", className: "Ranger" };
    renderSeeded(record, "Favored Enemy", {
      feature: favoredEnemy,
      offers: [{ fields: ["enemy"], count: 1, from: ["humanoids", "undead"] }],
    });
    const saved = (picks: object) =>
      waitFor(() =>
        expect(writes.at(-1)?.featureChoices).toEqual([
          { feature: favoredEnemy, options: [], picks },
        ]),
      );

    expect(
      await screen.findByRole("combobox", { name: "Favored Enemy enemy type" }),
    ).toHaveTextContent("Choose enemy type");
    await pick("Favored Enemy enemy type", "Two humanoid races");
    await saved({ enemy: ["humanoids"] });
    const races = await screen.findByRole("button", { name: "Humanoid races Choose 2 races" });
    fireEvent.click(races);
    const list = screen.getByRole("group", { name: "Races to choose, up to 2" });
    expect(
      (await within(list).findAllByRole("checkbox")).map(
        (box) => box.closest("label")?.textContent,
      ),
    ).toEqual(["Gnoll", "Kuo-toa", "Orc"]);

    fireEvent.click(within(list).getByRole("checkbox", { name: "Gnoll" }));
    await saved({ enemy: ["humanoids"], humanoids: ["gnoll"] });
    fireEvent.change(within(list).getByRole("searchbox"), { target: { value: " Hobgoblin " } });
    fireEvent.click(within(list).getByRole("button", { name: 'Add "Hobgoblin"' }));
    await saved({ enemy: ["humanoids"], humanoids: ["gnoll", "hobgoblin"] });
    await waitFor(() => expect(within(list).getByRole("checkbox", { name: "Orc" })).toBeDisabled());
    expect(within(list).getByRole("checkbox", { name: "Hobgoblin" })).toBeChecked();

    await pick("Favored Enemy enemy type", "Undead");
    await saved({ enemy: ["undead"] });
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /^Humanoid races/ })).toBeNull(),
    );
  });

  it("saves the Eldritch Cannon built under the feature's key", async () => {
    const record = base();
    const writes = stubApi(record);
    const cannon = { ...EXPERTISE, name: "Eldritch Cannon", className: "Artificer" };
    renderSeeded(record, "Eldritch Cannon", {
      feature: cannon,
      offers: [
        { fields: ["option"], count: 1, from: ["flamethrower", "force ballista", "protector"] },
      ],
    });

    await pick("Eldritch Cannon option", "Protector");
    await waitFor(() =>
      expect(writes.at(-1)?.featureChoices).toEqual([
        { feature: cannon, options: [], picks: { option: ["protector"] } },
      ]),
    );
  });

  it("offers a rogue's thieves' tools beside its skills, where the rogue holds them", async () => {
    const record = base();
    const options = async () => {
      fireEvent.click(await screen.findByRole("combobox", { name: "Expertise expertise, 1 of 2" }));
      return within(screen.getByRole("listbox"))
        .getAllByRole("option")
        .map((option) => option.textContent);
    };
    const offers = [
      { fields: ["expertise"], count: 2, from: ["thieves' tools"], orAny: ["expertise"] },
    ] satisfies (typeof PICKS)["offers"];
    stubApi(record);
    renderSeeded(record, "Expertise", { feature: EXPERTISE, offers });
    expect(await options()).toEqual(["Arcana", "History"]);
    cleanup();

    record.definition.proficiencies.tools = [{ name: "Thieves' Tools", level: "proficient" }];
    const writes = stubApi(record);
    renderSeeded(record, "Expertise", { feature: EXPERTISE, offers });
    expect(await options()).toEqual(["Thieves' Tools", "Arcana", "History"]);
    fireEvent.click(
      within(screen.getByRole("listbox")).getByRole("option", { name: "Thieves' Tools" }),
    );
    await waitFor(() =>
      expect(writes.at(-1)?.featureChoices).toEqual([
        { feature: EXPERTISE, options: [], picks: { expertise: ["thieves' tools"] } },
      ]),
    );
  });

  it("offers a Cavalier any language in place of a listed skill", async () => {
    const record = base();
    const writes = stubApi(record);
    const bonus = {
      ...EXPERTISE,
      name: "Bonus Proficiency",
      source: "XGE",
      className: "Fighter",
      subclass: { shortName: "Cavalier", source: "XGE" },
      level: 3,
    };
    renderSeeded(record, "Bonus Proficiency", {
      feature: bonus,
      offers: [
        { fields: ["skills"], count: 1, from: ["history", "insight"], orAny: ["languages"] },
      ],
    });

    fireEvent.click(
      await screen.findByRole("combobox", { name: "Bonus Proficiency skill or language" }),
    );
    await waitFor(() =>
      expect(
        within(screen.getByRole("listbox"))
          .getAllByRole("option")
          .map((option) => option.textContent),
      ).toEqual(["History", "Insight", "Elvish"]),
    );
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Elvish" }));
    await waitFor(() =>
      expect(writes.at(-1)?.featureChoices).toEqual([
        { feature: bonus, options: [], picks: { languages: ["elvish"] } },
      ]),
    );
  });
});
