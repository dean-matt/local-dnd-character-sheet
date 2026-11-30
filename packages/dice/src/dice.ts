/**
 * Dice notation parsing and rolling.
 *
 * `rollDice` is the only entry point. It returns every die from every pool, discarded
 * ones included, so the roll log shows the dice and not a bare total. Advantage and
 * disadvantage are legal only on notation whose first pool is a single die kept whole; the
 * pools after it, such as the `1d4` of `1d20+1d4`, roll once as written.
 * A critical rolls every pool a second time and leaves the modifier alone.
 */

type RolledDie = {
  faces: number;
  value: number;
  /** False for a die discarded by a keep clause, advantage, or disadvantage. */
  kept: boolean;
  /**
   * `-1` for a die in a subtracted pool, as the `1d4` of `2d6-1d4`. Signing the die lets
   * a log add the dice up and reach the same `total`.
   */
  sign: 1 | -1;
  /** What the die counts as where `lowDice` raised it; absent where it counts as `value`. */
  counts?: number;
};

type Roll = {
  total: number;
  dice: RolledDie[];
  modifier: number;
  /** The notation in canonical form, so spacing does not split the roll log. */
  notation: string;
  /**
   * Whether every pool was rolled a second time. `dice` alone cannot say: a `1d20` that
   * comes back with two dice is a critical or an advantage roll, and a stored roll cannot
   * be asked which.
   */
  critical: boolean;
  /** The mode the roll was made in, so a stored roll names it without counting its dice. */
  mode: RollMode;
  /** The option that added or replaced a d20, absent on a roll that used none. */
  reason?: D20Reason;
};

/**
 * A mode rather than notation: the sheet knows a roll is a d20 test before any notation
 * exists, and `2d20kh1` leaves the log unable to explain the second die.
 */
type RollMode = "normal" | "advantage" | "disadvantage";

/**
 * A d20 test the mode cannot express. Elven Accuracy needs advantage and rolls `dice`
 * d20s, keeping the best. Lucky needs `normal`, rolls an extra die, and `kept` picks the
 * index of the die that counts. Portent needs `normal` and takes `kept` as the die's value
 * in place of a roll, so the roller consumes no randomness.
 */
type D20Option =
  | { reason: "elven-accuracy"; dice: number }
  | { reason: "lucky"; kept: 0 | 1 }
  | { reason: "portent"; kept: number };

type D20Reason = D20Option["reason"];

type RollOptions = {
  mode?: RollMode;
  /** Applies only to a single d20, and never with a critical. */
  d20?: D20Option;
  /**
   * Rolls every pool a second time and adds the modifier once, as a critical hit does. An
   * option rather than notation for the same reason a mode is: doubling the string
   * `1d8+3` gives `2d8+6`, wrong by the modifier.
   */
  critical?: boolean;
  /**
   * With `critical`, the first copy of every pool counts at its maximum and only the second
   * is rolled, as a table that maxes the dice and adds a roll plays a critical hit.
   */
  maximumCritical?: boolean;
  /**
   * A feature that cheats the low end of a damage die, applied to the notation's first term
   * alone, a critical's second copy of it included, so the dice a later term adds are left as
   * rolled. Each kept die showing `atMost` or less is rerolled once with the new die kept, or, given `as`, counts as that number while its
   * `value` stays as rolled.
   */
  lowDice?: { atMost: number; as?: number };
  /**
   * Weapon dice a critical hit adds beyond its doubling: this many more of the first term's die,
   * rolled once and not doubled. Ignored without `critical`.
   */
  criticalDice?: number;
  /** Returns a float in [0, 1), like `Math.random`. Injected so tests are deterministic. */
  random?: () => number;
};

/** Bounds a single roll, so notation from upstream data cannot ask for a million dice. */
const MAX_COUNT = 1000;
const MAX_FACES = 1000;
const MAX_MODIFIER = 1000;

/**
 * One term of an already-lowercased notation: a dice pool with an optional keep or drop
 * clause, or a bare constant. Spaces may surround the operators but never split a number,
 * because `1d6 4` would otherwise become a d64. A keep clause names its end, because `k`
 * alone says neither highest nor lowest; a drop clause defaults to the lowest, so the
 * second `d` of `4d6d1` reads by position as a drop, not as another die separator. A
 * constant runs to the next operator or to the end, so the `1` of `1d` cannot pass for
 * one and the truncated die reports itself as malformed.
 */
