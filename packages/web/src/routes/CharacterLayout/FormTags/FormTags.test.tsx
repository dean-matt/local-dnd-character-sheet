import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterStateKey } from "../../../hooks/characterKeys.ts";
import { derivedRecord, stateRecord } from "../../../test/records.ts";
import { FormTags } from "./FormTags.tsx";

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

const ape = { name: "Giant Ape", source: "MM" };
const badger = { name: "Giant Badger", source: "MM" };

/** The tags in a header's actions beside a later control, with a server that keeps what is written. */
function renderTags(forms: { polymorph?: typeof ape; wildShape?: typeof badger }, refuse = false) {
  const record = stateRecord();
  let state = {
    ...record,
    state: { ...record.state, polymorph: null, wildShape: null, ...forms },
  };
  const initial = state;
  const bodies: Record<string, unknown> = {
    "/api/characters/1/derived": derivedRecord(),
    "/api/catalog/monster/Giant%20Ape/MM": GIANT_APE,
    "/api/catalog/monster/Giant%20Badger/MM": GIANT_BADGER,
  };
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === "/api/characters/1/state") {
      if (init?.method === "PUT" && refuse) {
        return Response.json({ error: "the server refused it" }, { status: 500 });
      }
      if (init?.method === "PUT") state = { ...state, state: JSON.parse(String(init.body)) };
      return Response.json(state);
    }
    return url in bodies
      ? Response.json(bodies[url])
      : Response.json({ error: `nothing at ${url}` }, { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <div data-header-actions>
        <FormTags characterId="1" />
        <button type="button">Inspiration</button>
      </div>
    </QueryClientProvider>,
  );
  return { client, fetchMock, state: initial };
}

afterEach(() => vi.unstubAllGlobals());

describe("FormTags", () => {
  it("names a Polymorph form and opens its whole stat block", async () => {
    renderTags({ polymorph: ape });

    fireEvent.click(await screen.findByRole("button", { name: "Polymorphed into Giant Ape" }));

    const dialog = within(screen.getByRole("dialog", { name: "Polymorphed into Giant Ape" }));
    const scores = await dialog.findAllByRole("cell");
    expect(scores.map((cell) => cell.textContent)).toEqual([
      "23 (+6)",
      "14 (+2)",
      "18 (+4)",
      "7 (-2)",
      "12 (+1)",
      "7 (-2)",
    ]);
    expect(dialog.getByText("Fist")).toBeInTheDocument();
  });

  it("opens a Wild Shape beast with the druid's own mental scores", async () => {
    renderTags({ wildShape: badger });

    fireEvent.click(await screen.findByRole("button", { name: "Wild Shape: Giant Badger" }));

    const dialog = within(screen.getByRole("dialog", { name: "Wild Shape: Giant Badger" }));
    const scores = await dialog.findAllByRole("cell");
    expect(scores.map((cell) => cell.textContent)).toEqual([
      "13 (+1)",
      "10 (+0)",
      "15 (+2)",
      "10 (+0)",
      "12 (+1)",
      "17 (+3)",
    ]);
    expect(dialog.getByText(/stay the druid's/)).toBeInTheDocument();
  });

  it("ends the form in one write, announcing it and moving focus on once the tag is gone", async () => {
    const { fetchMock, state } = renderTags({ polymorph: ape });

    fireEvent.click(await screen.findByRole("button", { name: "Polymorphed into Giant Ape" }));
    fireEvent.click(screen.getByRole("button", { name: "End form" }));

    expect(await screen.findByText("Polymorph into Giant Ape ended")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Giant Ape/ })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Inspiration" })).toHaveFocus());
    const puts = fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(JSON.parse(String(puts[0]?.[1]?.body))).toEqual({ ...state.state, polymorph: null });
  });

  it("names a failed end only in the dialog of the form that did not end", async () => {
    renderTags({ polymorph: ape, wildShape: badger }, true);

    fireEvent.click(await screen.findByRole("button", { name: "Polymorphed into Giant Ape" }));
    fireEvent.click(screen.getByRole("button", { name: "End form" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/^The form did not end/);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    fireEvent.click(screen.getByRole("button", { name: "Wild Shape: Giant Badger" }));
    await screen.findByRole("dialog", { name: "Wild Shape: Giant Badger" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows nothing and reads no monster while the character holds no form", async () => {
    const { client, fetchMock } = renderTags({});

    await waitFor(() =>
      expect(client.getQueryState(characterStateKey("1"))?.status).toBe("success"),
    );
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Inspiration",
    ]);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(["/api/characters/1/state"]);
  });
});
