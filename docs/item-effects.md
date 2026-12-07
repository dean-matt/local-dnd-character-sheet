# What using an item does

## To the character

`itemActivations.ts` (`packages/character/src`) keys an item's effect on its user by `(name,
source)`, in the mechanics a spell's ongoing effect records, and holds no upstream prose. Activate
on the row starts the effect as a named running effect in the state's `activeEffects`, with an
`item` ref where a spell's has a `spell` one, and spends what the use costs: a consumed item's
quantity, `charges` of the item's own count, or one of `uses` a rest returns, kept in the state's
`featureUses` under `itemUsesKey`. The effect, its spend and the quantity are one write and one undo
entry. It ends when the player ends it, with its rounds in an encounter, with a rest that outlasts it,
or, for gear that works only while worn, when the gear comes off.

A consumable the sheet records a heal or temporary hit points for (`consumableEffects.ts`) is
activated the same way: Activate lands the amount in the same write and undo entry as the use, the
turn mark and the roll. Such a row offers Activate and no Use; Use is for a consumable with no
recorded effect.

Scores a potion sets (`abilityScores`) count only where higher than the character's, the rule a worn
item's `ability.static` already follows. A record marked `printedSpeedWhileActive` holds back the
speed change its row prints until the effect runs: Boots of Speed double the walk only once
clicked. Without a record the row's printed bonuses apply as before.

A record whose `uses` has `byRound` draws the effect's rounds from a budget of `count` a rest, kept
in `featureUses` under `itemUsesKey`: Boots of Speed hold 100 rounds, which every activation shares.
The rounds an effect has run are added when it ends, by the player, by lapsing, by the encounter
ending or by a short rest, at least one a use, and the effect lapses when what is left runs out.
Outside an encounter no rounds pass and none are charged (#1794). A long rest returns the budget.

**The coverage report counts the rest.** `itemEffectOnUser` (`packages/catalog/src/item-effect.ts`)
matches an item with a sentence that names a duration and the user, with no saving throw forced on
another creature, no wait to use the item again and no time merely spent, or a sentence that
carries on from one naming the user ("This effect lasts 10 minutes."). The report counts each as an
`itemEffect` until a record or the `NARRATIVE` list in `itemActivations.ts` names it; a narrative
one lands on others, is a state the mechanics cannot say (invisibility, a form, a charm), a random
table or a creature the item becomes, or ends on a trigger the sheet does not watch. The pattern
misses an effect worded another way. An item that casts a spell has its effect through the spell,
so the pattern leaves it out.

## Spells an item casts

An equipped item's `attachedSpells` list its spells beside the spell's own row, and each carries
`itemCasts`: the item and its inventory index, the level it casts the spell at (a `name#level` marker, else the
spell's own), the save DC it prints when it prints one, and what a cast spends. `charges` spends the
key's count of the item's charges, `daily` and `rest` one of the casts their key counts (shared by the
spells under one key, one each under `1e`), and `will`, a bare list and the groups that print no
count cost nothing. A charge cost on an item that prints no charge count is free. Where the item
prints that a charge past the first raises the spell's level by one, as the wands of fireballs,
lightning bolts and magic missiles do, each extra charge is a cast of its own at one level more, up to
the cap the item prints or the charges it holds and level 9. A spell the
character picked carries the casts on its own entry. The cast dialog lists them first and the cast
applies as any cast does: concentration, a healing amount and an ongoing effect included.