const TERM =
  /\s*(?:(?<count>\d*)\s*d\s*(?<faces>\d+)(?:\s*k\s*(?<keep>[hl])\s*(?<keepCount>\d+)|\s*d\s*(?<drop>[hl]?)\s*(?<dropCount>\d+))?|(?<constant>\d+)(?=\s*[+-]|\s*$))\s*/y;

const OPERATOR = /([+-])/y;

type Keep = { high: boolean; count: number };

type DiceTerm = { sign: 1 | -1; count: number; faces: number; keep: Keep | null };

type ParsedDice = {
  terms: DiceTerm[];
  modifier: number;
  /** Every pool's dice counted together, which a critical doubles. */
  pooled: number;
};

type TermGroups = {
  count?: string;
  faces?: string;
  keep?: string;
  keepCount?: string;
  drop?: string;
  dropCount?: string;
  constant?: string;
};

function parseTerm(groups: TermGroups, sign: 1 | -1, notation: string): DiceTerm {
  const count = groups.count === undefined || groups.count === "" ? 1 : Number(groups.count);
  const faces = Number(groups.faces);

  if (count < 1 || count > MAX_COUNT) {
    throw new RangeError(`Dice count must be 1-${MAX_COUNT}: "${notation}"`);
  }
  if (!Number.isInteger(faces) || faces < 1 || faces > MAX_FACES) {
    throw new RangeError(`Die faces must be 1-${MAX_FACES}: "${notation}"`);
  }

  let keep: Keep | null = null;
  if (groups.keep !== undefined) {
    const keepCount = Number(groups.keepCount);
    if (keepCount < 1 || keepCount > count) {
      throw new RangeError(`Cannot keep ${keepCount} of ${count} dice: "${notation}"`);
    }
    keep = { high: groups.keep === "h", count: keepCount };
  } else if (groups.drop !== undefined) {
    const dropCount = Number(groups.dropCount);
    if (dropCount >= count) {
      throw new RangeError(`Cannot drop ${dropCount} of ${count} dice: "${notation}"`);
    }
    keep = { high: groups.drop !== "h", count: count - dropCount };
  }

  // A clause that discards nothing is no clause: `4d6kh4`, `4d6d0` and `4d6` are one
  // roll, so they take one row in the log and one answer from the advantage guard.
  return { sign, count, faces, keep: keep !== null && keep.count === count ? null : keep };
}

/**
 * Each constant is bounded on its own and not only in the sum, because two past the bound
 * cancel into a value neither the sum nor a double can represent: `1e19-9.99e18` loses
 * the 1 it should carry, and a pair of 400-digit constants cancels to `NaN`.
 */
function parseConstant(raw: string, notation: string): number {
  const constant = Number(raw);
  if (constant > MAX_MODIFIER) {
    throw new RangeError(`Modifier must be within ${MAX_MODIFIER}: "${notation}"`);
  }
  return constant;
}

function checkPooled(pooled: number, notation: string): void {
  if (pooled > MAX_COUNT) {
    throw new RangeError(
      `Cannot roll more than ${MAX_COUNT} dice at once, and this asks for ${pooled}: "${notation}"`,
    );
  }
}

function parseDice(notation: string): ParsedDice {
  // Collapsing each whitespace run leaves the grammar alone — `\s*` reads one space the
  // same as ten — and caps `TERM`'s backtracking, quadratic in a run's length on notation
  // that fails. `isRollable` reads every {@dice} argument, so homebrew chooses that input.
  const source = notation.trim().toLowerCase().replace(/\s+/g, " ");
  const terms: DiceTerm[] = [];
  let modifier = 0;
  let sign: 1 | -1 = 1;
  let index = 0;

  for (;;) {
    TERM.lastIndex = index;
    const match = TERM.exec(source);
    if (match === null || match.groups === undefined) {
      throw new SyntaxError(`Invalid dice notation: "${notation}"`);
    }
    index = TERM.lastIndex;

    const groups: TermGroups = match.groups;
    if (groups.constant === undefined) {
      terms.push(parseTerm(groups, sign, notation));
    } else if (terms.length === 0) {
      // `3-1d6` would canonicalize to `-1d6+3`, which the grammar rejects, so `notation`
      // would stop round-tripping. `3+1d6` round-trips and goes anyway: a roll starts with
      // a pool, rather than starting with one whenever the sign happens to allow it.
      throw new SyntaxError(`Dice notation must start with a die: "${notation}"`);
    } else {
      modifier += sign * parseConstant(groups.constant, notation);
    }

    if (index === source.length) break;

    OPERATOR.lastIndex = index;
    const operator = OPERATOR.exec(source);
    if (operator === null) {
      throw new SyntaxError(`Invalid dice notation: "${notation}"`);
    }
    index = OPERATOR.lastIndex;
    sign = operator[1] === "-" ? -1 : 1;
  }

  const pooled = terms.reduce((sum, term) => sum + term.count, 0);
  checkPooled(pooled, notation);
  if (Math.abs(modifier) > MAX_MODIFIER) {
    throw new RangeError(`Modifier must be within ${MAX_MODIFIER}: "${notation}"`);
  }

  return { terms, modifier, pooled };
}

