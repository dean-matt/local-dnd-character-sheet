import { OpenAPIHono } from "@hono/zod-openapi";
import { backupCharactersDb, charactersDb, DATA_DIR, homebrewDb } from "./db/singleton.ts";
import { backgroundsRoutes } from "./routes/backgrounds.ts";
import { beastsRoutes } from "./routes/beasts.ts";
import { catalogRoutes } from "./routes/catalog.ts";
import { characterInventoryRoutes } from "./routes/character-inventory.ts";
import { characterPortraitRoutes } from "./routes/character-portrait.ts";
import { characterReferencesRoutes } from "./routes/character-references.ts";
import { characterSpellsRoutes } from "./routes/character-spells.ts";
import { charactersRoutes } from "./routes/characters.ts";
import { classesRoutes } from "./routes/classes.ts";
import { counterpartsRoutes } from "./routes/counterparts.ts";
import { derivedRoutes } from "./routes/derived.ts";
import { onAppError } from "./routes/errors.ts";
import { featsRoutes } from "./routes/feats.ts";
import { featuresRoutes } from "./routes/features.ts";
import { healthRoutes } from "./routes/health.ts";
import { homebrewBackgroundsRoutes } from "./routes/homebrew-backgrounds.ts";
import { homebrewClassesRoutes } from "./routes/homebrew-classes.ts";
import { homebrewDeitiesRoutes } from "./routes/homebrew-deities.ts";
import { homebrewFeatsRoutes } from "./routes/homebrew-feats.ts";
import { homebrewFeatureEffectsRoutes } from "./routes/homebrew-feature-effects.ts";
import { homebrewFileRoutes } from "./routes/homebrew-file.ts";
import { homebrewHistoryRoutes } from "./routes/homebrew-history.ts";
import { homebrewItemsRoutes } from "./routes/homebrew-items.ts";
import { homebrewMonstersRoutes } from "./routes/homebrew-monsters.ts";
import { homebrewOptionalFeaturesRoutes } from "./routes/homebrew-optional-features.ts";
import { homebrewRacesRoutes } from "./routes/homebrew-races.ts";
import { homebrewSkillsRoutes } from "./routes/homebrew-skills.ts";
import { homebrewSpellsRoutes } from "./routes/homebrew-spells.ts";
import { homebrewSubclassesRoutes } from "./routes/homebrew-subclasses.ts";
import { homebrewSubracesRoutes } from "./routes/homebrew-subraces.ts";
import { humanoidRacesRoutes } from "./routes/humanoid-races.ts";
import { itemsRoutes } from "./routes/items.ts";
import { optionalFeaturesRoutes } from "./routes/optional-features.ts";
import { pagesRoutes } from "./routes/pages.ts";
import { racesRoutes } from "./routes/races.ts";
import { refsRoutes } from "./routes/refs.ts";
import { rollsRoutes } from "./routes/rolls.ts";
import { searchRoutes } from "./routes/search.ts";
import { spellsRoutes } from "./routes/spells.ts";
import { summonsRoutes } from "./routes/summons.ts";

export const app = new OpenAPIHono();

app.onError(onAppError);

app.route("/", charactersRoutes(charactersDb, backupCharactersDb, homebrewDb, DATA_DIR));
app.route("/", characterPortraitRoutes(charactersDb));
app.route("/", pagesRoutes(charactersDb));
app.route("/", rollsRoutes(charactersDb));
app.route("/", derivedRoutes(charactersDb, DATA_DIR, homebrewDb));
app.route("/", featuresRoutes(charactersDb, DATA_DIR, homebrewDb));
app.route("/", optionalFeaturesRoutes(charactersDb, DATA_DIR, homebrewDb));
app.route("/", characterSpellsRoutes(charactersDb, DATA_DIR, homebrewDb));
app.route("/", characterInventoryRoutes(charactersDb, DATA_DIR, homebrewDb));
app.route("/", characterReferencesRoutes(charactersDb, DATA_DIR));
app.route(
  "/",
  homebrewHistoryRoutes(homebrewDb, DATA_DIR, (path, init) => app.request(path, init)),
);
app.route("/", homebrewFileRoutes(homebrewDb, DATA_DIR));
app.route("/", homebrewItemsRoutes(homebrewDb, charactersDb));
app.route("/", homebrewSpellsRoutes(homebrewDb, charactersDb));
app.route("/", homebrewBackgroundsRoutes(homebrewDb, charactersDb));
app.route("/", homebrewFeatsRoutes(homebrewDb, charactersDb));
app.route("/", homebrewRacesRoutes(homebrewDb, charactersDb));
app.route("/", homebrewClassesRoutes(homebrewDb, charactersDb));
app.route("/", homebrewSubclassesRoutes(homebrewDb, charactersDb, DATA_DIR));
app.route("/", homebrewSubracesRoutes(homebrewDb, charactersDb, DATA_DIR));
app.route("/", homebrewSkillsRoutes(homebrewDb, charactersDb, DATA_DIR));
app.route("/", homebrewDeitiesRoutes(homebrewDb, charactersDb));
app.route("/", homebrewOptionalFeaturesRoutes(homebrewDb, charactersDb));
app.route("/", homebrewMonstersRoutes(homebrewDb));
app.route("/", homebrewFeatureEffectsRoutes(homebrewDb));
app.route("/", spellsRoutes(DATA_DIR, homebrewDb));
app.route("/", itemsRoutes(DATA_DIR, homebrewDb));
app.route("/", racesRoutes(DATA_DIR, homebrewDb));
app.route("/", backgroundsRoutes(DATA_DIR));
app.route("/", featsRoutes(DATA_DIR));
app.route("/", beastsRoutes(DATA_DIR));
app.route("/", humanoidRacesRoutes(DATA_DIR));
app.route("/", summonsRoutes(DATA_DIR));
app.route("/", classesRoutes(DATA_DIR, homebrewDb));
app.route("/", searchRoutes(DATA_DIR, homebrewDb));
app.route("/", catalogRoutes(DATA_DIR));
app.route("/", refsRoutes(DATA_DIR, homebrewDb));
app.route("/", counterpartsRoutes(DATA_DIR));
app.route("/", healthRoutes(DATA_DIR));

app.doc("/openapi.json", {
  openapi: "3.1.0",
  info: { title: "local-dnd-character-sheet", version: "0.0.0" },
});
