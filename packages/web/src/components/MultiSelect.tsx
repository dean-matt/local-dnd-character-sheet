import { SlidersHorizontal } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { Dropdown } from "./Dropdown.tsx";

interface MultiSelectOption {
  value: string;
  label: string;
  /** A shorter name for the closed button, such as a source's abbreviation. */
  short?: string;
  /** What choosing it does beyond the filter, such as "adds rarity and kind filters", marked by an icon. */
  hint?: string;
  /** A line under the label saying what the option is, such as a weapon property's rule. */
  description?: string;
}

export interface MultiSelectProps {
  /** The heading above the button, such as "Source". */
  label: string;
  /** The plural the button and the filter read, such as "sources". */
  noun: string;
  options: MultiSelectOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  /**
   * A field of a form rather than a filter: nothing chosen reads "None" rather than all, and
   * the label takes the form's style.
   */
  inForm?: boolean;
  /** The most values it takes; once that many are chosen, the rows not chosen are disabled. */
  max?: number;
  /**
   * The filter adds what it holds, trimmed, as a value where no option's value or label
   * matches it, from a button under the rows or Enter.
   */
  addable?: boolean;
  /**
   * A heading atop the open list, with Clear beside it; the label above the button then
   * reaches screen readers only.
   */
  title?: string;
  /** What the closed button says with nothing chosen, in place of "None" or all. */
  placeholder?: string;
}

/** Past this many options the list opens with a filter input. */
const FILTER_ABOVE = 10;
/** The longest two names the closed button joins before it counts them instead. */
const SHORT_SUMMARY = 20;

/** What the closed button says: all or none, one by name, two by name while short, then a count. */
function summary(
  options: MultiSelectOption[],
  selected: string[],
  noun: string,
  inForm: boolean,
  placeholder: string | undefined,
): string {
  if (selected.length === 0) return placeholder ?? (inForm ? "None" : `All ${noun}`);
  const names = selected.map((value) => {
    const option = options.find((o) => o.value === value);
    return option?.short ?? option?.label ?? value;
  });
  const joined = names.join(", ");
  if (names.length === 1 || (names.length === 2 && joined.length <= SHORT_SUMMARY)) return joined;
  return `${selected.length} ${noun}`;
}

/** The checkbox an arrow key lands on, wrapping at either end; from outside the list, the near end. */
function nextIndex(boxes: HTMLInputElement[], step: 1 | -1): number {
  const at = boxes.indexOf(document.activeElement as HTMLInputElement);
  if (at === -1) return step === 1 ? 0 : boxes.length - 1;
  return (at + step + boxes.length) % boxes.length;
}

const toggled = (list: string[], value: string) =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * A button naming the chosen values that opens a list of checkboxes, one per option, no
 * wider than the button unless titled, the values already chosen first. A long list opens with a filter
 * input, focused, that narrows the rows by value or label. Arrow keys move through the shown
 * checkboxes, Space ticks one, and Escape or focus leaving closes the list, Escape returning
 * focus to the button. Clear, beside the heading or the title while anything is chosen,
 * unticks them all.
 * An addable list always opens with the filter.
 */