/**
 * Rebuilt from the parsed terms, so a drop clause comes back as the keep clause it means,
 * and scattered constants as one trailing modifier.
 */
function canonical({ terms, modifier }: ParsedDice): string {
  const pools = terms
    .map(({ sign, count, faces, keep }, position) => {
      const operator = sign < 0 ? "-" : position === 0 ? "" : "+";
      const keptPart = keep === null ? "" : `k${keep.high ? "h" : "l"}${keep.count}`;
      return `${operator}${count}d${faces}${keptPart}`;
    })
    .join("");
  const modifierPart = modifier === 0 ? "" : `${modifier < 0 ? "-" : "+"}${Math.abs(modifier)}`;
  return `${pools}${modifierPart}`;
}

function markKept(dice: RolledDie[], keep: Keep | null): void {
  if (keep === null) {
    for (const die of dice) die.kept = true;
    return;
  }
  const ranked = [...dice].sort((a, b) => (keep.high ? b.value - a.value : a.value - b.value));
  ranked.forEach((die, rank) => {
    die.kept = rank < keep.count;
  });
}

/**
 * Whether the notation parses, which is what `rollDice` accepts in the default mode. A
 * caller rendering rules text can offer a roll only where one is possible without keeping
 * its own copy of the grammar and the bounds, and because the answer comes from parsing
 * it cannot drift from what `rollDice` uses.
 *
 * It says nothing about the options: a mode needs a single die, no keep clause and no
 * second pool, and a critical doubles the dice against the same bound, so
 * `isRollable("501d6")` is true where a critical `501d6` is not. A caller passing either
 * checks that itself.
 */
export function isRollable(notation: string): boolean {
  try {
    parseDice(notation);
    return true;
  } catch {
    return false;
  }
}

function checkD20(single: DiceTerm | undefined, d20: D20Option, mode: RollMode, notation: string) {
  if (single === undefined || single.count !== 1 || single.faces !== 20 || single.keep !== null) {
    throw new TypeError(`${d20.reason} applies to a single d20, not to "${notation}"`);
  }
  const needed = d20.reason === "elven-accuracy" ? "advantage" : "normal";
  if (mode !== needed) {
    throw new TypeError(`${d20.reason} needs ${needed}, not ${mode}: "${notation}"`);
  }
  if (
    d20.reason === "elven-accuracy" &&
    !(Number.isInteger(d20.dice) && d20.dice >= 3 && d20.dice <= 20)
  ) {
    throw new RangeError(`elven-accuracy dice must be 3-20, not ${d20.dice}: "${notation}"`);
  }
  if (d20.reason === "lucky" && d20.kept !== 0 && d20.kept !== 1) {
    throw new RangeError(`lucky kept must be 0 or 1, not ${d20.kept}: "${notation}"`);
  }
  if (
    d20.reason === "portent" &&
    !(Number.isInteger(d20.kept) && d20.kept >= 1 && d20.kept <= 20)
  ) {
    throw new RangeError(`portent kept must be 1-20, not ${d20.kept}: "${notation}"`);
  }
}

const BEST: Keep = { high: true, count: 1 };

/** One pool's dice for the mode or d20 option in force, with the discarded ones marked. */
function rollPool(
  term: DiceTerm,
  mode: RollMode,
  d20: D20Option | undefined,
  random: () => number,
): RolledDie[] {
  if (d20?.reason === "portent") {
    return [{ faces: 20, value: d20.kept, kept: true, sign: 1 }];
  }
  let pool = 2;
  let applied: Keep | null = BEST;
  if (d20?.reason === "elven-accuracy") pool = d20.dice;
  else if (d20 === undefined && mode === "normal") [pool, applied] = [term.count, term.keep];
  else if (d20 === undefined) applied = { high: mode === "advantage", count: 1 };

  const rolled: RolledDie[] = Array.from({ length: pool }, () => ({
    faces: term.faces,
    value: Math.floor(random() * term.faces) + 1,
    kept: true,
    sign: term.sign,
  }));
  markKept(rolled, applied);
  if (d20?.reason === "lucky") {
    for (const [index, die] of rolled.entries()) die.kept = index === d20.kept;
  }
  return rolled;
}

