import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { insertCharacter } from "../db/queries/characters.ts";
import { openTestDatabases } from "../db/testDatabases.ts";
import { charactersRoutes } from "./characters.ts";
import { homebrewFeatsRoutes } from "./homebrew-feats.ts";
import { baseDefinition, ironbound, json } from "./homebrewFixtures.ts";

describe("homebrewFeatsRoutes", () => {
  let opened: ReturnType<typeof openTestDatabases>;
  let routes: ReturnType<typeof homebrewFeatsRoutes>;

  beforeEach(() => {
    opened = openTestDatabases();
    routes = homebrewFeatsRoutes(opened.homebrewDb, opened.charactersDb);
  });

  afterEach(() => {
    opened.charactersDb.$client.close();
    opened.homebrewDb.$client.close();
  });

  describe("feats", () => {
    it("lists no feats before any are created", async () => {
      const res = await routes.request("/homebrew/feats");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual([]);
    });

    it("creates a feat, stamping source and generating an id", async () => {
      const res = await routes.request("/homebrew/feats", json({ ...ironbound(), source: "PHB" }));
      expect(res.status).toBe(201);

      const body = await res.json();
      expect(typeof body.id).toBe("string");
      expect(body.json.source).toBe("HB");
      expect(body).toMatchObject({ name: "Ironbound", edition: "one" });
    });

    it("rejects a feat missing a required field, naming which one failed", async () => {
      const res = await routes.request("/homebrew/feats", json({ edition: "one" }));
      expect(res.status).toBe(400);
      const body = await res.json();
      const issues = JSON.parse(body.error.message);
      expect(issues).toContainEqual(expect.objectContaining({ path: ["name"] }));
    });

    it("keeps the mechanics a feat records and refuses a kind the sheet cannot apply", async () => {
      const mechanics = [{ kind: "bonus", target: "initiative", value: 5 }];
      const res = await routes.request("/homebrew/feats", json(ironbound({ mechanics })));
      expect(res.status).toBe(201);
      expect((await res.json()).json.mechanics).toEqual(mechanics);

      const bad = await routes.request(
        "/homebrew/feats",
        json(ironbound({ name: "Other", mechanics: [{ kind: "levitate" }] })),
      );
      expect(bad.status).toBe(400);
    });

    it("reads a feat it just created", async () => {
      const created = await (await routes.request("/homebrew/feats", json(ironbound()))).json();

      const res = await routes.request(`/homebrew/feats/${created.id}`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(created);
    });

    it("404s reading, updating or deleting an id that does not exist", async () => {
      expect((await routes.request("/homebrew/feats/missing")).status).toBe(404);

      const putRes = await routes.request("/homebrew/feats/missing", {
        ...json(ironbound()),
        method: "PUT",
      });
      expect(putRes.status).toBe(404);

      expect((await routes.request("/homebrew/feats/missing", { method: "DELETE" })).status).toBe(
        404,
      );
    });

    it("renames a feat, keeping its id", async () => {
      const created = await (await routes.request("/homebrew/feats", json(ironbound()))).json();

      const res = await routes.request(`/homebrew/feats/${created.id}`, {
        ...json(ironbound({ name: "Ironbound II" })),
        method: "PUT",
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toMatchObject({ id: created.id, name: "Ironbound II" });
    });

    it("refuses to rename a held feat a spell was picked for, naming the character", async () => {
      const created = await (await routes.request("/homebrew/feats", json(ironbound()))).json();
      const druidcraft = { name: "Druidcraft", source: "XPHB" };
      const character = insertCharacter(opened.charactersDb, {
        id: "1",
        definition: baseDefinition({
          feats: [{ ref: { homebrewId: created.id } }],
          spells: [
            {
              ref: druidcraft,
              prepared: false,
              pickedFor: { kind: "feat", ref: { name: "Ironbound", source: "HB" } },
            },
          ],
        }),
      });
      insertCharacter(opened.charactersDb, {
        id: "2",
        definition: baseDefinition({
          name: "Holds it, picked nothing",
          feats: [{ ref: { homebrewId: created.id } }],
        }),
      });
      const put = (body: unknown) =>
        routes.request(`/homebrew/feats/${created.id}`, { ...json(body), method: "PUT" });

      const res = await put(ironbound({ name: "Ironbound II" }));
      expect(res.status).toBe(409);
      expect((await res.json()).characters).toEqual([{ id: character.id, name: character.name }]);
      const stored = await (await routes.request(`/homebrew/feats/${created.id}`)).json();
      expect(stored.name).toBe("Ironbound");

      expect((await put(ironbound({ entries: ["Changed."] }))).status).toBe(200);
    });

    it("deletes a feat, after which it 404s", async () => {
      const created = await (await routes.request("/homebrew/feats", json(ironbound()))).json();

      expect(
        (await routes.request(`/homebrew/feats/${created.id}`, { method: "DELETE" })).status,
      ).toBe(204);
      expect((await routes.request(`/homebrew/feats/${created.id}`)).status).toBe(404);
    });

    it("refuses to delete a feat a character references, naming the character", async () => {
      const created = await (await routes.request("/homebrew/feats", json(ironbound()))).json();
      const character = insertCharacter(opened.charactersDb, {
        id: "1",
        definition: baseDefinition({ feats: [{ ref: { homebrewId: created.id } }] }),
      });

      const res = await routes.request(`/homebrew/feats/${created.id}`, { method: "DELETE" });
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.characters).toEqual([{ id: character.id, name: character.name }]);

      expect((await routes.request(`/homebrew/feats/${created.id}`)).status).toBe(200);

      const sheet = charactersRoutes(opened.charactersDb, () => {}, opened.homebrewDb, tmpdir());
      expect((await sheet.request(`/characters/${character.id}`)).status).toBe(200);
    });
  });
});
