/**
 * What each file under `tests/fixtures/5etools/` keeps of its upstream counterpart.
 *
 * Read by `build.ts`, which copies the named entries, fields and columns out of
 * `vendor/` verbatim. Nothing here is a value: an entry is addressed by identity,
 * a column by its upstream label. The exception is an `Override` — a `set` field or
 * an invented element — which carries a value upstream does not have and says why.
 *
 * Adding coverage means naming another entry or field here and rebuilding, never
 * editing the JSON. A name upstream no longer carries fails the build.
 */

import type { Selection } from "./select.ts";

export type Fixture = { file: string; keep: Selection };

const BOOK_FIELDS = ["name", "id", "source", "group", "published"];

const MONSTER_FIELDS = [
  "name",
  "source",
  "page",
  "size",
  "type",
  "alignment",
  "ac",
  "hp",
  "speed",
  "cr",
  "action",
];

/** What a stat block's lines read beyond `MONSTER_FIELDS`, on a monster that has each. */
const STAT_BLOCK_FIELDS = [
  "str",
  "dex",
  "con",
  "int",
  "wis",
  "cha",
  "skill",
  "senses",
  "passive",
  "languages",
];

const CLASS_FIELDS = [
  "name",
  "source",
  "page",
  "edition",
  "hd",
  "spellcastingAbility",
  "casterProgression",
  "classTableGroups",
  "classFeatures",
];

const CLERIC_SLOT_COLS = [
  "{@filter 1st|spells|level=1|class=Cleric}",
  "{@filter 2nd|spells|level=2|class=Cleric}",
];

const SPELL_FIELDS = [
  "name",
  "source",
  "page",
  "level",
  "school",
  "time",
  "range",
  "components",
  "duration",
  "entries",
];

/**
 * The items `ITEM_ADVANTAGES` names, kept to a name and a source: an item with
 * `hasFluffImages` would need a fluff entry for nothing the test reads.
 * `item-advantage.test.ts` holds this list and the mapping in step.
 */
const ADVANTAGE_ITEMS = [
  "Mantle of Spell Resistance|DMG",
  "Scarab of Protection|DMG",
  "Staff of the Magi|DMG",
  "Mantle of Spell Resistance|XDMG",
  "Ring of Spell Turning|XDMG",
  "Scarab of Protection|XDMG",
  "Staff of the Magi|XDMG",
  "Ring of Spell Turning|DMG",
  "Ebonbane|RHW",
  "Nepenthe|VRGR",
  "Nether Scroll of Azumar|CM",
  "Robe of the Archmagi|DMG",
  "Robe of the Archmagi|XDMG",
  "Spellguard Shield|DMG",
  "Spellguard Shield|XDMG",
  "Black Dragon Scale Mail|DMG",
  "Blue Dragon Scale Mail|DMG",
  "Brass Dragon Scale Mail|DMG",
  "Bronze Dragon Scale Mail|DMG",
  "Copper Dragon Scale Mail|DMG",
  "Gold Dragon Scale Mail|DMG",
  "Green Dragon Scale Mail|DMG",
  "Red Dragon Scale Mail|DMG",
  "Silver Dragon Scale Mail|DMG",
  "White Dragon Scale Mail|DMG",
  "Black Dragon Scale Mail|XDMG",
  "Blue Dragon Scale Mail|XDMG",
  "Brass Dragon Scale Mail|XDMG",
  "Bronze Dragon Scale Mail|XDMG",
  "Copper Dragon Scale Mail|XDMG",
  "Gold Dragon Scale Mail|XDMG",
  "Green Dragon Scale Mail|XDMG",
  "Red Dragon Scale Mail|XDMG",
  "Silver Dragon Scale Mail|XDMG",
  "White Dragon Scale Mail|XDMG",
  "Dragonguard|LMoP",
  "Dragonguard|PaBTSO",
  "Dragonstaff of Ahghairon|WDH",
  "Amulet of Protection from Turning|TftYP",
  "Lost Crown of Besilmer|PotA",
  "Bracers of Celerity|PaBTSO",
  "Obsidian Flint Dragon Plate|BGDIA",
  "Necklace of Adaptation|XDMG",
  "Periapt of Health|XDMG",
  "Necklace of Adaptation|DMG",
  "Survival Mantle|VGM",
  "Ventilating Lungs|ERLW",
  "Blanket|XPHB",
  "Belt of Dwarvenkind|DMG",
  "Belt of Dwarvenkind|XDMG",
  "Demon Armor|DMG",
  "Shrieking Greaves|BMT",
  "Amethyst Lodestone|FTD",
  "Infernal Amulet|CoA",
  "Greater Silver Sword|MTF",
  "Mindguard Crown|PaBTSO",
  "Boots of Elvenkind|DMG",
  "Boots of Elvenkind|XDMG",
  "Cloak of the Bat|DMG",
  "Cloak of the Bat|XDMG",
  "Cloak of Elvenkind|XDMG",
  "Kagonesti Forest Shroud|DSotDQ",
  "Shadowfell Brand Tattoo|TCE",
  "Cloak of Elvenkind|DMG",
  "Piwafwi (Cloak of Elvenkind)|OotA",
  "Piwafwi of Fire Resistance|OotA",
  "Shard of the Ise Rune|SKT",
  "Winter Camouflage|FRHoF",
  "Eyes of the Eagle|DMG",
  "Eyes of the Eagle|XDMG",
  "Knave's Eye Patch|WDH",
  "Robe of Eyes|DMG",
  "Robe of Eyes|XDMG",
  "Watchful Helm|CM",
  "Rod of Alertness|DMG",
  "Rod of Alertness|XDMG",
  "Sentinel Shield|DMG",
  "Sentinel Shield|XDMG",
  "Ioun Stone, Awareness|XDMG",
  "Sorcerous Spyglass|XMtS",
  "Verminshroud (Dormant)|EGW",
  "Danoth's Visor (Dormant)|EGW",
  "Eyes of Minute Seeing|DMG",
  "Eyes of Minute Seeing|XDMG",
  "Stonespeaker Crystal|OotA",
  "Goggles of Object Reading|EGW",
  "Talisman of the Sphere|XDMG",
  "Ring of Truth Telling|WDH",
  "Grovelthrash (Dormant)|EGW",
  "Sword of Zariel|BGDIA",
  "The Bloody End (Dormant)|EGW",
  "Far Gear|AI",
  "Pirate's Cutlass|XMtS",
  "Dread Helm|XDMG",
  "Quarterstaff of the Acrobat|XDMG",
  "Wayfarer's Boots|BGG",
  "Bob|ToA",
  "Prying Blade|XMtS",
  "Pole|XPHB",
  "Amulet of Duplicity|CoA",
  "Teeth of Dahlver-Nar|TCE",
  "Book of Exalted Deeds|DMG",
  "Book of Exalted Deeds|XDMG",
  "Book of Vile Darkness|DMG",
  "Black Dragon Mask|HotDQ",
  "Blue Dragon Mask|RoTOS",
  "Green Dragon Mask|RoTOS",
  "Red Dragon Mask|RoTOS",
  "White Dragon Mask|RoTOS",
  "Orb of the Veil|EGW",
  "Elder Cartographer's Glossography|AI",
  "Akmon, Hammer of Purphoros|MOT",
  "Baba Yaga's Mortar and Pestle|TCE",
  "Infiltrator's Key (Dormant)|EGW",
  "Costume|XPHB",
  "Cultist's Robe|HotB",
  "Garb of Light and Shadow|FRHoF",
  "Genie Robe|FRHoF",
  "Crowbar|PHB",
  "Crowbar|XPHB",
  "Magnifying Glass|PHB",
  "Magnifying Glass|XPHB",
  "Military Saddle|PHB",
  "Military Saddle|XPHB",
  "Rope of Climbing|DMG",
  "Rope of Climbing|XDMG",
  "Whelm|DMG",
  "Oathbow|DMG",
  "Javelin of Backbiting|TftYP",
  "Spear of Backbiting|TftYP",
  "Tloques' Berserker Battleaxe|TftYP",
  "Dyrrn's Tentacle Whip|ERLW",
  "Tidecaller Trident|BMT",
  "Ring of Air Elemental Command|DMG",
  "Ring of Earth Elemental Command|DMG",
  "Ring of Fire Elemental Command|DMG",
  "Ring of Water Elemental Command|DMG",
  "Ring of Elemental Command (Air)|XDMG",
  "Ring of Elemental Command (Earth)|XDMG",
  "Ring of Elemental Command (Fire)|XDMG",
  "Ring of Elemental Command (Water)|XDMG",
].map((id) => ({ id, fields: ["name", "source", "entries"] }));

