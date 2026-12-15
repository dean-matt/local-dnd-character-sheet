import { expect, test } from "@playwright/test";
import { coveredPoints } from "./box.ts";
import { createCharacter, lockedStrength } from "./character.ts";

test("a locked score's popover draws over the tiles beside it", async ({ page, request }) => {
  const id = await createCharacter(request, `E2E Locked score ${Date.now()}`);
  try {
    const derived = lockedStrength();
    await page.route(`**/api/characters/${id}/derived`, (route) =>
      route.fulfill({ json: derived }),
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/characters/${id}`);
    await page.getByRole("button", { name: "Why the Strength score is locked" }).click();
    const popover = page.getByRole("group", { name: "Strength score" });
    await expect(popover).toBeVisible();
    expect(await coveredPoints(popover)).toBe(0);
  } finally {
    await request.delete(`/api/characters/${id}`);
  }
});
