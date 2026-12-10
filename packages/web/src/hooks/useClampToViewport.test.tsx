import { render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useClampToViewport } from "./useClampToViewport.ts";

function Floating() {
  const ref = useRef<HTMLSpanElement>(null);
  useClampToViewport(ref, true);
  return (
    <span data-testid="anchor">
      <span ref={ref} data-testid="floating" />
    </span>
  );
}

function place(anchorTop: number, anchorBottom: number, height: number) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(800);
  vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(1200);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(height);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.parentElement;
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    DOMRect.fromRect({ x: 100, y: anchorTop, width: 50, height: anchorBottom - anchorTop }),
  );
  return render(<Floating />).getByTestId("floating");
}

describe("useClampToViewport", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("opens above an anchor near the foot of the viewport", () => {
    const floating = place(700, 728, 300);
    expect(floating.style.bottom).toBe("100%");
    expect(floating.style.top).toBe("auto");
  });

  it("stays below where it fits there", () => {
    const floating = place(100, 128, 300);
    expect(floating.style.bottom).toBe("");
  });

  it("stays below where the room above is smaller still", () => {
    const floating = place(60, 88, 760);
    expect(floating.style.bottom).toBe("");
  });
});
