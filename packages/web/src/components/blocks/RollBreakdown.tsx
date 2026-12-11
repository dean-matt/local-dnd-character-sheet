import { type Derived, derivedValue, netRollEffect, type RollEffectEntry } from "@dnd/character";
import { type ReactNode, useContext } from "react";
import { netEffectLabel } from "../../lib/rollEffectLabel.ts";
import { SaveOverride } from "../overrideContext.ts";
import { TermList } from "../TermList.tsx";
import { OverrideField } from "./OverrideField.tsx";
import { RollEffectBadge } from "./RollEffectBadge.tsx";
import { RollEffectSources } from "./RollEffectSources.tsx";

interface BreakdownColumn {
  /** The column's heading, such as "Attack bonus". */
  title: string;
  /** Names the override field for a screen reader, such as "Longsword attack bonus". */
  name: string;
  value: Derived<number>;
  format: (value: number) => string;
  overrideKey?: string;
  schema?: Parameters<typeof OverrideField>[0]["schema"];
  /** Between the terms and the column's end. */
  children?: ReactNode;
}

/** Wide enough for its columns, and no wider than the window. */
const WIDTH = [
  "",
  "w-[min(18rem,calc(100vw-2rem))]",
  "w-[min(26rem,calc(100vw-2rem))]",
  "w-[min(36rem,calc(100vw-2rem))]",
] as const;

const HEADER = "flex min-h-8 items-center justify-between gap-4";
const COLUMN = "flex flex-col gap-2 bg-surface px-3 py-2.5";

/**
 * What a roll's breakdown popover opens: a column per derived number, each headed by its title
 * and its figure, then a Roll mode column when advantage or disadvantage applies, headed by the net
 * chip with each source beneath. An overridden number names its computed one in place of the terms.
 * Where the page saves overrides, a footer across the bottom holds a field for each column that
 * has an `overrideKey`. Open the popover with `wide`.
 */
export function RollBreakdown({
  columns,
  effects,
}: {
  columns: readonly BreakdownColumn[];
  effects: readonly RollEffectEntry[];
}) {
  const net = netRollEffect(effects);
  const canOverride = useContext(SaveOverride) !== null;
  const overridable = columns.filter(
    (column): column is BreakdownColumn & { overrideKey: string } =>
      column.overrideKey !== undefined,
  );
  return (
    <div className={`flex flex-col ${WIDTH[columns.length + (net ? 1 : 0)]}`}>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-px bg-border">
        {columns.map(({ title, value, format, children }) => (
          <section key={title} className={COLUMN}>
            <h4 className={HEADER}>
              <span className="font-semibold text-label text-muted uppercase tracking-label">
                {title}
              </span>
              <span className="font-bold text-number">{format(derivedValue(value))}</span>
            </h4>
            {value.manual !== null ? (
              <p className="text-muted">
                Computed value was <s>{format(value.computed)}</s>
              </p>
            ) : (
              <TermList
                terms={(value.terms ?? []).map((term) => ({
                  label: term.label,
                  value: format(term.value),
                }))}
              />
            )}
            {children}
          </section>
        ))}
        {net && (
          <section className={COLUMN}>
            <h4 className={HEADER}>
              <span className="font-semibold text-label text-muted uppercase tracking-label">
                Roll mode
              </span>
              <span>
                <span className="sr-only">{netEffectLabel(effects)}</span>
                <RollEffectBadge mode={net.mode} conditional={net.conditional} large />
              </span>
            </h4>
            <RollEffectSources effects={effects} />
          </section>
        )}
      </div>
      {canOverride && overridable.length > 0 && (
        <div className="flex flex-col gap-1.5 border-border border-t bg-subtle px-3 py-2">
          {overridable.map(({ title, name, value, overrideKey, schema }) => (
            <OverrideField
              key={title}
              name={name}
              label={columns.length > 1 ? `${title} override` : "Override"}
              value={value}
              overrideKey={overrideKey}
              schema={schema}
            />
          ))}
        </div>
      )}
    </div>
  );
}
