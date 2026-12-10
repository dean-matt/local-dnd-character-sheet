import type { CharacterFeatures } from "@dnd/catalog";
import type { CharacterDerived, CharacterState } from "@dnd/character";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterRecord, derivedRecord, stateRecord } from "../../../test/records.ts";
import { renderWithClient } from "../../../test/renderWithClient.tsx";
import { FeaturesSection } from "./FeaturesSection.tsx";

const BLADESONG_USES = "feature|Wizard|PHB|Bladesinging|TCE|2|TCE|Bladesong";

const FEATURES: CharacterFeatures = {
  groups: [
    {
      origin: "subclass",
      name: "Bladesinging",
      features: [
        {
          resolved: true,
          name: "Bladesong",
          source: "TCE",
          level: 2,
          entries: [],
          uses: { key: BLADESONG_USES, count: 2, reset: "long" },
        },
        { resolved: true, name: "Training in War and Song", source: "TCE", level: 2, entries: [] },
      ],
    },
    {
      origin: "class",
      name: "Monk",
      features: [{ resolved: true, name: "Empty Body", source: "PHB", level: 18, entries: [] }],
    },
  ],
};

/** The section over a stand-in API that keeps each state write and answers later reads with it. */
function renderFeatures(
  state: Partial<CharacterState> = {},
  bladesongBlockedBy: string | null = null,
  featureRestores: CharacterDerived["featureRestores"] = [],
) {
  let stored = { ...stateRecord(), state: { ...stateRecord().state, ...state } };
  const writes: CharacterState[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/characters/1/features") return new Response(JSON.stringify(FEATURES));
      if (url !== "/api/characters/1/state") return new Response("{}", { status: 404 });
      if (init?.method === "PUT") {
        const written = JSON.parse(String(init.body));
        writes.push(written);
        stored = { ...stored, state: written };
      }
      return new Response(JSON.stringify(stored));
    }),
  );
  const derived = {
    ...derivedRecord(),
    featureRestores,
    startableFeatures: [
      {
        name: "Bladesong",
        source: "TCE",
        endsOn: ["incapacitated" as const, "shield" as const],
        rounds: 10,
        blockedBy: bladesongBlockedBy,
      },
      { name: "Empty Body", source: "PHB", endsOn: [], blockedBy: null },
    ],
  };
  renderWithClient(<FeaturesSection character={characterRecord("1", "Vex")} derived={derived} />);
  return { writes };
}

const row = (name: string) => screen.getByText(name).closest("li") as HTMLElement;

afterEach(() => vi.unstubAllGlobals());

