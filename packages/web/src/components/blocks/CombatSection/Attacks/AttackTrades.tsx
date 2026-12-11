import { OptionRow } from "../../../OptionRow.tsx";
import { type Attack, tradeKey } from "../../attack.ts";
import { signed } from "../../signed.ts";

type Trade = Attack["options"][number];

const tradeValue = ({ attack, damage, critical, dice }: Trade) => {
  if (dice) return `+${dice}`;
  return critical === null ? `${signed(attack)}/${signed(damage)}` : `crit ${critical}–20`;
};

/**
 * A toggle per trade a feature offers on the row, such as Sharpshooter's -5/+10. A feature
 * offering several sizes of one trade takes one at a time.
 */
export function AttackTrades({
  options,
  taken,
  take,
}: {
  options: Attack["options"];
  taken: Attack["options"];
  take: (trade: Trade, on: boolean) => void;
}) {
  return options.map((option) => (
    <OptionRow
      key={tradeKey(option)}
      pressed={taken.includes(option)}
      label={`${option.source} ${tradeValue(option)}, ${option.condition}`}
      name={option.source}
      condition={option.condition}
      value={tradeValue(option)}
      onToggle={(on) => take(option, on)}
    />
  ));
}
