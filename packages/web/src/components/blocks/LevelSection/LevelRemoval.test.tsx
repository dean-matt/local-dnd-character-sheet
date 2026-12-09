import type { CharacterDefinition } from "@dnd/character";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterRecord } from "../../../test/records.ts";
import { LevelRemoval } from "./LevelRemoval.tsx";

const RUNEBLADE = { homebrewId: "class-1" };
const HB = (name: string) => ({ name, source: "HB" });
const runeblade = { id: "class-1", name: "Runeblade" };

function renderRemoval(edit: Partial<CharacterDefinition>) {
  const base = characterRecord("1", "Vex");
  const character = { ...base, definition: { ...base.definition, ...edit } };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <LevelRemoval
        character={character}
        rows={[{ level: 2, cls: RUNEBLADE, classLevel: 2, features: [] }]}
        onBack={() => {}}
        onRemoved={() => {}}
      />
    </QueryClientProvider>,
  );
}

/** Answers each homebrew list, Runeblade among the classes, once `lists` resolves; the derived read fails. */
function stubReads(lists: Promise<void>) {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const path = String(input);
    if (path.endsWith("/derived")) return new Response("{}", { status: 422 });
    await lists;
    return new Response(JSON.stringify(path.endsWith("/homebrew/classes") ? [runeblade] : []));
  });
}

const removeButton = () => screen.getByRole("button", { name: /^Remove/, hidden: true });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LevelRemoval", () => {
  it("waits for the homebrew names, then allows Remove though the derived read fails", async () => {
    let named = () => {};
    stubReads(new Promise((resolve) => (named = resolve)));
    renderRemoval({
      levels: [{ class: RUNEBLADE }, { class: RUNEBLADE }],
      spells: [
        {
          ref: { name: "Shield", source: "PHB" },
          prepared: false,
          pickedFor: { kind: "classFeature", ref: HB("Lore"), class: HB("Runeblade"), level: 2 },
        },
      ],
    });

    await waitFor(() => expect(removeButton()).toHaveAttribute("aria-disabled", "true"));
    named();
    await waitFor(() => expect(removeButton()).toHaveAttribute("aria-disabled", "false"));
  });
});
