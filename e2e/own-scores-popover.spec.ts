import { expect, type Page, test } from "@playwright/test";
import { derivedRecord, stateRecord } from "../packages/web/src/test/records.ts";
import { createCharacter } from "./character.ts";

const GIANT_APE = {
  type: "monster",
  name: "Giant Ape",
  source: "MM",
  edition: "classic",
  json: {
    name: "Giant Ape",
    source: "MM",
    str: 23,
    dex: 14,
    con: 18,
    int: 7,
    wis: 12,
    cha: 7,
    ac: [12],
    cr: "7",
    speed: { walk: 40, climb: 40 },
  },
};

/** Opens the own-scores popover of a Polymorphed character whose own Strength is locked. */
async function openOwnScores(page: Page, id: string, name: string, width: number) {
  const derived = derivedRecord();
  derived.abilityScores.str = { ...derived.abilityScores.str, manual: 15 };
  const state = stateRecord();
  await page.route(`**/api/characters/${id}/derived`, (route) => route.fulfill({ json: derived }));
  await page.route(`**/api/characters/${id}/state`, (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          json: {
            ...state,
            characterId: id,
            state: { ...state.state, polymorph: { name: "Giant Ape", source: "MM" } },
          },
        })
      : route.continue(),
  );
  await page.route("**/api/catalog/monster/Giant%20Ape/MM", (route) =>
    route.fulfill({ json: GIANT_APE }),
  );
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/characters/${id}`);
  await page.getByRole("button", { name: `${name}'s own scores` }).click();
  const popover = page.getByRole("group", { name: `${name}'s own scores` });
  await expect(popover).toBeVisible();
  await expect(popover.getByRole("heading")).toHaveCount(6);
  return popover;
}

test("the own-scores popover draws over the locked score icons and fits six across", async ({
  page,
  request,
}) => {
  const name = `E2E Own scores ${Date.now()}`;
  const id = await createCharacter(request, name);
  try {
    const popover = await openOwnScores(page, id, name, 1440);
    const covered = await popover.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const points: [number, number][] = [];
      for (let x = box.left + 2; x < box.right - 2; x += 6)
        for (let y = box.top + 2; y < box.bottom - 2; y += 6) points.push([x, y]);
      return points.filter(([x, y]) => !el.contains(document.elementFromPoint(x, y))).length;
    });
    expect(covered).toBe(0);
    const tops = await popover
      .getByRole("heading")
      .evaluateAll((headings) => headings.map((h) => Math.round(h.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
  } finally {
    await request.delete(`/api/characters/${id}`);
  }
});

test("the own-scores popover wraps to two rows of three on a narrow window", async ({
  page,
  request,
}) => {
  const name = `E2E Own scores narrow ${Date.now()}`;
  const id = await createCharacter(request, name);
  try {
    const popover = await openOwnScores(page, id, name, 600);
    const tops = await popover
      .getByRole("heading")
      .evaluateAll((headings) => headings.map((h) => Math.round(h.getBoundingClientRect().top)));
    const [first, , , fourth] = tops;
    expect(tops).toEqual([first, first, first, fourth, fourth, fourth]);
    expect(fourth).toBeGreaterThan(first ?? Number.POSITIVE_INFINITY);
  } finally {
    await request.delete(`/api/characters/${id}`);
  }
});
