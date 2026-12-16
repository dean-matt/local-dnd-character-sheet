import type { CharacterDefinition } from "@dnd/character";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useWatch } from "react-hook-form";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithClient } from "../../test/renderWithClient.tsx";
import { CreationGrants } from "./CreationGrants.tsx";
import { creationForm } from "./creationForm.ts";
import { IdentityStep } from "./IdentityStep.tsx";

const PHB = (name: string) => ({ name, source: "PHB" });
const XPHB = (name: string) => ({ name, source: "XPHB" });
const page = (items: unknown[]) => ({ items, total: items.length, limit: 200, offset: 0 });
const hit = (type: string, name: string, source = "PHB", qualifier?: string) => ({
  type,
  name,
  source,
  edition: "classic",
  ...(qualifier && { qualifier }),
});

const ELF = {
  ...PHB("Elf"),
  size: ["M"],
  speed: 30,
  skillProficiencies: [{ perception: true }],
  languageProficiencies: [{ common: true, elvish: true }],
  entries: [{ type: "entries", name: "Darkvision", entries: [] }],
};
const HIGH_ELF = { ...ELF, name: "High", weaponProficiencies: [{ "longsword|phb": true }] };
const VERDAN = {
  name: "Verdan",
  source: "AI",
  size: ["V"],
  speed: 30,
  resist: [{ choose: { from: ["acid", "fire"] } }],
  languageProficiencies: [{ common: true, goblin: true }],
};
const homebrewSubrace = (id: string, name: string, raceName: string, raceSource: string) => ({
  id,
  name,
  edition: "classic",
  raceName,
  raceSource,
  json: { name, source: "HB" },
  createdAt: "2026-10-28T00:00:00.000Z",
});
const background = (name: string, skills: Record<string, true>, feats?: unknown[]) => ({
  ...PHB(name),
  edition: "classic",
  json: { ...PHB(name), skillProficiencies: [skills], ...(feats && { feats }) },
});

