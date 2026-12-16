import type { SheetItem } from "@dnd/catalog";
import { Backpack, Hand, type LucideIcon, Shield, Shirt, Sword } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { segment, segments } from "../../../../../lib/chipStyles.ts";

type ResolvedItem = Extract<SheetItem, { resolved: true }>;

function equippedIcon(item: ResolvedItem): LucideIcon {
  if (item.weapon) return Sword;
  if (item.armor) return item.armor.category === "shield" ? Shield : Shirt;
  return Hand;
}

/** Why the toggle is locked, or `undefined` while nothing locks it. */
function lockReason(form: string | null, merged: string | null, requires?: string) {
  if (merged)
    return `Gear merged into ${merged} form can't be equipped or stowed until the form ends.`;
  if (form) return `Gear can't be equipped or stowed while in ${form} form.`;
  return requires && `Requires ${requires} proficiency.`;
}

/**
 * Stowed and equipped side by side, a backpack and the item's type icon, the current one filled.
 * The `form` holding the character (which the item may have `merged` into), or the proficiency
 * the table `requires` before a stowed item equips, locks it: both parts fill gray and refuse a
 * press, keeping their state. A locked part stays focusable, its description the reason, which
 * shows beside it on hover, focus or a tap.
 */
export function EquipToggle({
  item,
  form,
  merged,
  requires,
  onChange,
  busy,
}: {
  item: ResolvedItem;
  form: string | null;
  merged: string | null;
  requires?: string;
  onChange: (equipped: boolean) => void;
  busy: boolean;
}) {
  const reason = lockReason(form, merged, requires);
  const locked = reason !== undefined;
  const reasonId = useId();
  const wrapper = useRef<HTMLSpanElement>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [tapped, setTapped] = useState(false);
  const shown = locked && (hovered || focused || tapped);

  useEffect(() => {
    if (!tapped) return;
    const close = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setTapped(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [tapped]);

  const Equipped = equippedIcon(item);
  const part = (equipped: boolean, label: string, Icon: LucideIcon) => {
    const pressed = item.equipped === equipped;
    return (
      <button
        type="button"
        aria-label={`${label}, ${item.name}`}
        aria-pressed={pressed}
        aria-disabled={locked || busy || undefined}
        aria-describedby={locked ? reasonId : undefined}
        onClick={() => {
          if (locked) setTapped(!tapped);
          else if (!pressed) onChange(equipped);
        }}
        className={segment(pressed, locked)}
      >
        <Icon aria-hidden="true" size={12} className="block" />
      </button>
    );
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: an anchor for the toggle's own buttons and the reason they share, not a widget itself.
    <span
      ref={wrapper}
      className="relative flex"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        setTapped(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        setFocused(false);
        setTapped(false);
      }}
    >
      {/* biome-ignore lint/a11y/useSemanticElements: <fieldset> groups form fields; this groups two toggle buttons. */}
      <div role="group" aria-label={`${item.name} equip`} className={segments(locked)}>
        {part(false, "Stowed", Backpack)}
        {part(true, "Equipped", Equipped)}
      </div>
      {locked && (
        <span
          id={reasonId}
          className={
            shown
              ? "pointer-events-none absolute top-full right-0 z-10 mt-1 w-max max-w-xs rounded-card border border-border bg-surface p-2 font-normal text-ink text-row shadow-popover"
              : "sr-only"
          }
        >
          {reason}
        </span>
      )}
    </span>
  );
}
