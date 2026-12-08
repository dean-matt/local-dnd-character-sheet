import type { CharacterState } from "@dnd/character";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setRolling } from "../../../../lib/rolling.ts";
import { renderVitals } from "./renderVitals.tsx";

const d20 = vi.hoisted(() => ({
  total: 10,
  extra: 0,
  notations: [] as string[],
  modes: [] as (string | undefined)[],
}));
vi.mock("@dnd/dice", async (importOriginal) => ({
  isRollable: (await importOriginal<typeof import("@dnd/dice")>()).isRollable,
  rollDice: (notation: string, options?: { mode?: string }) => {
    d20.notations.push(notation);
    d20.modes.push(options?.mode);
    return { total: d20.total + d20.extra, dice: [{ value: d20.total, kept: true }] };
  },
}));

const atZero = (successes: number, failures: number): Partial<CharacterState> => ({
  hitPoints: { current: 0, temporary: 0 },
  deathSaves: { successes, failures },
});

const card = () => within(screen.getByRole("region", { name: "Death Saves" }));
const marks = (column: "successes" | "failures") =>
  within(card().getByRole("group", { name: `Death save ${column}` }))
    .getAllByRole("button")
    .map((mark) => mark.getAttribute("aria-pressed"));
const mark = (name: string) => card().getByRole("button", { name });
const rollButton = () => card().queryByRole("button", { name: "Roll death save" });
const announced = () => card().getByRole("status");

async function roll(value: number) {
  d20.total = value;
  fireEvent.click(await screen.findByRole("button", { name: "Roll death save" }));
}

beforeEach(() => {
  d20.total = 10;
  d20.extra = 0;
  d20.notations = [];
  d20.modes = [];
});
afterEach(() => vi.unstubAllGlobals());

