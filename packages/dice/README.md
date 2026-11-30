# @dnd/dice

Parses dice notation and rolls it. `4d6kh3`, `4d6dl1`, `1d8+1d6+3`, `2d6-1d4`, with
advantage, disadvantage and critical hits as options rather than notation tricks.

Every die rolled comes back, discarded ones included, so a roll log can show the whole
pool instead of a bare total. No dependencies, no global state, and the random source is
an argument.

## Install

```bash
pnpm add @dnd/dice
```

Not published yet — it currently ships inside the
[local-dnd-character-sheet](https://github.com/dean-matt/local-dnd-character-sheet)
repository, where workspace packages resolve it by name.

Requires Node 24 or newer, or any browser. The package is ESM only and ships TypeScript
types.

## Getting started

```ts
import { rollDice } from "@dnd/dice";

rollDice("2d6+3");
// { total: 10, modifier: 3, notation: "2d6+3", critical: false,
//   dice: [{ faces: 6, value: 2, kept: true, sign: 1 },
//          { faces: 6, value: 5, kept: true, sign: 1 }] }

rollDice("4d6kh3");                          // roll four, keep the best three
rollDice("4d6dl1");                          // the same roll, naming the die to discard
rollDice("1d8+1d6+3");                       // sum several pools and constants
rollDice("1d20+5", { mode: "advantage" });   // roll two d20s, keep the higher
rollDice("1d8+3", { critical: true });       // roll the d8 twice, add the 3 once
rollDice("2d6", { random: () => 0.5 });      // deterministic, for a test
```

## API

`rollDice(notation, options?)`

| Option | Type | Default | Meaning |
|---|---|---|---|
| `mode` | `"normal" \| "advantage" \| "disadvantage"` | `"normal"` | Rolls a second die and keeps the higher or the lower. Only valid on notation that rolls a single die, keeps it, and sums no second pool |
| `critical` | `boolean` | `false` | Rolls every pool a second time and adds the modifier once, as a critical hit does. A mode with it is rejected |
| `d20` | `{ reason: "elven-accuracy", dice } \| { reason: "lucky", kept: 0 \| 1 } \| { reason: "portent", kept }` | none | A d20 test `mode` cannot say: Elven Accuracy (with `advantage`) rolls `dice` d20s (3-20) and keeps the best; Lucky rolls an extra die and keeps the die at index `kept`; Portent uses `kept` (1-20) as the die's value in place of a roll. Only valid on a single d20, with the mode it needs, and never with a critical |
| `lowDice` | `{ atMost, as? }` | none | On the first term only (and its critical copy), each kept die showing `atMost` or less is rerolled once and the new die kept; with `as` it counts as that number instead, its `value` staying as rolled and the number held in `counts` |
| `criticalDice` | `number` | `0` | With `critical`, rolls this many more dice of the first term's faces once, after its doubled dice and not doubled, as Brutal Critical does. Low-die cheating applies to them |
| `random` | `() => number` | `Math.random` | Returns a float in `[0, 1)`. Pass one to make a test deterministic |

It returns:

| Field | Type | Meaning |
|---|---|---|
| `total` | `number` | The kept dice plus the modifier |
| `dice` | `{ faces, value, kept, sign, counts? }[]` | Every die rolled, across every pool, in roll order |
| `modifier` | `number` | Every constant in the notation, summed. `0` when it carries none |
| `notation` | `string` | The input in canonical form |
| `critical` | `boolean` | Whether the `critical` option doubled the pools |
| `mode` | `"normal" \| "advantage" \| "disadvantage"` | The mode the roll was made in |
| `reason` | `"elven-accuracy" \| "lucky" \| "portent"` | The `d20` option used. Absent when none was |

A die a keep clause discarded stays in the array with `kept: false`, and a die belonging to
a subtracted pool carries `sign: -1`, so `total` can be read back off the dice.

A critical's extra dice join `dice` beside the originals, each pool's dice together, and
`critical` is `true` so a log can say why they are there. `notation` still reports what was
asked for, because doubling `1d8+3` into `2d8+6` would add the modifier twice. Both the 2014
and the 2024 rules roll the damage dice twice and add the modifiers once, so the option takes
no edition. Each doubled pool settles its own keep clause, so a critical `4d6kh3` keeps three
of four twice rather than six of eight, and the 1000-dice bound counts the doubled total.

`isRollable(notation)` answers whether `rollDice` would accept the notation, without
rolling it. It parses, so it cannot disagree with `rollDice` about the notation. It says
nothing about the options: it answers `true` for `501d6`, which a critical rejects for
doubling past the 1000-dice bound. A caller that renders text uses it to decide whether to
offer a roll at all:

```ts
import { isRollable } from "@dnd/dice";

isRollable("2d6-1d4");  // true
isRollable("4d6kh9");   // false, keeping more dice than are rolled
isRollable("5000d6");   // false, above the count bound
```

Canonical form strips spacing and fills in defaults, turning `" 2d6 + 3 "` into `"2d6+3"`
and `"d20"` into `"1d20"`. It also rewrites a drop clause as the keep clause it means,
drops a clause that discards nothing, and collects scattered constants into one modifier,
so `"4d6dl1"` becomes `"4d6kh3"`, `"4d6kh4"` becomes `"4d6"`, and `"1d2-2+2d3+5"` becomes
`"1d2+2d3+3"`. Two players who type the same roll differently
therefore write the same string to a log.

Die sizes and the summed modifier are capped at 1000, as is the number of dice a single
roll may put on the table across all its pools.

## Errors

Every message names the offending input.

| Thrown | When |
|---|---|
| `SyntaxError` | The notation is malformed |
| `RangeError` | A count, die size, modifier, or the dice a roll puts on the table at once falls outside 1-1000, or a keep or drop clause names a number its pool cannot honor |
| `TypeError` | The notation is valid, but a mode does not fit it, or a critical was asked for with one; also a `d20` option on anything but a single d20, or with the wrong mode |

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `TypeError: advantage applies to a single die` | A mode was paired with `2d6`, `4d6kh3`, or `1d20+1d6`. | Apply the mode to the d20 test itself, then add the pool separately |
| `TypeError: a critical does not combine with advantage` | One roll asked for both. | Roll the d20 test with the mode, then roll the damage with `critical` |
| `SyntaxError` on notation that looks fine | A space inside a number, as in `1d6 4`. | Spaces are allowed around `d`, `k`, and the sign, nowhere else |
| `SyntaxError` on `3+1d6` | A roll starts with a pool, not a constant. | Write `1d6+3` |
| `SyntaxError` on `4d6k3` | A keep clause names its end. | Write `4d6kh3` or `4d6kl3` |
| The same roll logs as two different rows | The raw input was stored rather than `notation`. | Store the returned `notation`, which is canonical |
| A test fails intermittently | The roll used the default `Math.random`. | Pass `random` |

## Further reading

| File | What it is |
|---|---|
| [`NOTATION.md`](NOTATION.md) | The grammar this package reads, in full |

## Contributing

Issues and pull requests go to the
[local-dnd-character-sheet](https://github.com/dean-matt/local-dnd-character-sheet)
repository. Commits follow Conventional Commits under the `dice` scope.

## License

MIT
