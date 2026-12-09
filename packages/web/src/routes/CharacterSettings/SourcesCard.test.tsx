import type { CharacterRecord } from "@dnd/character";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterKey } from "../../hooks/characterKeys.ts";
import { setDisabledSources } from "../../lib/disabledSources.ts";
import { identityRecord } from "../../test/records.ts";
import { type stubFetch, stubFetchByUrl } from "../../test/stubFetch.ts";
import { SourcesCard } from "./SourcesCard.tsx";

const withExcluded = (excludedSources?: string[]): CharacterRecord => {
  const record = identityRecord();
  return { ...record, definition: { ...record.definition, excludedSources } };
};

function renderCard(record: CharacterRecord) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  client.setQueryData(characterKey(record.id), record);
  render(
    <QueryClientProvider client={client}>
      <SourcesCard character={record} />
    </QueryClientProvider>,
  );
  return within(screen.getByRole("region", { name: "Sources" }));
}

const written = (fetchMock: ReturnType<typeof stubFetch>) => {
  const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
  return put && JSON.parse(String(put[1]?.body));
};

const sources = { "/api/search/sources": { sources: ["PHB", "XPHB", "SCAG"] } };

const shelved = {
  "/api/search/sources": { sources: ["CoS", "PHB", "SCAG", "XPHB"] },
  "/api/catalog/sources": {
    sources: [
      { source: "CoS", name: "Curse of Strahd", group: "adventure" },
      { source: "PHB", name: "Player's Handbook", group: "core" },
      { source: "SCAG", name: "Sword Coast Adventurer's Guide", group: "setting" },
      { source: "XPHB", name: "Player's Handbook (2024)", group: "core" },
    ],
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
  setDisabledSources([]);
});

describe("SourcesCard", () => {
  it("reads a character with no list as following Settings", async () => {
    stubFetchByUrl(sources);
    const card = renderCard(withExcluded());

    expect(card.getByText("Following the sources turned on in Settings.")).toBeVisible();
    expect(await card.findByRole("switch", { name: /^PHB/ })).toBeChecked();
    expect(card.queryByRole("button", { name: "Follow Settings" })).toBeNull();
  });

  it("turns a source off for the character, storing the list beside the rest", async () => {
    const fetchMock = stubFetchByUrl(sources);
    const card = renderCard(withExcluded());

    fireEvent.click(await card.findByRole("switch", { name: /^SCAG/ }));

    await waitFor(() => expect(written(fetchMock)?.excludedSources).toEqual(["SCAG"]));
  });

  it("stores nothing once the last source is back on", async () => {
    const fetchMock = stubFetchByUrl(sources);
    const card = renderCard(withExcluded(["SCAG"]));

    fireEvent.click(await card.findByRole("switch", { name: /^SCAG/ }));

    await waitFor(() => expect(written(fetchMock)).toBeDefined());
    expect(written(fetchMock)).not.toHaveProperty("excludedSources");
  });

  it("locks a source Settings turned off, so the character cannot turn it back on", async () => {
    setDisabledSources(["PHB"]);
    const fetchMock = stubFetchByUrl(sources);
    const card = renderCard(withExcluded());
    const phb = await card.findByRole("switch", { name: /^PHB/ });

    fireEvent.click(phb);

    expect(phb).not.toBeChecked();
    expect(phb).toHaveAttribute("aria-disabled", "true");
    expect(card.getByText("Off in Settings")).toBeVisible();
    expect(written(fetchMock)).toBeUndefined();
  });

  it("returns to following Settings in one step", async () => {
    const fetchMock = stubFetchByUrl(sources);
    const card = renderCard(withExcluded(["SCAG", "XPHB"]));

    fireEvent.click(card.getByRole("button", { name: "Follow Settings" }));

    await waitFor(() => expect(written(fetchMock)).toBeDefined());
    expect(written(fetchMock)).not.toHaveProperty("excludedSources");
  });

  it("narrows the card to the sources the filter matches, under their shelves", async () => {
    stubFetchByUrl(shelved);
    const card = renderCard(withExcluded());
    await card.findByRole("switch", { name: /^PHB/ });

    fireEvent.change(card.getByRole("searchbox", { name: "Filter sources" }), {
      target: { value: "player" },
    });

    expect(card.getAllByRole("switch")).toHaveLength(2);
    expect(card.getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual([
      "Core rulebooks",
    ]);
    expect(card.getByRole("status")).toHaveTextContent("2 sources match");

    fireEvent.change(card.getByRole("searchbox", { name: "Filter sources" }), {
      target: { value: "zzz" },
    });
    expect(card.queryAllByRole("switch")).toHaveLength(0);
    expect(card.getByRole("status")).toHaveTextContent("No source matches “zzz”.");
  });

  it("narrows the card to the chosen groups, together with the filter", async () => {
    stubFetchByUrl(shelved);
    const card = renderCard(withExcluded());
    await card.findByRole("switch", { name: /^PHB/ });

    fireEvent.click(card.getByRole("button", { name: "Adventures" }));
    fireEvent.click(card.getByRole("button", { name: "Settings" }));
    expect(card.getAllByRole("switch")).toHaveLength(2);

    fireEvent.change(card.getByRole("searchbox", { name: "Filter sources" }), {
      target: { value: "curse" },
    });
    expect(card.getAllByRole("switch")).toHaveLength(1);
    expect(card.getByRole("switch", { name: /^CoS/ })).toBeVisible();
  });

  it("turns a whole group off for the character, skipping a source Settings turned off", async () => {
    setDisabledSources(["PHB"]);
    const fetchMock = stubFetchByUrl(shelved);
    const card = renderCard(withExcluded(["CoS"]));
    await card.findByRole("switch", { name: /^PHB/ });

    const core = card.getByRole("region", { name: "Core rulebooks" });
    fireEvent.click(within(core).getByRole("button", { name: "Turn all off" }));

    await waitFor(() => expect(written(fetchMock)?.excludedSources).toEqual(["CoS", "XPHB"]));
  });

  it("turns everything the filter shows back on, keeping a source Settings turned off excluded", async () => {
    setDisabledSources(["PHB"]);
    const fetchMock = stubFetchByUrl(shelved);
    const card = renderCard(withExcluded(["CoS", "PHB", "XPHB"]));
    await card.findByRole("switch", { name: /^PHB/ });

    fireEvent.change(card.getByRole("searchbox", { name: "Filter sources" }), {
      target: { value: "player" },
    });
    const matched = card.getByText("2 sources match", { selector: "p[id]" })
      .parentElement as HTMLElement;
    fireEvent.click(within(matched).getByRole("button", { name: "Turn all on" }));

    await waitFor(() => expect(written(fetchMock)?.excludedSources).toEqual(["CoS", "PHB"]));
    expect(card.getByRole("switch", { name: /^PHB/ })).not.toBeChecked();
  });
});
