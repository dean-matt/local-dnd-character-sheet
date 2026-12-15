import { type Derived, derivedValue, netRollEffect, type RollEffectEntry } from "@dnd/character";
import { Fragment, type ReactNode, useContext } from "react";
import {
  BREAKDOWN_WIDTH,
  COLUMN,
  COLUMNS,
  HEADER,
  OVERRIDE_FOOTER,
  TITLE,
} from "../../lib/breakdownStyles.ts";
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

/**
 * What a breakdown popover opens: a column per derived number, with any `lead` column after the first
 * `leadAt` of them, each headed
 * by its title and its figure, then a Roll mode column when advantage or disadvantage applies,
 * headed by the net chip with each source beneath. An overridden number names its computed one in
 * place of the terms. Where the page saves overrides, a footer across the bottom holds a field for
 * each column that has an `overrideKey`. Open the popover with `wide`.
 */
export function RollBreakdown({
  lead,
  leadAt = 0,
  columns,
  effects,
}: {
  /** A column among the derived ones, for what has no terms to override, such as damage dice. */
  lead?: ReactNode;
  /** How many of `columns` come before `lead`. */
  leadAt?: number;
  columns: readonly BreakdownColumn[];
  effects: readonly RollEffectEntry[];
}) {
  const net = netRollEffect(effects);
  const canOverride = useContext(SaveOverride) !== null;
  const overridable = columns.filter(
    (column): column is BreakdownColumn & { overrideKey: string } =>
      column.overrideKey !== undefined,
  );
  const count = (lead ? 1 : 0) + columns.length + (net ? 1 : 0);
  return (
    <div className={`flex flex-col ${BREAKDOWN_WIDTH[count]}`}>
      <div className={COLUMNS}>
        {columns.map(({ title, value, format, children }, index) => (
          <Fragment key={title}>
            {index === leadAt && lead}
            <section className={COLUMN}>
              <h4 className={HEADER}>
                <span className={TITLE}>{title}</span>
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
          </Fragment>
        ))}
        {leadAt >= columns.length && lead}
        {net && (
          <section className={COLUMN}>
            <h4 className={HEADER}>
              <span className={TITLE}>Roll mode</span>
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
        <div className={OVERRIDE_FOOTER}>
          {overridable.map(({ title, name, value, overrideKey, schema }) => (
            <OverrideField
              key={title}
              name={name}
              label={count - (net ? 1 : 0) > 1 ? `${title} override` : "Override"}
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
