import { expect, test } from "@playwright/test";
import { derivedRecord } from "../packages/web/src/test/records.ts";
import { box, middle } from "./box";
import { createCharacter } from "./character";

for (const width of [800, 1440]) {
  test(`at ${width}px wide the Inventory cards sharing a row stand one height`, async ({
    page,
    request,
  }) => {
    const id = await createCharacter(request, `E2E Inventory ${Date.now()}`);
    try {
      // CI runs with no content.db, so the derived block that renders Carrying and Attunement is stubbed.
      await page.route(`**/api/characters/${id}/derived`, (route) =>
        route.fulfill({ json: derivedRecord() }),
      );
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/characters/${id}/p/inventory`);
      const cards = ["Carrying", "Attunement", "Currency"].map((name) =>
        page.getByRole("region", { name }),
      );
      for (const card of cards) await expect(card).toBeVisible();
      const heights = new Map<number, Set<number>>();
      for (const b of await Promise.all(cards.map(box))) {
        const row = Math.round(b.y);
        heights.set(row, (heights.get(row) ?? new Set()).add(Math.round(b.height)));
      }
      expect(heights.size).toBe(width >= 1280 ? 1 : 2);
      for (const row of heights.values()) expect(row.size).toBe(1);

      const titleRow = (name: string) =>
        page.getByRole("heading", { name, level: 3 }).locator("..");
      const plain = await box(titleRow("Carrying"));
      expect((await box(titleRow("Currency"))).height).toBe(plain.height);
      const info = await box(page.getByRole("button", { name: "How to enter coins" }));
      expect(Math.min(info.width, info.height)).toBeGreaterThanOrEqual(24);
    } finally {
      await request.delete(`/api/characters/${id}`);
    }
  });
}

const item = (name: string, type: { abbreviation: string; name: string } | null) => ({
  resolved: true,
  name,
  source: "XDMG",
  quantity: 1,
  carried: true,
  equipped: false,
  attuned: false,
  type,
  rarity: "very rare",
  value: 500000,
  estimate: null,
  weapon: null,
  armor: null,
  offers: { abilities: null, proficiency: false, language: false },
  grants: {
    bonuses: [],
    abilities: { static: {}, bonus: {} },
    critThreshold: null,
    resource: null,
    speed: false,
  },
  charges: null,
  entries: [],
  requiresAttunement: true,
  weight: 6,
});

/** The sword's attack, held one-handed so its row draws the grip toggle as well. */
const attack = {
  entry: 0,
  ability: "str",
  attackBonus: { computed: 4, manual: null, terms: [] },
  critThreshold: { computed: 20, manual: null, terms: [] },
  damage: { dice: "1d8", type: "slashing", modifier: { computed: 4, manual: null, terms: [] } },
  options: [],
  featureDamage: [],
  grip: { held: "one-handed", twoHandedBlocked: false },
  mastery: [],
  graze: null,
  toppleDc: null,
  cleaveModifier: null,
  range: null,
  ammunition: null,
  reload: null,
};

for (const width of [390, 800, 1280, 1440]) {
  test(`at ${width}px wide Weapons, Armor and Gear share a row only from xl`, async ({
    page,
    request,
  }) => {
    const id = await createCharacter(request, `E2E Item Columns ${Date.now()}`);
    try {
      // CI runs with no content.db, so both the derived block and the items are stubbed.
      await page.route(`**/api/characters/${id}/derived`, (route) =>
        route.fulfill({ json: { ...derivedRecord(), attacks: [attack] } }),
      );
      await page.route(`**/api/characters/${id}/inventory`, (route) =>
        route.fulfill({
          json: {
            items: [
              {
                ...item("Sword of the Unyielding Sentinel", {
                  abbreviation: "M",
                  name: "Melee Weapon",
                }),
                weapon: {
                  category: "martial",
                  damage: { dice: "1d8", type: "slashing" },
                  bonus: { attack: 0, damage: 0 },
                },
              },
              item("Instrument of the Bards, Ollamh Harp", null),
            ],
          },
        }),
      );
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/characters/${id}/p/inventory`);
      const cards = ["Weapons", "Armor", "Gear"].map((name) => page.getByRole("region", { name }));
      for (const card of cards) await expect(card).toBeVisible();
      const armor = page.getByRole("region", { name: "Armor" });
      await expect(armor).toContainText("No armor.");
      await expect(
        page.getByRole("button", { name: "Sword of the Unyielding Sentinel breakdown" }),
      ).toBeVisible();

      const boxes = await Promise.all(cards.map(box));
      const rows = new Set(boxes.map((b) => Math.round(b.y)));
      expect(rows.size).toBe(width >= 1280 ? 1 : 3);
      if (width >= 1280) {
        expect(new Set(boxes.map((b) => Math.round(b.width))).size).toBe(1);
      }
      // At 390px the sidebar leaves a row narrower than its split roll.
      for (const card of width > 390 ? cards : []) {
        const outer = await box(card);
        for (const control of await card.locator("li *").all()) {
          if (!(await control.isVisible())) continue;
          const b = await box(control);
          expect(b.x).toBeGreaterThanOrEqual(outer.x - 0.5);
          expect(b.x + b.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
        }
      }
      // Bounded by the content column, not the window: the character header owns the page's width.
      const column = await box(armor.locator(".."));
      for (const b of boxes)
        expect(b.x + b.width).toBeLessThanOrEqual(column.x + column.width + 0.5);
    } finally {
      await request.delete(`/api/characters/${id}`);
    }
  });
}

