/**
 * The one component behind every inline explanation on the sheet: the breakdown
 * behind a derived value, and the catalog reference popover built on top of
 * it. Both need the same interaction — reachable by pointer,
 * keyboard and touch, dismissible without losing the reader's place — so it
 * lives here rather than in either consumer.
 *
 * Content stays in the DOM right after the trigger rather than portalled, so Tab
 * order runs trigger then content with no focus trap to build or break. On the
 * page it sits absolutely beside the trigger, beneath the pinned chrome and the
 * search panel, shifts left where it would run past the viewport, and opens above
 * its trigger where the room below is too short. Inside a modal it draws in the top layer instead, anchored to the
 * trigger by CSS anchor positioning, so the modal's scrolling body cannot clip it.
 * Nesting stops one level down: a term inside a breakdown may open its own
 * explanation, but a trigger inside *that* renders as plain text. Stacking a third
 * floating layer has no good place to return focus to on close, and nothing here
 * needs more than one level to explain a term.
 */
import { Info } from "lucide-react";
import {
  createContext,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useClampToViewport } from "../hooks/useClampToViewport.ts";
import { useTopLayer } from "../hooks/useTopLayer.ts";
import { ANCHORED_CLASSES, anchoredStyle, anchorName as toAnchorName } from "../lib/anchoring.ts";
import { InModal } from "./inModalContext.ts";

const MAX_DEPTH = 1;
const HOVER_CLOSE_DELAY_MS = 150;

const DepthContext = createContext(0);

const PLACEMENT = {
  start: { page: "left-0", area: "bottom span-right" },
  end: { page: "right-0", area: "bottom span-left" },
} as const;

export interface PopoverProps {
  /** The inline text or value that opens the explanation. */
  trigger: ReactNode;
  /** The opened content's accessible name. */
  label: string;
  /** Names the trigger where its content alone (a bare number) says too little. */
  triggerLabel?: string;
  /** For content that sets its own width and padding, such as a breakdown in columns. */
  wide?: boolean;
  /** A number that opens its breakdown: an info icon after it marks the trigger, not a dotted underline. */
  breakdown?: boolean;
  /** Which edge of the trigger the content lines up with: `end` for a trigger at the end of a row. */
  align?: "start" | "end";
  /** Off for content with controls the reader works in, so only a click opens it. */
  hover?: boolean;
  /** Keeps the side it opened on while open, for content the reader expands in place. */
  holdSide?: boolean;
  /** A pointer tooltip on the trigger, for one whose breakdown holds more than its terms. */
  title?: string;
  /** For a caller that hands focus back to the trigger, such as after a modal it opened. */
  triggerRef?: RefObject<HTMLButtonElement | null>;
  /** The content, or a function of whether a click pinned it open and a `close` that unpins it. */
  children: ReactNode | ((pinned: { pinned: boolean; close: () => void }) => ReactNode);
}