const ROWS: Record<string, unknown> = {
  "/api/homebrew/races": [
    {
      id: "hr-1",
      name: "Kenku",
      edition: "classic",
      json: { name: "Kenku", source: "HB", size: ["M"], speed: 30 },
      createdAt: "2026-10-28T00:00:00.000Z",
    },
  ],
  "/api/homebrew/classes": [],
  "/api/homebrew/backgrounds": [],
  "/api/homebrew/subclasses": [
    {
      id: "hs-1",
      name: "Storm Domain",
      edition: "classic",
      className: "Cleric",
      classSource: "PHB",
      json: { name: "Storm Domain", source: "HB" },
      createdAt: "2026-10-28T00:00:00.000Z",
    },
  ],
  "/api/homebrew/feats": [
    {
      id: "hf-1",
      name: "Lucky Break",
      edition: "classic",
      json: { name: "Lucky Break", source: "HB" },
      createdAt: "2026-10-28T00:00:00.000Z",
    },
    {
      id: "hf-2",
      name: "Quick Study",
      edition: "one",
      json: { name: "Quick Study", source: "HB" },
      createdAt: "2026-10-28T00:00:00.000Z",
    },
  ],
  "/api/races/Elf/PHB": { ...PHB("Elf"), edition: "classic", json: ELF },
  "/api/races/Elf/PHB/subraces?edition=classic&limit=200": page([
    { ...PHB("High"), raceName: "Elf", raceSource: "PHB", edition: "classic", json: HIGH_ELF },
    { ...PHB("Wood"), raceName: "Elf", raceSource: "PHB", edition: "classic", json: ELF },
    homebrewSubrace("hsr-1", "Moon", "Elf", "PHB"),
  ]),
  "/api/races/Kenku/HB/subraces?edition=classic&limit=200": page([
    homebrewSubrace("hsr-2", "Feathered", "Kenku", "HB"),
  ]),
  "/api/homebrew/subraces/hsr-2": { id: "hsr-2", name: "Feathered", edition: "classic" },
  "/api/races/Verdan/AI": { name: "Verdan", source: "AI", edition: "classic", json: VERDAN },
  "/api/races/Verdan/AI/subraces?edition=classic&limit=200": page([]),
  "/api/backgrounds?edition=classic&limit=200": page([
    background("Sage", { arcana: true, history: true }),
    background("Acolyte", { insight: true, religion: true }),
    background("Ruined", {}, [
      { "alert|phb": true },
      { "skilled|phb": true },
      { "tough|phb": true },
    ]),
    background("Hermit", {}, [{ "grappler|phb": true }]),
  ]),
  "/api/backgrounds?edition=one&limit=200": page([
    background("Acolyte", {}, [{ "magic initiate; cleric|xphb": true }]),
  ]),
  "/api/races/Elf/PHB/subraces?edition=one&limit=200": page([]),
  "/api/races/Human/XPHB": {
    name: "Human",
    source: "XPHB",
    edition: "one",
    json: {
      name: "Human",
      source: "XPHB",
      size: ["M"],
      speed: 30,
      feats: [{ anyFromCategory: { category: ["O"], count: 1 } }],
    },
  },
  "/api/races/Human/XPHB/subraces?edition=one&limit=200": page([]),
  "/api/feats?edition=classic&limit=200": page([
    ...["Grappler", "Alert", "Skilled", "Tough"].map((name) => ({
      ...PHB(name),
      edition: "classic",
      json: PHB(name),
    })),
  ]),
  "/api/feats?edition=one&limit=200": page([
    {
      name: "Grappler",
      source: "XPHB",
      edition: "one",
      json: { name: "Grappler", source: "XPHB", category: "O" },
    },
    {
      name: "Alert",
      source: "XPHB",
      edition: "one",
      json: { name: "Alert", source: "XPHB", category: "O" },
    },
    {
      name: "Grappler Plus",
      source: "XPHB",
      edition: "one",
      json: { name: "Grappler Plus", source: "XPHB", category: "G" },
    },
    {
      name: "Magic Initiate",
      source: "XPHB",
      edition: "one",
      json: {
        name: "Magic Initiate",
        source: "XPHB",
        additionalSpells: [
          { name: "Cleric Spells" },
          { name: "Druid Spells" },
          { name: "Wizard Spells" },
        ],
      },
    },
  ]),
  "/api/classes/Cleric/PHB": {
    ...PHB("Cleric"),
    edition: "classic",
    hitDie: 8,
    json: { ...PHB("Cleric"), classFeatures: [] },
  },
  "/api/classes/Cleric/PHB/subclasses?edition=one&limit=200": page([]),
  "/api/homebrew/races/hr-1": { id: "hr-1", name: "Kenku", edition: "classic" },
  "/api/homebrew/backgrounds/hbg-1": { id: "hbg-1", name: "Smuggler", edition: "classic" },
  "/api/homebrew/classes/hc-1": {
    id: "hc-1",
    name: "Blood Hunter",
    edition: "classic",
    hitDie: 10,
    json: { name: "Blood Hunter", source: "Homebrew", hd: { number: 1, faces: 10 } },
    createdAt: "2026-10-06T00:00:00.000Z",
    resources: [],
  },
  "/api/catalog/deity/Oghma/PHB?qualifier=Celtic": {
    type: "deity",
    ...PHB("Oghma"),
    qualifier: "Celtic",
    edition: "classic",
    json: PHB("Oghma"),
  },
  "/api/catalog/deity/Oghma/PHB?qualifier=Forgotten%20Realms": {
    type: "deity",
    ...PHB("Oghma"),
    qualifier: "Forgotten Realms",
    edition: null,
    json: PHB("Oghma"),
  },
};

