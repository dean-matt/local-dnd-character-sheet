import { expect, test } from "@playwright/test";
import { derivedRecord } from "../packages/web/src/test/records.ts";
import { createCharacter } from "./character.ts";

test("a popover opened from a bold stat sets its text at normal weight", async ({
  page,
  request,
}) => {
  const id = await createCharacter(request, `E2E Popover weight ${Date.now()}`);
  try {
    await page.route(`**/api/characters/${id}/derived`, (route) =>
      route.fulfill({ json: derivedRecord() }),
    );
    await page.goto(`/characters/${id}`);
    const trigger = page.getByRole("button", { name: /^Initiative [+-]\d+/ });
    expect(await trigger.evaluate((el) => Number(getComputedStyle(el).fontWeight))).toBeGreaterThan(
      400,
    );
    await trigger.click();
    const panel = page.getByRole("group", { name: /Initiative/ });
    await expect(panel).toBeVisible();
    expect(await panel.evaluate((el) => getComputedStyle(el).fontWeight)).toBe("400");
  } finally {
    await request.delete(`/api/characters/${id}`);
  }
});