export function Popover({
  trigger,
  label,
  triggerLabel,
  wide = false,
  breakdown = false,
  align = "start",
  hover = true,
  holdSide = false,
  title,
  triggerRef,
  children,
}: PopoverProps) {
  const depth = useContext(DepthContext);
  const inModal = useContext(InModal) !== null;
  // Hover and focus drive one flag, a click or tap the other, because a real
  // pointer always fires `mouseenter` before `click` — including the tap that
  // opens it on a touchscreen. A shared flag toggled on click would read as
  // already open and instantly close what the same tap had just opened, so a
  // click that finds the popover open only through hover or focus pins it
  // instead of closing it; a click that finds it already pinned is the
  // deliberate second activation, and closes it outright even if the pointer
  // is still hovering.
  const [transientOpen, setTransientOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = transientOpen || pinned;
  const id = useId();
  const contentId = `${id}-content`;
  const anchorName = toAnchorName(id);
  const contentRef = useRef<HTMLSpanElement>(null);
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const ownTriggerRef = useRef<HTMLButtonElement>(null);
  const triggerButton = triggerRef ?? ownTriggerRef;
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Set just before `close()` refocuses the trigger, so the resulting `focus`
  // event does not reopen the popover through `onFocus` below.
  const returningFocus = useRef(false);

  useEffect(() => () => clearTimeout(hoverTimer.current), []);

  useTopLayer(contentRef, inModal && open);
  useClampToViewport(contentRef, !inModal && open, align, holdSide);

  // A pointer down anywhere outside the trigger and its content closes it —
  // the only way a mouse user dismisses one opened by hover, since it never
  // held focus to begin with.
  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: PointerEvent) {
      if (!wrapperRef.current?.contains(event.target as Node)) {
        clearTimeout(hoverTimer.current);
        setTransientOpen(false);
        setPinned(false);
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  if (depth > MAX_DEPTH) return <>{trigger}</>;

  function show() {
    clearTimeout(hoverTimer.current);
    setTransientOpen(true);
  }

  // Delayed rather than immediate, so a pointer crossing the gap between the
  // trigger and the content it opened does not close it mid-crossing. Focus inside
  // the content holds it open, so a pointer drifting off a field mid-edit cannot
  // unmount it and commit the half-typed text; `handleBlur` closes it instead.
  function scheduleHide() {
    if (contentRef.current?.contains(document.activeElement)) return;
    hoverTimer.current = setTimeout(() => setTransientOpen(false), HOVER_CLOSE_DELAY_MS);
  }

  function hideNow() {
    clearTimeout(hoverTimer.current);
    setTransientOpen(false);
    setPinned(false);
  }

  function close() {
    hideNow();
    returningFocus.current = true;
    triggerButton.current?.focus({ preventScroll: true });
  }

  function handleTriggerFocus() {
    if (!hover) return;
    if (returningFocus.current) {
      returningFocus.current = false;
      return;
    }
    show();
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      close();
    }
  }

  function handleBlur(event: FocusEvent) {
    const next = event.relatedTarget as Node | null;
    if (!next || !wrapperRef.current?.contains(next)) hideNow();
  }

  function handleActivate() {
    if (pinned) hideNow();
    else setPinned(true);
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: an anchor for the real controls inside it, not a widget itself.
    <span
      ref={wrapperRef}
      className="relative inline-block"
      {...(hover && { onMouseEnter: show, onMouseLeave: scheduleHide })}
      onKeyDown={handleKeyDown}
      onBlur={handleBlur}
    >
      <button
        type="button"
        ref={triggerButton}
        aria-label={triggerLabel}
        title={title}
        aria-expanded={open}
        aria-controls={open ? contentId : undefined}
        onFocus={handleTriggerFocus}
        onClick={handleActivate}
        style={{ anchorName }}
        className={
          breakdown
            ? "group inline-flex items-center gap-1"
            : "underline decoration-dotted underline-offset-2 print:no-underline"
        }
      >
        {trigger}
        {breakdown && (
          <Info
            aria-hidden="true"
            size={14}
            className="shrink-0 text-muted group-hover:text-ink group-focus-visible:text-ink print:hidden"
          />
        )}
      </button>
      {open && (
        // biome-ignore lint/a11y/useSemanticElements: <fieldset> groups form controls; this groups prose and links.
        <span
          ref={contentRef}
          id={contentId}
          role="group"
          aria-label={label}
          style={inModal ? anchoredStyle(anchorName, PLACEMENT[align].area) : undefined}
          className={`${inModal ? ANCHORED_CLASSES : `absolute top-full ${PLACEMENT[align].page} z-10`} mt-1 w-max ${wide ? "overflow-hidden" : "max-w-xs p-2"} rounded-card border border-border bg-surface font-normal text-ink text-row shadow-popover`}
        >
          <DepthContext.Provider value={depth + 1}>
            {typeof children === "function" ? children({ pinned, close }) : children}
          </DepthContext.Provider>
        </span>
      )}
    </span>
  );
}