const SEARCHES: Record<string, unknown[]> = {
  race: [
    hit("race", "Elf"),
    hit("race", "Verdan", "AI"),
    { type: "race", name: "Human", source: "XPHB", edition: "one" },
    { type: "race", id: "hr-1", name: "Kenku", edition: "classic" },
  ],
  background: [
    hit("background", "Sage"),
    hit("background", "Acolyte"),
    hit("background", "Ruined"),
    hit("background", "Hermit"),
  ],
  deity: [
    hit("deity", "Oghma", "PHB", "Celtic"),
    hit("deity", "Oghma", "PHB", "Forgotten Realms"),
    { type: "deity", id: "hb-1", name: "Oghma", edition: null, qualifier: "Starfall" },
  ],
  "skill,language": [
    ...["Perception", "Arcana", "History", "Insight", "Religion"].map((name) => hit("skill", name)),
    hit("language", "Common", "ERLW"),
    hit("language", "Common"),
    hit("language", "Elvish"),
  ],
};

function stubCatalog() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const type = new URL(url, "http://local").searchParams.get("type");
      const body = url.startsWith("/api/search?") ? page(SEARCHES[type ?? ""] ?? []) : ROWS[url];
      return body === undefined
        ? new Response(JSON.stringify({ error: `nothing at ${url}` }), { status: 404 })
        : new Response(JSON.stringify(body), { status: 200 });
    }),
  );
}

let values: Partial<CharacterDefinition> = {};

function Values() {
  // The draft holds a partial definition, which the probe reads only field by field.
  values = useWatch<CharacterDefinition>() as Partial<CharacterDefinition>;
  return null;
}

function renderStep() {
  renderWithClient(
    <creationForm.FormShell onSubmit={() => {}}>
      {() => (
        <>
          <CreationGrants />
          <IdentityStep />
          <Values />
        </>
      )}
    </creationForm.FormShell>,
  );
}

const combobox = (name: string) => screen.getByRole("combobox", { name });

