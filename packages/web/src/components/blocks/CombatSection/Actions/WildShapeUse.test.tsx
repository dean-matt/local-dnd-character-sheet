import type { CharacterDerived, CharacterRecord } from "@dnd/character";
import { QueryClient, QueryClientProvider, skipToken, useQuery } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterKey } from "../../../../hooks/characterKeys.ts";
import { characterRecord } from "../../../../test/records.ts";
import { SaveToasts } from "../../../SaveToasts.tsx";
import { WildShapeUse } from "./WildShapeUse.tsx";

const WOLF = { name: "Wolf", source: "MM" };
const BEASTS = [
  { ...WOLF, cr: "1/4", hp: 11 },
  { name: "Cat", source: "MM", cr: "0", hp: 2 },
];
const LIMITS: NonNullable<CharacterDerived["wildShape"]> = {
  maxCr: 0.25,
  swim: true,
  fly: false,
  known: 1,
  temporary: 2,
};

const knowing = (knownForms: { name: string; source: string }[]): CharacterRecord => {
  const record = characterRecord("1", "Vex");
  return { ...record, definition: { ...record.definition, edition: "one", knownForms } };
};

function Seeded() {
  const { data } = useQuery<CharacterRecord>({ queryKey: characterKey("1"), queryFn: skipToken });
  return data ? (
    <WildShapeUse
      character={data}
      limits={LIMITS}
      form={null}
      blocked={null}
      busy={false}
      error={undefined}
      open={false}
      onOpenChange={() => {}}
      onChoose={async () => true}
      onRevert={() => {}}
    />
  ) : null;
}

function renderSeeded(character: CharacterRecord) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData(characterKey("1"), character);
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
    String(url).startsWith("/api/beasts")
      ? Response.json({ items: BEASTS })
      : Response.json(character),
  );
  vi.stubGlobal("fetch", fetchMock);
  render(
    <QueryClientProvider client={client}>
      <Seeded />
      <SaveToasts />
    </QueryClientProvider>,
  );
  return fetchMock;
}

const written = (fetchMock: ReturnType<typeof renderSeeded>) => {
  const init = fetchMock.mock.calls.find(([url]) => url === "/api/characters/1")?.[1];
  return init && JSON.parse(String(init.body)).knownForms;
};

afterEach(() => vi.unstubAllGlobals());

describe("WildShapeUse forms", () => {
  it("learns a form within the limits and writes it to the definition", async () => {
    const fetchMock = renderSeeded(knowing([]));
    fireEvent.click(screen.getByRole("button", { name: "Wild Shape forms" }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("0 of 1 forms known");
    fireEvent.click(await within(dialog).findByRole("combobox", { name: "Beast" }));
    fireEvent.click(within(dialog).getByRole("option", { name: /^Wolf/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Learn" }));

    await waitFor(() => expect(written(fetchMock)).toEqual([WOLF]));
  });

  it("forgets a form, which is how one changes after a long rest", async () => {
    const fetchMock = renderSeeded(knowing([WOLF]));
    fireEvent.click(screen.getByRole("button", { name: "Wild Shape forms" }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("1 of 1 forms known");
    fireEvent.click(within(dialog).getByRole("button", { name: "Forget Wolf" }));

    await waitFor(() => expect(written(fetchMock)).toEqual([]));
  });

  it("learns no form at the limit and offers none already known", async () => {
    renderSeeded(knowing([WOLF]));
    fireEvent.click(screen.getByRole("button", { name: "Wild Shape forms" }));

    const dialog = await screen.findByRole("dialog");
    fireEvent.click(await within(dialog).findByRole("combobox", { name: "Beast" }));
    expect(within(dialog).queryByRole("option", { name: /^Wolf/ })).toBeNull();
    fireEvent.click(within(dialog).getByRole("option", { name: /^Cat/ }));

    expect(within(dialog).getByRole("button", { name: "Learn" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});
