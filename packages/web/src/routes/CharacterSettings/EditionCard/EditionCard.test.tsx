import { type CharacterRecord, characterDefinitionSchema } from "@dnd/character";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterKey } from "../../../hooks/characterKeys.ts";
import { identityRecord } from "../../../test/records.ts";
import { EditionCard } from "./EditionCard.tsx";

const phb = (name: string) => ({ name, source: "PHB" });
const xphb = (name: string) => ({ name, source: "XPHB" });

const classicRecord = (): CharacterRecord => recordIn("classic", phb, phb("High"));

/** A Fighter 2 of `edition`, each row from the book `row` names, holding `subrace` where given. */
const recordIn = (
  edition: "classic" | "one",
  row: (name: string) => { name: string; source: string },
  subrace?: { name: string; source: string },
): CharacterRecord => {
  const record = identityRecord();
  return {
    ...record,
    edition,
    definition: characterDefinitionSchema.parse({
      name: record.name,
      edition,
      levels: [{ class: row("Fighter") }, { class: row("Fighter"), rolled: 7 }],
      race: row("Elf"),
      ...(subrace && { subrace }),
      background: row("Soldier"),
      abilityScores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
      proficiencies: {
        savingThrows: [],
        skills: [{ ref: row("Athletics"), level: "proficient" }],
        armor: [],
        weapons: [],
        tools: [],
        languages: [],
      },
      inventory: [],
      spells: [],
      money: { gold: 40 },
    }),
  };
};

type Sent = { url: string; method: string; body: unknown; headers: Record<string, string> };

const NO_SPELLS = {
  spells: [],
  blocks: [],
  picks: { cantrips: 0, spells: 0, learned: 0, alternatives: false },
};

/** What each read the dialog makes answers, by a part of its URL; anything else is not in the catalog. */
const READS: [string, unknown][] = [
  ["/search?", { items: [], total: 0, limit: 200, offset: 0 }],
  ["/spells/granted?", NO_SPELLS],
  ["/backgrounds?", { items: [], total: 0 }],
  ["/feats?", { items: [], total: 0 }],
  ["/homebrew/", []],
];

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/**
 * The API as the dialog reads it: each pick's counterpart is the row `counterpart` names, by
 * default the `XPHB` row of its name for every pick but the subrace `High`; `reads` answer
 * before the defaults; any other row is not in the catalog; and a write answers with the
 * record it was sent.
 */
function stubApi(
  record: CharacterRecord,
  {
    reads = [],
    counterpart = (name) => (name === "High" ? null : xphb(name)),
  }: {
    reads?: [string, unknown][];
    counterpart?: (name: string) => { name: string; source: string } | null;
  } = {},
) {
  const sent: Sent[] = [];
  const answer = (url: string, method: string, body: { refs?: { name: string }[] }) => {
    if (url.endsWith("/counterparts"))
      return reply({ refs: body.refs?.map(({ name }) => counterpart(name)) });
    if (method === "PUT") return reply({ ...record, definition: body });
    const read = [...reads, ...READS].find(([part]) => url.includes(part));
    return read ? reply(read[1]) : reply({ error: "not in the catalog" }, 404);
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      sent.push({ url, method, body, headers: (init?.headers ?? {}) as Record<string, string> });
      return answer(url, method, body);
    }),
  );
  return sent;
}

