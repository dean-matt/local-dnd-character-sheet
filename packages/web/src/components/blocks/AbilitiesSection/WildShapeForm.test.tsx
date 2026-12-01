import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterStateKey } from "../../../hooks/characterKeys.ts";
import { derivedRecord, stateRecord } from "../../../test/records.ts";
import { stubFetchByUrl } from "../../../test/stubFetch.ts";
import { WildShapeForm } from "./WildShapeForm.tsx";

// Every field but the prose is upstream's own, at the pinned tag.
const GIANT_BADGER = {
  type: "monster",
  name: "Giant Badger",
  source: "MM",
  edition: "classic",
  json: {
    name: "Giant Badger",
    source: "MM",
    type: "beast",
    ac: [10],
    hp: { average: 13, formula: "2d8 + 4" },
    speed: { walk: 30, burrow: 10 },
    str: 13,
    dex: 10,
    con: 15,
    int: 2,
    wis: 12,
    cha: 5,
    senses: ["darkvision 30 ft."],
    passive: 11,
    cr: "1/4",
    action: [{ name: "Bite", entries: ["{@atk mw} {@hit 3} to hit."] }],
  },
};

function renderForm(form: { name: string; source: string } | null) {
  const fetchMock = stubFetchByUrl({
    "/api/characters/1/state": {
      ...stateRecord(),
      state: { ...stateRecord().state, wildShape: form },
    },
    "/api/catalog/monster/Giant%20Badger/MM": GIANT_BADGER,
  });
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <WildShapeForm characterId="1" derived={derivedRecord()} />
    </QueryClientProvider>,
  );
  return { client, fetchMock };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WildShapeForm", () => {
  it("shows the beast's physical scores, armor class, hit points, speed, senses and attacks beside the druid's mental scores", async () => {
    renderForm({ name: "Giant Badger", source: "MM" });

    const card = within(await screen.findByRole("region", { name: "Wild Shape: Giant Badger" }));
    const scores = await card.findAllByRole("cell");
    expect(scores.map((cell) => cell.textContent)).toEqual([
      "13 (+1)",
      "10 (+0)",
      "15 (+2)",
      "10 (+0)",
      "12 (+1)",
      "17 (+3)",
    ]);
    expect(card.getByText("Armor Class").parentElement).toHaveTextContent("Armor Class 10");
    expect(card.getByText("Hit Points").parentElement).toHaveTextContent("13 (2d8 + 4)");
    expect(card.getByText("Speed").parentElement).toHaveTextContent("30 ft., burrow 10 ft.");
    expect(card.getByText("Senses").parentElement).toHaveTextContent("darkvision 30 ft.");
    expect(card.getByText("Bite")).toBeInTheDocument();
    expect(
      card.getByText(
        "Intelligence, Wisdom and Charisma stay the druid's, as do their proficiencies and features.",
      ),
    ).toBeInTheDocument();
  });

  it("renders nothing and reads no beast while the druid keeps their own shape", async () => {
    const { client, fetchMock } = renderForm(null);

    await waitFor(() =>
      expect(client.getQueryState(characterStateKey("1"))?.status).toBe("success"),
    );
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
