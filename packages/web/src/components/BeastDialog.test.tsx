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
        { name: "Wolf", source: "TftYP", cr: "1/4", hp: 13 },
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

type Dialog = ReturnType<typeof renderDialog>;

const offered = (dialog: Dialog) =>
  dialog.queryAllByRole("option").map((option: HTMLElement) => option.textContent);

const transform = (dialog: Dialog) => dialog.getByRole("button", { name: "Transform" });

describe("BeastDialog", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("narrows the list under the field to names containing the text in any case", async () => {
    const dialog = renderDialog();
    const field = await dialog.findByRole("combobox", { name: "Beast" });

    fireEvent.change(field, { target: { value: " wOLF " } });

    expect(offered(dialog)).toEqual([
      "WolfCR 1/4 · MM",
      "WolfCR 1/4 · TftYP",
      "Dire WolfCR 1 · MM",
    ]);
    expect(dialog.getByRole("status")).toBeEmptyDOMElement();
  });

  it("takes only a beast picked from the list, told apart by its source", async () => {
    const onChoose = vi.fn();
    const dialog = renderDialog(onChoose);
    const field = await dialog.findByRole("combobox", { name: "Beast" });

    fireEvent.change(field, { target: { value: "Wolf" } });
    expect(offered(dialog)).toEqual([
      "WolfCR 1/4 · MM",
      "WolfCR 1/4 · TftYP",
      "Dire WolfCR 1 · MM",
    ]);
    expect(transform(dialog)).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(dialog.getByRole("option", { name: "WolfCR 1/4 · TftYP" }));
    expect(field).toHaveValue("Wolf");
    fireEvent.click(transform(dialog));

    expect(onChoose).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Wolf", source: "TftYP" }),
    );
  });

  it("says when no beast matches, and drops the pick once the text is edited", async () => {
    const onChoose = vi.fn();
    const dialog = renderDialog(onChoose);
    const field = await dialog.findByRole("combobox", { name: "Beast" });
    fireEvent.click(field);
    fireEvent.click(dialog.getByRole("option", { name: "CatCR 0 · MM" }));

    fireEvent.change(field, { target: { value: "owlbear" } });

    expect(dialog.getByRole("status")).toHaveTextContent("No beast matches “owlbear”.");
    expect(offered(dialog)).toEqual([]);
    expect(transform(dialog)).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(transform(dialog));
    expect(onChoose).not.toHaveBeenCalled();
  });

  it("offers every beast again once the text is cleared", async () => {
    const dialog = renderDialog();
    const field = await dialog.findByRole("combobox", { name: "Beast" });
    fireEvent.change(field, { target: { value: "owlbear" } });

    fireEvent.change(field, { target: { value: "" } });

    expect(offered(dialog)).toHaveLength(4);
    expect(dialog.getByRole("status")).toBeEmptyDOMElement();
  });
});
