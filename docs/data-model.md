# Data model

Schemas live in code and are the source of truth:
`packages/content/src/schema.ts` for the catalog, `packages/api/src/db/characters.ts`
and `packages/api/src/db/homebrew.ts` for user data, and
`packages/character/src/definition.ts` and `state.ts` for what the `definition` and
`state` JSON columns hold. This describes the shape and the rules that are not visible in
a table definition.

## Shape

```mermaid
erDiagram
    characters ||--|| character_state : "current values"
    characters ||--o{ character_pages : "by position"
    characters ||--o{ roll_log : "last 200"
    characters ||--o{ undo_log : "last 50"
    characters }o--o{ spells : "by (name, source)"
    characters }o--o{ items : "by (name, source)"
    characters }o--o{ homebrew_items : "by id"

    characters {
        text id PK
        text name
        text edition "classic | one"
        int  level
        json definition
    }
    character_state {
        text character_id PK
        json state "hp, slots, conditions, resources"
    }
    spells {
        text name PK
        text source PK
        text edition
        int  level
    }
```

## Rules that are not in the schema

**Reference, never copy.** A character stores `{name: "Fireball", source: "PHB"}`, not the
spell. Rebuilding the catalog updates every character; copying would freeze it at creation.

**A reference can stop resolving when the pin moves.** Upstream renames a row, merges a
source or drops an entry, and the stored `(name, source)` names nothing. The sheet keeps
showing the stored name and source, marked unresolved; only the derived block answers 422,
for a class or race that does not resolve, since it cannot guess a hit die or a size. Typed
past the catalog at creation, a race takes source `Custom` and resolves nothing by design; a
class becomes homebrew with the hit die the player names. Each writes a `departures` entry. `GET /characters/{id}/references` checks every catalog
reference in a definition and its state, on demand, and names each miss by its field; a
magic variant misses where its base item no longer takes it. Where `tag_redirects` sends a miss to a row of the same table, the report
carries that row as `renamedTo`, and the sheet names it on the unresolved row without
showing it. Nothing rewrites the character: a redirect such as `Fighter|PHB` to
`Fighter|XPHB` changes edition, and that is the user's call.

**Homebrew is the exception.** Nothing else owns it, so `homebrew.db` stores full records
carrying source `HB`, merged with catalog rows at query time. A character holds one by
`id` and survives a rename. A `{@item My Sword|HB}` tag holds its `(name, source)`, `HB`
being a source like any other, and degrades to its display text after a rename. Because a
tag looks a row up by name, a homebrew name is unique within its kind and edition, ignoring
case; a tag names no edition, so it gets the classic row where both editions hold it.

**A homebrew background or feat's `json` reuses `backgroundRecordSchema`'s and
`featRecordSchema`'s entry shape** from `packages/catalog/src/character-options.ts` —
`name`, `source` and `entries`, with skill proficiencies, prerequisites and everything
else passthrough. The catalog and homebrew sides read the same fields either way, and a
row is written once and displayed, never edited field by field — the same reasoning
`homebrewItemSchema` and `spellEntrySchema` give.

