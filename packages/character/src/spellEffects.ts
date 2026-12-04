/**
 * What a cast of a spell that restores hit points or grants temporary ones does to the
 * caster, keyed `(name, source)`. A spell the sheet applies has its amount read from the
 * catalog; a `narrative` one is applied by hand, because its amount is no number the sheet
 * knows, it lands on creatures other than the caster, or it is a choice among effects.
 */
type SpellEffect = "heal" | "tempHp" | "narrative";

const key = (name: string, source: string) => `${name}|${source}`;

const RECORDED: Record<SpellEffect, readonly (readonly [string, string])[]> = {
  heal: [
    ...["PHB", "XPHB"].flatMap((source) =>
      ["Cure Wounds", "Healing Word", "Mass Cure Wounds", "Mass Healing Word"].map(
        (name) => [name, source] as const,
      ),
    ),
    ...["PHB", "XPHB"].flatMap((source) =>
      ["Prayer of Healing", "Aura of Vitality"].map((name) => [name, source] as const),
    ),
  ],
  tempHp: [
    ["False Life", "PHB"],
    ["False Life", "XPHB"],
    ["Armor of Agathys", "PHB"],
    ["Armor of Agathys", "XPHB"],
    ["Motivational Speech", "AI"],
    ["Syluné's Viper", "FRHoF"],
    ["Tenser's Transformation", "XGE"],
  ],
  narrative: [
    ["Alustriel's Mooncloak", "FRHoF"],
    ["Conjure Constructs", "FRHoF"],
    ["Dirge", "FRHoF"],
    ["Simbul's Synostodweomer", "FRHoF"],
    ["Enhance Ability", "PHB"],
    ["Guardian of Nature", "XGE"],
    ["Heroism", "PHB"],
    ["Heroism", "XPHB"],
    ["Mass Polymorph", "XGE"],
    ["Negative Energy Flood", "XGE"],
    ["Animal Shapes", "XPHB"],
    ["Polymorph", "XPHB"],
    ["Power Word Fortify", "XPHB"],
    ["Shapechange", "XPHB"],
    ["True Polymorph", "XPHB"],
    ["Aid", "PHB"],
    ["Aid", "XPHB"],
    ["Arcane Vigor", "XPHB"],
    ["Aura of Life", "PHB"],
    ["Aura of Life", "XPHB"],
    ["Beacon of Hope", "PHB"],
    ["Beacon of Hope", "XPHB"],
    ["Conjure Celestial", "XPHB"],
    ["Enervation", "XGE"],
    ["Goodberry", "PHB"],
    ["Goodberry", "XPHB"],
    ["Heal", "PHB"],
    ["Heal", "XPHB"],
    ["Healing Spirit", "XGE"],
    ["Heroes' Feast", "PHB"],
    ["Heroes' Feast", "XPHB"],
    ["Life Transference", "XGE"],
    ["Mass Heal", "PHB"],
    ["Mass Heal", "XPHB"],
    ["Power Word Heal", "PHB"],
    ["Power Word Heal", "XPHB"],
    ["Raise Dead", "PHB"],
    ["Raise Dead", "XPHB"],
    ["Regenerate", "PHB"],
    ["Regenerate", "XPHB"],
    ["Reincarnate", "PHB"],
    ["Reincarnate", "XPHB"],
    ["Resurrection", "PHB"],
    ["Resurrection", "XPHB"],
    ["Revivify", "PHB"],
    ["Revivify", "XPHB"],
    ["Soul Cage", "XGE"],
    ["Wither and Bloom", "SCC"],
    ["Tasha's Bubbling Cauldron", "XPHB"],
    ["Temple of the Gods", "XGE"],
    ["True Resurrection", "PHB"],
    ["True Resurrection", "XPHB"],
    ["Vampiric Touch", "PHB"],
    ["Vampiric Touch", "XPHB"],
    ["Wish", "PHB"],
    ["Wish", "XPHB"],
  ],
};

const EFFECTS = new Map(
  (Object.keys(RECORDED) as SpellEffect[]).flatMap((effect) =>
    RECORDED[effect].map(([name, source]) => [key(name, source), effect] as const),
  ),
);

/** The recorded effect of `spell`, or undefined where nothing records one. */
export function spellEffect(spell: { name: string; source?: string }): SpellEffect | undefined {
  return spell.source === undefined ? undefined : EFFECTS.get(key(spell.name, spell.source));
}
