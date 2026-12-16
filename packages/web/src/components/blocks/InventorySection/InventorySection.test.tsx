import type { CharacterInventory, SheetItem } from "@dnd/catalog";
import {
  type CharacterDerived,
  type CharacterReferences,
  characterDefinitionSchema,
} from "@dnd/character";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterKey, characterStateKey } from "../../../hooks/characterKeys.ts";
import { characterRecord, derivedRecord, stateRecord } from "../../../test/records.ts";
import { saveToasts } from "../../../test/saveToasts.ts";
import { stubFetch, stubFetchByUrl } from "../../../test/stubFetch.ts";
import { SaveToasts } from "../../SaveToasts.tsx";
import { CurrencyCard } from "./CurrencyCard.tsx";
import { InventorySection } from "./InventorySection.tsx";

const flags = { quantity: 1, carried: true, equipped: false, attuned: false };
const offers = { abilities: null, proficiency: false, language: false };
const grants = {
  bonuses: [],
  abilities: { static: {}, bonus: {} },
  critThreshold: null,
  resource: null,
  speed: false,
};
const plain = {
  type: null,
  value: null,
  estimate: null,
  weapon: null,
  armor: null,
  offers,
  grants,
  charges: null,
};

const INVENTORY: CharacterInventory = {
  items: [
    {
      resolved: true,
      offers,
      grants,
      charges: null,
      name: "+1 Longsword",
      source: "DMG",
      ...flags,
      equipped: true,
      type: { abbreviation: "M", name: "Melee Weapon" },
      rarity: "uncommon",
      requiresAttunement: false,
      weight: 3,
      value: null,
      estimate: null,
      weapon: {
        category: "martial",
        damage: { dice: "1d8", type: "slashing" },
        bonus: { attack: 1, damage: 1 },
      },
      armor: null,
      entries: ["You have a {@b +1 bonus} to attack rolls."],
    },
    {
      resolved: true,
      name: "Cloak of Protection",
      source: "DMG",
      ...flags,
      ...plain,
      type: { abbreviation: "W", name: null },
      attuned: true,
      rarity: "uncommon",
      requiresAttunement: true,
      weight: 1,
      entries: [],
    },
    {
      resolved: true,
      name: "Ring of Warmth",
      source: "DMG",
      ...flags,
      ...plain,
      type: { abbreviation: "RG", name: "Ring" },
      value: 7,
      carried: false,
      rarity: "unknown (magic)",
      requiresAttunement: true,
      weight: null,
      entries: [],
    },
    {
      resolved: true,
      name: "Arrow",
      source: "PHB",
      ...flags,
      ...plain,
      type: { abbreviation: "A", name: "Ammunition" },
      value: 5,
      quantity: 20,
      rarity: "none",
      requiresAttunement: false,
      weight: 0.05,
      entries: [],
    },
    {
      resolved: true,
      name: "Lucky Coin",
      ...flags,
      ...plain,
      value: 150,
      rarity: null,
      requiresAttunement: false,
      weight: null,
      entries: [],
    },
    {
      resolved: true,
      offers,
      grants,
      charges: null,
      name: "Shield",
      source: "PHB",
      ...flags,
      type: { abbreviation: "S", name: "Shield" },
      rarity: "none",
      requiresAttunement: false,
      weight: 6,
      value: 1000,
      estimate: null,
      weapon: null,
      armor: { category: "shield", armorClass: 2 },
      entries: [],
    },
    {
      resolved: true,
      offers,
      grants,
      charges: null,
      name: "Chain Mail",
      source: "PHB",
      ...flags,
      type: { abbreviation: "HA", name: "Heavy Armor" },
      rarity: "none",
      requiresAttunement: false,
      weight: 55,
      value: 7500,
      estimate: null,
      weapon: null,
      armor: { category: "heavy", armorClass: 16 },
      entries: [],
    },
    {
      resolved: false,
      name: "Net",
      source: "PHB",
      ...flags,
      variant: { name: "+1 Weapon", source: "DMG" },
    },
  ],
};

/** `characterRecord`'s Vex, attuned to two items and carrying a purse. */
function vex() {
  const record = characterRecord("1", "Vex");
  const definition = characterDefinitionSchema.parse({
    ...record.definition,
    inventory: [
      { ref: { name: "Longsword", source: "PHB" }, equipped: true },
      { ref: { name: "Cloak of Protection", source: "DMG" }, attuned: true },
      { ref: { name: "Ring of Warmth", source: "DMG" }, attuned: true, carried: false },
    ],
    money: { gold: 1250, silver: 3 },
  });
  return { ...record, definition };
}

const load = (overrides: Partial<CharacterDerived> = {}): CharacterDerived => ({
  ...derivedRecord(),
  carriedWeight: 30.5,
  ...overrides,
});

