import type { SheetSpell } from "@dnd/catalog";
import type { CharacterDefinition, CharacterRecord } from "@dnd/character";
import { QueryClient, QueryClientProvider, skipToken, useQuery } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  characterDerivedKey,
  characterKey,
  characterSpellsKey,
} from "../../../hooks/characterKeys.ts";
import { derivedRecord, warlockRecord } from "../../../test/records.ts";
import { OptionSpellChoice } from "./OptionSpellChoice.tsx";

const WARLOCK = { name: "Warlock", source: "XPHB" };
const WIZARD = { name: "Wizard", source: "XPHB" };

const taking = (cantrip?: string) => ({
  ref: { name: "Agonizing Blast", source: "XPHB" },
  featureType: "EI",
  grantedBy: { kind: "class" as const, ref: WARLOCK },
  ...(cantrip && { spell: { name: cantrip, source: "XPHB" } }),
});

const spell = (name: string, facts: object): SheetSpell =>
  ({
    resolved: true,
    name,
    source: "XPHB",
    prepared: true,
    level: 0,
    school: "N",
    concentration: false,
    ritual: false,
    entries: [],
    origin: WARLOCK,
    ...facts,
  }) as SheetSpell;

const SPELLS = [
  spell("Eldritch Blast", { school: "V", damageDice: "1d10" }),
  spell("Toll the Dead", { damageDice: "1d8" }),
  spell("Mage Hand", { school: "C" }),
  spell("Fire Bolt", { school: "V", damageDice: "1d10", origin: WIZARD }),
  spell("Hex", { level: 1, school: "E", damageDice: "1d6" }),
];

function holding(...takings: ReturnType<typeof taking>[]): CharacterRecord {
  const record = warlockRecord();
  return { ...record, definition: { ...record.definition, optionalFeatures: takings } };
}

function stubApi(record: CharacterRecord) {
  const writes: CharacterDefinition[] = [];
  vi.stubGlobal("fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
    const definition = JSON.parse(String(init?.body)) as CharacterDefinition;
    writes.push(definition);
    return new Response(JSON.stringify({ ...record, definition }));
  });
  return writes;
}

function Seeded({ index }: { index: number }) {
  const { data } = useQuery<CharacterRecord>({ queryKey: characterKey("1"), queryFn: skipToken });
  return data ? <OptionSpellChoice character={data} index={index} /> : null;
}

function renderSeeded(record: CharacterRecord, index: number) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData(characterKey("1"), record);
  client.setQueryData(characterDerivedKey("1"), derivedRecord(record.definition));
  client.setQueryData(characterSpellsKey("1"), { spells: SPELLS });
  render(
    <QueryClientProvider client={client}>
      <Seeded index={index} />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("OptionSpellChoice", () => {
  it("offers the known Warlock cantrips that deal damage, less one another taking chose", async () => {
    const record = holding(taking("Eldritch Blast"), taking());
    const writes = stubApi(record);
    renderSeeded(record, 1);

    const control = screen.getByRole("combobox", { name: "Agonizing Blast cantrip 2 of 2" });
    expect(control).toHaveTextContent("Choose a cantrip");
    fireEvent.click(control);
    const listed = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(listed.map((option) => option.textContent)).toEqual(["Toll the Dead"]);
    fireEvent.click(listed[0] as HTMLElement);

    await waitFor(() =>
      expect(writes.at(-1)?.optionalFeatures).toEqual([
        taking("Eldritch Blast"),
        taking("Toll the Dead"),
      ]),
    );
  });

  it("shows the cantrip a taking chose", () => {
    const record = holding(taking("Eldritch Blast"));
    stubApi(record);
    renderSeeded(record, 0);

    expect(screen.getByRole("combobox", { name: "Agonizing Blast cantrip" })).toHaveTextContent(
      "Eldritch Blast",
    );
  });

  it("asks nothing of an option that takes no spell", () => {
    const record = holding({ ...taking(), ref: { name: "Agonizing Blast", source: "PHB" } });
    stubApi(record);
    renderSeeded(record, 0);

    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});