async function pick(field: string, query: string, option: RegExp) {
  fireEvent.change(combobox(field), { target: { value: query } });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("IdentityStep", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("draft:creation", JSON.stringify({ edition: "classic" }));
    stubCatalog();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("asks for a subrace, and lands what the race grants from the core book's rows", async () => {
    renderStep();

    await pick("Race", "elf", /^Elf/);

    expect(screen.getByRole("button", { name: "Clear race, Elf" })).toHaveFocus();
    expect(screen.getByText("PHB")).toBeVisible();
    expect(await screen.findByText("Elf has subraces — choose one")).toBeVisible();
    expect(screen.getByText("Traits: Darkvision")).toBeVisible();
    await waitFor(() =>
      expect(values.proficiencies).toMatchObject({
        skills: [{ ref: PHB("Perception"), level: "proficient" }],
        languages: [PHB("Common"), PHB("Elvish")],
        weapons: [],
      }),
    );

    click("High");

    expect(values.subrace).toEqual(PHB("High"));
    expect(screen.getByRole("button", { name: "High" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(values.proficiencies?.weapons).toEqual(["Longsword"]));
  });

  it("says what a background grants before it is chosen, and swaps the grant on a change", async () => {
    renderStep();

    fireEvent.change(combobox("Background"), { target: { value: "sa" } });
    expect(
      await screen.findByRole("option", { name: /Sage.*Grants Arcana, History/ }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("option", { name: /Sage/ }));

    expect(screen.getByText("Grants: Arcana, History")).toBeVisible();
    await waitFor(() =>
      expect(values.proficiencies?.skills.map((skill) => skill.ref.name)).toEqual([
        "Arcana",
        "History",
      ]),
    );

    click("Clear background, Sage");
    expect(combobox("Background")).toHaveFocus();
    await pick("Background", "aco", /Acolyte/);

    await waitFor(() =>
      expect(values.proficiencies?.skills.map((skill) => skill.ref.name)).toEqual([
        "Insight",
        "Religion",
      ]),
    );
  });

  it("asks which feat a background of alternatives grants, and takes it back with the background", async () => {
    renderStep();

    await pick("Background", "ruin", /Ruined/);

    expect(
      await screen.findByRole("group", { name: "Background feat — choose one" }),
    ).toBeVisible();
    expect(values.feats ?? []).toEqual([]);
    click("Skilled");
    expect(values.feats).toEqual([
      { ref: PHB("Skilled"), grantedBy: { kind: "background", ref: PHB("Ruined") } },
    ]);
    click("Tough");
    expect(values.feats).toEqual([
      { ref: PHB("Tough"), grantedBy: { kind: "background", ref: PHB("Ruined") } },
    ]);

    click("Clear background, Ruined");
    await waitFor(() => expect(values.feats).toEqual([]));
  });

  it("asks which origin feat a race grants, and takes it back with the race", async () => {
    localStorage.setItem("draft:creation", JSON.stringify({ edition: "one" }));
    renderStep();

    await pick("Race", "hum", /^Human/);
    const select = await screen.findByRole("combobox", { name: "Race feat" });
    expect(values.feats ?? []).toEqual([]);
    fireEvent.click(select);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Choose a feat",
      "Grappler",
      "Alert",
    ]);
    fireEvent.click(screen.getByRole("option", { name: "Alert" }));

    expect(values.feats).toEqual([
      { ref: { name: "Alert", source: "XPHB" }, grantedBy: { kind: "race", ref: XPHB("Human") } },
    ]);

    click("Clear race, Human");
    await waitFor(() => expect(values.feats).toEqual([]));
  });

  it("grants a background's one feat without asking", async () => {
    renderStep();

    await pick("Background", "herm", /Hermit/);

    expect(await screen.findByText("Feat: Grappler")).toBeVisible();
    expect(screen.queryByRole("group", { name: /Background feat/ })).toBeNull();
    await waitFor(() =>
      expect(values.feats).toEqual([
        { ref: PHB("Grappler"), grantedBy: { kind: "background", ref: PHB("Hermit") } },
      ]),
    );

    click("Clear background, Hermit");
    await pick("Background", "sa", /Sage/);
    await waitFor(() => expect(values.feats).toEqual([]));
  });

  it("grants Magic Initiate with the list a 2024 background names, and moves it with the background", async () => {
    localStorage.setItem("draft:creation", JSON.stringify({ edition: "one" }));
    renderStep();
    const MAGIC_INITIATE = { name: "Magic Initiate", source: "XPHB" };

    await pick("Background", "aco", /Acolyte/);

    expect(await screen.findByText("Feat: Magic Initiate (Cleric Spells)")).toBeVisible();
    await waitFor(() => {
      expect(values.feats).toEqual([
        { ref: MAGIC_INITIATE, grantedBy: { kind: "background", ref: PHB("Acolyte") } },
      ]);
      expect(values.spellBlocks).toEqual([
        { grantor: { kind: "feat", ref: MAGIC_INITIATE }, block: 0 },
      ]);
    });
  });

  it("keeps a chosen race feat and a background's fixed feat when both land together", async () => {
    localStorage.setItem("draft:creation", JSON.stringify({ edition: "one" }));
    renderStep();

    await pick("Race", "hum", /^Human/);
    fireEvent.click(await screen.findByRole("combobox", { name: "Race feat" }));
    fireEvent.click(screen.getByRole("option", { name: "Alert" }));
    await pick("Background", "aco", /Acolyte/);

    await waitFor(() =>
      expect(
        values.feats?.map(({ ref, grantedBy }) => ["name" in ref && ref.name, grantedBy?.kind]),
      ).toEqual([
        ["Alert", "race"],
        ["Magic Initiate", "background"],
      ]),
    );
  });

  it("takes a race the catalog lacks, noting the departure, and drops the note with it", async () => {
    renderStep();

    click("Not listed? Type a race");
    expect(screen.getByRole("textbox", { name: "Race name" })).toHaveFocus();
    fireEvent.change(screen.getByRole("textbox", { name: "Race name" }), {
      target: { value: "Warforged" },
    });
    click("Use");

    expect(values.race).toEqual({ name: "Warforged", source: "Custom" });
    expect(values.departures).toEqual([
      { field: "race", note: expect.stringContaining("Warforged is not a race the catalog holds") },
    ]);

    click("Clear race, Warforged");

    expect(values.race).toBeUndefined();
    expect(values.departures).toEqual([]);
  });

  it("names a granted language no row answers, and lands the rest", async () => {
    renderStep();

    await pick("Race", "verdan", /^Verdan/);

    expect(
      await screen.findByText(
        "The character does not gain Goblin: no language in this edition matches.",
      ),
    ).toBeVisible();
    await waitFor(() => expect(values.proficiencies?.languages).toEqual([PHB("Common")]));
  });

  it("asks the size and the resistance a race leaves open", async () => {
    renderStep();

    await pick("Race", "verdan", /^Verdan/);
    expect(await screen.findByRole("group", { name: "Size — choose one" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Medium" }));
    expect(screen.getByRole("group", { name: "Size" })).toBeVisible();
    click("Fire");

    expect(values.size).toBe("medium");
    expect(values.raceResistance).toBe("fire");
    expect(screen.getByRole("button", { name: "Small" })).toHaveAttribute("aria-pressed", "false");
  });

  it("stores a deity with its pantheon, and clears it back to none", async () => {
    renderStep();

    fireEvent.change(combobox("Deity (optional)"), { target: { value: "oghma" } });
    expect(await screen.findByRole("option", { name: /Oghma · Forgotten Realms/ })).toBeVisible();
    fireEvent.click(screen.getByRole("option", { name: /Oghma · Celtic/ }));

    expect(values.deity).toEqual({ name: "Oghma", source: "PHB", pantheon: "Celtic" });

    click("Clear deity, Oghma · Celtic");

    expect(values.deity).toBeUndefined();
    expect(combobox("Deity (optional)")).toHaveFocus();
  });

  it.each([
    ["Celtic", "PHB", "/api/catalog/deity/Oghma/PHB?qualifier=Celtic"],
    ["Starfall", "HB", undefined],
  ])(
    "stores the deity of %s as %s, and reads a catalog row only for a catalog deity",
    async (pantheon, source, row) => {
      renderStep();

      await pick("Deity (optional)", "oghma", new RegExp(`Oghma · ${pantheon}`));

      expect(values.deity).toEqual({ name: "Oghma", source, pantheon });
      const deityRows = vi
        .mocked(fetch)
        .mock.calls.map(([input]) => String(input))
        .filter((url) => url.startsWith("/api/catalog/deity/"));
      expect(deityRows).toEqual(row ? [row] : []);
    },
  );

  it("asks the rules first, and names each choice a change leaves behind without clearing it", async () => {
    localStorage.setItem(
      "draft:creation",
      JSON.stringify({
        edition: "classic",
        levels: [{ class: PHB("Cleric"), subclass: PHB("Life Domain") }],
      }),
    );
    renderStep();

    const rules = screen.getByRole("group", { name: "Rules" });
    expect(rules.compareDocumentPosition(combobox("Race"))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByRole("button", { name: "2014" })).toHaveAttribute("aria-pressed", "true");
    await pick("Race", "elf", /^Elf/);
    fireEvent.click(await screen.findByRole("button", { name: "High" }));
    await pick("Background", "sa", /Sage/);
    const status = screen.getByRole("status", { name: "Choices outside the rules" });
    expect(status).toBeEmptyDOMElement();

    click("2024");

    expect(values.edition).toBe("one");
    await waitFor(() =>
      expect(Array.from(status.querySelectorAll("li"), (li) => li.textContent)).toEqual([
        "Race: Elf (PHB)",
        "Subrace: High (PHB)",
        "Background: Sage (PHB)",
        "Class: Cleric (PHB)",
        "Subclass: Life Domain (PHB)",
      ]),
    );
    expect(status).toHaveTextContent(
      "Not in the 2024 rules. Each stays until you clear it, or the race or class it belongs to",
    );
    expect(values.race).toEqual(PHB("Elf"));
    expect(values.subrace).toEqual(PHB("High"));
    expect(values.background).toEqual(PHB("Sage"));
    expect(values.levels).toEqual([{ class: PHB("Cleric"), subclass: PHB("Life Domain") }]);

    click("2014");

    await waitFor(() => expect(status).toBeEmptyDOMElement());
  });

  it("allows feats under the 2014 rules until unticked, and asks nothing under the 2024 rules", () => {
    renderStep();

    const allow = within(screen.getByRole("group", { name: "Rules" })).getByRole("checkbox", {
      name: "Allow feats",
    });
    expect(allow).toBeChecked();
    expect(allow).toHaveAccessibleDescription("A feat may replace an Ability Score Improvement.");
    expect(values.houseRules).toEqual({ feats: true, requireEquipProficiency: true });

    fireEvent.click(allow);

    expect(values.houseRules).toEqual({ feats: false, requireEquipProficiency: true });

    click("2024");

    expect(screen.queryByRole("checkbox", { name: "Allow feats" })).toBeNull();
  });

  it("names a feat taken at an improvement once 2014 feats are off", async () => {
    const fighter = PHB("Fighter");
    localStorage.setItem(
      "draft:creation",
      JSON.stringify({
        edition: "classic",
        levels: Array.from({ length: 4 }, () => ({ class: fighter })),
        feats: [{ ref: PHB("Grappler"), grantedBy: { kind: "class", ref: fighter }, level: 4 }],
      }),
    );
    renderStep();
    const status = screen.getByRole("status", { name: "Choices outside the rules" });
    expect(status).toBeEmptyDOMElement();
    const allow = screen.getByRole("checkbox", { name: "Allow feats" });

    fireEvent.click(allow);

    await waitFor(() =>
      expect(Array.from(status.querySelectorAll("li"), (li) => li.textContent)).toEqual([
        "Feat: Grappler (PHB)",
      ]),
    );
    expect(values.feats).toHaveLength(1);

    fireEvent.click(allow);

    await waitFor(() => expect(status).toBeEmptyDOMElement());
  });

  it("names a homebrew choice and a deity of the other edition", async () => {
    localStorage.setItem(
      "draft:creation",
      JSON.stringify({
        edition: "classic",
        race: { homebrewId: "hr-1" },
        subrace: { homebrewId: "hsr-2" },
        background: { homebrewId: "hbg-1" },
        deity: { ...PHB("Oghma"), pantheon: "Celtic" },
        levels: [
          { class: { homebrewId: "hc-1" } },
          { class: PHB("Cleric"), subclass: { homebrewId: "hs-1" } },
        ],
      }),
    );
    renderStep();
    const status = screen.getByRole("status", { name: "Choices outside the rules" });

    click("2024");

    await waitFor(() =>
      expect(Array.from(status.querySelectorAll("li"), (li) => li.textContent)).toEqual([
        "Race: Kenku (homebrew)",
        "Subrace: Feathered (homebrew)",
        "Background: Smuggler (homebrew)",
        "Class: Blood Hunter (homebrew)",
        "Class: Cleric (PHB)",
        "Subclass: Storm Domain (homebrew)",
        "Deity: Oghma · Celtic",
      ]),
    );
  });

  it("offers a homebrew race marked Homebrew, and stores the pick by id with no departure", async () => {
    renderStep();

    await pick("Race", "ken", /^Kenku.*Homebrew/);

    expect(values.race).toEqual({ homebrewId: "hr-1" });
    expect(values.departures ?? []).toEqual([]);
    expect(await screen.findByRole("button", { name: "Clear race, Kenku" })).toBeVisible();
    expect(screen.getByText("Homebrew")).toBeVisible();
    expect(screen.queryByText(/^Traits:/)).not.toBeInTheDocument();
  });

  it("offers a catalog race's homebrew subrace beside its catalog ones, marked, and stores it by id", async () => {
    renderStep();

    await pick("Race", "elf", /^Elf/);
    expect(await screen.findByRole("button", { name: "High" })).toBeVisible();
    click("Moon (homebrew)");

    expect(values.subrace).toEqual({ homebrewId: "hsr-1" });
    expect(screen.getByRole("button", { name: "Moon (homebrew)" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("offers a homebrew race's homebrew subraces, with None, and stores one by id", async () => {
    renderStep();

    await pick("Race", "ken", /^Kenku.*Homebrew/);
    expect(await screen.findByText("Subrace of Kenku")).toBeVisible();
    expect(screen.getByRole("button", { name: "None" })).toHaveAttribute("aria-pressed", "true");
    click("Feathered (homebrew)");

    expect(values.subrace).toEqual({ homebrewId: "hsr-2" });
  });

  it("names a homebrew feat taken at an improvement whose row carries the other edition", async () => {
    const fighter = PHB("Fighter");
    localStorage.setItem(
      "draft:creation",
      JSON.stringify({
        edition: "classic",
        houseRules: { feats: true },
        levels: Array.from({ length: 4 }, () => ({ class: fighter })),
        feats: [
          { ref: { homebrewId: "hf-1" }, grantedBy: { kind: "class", ref: fighter }, level: 4 },
        ],
      }),
    );
    renderStep();
    const status = screen.getByRole("status", { name: "Choices outside the rules" });

    click("2024");

    await waitFor(() =>
      expect(Array.from(status.querySelectorAll("li"), (li) => li.textContent)).toContain(
        "Feat: Lucky Break (homebrew)",
      ),
    );
  });

  it("names a homebrew feat taken at an improvement where the new edition takes no feats", async () => {
    const fighter = { name: "Fighter", source: "XPHB" };
    localStorage.setItem(
      "draft:creation",
      JSON.stringify({
        edition: "one",
        levels: Array.from({ length: 4 }, () => ({ class: fighter })),
        feats: [
          { ref: { homebrewId: "hf-2" }, grantedBy: { kind: "class", ref: fighter }, level: 4 },
        ],
      }),
    );
    renderStep();
    const status = screen.getByRole("status", { name: "Choices outside the rules" });

    click("2014");

    await waitFor(() =>
      expect(Array.from(status.querySelectorAll("li"), (li) => li.textContent)).toContain(
        "Feat: Quick Study (homebrew)",
      ),
    );
  });

  it("names a feat taken at an improvement that the new edition lacks", async () => {
    const fighter = PHB("Fighter");
    localStorage.setItem(
      "draft:creation",
      JSON.stringify({
        edition: "classic",
        levels: Array.from({ length: 4 }, () => ({ class: fighter })),
        feats: [{ ref: PHB("Grappler"), grantedBy: { kind: "class", ref: fighter }, level: 4 }],
      }),
    );
    renderStep();
    const status = screen.getByRole("status", { name: "Choices outside the rules" });

    click("2024");

    await waitFor(() =>
      expect(Array.from(status.querySelectorAll("li"), (li) => li.textContent)).toContain(
        "Feat: Grappler (PHB)",
      ),
    );
  });

  it("never names a deity both editions share", async () => {
    localStorage.setItem(
      "draft:creation",
      JSON.stringify({
        edition: "classic",
        deity: { ...PHB("Oghma"), pantheon: "Forgotten Realms" },
      }),
    );
    renderStep();
    const url = "/api/catalog/deity/Oghma/PHB?qualifier=Forgotten%20Realms";
    await waitFor(() =>
      expect(vi.mocked(fetch).mock.calls.map(([input]) => String(input))).toContain(url),
    );

    click("2024");

    // The row has no visible effect to wait on, so give its query time to settle.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByRole("status", { name: "Choices outside the rules" })).toBeEmptyDOMElement();
  });

  it("sets the name and the alignment", async () => {
    renderStep();

    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Vex" } });
    fireEvent.click(combobox("Alignment"));
    fireEvent.click(screen.getByRole("option", { name: "Chaotic Good" }));

    expect(values.name).toBe("Vex");
    expect(values.alignment).toBe("Chaotic Good");
  });
});
