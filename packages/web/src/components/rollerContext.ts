import type { rollLogEntrySchema } from "@dnd/character";
import { createContext } from "react";
import type { z } from "zod";

/**
 * The id of the character whose sheet is open. Set by the character layout alone, so a
 * roll in the catalog or a homebrew preview has no log to record to and renders as text.
 */
export const RollingFor = createContext<string | null>(null);

/** The name of the spell whose own rules text this is, whose attack and damage rolls are the spell's. */
export const RollingSpell = createContext<string | null>(null);

/** The name of the creature whose stat block this is, such as a companion, whose rolls are its own. */
export const RollingCreature = createContext<string | null>(null);

/** Called with each roll once it is recorded; the character layout opens the roll log on it. */
export const OnRolled = createContext<(roll: z.infer<typeof rollLogEntrySchema>) => void>(() => {});
