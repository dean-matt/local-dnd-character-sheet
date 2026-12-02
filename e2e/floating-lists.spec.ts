import { expect, type Locator, type Page, test } from "@playwright/test";
import { box } from "./box";

// CI runs with no content.db, so the races the picker offers are stubbed at the network.
const stubRaces = (page: Page, count: number) =>
  page.route("**/api/search?*", (route) =>
    route.fulfill({
      json: {
        items: Array.from({ length: count }, (_, index) => ({
          type: "race",
          name: `Race ${index + 1}`,
          source: "XPHB",
          edition: "one",
        })),
        total: count,
        limit: 20,
        offset: 0,
      },
    }),
  );

test.beforeEach(({ page }) => stubRaces(page, 20));

const pageHeight = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight);

async function expectInsideViewport(page: Page, list: Locator) {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("no viewport");
  const b = await box(list);
  expect(b.height).toBeGreaterThan(40);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.y + b.height).toBeLessThanOrEqual(viewport.height);
}

for (const height of [800, 360]) {
  test(`an open race list floats inside a ${height}px window without growing the page`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height });
    await page.goto("/characters/new");
    const input = page.getByRole("combobox", { name: "Race" });
    await input.scrollIntoViewIfNeeded();
    const before = await pageHeight(page);

    await input.focus();
    const list = page.getByRole("listbox", { name: "Race" });
    await expect(list.getByRole("option")).toHaveCount(20);
    await expectInsideViewport(page, list);
    expect(await pageHeight(page)).toBe(before);

    await input.press("ArrowDown");
    await expect(input).toHaveAttribute("aria-activedescendant", /option-0$/);
    await input.press("Escape");
    await expect(list).toBeHidden();
    // Out of the top layer, not just hidden, or a modal opened later would draw over it.
    await expect(page.locator(":popover-open")).toHaveCount(0);
  });

  test(`an open alignment list floats inside a ${height}px window without growing the page`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height });
    await page.goto("/characters/new");
    const button = page.getByRole("combobox", { name: "Alignment" });
    await button.scrollIntoViewIfNeeded();
    const before = await pageHeight(page);

    await button.click();
    const list = page.getByRole("listbox");
    await expect(list).toBeVisible();
    await expectInsideViewport(page, list);
    expect(await pageHeight(page)).toBe(before);
  });
}

// The window's height sets the room below the field, which sits at the same place in each.
for (const { races, roomBelow, opens } of [
  { races: 20, roomBelow: 200, opens: "below" },
  { races: 20, roomBelow: 60, opens: "above" },
  { races: 2, roomBelow: 100, opens: "below" },
] as const) {
  test(`a list of ${races} races opens ${opens} the field with ${roomBelow}px of window below it`, async ({
    page,
  }) => {
    await page.unroute("**/api/search?*");
    await stubRaces(page, races);
    await page.goto("/characters/new");
    const input = page.getByRole("combobox", { name: "Race" });
    const field = await box(input);
    await page.setViewportSize({
      width: 1280,
      height: Math.round(field.y + field.height + roomBelow),
    });

    await input.focus();
    const list = page.getByRole("listbox", { name: "Race" });
    await expect(list.getByRole("option")).toHaveCount(races);
    const at = await box(input);
    const shown = await box(list);
    if (opens === "below") expect(shown.y).toBeGreaterThanOrEqual(at.y + at.height);
    else expect(shown.y + shown.height).toBeLessThanOrEqual(at.y);
    await expectInsideViewport(page, list);
  });
}

test("a list with too little room on either side of the field opens below it and shrinks to fit", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 280 });
  await page.goto("/characters/new");
  const input = page.getByRole("combobox", { name: "Race" });
  await input.scrollIntoViewIfNeeded();

  await input.focus();
  const list = page.getByRole("listbox", { name: "Race" });
  await expect(list.getByRole("option")).toHaveCount(20);
  const at = await box(input);
  expect(at.y).toBeLessThan(160);
  expect(280 - at.y - at.height).toBeLessThan(160);
  expect((await box(list)).y).toBeGreaterThanOrEqual(at.y + at.height);
  await expectInsideViewport(page, list);
});
