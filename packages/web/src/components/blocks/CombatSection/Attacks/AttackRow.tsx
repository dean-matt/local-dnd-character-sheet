import { Info, SlidersHorizontal } from "lucide-react";
import { type ReactNode, useCallback, useContext, useId, useMemo, useState } from "react";
import { Popover } from "../../../Popover.tsx";
import { RollOptionsSlot } from "../../../rollOptionsContext.ts";
import { AttacksLocked } from "./attacksLocked.ts";

const CELL = "px-0.5 py-1.5 text-left align-top";
const SECTION = "font-semibold text-[10px] text-muted uppercase tracking-[0.06em]";

/**
 * One attack on the card: its name and notes, the button that rolls to hit, the one that rolls
 * damage, the breakdown behind the row's numbers, and a Roll options button that opens a panel
 * under the row. The panel's attack section takes the options the attack roll offers, through
 * {@link RollOptionsSlot}, then `attackOptions`; its damage section takes `damageOptions`. The
 * row counts the options on, `taken` of them held by the caller.
 * `heading` stands in for `name` in the name cell, where the name is more than text. It truncates
 * itself, since a truncating wrapper's `nowrap` would reach a modal it opens.
 */
export function AttackRow({
  name,
  heading,
  notes,
  rollAttack,
  rollDamage,
  afterDamage,
  breakdown,
  options,
  attackOptions,
  damageOptions,
  taken = 0,
}: {
  name: string;
  heading?: ReactNode;
  notes?: ReactNode;
  /** The to-hit button, or the number or save it shows where nothing rolls. */
  rollAttack: ReactNode;
  rollDamage: ReactNode;
  afterDamage?: ReactNode;
  breakdown?: ReactNode;
  /** Whether the row offers a roll option, which its attack roll does by its mode. */
  options: boolean;
  attackOptions?: ReactNode;
  damageOptions?: ReactNode;
  taken?: number;
}) {
  const locked = useContext(AttacksLocked);
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const count = useCallback(
    (id: string, on: number) => setCounts((now) => (now[id] === on ? now : { ...now, [id]: on })),
    [],
  );
  const provided = useMemo(() => ({ attack: open ? slot : null, count }), [open, slot, count]);
  const on = Object.values(counts).reduce((sum, each) => sum + each, taken);
  // A disabled fieldset disables every control inside it, however deep.
  const lock = (cell: ReactNode) =>
    locked ? (
      <fieldset disabled className="contents">
        {cell}
      </fieldset>
    ) : (
      cell
    );
  return (
    <RollOptionsSlot.Provider value={provided}>
      <tbody className={`border-border border-t ${locked ? "opacity-50" : ""}`}>
        <tr>
          <th scope="row" className={`${CELL} font-normal`}>
            {heading ? (
              <div className="flex min-h-7 items-center">{heading}</div>
            ) : (
              <div className="flex min-h-7 items-center">
                <span className="truncate">{name}</span>
              </div>
            )}
            {on > 0 && (
              <p className="text-accent-text text-label">
                {on} {on === 1 ? "option" : "options"} on
              </p>
            )}
            {lock(notes)}
          </th>
          <td className={CELL}>
            <span className="flex min-h-7 flex-wrap items-center gap-1">{lock(rollAttack)}</span>
          </td>
          <td className={CELL}>
            <span className="flex min-h-7 flex-wrap items-center gap-1">
              {lock(rollDamage)}
              {afterDamage}
            </span>
          </td>
          <td className={`${CELL} px-0`}>
            <span className="flex min-h-7 items-center justify-end gap-1">
              {breakdown && (
                <Popover
                  trigger={<Info size={14} aria-hidden="true" className="block text-muted" />}
                  triggerLabel={`${name} breakdown`}
                  label={`${name} breakdown`}
                >
                  {breakdown}
                </Popover>
              )}
              {options &&
                lock(
                  <button
                    type="button"
                    aria-label={`${name} roll options`}
                    aria-expanded={open}
                    aria-controls={open ? panelId : undefined}
                    onClick={() => setOpen(!open)}
                    className={`flex size-7 cursor-pointer items-center justify-center rounded-control border ${open || on > 0 ? "border-accent text-accent-text" : "border-border text-muted"} ${open ? "bg-accent-tint" : "bg-surface"}`}
                  >
                    <SlidersHorizontal size={14} aria-hidden="true" />
                  </button>,
                )}
            </span>
          </td>
        </tr>
        {open && (
          <tr id={panelId}>
            <td colSpan={4} className="px-0.5 pb-2">
              {lock(
                <div className="grid grid-cols-2 gap-3 rounded-control bg-subtle p-2.5">
                  <section
                    aria-label={`${name} attack roll options`}
                    className="flex flex-col items-start gap-1.5"
                  >
                    <h4 className={SECTION}>Attack roll</h4>
                    <div ref={setSlot} />
                    {attackOptions}
                  </section>
                  <section
                    aria-label={`${name} damage options`}
                    className="flex flex-col items-start gap-1.5"
                  >
                    <h4 className={SECTION}>Damage</h4>
                    {damageOptions ?? (
                      <p className="text-label text-muted">Nothing adds to this damage.</p>
                    )}
                  </section>
                </div>,
              )}
            </td>
          </tr>
        )}
      </tbody>
    </RollOptionsSlot.Provider>
  );
}
