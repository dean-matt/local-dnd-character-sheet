import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { getRolling } from "./lib/rolling.ts";
import { RollingToggle } from "./RollingToggle.tsx";

describe("RollingToggle", () => {
  it("marks on pressed by default", () => {
    render(<RollingToggle />);

    expect(screen.getByRole("group", { name: "Rolling" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "On" })).toHaveAttribute("aria-pressed", "true");
  });

  it("turns rolling off and on again, and keeps the choice in this browser", () => {
    render(<RollingToggle />);

    fireEvent.click(screen.getByRole("button", { name: "Off" }));
    expect(screen.getByRole("button", { name: "Off" })).toHaveAttribute("aria-pressed", "true");
    expect(getRolling()).toBe(false);
    expect(localStorage.getItem("rolling")).toBe("off");

    fireEvent.click(screen.getByRole("button", { name: "On" }));
    expect(getRolling()).toBe(true);
    expect(localStorage.getItem("rolling")).toBeNull();
  });
});
