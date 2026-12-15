import { type UIEvent, useLayoutEffect, useRef, useState } from "react";
import { levelTermParts } from "../../../../lib/levelTerm.ts";

type Term = { label: string; value: number };

const GRID = "grid grid-cols-[1.25rem_2rem_1.75rem_2rem_minmax(2rem,1fr)] tabular-nums";
const SCROLLING_MS = 800;

/** Where the rows sit in their scroll: whether the last is in view, and the bar's thumb in percent. */
function scrollState(list: HTMLElement) {
  return {
    atEnd: list.scrollTop + list.clientHeight >= list.scrollHeight - 1,
    thumb: {
      top: (100 * list.scrollTop) / list.scrollHeight,
      height: (100 * list.clientHeight) / list.scrollHeight,
    },
  };
}

const signed = (value: number) => (value < 0 ? `−${-value}` : `+${value}`);

/**
 * The levels' terms as a table, one row each: level, die, the face it took, the Constitution
 * modifier and the total. The header stays put while the rows scroll; four and a half rows show,
 * so the cut row says there is more, and the foot fades until the last level is in view. The
 * native scrollbar is hidden so the totals line up with the figures above them; a thin bar in
 * the margin shows only while the rows scroll. A level its minimum of 1 held up reads "min" before
 * its total. A label in some other shape spans the columns before the total.
 */
export function LevelTable({ terms }: { terms: readonly Term[] }) {
  const listRef = useRef<HTMLTableSectionElement>(null);
  const idle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [{ atEnd, thumb }, setPlace] = useState(() => ({
    atEnd: true,
    thumb: { top: 0, height: 100 },
  }));
  const [scrolling, setScrolling] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: new terms change the rows' height, which the fade and the bar read.
  useLayoutEffect(() => {
    if (listRef.current) setPlace(scrollState(listRef.current));
  }, [terms]);
  useLayoutEffect(() => () => clearTimeout(idle.current), []);

  function onScroll(event: UIEvent<HTMLTableSectionElement>) {
    setPlace(scrollState(event.currentTarget));
    setScrolling(true);
    clearTimeout(idle.current);
    idle.current = setTimeout(() => setScrolling(false), SCROLLING_MS);
  }

  return (
    <div className="relative">
      <table aria-label="Hit points by level" className="block w-full">
        <thead className="block">
          <tr className={`${GRID} border-border border-b pb-1 font-semibold text-muted`}>
            <th scope="col" className="text-left font-semibold">
              Lv
            </th>
            <th scope="col" className="text-left font-semibold">
              Die
            </th>
            <th scope="col" className="text-right font-semibold">
              HP
            </th>
            <th scope="col" className="text-right font-semibold">
              Con
            </th>
            <th scope="col" className="text-right font-semibold">
              Total
            </th>
          </tr>
        </thead>
        <tbody
          ref={listRef}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the rows scroll, and Safari reaches a scroller by keyboard only through a tab stop.
          tabIndex={0}
          onScroll={onScroll}
          className={`block max-h-[5.625rem] overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
            atEnd ? "" : "[mask-image:linear-gradient(to_bottom,#000_70%,transparent)]"
          }`}
        >
          {terms.map((term) => {
            const parts = levelTermParts(term);
            return parts ? (
              <tr key={term.label} className={`${GRID} h-5 items-center`}>
                <td>{parts.level}</td>
                <td className="text-muted">d{parts.die}</td>
                <td className="text-right">{parts.face}</td>
                <td className="text-right text-muted">{signed(parts.con)}</td>
                <td className="text-right font-semibold">
                  {parts.floored && <span className="font-normal text-muted">min </span>}
                  {term.value}
                </td>
              </tr>
            ) : (
              <tr key={term.label} className={GRID}>
                <td colSpan={4} className="col-span-4">
                  {term.label}
                </td>
                <td className="text-right font-semibold">{term.value}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div
        aria-hidden="true"
        className={`absolute -right-2 bottom-0 h-[5.625rem] w-1 rounded-full bg-subtle transition-opacity duration-300 ${
          scrolling && thumb.height < 100 ? "opacity-100" : "opacity-0"
        }`}
      >
        <div
          className="absolute inset-x-0 rounded-full bg-muted"
          style={{ top: `${thumb.top}%`, height: `${thumb.height}%` }}
        />
      </div>
    </div>
  );
}