**A homebrew race or class's `json` reuses its catalog record's entry shape**, from
`packages/catalog/src/race.ts` and `class.ts`, and requires what a derived block reads: a
class's `hd`, which `homebrew_classes.hit_die` derives from, and a race's `size` and
`speed`. A race's subraces are rows of their own, in `docs/homebrew-subraces.md`. A homebrew deity is a row of its own too,
keyed `(name, pantheon)`, in `docs/homebrew-deities.md`. So is an optional feature, with its feature types beside it, in `docs/homebrew-optional-features.md`. So is a monster, in `docs/homebrew-monsters.md`. A class's features live in `homebrew_class_features`, keyed `(class_id, level,
name)` and deleted with the class; the sheet lists those up to the character's level, an optional nullable `mechanics` column records what the sheet applies once the level is reached (a homebrew subclass's features and a homebrew race's or subrace's named `entries` nodes record it the same way, the latter in the node's own `mechanics` field), a write refusing a list `mechanicListSchema` rejects, the detail's level table links them as `{@classFeature Name|Class|HB|Level}`, and `/refs/resolve` answers that tag from this table. A class's resource tables live in `homebrew_class_resources`, one row per resource keyed `(class_id, name)` ignoring case and deleted with the class: its maximum at levels 1 to 20 (`null` where a level has no value, never the previous level's) and an optional `resets` of `short-rest`, `long-rest` or `none`, where an absent one is unspecified. `GET /homebrew/classes/{id}` returns them. A subclass is a row of its own, in `docs/homebrew-subclasses.md`. `race`, `subrace`, `levels[].class`, `levels[].subclass`, both
feat-grantor branches and an optional feature pick's class and subclass grantors accept a homebrew reference, so a delete refuses while one is held.

**A homebrew feat cannot be a `granted_optional_features` grantor.** That table lives in
`content.db`, generated wholesale and never migrated: no foreign key reaches a `homebrew.db`
row, and the `granted_by` CHECK is fixed at generation time. A homebrew feat's prose may
describe an outright grant, but nothing reads it structurally.

**The API enforces a homebrew reference, since the schema cannot.** SQLite's foreign keys
never see across `characters.db` and `homebrew.db`, separate files on separate connections.
Each `routes/homebrew-*.ts` scans every character's `definition` for the id a delete
names and refuses it, naming the characters holding it, rather than let it resolve to
nothing.

**A `homebrew_items` or `homebrew_spells` row's `json` holds the 5etools entry shape**,
not a shape of our own — `packages/catalog` defines it. One renderer then serves the
catalog and homebrew alike, `{@tag}` markup in homebrew text works by construction, and
the query-time merge with catalog rows is a union of like things. The schema accepts the
subset the content loaders and a renderer read — `name`, `source`, `entries`, and the few
fields each entity type derives a row column from — and passes every other field through
unvalidated. The homebrew editor holds the whole entry and writes back unchanged every
field its form has no control for, bar a weapon's or armor's own on a type change, so
homebrew needs none of the strict round trip `characterDefinitionSchema` gives a character.

**A merged list tells a homebrew row from a catalog row by shape, not by reading
`source`.** A catalog record carries `source` and no `id`; a homebrew record carries `id`
and `createdAt` and no top-level `source`. `GET /spells` returns a union of the two record
schemas, bounded by the `limit`, `offset` and `total` it carries.

**Four entities need more than `(name, source)` to identify them.** A feature is keyed
by the class that grants it and the level it arrives at — `(name, source, class_name,
class_source, level)`, and a subclass feature by the subclass as well. Without the class
and the level, `Ability Score Improvement` from `PHB` is one key over 63 rows, spread
across twelve classes and five levels, and a Fighter's sheet resolves to a Barbarian's
feature with nothing to show for it. These are the parts `{@classFeature}` and
`{@subclassFeature}` already carry, so the key is the tag. A subrace is the second,
keyed by its parent too — `(name, source, race_name, race_source)` — since `(name,
source)` collides three times across the 98 upstream writes. A deity is the third, keyed
by pantheon as well — held in `lookups.qualifier`, since Tier B shares one table. A card
is the fourth, keyed by the deck it belongs to, which is what `{@card}` names between the
two: `Balance` from `BMT` is a card in the Deck of Many Things and another in the Deck of
Many More Things. `entities.qualifier` holds it, for the same reason Tier B needs one.

**A subrace row is the race and the subrace merged, not a delta.** Upstream renders the
pair together and states the difference between "add to the race's field" and "replace
it" in the subrace's own `overwrite` map, which only a merge can act on; three dragonborn
subraces go further and revise `Breath Weapon`, a trait the parent alone carries, through
a `_versions` `_mod` that resolves against nothing until the two are one entry. So the
merge runs in the ETL, `subraces.race_name` is provenance rather than a join a reader has
to make, and the race's identity and printing history stay off the subrace — five `PHB` base
variants have no name of their own and would otherwise answer to their parent's. A
character stores the subrace's own pair and its race carries the other two parts of the
key, so those five are the subraces no character names.

**An optional feature's types live beside it.** 9 of 213 are offered under more than one
`featureType` — `Dueling` from `PHB` under all four fighting-style classes — so
`optional_feature_types` holds one row per type and `optional_features` stays keyed
`(name, source)`. A character referencing `Dueling` gets one row however many classes may
take it, and a picker filters by joining.

**An entitlement to optional features is a count, not a list.**
`class_optional_features` and `subclass_optional_features` hold how many options of a
type a level knows; `optional_feature_types` holds which options carry that type. Every
level that may pick carries a row, because upstream states the count either per level or
only at the levels it changes at — so the carry-forward happens in the ETL and a query is
an equality join. An absent row means the level may pick none.

**A grant with no level is the third table.** Four feats and `Superior Technique` grant
options outright, so `granted_optional_features` is keyed `(granted_by, name, source,
feature_type)` — `granted_by` naming the table the grantor is in, since an optional
feature grants as readily as a feat does. A character's total for a type is all three
tables summed, which [`optional-features.md`](optional-features.md) spells out; reading
the class side alone is short by whatever their feats granted.

**A spell's grantors are joins, not entities.** `spell_classes` collapses `sources.json`'s
`class` and `classVariant` into one fact. `spell_grants` resolves the `additionalSpells` of a
class, subclass, race, subrace, background, feat or optional feature — a spell or a filter
such as `level=0|class=Wizard` — at build time, one row per spell it may give, with the level
it arrives at. A grantor offering several blocks, which upstream writes as alternatives, tags each row with its block's index. Rewards go unread: the DM gives one, so no picker offers it. The player's pick
is character state, and names the row it was made for where a row other than the class or subclass offered it. A filter names no class source, so it reaches both editions and a picker filters on edition.

**Every content lookup filters on edition.** Both rulesets are present for every class,
spell, and lookup table. A query without an edition filter returns duplicates. The pool a
grant reaches is the exception: a character holding a 2014 feat picks from every option
carrying its type, so a total joins `optional_feature_types` unfiltered.

**A subclass carries its own edition, not its class's, and so does a feature.** 124 of
322 subclass rows and 75 of 1,441 subclass feature rows sit under a class variant of the
other edition, because a 2024 class offers the 2014 subclasses alongside its own — a
`one` Barbarian has four `one` subclasses and nine `classic` ones, and the 2024 Cleric's
Death Domain features are still `DMG` rows. So a picker offering only current material
filters on both `class_source` and `edition`, and one offering everything a character may
legally take filters on `class_source` alone. **Filtering a subclass or a feature on
`edition` alone returns the wrong set, not a smaller one.**

**A subclass is joined to its features by `short_name`.** A tag and a
`subclass_features` row both name the Berserker; the `subclasses` row is the Path of the
Berserker. `subclasses.short_name` carries the short form so the join is
`(short_name, source, class_name, class_source)` in SQL rather than a `json_extract` —
the same four parts the `subclasses` key uses, with the short name in place of the full one.
A character stores the full name, because it names a row rather than a join — the level's
own class carries the other two parts, and the short name keys the features instead.

**Overrides are sparse.** `characters.definition.overrides` keys each by the field's path
through the derived block, `speed.fly` naming one member of an object, and `deriveCharacter`
folds it into that field's `manual`. An absent key means the computed value applies. Writing
one leaves the computed value untouched; clearing it restores that value, not a remembered
old number. A key naming no field, or a value its field refuses, stays stored and unapplied.

**`name`, `edition` and `level` are recomputed, never accepted.** All three derive from
`characters.definition` on every write. A record's `raceSummary` and `classSummary` are
computed on read by `raceSummary()` and `classSummary()`, naming a homebrew race or class from
`homebrew.db` and reading `Homebrew` for a `homebrewId` no row holds.

**A preset page is one a `PRESET_PAGES` slug names**, which only the server marks and a new
page never takes; a write may delete it. Restoring resets the presets and their seeded order
in their own slots, recreating a deleted one after its seeded predecessor; written pages stay put.

**A page is an ordered list of blocks** — `section`, `value` (a derived field and its
breakdown), `list` (a filter, never a row snapshot) or `text` (`{@tag}` markup). An unknown
kind or a facet its source lacks is refused on write, and read as an `unknown` block a save keeps.

**Logs are pruned on insert**, in the same statement that writes the new row — nothing to schedule.
