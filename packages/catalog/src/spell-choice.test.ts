import { describe, expect, it } from "vitest";
import {
  blockLabels,
  eitherPicks,
  grantedSpellCosts,
  grantedSpellUses,
  offeredPicks,
} from "./index.ts";

const row = (...additionalSpells: unknown[]) => ({ additionalSpells });

describe("offeredPicks", () => {
  it("counts the picks under each level key at or below the level", () => {
    const savant = row({
      known: {
        "3": [{ choose: "level=0;1;2|class=Wizard" }, { choose: "level=0;1;2|class=Wizard" }],
        "5": [{ choose: "level=0;1;2;3|class=Wizard" }],
      },
    });
    expect(offeredPicks(savant, 2)).toEqual({
      cantrips: 0,
      spells: 0,
      learned: 0,
      alternatives: false,
    });
    expect(offeredPicks(savant, 5)).toEqual({
      cantrips: 0,
      spells: 3,
      learned: 3,
      alternatives: false,
    });
  });

  it("reads a pick naming level 0 alone as a cantrip, and a count beside it", () => {
    const arcana = row({ known: { "1": { _: [{ choose: "level=0|class=Wizard", count: 2 }] } } });
    expect(offeredPicks(arcana, 1)).toMatchObject({ cantrips: 2, spells: 0, learned: 0 });
  });

  it("reaches a pick nested under a frequency and counts the object form's count", () => {
    const nested = row({
      innate: { _: { daily: { "1": [{ choose: "level=1|class=Wizard" }] } } },
      prepared: { _: [{ choose: { from: ["blade ward|xphb"], count: 2 } }] },
    });
    expect(offeredPicks(nested, 1)).toMatchObject({ cantrips: 0, spells: 3, learned: 0 });
  });

  it("reads a list whose every name is marked a cantrip as a cantrip, as Scion of the Three's", () => {
    const scion = row({
      innate: {
        "3": [{ choose: { from: ["minor illusion|xphb#c", "blade ward|xphb#c"], count: 1 } }],
      },
    });
    expect(offeredPicks(scion, 3)).toMatchObject({ cantrips: 1, spells: 0 });
    const mixed = row({ known: { _: [{ choose: { from: ["light#c", "shield"] } }] } });
    expect(offeredPicks(mixed, 1)).toMatchObject({ cantrips: 0, spells: 1 });
  });

  it("offers none from an expanded list", () => {
    const expanded = row({ expanded: { s1: [{ choose: "level=1|class=Wizard" }] } });
    expect(offeredPicks(expanded, 20)).toMatchObject({ cantrips: 0, spells: 0 });
  });

  it("takes the largest of alternative blocks as a ceiling", () => {
    const initiate = row(
      { known: { _: [{ choose: "level=0|class=Cleric", count: 2 }] } },
      {
        known: { _: [{ choose: "level=0|class=Druid", count: 2 }] },
        innate: { _: [{ choose: "level=1|class=Druid" }] },
      },
    );
    expect(offeredPicks(initiate, 1)).toEqual({
      cantrips: 2,
      spells: 1,
      learned: 0,
      alternatives: true,
    });
  });
});

describe("a chosen alternative block", () => {
  const initiate = row(
    { name: "Cleric Spells", known: { _: [{ choose: "level=0|class=Cleric", count: 2 }] } },
    { known: { _: [{ choose: "level=1|class=Druid" }] } },
  );

  it("owes its own picks and no ceiling", () => {
    expect(offeredPicks(initiate, 1)).toEqual({
      cantrips: 2,
      spells: 0,
      learned: 0,
      alternatives: true,
    });
    expect(offeredPicks(initiate, 1, 1)).toEqual({
      cantrips: 0,
      spells: 1,
      learned: 1,
      alternatives: false,
    });
  });

  it("reads a block past the last as no choice", () => {
    expect(offeredPicks(initiate, 1, 5)).toEqual(offeredPicks(initiate, 1));
  });

  it("labels each block by its name, or its position where unnamed and naming no spell", () => {
    expect(blockLabels(initiate, new Map())).toEqual(["Cleric Spells", "Option 2"]);
    expect(blockLabels(row({ known: {} }), new Map())).toEqual([]);
  });

  it("labels an unnamed block by every spell it names, and a named block by its name", () => {
    const archer = row(
      { known: { "3": ["prestidigitation#c"] } },
      { known: { "3": ["druidcraft#c"] } },
    );
    expect(
      blockLabels(
        archer,
        new Map([
          [0, ["Prestidigitation"]],
          [1, ["Druidcraft"]],
        ]),
      ),
    ).toEqual(["Prestidigitation", "Druidcraft"]);
    const several = new Map([
      [0, ["Dancing Lights", "Light"]],
      [1, ["Guidance"]],
    ]);
    expect(blockLabels(archer, several)).toEqual(["Dancing Lights, Light", "Guidance"]);
    expect(blockLabels(initiate, several)).toEqual(["Cleric Spells", "Guidance"]);
  });
});

