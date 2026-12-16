import { type ReactNode, useEffect, useId, useRef, useState } from "react";

/**
 * Wraps controls with a short `tip` that shows below them on hover, focus or a tap, and stays in
 * the DOM as their description: `children` gets the tip's id for `aria-describedby`. A tap pins
 * it and a second tap unpins it, because a touch screen fires hover and focus before the click.
 * Escape dismisses it until the next hover or focus. The pointer can rest on it without closing it.
 * Without a `tip` it renders the controls alone.
 */
export function Tooltip({
  tip,
  className = "",
  children,
}: {
  tip: ReactNode;
  className?: string;
  children: (describedBy: string | undefined) => ReactNode;
}) {
  const id = useId();
  const wrapper = useRef<HTMLSpanElement>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const shown = !dismissed && (hovered || focused || pinned);

  useEffect(() => {
    if (!shown) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setPinned(false);
      setDismissed(true);
    };
    const onPointer = (event: PointerEvent) => {
      if (wrapper.current?.contains(event.target as Node)) return;
      setPinned(false);
      setDismissed(true);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [shown]);

  if (tip === undefined || tip === null || tip === false) return <>{children(undefined)}</>;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: an anchor for the controls inside it and the tip they share, not a widget itself.
    // biome-ignore lint/a11y/useKeyWithClickEvents: the controls inside take the keys; a click here only pins the tip.
    <span
      ref={wrapper}
      className={`relative ${className}`}
      onMouseEnter={() => {
        setHovered(true);
        setDismissed(false);
      }}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => {
        setFocused(true);
        setDismissed(false);
      }}
      onBlur={(event) => {
        if (wrapper.current?.contains(event.relatedTarget as Node | null)) return;
        setFocused(false);
        setPinned(false);
      }}
      onClick={() => {
        setDismissed(pinned);
        setPinned(!pinned);
      }}
    >
      {children(id)}
      <span id={id} role="tooltip" hidden={!shown} className="absolute top-full right-0 z-10 pt-1">
        <span className="block w-max max-w-xs rounded-card border border-border bg-surface p-2 font-normal text-ink text-row shadow-popover">
          {tip}
        </span>
      </span>
    </span>
  );
}