export function MultiSelect({
  label,
  noun,
  options,
  selected,
  onChange,
  inForm = false,
  max,
  addable = false,
  title,
  placeholder,
}: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // The values chosen when the list opened, which lead it; ticking one does not move its row.
  const [leading, setLeading] = useState<string[]>([]);
  const button = useRef<HTMLButtonElement>(null);
  const filter = useRef<HTMLInputElement>(null);
  const id = useId();
  const filterable = addable || options.length > FILTER_ABOVE;
  const full = max !== undefined && selected.length >= max;
  const needle = query.trim().toLowerCase();
  const other =
    addable &&
    needle !== "" &&
    ![...selected, ...options.flatMap((o) => [o.value, o.label])].some(
      (name) => name.toLowerCase() === needle,
    )
      ? query.trim()
      : undefined;
  const shown = [
    ...options.filter((o) => leading.includes(o.value)),
    ...options.filter((o) => !leading.includes(o.value)),
  ].filter((o) => o.value.toLowerCase().includes(needle) || o.label.toLowerCase().includes(needle));

  useEffect(() => {
    if (open) filter.current?.focus();
  }, [open]);

  function toggle() {
    setQuery("");
    setLeading(selected);
    setOpen(!open);
  }

  function add() {
    if (other === undefined || full) return;
    onChange([...selected, other]);
    setQuery("");
    filter.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const boxes = [
      ...event.currentTarget.querySelectorAll<HTMLInputElement>(
        "input[type=checkbox]:not(:disabled)",
      ),
    ];
    if (boxes.length === 0) return;
    event.preventDefault();
    boxes[nextIndex(boxes, event.key === "ArrowDown" ? 1 : -1)]?.focus();
  }

  const clear = selected.length > 0 && (
    <button
      type="button"
      aria-label={`Clear ${noun}`}
      onClick={() => {
        onChange([]);
        button.current?.focus();
      }}
      className="rounded-control px-2 py-0.5 text-row font-semibold text-accent-text hover:bg-subtle"
    >
      Clear
    </button>
  );

  return (
    <Dropdown
      open={open}
      onClose={() => setOpen(false)}
      onKeyDown={onKeyDown}
      value={summary(options, selected, noun, inForm, placeholder)}
      valueId={`${id}-value`}
      button={{
        ref: button,
        "aria-controls": `${id}-list`,
        "aria-labelledby": `${id}-label ${id}-value`,
        onClick: toggle,
      }}
      header={
        title ? (
          <span id={`${id}-label`} className="sr-only">
            {label}
          </span>
        ) : (
          // A fixed height, so Clear appearing moves nothing below it; in a form, a label's own
          // height, so the button lines up with the controls beside it.
          <div className={`flex items-center justify-between ${inForm ? "h-4" : "h-6"}`}>
            <span
              id={`${id}-label`}
              className={
                inForm
                  ? "text-muted text-row"
                  : "text-label font-semibold uppercase tracking-label text-muted"
              }
            >
              {label}
            </span>
            {clear}
          </div>
        )
      }
    >
      {(panel) => (
        <fieldset
          ref={panel.ref}
          id={`${id}-list`}
          // A press on a label's text focuses nothing, and Safari never focuses a clicked
          // checkbox, so the dropdown's blur would close the list before the click toggled it.
          tabIndex={-1}
          className={panel.className}
          // A titled list sits under a button sized to its value, too narrow for its title row.
          style={title ? { ...panel.style, width: "max-content" } : panel.style}
        >
          <legend className="sr-only">
            {capitalize(noun)} to {inForm ? "choose" : "search"}
            {max !== undefined && `, up to ${max}`}
          </legend>
          {title && (
            <div className="flex min-h-6 items-center justify-between gap-2 px-2">
              <span aria-hidden className="text-label font-semibold text-muted">
                {title}
                {max !== undefined && ` (up to ${max})`}
              </span>
              {clear}
            </div>
          )}
          {filterable && (
            <input
              ref={filter}
              type="search"
              autoComplete="off"
              aria-label={`Filter ${noun}`}
              placeholder={addable ? `Filter or add ${noun}…` : `Filter ${noun}…`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || !addable) return;
                event.preventDefault();
                add();
              }}
              className="mb-1 w-full min-w-0 rounded-control border border-border bg-surface px-2 py-1 text-row text-ink"
            />
          )}
          {shown.map((option) => (
            <label
              key={option.value}
              className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-row text-ink hover:bg-subtle has-[:disabled]:cursor-not-allowed has-[:disabled]:text-muted"
            >
              <input
                type="checkbox"
                className="mt-0.5 shrink-0"
                checked={selected.includes(option.value)}
                disabled={full && !selected.includes(option.value)}
                onChange={() => onChange(toggled(selected, option.value))}
              />
              <span className="min-w-0 break-words">
                {option.label}
                {option.hint && " "}
                {option.hint && <span className="sr-only">({option.hint})</span>}
                {option.description && (
                  <span className="mt-0.5 block text-label text-muted">{option.description}</span>
                )}
              </span>
              {option.hint && (
                <span
                  aria-hidden
                  title={option.hint}
                  className="mt-0.5 ml-auto shrink-0 text-muted"
                >
                  <SlidersHorizontal size={14} />
                </span>
              )}
            </label>
          ))}
          {other !== undefined && (
            <button
              type="button"
              disabled={full}
              onClick={add}
              className="w-full rounded-lg px-2 py-1.5 text-left text-row font-semibold text-accent-text hover:bg-subtle disabled:cursor-not-allowed disabled:text-muted disabled:hover:bg-transparent"
            >
              Add "{other}"
            </button>
          )}
          {shown.length === 0 && other === undefined && (
            <p className="px-2 py-1.5 text-row text-muted italic">
              No {noun} match "{query}".
            </p>
          )}
        </fieldset>
      )}
    </Dropdown>
  );
}