describe("eitherPicks", () => {
  it("counts the spell picks whose filter admits a cantrip too, and those a known key offers", () => {
    const lore = row({
      known: { "6": [{ choose: "level=0;1;2;3" }, { choose: "level=0;1;2;3|class=Cleric" }] },
      prepared: { "6": [{ choose: "level=1;2;3" }, { choose: "level=0|class=Wizard" }] },
    });
    expect(eitherPicks(lore, 5)).toEqual({ either: 0, learned: 0 });
    expect(eitherPicks(lore, 6)).toEqual({ either: 2, learned: 2 });
    expect(offeredPicks(lore, 6)).toMatchObject({ cantrips: 1, spells: 3 });
    const prepared = row({ prepared: { "6": [{ choose: "level=0;1;2;3", count: 2 }] } });
    expect(eitherPicks(prepared, 6)).toEqual({ either: 2, learned: 0 });
  });
});

describe("grantedSpellCosts", () => {
  it("costs each spell under a resource key in the block's resource, keyed by name and source", () => {
    const shadow = row({
      known: { "3": ["minor illusion#c"] },
      innate: { "3": { resource: { "2": ["darkness", "silence|XPHB"] } } },
      resourceName: "Ki",
    });
    expect(Object.fromEntries(grantedSpellCosts(shadow))).toEqual({
      "darkness|phb": { amount: 2, resource: "Ki" },
      "silence|xphb": { amount: 2, resource: "Ki" },
    });
  });

  it("reads the chosen block alone, and none until one is chosen", () => {
    const choice = row(
      { innate: { "3": { resource: { "1": ["darkness"] } } }, resourceName: "Ki" },
      { innate: { "3": { resource: { "2": ["silence"] } } }, resourceName: "Ki" },
    );
    expect(grantedSpellCosts(choice).size).toBe(0);
    expect([...grantedSpellCosts(choice, 1).keys()]).toEqual(["silence|phb"]);
  });

  it("costs nothing a block names no resource for", () => {
    expect(
      grantedSpellCosts(row({ innate: { "3": { resource: { "2": ["darkness"] } } } })).size,
    ).toBe(0);
  });
});

describe("grantedSpellUses", () => {
  it("counts each spell under a daily or rest key, a daily use returning on a long rest", () => {
    const drow = row({
      innate: {
        "3": { daily: { "1": ["faerie fire"] } },
        "5": { daily: { "1": ["darkness"] } },
      },
      known: { "1": { rest: { "1": ["misty step", "disguise self|XPHB"] } } },
    });
    expect(Object.fromEntries(grantedSpellUses(drow))).toEqual({
      "faerie fire|phb": { count: 1, reset: "long" },
      "darkness|phb": { count: 1, reset: "long" },
      "misty step|phb": { count: 1, reset: "short" },
      "disguise self|xphb": { count: 1, reset: "short" },
    });
  });

  it("reads the each-spell marker and the count from the key, and skips a spell left to a pick", () => {
    const features = row({
      innate: { _: { daily: { "2e": ["bestow curse"], "1": [{ choose: "level=1" }] } } },
    });
    expect(Object.fromEntries(grantedSpellUses(features))).toEqual({
      "bestow curse|phb": { count: 2, reset: "long" },
    });
  });

  it("reads the chosen block alone, and none until one is chosen", () => {
    const choice = row(
      { innate: { _: { daily: { "1": ["hex"] } } } },
      { innate: { _: { daily: { "1": ["bane"] } } } },
    );
    expect(grantedSpellUses(choice).size).toBe(0);
    expect([...grantedSpellUses(choice, 1).keys()]).toEqual(["bane|phb"]);
  });

  it("counts nothing for a spell cast at will or as a ritual", () => {
    expect(
      grantedSpellUses(row({ innate: { _: { will: ["light"], ritual: ["detect magic"] } } })).size,
    ).toBe(0);
  });
});
