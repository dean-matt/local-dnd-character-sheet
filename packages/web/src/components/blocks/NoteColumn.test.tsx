import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NoteColumn } from "./NoteColumn.tsx";

describe("NoteColumn", () => {
  it("heads the note with its title alone where no figure is given", () => {
    render(
      <NoteColumn title="Locked">
        <p>set by Belt of Giant Strength</p>
      </NoteColumn>,
    );
    expect(screen.getByRole("heading")).toHaveTextContent(/^Locked$/);
    expect(screen.getByRole("paragraph")).toHaveTextContent("set by Belt of Giant Strength");
  });

  it("sets a figure on the title's right", () => {
    render(
      <NoteColumn title="Over the attunement limit" figure={<span>4 / 3</span>}>
        <p>Unattune 1 item to get back under the limit.</p>
      </NoteColumn>,
    );
    expect(screen.getByRole("heading").lastElementChild).toHaveTextContent(/^4 \/ 3$/);
  });
});
