import { type RefObject, useLayoutEffect } from "react";

const EDGE_GAP_PX = 8;
const PLACED = ["left", "right", "maxWidth", "top", "bottom", "marginTop", "marginBottom"] as const;

function fitWidth(element: HTMLElement, align: "start" | "end") {
  const viewport = document.documentElement.clientWidth;
  const room = viewport - 2 * EDGE_GAP_PX;
  element.style.maxWidth = "";
  if (element.offsetWidth > room) element.style.maxWidth = `${room}px`;
  if (align === "end") {
    const end = element.offsetParent?.getBoundingClientRect().right ?? viewport;
    const overflow = EDGE_GAP_PX + element.offsetWidth - end;
    const shift = Math.max(0, Math.min(overflow, viewport - EDGE_GAP_PX - end));
    element.style.right = shift > 0 ? `${-shift}px` : "";
    return;
  }
  const start = element.offsetParent?.getBoundingClientRect().left ?? 0;
  const overflow = start + element.offsetWidth - (viewport - EDGE_GAP_PX);
  const shift = Math.max(0, Math.min(overflow, start - EDGE_GAP_PX));
  element.style.left = shift > 0 ? `${-shift}px` : "";
}

function opensAbove(element: HTMLElement) {
  const anchor = element.offsetParent?.getBoundingClientRect();
  const below = document.documentElement.clientHeight - (anchor?.bottom ?? 0);
  const above = anchor?.top ?? 0;
  return element.offsetHeight + EDGE_GAP_PX > below && above > below;
}

function placeVertically(element: HTMLElement, flip: boolean) {
  element.style.top = flip ? "auto" : "";
  element.style.bottom = flip ? "100%" : "";
  element.style.marginTop = flip ? "0" : "";
  element.style.marginBottom = flip ? "0.25rem" : "";
}

/**
 * While `active`, narrows `ref`'s absolutely positioned element to fit the viewport and shifts it
 * left by as much as it would run past the right edge, never so far that its left edge passes the
 * left one. With `align` at `end`, the element's right edge sits on its anchor's and it shifts
 * right instead, by as much as it would run past the left edge. Measured against `clientWidth`,
 * which leaves out a scrollbar. Where it would run past the bottom edge and its anchor has more
 * room above, it opens above instead, so hovering near the foot of the page never makes the page
 * taller. Re-measured whenever the element or the viewport resizes, so content that loads after
 * opening still lands inside. With `holdSide`, the side it opened on holds until it closes, so
 * content the reader expands grows away from the trigger instead of jumping across it. jsdom has
 * no ResizeObserver and lays nothing out, so there the element keeps its stylesheet placement.
 */
export function useClampToViewport(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  align: "start" | "end" = "start",
  holdSide = false,
) {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!active || !element || typeof ResizeObserver !== "function") return;
    let above: boolean | undefined;
    function place() {
      if (!element) return;
      fitWidth(element, align);
      if (!holdSide || above === undefined) above = opensAbove(element);
      placeVertically(element, above);
    }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    observer.observe(document.documentElement);
    return () => {
      observer.disconnect();
      for (const property of PLACED) element.style[property] = "";
    };
  }, [ref, active, align, holdSide]);
}
