import { expect, test } from "@playwright/test";
import { derivedRecord } from "../packages/web/src/test/records.ts";
import { createCharacter } from "./character.ts";

test("a locked score's popover draws over the tiles beside it", async ({ page, request }) => {
  const id = await createCharacter(request, `E2E Locked score ${Date.now()}`);
  try {
    const derived = derivedRecord();
    derived.abilityScores.str = { ...derived.abilityScores.str, manual: 15 };
    await page.route(`**/api/characters/${id}/derived`, (route) =>
      route.fulfill({ json: derived }),
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/characters/${id}`);
    await page.getByRole("button", { name: "Why the Strength score is locked" }).click();
    const popover = page.getByRole("group", { name: "Strength score" });
    await expect(popover).toBeVisible();
    const covered = await popover.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const points: [number, number][] = [];
      for (let x = box.left + 2; x < box.right - 2; x += 6)
        for (let y = box.top + 2; y < box.bottom - 2; y += 6) points.push([x, y]);
      return points.filter(([x, y]) => !el.contains(document.elementFromPoint(x, y))).length;
    });
    expect(covered).toBe(0);
  } finally {
    await request.delete(`/api/characters/${id}`);
  }
});
