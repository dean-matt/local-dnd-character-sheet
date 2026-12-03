import { type ContentRef, derivedValue, isMastery, VEX } from "@dnd/character";
import { RulesText } from "../../../RulesText/RulesText.tsx";
import type { Attack } from "../../attack.ts";

/**
 * A weapon row's mastery properties, each linked to its rule, with what the sheet works out for
 * it: Graze's damage on a miss, which is the attack's ability modifier and none where that is not
 * positive; Topple's save DC; whether Cleave or Nick is used this turn; and, where `markVex` is
 * given, a button that marks a hit with Vex.
 */
export function WeaponMastery({
  name,
  attack: { mastery, damage, graze, toppleDc },
  used,
  markVex,
}: {
  name: string;
  attack: Pick<Attack, "mastery" | "damage" | "graze" | "toppleDc">;
  used: (feature: string) => boolean;
  markVex: (() => void) | undefined;
}) {
  const detail = (property: ContentRef) => {
    if (isMastery(property, "Graze") && damage && graze) {
      return ` · ${[graze, damage.type, "damage on a miss"].filter(Boolean).join(" ")}`;
    }
    if (isMastery(property, "Topple") && toppleDc) {
      return ` · DC ${derivedValue(toppleDc)} Constitution save`;
    }
    if ((isMastery(property, "Cleave") || isMastery(property, "Nick")) && used(property.name)) {
      return " · used this turn";
    }
    if (isMastery(property, VEX) && markVex) {
      return (
        <>
          {" "}
          <button
            type="button"
            onClick={markVex}
            aria-label={`Mark a ${name} hit with Vex`}
            className="min-h-6 rounded-control border border-border bg-surface px-1 text-label"
          >
            Mark hit
          </button>
        </>
      );
    }
    return null;
  };
  return mastery.map((ref) => (
    <p key={`${ref.name}|${ref.source}`} className="text-label text-muted">
      Mastery: <RulesText text={`{@itemMastery ${ref.name}|${ref.source}}`} />
      {detail(ref)}
    </p>
  ));
}
