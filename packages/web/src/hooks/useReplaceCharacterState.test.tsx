import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stateRecord } from "../test/records.ts";
import { stubFetch } from "../test/stubFetch.ts";
import { characterDerivedKey, characterSpellsKey } from "./characterKeys.ts";
import { useReplaceCharacterState } from "./useReplaceCharacterState.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useReplaceCharacterState", () => {
  it("refetches the derived block and the spells once a write lands", async () => {
    stubFetch(new Response(JSON.stringify(stateRecord()), { status: 200 }));
    const client = new QueryClient();
    client.setQueryData(characterDerivedKey("1"), {});
    client.setQueryData(characterSpellsKey("1"), { spells: [] });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useReplaceCharacterState("1"), { wrapper });

    await act(() => result.current.mutateAsync(stateRecord().state));

    expect(client.getQueryState(characterDerivedKey("1"))?.isInvalidated).toBe(true);
    expect(client.getQueryState(characterSpellsKey("1"))?.isInvalidated).toBe(true);
  });
});
