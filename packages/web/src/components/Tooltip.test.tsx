import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Tooltip } from "./Tooltip.tsx";

afterEach(cleanup);

function renderTip() {
  render(
    <>
      <Tooltip tip="Why it is locked.">
        {(describedBy) => (
          <button type="button" aria-describedby={describedBy}>
            Part
          </button>
        )}
      </Tooltip>
      <button type="button">Elsewhere</button>
    </>,
  );
  const part = screen.getByRole("button", { name: "Part" });
  return { part, tip: screen.getByRole("tooltip", { hidden: true }) };
}

describe("Tooltip", () => {
  it("describes its controls with the tip, hidden until shown", () => {
    const { part, tip } = renderTip();
    expect(part).toHaveAccessibleDescription("Why it is locked.");
    expect(tip).not.toBeVisible();
  });

  it("stays dismissed by Escape while hovered, until the next hover", () => {
    const { part, tip } = renderTip();
    fireEvent.mouseEnter(part);
    expect(tip).toBeVisible();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(tip).not.toBeVisible();
    fireEvent.mouseLeave(part);
    fireEvent.mouseEnter(part);
    expect(tip).toBeVisible();
  });

  it("pins on a tap that also hovers and focuses, and unpins on the second tap", () => {
    const { part, tip } = renderTip();
    fireEvent.mouseEnter(part);
    fireEvent.focus(part);
    fireEvent.click(part);
    expect(tip).toBeVisible();
    fireEvent.click(part);
    expect(tip).not.toBeVisible();
  });

  it("closes a pinned tip when focus leaves its controls", () => {
    const { part, tip } = renderTip();
    fireEvent.focus(part);
    fireEvent.click(part);
    fireEvent.blur(part, { relatedTarget: screen.getByRole("button", { name: "Elsewhere" }) });
    expect(tip).not.toBeVisible();
  });

  it("closes a pinned tip on a press elsewhere", () => {
    const { part, tip } = renderTip();
    fireEvent.click(part);
    expect(tip).toBeVisible();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Elsewhere" }));
    expect(tip).not.toBeVisible();
  });

  it("renders its controls alone without a tip", () => {
    render(
      <Tooltip tip={undefined}>
        {(describedBy) => (
          <button type="button" aria-describedby={describedBy}>
            Part
          </button>
        )}
      </Tooltip>,
    );
    expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
    expect(screen.getByRole("button", { name: "Part" })).not.toHaveAttribute("aria-describedby");
  });
});
