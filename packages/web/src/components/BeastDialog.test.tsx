import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubFetchByUrl } from "../test/stubFetch.ts";
import { BeastDialog } from "./BeastDialog.tsx";

const LIMITS = { maxCr: 0.25, swim: false, fly: false };

function renderDialog(onChoose = vi.fn()) {
  stubFetchByUrl({
    "/api/beasts?edition=classic&maxCr=0.25&swim=false&fly=false": {
      items: [
        { name: "Cat", source: "MM", cr: "0", hp: 2 },
        { name: "Wolf", source: "MM", cr: "1/4", hp: 11 },
        { name: "Dire Wolf", source: "MM", cr: "1", hp: 37 },
      ],
    },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <BeastDialog
        title="Wild Shape"
        confirm="Transform"
        edition="classic"
        limits={LIMITS}
        busy={false}
        error={undefined}
        onChoose={onChoose}
        onClose={() => {}}
      />
    </QueryClientProvider>,
  );
  return within(screen.getByRole("dialog"));
}

const beastNames = (dialog: ReturnType<typeof within>) =>
  dialog.queryAllByRole("radio").map((radio: HTMLElement) => radio.closest("label")?.textContent);

describe("BeastDialog", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("opens on the search, which narrows the beasts to names containing it in any case", async () => {
    const dialog = renderDialog();
    const search = dialog.getByRole("searchbox", { name: "Search beasts" });
    expect(search).toHaveFocus();
    await dialog.findByRole("radio", { name: /Cat/ });

    fireEvent.change(search, { target: { value: " wOLF " } });

    expect(beastNames(dialog)).toEqual(["Wolf CR 1/4 MM", "Dire Wolf CR 1 MM"]);
    expect(dialog.getByRole("status")).toBeEmptyDOMElement();
  });

  it("says when no beast matches, and takes no pick the search hides", async () => {
    const onChoose = vi.fn();
    const dialog = renderDialog(onChoose);
    fireEvent.click(await dialog.findByRole("radio", { name: /Cat/ }));

    fireEvent.change(dialog.getByRole("searchbox"), { target: { value: "owlbear" } });

    expect(dialog.getByRole("status")).toHaveTextContent("No beast matches “owlbear”.");
    expect(dialog.queryAllByRole("radio")).toEqual([]);
    const transform = dialog.getByRole("button", { name: "Transform" });
    expect(transform).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(transform);
    expect(onChoose).not.toHaveBeenCalled();
  });

  it("shows every beast again once the search is cleared", async () => {
    const dialog = renderDialog();
    await dialog.findByRole("radio", { name: /Cat/ });
    const search = dialog.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "owlbear" } });

    fireEvent.change(search, { target: { value: "" } });

    expect(beastNames(dialog)).toEqual(["Cat CR 0 MM", "Wolf CR 1/4 MM", "Dire Wolf CR 1 MM"]);
    expect(dialog.getByRole("status")).toBeEmptyDOMElement();
  });
});