describe("FeatureEffect", () => {
  it("shows the rounds an effect has left, singular at one, and none where it began outside an encounter", async () => {
    renderFeatures({
      encounter: { round: 4, initiative: null },
      activeEffects: [{ name: "Bladesong", round: 1 }],
    });
    const left = await screen.findByText("7 rd");
    expect(left).toHaveAttribute("title", "7 rounds left");
    cleanup();

    renderFeatures({
      encounter: { round: 10, initiative: null },
      activeEffects: [{ name: "Bladesong", round: 1 }],
    });
    expect(await screen.findByText("1 rd")).toHaveAttribute("title", "1 round left");
    cleanup();

    renderFeatures({
      encounter: { round: 4, initiative: null },
      activeEffects: [{ name: "Bladesong" }],
    });
    await screen.findByRole("button", { name: "End Bladesong" });
    expect(screen.queryByText(/ rd$/)).toBeNull();
  });

  it("starts an effect in one write that spends a use, and ends it in one that restores none", async () => {
    const { writes } = renderFeatures();

    const start = await screen.findByRole("button", { name: "Start Bladesong" });
    fireEvent.click(start);
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.activeEffects).toEqual([{ name: "Bladesong" }]);
    expect(writes[0]?.featureUses).toEqual([{ key: BLADESONG_USES, expended: 1 }]);
    expect(await screen.findByText("Bladesong started.")).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: "End Bladesong" }));
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1]?.activeEffects).toEqual([]);
    expect(writes[1]?.featureUses).toEqual([{ key: BLADESONG_USES, expended: 1 }]);
  });

  it("gives the temporary hit points a use gives when it starts, and offers no spend that gives them alone", async () => {
    const { writes } = renderFeatures({}, null, [
      {
        feature: { name: "Bladesong", source: "TCE" },
        kind: "tempHp",
        dice: null,
        bonus: 7,
        others: false,
      },
    ]);

    fireEvent.click(await screen.findByRole("button", { name: "Start Bladesong" }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.activeEffects).toEqual([{ name: "Bladesong" }]);
    expect(writes[0]?.featureUses).toEqual([{ key: BLADESONG_USES, expended: 1 }]);
    expect(writes[0]?.hitPoints.temporary).toBe(7);
    expect(
      within(row("Bladesong")).queryByRole("button", { name: "Spend a use of Bladesong" }),
    ).toBeNull();
    expect(
      within(row("Bladesong")).getByRole("button", { name: "Restore a use of Bladesong" }),
    ).toBeInTheDocument();
  });

  it("gives a heal when it starts and offers no spend that gives it again", async () => {
    const heal = {
      feature: { name: "Bladesong", source: "TCE" },
      kind: "heal" as const,
      dice: null,
      bonus: 3,
      others: false,
    };
    const { writes } = renderFeatures(
      { hitPoints: { ...stateRecord().state.hitPoints, current: 1 } },
      null,
      [heal],
    );
    fireEvent.click(await screen.findByRole("button", { name: "Start Bladesong" }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.hitPoints.current).toBeGreaterThan(1);
    expect(
      within(row("Bladesong")).queryByRole("button", { name: "Spend a use of Bladesong" }),
    ).toBeNull();
  });

  it("refuses a start with no use left, and leaves the start to a Use where the row offers one", async () => {
    const { writes } = renderFeatures({ featureUses: [{ key: BLADESONG_USES, expended: 2 }] });

    const start = await screen.findByRole("button", { name: "Start Bladesong" });
    expect(start).toHaveAttribute("aria-disabled", "true");
    expect(start).toHaveAttribute("title", "No use left.");
    fireEvent.click(start);

    fireEvent.click(within(row("Empty Body")).getByRole("button", { name: "Use Empty Body" }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.activeEffects).toEqual([{ name: "Empty Body" }]);
  });

  it("refuses a start in armor that ends the effect", async () => {
    renderFeatures({}, "A shield is equipped.");

    const start = await screen.findByRole("button", { name: "Start Bladesong" });
    expect(start).toHaveAttribute("aria-disabled", "true");
    expect(start).toHaveAttribute("title", "A shield is equipped.");
  });

  it("offers no start on a feature with no effect to run", async () => {
    renderFeatures();

    await screen.findByRole("button", { name: "Start Bladesong" });
    expect(
      within(row("Training in War and Song")).queryByRole("button", { name: /^Start/ }),
    ).toBeNull();
  });
});

describe("FeatureEffect on a race's and its subrace's traits of one name", () => {
  const RACE = "trait|homebrew|r|Keen Senses";
  const SUBRACE = "trait|homebrew|r|1|Keen Senses";

  function renderTwins(activeEffects: CharacterState["activeEffects"]) {
    let stored = { ...stateRecord(), state: { ...stateRecord().state, activeEffects } };
    const writes: CharacterState[] = [];
    const keen = (usesKey: string) => ({
      resolved: true as const,
      name: "Keen Senses",
      source: "HB",
      entries: [],
      usesKey,
    });
    const features: CharacterFeatures = {
      groups: [{ origin: "race", name: "Harrier (Alert)", features: [keen(RACE), keen(SUBRACE)] }],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/characters/1/features") return new Response(JSON.stringify(features));
        if (url !== "/api/characters/1/state") return new Response("{}", { status: 404 });
        if (init?.method === "PUT") {
          const written = JSON.parse(String(init.body));
          writes.push(written);
          stored = { ...stored, state: written };
        }
        return new Response(JSON.stringify(stored));
      }),
    );
    const startable = (key: string) => ({
      name: "Keen Senses",
      source: "HB",
      key,
      endsOn: [],
      blockedBy: null,
    });
    const derived = {
      ...derivedRecord(),
      startableFeatures: [startable(RACE), startable(SUBRACE)],
    };
    renderWithClient(<FeaturesSection character={characterRecord("1", "Vex")} derived={derived} />);
    return { writes };
  }

  const toggle = /^(Start|End) Keen Senses$/;
  const controls = async () =>
    (await screen.findAllByRole("button", { name: toggle })).map((button) =>
      button.getAttribute("aria-label"),
    );

  it("starts one trait's effect under its own key, leaving the other's off", async () => {
    const { writes } = renderTwins([]);
    expect(await controls()).toEqual(["Start Keen Senses", "Start Keen Senses"]);

    fireEvent.click(screen.getAllByRole("button", { name: "Start Keen Senses" })[1] as HTMLElement);
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.activeEffects).toEqual([{ name: "Keen Senses", key: SUBRACE }]);
    await waitFor(async () =>
      expect(await controls()).toEqual(["Start Keen Senses", "End Keen Senses"]),
    );
  });

  it("shows an effect saved by name alone on both, and ending one ends it", async () => {
    const { writes } = renderTwins([{ name: "Keen Senses" }]);
    expect(await controls()).toEqual(["End Keen Senses", "End Keen Senses"]);

    fireEvent.click(screen.getAllByRole("button", { name: "End Keen Senses" })[0] as HTMLElement);
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.activeEffects).toEqual([]);
  });
});