/** The ones of those that are a `_copy` of another item, which stay a copy so the loader resolves them. */
const ADVANTAGE_COPIES = [
  "Verminshroud (Awakened)|EGW",
  "Verminshroud (Exalted)|EGW",
  "Danoth's Visor (Awakened)|EGW",
  "Danoth's Visor (Exalted)|EGW",
  "Grovelthrash (Awakened)|EGW",
  "Grovelthrash (Exalted)|EGW",
  "The Bloody End (Awakened)|EGW",
  "The Bloody End (Exalted)|EGW",
  "Dread Helm|WttHC",
  "Book of Vile Darkness (Variant)|KftGV",
  "Infiltrator's Key (Awakened)|EGW",
  "Infiltrator's Key (Exalted)|EGW",
].map((id) => ({ id, fields: ["name", "source", "_copy"] }));

/**
 * The magic variants `ITEM_ADVANTAGES` names, with two entries sharing each of the names
 * listed twice. Their `hasFluffImages` stays out for the reason `ADVANTAGE_ITEMS`' does.
 */
const ADVANTAGE_VARIANTS = [
  "Feywrought Armor",
  "Gloomwrought Armor",
  "Demon Armor",
  "Mind Carapace Armor",
  "Zephyr Armor",
  "Oathbow",
  "Berserker Axe",
  "Berserker Axe",
  "Demonbone Polearm",
  "Stygian Spear",
  "Sword of Retribution",
  "Sword of Vengeance",
  "Sword of Vengeance",
  "Bloodseeker Ammunition",
].map((id) => ({ id, fields: ["name", "type", "requires", "inherits"] }));

