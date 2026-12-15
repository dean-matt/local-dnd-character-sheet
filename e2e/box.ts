import type { Locator } from "@playwright/test";

export async function box(locator: Locator) {
  const b = await locator.boundingBox();
  if (!b) throw new Error("not laid out");
  return b;
}

export async function edges(locator: Locator) {
  const b = await box(locator);
  return { top: b.y, bottom: b.y + b.height };
}

export async function middle(locator: Locator) {
  const b = await box(locator);
  return b.y + b.height / 2;
}

/** How many points on a 6px grid across the element land on something drawn over it. */
export function coveredPoints(locator: Locator) {
  return locator.evaluate((el) => {
    const b = el.getBoundingClientRect();
    let covered = 0;
    for (let x = b.left + 2; x < b.right - 2; x += 6)
      for (let y = b.top + 2; y < b.bottom - 2; y += 6)
        if (!el.contains(document.elementFromPoint(x, y))) covered += 1;
    return covered;
  });
}

/** Each match's top edge, rounded to the pixel. */
export function tops(locator: Locator) {
  return locator.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
}
