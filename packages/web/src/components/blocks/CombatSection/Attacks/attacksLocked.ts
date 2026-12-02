import { createContext } from "react";

/**
 * True inside the character's own attacks while a form holds it: each row dims, and its rolls
 * and toggles disable. Its bonus and damage stay readable.
 */
export const AttacksLocked = createContext(false);