describe("DeathSaves", () => {
  it("shows three of each mark at 0 hit points, filled to the stored counts", async () => {
    renderVitals(atZero(2, 1));
    await screen.findByRole("spinbutton");

    expect(marks("successes")).toEqual(["true", "true", "false"]);
    expect(marks("failures")).toEqual(["true", "false", "false"]);
  });

  it("shows the marks with no status and no roll above 0 hit points", async () => {
    renderVitals({
      hitPoints: { current: 5, temporary: 0 },
      deathSaves: { successes: 1, failures: 0 },
    });
    await screen.findByRole("spinbutton");

    expect(marks("successes")).toEqual(["true", "false", "false"]);
    expect(card().queryByText(/Dying|Stable|Dead/)).not.toBeInTheDocument();
    expect(rollButton()).not.toBeInTheDocument();
  });

  it("sets a mark by hand above 0 hit points", async () => {
    const { writes } = renderVitals({ hitPoints: { current: 5, temporary: 0 } });
    await screen.findByRole("spinbutton");
    fireEvent.click(mark("Failure 1"));

    await waitFor(() => expect(announced()).toHaveTextContent("0 successes, 1 failure."));
    expect(writes[0]?.deathSaves).toEqual({ successes: 0, failures: 1 });
    expect(marks("failures")).toEqual(["true", "false", "false"]);
  });

  it.each([
    [10, atZero(1, 0), "Rolled 10: a success. 2 successes, 0 failures, dying."],
    [9, atZero(0, 0), "Rolled 9: a failure. 0 successes, 1 failure, dying."],
    [1, atZero(1, 0), "Rolled 1: a natural 1, two failures. 1 success, 2 failures, dying."],
  ])("rolls a %i, writes it and announces it", async (value, before, text) => {
    const { writes } = renderVitals(before);
    await roll(value);

    await waitFor(() => expect(announced()).toHaveTextContent(text));
    expect(writes).toHaveLength(1);
    expect(await card().findByText(`Rolled ${value}`)).toBeVisible();
  });

  it("adds a die the player names to the total the DC reads, and says so", async () => {
    const { writes } = renderVitals(atZero(0, 0));
    fireEvent.change(await screen.findByRole("textbox", { name: "Death save extra die" }), {
      target: { value: "+1d4" },
    });
    d20.extra = 3;
    await roll(8);

    await waitFor(() =>
      expect(announced()).toHaveTextContent(
        "Rolled 8 + 3 (+1d4): a success. 1 success, 0 failures, dying.",
      ),
    );
    expect(d20.notations).toEqual(["1d20+1d4"]);
    expect(writes[0]?.deathSaves).toEqual({ successes: 1, failures: 0 });
  });

  it("rolls with the advantage a feature gives death saves, and says so", async () => {
    renderVitals(atZero(0, 0), {
      rollEffects: {
        computed: [{ source: "Survivor", mode: "advantage", roll: "deathSave" }],
        manual: null,
        terms: [],
      },
    });
    await roll(12);

    await waitFor(() =>
      expect(announced()).toHaveTextContent("Rolled 12 with advantage: a success."),
    );
    expect(d20.modes).toEqual(["advantage"]);
  });

  it("rolls nothing for text that is not a die, and names it", async () => {
    const { writes } = renderVitals(atZero(0, 0));
    fireEvent.change(await screen.findByRole("textbox", { name: "Death save extra die" }), {
      target: { value: "bless" },
    });
    await roll(8);

    await waitFor(() => expect(announced()).toHaveTextContent(/"bless" is not a die/));
    expect(d20.notations).toEqual([]);
    expect(writes).toHaveLength(0);
  });

  it("names a natural 1 at two failures, where the count can rise only by one", async () => {
    const { writes } = renderVitals(atZero(0, 2));
    await roll(1);

    await waitFor(() =>
      expect(announced()).toHaveTextContent(
        "Rolled 1: a natural 1, two failures. 0 successes, 3 failures, dead.",
      ),
    );
    expect(writes[0]?.deathSaves).toEqual({ successes: 0, failures: 3 });
  });

  it("stores the third success as three, and shows the character stable", async () => {
    const { writes } = renderVitals(atZero(2, 2));
    await roll(12);

    await waitFor(() => expect(writes[0]?.deathSaves).toEqual({ successes: 3, failures: 0 }));
    await waitFor(() => expect(announced()).toHaveTextContent("3 successes, 0 failures, stable."));
    expect(card().getByText("Stable")).toBeVisible();
    expect(rollButton()).not.toBeInTheDocument();
  });

  it("brings a 20 up to 1 hit point with both counts cleared", async () => {
    const { writes } = renderVitals(atZero(1, 2));
    await roll(20);

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.hitPoints).toEqual({ current: 1, temporary: 0 });
    expect(writes[0]?.deathSaves).toEqual({ successes: 0, failures: 0 });
    await waitFor(() =>
      expect(announced()).toHaveTextContent("Rolled 20: a natural 20. Conscious at 1 hit point."),
    );
    expect(card().queryByText("Dying")).not.toBeInTheDocument();
    expect(rollButton()).not.toBeInTheDocument();
  });

  it.each([
    ["stable", atZero(3, 0)],
    ["dead", atZero(0, 3)],
  ])("offers no roll once %s", async (_, state) => {
    renderVitals(state);
    await screen.findByRole("spinbutton");
    expect(rollButton()).not.toBeInTheDocument();
  });

  it("sets an empty mark and clears a filled one by hand, one write each", async () => {
    const { writes } = renderVitals(atZero(1, 0));
    await screen.findByRole("spinbutton");

    fireEvent.click(mark("Failure 2"));
    await waitFor(() => expect(announced()).toHaveTextContent("1 success, 2 failures, dying."));
    expect(marks("failures")).toEqual(["true", "true", "false"]);

    fireEvent.click(mark("Success 1"));
    await waitFor(() => expect(marks("successes")).toEqual(["false", "false", "false"]));
    expect(writes.map((write) => write.deathSaves)).toEqual([
      { successes: 1, failures: 2 },
      { successes: 0, failures: 2 },
    ]);
  });

  it("returns a dead character to dying when a failure is cleared", async () => {
    const { writes } = renderVitals(atZero(0, 3));
    await screen.findByRole("spinbutton");
    expect(card().getByText("Dead")).toBeVisible();

    fireEvent.click(mark("Failure 3"));
    await waitFor(() => expect(writes[0]?.deathSaves).toEqual({ successes: 0, failures: 2 }));
    expect(await card().findByText("Dying")).toBeVisible();
    expect(rollButton()).toBeInTheDocument();
  });

  it("still shows a rolled stable so after a reload", async () => {
    const { writes, reload } = renderVitals(atZero(2, 0));
    await roll(12);
    await waitFor(() => expect(writes).toHaveLength(1));
    reload();

    await screen.findByRole("spinbutton");
    expect(card().getByText("Stable")).toBeVisible();
    expect(card().queryByText("Dying")).not.toBeInTheDocument();
  });

  it("still shows a death marked by hand so after a reload", async () => {
    const { writes, reload } = renderVitals(atZero(1, 2));
    await screen.findByRole("spinbutton");
    fireEvent.click(mark("Failure 3"));
    await waitFor(() => expect(writes).toHaveLength(1));
    reload();

    await screen.findByRole("spinbutton");
    expect(card().getByText("Dead")).toBeVisible();
    expect(marks("failures")).toEqual(["true", "true", "true"]);
  });

  it("clears both counts when healed from 0", async () => {
    const { writes } = renderVitals(atZero(2, 1));
    fireEvent.change(await screen.findByRole("spinbutton"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Heal" }));

    await waitFor(() => expect(writes[0]?.deathSaves).toEqual({ successes: 0, failures: 0 }));
    await waitFor(() => expect(marks("successes")).toEqual(["false", "false", "false"]));
    expect(card().queryByText("Dying")).not.toBeInTheDocument();
  });

  it("keeps the stored marks and names the error when a write fails", async () => {
    renderVitals(atZero(1, 1), { fail: true });
    await screen.findByRole("spinbutton");
    fireEvent.click(mark("Success 2"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Death saves were not changed: Disk full, write 1",
    );
    expect(marks("successes")).toEqual(["true", "false", "false"]);

    await roll(15);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("write 2"));
    expect(marks("successes")).toEqual(["true", "false", "false"]);
    expect(card().queryByText("Rolled 15")).not.toBeInTheDocument();
  });

  it("refuses a mark while another control's write is in flight", async () => {
    const { writes, release } = renderVitals(atZero(1, 0), { hold: true });
    fireEvent.change(await screen.findByRole("spinbutton"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Damage" }));
    await waitFor(() => expect(mark("Success 2")).toHaveAttribute("aria-disabled", "true"));

    fireEvent.click(mark("Success 2"));
    release();

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.deathSaves).toEqual({ successes: 1, failures: 1 });
    await waitFor(() => expect(mark("Success 2")).toHaveAttribute("aria-disabled", "false"));
    expect(writes).toHaveLength(1);
  });

  it("drops the last roll once the marks are changed by hand", async () => {
    renderVitals(atZero(0, 0));
    await roll(12);
    expect(await card().findByText("Rolled 12")).toBeVisible();

    fireEvent.click(mark("Failure 1"));
    await waitFor(() => expect(card().queryByText("Rolled 12")).not.toBeInTheDocument());
  });

  it("drops the last roll once the character leaves dying", async () => {
    renderVitals(atZero(2, 0));
    await roll(12);
    expect(await card().findByText("Stable")).toBeVisible();

    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Damage" }));

    expect(await card().findByText("Dying")).toBeVisible();
    expect(card().queryByText("Rolled 12")).not.toBeInTheDocument();
  });
});

describe("DeathSaves with rolling off", () => {
  async function enter(value: string, bonus?: string) {
    fireEvent.change(await screen.findByRole("spinbutton", { name: "Death save d20 result" }), {
      target: { value },
    });
    if (bonus) {
      fireEvent.change(screen.getByRole("spinbutton", { name: "Death save bonus" }), {
        target: { value: bonus },
      });
    }
    fireEvent.click(screen.getByRole("button", { name: "Enter death save" }));
  }

  it("takes the d20 typed in place of the roll button", async () => {
    setRolling(false);
    renderVitals(atZero(0, 0));

    await screen.findByRole("spinbutton", { name: "Death save d20 result" });
    expect(rollButton()).not.toBeInTheDocument();
  });

  it("applies a typed 1 as a natural 1 and a typed 20 as waking, as the roll would", async () => {
    setRolling(false);
    const { writes } = renderVitals(atZero(1, 0));
    await enter("1");

    await waitFor(() =>
      expect(announced()).toHaveTextContent("a natural 1, two failures. 1 success, 2 failures"),
    );
    expect(writes[0]?.deathSaves).toEqual({ successes: 1, failures: 2 });
    expect(d20.notations).toEqual([]);
  });

  it("adds the typed bonus to the d20", async () => {
    setRolling(false);
    const { writes } = renderVitals(atZero(0, 0));
    await enter("8", "2");

    await waitFor(() => expect(announced()).toHaveTextContent("a success"));
    expect(writes[0]?.deathSaves).toEqual({ successes: 1, failures: 0 });
  });

  it("writes nothing for a d20 outside 1 to 20", async () => {
    setRolling(false);
    const { writes } = renderVitals(atZero(0, 0));
    await enter("21");

    expect(writes).toHaveLength(0);
  });
});
