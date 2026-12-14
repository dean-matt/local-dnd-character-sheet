# local-dnd-character-sheet

A locally hosted website for creating, viewing, and interacting with D&D character
sheets. It runs entirely on your machine: a React frontend, a Hono API, and three SQLite
databases, with rules data read from the
[5etools](https://github.com/5etools-mirror-3/5etools-src) project. **Nothing is hosted
and no game content is redistributed here** — you fetch the rules data yourself, and the
app binds to `127.0.0.1` only.

## Prerequisites

- [Node.js](https://nodejs.org) 24 or newer — the version in `.node-version`
- [pnpm](https://pnpm.io) 12 or newer, most easily via `corepack enable`
- [typos](https://github.com/crate-ci/typos) for spellchecking — a standalone binary,
  not an npm package
  - macOS: `brew install typos-cli`
  - Windows: `scoop install typos`, or `cargo install typos-cli`
  - Linux: `cargo install typos-cli`, or your distribution's package
- `git`, which `pnpm content:sync` shells out to
- About 200 MB of disk for the fetched data and the generated catalog

Windows, macOS and Linux are all supported. `better-sqlite3` ships prebuilt binaries, so
no compiler toolchain is needed on any of them.

## Getting started

The app runs from a clone of this repository. No package or hosted build is published.

```bash
# One time
git clone https://github.com/dean-matt/local-dnd-character-sheet.git
cd local-dnd-character-sheet
corepack enable
pnpm install
pnpm content:sync    # fetches ~109 MB of 5etools data — takes a few minutes
pnpm content:build   # builds data/content/

# Every time
pnpm dev             # api on 127.0.0.1:8787, web on 127.0.0.1:5173
```

`pnpm content:sync` clones the upstream repository at the tag pinned in
`content.manifest.json`, copies the data into `vendor/5etools/`, and writes
`content.lock.json` with a hash of every file. That directory is gitignored: the rules
text is copyrighted by Wizards of the Coast and is never committed here. See
[`NOTICE`](NOTICE).

Both ports are pinned and the dev servers refuse to start if something else holds them —
free the port rather than letting it move, since the Vite proxy targets 8787 by name.

`pnpm dev` also creates `data/characters.db` and `data/homebrew.db` if they are missing
and brings each to its latest migration — no separate setup step for either.

## Common commands

```bash
# Run
pnpm dev             # api + web together
pnpm build           # production build of every package

# Content
pnpm content:sync            # fetch the pinned upstream tag
pnpm content:sync --verify   # check vendor/ against content.lock.json
pnpm content:sync --tag v2.40.0   # move to a different upstream tag
pnpm content:build           # rebuild data/content/ from vendor/

# Database
pnpm db:studio       # visual editor for characters.db
pnpm db:generate     # generate a migration from schema changes
pnpm db:migrate      # apply pending migrations without starting the api

# Check
pnpm check           # everything below, in order — what CI runs
pnpm typecheck       # tsc --build across the workspace
pnpm lint            # biome check
pnpm lint:fix        # biome check --write
pnpm spell           # typos
pnpm deadcode        # knip — unused files, exports, dependencies
pnpm test            # vitest — unit and repo fences
pnpm test:e2e        # playwright — boots its own servers on scratch data
pnpm test:e2e:ui     # playwright in watch mode

# Audit, needs vendor/ so it is not part of pnpm check
pnpm tags:audit      # every {@tag} in the vendored data, against the parser
pnpm tags:audit <dir>   # or a subset of it
```

## Project structure

```
packages/rules      5e rules arithmetic
packages/dice       Dice notation parsing and rolling
packages/tags       {@tag} markup parser
packages/character  Zod schemas for a character's definition and state
packages/catalog    Zod schemas for a catalog row in the 5etools entry shape
packages/content    ETL that turns 5etools JSON into content.db
packages/api        Hono API, Drizzle schemas, OpenAPI spec
packages/web        React app
docs/               reference documentation
tests/              document shape and comment policy fences
vendor/5etools/     fetched upstream data, gitignored
data/               the three SQLite databases, gitignored
```

[`CLAUDE.md`](CLAUDE.md) carries the working agreement and is kept current with the tree.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `No content.lock.json` | The data has never been fetched. | `pnpm content:sync` |
| `vendor/ does not match content.lock.json` | An interrupted fetch, or files edited by hand. | `pnpm content:sync` |
| `content.manifest.json pins X, content.lock.json Y` | The pinned tag moved without a fetch. | `pnpm content:sync` |
| `pnpm check` fails with `typos not installed` | The spellchecker is a separate binary. | `brew install typos-cli` |
| `Error: Could not locate the bindings file` | `better-sqlite3` was built for a different Node major. | `pnpm rebuild better-sqlite3` |
| Port 5173 or 8787 already in use | An earlier dev server is still running. | macOS/Linux `lsof -ti tcp:8787 \| xargs kill`; Windows `npx kill-port 8787` |
| `The catalog was built from a different schema` | `schema.ts` changed since the last build, by a pull or a branch switch. | `pnpm content:build` |
| Empty search results after a rebuild | The catalog was rebuilt but never populated. | Check `SELECT * FROM meta` in `data/content/$(cat data/content/current)` |

## Further reading

| File | What it is |
|---|---|
| [`CLAUDE.md`](CLAUDE.md) | Working agreement for agents and contributors |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Why every fence in this repository exists, and how to work here |
| [`NOTICE`](NOTICE) | Licensing, and why game content is not committed |
| [`docs/architecture.md`](docs/architecture.md) | Request flow, the three databases, content tiers, deliberate absences |
| [`docs/code-organization.md`](docs/code-organization.md) | Where code goes inside a package, and when to split a file |
| [`docs/data-model.md`](docs/data-model.md) | Character schema, overrides, references |
| [`docs/5etools-data.md`](docs/5etools-data.md) | Editions, `_copy` inheritance, tag markup |
| [`docs/class-tables.md`](docs/class-tables.md) | Class resource tables, what the ETL takes from them, and resource counters |
| [`docs/optional-features.md`](docs/optional-features.md) | Optional-feature counts per level, and how the three tables sum |
| [`docs/items.md`](docs/items.md) | The four item arrays, magic variants, and attunement |
| [`docs/item-effects.md`](docs/item-effects.md) | What using an item does to the character, which items the coverage report counts, and the spells an item casts |
| [`docs/item-ammunition.md`](docs/item-ammunition.md) | An item's range, the ammunition an attack lists, and the pieces fired and not yet recovered |
| [`docs/item-skills.md`](docs/item-skills.md) | The skill proficiencies and expertise a homebrew item grants, and when they count |
| [`docs/homebrew-skills.md`](docs/homebrew-skills.md) | How a character and an item cite a homebrew skill, and why a rename or delete is refused |
| [`docs/homebrew-subclasses.md`](docs/homebrew-subclasses.md) | How a homebrew subclass names its class, takes its edition, and merges into a class's subclass list |
| [`docs/homebrew-deities.md`](docs/homebrew-deities.md) | How a homebrew deity is keyed by name and pantheon, held by a character, and merged into search |
| [`docs/homebrew-feature-effects.md`](docs/homebrew-feature-effects.md) | How a table rules a catalog feature's mechanics, keyed `(name, source)`, and edits the ruling from the feature's detail |
| [`docs/homebrew-optional-features.md`](docs/homebrew-optional-features.md) | How a homebrew optional feature lists its feature types, keeps a name unique within each, and merges into search |
| [`docs/homebrew-monsters.md`](docs/homebrew-monsters.md) | How a homebrew monster takes its edition, keeps a name unique within it, and merges into search |
| [`docs/homebrew-subraces.md`](docs/homebrew-subraces.md) | How a homebrew subrace names its race, takes its edition, and merges into a race's subrace list |
| [`docs/item-ability-picks.md`](docs/item-ability-picks.md) | How an item stores what the wearer picks: an ability score, a proficiency or a language, and when it grants |
| [`docs/fluff.md`](docs/fluff.md) | `fluff-*.json`, the `hasFluff` promise, and how a subrace or a subclass is keyed |
| [`docs/reversibility.md`](docs/reversibility.md) | Every decision the app stores, where it is written, and how it is reversed |
| [`docs/test-waits.md`](docs/test-waits.md) | How a web test waits for the app to settle, and what review checks that no test can |
| [`docs/review-lenses.md`](docs/review-lenses.md) | What a review here adds to the plugin's lenses, and the invariants no test asserts |
| [`docs/workflow.md`](docs/workflow.md) | What is true of working an issue here: `vendor/` checks, worktree links, protected paths |
| [`docs/reviving.md`](docs/reviving.md) | Getting back to a running app after a long gap |
| [`docs/mockup/README.md`](docs/mockup/README.md) | The interactive UI mockup explored ahead of `packages/web`, and its live link |
| [`docs/design-tokens.md`](docs/design-tokens.md) | The Tailwind theme tokens for color, type, spacing, radius and motion, and the dense register they encode |

## Contributing

Work is tracked in GitHub issues, grouped into milestones that follow the build order.
Cut a branch for an issue with `git switch -c <type>/<number>-<slug>`.

Direct pushes to `main` are rejected — everything lands through a pull request. Commits
follow Conventional Commits, checked by `commitlint` on the commit-msg hook.

Full conventions and the reasoning behind them: [`CONTRIBUTING.md`](CONTRIBUTING.md).

### Feedback

[Start a Feedback discussion](https://github.com/dean-matt/local-dnd-character-sheet/discussions/new?category=feedback)
to report a problem or suggest a change; the app's top bar links to the same form. Posting needs a GitHub account.