function cheatLow(
  pool: RolledDie[],
  { atMost, as }: NonNullable<RollOptions["lowDice"]>,
  random: () => number,
): RolledDie[] {
  return pool.flatMap((die) => {
    if (!die.kept || die.value > atMost) return [die];
    if (as !== undefined) return [{ ...die, counts: as }];
    const again = { ...die, value: Math.floor(random() * die.faces) + 1 };
    return [{ ...die, kept: false }, again];
  });
}

function rollCopy(
  term: DiceTerm,
  maximum: boolean,
  mode: RollMode,
  d20: D20Option | undefined,
  random: () => number,
): RolledDie[] {
  const pool = rollPool(term, mode, d20, random);
  return maximum ? pool.map((die) => (die.kept ? { ...die, value: die.faces } : die)) : pool;
}

/**
 * Rolls `notation`. Malformed notation throws a `SyntaxError`, a quantity out of bounds
 * a `RangeError`, and every message names the offending input.
 *
 * Advantage and disadvantage roll a second die and keep the higher or the lower, so both
 * appear in `dice`. The rules apply them only to a single die, so a mode paired with a
 * first pool of several dice or a keep clause is rejected rather than reinterpreted — a
 * `TypeError`, because the notation is valid and only the pairing is wrong.
 *
 * `d20` covers the tests a mode cannot say: a third die, a chosen die, a supplied die. It
 * pairs only with a single d20 and the mode it needs, and `reason` on the result names it.
 *
 * A critical pairs with no mode — doubling belongs to a damage roll and a mode to the d20
 * test that preceded it, so the pair names no roll anyone makes, and it is a `TypeError`
 * for the same reason. Each doubled pool resolves its own keep clause, so a critical
 * `4d6kh3` keeps three of four twice rather than six of eight, because doubling repeats
 * the roll the notation describes.
 */
export function rollDice(notation: string, options: RollOptions = {}): Roll {
  const {
    mode = "normal",
    critical = false,
    maximumCritical = false,
    lowDice,
    criticalDice = 0,
    d20,
    random = Math.random,
  } = options;
  const parsed = parseDice(notation);
  const { terms, modifier, pooled } = parsed;

  const [first] = terms;
  const single = terms.length === 1 ? first : undefined;
  if (mode !== "normal" && (first === undefined || first.count !== 1 || first.keep !== null)) {
    throw new TypeError(`${mode} applies to a single die, not to "${notation}"`);
  }
  if (critical && mode !== "normal") {
    throw new TypeError(`a critical does not combine with ${mode}: "${notation}"`);
  }
  if (d20 !== undefined) {
    if (critical)
      throw new TypeError(`a critical does not combine with ${d20.reason}: "${notation}"`);
    checkD20(single, d20, mode, notation);
  }
  const repeats = critical ? 2 : 1;
  const added = critical ? criticalDice : 0;
  checkPooled(pooled * repeats + added, notation);

  const dice = terms.flatMap((term, position) => {
    const pools = Array.from({ length: repeats }, (_, repeat) => {
      const pool = rollCopy(
        term,
        repeat === 0 && critical && maximumCritical,
        position === 0 ? mode : "normal",
        d20,
        random,
      );
      return lowDice && position === 0 ? cheatLow(pool, lowDice, random) : pool;
    }).flat();
    if (position > 0 || added === 0) return pools;
    const extra: RolledDie[] = Array.from({ length: added }, () => ({
      faces: term.faces,
      value: Math.floor(random() * term.faces) + 1,
      kept: true,
      sign: term.sign,
    }));
    return [...pools, ...(lowDice ? cheatLow(extra, lowDice, random) : extra)];
  });

  const total =
    dice.reduce((sum, die) => sum + (die.kept ? die.sign * (die.counts ?? die.value) : 0), 0) +
    modifier;
  return {
    total,
    dice,
    modifier,
    notation: canonical(parsed),
    critical,
    mode,
    ...(d20 && { reason: d20.reason }),
  };
}