export const FIXTURES: Fixture[] = [
  {
    file: "data/actions.json",
    keep: { within: { action: { items: ["Dash|PHB", "Dash|XPHB"] } } },
  },
  {
    file: "data/adventure/adventure-hotb.json",
    keep: { within: { data: { items: [{ id: 0, within: { entries: { items: [0] } } }] } } },
  },
  {
    file: "data/adventure/adventure-lmop.json",
    keep: { within: { data: { items: [{ id: 0, within: { entries: { items: [0] } } }] } } },
  },
  {
    file: "data/adventure/adventure-wtthc.json",
    keep: { within: { data: { items: [{ id: 0, within: { entries: { items: [0] } } }] } } },
  },
  {
    file: "data/adventures.json",
    keep: {
      within: {
        adventure: {
          items: [
            { id: "Lost Mine of Phandelver|LMoP|LMoP", fields: BOOK_FIELDS },
            { id: "Heroes of the Borderlands|HotB|HotB", fields: BOOK_FIELDS },
            {
              id: "Stranger Things: Welcome to the Hellfire Club|WttHC|WttHC",
              fields: BOOK_FIELDS,
            },
          ],
        },
      },
    },
  },
  {
    file: "data/backgrounds.json",
    keep: {
      within: {
        background: {
          items: [
            {
              id: "Acolyte|PHB",
              fields: [
                "name",
                "source",
                "page",
                "srd",
                "basicRules",
                "skillProficiencies",
                "entries",
              ],
            },
            { id: "Baldur's Gate Acolyte|BGDIA", fields: ["name", "source", "page", "_copy"] },
            {
              id: "Criminal|PHB",
              fields: ["name", "source", "page", "basicRules", "skillProficiencies", "entries"],
            },
            {
              id: "Variant Criminal (Spy)|PHB",
              fields: ["name", "source", "page", "basicRules", "_copy"],
            },
            { id: "Augen Trust (Spy)|EGW", fields: ["name", "source", "page", "_copy"] },
            "Acolyte|XPHB",
          ],
        },
      },
    },
  },
  {
    file: "data/fluff-backgrounds.json",
    keep: {
      within: {
        backgroundFluff: {
          items: [
            "Acolyte|PHB",
            "Baldur's Gate Acolyte|BGDIA",
            "Criminal|PHB",
            "Variant Criminal (Spy)|PHB",
            "Augen Trust (Spy)|EGW",
            "Acolyte|XPHB",
          ],
        },
      },
    },
  },
  {
    file: "data/bastions.json",
    keep: {
      within: { facility: { items: ["Ancient Altar|RHW|9", "Arcane Study|XDMG|5"] } },
    },
  },
  {
    // Neither kept facility carries `hasFluff`. The file still has to exist:
    // the loader declares it whether or not a row promises a match.
    file: "data/fluff-bastions.json",
    keep: { within: { facilityFluff: { items: [] } } },
  },
  {
    file: "data/bestiary/bestiary-bgdia.json",
    keep: {
      within: {
        monster: { items: [{ id: "Feonor|BGDIA", fields: ["name", "source", "page", "_copy"] }] },
      },
    },
  },
  {
    file: "data/bestiary/fluff-bestiary-bgdia.json",
    keep: { within: { monsterFluff: { items: ["Feonor|BGDIA"] } } },
  },
  {
    file: "data/bestiary/bestiary-mm.json",
    keep: {
      within: {
        monster: {
          items: [
            {
              id: "Archmage|MM",
              fields: [...MONSTER_FIELDS, "spellcasting", "trait", "_versions"],
            },
            {
              id: "Goblin|MM",
              fields: [
                ...MONSTER_FIELDS,
                ...STAT_BLOCK_FIELDS,
                "trait",
                "attachedItems",
                "soundClip",
              ],
            },
          ],
        },
      },
    },
  },
  {
    file: "data/bestiary/fluff-bestiary-mm.json",
    keep: { within: { monsterFluff: { items: ["Archmage|MM", "Goblin|MM"] } } },
  },
  {
    file: "data/bestiary/bestiary-xmm.json",
    keep: {
      within: {
        monster: {
          items: [
            {
              id: "Goblin Warrior|XMM",
              fields: [...MONSTER_FIELDS, ...STAT_BLOCK_FIELDS, "bonus", "gear"],
            },
            {
              id: "Bandit Deceiver|XMM",
              fields: [...MONSTER_FIELDS, "dex", "initiative", "gear"],
            },
          ],
        },
      },
    },
  },
  {
    // Fields narrowed to drop `_copy`: upstream's own entry copies a `Goblins`
    // fluff this fixture does not carry, and identity is all a match needs.
    file: "data/bestiary/fluff-bestiary-xmm.json",
    keep: {
      within: {
        monsterFluff: { items: [{ id: "Goblin Warrior|XMM", fields: ["name", "source"] }] },
      },
    },
  },
  {
    file: "data/bestiary/legendarygroups.json",
    keep: { within: { legendaryGroup: { items: ["Aboleth|MM", "Aboleth|XMM"] } } },
  },
  {
    file: "data/bestiary/template.json",
    keep: { within: { monsterTemplate: { items: ["Awakened|PHB"] } } },
  },
  {
    file: "data/book/book-paf.json",
    keep: { within: { data: { items: [{ id: 0, within: { entries: { items: [0] } } }] } } },
  },
  {
    file: "data/book/book-phb.json",
    keep: { within: { data: { items: [{ id: 0, within: { entries: { items: [0] } } }] } } },
  },
  {
    file: "data/book/book-xdmg.json",
    keep: { within: { data: { items: [{ id: 0, within: { entries: { items: [0] } } }] } } },
  },
  {
    file: "data/book/book-xmm.json",
    keep: { within: { data: { items: [{ id: 0, within: { entries: { items: [0] } } }] } } },
  },
  {
    file: "data/book/book-xphb.json",
    keep: { within: { data: { items: [{ id: 0, within: { entries: { items: [0] } } }] } } },
  },
  {
    file: "data/books.json",
    keep: {
      within: {
        book: {
          items: [
            { id: "Player's Handbook (2014)|PHB|PHB", fields: BOOK_FIELDS },
            { id: "Puncheons and Flagons|PaF|PaF", fields: BOOK_FIELDS },
            { id: "Player's Handbook (2024)|XPHB|XPHB", fields: BOOK_FIELDS },
            { id: "Dungeon Master's Guide (2024)|XDMG|XDMG", fields: BOOK_FIELDS },
            { id: "Monster Manual (2025)|XMM|XMM", fields: BOOK_FIELDS },
          ],
        },
      },
    },
  },
  {
    file: "data/charcreationoptions.json",
    keep: { within: { charoption: { items: ["Anvilwrought|MOT"] } } },
  },
  {
    // Anvilwrought carries no `hasFluff`, so nothing here has to match it.
    file: "data/fluff-charcreationoptions.json",
    keep: { within: { charoptionFluff: { items: [] } } },
  },
  {
    file: "data/class/class-artificer.json",
    keep: {
      fields: ["class", "subclass", "subclassFeature"],
      within: {
        class: {
          items: [
            {
              id: "Artificer|TCE",
              fields: [
                "name",
                "source",
                "page",
                "edition",
                "hd",
                "spellcastingAbility",
                "optionalfeatureProgression",
                "classTableGroups",
                "classFeatures",
              ],
              within: {
                classTableGroups: { items: [0] },
                classFeatures: { items: ["Magical Tinkering|Artificer|TCE|1"] },
              },
            },
          ],
        },
        subclass: {
          items: [
            {
              id: "Armorer|TCE|Artificer|TCE",
              fields: [
                "name",
                "shortName",
                "source",
                "className",
                "classSource",
                "page",
                "edition",
                "subclassFeatures",
              ],
            },
          ],
        },
        subclassFeature: {
          items: [
            "Armor Model|TCE|Artificer|TCE|Armorer|TCE|3",
            "Thunder Gauntlets|TCE|Artificer|TCE|Armorer|TCE|3",
            "Defensive Field|TCE|Artificer|TCE|Armorer|TCE|3",
            "Lightning Launcher|TCE|Artificer|TCE|Armorer|TCE|3",
            "Powered Steps|TCE|Artificer|TCE|Armorer|TCE|3",
            "Dampening Field|TCE|Artificer|TCE|Armorer|TCE|3",
          ],
        },
      },
    },
  },
  {
    file: "data/class/fluff-class-artificer.json",
    keep: { within: { classFluff: { items: ["Artificer|TCE"] } } },
  },
  {
    file: "data/class/class-cleric.json",
    keep: {
      within: {
        class: {
          items: [
            {
              id: "Cleric|PHB",
              fields: CLASS_FIELDS,
              within: {
                classTableGroups: { items: [0, { id: 1, cols: CLERIC_SLOT_COLS }] },
                classFeatures: { items: ["Spellcasting|Cleric||1", "Channel Divinity|Cleric||2"] },
              },
            },
            {
              id: "Cleric|XPHB",
              fields: CLASS_FIELDS,
              within: {
                classTableGroups: {
                  items: [
                    {
                      id: 0,
                      cols: ["Channel Divinity", "{@filter Cantrips|spells|level=0|class=Cleric}"],
                    },
                    { id: 1, cols: CLERIC_SLOT_COLS },
                  ],
                },
                classFeatures: {
                  items: ["Spellcasting|Cleric|XPHB|1", "Channel Divinity|Cleric|XPHB|2"],
                },
              },
            },
          ],
        },
        subclass: {
          items: [
            {
              id: "Knowledge Domain|PHB|Cleric|PHB",
              fields: [
                "name",
                "shortName",
                "source",
                "className",
                "classSource",
                "page",
                "reprintedAs",
                "subclassFeatures",
              ],
              within: {
                subclassFeatures: {
                  items: [
                    "Knowledge Domain|Cleric||Knowledge||1",
                    "Visions of the Past|Cleric||Knowledge||17",
                  ],
                },
              },
              set: {
                isReprinted: {
                  value: true,
                  why: "Upstream leaves the flag to its renderer, so no fetched row carries one. The loader has to see it set on the superseded printing to prove it does not copy it onto the printing that supersedes it.",
                },
              },
            },
            {
              id: "Knowledge Domain|PHB|Cleric|XPHB",
              within: {
                subclassFeatures: {
                  items: [
                    "Knowledge Domain|Cleric|XPHB|Knowledge||3",
                    "Visions of the Past|Cleric||Knowledge||17",
                  ],
                },
                _copy: { within: { _preserve: { fields: ["page", "reprintedAs"] } } },
              },
            },
            {
              id: "Death Domain|DMG|Cleric|PHB",
              within: { subclassFeatures: { items: ["Death Domain|Cleric||Death|DMG|1"] } },
            },
            {
              id: "Death Domain|DMG|Cleric|XPHB",
              within: { subclassFeatures: { items: ["Death Domain|Cleric|XPHB|Death|DMG|3"] } },
            },
          ],
        },
        subclassFeature: {
          items: [
            {
              id: "Channel Divinity: Touch of Death|DMG|Cleric|PHB|Death|DMG|2",
              fields: [
                "name",
                "source",
                "page",
                "className",
                "classSource",
                "subclassShortName",
                "subclassSource",
                "level",
                "header",
                "entries",
              ],
              set: {
                entries: {
                  value: [
                    "You can use this feature twice, regaining all expended uses when you finish a long rest.",
                  ],
                  why: "The limited-uses parse reads a count and a rest from prose, and elided prose carries neither.",
                },
              },
            },
            "Channel Divinity: Touch of Death|DMG|Cleric|XPHB|Death|DMG|3",
            "Visions of the Past|PHB|Cleric|PHB|Knowledge|PHB|17",
          ],
        },
        classFeature: {
          items: [
            "Ability Score Improvement|PHB|Cleric|PHB|4",
            "Ability Score Improvement|PHB|Cleric|PHB|8",
            "Ability Score Improvement|XPHB|Cleric|XPHB|4",
            "Divine Order|XPHB|Cleric|XPHB|1",
            "Protector|XPHB|Cleric|XPHB|1",
            "Thaumaturge|XPHB|Cleric|XPHB|1",
          ],
        },
      },
    },
  },
  {
    file: "data/class/fluff-class-cleric.json",
    keep: {
      within: {
        classFluff: { items: ["Cleric|PHB", "Cleric|XPHB"] },
        // Keyed without `classSource`: the one subclass is offered under both
        // Cleric printings, and its fluff names only the classic one.
        subclassFluff: { items: ["Death Domain|DMG|Cleric|PHB"] },
      },
    },
  },
  {
    file: "data/class/class-barbarian.json",
    keep: {
      fields: ["class", "subclass", "subclassFeature"],
      within: {
        class: {
          items: [
            {
              id: "Barbarian|PHB",
              fields: ["name", "source", "page", "edition", "hd", "classFeatures"],
              within: { classFeatures: { items: [] } },
            },
          ],
        },
        subclass: {
          items: [
            ...["Path of the Totem Warrior|PHB", "Path of the Storm Herald|XGE"].map((id) => ({
              id: `${id}|Barbarian|PHB`,
              fields: [
                "name",
                "shortName",
                "source",
                "className",
                "classSource",
                "page",
                "subclassFeatures",
              ],
            })),
          ],
        },
        subclassFeature: {
          items: [
            "Totem Spirit|PHB|Barbarian|PHB|Totem Warrior|PHB|3",
            "Bear|PHB|Barbarian|PHB|Totem Warrior|PHB|3",
            "Eagle|PHB|Barbarian|PHB|Totem Warrior|PHB|3",
            "Elk|SCAG|Barbarian|PHB|Totem Warrior|PHB|3",
            "Tiger|SCAG|Barbarian|PHB|Totem Warrior|PHB|3",
            "Wolf|PHB|Barbarian|PHB|Totem Warrior|PHB|3",
            "Storm Aura|XGE|Barbarian|PHB|Storm Herald|XGE|3",
            "Desert|XGE|Barbarian|PHB|Storm Herald|XGE|3",
            "Sea|XGE|Barbarian|PHB|Storm Herald|XGE|3",
            "Tundra|XGE|Barbarian|PHB|Storm Herald|XGE|3",
            "Storm Soul|XGE|Barbarian|PHB|Storm Herald|XGE|6",
            "Desert|XGE|Barbarian|PHB|Storm Herald|XGE|6",
            "Sea|XGE|Barbarian|PHB|Storm Herald|XGE|6",
            "Tundra|XGE|Barbarian|PHB|Storm Herald|XGE|6",
          ],
        },
      },
    },
  },
  {
    file: "data/class/class-fighter.json",
    keep: {
      fields: ["class", "subclass", "classFeature"],
      within: {
        class: {
          items: [
            {
              id: "Fighter|XPHB",
              fields: [
                "name",
                "source",
                "page",
                "edition",
                "hd",
                "classTableGroups",
                "classFeatures",
              ],
              within: { classFeatures: { items: ["Second Wind|Fighter|XPHB|1"] } },
            },
          ],
        },
        subclass: {
          items: [
            {
              id: "Psi Warrior|XPHB|Fighter|XPHB",
              fields: [
                "name",
                "shortName",
                "source",
                "className",
                "classSource",
                "page",
                "edition",
                "subclassTableGroups",
                "subclassFeatures",
              ],
              within: {
                subclassFeatures: { items: ["Psi Warrior|Fighter|XPHB|Psi Warrior|XPHB|3"] },
              },
            },
            {
              id: "Eldritch Knight|XPHB|Fighter|XPHB",
              fields: [
                "name",
                "shortName",
                "source",
                "className",
                "classSource",
                "page",
                "edition",
                "spellcastingAbility",
                "casterProgression",
                "subclassTableGroups",
                "subclassFeatures",
              ],
              within: {
                subclassTableGroups: {
                  items: [
                    0,
                    {
                      id: 1,
                      cols: [
                        "{@filter 1st|spells|level=1|subclass=Fighter: Eldritch Knight}",
                        "{@filter 2nd|spells|level=2|subclass=Fighter: Eldritch Knight}",
                      ],
                    },
                  ],
                },
                subclassFeatures: {
                  items: ["Eldritch Knight|Fighter|XPHB|Eldritch Knight|XPHB|3"],
                },
              },
            },
            {
              id: "Battle Master|XPHB|Fighter|XPHB",
              fields: [
                "name",
                "shortName",
                "source",
                "className",
                "classSource",
                "page",
                "edition",
                "optionalfeatureProgression",
              ],
            },
          ],
        },
        classFeature: { items: ["Ability Score Improvement|XPHB|Fighter|XPHB|4"] },
      },
    },
  },
  {
    file: "data/class/fluff-class-fighter.json",
    keep: {
      within: {
        classFluff: { items: ["Fighter|XPHB"] },
        subclassFluff: {
          items: [
            "Psi Warrior|XPHB|Fighter|XPHB",
            "Eldritch Knight|XPHB|Fighter|XPHB",
            "Battle Master|XPHB|Fighter|XPHB",
          ],
        },
      },
    },
  },
  {
    file: "data/class/class-sidekick.json",
    keep: {
      within: {
        class: {
          items: [
            {
              id: "Expert Sidekick|TCE",
              fields: ["name", "source", "page", "edition", "isSidekick", "classFeatures"],
              within: { classFeatures: { items: ["Bonus Proficiencies|Expert Sidekick|TCE|1"] } },
            },
          ],
        },
        classFeature: {
          items: [
            {
              id: "Bonus Proficiencies|TCE|Expert Sidekick|TCE|1",
              within: { entries: { items: [0] } },
            },
          ],
        },
      },
    },
  },
  {
    file: "data/class/class-warlock.json",
    keep: {
      fields: ["class"],
      within: {
        class: {
          items: [
            {
              id: "Warlock|PHB",
              fields: [
                "name",
                "source",
                "page",
                "edition",
                "hd",
                "spellcastingAbility",
                "casterProgression",
                "optionalfeatureProgression",
                "classTableGroups",
                "classFeatures",
              ],
              within: {
                classTableGroups: {
                  items: [
                    {
                      id: 0,
                      cols: [
                        "{@filter Cantrips Known|spells|level=0|class=Warlock}",
                        "Spell Slots",
                        "Slot Level",
                        "{@filter Invocations Known|optionalfeatures|feature type=ei}",
                      ],
                    },
                  ],
                },
                classFeatures: { items: ["Pact Magic|Warlock||1"] },
              },
            },
          ],
        },
      },
    },
  },
  {
    file: "data/class/fluff-class-warlock.json",
    keep: { within: { classFluff: { items: ["Warlock|PHB"] } } },
  },
  {
    file: "data/conditionsdiseases.json",
    keep: {
      within: {
        condition: { items: ["Blinded|PHB", "Blinded|XPHB"] },
        disease: { items: ["Blinding Sickness|PHB"] },
        status: { items: ["Bloodied|XPHB"] },
      },
    },
  },
  {
    // `Blinded|XPHB`, the disease and the status carry no `hasFluff`, so only
    // `Blinded|PHB` needs a match — `disease` and `status` share this file's
    // one `conditionFluff` array with `condition` but carry none in the corpus.
    file: "data/fluff-conditionsdiseases.json",
    keep: { within: { conditionFluff: { items: ["Blinded|PHB"] } } },
  },
  {
    file: "data/cultsboons.json",
    keep: {
      within: {
        cult: { items: ["Cult of Asmodeus|MTF"] },
        boon: { items: ["Demonic Boon of Balor|MTF"] },
      },
    },
  },
  {
    file: "data/decks.json",
    keep: {
      within: {
        deck: { items: ["Condition Cards|ESK"] },
        card: {
          items: ["Balance|BMT|Deck of Many More Things", "Balance|BMT|Deck of Many Things"],
        },
      },
    },
  },
  {
    file: "data/deities.json",
    keep: {
      within: {
        deity: {
          items: [
            "Oghma|PHB|Celtic",
            "Oghma|PHB|Forgotten Realms",
            "Moradin|PHB|Nonhuman",
            "Bahgtru|SCAG|Orc",
            "Bahgtru|VGM|Orc",
            "Abbathor|MTF|Dwarven",
          ],
        },
      },
    },
  },
  {
    file: "data/encounters.json",
    keep: {
      within: {
        encounter: {
          items: [{ id: "Arctic|XGE", within: { tables: { items: [0] } } }],
        },
      },
    },
  },
  {
    file: "data/feats.json",
    keep: {
      within: {
        feat: {
          items: [
            "Alert|PHB",
            "Alert|XPHB",
            {
              id: "Magic Initiate|XPHB",
              within: {
                _versions: {
                  items: ["Magic Initiate; Cleric|XPHB", "Magic Initiate; Druid|XPHB"],
                },
              },
            },
            "Martial Adept|PHB",
          ],
        },
      },
    },
  },
  {
    // None of the four kept feats carries `hasFluff`.
    file: "data/fluff-feats.json",
    keep: { within: { featFluff: { items: [] } } },
  },
  {
    file: "data/generated/gendata-tag-redirects.json",
    keep: {
      fields: ["actions.html", "skill"],
      within: {
        "actions.html": { fields: ["dash_phb", "grapple_phb"] },
        skill: { fields: ["acrobatics_phb", "animal%20handling_phb"] },
      },
    },
  },
  {
    file: "data/homecrafts.json",
    keep: {
      within: {
        crochetPattern: {
          items: [
            {
              id: "Bag of Holding|CaBoMP|A",
              fields: ["name", "source", "page", "level", "patternType", "instructions"],
            },
          ],
        },
      },
    },
  },
  {
    file: "data/fluff-homecrafts.json",
    keep: { within: { crochetPatternFluff: { items: ["Bag of Holding|CaBoMP"] } } },
  },
  {
    file: "data/items.json",
    keep: {
      fields: ["_meta", "item", "itemGroup"],
      within: {
        item: {
          items: [
            "Slumbering Dragon Vessel|FTD",
            "Stirring Dragon Vessel|FTD",
            "Wakened Dragon Vessel|FTD",
            "Ascendant Dragon Vessel|FTD",
            {
              id: "Wand of Magic Missiles|DMG",
              fields: [
                "name",
                "source",
                "page",
                "srd",
                "type",
                "rarity",
                "charges",
                "recharge",
                "rechargeAmount",
                "entries",
              ],
            },
            "Charred Wand of Magic Missiles|WDH",
            "Bag of Holding|DMG",
            "+1 Wand of the War Mage|DMG",
            "Dragon Thighbone Club|SKT",
            "Borderlands Tabard|HotB",
            "Cloak of Billowing|XDMG",
            "Cloak of Billowing|WttHC",
            {
              id: "Acid Absorbing Tattoo|TCE",
              fields: ["name", "source", "page", "resist", "detail1", "entries"],
              verbatim: ["entries"],
            },
            ...ADVANTAGE_ITEMS,
            ...ADVANTAGE_COPIES,
          ],
        },
        itemGroup: { items: [{ id: "Arcane Focus|PHB", verbatim: ["focus"] }] },
      },
    },
  },
  {
    file: "data/items-base.json",
    keep: {
      fields: [
        "_meta",
        "baseitem",
        "itemProperty",
        "itemType",
        "itemMastery",
        "itemEntry",
        "itemTypeAdditionalEntries",
      ],
      within: {
        baseitem: {
          items: [
            "Longsword|PHB",
            "Longsword|XPHB",
            "Alchemist's Supplies|PHB",
            "Longbow|XPHB",
            "Staff|XPHB",
            "Orb|XPHB",
            "Wand|XPHB",
            "Lance|PHB",
          ],
        },
        itemProperty: { items: ["PHB|2H", "XPHB|2H", "special|PHB|S"] },
        itemType: {
          items: ["Vehicle (Water)|DMG|SHP", "Vehicle (Air)|DMG|AIR", "Melee Weapon|XPHB|M"],
        },
        itemMastery: { items: ["Cleave|XPHB"] },
        itemEntry: {
          items: [
            { id: "Armor of Resistance|DMG", prose: ["entriesTemplate"] },
            { id: "Absorbing Tattoo|TCE", prose: ["entriesTemplate"] },
          ],
        },
        itemTypeAdditionalEntries: { items: ["Gaming Set|XGE"] },
      },
    },
  },
  {
    file: "data/magicvariants.json",
    keep: {
      fields: ["magicvariant"],
      within: {
        magicvariant: {
          items: [
            "Arrow of Slaying (*)",
            "Ammunition of Slaying",
            "Armblade",
            { id: "Armor of Acid Resistance", within: { inherits: { verbatim: ["entries"] } } },
            // Two entries share the name, DMG and XDMG; each listing claims one.
            "Holy Avenger",
            "Holy Avenger",
            "Imbued Wood (Fernian Ash)",
            "Vicious Weapon",
            "Vicious +1 Weapon",
            ...ADVANTAGE_VARIANTS,
          ],
        },
      },
    },
  },
  {
    // One `itemFluff` array serves all three item files above: `Arcane Focus`
    // carries no `hasFluff` and needs no entry, and a magic variant's fluff is
    // keyed by the name and source it displays, not its `inherits` template's.
    file: "data/fluff-items.json",
    keep: {
      within: {
        itemFluff: {
          items: [
            "Wand of Magic Missiles|DMG",
            "Bag of Holding|DMG",
            "Cloak of Billowing|XDMG",
            "Cloak of Billowing|WttHC",
            "Longsword|XPHB",
            "Longbow|XPHB",
            "Arrow of Slaying (*)|DMG",
            "Ammunition of Slaying|XDMG",
            "Armblade|ERLW",
            "Holy Avenger|DMG",
            "Holy Avenger|XDMG",
            "Vicious Weapon|DMG",
          ],
        },
      },
    },
  },
  {
    file: "data/languages.json",
    keep: {
      within: {
        language: {
          items: [
            "Common|PHB",
            "Draconic|PHB",
            "Common|XPHB",
            ...["Elvish|PHB", "Gnomish|PHB", "Undercommon|PHB"].map((id) => ({
              id,
              fields: ["name", "source", "page", "type"],
            })),
            { id: "Primordial|PHB", fields: ["name", "source", "page", "type", "dialects"] },
          ],
        },
        languageScript: { items: ["Draconic|PHB"] },
      },
    },
  },
  {
    // Neither `Common` nor the kept `languageScript` carries `hasFluff`; only
    // `Draconic|PHB` needs a match.
    file: "data/fluff-languages.json",
    keep: { within: { languageFluff: { items: ["Draconic|PHB"] } } },
  },
  {
    file: "data/names.json",
    keep: {
      within: { name: { items: [{ id: "Dragonborn|XGE", within: { tables: { items: [0] } } }] } },
    },
  },
  {
    file: "data/objects.json",
    keep: { within: { object: { items: ["Ballista|DMG"] } } },
  },
  {
    // Ballista carries no `hasFluff`.
    file: "data/fluff-objects.json",
    keep: { within: { objectFluff: { items: [] } } },
  },
  {
    file: "data/optionalfeatures.json",
    keep: {
      within: {
        optionalfeature: {
          items: [
            "Dueling|PHB",
            "Archery|PHB",
            "Agonizing Blast|XPHB",
            {
              id: "Agonizing Blast|PHB",
              fields: ["name", "source", "page", "featureType", "prerequisite", "entries"],
            },
            { id: "Ambush|XPHB", fields: ["name", "source", "page", "featureType", "entries"] },
            {
              id: "Pact of the Chain|PHB",
              fields: ["name", "source", "page", "featureType", "entries"],
              within: { entries: { items: [0] } },
            },
            {
              id: "Arcane Propulsion Armor|TCE",
              fields: ["name", "source", "page", "featureType", "entries"],
              within: { entries: { items: [0] } },
            },
            "Superior Technique|TCE",
            "Riposte|PHB",
          ],
        },
      },
    },
  },
  {
    // None of the kept optional features carries `hasFluff`.
    file: "data/fluff-optionalfeatures.json",
    keep: { within: { optionalfeatureFluff: { items: [] } } },
  },
  {
    file: "data/psionics.json",
    keep: { within: { psionic: { items: ["Mastery of Force|UATheMysticClass"] } } },
  },
  {
    file: "data/races.json",
    keep: {
      within: {
        race: {
          items: [
            {
              id: "Goblin|MPMM",
              fields: ["name", "source", "page", "lineage", "size", "speed", "entries"],
              within: { entries: { items: ["Fury of the Small"] } },
            },
            { id: "Boggart|LFL", fields: ["name", "source", "_copy", "lineage"] },
            {
              id: "Goblin|VGM",
              fields: ["name", "source", "page", "reprintedAs", "size", "speed", "entries"],
              within: {
                entries: {
                  items: [
                    {
                      id: "Darkvision",
                      set: {
                        entries: {
                          value: ["Goblins see in the dark."],
                          why: "replaceTxt needs prose carrying the word the copy replaces, and elided prose carries no words.",
                        },
                        data: {
                          value: { overwrite: "Goblins" },
                          why: "A structural key holding that same word. Upstream carries no `data` on this trait, and replaceTxt reaching one would rewrite a reference.",
                        },
                      },
                    },
                    "Fury of the Small",
                    {
                      why: "A table under a _copy, which upstream has nowhere in this file. replaceTxt has to be shown reaching a caption, a column label and a cell.",
                      value: {
                        type: "table",
                        caption: "Goblins by Type",
                        colLabels: ["Goblins", "Trait"],
                        colStyles: ["col-6", "col-6"],
                        rows: [["Goblins", "Nimble Escape"]],
                      },
                    },
                  ],
                },
              },
            },
            { id: "Goblin (Dankwood)|AWM", fields: ["name", "source", "page", "_copy"] },
            {
              id: "Aasimar|MPMM",
              within: {
                entries: {
                  items: [
                    "Celestial Revelation",
                    {
                      id: "Healing Hands",
                      set: {
                        entries: {
                          value: [
                            "Once you use it, you can't use it again until you finish a long rest.",
                          ],
                          why: "The limited-uses parse reads a race trait's count and rest from prose, and elided prose carries neither.",
                        },
                      },
                    },
                  ],
                },
                _versions: {
                  items: ["Aasimar; Necrotic Shroud|MPMM", "Aasimar; Radiant Consumption|MPMM"],
                },
              },
            },
            {
              id: "Dragonborn|XPHB",
              within: {
                entries: { items: ["Draconic Ancestry", "Breath Weapon"] },
                _versions: {
                  items: [
                    {
                      id: 0,
                      within: {
                        _abstract: {
                          within: { _mod: { within: { entries: { items: [0, 1] } } } },
                        },
                        _implementations: { items: [0, 1] },
                      },
                    },
                  ],
                },
              },
            },
            {
              id: "Elf|XPHB",
              fields: [
                "name",
                "source",
                "page",
                "srd52",
                "basicRules2024",
                "edition",
                "creatureTypes",
                "size",
                "speed",
                "darkvision",
                "traitTags",
                "skillProficiencies",
                "soundClip",
                "additionalSpells",
                "sizeEntry",
                "entries",
                "hasFluff",
                "hasFluffImages",
              ],
              within: { entries: { items: ["Elven Lineage"] } },
            },
            {
              id: "Elf|LFL",
              within: {
                _copy: { fields: ["name", "source"] },
                _versions: {
                  items: [
                    {
                      id: "Elf; Lorwyn Lineage|LFL",
                      fields: ["name", "source", "_mod"],
                      within: {
                        _mod: { within: { entries: { fields: ["mode", "replace", "items"] } } },
                      },
                    },
                  ],
                },
              },
            },
            {
              id: "Human|PHB",
              fields: [
                "name",
                "source",
                "page",
                "size",
                "speed",
                "languageProficiencies",
                "entries",
              ],
            },
            {
              id: "Dragonborn|PHB",
              fields: [
                "name",
                "source",
                "page",
                "ability",
                "resist",
                "traitTags",
                "languageProficiencies",
                "size",
                "speed",
                "entries",
              ],
            },
            {
              id: "Half-Orc|PHB",
              fields: [
                "name",
                "source",
                "page",
                "ability",
                "traitTags",
                "languageProficiencies",
                "size",
                "speed",
                "entries",
              ],
              within: { entries: { items: ["Darkvision", "Languages"] } },
            },
            {
              id: "Dragonborn (Chromatic)|FTD",
              fields: [
                "name",
                "source",
                "page",
                "lineage",
                "resist",
                "size",
                "speed",
                "entries",
                "_versions",
              ],
              within: {
                entries: {
                  items: ["Chromatic Ancestry", "Breath Weapon", "Draconic Resistance"],
                },
                _versions: {
                  items: [
                    {
                      id: 0,
                      within: {
                        _abstract: {
                          within: { _mod: { within: { entries: { items: [0, 1, 2] } } } },
                        },
                        _implementations: { items: [0, 1] },
                      },
                    },
                  ],
                },
              },
            },
            ...[
              "Aarakocra|DMG",
              "Aarakocra|EEPC",
              "Kenku|DMG",
              "Kenku|VGM",
              "Locathah|LR",
              "Merfolk|DMG",
              "Tortle|TTP",
              "Gnome (Deep)|DMG",
              "Elf|PHB",
            ].map((id) => ({ id, fields: ["name", "source", "languageProficiencies"] })),
            {
              // A race that is itself a named variant, whose subrace fluff
              // reopens its closing paren rather than nesting a second — see
              // `races.ts`'s `subraceFullName`.
              id: "Elf (Kaladesh)|PSK",
              fields: ["name", "source", "page", "size", "speed", "entries"],
            },
          ],
        },
        subrace: {
          items: [
            {
              id: "Variant|PHB|Human|PHB",
              fields: [
                "name",
                "source",
                "raceName",
                "raceSource",
                "page",
                "ability",
                "skillProficiencies",
                "entries",
              ],
              within: { entries: { items: ["Skills"] } },
            },
            {
              id: "PHB|Dragonborn|PHB",
              fields: ["source", "page", "raceName", "raceSource", "_versions"],
              within: {
                _versions: {
                  items: [
                    {
                      id: 0,
                      within: {
                        _abstract: {
                          within: { _mod: { within: { entries: { items: [0, 1, 2] } } } },
                        },
                        _implementations: { items: [0, 1] },
                      },
                    },
                  ],
                },
              },
            },
            {
              id: "Variant; Mark of Finding|ERLW|Half-Orc|PHB",
              fields: [
                "name",
                "source",
                "page",
                "raceName",
                "raceSource",
                "languageProficiencies",
                "entries",
              ],
              within: { entries: { items: ["Languages"] } },
            },
            {
              id: "Sea|MTF|Elf|PHB",
              fields: ["name", "source", "raceName", "raceSource", "languageProficiencies"],
            },
            {
              id: "Draconblood|EGW|Dragonborn|PHB",
              fields: [
                "name",
                "source",
                "page",
                "raceName",
                "raceSource",
                "ability",
                "darkvision",
                "overwrite",
                "resist",
                "entries",
                "_versions",
              ],
              within: {
                _versions: {
                  items: [
                    {
                      id: 0,
                      within: {
                        _abstract: {
                          within: { _mod: { within: { entries: { items: [0, 1] } } } },
                        },
                        _implementations: { items: [0] },
                      },
                    },
                  ],
                },
              },
            },
            {
              id: "Amonkhet|PSA",
              fields: ["name", "source", "page", "_copy"],
              within: {
                _copy: {
                  within: {
                    _mod: {
                      within: {
                        entries: {
                          items: [{ id: 0, within: { items: { items: ["Age", "Alignment"] } } }],
                        },
                      },
                    },
                  },
                },
              },
            },
            {
              id: "Bishatar and Tirahar|PSK|Elf (Kaladesh)|PSK",
              fields: ["name", "source", "raceName", "raceSource", "page", "speed", "entries"],
            },
          ],
        },
      },
    },
  },
  {
    // Every kept race carries `hasFluff`; the base entry of one that also
    // carries `_versions` needs its own match, since `versions.ts` does not
    // hand a colour or a lineage the base's promise along with its prose. A
    // subrace's key is the compound name upstream's own race fluff writes for
    // one: the race with the subrace appended in parens, `Base` for the
    // nameless PHB Dragonborn.
    file: "data/fluff-races.json",
    keep: {
      within: {
        raceFluff: {
          items: [
            "Goblin|MPMM",
            "Boggart|LFL",
            "Goblin|VGM",
            "Goblin (Dankwood)|AWM",
            "Aasimar|MPMM",
            "Dragonborn|XPHB",
            "Elf|XPHB",
            "Elf|LFL",
            "Human|PHB",
            "Dragonborn|PHB",
            "Half-Orc|PHB",
            "Dragonborn (Chromatic)|FTD",
            "Dragonborn (Base)|PHB",
            "Dragonborn (Draconblood)|EGW",
            "Human (Amonkhet)|PSA",
            "Elf (Kaladesh)|PSK",
            "Elf (Kaladesh; Bishatar and Tirahar)|PSK",
          ],
        },
      },
    },
  },
  {
    file: "data/recipes.json",
    keep: { within: { recipe: { items: ["Almond Brandy|PaF"] } } },
  },
  {
    file: "data/fluff-recipes.json",
    keep: { within: { recipeFluff: { items: ["Almond Brandy|PaF"] } } },
  },
  {
    file: "data/rewards.json",
    keep: { within: { reward: { items: ["Ancient Seal|VRGR", "Arcane Study Charm|XDMG"] } } },
  },
  {
    // The corpus carries no reward fluff at all at the pinned tag.
    file: "data/fluff-rewards.json",
    keep: { within: { rewardFluff: { items: [] } } },
  },
  {
    file: "data/senses.json",
    keep: { within: { sense: { items: ["Darkvision|PHB", "Darkvision|XPHB"] } } },
  },
  {
    file: "data/skills.json",
    keep: { within: { skill: { items: ["Acrobatics|PHB", "Acrobatics|XPHB"] } } },
  },
  {
    // Narrowed to the two grantors the class fixtures carry at PHB/TCE:
    // the real corpus also grants both spells to Bard, Cleric's 2024
    // reprint, Druid, Paladin, Ranger, Sorcerer, Warlock and Wizard, none of
    // which a fixture needs a whole class file to cover. The edition split
    // and the classVariant/duplicate cases spells.test.ts exercises against
    // a synthetic vendor instead, where a class fixture is one line to add.
    file: "data/spells/sources.json",
    keep: {
      fields: ["PHB"],
      within: {
        PHB: {
          fields: ["Acid Splash", "Detect Magic"],
          within: {
            "Acid Splash": { within: { class: { items: ["Artificer|TCE"] } } },
            "Detect Magic": { within: { class: { items: ["Cleric|PHB", "Artificer|TCE"] } } },
          },
        },
      },
    },
  },
  {
    file: "data/spells/spells-phb.json",
    keep: {
      within: {
        spell: {
          items: [
            {
              id: "Acid Splash|PHB|0",
              fields: [...SPELL_FIELDS, "srd", "reprintedAs", "damageInflict", "savingThrow"],
            },
            { id: "Animate Dead|PHB|3", fields: SPELL_FIELDS },
            { id: "Antilife Shell|PHB|5", fields: SPELL_FIELDS },
            { id: "Blight|PHB|4", fields: SPELL_FIELDS },
            { id: "Blindness/Deafness|PHB|2", fields: SPELL_FIELDS },
            { id: "Cloudkill|PHB|5", fields: SPELL_FIELDS },
            { id: "Death Ward|PHB|4", fields: SPELL_FIELDS },
            { id: "Detect Magic|PHB|1", fields: [...SPELL_FIELDS, "srd", "reprintedAs", "meta"] },
            { id: "False Life|PHB|1", fields: SPELL_FIELDS },
            { id: "Light|PHB|0", fields: SPELL_FIELDS },
            { id: "Ray of Enfeeblement|PHB|2", fields: SPELL_FIELDS },
            { id: "Ray of Sickness|PHB|1", fields: SPELL_FIELDS },
            { id: "Vampiric Touch|PHB|3", fields: SPELL_FIELDS },
          ],
        },
      },
    },
  },
  {
    // No kept spell carries `hasFluff`; only the file has to exist.
    file: "data/spells/fluff-spells-phb.json",
    keep: { within: { spellFluff: { items: [] } } },
  },
  {
    file: "data/spells/spells-xphb.json",
    keep: {
      within: {
        spell: {
          items: [
            {
              id: "Acid Splash|XPHB|0",
              fields: [
                ...SPELL_FIELDS,
                "srd52",
                "entriesHigherLevel",
                "damageInflict",
                "savingThrow",
              ],
            },
            { id: "Command|XPHB|1", fields: SPELL_FIELDS },
            { id: "Dancing Lights|XPHB|0", fields: SPELL_FIELDS },
            { id: "Darkness|XPHB|2", fields: SPELL_FIELDS },
            { id: "Detect Magic|XPHB|1", fields: [...SPELL_FIELDS, "srd52", "meta"] },
            { id: "Druidcraft|XPHB|0", fields: SPELL_FIELDS },
            { id: "Faerie Fire|XPHB|1", fields: SPELL_FIELDS },
            { id: "Gentle Repose|XPHB|2", fields: SPELL_FIELDS },
            { id: "Heroism|XPHB|1", fields: SPELL_FIELDS },
            { id: "Longstrider|XPHB|1", fields: SPELL_FIELDS },
            { id: "Misty Step|XPHB|2", fields: SPELL_FIELDS },
            { id: "Pass without Trace|XPHB|2", fields: SPELL_FIELDS },
            { id: "Silence|XPHB|2", fields: SPELL_FIELDS },
            { id: "Starry Wisp|XPHB|0", fields: SPELL_FIELDS },
          ],
        },
      },
    },
  },
  {
    file: "data/spells/fluff-spells-xphb.json",
    keep: { within: { spellFluff: { items: [] } } },
  },
  {
    file: "data/tables.json",
    // A standalone table holds its prose in `rows`, where no field name says so.
    keep: { within: { table: { items: [{ id: "Damage Types|PHB", prose: ["rows"] }] } } },
  },
  {
    file: "data/trapshazards.json",
    keep: {
      within: {
        trap: { items: ["Bear Trap|XGE"] },
        hazard: { items: ["Avalanche|IDRotF"] },
      },
    },
  },
  {
    // Neither the kept trap nor the kept hazard carries `hasFluff`.
    file: "data/fluff-trapshazards.json",
    keep: { within: { trapFluff: { items: [] }, hazardFluff: { items: [] } } },
  },
  {
    file: "data/variantrules.json",
    keep: { within: { variantrule: { items: ["Cover|XPHB", "Customizing Ability Scores|PHB"] } } },
  },
  {
    file: "data/vehicles.json",
    keep: {
      within: {
        vehicle: { items: ["Apparatus of Kwalish|DMG", "Apparatus of Kwalish|XDMG"] },
        vehicleUpgrade: { items: ["Arcane Artillery|GoS"] },
      },
    },
  },
  {
    // The vehicle upgrade carries no `hasFluff`; the vehicle fluff file has no
    // array of its own for that kind at all.
    file: "data/fluff-vehicles.json",
    keep: {
      within: {
        vehicleFluff: {
          items: ["Apparatus of Kwalish|DMG", "Apparatus of Kwalish|XDMG"],
        },
      },
    },
  },
];
