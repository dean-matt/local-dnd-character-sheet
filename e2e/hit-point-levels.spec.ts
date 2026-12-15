import { expect, test } from "@playwright/test";
import { derivedRecord } from "../packages/web/src/test/records.ts";
import { box } from "./box.ts";
import { createCharacter } from "./character.ts";

const levels = Array.from({ length: 9 }, (_, index) => ({
  label: `Level ${index + 1}: d8 average 5 +2 Con`,
  value: 7,
}));

test("the hit point maximum's levels expand in place, their totals in line", async ({
  page,
  request,
}) => {
  const id = await createCharacter(request, `E2E Levels ${Date.now()}`);
  try {
    const terms = [...levels, { label: "Tough", value: 18 }];
    await page.route(`**/api/characters/${id}/derived`, (route) =>
      route.fulfill({
        json: {
          ...derivedRecord(),
          hitPointMaximum: { computed: 81, manual: null, terms },
        },
      }),
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/characters/${id}`);
    const trigger = page.getByRole("button", { name: /^Hit point maximum \d+/ });
    const dialog = page.getByRole("group", { name: "Hit point maximum breakdown" });

    await trigger.click();
    const collapsed = await box(dialog);
    const below = (await box(trigger)).y + (await box(trigger)).height;
    // Leaves room below for the folded breakdown and not for the levels, so only a held side keeps it there.
    await page.setViewportSize({ width: 1440, height: Math.ceil(below + collapsed.height + 24) });
    await trigger.click();
    await trigger.click();
    const top = (await box(dialog)).y;
    expect(top).toBeGreaterThan(below - 1);

    await dialog.getByRole("button", { name: /^Levels 1–9/ }).click();
    const table = dialog.getByRole("table", { name: "Hit points by level" });
    await expect(table).toBeVisible();
    const expanded = await box(dialog);
    expect(expanded.y).toBe(top);
    expect(expanded.y + expanded.height).toBeGreaterThan(page.viewportSize()?.height ?? 0);

    const edge = async (text: string) => {
      const b = await box(dialog.getByText(text, { exact: true }).first());
      return b.x + b.width;
    };
    const tough = await edge("18");
    expect(Math.abs((await edge("Total")) - tough)).toBeLessThanOrEqual(1);
    const firstTotal = await box(table.getByRole("row").nth(1).getByRole("cell").last());
    expect(Math.abs(firstTotal.x + firstTotal.width - tough)).toBeLessThanOrEqual(1);
  } finally {
    await request.delete(`/api/characters/${id}`);
  }
});