function renderCard(record: CharacterRecord) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  client.setQueryData(characterKey(record.id), record);
  render(
    <QueryClientProvider client={client}>
      <EditionCard character={record} buttonClass="" />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("EditionCard", () => {
  it("shows what the change does, and saves nothing until each pick without a counterpart is resolved", async () => {
    const record = classicRecord();
    const sent = stubApi(record);
    renderCard(record);

    fireEvent.click(screen.getByRole("button", { name: "Change to the 2024 rules" }));
    const dialog = within(screen.getByRole("dialog"));
    await waitFor(() =>
      expect(dialog.queryByText(/picks move from their 2014 rows/)).not.toBeNull(),
    );
    expect(dialog.getByText("Subrace: High (PHB)")).toBeInTheDocument();
    expect(dialog.getByText("One choice is left to make.")).toBeInTheDocument();

    const save = dialog.getByRole("button", { name: "Change to 2024" });
    expect(save).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(save);
    expect(sent.some((request) => request.method === "PUT")).toBe(false);

    fireEvent.click(dialog.getByRole("button", { name: "Remove High" }));
    expect(dialog.getByText("Subrace: High is removed")).toBeInTheDocument();
    await waitFor(() => expect(save).toHaveAttribute("aria-disabled", "false"));
    fireEvent.click(save);

    await waitFor(() => expect(sent.filter((request) => request.method === "PUT")).toHaveLength(1));
    const put = sent.find((request) => request.method === "PUT");
    expect(put?.headers["Undo-Entry"]).toBe("own");
    expect(put?.body).toMatchObject({
      edition: "one",
      levels: [{ class: xphb("Fighter") }, { class: xphb("Fighter"), rolled: 7 }],
      race: xphb("Elf"),
      background: xphb("Soldier"),
      proficiencies: { skills: [{ ref: xphb("Athletics"), level: "proficient" }] },
      money: { gold: 40 },
    });
    expect(put?.body).not.toHaveProperty("subrace");
  });

  it("asks for the subrace a classic race requires before it saves", async () => {
    const record = recordIn("one", xphb);
    const high = {
      name: "High",
      source: "PHB",
      raceName: "Elf",
      raceSource: "PHB",
      edition: "classic",
      json: { name: "High", source: "PHB", ability: [{ int: 1 }] },
    };
    const sent = stubApi(record, {
      counterpart: phb,
      reads: [["/races/Elf/PHB/subraces?", { items: [high], total: 1 }]],
    });
    renderCard(record);

    fireEvent.click(screen.getByRole("button", { name: "Change to the 2014 rules" }));
    const dialog = within(screen.getByRole("dialog"));
    const subrace = await dialog.findByLabelText("Subrace, which the 2014 race requires");
    const save = dialog.getByRole("button", { name: "Change to 2014" });
    await waitFor(() =>
      expect(dialog.getByText("One choice is left to make.")).toBeInTheDocument(),
    );
    expect(save).toHaveAttribute("aria-disabled", "true");

    fireEvent.click(subrace);
    fireEvent.click(await screen.findByRole("option", { name: "High" }));
    await waitFor(() => expect(save).toHaveAttribute("aria-disabled", "false"));
    fireEvent.click(save);
    await waitFor(() => expect(sent.some((request) => request.method === "PUT")).toBe(true));
    expect(sent.find((request) => request.method === "PUT")?.body).toMatchObject({
      edition: "classic",
      race: phb("Elf"),
      subrace: phb("High"),
      abilityIncreases: [{ ability: "int", amount: 1, grantedBy: "race" }],
    });
  });

  it("waits on the new background's increases, and lands its feat and the race's spells", async () => {
    const record = classicRecord();
    const soldier = {
      name: "Soldier",
      source: "XPHB",
      edition: "one",
      json: {
        name: "Soldier",
        source: "XPHB",
        ability: [
          { choose: { weighted: { from: ["str", "dex", "con"], weights: [2, 1] } } },
          { choose: { weighted: { from: ["str", "dex", "con"], weights: [1, 1, 1] } } },
        ],
        feats: [{ "savage attacker|xphb": true }],
      },
    };
    const savage = {
      name: "Savage Attacker",
      source: "XPHB",
      edition: "one",
      json: { name: "Savage Attacker", source: "XPHB", category: "O" },
    };
    const sent = stubApi(record, {
      counterpart: (name) => (name === "High" ? null : xphb(name)),
      reads: [
        ["/backgrounds?edition=one", { items: [soldier], total: 1 }],
        ["/feats?edition=one", { items: [savage], total: 1 }],
        ["/spells/granted?", { ...NO_SPELLS, spells: [xphb("Prestidigitation")] }],
      ],
    });
    renderCard(record);

    fireEvent.click(screen.getByRole("button", { name: "Change to the 2024 rules" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(await dialog.findByRole("button", { name: "Remove High" }));
    const save = dialog.getByRole("button", { name: "Change to 2024" });
    await waitFor(() =>
      expect(dialog.getByText("One choice is left to make.")).toBeInTheDocument(),
    );
    expect(save).toHaveAttribute("aria-disabled", "true");

    const plus = (legend: string) =>
      within(dialog.getByRole("group", { name: new RegExp(`^${legend}`) }));
    fireEvent.click(plus("Background \\+2").getByRole("button", { name: "Strength" }));
    fireEvent.click(plus("Background \\+1").getByRole("button", { name: "Constitution" }));
    await waitFor(() => expect(save).toHaveAttribute("aria-disabled", "false"));
    expect(dialog.getByText(/gains Savage Attacker/)).toBeInTheDocument();
    fireEvent.click(save);

    await waitFor(() => expect(sent.some((request) => request.method === "PUT")).toBe(true));
    const body = sent.find((request) => request.method === "PUT")?.body;
    expect(body).toMatchObject({
      abilityIncreases: [
        { ability: "str", amount: 2, grantedBy: "background" },
        { ability: "con", amount: 1, grantedBy: "background" },
      ],
      feats: [
        {
          ref: xphb("Savage Attacker"),
          grantedBy: { kind: "background", ref: xphb("Soldier") },
        },
      ],
      spells: [{ ref: xphb("Prestidigitation"), granted: true }],
    });
  });

  it("asks for the new race's feat, a class feature's option and Weapon Mastery before it saves", async () => {
    const base = recordIn("classic", phb);
    const record = { ...base, definition: { ...base.definition, race: phb("Human") } };
    const feat = (name: string) => ({
      name,
      source: "XPHB",
      edition: "one",
      json: { name, source: "XPHB", category: "O" },
    });
    const human = {
      name: "Human",
      source: "XPHB",
      edition: "one",
      json: {
        name: "Human",
        source: "XPHB",
        feats: [{ anyFromCategory: { category: ["O"], count: 1 } }],
      },
    };
    const feature = (name: string, extra: object = {}) => ({
      name,
      source: "XPHB",
      level: 1,
      json: { name, source: "XPHB" },
      ...extra,
    });
    const fighter = {
      level: 2,
      resources: [{ resourceKey: "weapon_mastery", value: "1" }],
      spellSlots: [],
      optionalFeatures: [],
      features: [
        feature("Weapon Mastery"),
        feature("Style", { choose: 1 }),
        feature("Archery", { offeredBy: xphb("Style") }),
        feature("Defense", { offeredBy: xphb("Style") }),
      ],
    };
    const longsword = {
      type: "item",
      ...xphb("Longsword"),
      edition: "one",
      item: { kinds: ["melee"], rarity: null, category: "martial", mastery: true },
    };
    const sent = stubApi(record, {
      reads: [
        ["/races/Human/XPHB/subraces?", { items: [], total: 0 }],
        ["/races/Human/XPHB", human],
        ["/feats?edition=one", { items: [feat("Alert"), feat("Lucky")], total: 2 }],
        ["/classes/Fighter/XPHB/at/2", fighter],
        ["type=item", { items: [longsword], total: 1, limit: 20, offset: 0 }],
      ],
    });
    renderCard(record);

    fireEvent.click(screen.getByRole("button", { name: "Change to the 2024 rules" }));
    const dialog = within(screen.getByRole("dialog"));
    const save = dialog.getByRole("button", { name: "Change to 2024" });
    await waitFor(() =>
      expect(dialog.getByText("3 choices are left to make.")).toBeInTheDocument(),
    );
    expect(save).toHaveAttribute("aria-disabled", "true");

    fireEvent.click(dialog.getByLabelText("Feat, which the new race offers"));
    fireEvent.click(await screen.findByRole("option", { name: "Alert" }));
    fireEvent.click(dialog.getByLabelText("Style"));
    fireEvent.click(await screen.findByRole("option", { name: "Archery" }));
    await waitFor(() =>
      expect(dialog.getByText("One choice is left to make.")).toBeInTheDocument(),
    );
    expect(save).toHaveAttribute("aria-disabled", "true");

    fireEvent.focus(dialog.getByRole("combobox", { name: "Choose a weapon to master" }));
    fireEvent.click(await screen.findByRole("option", { name: /Longsword/ }));
    await waitFor(() => expect(save).toHaveAttribute("aria-disabled", "false"));
    fireEvent.click(save);

    await waitFor(() => expect(sent.some((request) => request.method === "PUT")).toBe(true));
    expect(sent.find((request) => request.method === "PUT")?.body).toMatchObject({
      race: xphb("Human"),
      feats: [{ ref: xphb("Alert"), grantedBy: { kind: "race", ref: xphb("Human") } }],
      featureChoices: [
        {
          feature: {
            name: "Style",
            source: "XPHB",
            className: "Fighter",
            classSource: "XPHB",
            level: 1,
          },
          options: [xphb("Archery")],
        },
      ],
      weaponMasteries: [xphb("Longsword")],
    });
  });

  it("waits on the removal of a weapon mastered past a limit a class change lowered", async () => {
    const base = recordIn("classic", phb);
    const mystic = { name: "Mystic", source: "UATheMysticClass" };
    const record = {
      ...base,
      definition: { ...base.definition, levels: [{ class: mystic }, { class: mystic, rolled: 7 }] },
    };
    const hit = (type: string, ref: { name: string; source: string }, extra: object = {}) => ({
      type,
      ...ref,
      edition: "one",
      ...extra,
    });
    const fighter = {
      level: 2,
      resources: [{ resourceKey: "weapon_mastery", value: "1" }],
      spellSlots: [],
      optionalFeatures: [],
      features: [],
    };
    stubApi(record, {
      counterpart: (name) => (name === "Mystic" ? null : xphb(name)),
      reads: [
        ["/classes/Fighter/XPHB/at/2", fighter],
        ["type=class", { items: [hit("class", xphb("Fighter"))], total: 1, limit: 20, offset: 0 }],
        [
          "type=item",
          {
            items: [
              hit("item", xphb("Longsword"), {
                item: { kinds: ["melee"], rarity: null, category: "martial", mastery: true },
              }),
            ],
            total: 1,
            limit: 20,
            offset: 0,
          },
        ],
      ],
    });
    renderCard(record);

    fireEvent.click(screen.getByRole("button", { name: "Change to the 2024 rules" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(await dialog.findByRole("button", { name: "Replace Mystic" }));
    fireEvent.focus(dialog.getByRole("combobox", { name: /^Replace Mystic/ }));
    fireEvent.click(await screen.findByRole("option", { name: /Fighter/ }));
    fireEvent.focus(await dialog.findByRole("combobox", { name: "Choose a weapon to master" }));
    fireEvent.click(await screen.findByRole("option", { name: /Longsword/ }));
    await dialog.findByText("Weapon Mastery: 1 of 1 chosen");

    fireEvent.click(dialog.getByRole("button", { name: "Choose again for Class: Mystic" }));
    expect(await dialog.findByRole("status")).toHaveTextContent("Over the limit: remove 1");
    await waitFor(() =>
      expect(dialog.getByText("2 choices are left to make.")).toBeInTheDocument(),
    );
    fireEvent.click(dialog.getByRole("button", { name: "Remove Longsword from Weapon Mastery" }));
    await waitFor(() =>
      expect(dialog.getByText("One choice is left to make.")).toBeInTheDocument(),
    );
    expect(dialog.queryByText(/Weapon Mastery:/)).not.toBeInTheDocument();
  });
});
