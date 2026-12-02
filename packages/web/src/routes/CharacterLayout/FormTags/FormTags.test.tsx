import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { derivedRecord, stateRecord } from "../../../test/records.ts";
import { renderWithClient } from "../../../test/renderWithClient.tsx";
import { stubFetchByUrl } from "../../../test/stubFetch.ts";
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

function renderTags(forms: { polymorph?: typeof ape; wildShape?: typeof badger }) {
  const record = stateRecord();
  const state = {
    ...record,
    state: { ...record.state, polymorph: null, wildShape: null, ...forms },
  };
  const fetchMock = stubFetchByUrl({
    "/api/characters/1/state": state,
    "/api/characters/1/derived": derivedRecord(),
    "/api/catalog/monster/Giant%20Ape/MM": GIANT_APE,
    "/api/catalog/monster/Giant%20Badger/MM": GIANT_BADGER,
  });
  renderWithClient(<FormTags characterId="1" />);
  return { fetchMock, state };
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

  it("ends the form in one write from the stat block", async () => {
    const { fetchMock, state } = renderTags({ polymorph: ape });

    fireEvent.click(await screen.findByRole("button", { name: "Polymorphed into Giant Ape" }));
    fireEvent.click(screen.getByRole("button", { name: "End form" }));

    await screen.findByText("Polymorph into Giant Ape ended");
    const puts = fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(JSON.parse(String(puts[0]?.[1]?.body))).toEqual({ ...state.state, polymorph: null });
  });

  it("shows nothing and reads no monster while the character holds no form", async () => {
    const { fetchMock } = renderTags({});

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(["/api/characters/1/state"]);
  });
});