function renderSection(
  derived: CharacterDerived | null = load(),
  inventory = INVENTORY,
  references?: CharacterReferences,
  state?: ReturnType<typeof stateRecord>,
) {
  const fetchMock = stubFetchByUrl({
    "/api/characters/1/inventory": inventory,
    ...(references && { "/api/characters/1/references": references }),
    ...(state && { "/api/characters/1/state": state }),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const character = vex();
  client.setQueryData(characterKey(character.id), character);
  render(
    <QueryClientProvider client={client}>
      <InventorySection character={character} derived={derived ?? undefined} />
      <SaveToasts />
    </QueryClientProvider>,
  );
  return fetchMock;
}

const card = (name: string) =>
  within(screen.getByRole("heading", { level: 3, name }).closest("section") as HTMLElement);

/** The first match is the row's name, which comes before any chip spelling the same word. */
const row = (name: string) => screen.getAllByText(name)[0]?.closest("li") as HTMLElement;

/** The +1 Longsword's attack, held by `grip`. */
const attack = (grip: CharacterDerived["attacks"][number]["grip"]) => ({
  entry: 0,
  ability: "str" as const,
  attackBonus: {
    computed: 4,
    manual: null,
    terms: [
      { label: "Strength", value: 3 },
      { label: "Magic", value: 1 },
    ],
  },
  critThreshold: { computed: 20, manual: null, terms: [] },
  damage: {
    dice: grip?.held === "two-handed" ? "1d10" : "1d8",
    type: "slashing",
    modifier: {
      computed: 4,
      manual: null,
      terms: [
        { label: "Strength", value: 3 },
        { label: "Magic", value: 1 },
      ],
    },
  },
  grip,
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("InventorySection", () => {
  it("lists each item with its quantity, and marks equipped and attuned on the row", async () => {
    renderSection();

    await screen.findByText("+1 Longsword");
    const pressed = (name: string) => screen.getByRole("button", { name }).ariaPressed;
    expect(pressed("Equipped, +1 Longsword")).toBe("true");
    expect(row("+1 Longsword")).toHaveTextContent("Uncommon");
    expect(within(row("+1 Longsword")).queryByRole("button", { name: /^Attuned/ })).toBeNull();
    expect(pressed("Attuned, Cloak of Protection")).toBe("true");
    expect(pressed("Attuned, Ring of Warmth")).toBe("false");
    expect(row("Ring of Warmth")).toHaveTextContent("Not carried");
    expect(row("Ring of Warmth")).toHaveTextContent("Unknown (magic)");
    expect(screen.getByLabelText("Arrow quantity")).toHaveValue("20");
    expect(row("Arrow")).toHaveTextContent("Weight: 1 lb");
    expect(row("Arrow")).not.toHaveTextContent("none");
  });

  it("marks a price a rarity table estimates, and names the table", async () => {
    const item = (
      name: string,
      estimate: Extract<SheetItem, { resolved: true }>["estimate"],
      quantity = 1,
    ) => ({
      resolved: true as const,
      name,
      source: "DMG",
      ...flags,
      ...plain,
      quantity,
      type: { abbreviation: "W", name: null },
      rarity: "rare",
      requiresAttunement: false,
      weight: null,
      entries: [],
      estimate,
    });
    renderSection(load(), {
      items: [
        item("Wand of Fear", {
          kind: "amount",
          table: "Magic Item Rarities and Values",
          copper: 400000,
        }),
        item(
          "Potion of Climbing",
          { kind: "range", table: "Magic Item Rarity", min: 2550, max: 5000 },
          2,
        ),
        item("Sovereign Glue", {
          kind: "range",
          table: "Magic Item Rarity",
          min: 5000100,
          max: null,
        }),
        item("Orb of Dragonkind", { kind: "priceless", table: "Magic Item Rarity" }),
      ],
    });

    await screen.findByText("Wand of Fear");
    expect(row("Wand of Fear")).toHaveTextContent("Estimated cost ~4,000 gp");
    expect(row("Potion of Climbing")).toHaveTextContent("Estimated cost ~51\u2013100 gp");
    expect(row("Sovereign Glue")).toHaveTextContent("~50,001+ gp");
    expect(row("Orb of Dragonkind")).toHaveTextContent("Estimated cost Priceless");
    expect(
      within(row("Wand of Fear")).getByTitle(
        "Estimated from the Magic Item Rarities and Values table",
      ),
    ).toBeInTheDocument();
  });

  it("splits the items into Weapons, Armor and Gear by type, keeping their order", async () => {
    renderSection();

    await screen.findByText("+1 Longsword");
    const names = (group: string) =>
      card(group)
        .getAllByRole("listitem")
        .map((li) => li.querySelector('[aria-haspopup="dialog"]')?.textContent);
    expect(names("Weapons")).toEqual(["+1 Longsword"]);
    expect(names("Armor")).toEqual(["Shield", "Chain Mail"]);
    expect(card("Gear").getAllByRole("listitem")).toHaveLength(5);
    expect(screen.queryByRole("heading", { level: 3, name: "Items" })).toBeNull();
  });

  it("prints a row's type facts as chips and its price in a price chip", async () => {
    renderSection();

    await screen.findByText("+1 Longsword");
    expect(row("+1 Longsword")).toHaveTextContent("Martial");
    expect(within(row("+1 Longsword")).getByText("1d8")).toBeInTheDocument();
    expect(within(row("+1 Longsword")).getByText("slashing")).toBeInTheDocument();
    expect(row("+1 Longsword")).not.toHaveTextContent("Cost");
    expect(row("Chain Mail")).toHaveTextContent("Heavy");
    expect(row("Chain Mail")).toHaveTextContent("AC 16");
    expect(row("Chain Mail")).toHaveTextContent("Cost 75 gp");
    expect(row("Shield")).toHaveTextContent("AC +2");
    expect(row("Shield")).toHaveTextContent("Cost 10 gp");
    expect(row("Arrow")).toHaveTextContent("Ammunition");
    expect(row("Arrow")).toHaveTextContent("Cost 1 gp");
    expect(row("Lucky Coin")).toHaveTextContent("Cost 15 sp");
    expect(row("Ring of Warmth")).toHaveTextContent("Cost 7 cp");
  });

  it("drops a nameless type rather than print its code", async () => {
    renderSection();

    await screen.findByText("Cloak of Protection");
    expect(row("Cloak of Protection")).not.toHaveTextContent(/\bW\b/);
  });

  it("marks a homebrew item beside the catalog ones", async () => {
    renderSection();

    await screen.findByText("Lucky Coin");
    expect(row("Lucky Coin")).toHaveTextContent("Homebrew");
    expect(row("+1 Longsword")).not.toHaveTextContent("Homebrew");
  });

  it("renders an item's text through the token renderer", async () => {
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "+1 Longsword" }));
    const modal = screen.getByRole("dialog", { name: "+1 Longsword" });
    expect(modal).toHaveTextContent("You have a +1 bonus to attack rolls.");
    expect(modal).not.toHaveTextContent("{@b");
  });

  it("shows an unresolved magic variant by the pair it names, with nothing to open", async () => {
    renderSection();

    const net = (await screen.findByText("Net, as +1 Weapon (DMG)")).closest("li") as HTMLElement;
    expect(net).toHaveTextContent("PHB");
    expect(net).toHaveTextContent("Not found in the catalog");
    expect(within(net).queryByRole("button", { name: /^Net/ })).toBeNull();
  });

  it("names the variant a renamed one became", async () => {
    renderSection(load(), INVENTORY, {
      unresolved: [
        {
          field: "inventory[7].variant",
          kind: "item",
          ref: { name: "+1 Weapon", source: "DMG" },
          parent: { name: "Net", source: "PHB" },
          renamedTo: { name: "+1 Weapon", source: "XDMG" },
        },
      ],
    });

    const net = (await screen.findByText(/^Net,/)).closest("li") as HTMLElement;
    expect(await within(net).findByText("Renamed to +1 Weapon (XDMG)")).toBeInTheDocument();
  });

  it("leaves a variant unrenamed where only another row's base takes the rename", async () => {
    const variant = { name: "+1 Weapon", source: "DMG" };
    const missing = { resolved: false, source: "PHB", ...flags, variant } as const;
    renderSection(
      load(),
      {
        items: [
          { ...missing, name: "Net" },
          { ...missing, name: "Whip" },
        ],
      },
      {
        unresolved: [
          {
            field: "inventory[0].variant",
            kind: "item",
            ref: variant,
            parent: { name: "Net", source: "PHB" },
            renamedTo: { name: "+1 Weapon", source: "XDMG" },
          },
          { field: "inventory[1].ref", kind: "item", ref: { name: "Whip", source: "PHB" } },
          {
            field: "inventory[1].variant",
            kind: "item",
            ref: variant,
            parent: { name: "Whip", source: "PHB" },
          },
        ],
      },
    );

    await screen.findByText("Renamed to +1 Weapon (XDMG)");
    const whip = screen.getByText(/^Whip,/).closest("li") as HTMLElement;
    expect(whip).toHaveTextContent("Not found in the catalog");
  });

  it("counts the attunement slots in use against the derived total", () => {
    renderSection(load({ attunementSlots: { computed: 3, manual: 4, terms: [] } }));

    const attunement = card("Attunement");
    expect(attunement.getByText("Attuned").nextSibling).toHaveTextContent("2");
    expect(attunement.getByText("Slots").nextSibling).toHaveTextContent("4*");
  });

  it("warns, naming the attuned items, once more are attuned than the limit", async () => {
    renderSection(load({ attunementSlots: { computed: 3, manual: 1, terms: [] } }), {
      items: INVENTORY.items.map((item) =>
        item.name === "Ring of Warmth" ? { ...item, attuned: true } : item,
      ),
    } as CharacterInventory);

    await screen.findByText("Ring of Warmth");
    const attunement = card("Attunement");
    const warning = "2 / 1 attuned, over the limit: Cloak of Protection and Ring of Warmth.";
    await waitFor(() => expect(attunement.getByRole("status")).toHaveTextContent(warning));
    expect(attunement.getByText("Attuned").nextSibling?.firstChild).toHaveClass("text-error");

    fireEvent.click(attunement.getByLabelText("Over the attunement limit"));
    const popover = attunement.getByRole("group", { name: "Over the attunement limit" });
    expect(within(popover).getByRole("heading")).toHaveTextContent(
      /^Over the attunement limit2 \/ 1$/,
    );
    expect(
      within(popover)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Cloak of Protection", "Ring of Warmth"]);
    expect(popover).toHaveTextContent("Unattune 1 item to get back under the limit.");
  });

  it("warns inside the Attuned row, adding no line to the card", async () => {
    renderSection(load({ attunementSlots: { computed: 3, manual: 1, terms: [] } }));

    await screen.findByText("Ring of Warmth");
    const attunement = card("Attunement");
    expect(attunement.getByRole("status")).toHaveClass("sr-only");
    expect(attunement.getByText("Attuned").closest(".flex-col")?.children).toHaveLength(3);
  });

  it("shows no warning at or under the limit", async () => {
    renderSection(load({ attunementSlots: { computed: 2, manual: null, terms: [] } }));

    await screen.findByText("Ring of Warmth");
    const attunement = card("Attunement");
    expect(attunement.getByRole("status")).toBeEmptyDOMElement();
    expect(attunement.queryByLabelText("Over the attunement limit")).toBeNull();
    expect(attunement.getByText("Attuned").nextSibling?.firstChild).not.toHaveClass("text-error");
  });

  it("shows the load against carrying capacity, naming a tier only under the variant", async () => {
    renderSection(load({ encumbrance: null }));

    const carrying = card("Carrying");
    expect(carrying.getByText("Carried").nextSibling).toHaveTextContent("30.5 lb");
    expect(carrying.getByText("Carrying Capacity").nextSibling).toHaveTextContent("120 lb");
    expect(carrying.queryByText("Encumbrance")).toBeNull();
    expect(await carrying.findByText("Leaves out 1 item not found.")).toBeInTheDocument();
  });

  it("warns of a container holding more than it takes, naming it and the excess", () => {
    renderSection(
      load({
        containers: [
          {
            entry: 0,
            name: "Backpack",
            overflow: [
              { excess: 5, unit: "lb" },
              { excess: 3, unit: "arrow|xphb" },
            ],
          },
        ],
      }),
    );

    const carrying = card("Carrying");
    expect(carrying.getByText("Backpack holds 5 lb more than it can.")).toBeInTheDocument();
    expect(carrying.getByText("Backpack holds 3 arrow more than it can.")).toBeInTheDocument();
  });

  it("names the encumbrance tier the character is in", () => {
    renderSection(load({ encumbrance: "heavilyEncumbered" }));

    expect(card("Carrying").getByText("Encumbrance").nextSibling).toHaveTextContent(
      "Heavily encumbered",
    );
  });

  describe("gear merged into a form", () => {
    const WOLF = { name: "Wolf", source: "MM", hitPoints: { current: 11, maximum: 11 } };
    /**
     * The cloak worn as well as attuned, and granting its +1, the shield and the chain mail
     * donned, so a Wild Shape merges each beside the longsword.
     */
    const worn = {
      items: INVENTORY.items.map((item) =>
        item.name === "Cloak of Protection"
          ? { ...item, equipped: true, grants: { ...grants, bonuses: [1] } }
          : item.name === "Shield" || item.name === "Chain Mail"
            ? { ...item, equipped: true }
            : item,
      ),
    } as CharacterInventory;

    function renderInForm(held: Record<string, unknown>, derived = load()) {
      const inForm = { ...stateRecord(), state: { ...stateRecord().state, ...held } };
      const fetchMock = stubFetchByUrl({
        "/api/characters/1/inventory": worn,
        "/api/characters/1/state": inForm,
      });
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const character = vex();
      client.setQueryData(characterKey(character.id), character);
      render(
        <QueryClientProvider client={client}>
          <InventorySection character={character} derived={derived} />
        </QueryClientProvider>,
      );
      return { fetchMock, client, inForm };
    }

    const reasonOf = (part: HTMLElement) =>
      document.getElementById(part.getAttribute("aria-describedby") ?? "");
    const merged = (name: string) => within(row(name)).queryByText(/^Merged into Wolf/);

    it("notes atop the page that the form's gear has no effect, naming the gear each form merges", async () => {
      renderInForm({ wildShape: WOLF });
      expect(
        await screen.findByText(
          "Vex's worn and wielded gear has merged into Wolf. It has no effect until the form ends.",
        ),
      ).toBeVisible();
      cleanup();

      renderInForm({ polymorph: WOLF });
      expect(
        await screen.findByText(
          "Vex's gear has merged into Wolf. It has no effect until the form ends.",
        ),
      ).toBeVisible();
    });

    it("names the effect a merged item loses, and none for an item that changes no number", async () => {
      renderInForm({ polymorph: WOLF });
      await waitFor(() =>
        expect(merged("Cloak of Protection")).toHaveTextContent("Merged into Wolf; its +1 is off"),
      );
      expect(merged("Shield")).toHaveTextContent("Merged into Wolf; its +2 AC is off");
      expect(merged("Chain Mail")).toHaveTextContent("Merged into Wolf; its AC is off");
      expect(merged("+1 Longsword")).toHaveTextContent("Merged into Wolf; its +1 is off");
      expect(merged("Ring of Warmth")).toHaveTextContent(/^Merged into Wolf$/);
      expect(merged("Arrow")).toHaveTextContent(/^Merged into Wolf$/);
    });

    it("dims a merged weapon's attack and damage", async () => {
      renderInForm({ wildShape: WOLF }, load({ attacks: [attack(null)] }));
      await waitFor(() =>
        expect(within(row("+1 Longsword")).getByText("+4").closest(".opacity-50")).not.toBeNull(),
      );
      expect(
        screen.getByRole("button", { name: "+1 Longsword breakdown" }).closest(".opacity-50"),
      ).toBeNull();
    });

    it("notes a merged weapon's form in its breakdown, not on the row", async () => {
      renderInForm({ wildShape: WOLF }, load({ attacks: [attack(null)] }));
      const info = await screen.findByRole("button", { name: "+1 Longsword breakdown" });
      expect(merged("+1 Longsword")).toBeNull();

      fireEvent.click(info);
      expect(screen.getByRole("group", { name: "+1 Longsword breakdown" })).toHaveTextContent(
        "Merged into Wolf; its +1 is off",
      );
    });

    it("marks each equipped item merged while Wild Shaped, and every item while Polymorphed", async () => {
      renderInForm({ wildShape: WOLF });
      await waitFor(() => expect(merged("+1 Longsword")).toBeVisible());
      expect(merged("Cloak of Protection")).toBeVisible();
      expect(merged("Ring of Warmth")).toBeNull();
      expect(merged("Arrow")).toBeNull();
      cleanup();

      renderInForm({ polymorph: WOLF });
      await waitFor(() => expect(merged("Ring of Warmth")).toBeVisible());
      for (const name of ["+1 Longsword", "Cloak of Protection", "Arrow"]) {
        expect(merged(name)).toBeVisible();
      }
      const net = screen.getByText(/^Net, as/).closest("li") as HTMLElement;
      expect(within(net).getByText("Merged into Wolf")).toBeVisible();
    });

    it("locks each equip toggle, keeping the state it holds, with no info button", async () => {
      renderInForm({ polymorph: WOLF });
      for (const [name, equipped] of [
        ["Arrow", false],
        ["+1 Longsword", true],
      ] as const) {
        const equip = await screen.findByRole("button", { name: `Equipped, ${name}` });
        const stow = screen.getByRole("button", { name: `Stowed, ${name}` });
        for (const part of [equip, stow]) {
          expect(part).toHaveAttribute("aria-disabled", "true");
          expect(part).not.toHaveClass("bg-accent");
        }
        expect(equip).toHaveAttribute("aria-pressed", String(equipped));
        expect(stow).toHaveAttribute("aria-pressed", String(!equipped));
        expect(equipped ? equip : stow).toHaveClass("bg-muted");
      }
      expect(screen.queryByRole("button", { name: /^Why / })).toBeNull();
    });

    it("unattunes an item merged into a form", async () => {
      const { fetchMock } = renderInForm({ wildShape: WOLF });
      const attune = await screen.findByRole("button", { name: "Attuned, Cloak of Protection" });
      expect(attune).toBeEnabled();

      fireEvent.click(attune);
      await waitFor(() => {
        const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
        const sent = JSON.parse(String(put?.[1]?.body));
        const cloak = sent.inventory.find(
          (entry: { ref?: { name: string } }) => entry.ref?.name === "Cloak of Protection",
        );
        expect(cloak.attuned).toBe(false);
      });
    });

    it("describes a merged item's locked equip by its form, and writes nothing", async () => {
      const { fetchMock } = renderInForm({ wildShape: WOLF });
      const equip = await screen.findByRole("button", { name: "Equipped, Cloak of Protection" });
      const reason = "Gear merged into Wolf form can't be equipped or stowed until the form ends.";
      expect(equip).toHaveAccessibleDescription(reason);
      expect(
        screen.getByRole("button", { name: "Stowed, Cloak of Protection" }),
      ).toHaveAccessibleDescription(reason);

      fireEvent.click(equip);
      expect(reasonOf(equip)).toBeVisible();
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);
    });

    it("shows a stowed item's lock reason on hover and focus, naming the form", async () => {
      const { fetchMock } = renderInForm({ wildShape: WOLF });
      const equip = await screen.findByRole("button", { name: "Equipped, Arrow" });
      const reason = reasonOf(equip);
      expect(equip).toHaveAccessibleDescription(
        "Gear can't be equipped or stowed while in Wolf form.",
      );
      expect(reason).not.toBeVisible();

      fireEvent.mouseEnter(equip);
      expect(reason).toBeVisible();
      fireEvent.mouseLeave(equip);
      expect(reason).not.toBeVisible();
      fireEvent.focus(equip);
      expect(reason).toBeVisible();
      fireEvent.keyDown(equip, { key: "Escape" });
      expect(reason).not.toBeVisible();

      fireEvent.click(equip);
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);
      expect(merged("Arrow")).toBeNull();
    });

    it("notes on the Attunement card that attuned items have no effect while merged", async () => {
      renderInForm({ polymorph: WOLF });
      expect(
        await card("Attunement").findByText("Attuned items have no effect while merged."),
      ).toBeVisible();
    });

    it("restores every item's controls and attack, and drops the notes, once the form ends", async () => {
      const { client, inForm } = renderInForm(
        { wildShape: WOLF },
        load({ attacks: [attack(null)] }),
      );
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "Equipped, Cloak of Protection" }),
        ).toHaveAttribute("aria-disabled", "true"),
      );
      await screen.findByRole("button", { name: "+1 Longsword breakdown" });

      client.setQueryData(characterStateKey("1"), {
        ...inForm,
        state: { ...inForm.state, wildShape: null },
      });

      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "Equipped, Cloak of Protection" }),
        ).not.toHaveAttribute("aria-disabled"),
      );
      expect(screen.getByRole("button", { name: "Equipped, Cloak of Protection" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getByRole("button", { name: "Equipped, Arrow" })).not.toHaveAttribute(
        "aria-disabled",
      );
      expect(screen.queryByText(/^Merged into Wolf/)).toBeNull();
      expect(screen.queryByText("Attuned items have no effect while merged.")).toBeNull();
      expect(screen.queryByText(/has merged into Wolf/)).toBeNull();
      await waitFor(() =>
        expect(within(row("+1 Longsword")).getByText("+4").closest(".opacity-50")).toBeNull(),
      );
    });
  });

  describe("a coin", () => {
    const putBodies = (fetchMock: ReturnType<typeof vi.fn>) =>
      fetchMock.mock.calls
        .filter(([url]) => url === "/api/characters/1")
        .map(([, init]) => JSON.parse(String(init?.body)));

    const HINT = "Type a total, or a sum for one such as 20+10 or 100-37.";

    const goldField = () => card("Currency").getByLabelText("Gold (gp)") as HTMLInputElement;

    function enterGold(amount: string) {
      const field = goldField();
      fireEvent.change(field, { target: { value: amount } });
      fireEvent.submit(field.form as HTMLFormElement);
      return field;
    }

    async function savesGold(text: string, gold: number) {
      const fetchMock = renderSection();
      enterGold(text);
      await waitFor(() => expect(putBodies(fetchMock)).toHaveLength(1));
      expect(putBodies(fetchMock)[0].money).toMatchObject({ gold, silver: 3 });
    }

    it("shows one field per coin side by side, each label over its total", () => {
      renderSection();

      const currency = card("Currency");
      expect(
        currency
          .getAllByRole("textbox")
          .map((box) => (box as HTMLInputElement).labels?.[0]?.textContent),
      ).toEqual(["Platinum (pp)", "Gold (gp)", "Electrum (ep)", "Silver (sp)", "Copper (cp)"]);
      expect(goldField()).toHaveValue("1,250");
    });

    it("keeps the hint in a popover beside the title, and describes each field with it", () => {
      renderSection();

      const currency = card("Currency");
      expect(currency.getByText(HINT)).not.toBeVisible();
      expect(goldField()).toHaveAccessibleDescription(HINT);
      fireEvent.click(currency.getByLabelText("How to enter coins"));
      const hint = currency.getByRole("group", { name: "How to enter coins" });
      expect(within(hint).getByRole("heading")).toHaveTextContent(/^How to enter coins$/);
      expect(within(hint).getByRole("paragraph")).toHaveTextContent(HINT);
    });

    it("puts the caret after the total on focus, so typing appends", () => {
      renderSection();

      const field = goldField();
      fireEvent.focus(field);

      expect([field.selectionStart, field.selectionEnd]).toEqual(["1,250".length, "1,250".length]);
    });

    it("replaces the total with a plain number, on leaving the field", async () => {
      const fetchMock = renderSection();

      const field = goldField();
      fireEvent.change(field, { target: { value: "1,300" } });
      fireEvent.blur(field);

      await waitFor(() => expect(putBodies(fetchMock)).toHaveLength(1));
      expect(putBodies(fetchMock)[0].money).toMatchObject({ gold: 1300, silver: 3 });
    });

    it.each([
      ["20+10", 30],
      ["100-37+5", 68],
      ["1,250 + 25", 1275],
      ["+25", 25],
      ["20-30", -10],
    ])("saves %j as the total %d", async (text, gold) => {
      await savesGold(text, gold);
    });

    it("shows a debt as a negative total, not an error", () => {
      const definition = vex().definition;
      render(
        <QueryClientProvider client={new QueryClient()}>
          <CurrencyCard characterId="1" money={{ ...definition.money, gold: -10 }} />
        </QueryClientProvider>,
      );

      expect(goldField()).toHaveValue("-10");
      expect(goldField()).toBeValid();
      expect(card("Currency").queryByRole("alert")).toBeNull();
    });

    it("writes nothing where the field leaves with its total unchanged", async () => {
      const fetchMock = renderSection();

      fireEvent.blur(goldField());
      enterGold("1,250");
      enterGold("1250");
      enterGold("1,200+50");

      // A write that is not coming has no signal to wait on; one macrotask lets a queued save start.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(putBodies(fetchMock)).toHaveLength(0);
    });

    it("saves an entry the field holds when it unmounts", async () => {
      const fetchMock = renderSection();

      fireEvent.change(goldField(), { target: { value: "1,250+25" } });
      cleanup();

      await waitFor(() => expect(putBodies(fetchMock)).toHaveLength(1));
      expect(putBodies(fetchMock)[0].money).toMatchObject({ gold: 1275 });
    });

    it("appends to the total a write still settling, not the rendered one", async () => {
      const fetchMock = renderSection();
      let land = () => {};
      const writes = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
        String(input) === "/api/characters/1"
          ? new Promise<Response>((resolve) => {
              land = () =>
                resolve(
                  new Response(
                    JSON.stringify({ ...vex(), definition: JSON.parse(String(init?.body)) }),
                  ),
                );
            })
          : fetchMock(input, init),
      );
      vi.stubGlobal("fetch", writes);

      enterGold("1,250+25");
      await waitFor(() => expect(putBodies(writes)).toHaveLength(1));
      expect(goldField()).toHaveValue("1,275");
      enterGold("1,275+10");
      land();

      await waitFor(() => expect(putBodies(writes)).toHaveLength(2));
      land();
      expect(putBodies(writes).map((body) => body.money.gold)).toEqual([1275, 1285]);
    });

    it("retries a write that failed", async () => {
      const fetchMock = renderSection();

      enterGold("1,250+25");
      expect(await saveToasts().findByText(/^Gold: Couldn't save 1,275 gp/)).toBeInTheDocument();
      expect(goldField()).toHaveAttribute("aria-invalid", "true");
      fireEvent.click(saveToasts().getByRole("button", { name: /^Retry / }));

      await waitFor(() => expect(putBodies(fetchMock)).toHaveLength(2));
      expect(putBodies(fetchMock).map((body) => body.money.gold)).toEqual([1275, 1275]);
    });

    it("keeps a write's Retry when the next amount is typed while it saves", async () => {
      const fetchMock = renderSection();
      let fail = () => {};
      const writes = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
        String(input) === "/api/characters/1"
          ? new Promise<Response>((resolve) => {
              fail = () =>
                resolve(new Response(JSON.stringify({ error: "down" }), { status: 500 }));
            })
          : fetchMock(input, init),
      );
      vi.stubGlobal("fetch", writes);

      const field = enterGold("1,275");
      await waitFor(() => expect(putBodies(writes)).toHaveLength(1));
      fireEvent.change(field, { target: { value: "1,275-3" } });
      fail();

      expect(await saveToasts().findByRole("button", { name: /^Retry / })).toBeInTheDocument();
    });

    it.each(["", "10,00", "+-5", "1.5", "2*3", "10/2", "(5+5)", "1 000", "5+"])(
      "refuses %j with a toast of the hint, keeping the text and the card's height",
      async (text) => {
        const fetchMock = renderSection();

        const field = enterGold(text);

        expect(await saveToasts().findByText(`Gold: ${HINT}`)).toBeInTheDocument();
        expect(saveToasts().queryByRole("button", { name: /^Retry / })).not.toBeInTheDocument();
        expect(field).toHaveAttribute("aria-invalid", "true");
        expect(field).toHaveAccessibleDescription(HINT);
        expect(field).toHaveValue(text);
        expect(card("Currency").queryByRole("alert")).toBeNull();
        expect(putBodies(fetchMock)).toHaveLength(0);
      },
    );
  });

  it("still lists items and coins where the derived block failed", async () => {
    renderSection(null);

    expect(await screen.findByText("+1 Longsword")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3, name: "Carrying" })).toBeNull();
    expect(card("Currency").getByText("Gold (gp)")).toBeInTheDocument();
  });

  it("says so when the character has no items", async () => {
    renderSection(load(), { items: [] });

    expect(await screen.findByText("No weapons.")).toBeInTheDocument();
    expect(screen.getByText("No armor.")).toBeInTheDocument();
    expect(screen.getByText("No gear.")).toBeInTheDocument();
  });

  describe("a weapon's attack", () => {
    const held = { held: "one-handed" as const, twoHandedBlocked: false };

    it("shows the attack and damage in place of the die, and one breakdown of both", async () => {
      renderSection(load({ attacks: [attack(held)] }));

      await screen.findByText("+1 Longsword");
      const sword = within(row("+1 Longsword"));
      expect(sword.queryByText("1d8")).toBeNull();
      expect(sword.getByText("+4")).toBeVisible();
      fireEvent.click(sword.getByRole("button", { name: "+1 Longsword breakdown" }));
      const breakdown = sword.getByRole("group", { name: "+1 Longsword breakdown" });
      const headings = within(breakdown)
        .getAllByRole("heading")
        .map(({ textContent }) => textContent);
      expect(headings).toEqual([
        "Attack bonus+4",
        "Critical hit on20",
        "Damage dice1d8",
        "Damage modifier+4",
      ]);
      expect(
        within(breakdown).getByRole("heading", { name: "Attack bonus+4" }).closest("section"),
      ).toHaveTextContent("Strength+3Magic+1");
      expect(
        within(breakdown).getByRole("heading", { name: "Damage dice1d8" }).closest("section"),
      ).toHaveTextContent("Weapon, one-handed1d8 slashing");
      expect(
        within(breakdown).getByRole("heading", { name: "Damage modifier+4" }).closest("section"),
      ).toHaveTextContent("Strength+3Magic+1");
      expect(within(breakdown).queryByRole("heading", { name: /^Roll mode/ })).toBeNull();
      expect(within(breakdown).queryByRole("textbox")).toBeNull();
    });

    it("adds a Roll mode column to the breakdown when a condition sets the attack roll", async () => {
      const poisoned = {
        ...stateRecord(),
        state: { ...stateRecord().state, conditions: [{ name: "Poisoned", source: "XPHB" }] },
      };
      renderSection(load({ attacks: [attack(held)] }), INVENTORY, undefined, poisoned);

      await screen.findByText("+1 Longsword");
      const sword = within(row("+1 Longsword"));
      fireEvent.click(sword.getByRole("button", { name: "+1 Longsword breakdown" }));
      const mode = await within(
        sword.getByRole("group", { name: "+1 Longsword breakdown" }),
      ).findByRole("heading", { name: /^Roll mode/ });
      expect(mode.closest("section")).toHaveTextContent("Poisoned");
    });

    it("names no grip on the damage dice of a weapon with one die", async () => {
      renderSection(load({ attacks: [attack(null)] }));

      await screen.findByText("+1 Longsword");
      const sword = within(row("+1 Longsword"));
      fireEvent.click(sword.getByRole("button", { name: "+1 Longsword breakdown" }));
      const breakdown = sword.getByRole("group", { name: "+1 Longsword breakdown" });
      expect(
        within(breakdown).getByRole("heading", { name: "Damage dice1d8" }).closest("section"),
      ).toHaveTextContent(/^Damage dice1d8Weapon1d8 slashing$/);
    });

    it("draws no grip toggle for a weapon with one die", async () => {
      renderSection(load({ attacks: [attack(null)] }));

      await screen.findByText("+1 Longsword");
      expect(within(row("+1 Longsword")).queryByRole("group", { name: /grip/ })).toBeNull();
    });

    it("stores the grip a player picks on the weapon's own inventory entry", async () => {
      const fetchMock = renderSection(load({ attacks: [attack(held)] }));

      const grip = within(await screen.findByRole("group", { name: "+1 Longsword grip" }));
      expect(grip.getByLabelText("1h, one-handed")).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(grip.getByLabelText("2h, two-handed"));

      await waitFor(() =>
        expect(fetchMock).toHaveBeenCalledWith("/api/characters/1", expect.anything()),
      );
      const init = fetchMock.mock.calls.find(([url]) => url === "/api/characters/1")?.[1];
      expect(init?.method).toBe("PUT");
      expect(JSON.parse(String(init?.body)).inventory[0]).toMatchObject({
        ref: { name: "Longsword", source: "PHB" },
        grip: "two-handed",
      });
    });

    it("says why two-handed is unavailable beside a shield, and writes nothing", async () => {
      const fetchMock = renderSection(
        load({ attacks: [attack({ held: "one-handed", twoHandedBlocked: true })] }),
      );

      const grip = within(await screen.findByRole("group", { name: "+1 Longsword grip" }));
      fireEvent.click(grip.getByLabelText("2h, two-handed, unavailable"));
      expect(grip.getByRole("group", { name: "Two-handed" })).toHaveTextContent(
        "Unavailable while this weapon and a shield are both equipped.",
      );
      expect(fetchMock).not.toHaveBeenCalledWith("/api/characters/1", expect.anything());
    });

    it("toasts a grip that failed to save", async () => {
      renderSection(load({ attacks: [attack(held)] }));

      const grip = within(await screen.findByRole("group", { name: "+1 Longsword grip" }));
      fireEvent.click(grip.getByLabelText("2h, two-handed"));
      expect(await saveToasts().findByText(/^Inventory: Couldn't save/)).toBeInTheDocument();
    });
  });

  it("reports a failed read", async () => {
    stubFetch(
      new Response(JSON.stringify({ error: "No character with that id" }), { status: 404 }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <InventorySection character={vex()} derived={load()} />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("No character with that id");
  });
});
