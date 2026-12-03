/**
 * Finds the row of the same name another edition prints, for a character moving between
 * them. A name matches ignoring case. Where that edition prints the name in several books
 * — `Elf` is in `XPHB` and `LFL` — the row upstream names as the reprint wins, in either
 * direction: `Elf` (PHB) lists `Elf|XPHB` in its `reprintedAs`. Past that the core books
 * win, then the first source in order, so the answer is stable.
 *
 * A fighting style is an `FS:` option in the classic books and an `FS` feat in the 2024 ones,
 * so where its own list holds no row of the name, a style finds its counterpart in the other.
 */
import type { CounterpartQuery, CounterpartType } from "@dnd/catalog";
import type { Edition } from "@dnd/rules";
import { openContentDb } from "../content.ts";

type Row = { name: string; source: string; json: string };

/** A counterpart, and for a fighting style that crossed lists, the list it is in and its option codes. */
export type Found = {
  name: string;
  source: string;
  as?: "feat" | "optionalFeature";
  featureTypes?: string[];
};

const CORE_SOURCES = new Set(["PHB", "DMG", "MM", "XPHB", "XDMG", "XMM"]);

/** Each type's table, and the lookup kind where the table holds several. */
const TABLES: Record<CounterpartType, { from: string; kind?: string }> = {
  class: { from: "classes" },
  subclass: { from: "subclasses" },
  race: { from: "races" },
  subrace: { from: "subraces" },
  background: { from: "backgrounds" },
  feat: { from: "feats" },
  optionalFeature: { from: "optional_features" },
  spell: { from: "spells" },
  item: { from: "items" },
  skill: { from: "lookups", kind: "skill" },
  language: { from: "lookups", kind: "language" },
};

/**
 * A subclass row sits under each class that offers it, and a subrace under its race, so
 * their counterpart is the one under the edition's row of the parent's name.
 */
const PARENTS: Partial<Record<CounterpartType, string>> = {
  subclass: `JOIN classes p ON p.name = t.class_name AND p.source = t.class_source
    AND p.name = ? COLLATE NOCASE AND p.edition = t.edition`,
  subrace: `JOIN races p ON p.name = t.race_name AND p.source = t.race_source
    AND p.name = ? COLLATE NOCASE AND p.edition = t.edition`,
};

const kindFilter = (type: CounterpartType) => {
  const { kind } = TABLES[type];
  return kind ? `AND t.kind = '${kind}' AND t.qualifier = ''` : "";
};

const candidatesSql = (type: CounterpartType) =>
  `SELECT t.name, t.source, t.json FROM ${TABLES[type].from} t ${PARENTS[type] ?? ""}
   WHERE t.name = ? COLLATE NOCASE AND t.edition = ? ${kindFilter(type)}`;

const originalSql = (type: CounterpartType) =>
  `SELECT t.name, t.source, t.json FROM ${TABLES[type].from} t
   WHERE t.name = ? COLLATE NOCASE AND t.source = ? COLLATE NOCASE ${kindFilter(type)} LIMIT 1`;

/** The `(name, source)` pairs a row's `reprintedAs` names, lowercased: `Evoker|Wizard|XPHB|XPHB` names `evoker|xphb`. */
function reprints(json: string): Set<string> {
  const parsed = JSON.parse(json) as { reprintedAs?: unknown };
  const list = Array.isArray(parsed.reprintedAs) ? parsed.reprintedAs : [];
  return new Set(
    list.flatMap((each) => {
      const uid =
        typeof each === "string"
          ? each
          : typeof each === "object" && each !== null && "uid" in each
            ? String(each.uid)
            : undefined;
      const parts = uid?.split("|") ?? [];
      return parts.length < 2 ? [] : [`${parts[0]}|${parts.at(-1)}`.toLowerCase()];
    }),
  );
}

const plain = ({ name, source }: Row): Found => ({ name, source });

const lowerKey = (row: { name: string; source: string }) =>
  `${row.name}|${row.source}`.toLowerCase();

function best(original: Row | undefined, candidates: readonly Row[]): Row | undefined {
  const pointsAt = original ? reprints(original.json) : new Set<string>();
  const score = (row: Row) =>
    pointsAt.has(lowerKey(row)) || (original && reprints(row.json).has(lowerKey(original)))
      ? 2
      : CORE_SOURCES.has(row.source)
        ? 1
        : 0;
  return [...candidates].sort((a, b) => score(b) - score(a) || a.source.localeCompare(b.source))[0];
}

const STYLE_SQL = {
  feat: `SELECT t.name, t.source, t.json FROM feats t
    WHERE t.name = ? COLLATE NOCASE AND t.edition = ? AND json_extract(t.json, '$.category') = 'FS'`,
  optionalFeature: `SELECT t.name, t.source, t.json FROM optional_features t
    WHERE t.name = ? COLLATE NOCASE AND t.edition = ?
    AND EXISTS (SELECT 1 FROM json_each(t.json, '$.featureType') WHERE value LIKE 'FS:%')`,
};

const featureTypesOf = (json: string): string[] => {
  const { featureType } = JSON.parse(json) as { featureType?: unknown };
  return Array.isArray(featureType) ? featureType.map(String) : [];
};

/** Whether `original`, a row of `type`'s list, is a fighting style. */
function isStyle(type: CounterpartType, original: Row | undefined): boolean {
  if (!original) return false;
  if (type === "feat")
    return (JSON.parse(original.json) as { category?: unknown }).category === "FS";
  return featureTypesOf(original.json).some((code) => code.startsWith("FS:"));
}

/** The fighting style in the other list a style `ref` becomes, `undefined` for any other row. */
function styleCounterpart(
  db: ReturnType<typeof openContentDb>,
  ref: CounterpartQuery,
  original: Row | undefined,
  edition: Edition,
): Found | undefined {
  if (ref.type !== "feat" && ref.type !== "optionalFeature") return undefined;
  if (!isStyle(ref.type, original)) return undefined;
  const as = ref.type === "feat" ? "optionalFeature" : "feat";
  const style = best(original, db.prepare<string[], Row>(STYLE_SQL[as]).all(ref.name, edition));
  if (!style) return undefined;
  return as === "feat"
    ? { ...plain(style), as }
    : { ...plain(style), as, featureTypes: featureTypesOf(style.json) };
}

/** Each reference's counterpart under `edition`, in order, `undefined` where it prints none. */
export function findCounterparts(
  dataDir: string,
  edition: Edition,
  refs: readonly CounterpartQuery[],
): (Found | undefined)[] {
  if (refs.length === 0) return [];
  const db = openContentDb(dataDir);
  try {
    return refs.map((ref) => {
      const parented = PARENTS[ref.type] !== undefined;
      if (parented && ref.parent === undefined) return undefined;
      const params = parented ? [ref.parent ?? "", ref.name, edition] : [ref.name, edition];
      const candidates = db.prepare<string[], Row>(candidatesSql(ref.type)).all(...params);
      const original = db.prepare<string[], Row>(originalSql(ref.type)).get(ref.name, ref.source);
      const same = best(original, candidates);
      return same ? plain(same) : styleCounterpart(db, ref, original, edition);
    });
  } finally {
    db.close();
  }
}
