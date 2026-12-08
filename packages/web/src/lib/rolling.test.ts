import { afterEach, describe, expect, it, vi } from "vitest";

async function freshModule() {
  vi.resetModules();
  return import("./rolling.ts");
}

afterEach(() => {
  localStorage.clear();
});

describe("rolling", () => {
  it("is on until turned off", async () => {
    expect((await freshModule()).getRolling()).toBe(true);
  });

  it("survives a reload when off, and on again once turned back on", async () => {
    (await freshModule()).setRolling(false);
    const reloaded = await freshModule();
    expect(reloaded.getRolling()).toBe(false);

    reloaded.setRolling(true);
    expect((await freshModule()).getRolling()).toBe(true);
  });

  it("notifies a subscriber on each change", async () => {
    const { setRolling, subscribeRolling } = await freshModule();
    const listener = vi.fn();
    const unsubscribe = subscribeRolling(listener);

    setRolling(false);
    unsubscribe();
    setRolling(true);

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("picks up another tab's change", async () => {
    const { getRolling, subscribeRolling } = await freshModule();
    subscribeRolling(() => {});
    getRolling();

    localStorage.setItem("rolling", "off");
    window.dispatchEvent(new StorageEvent("storage", { key: "rolling" }));

    expect(getRolling()).toBe(false);
  });
});
