/**
 * Whether the app rolls dice, kept in this browser's `localStorage` beside the theme. It is
 * neither catalog data nor a character's, so none of the three databases holds it. Absent
 * means on.
 */
const STORAGE_KEY = "rolling";

const listeners = new Set<() => void>();

let current: boolean | undefined;

function load(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function getRolling(): boolean {
  current ??= load();
  return current;
}

export function setRolling(on: boolean): void {
  current = on;
  try {
    if (on) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, "off");
  } catch {
    // Storage can throw in private mode or with blocked site data. The choice in memory
    // still applies for this session; it just doesn't survive a reload.
  }
  notify();
}

function notify(): void {
  for (const listener of listeners) listener();
}

// Another tab's toggle; without this, a toggle here would write a stale choice over it.
window.addEventListener("storage", (event) => {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  current = load();
  notify();
});

export function subscribeRolling(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
