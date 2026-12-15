import { ABILITIES, ABILITY_LABEL, type CharacterDerived, derivedValue } from "@dnd/character";
import { COLUMN, HEADER, TITLE } from "../../../lib/breakdownStyles.ts";
import { TermList } from "../../TermList.tsx";
import { signed } from "../signed.ts";

/**
 * The character's own scores while a form stands in: a column per ability, headed by its
 * abbreviation and score, with its modifier beneath. Open the popover with `wide`.
 */
export function OwnScores({ own }: { own: CharacterDerived }) {
  return (
    // Six 7rem columns need 42rem, plus the popover's 2rem window margin: below a 44rem window, three by two.
    <div className="grid w-[min(21rem,calc(100vw-2rem))] grid-cols-3 gap-px bg-border min-[44rem]:w-[42rem] min-[44rem]:grid-cols-6">
      {ABILITIES.map((ability) => (
        <section key={ability} className={COLUMN}>
          <h4 className={HEADER}>
            <span className={TITLE}>
              <span aria-hidden="true">{ability}</span>
              <span className="sr-only">{ABILITY_LABEL[ability]}</span>
            </span>
            <span className="font-bold text-number">
              {derivedValue(own.abilityScores[ability])}
            </span>
          </h4>
          <TermList
            terms={[
              { label: "Modifier", value: signed(derivedValue(own.abilityModifiers[ability])) },
            ]}
          />
        </section>
      ))}
    </div>
  );
}
