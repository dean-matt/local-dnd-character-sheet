import type { CharacterDefinition, FeatureMover } from "@dnd/character";
import { z } from "zod";

const classRowSchema = z.object({
  name: z.string(),
  source: z.string(),
  classFeatures: z.array(z.union([z.string(), z.object({ classFeature: z.string() })])).optional(),
});

type Feature = { name: string; source: string; level: number };

/** A class row's features, from its `name|class|classSource|level|source` uids. */
function featuresOf(json: unknown): Feature[] {
  const row = classRowSchema.safeParse(json).data;
  return (row?.classFeatures ?? []).map((each) => {
    const [name = "", , classSource = "", level = "", source = ""] = (
      typeof each === "string" ? each : each.classFeature
    ).split("|");
    return { name, source: source || classSource || "PHB", level: Number(level) };
  });
}

const rowOf = (jsons: readonly unknown[], name: string, source: string) =>
  jsons.find((json) => {
    const row = classRowSchema.safeParse(json).data;
    return row?.name === name && row.source === source;
  });

/**
 * Finds the feature under a class's new row that a feature of its old row becomes: the one of
 * the same name at the same place among the features of that name, so the second `Expertise`
 * (PHB) a Rogue gains becomes the second `Expertise` (XPHB). `from` and `to` are the class rows
 * of `before` and `after`, which hold their levels in the same order. A subclass feature, and a
 * feature of a class the player replaced with another, finds none.
 */
export function featureMover(
  before: CharacterDefinition,
  after: CharacterDefinition,
  from: readonly unknown[],
  to: readonly unknown[],
): FeatureMover {
  return (feature) => {
    if (feature.subclass) return undefined;
    const at = before.levels.findIndex(
      ({ class: cls }) =>
        "name" in cls && cls.name === feature.className && cls.source === feature.classSource,
    );
    const now = after.levels[at]?.class;
    // A class the player replaced is another class, whose features of the same name are not these.
    if (!now || !("name" in now) || now.name !== feature.className) return undefined;
    const named = (each: Feature) => each.name.toLowerCase() === feature.name.toLowerCase();
    const old = featuresOf(rowOf(from, feature.className, feature.classSource)).filter(named);
    const place = old.findIndex(
      (each) => each.level === feature.level && each.source === feature.source,
    );
    const next =
      place < 0 ? undefined : featuresOf(rowOf(to, now.name, now.source)).filter(named)[place];
    return (
      next && {
        name: next.name,
        source: next.source,
        className: now.name,
        classSource: now.source,
        level: next.level,
      }
    );
  };
}

/** Whether any of the class rows gives Weapon Mastery, which a player picks on the sheet. */
export const givesWeaponMastery = (jsons: readonly unknown[]) =>
  jsons.some((json) => featuresOf(json).some((each) => each.name === "Weapon Mastery"));