test("a row a form locks centres its info button on the disabled equip toggle", async ({
  page,
  request,
}) => {
  const id = await createCharacter(request, `E2E Form Lock ${Date.now()}`);
  try {
    // CI runs with no content.db, so the derived block, the items and the form are stubbed.
    await page.route(`**/api/characters/${id}/derived`, (route) =>
      route.fulfill({ json: derivedRecord() }),
    );
    await page.route(`**/api/characters/${id}/inventory`, (route) =>
      route.fulfill({ json: { items: [item("Ollamh Harp", null)] } }),
    );
    const stored = await (await request.get(`/api/characters/${id}/state`)).json();
    const wolf = { name: "Wolf", source: "XMM", hitPoints: { current: 11, maximum: 11 } };
    await page.route(`**/api/characters/${id}/state`, (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ json: { ...stored, state: { ...stored.state, wildShape: wolf } } })
        : route.continue(),
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/characters/${id}/p/inventory`);
    const info = page.getByRole("button", { name: "Why Ollamh Harp is locked" });
    const toggle = page.getByRole("button", { name: "Equipped, Ollamh Harp" });
    await expect(toggle).toBeDisabled();
    expect(Math.abs((await middle(info)) - (await middle(toggle)))).toBeLessThanOrEqual(0.5);
  } finally {
    await request.delete(`/api/characters/${id}`);
  }
});

test("each part of the equip and grip toggles takes a press 24px tall", async ({
  page,
  request,
}) => {
  const id = await createCharacter(request, `E2E Toggle Targets ${Date.now()}`);
  try {
    // CI runs with no content.db, so both the derived block and the items are stubbed.
    await page.route(`**/api/characters/${id}/derived`, (route) =>
      route.fulfill({ json: { ...derivedRecord(), attacks: [attack] } }),
    );
    await page.route(`**/api/characters/${id}/inventory`, (route) =>
      route.fulfill({
        json: {
          items: [
            {
              ...item("Longsword", { abbreviation: "M", name: "Melee Weapon" }),
              weapon: {
                category: "martial",
                damage: { dice: "1d8", type: "slashing" },
                bonus: { attack: 0, damage: 0 },
              },
            },
          ],
        },
      }),
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/characters/${id}/p/inventory`);
    for (const name of ["Stowed, Longsword", "Equipped, Longsword", "1h, one-handed"]) {
      const part = page.getByRole("button", { name, exact: true });
      const b = await box(part);
      const x = b.x + b.width / 2;
      for (const y of [b.y + b.height / 2 - 12, b.y + b.height / 2 + 11]) {
        const hit = await part.evaluate(
          (el, point) => el.contains(document.elementFromPoint(point.x, point.y)),
          { x, y },
        );
        expect(hit, `${name} at ${y - b.y}px from its top`).toBe(true);
      }
    }
  } finally {
    await request.delete(`/api/characters/${id}`);
  }
});

test("a proficiency-blocked equipped part sits on the stowed part's centre line", async ({
  page,
  request,
}) => {
  const id = await createCharacter(request, `E2E Blocked Equip ${Date.now()}`);
  try {
    // CI runs with no content.db, so the derived block and the items are stubbed.
    await page.route(`**/api/characters/${id}/derived`, (route) =>
      route.fulfill({
        json: { ...derivedRecord(), unproficientItems: [{ entry: 0, requires: "Heavy armor" }] },
      }),
    );
    await page.route(`**/api/characters/${id}/inventory`, (route) =>
      route.fulfill({ json: { items: [item("Plate Armor", null)] } }),
    );
    const stored = await (await request.get(`/api/characters/${id}`)).json();
    await page.route(`**/api/characters/${id}`, (route) =>
      route.request().method() === "GET"
        ? route.fulfill({
            json: {
              ...stored,
              definition: { ...stored.definition, houseRules: { requireEquipProficiency: true } },
            },
          })
        : route.continue(),
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/characters/${id}/p/inventory`);
    const blocked = page.getByRole("button", { name: "Equipped, Plate Armor, unavailable" });
    const stowed = page.getByRole("button", { name: "Stowed, Plate Armor" });
    expect(Math.abs((await middle(blocked)) - (await middle(stowed)))).toBeLessThanOrEqual(0.5);
  } finally {
    await request.delete(`/api/characters/${id}`);
  }
});
