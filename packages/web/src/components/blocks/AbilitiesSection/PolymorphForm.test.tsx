import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterStateKey } from "../../../hooks/characterKeys.ts";
import { stateRecord } from "../../../test/records.ts";
import { stubFetchByUrl } from "../../../test/stubFetch.ts";
import { PolymorphForm } from "./PolymorphForm.tsx";

// Every field but the prose is upstream's own, at the pinned tag.
const GIANT_APE = {
  type: "monster",
  name: "Giant Ape",
  source: "MM",
  edition: "classic",
  json: {
    name: "Giant Ape",
    source: "MM",
    size: ["H"],
    type: "beast",
    alignment: ["U"],
    ac: [12],
    hp: { average: 157, formula: "15d12 + 60" },
    speed: { walk: 40, climb: 40 },
    str: 23,
    dex: 14,
    con: 18,
    int: 7,
    wis: 12,
    cha: 7,
    skill: { athletics: "+9", perception: "+4" },
    passive: 14,
    cr: "7",
    action: [{ name: "Fist", entries: ["{@atk mw} {@hit 9} to hit."] }],
  },
};

function renderForm(polymorph: { name: string; source: string } | null) {
  const fetchMock = stubFetchByUrl({
    "/api/characters/1/state": {
      ...stateRecord(),
      state: { ...stateRecord().state, polymorph },
    },
    "/api/catalog/monster/Giant%20Ape/MM": GIANT_APE,
  });
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <PolymorphForm characterId="1" />
    </QueryClientProvider>,
  );
  return { client, fetchMock };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PolymorphForm", () => {
  it("shows the form's whole stat block, mental scores included", async () => {
    renderForm({ name: "Giant Ape", source: "MM" });

    const card = within(await screen.findByRole("region", { name: "Polymorphed into Giant Ape" }));
    const scores = await card.findAllByRole("cell");
    expect(scores.map((cell) => cell.textContent)).toEqual([
      "23 (+6)",
      "14 (+2)",
      "18 (+4)",
      "7 (-2)",
      "12 (+1)",
      "7 (-2)",
    ]);
    expect(card.getByText("Armor Class").parentElement).toHaveTextContent("Armor Class 12");
    expect(card.getByText("Hit Points").parentElement).toHaveTextContent("157 (15d12 + 60)");
    expect(card.getByText("Speed").parentElement).toHaveTextContent("40 ft., climb 40 ft.");
    expect(card.getByText("Skills").parentElement).toHaveTextContent("Athletics +9, Perception +4");
    expect(card.getByText("Senses").parentElement).toHaveTextContent("passive Perception 14");
    expect(card.getByText("Challenge").parentElement).toHaveTextContent("7");
    expect(card.getByText("Fist")).toBeInTheDocument();
  });

  it("removes the card once the form ends", async () => {
    const { client } = renderForm({ name: "Giant Ape", source: "MM" });
    await screen.findByRole("region", { name: "Polymorphed into Giant Ape" });

    client.setQueryData(characterStateKey("1"), {
      ...stateRecord(),
      state: { ...stateRecord().state, polymorph: null },
    });

    await waitFor(() => expect(screen.queryByRole("region")).not.toBeInTheDocument());
  });

  it("reads no monster while the character holds no form", async () => {
    const { client, fetchMock } = renderForm(null);

    await waitFor(() =>
      expect(client.getQueryState(characterStateKey("1"))?.status).toBe("success"),
    );
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
