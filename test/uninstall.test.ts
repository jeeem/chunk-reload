import assert from "node:assert/strict";
import { test } from "node:test";

test("installChunkReload returns an uninstall function, ignores stale handles, and SSR returns a no-op", async (t) => {
  const { installChunkReload } = await import("../dist/install.js");

  // SSR: no window -> returns a no-op function without throwing.
  assert.equal(typeof globalThis.window, "undefined");
  const ssrUninstall = installChunkReload();
  assert.equal(typeof ssrUninstall, "function");
  ssrUninstall();

  const store = new Map<string, string>();
  let reloads = 0;
  const fakeWindow = new EventTarget();
  const globals = {
    window: fakeWindow,
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    },
    location: {
      reload: () => {
        reloads += 1;
      },
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    });
  }

  const uninstall = installChunkReload();
  const uninstallAgain = installChunkReload();
  assert.equal(uninstallAgain, uninstall);

  // Detach listeners and confirm calling uninstall twice is safe.
  uninstall();
  uninstall();

  fakeWindow.dispatchEvent(
    Object.assign(new Event("error"), { error: new Error("Loading chunk 1 failed.") }),
  );
  fakeWindow.dispatchEvent(
    Object.assign(new Event("unhandledrejection"), { reason: new Error("Loading chunk 1 failed.") }),
  );
  fakeWindow.dispatchEvent(
    Object.assign(new Event("vite:preloadError"), {
      payload: new Error("Failed to fetch dynamically imported module: /assets/a.js"),
    }),
  );
  assert.equal(reloads, 0);

  // A stale handle must not affect the active installation.
  const reinstallUninstall = installChunkReload();
  assert.notEqual(reinstallUninstall, uninstall);
  uninstall();
  fakeWindow.dispatchEvent(
    Object.assign(new Event("error"), { error: new Error("Loading chunk 2 failed.") }),
  );
  assert.equal(reloads, 1);
  assert.equal(installChunkReload(), reinstallUninstall);
  reinstallUninstall();

  // Clear the simulated session guard so it cannot mask a leaked listener.
  store.clear();
  fakeWindow.dispatchEvent(
    Object.assign(new Event("error"), { error: new Error("Loading chunk 3 failed.") }),
  );
  fakeWindow.dispatchEvent(
    Object.assign(new Event("unhandledrejection"), { reason: new Error("Loading chunk 3 failed.") }),
  );
  fakeWindow.dispatchEvent(
    Object.assign(new Event("vite:preloadError"), {
      payload: new Error("Failed to fetch dynamically imported module: /assets/b.js"),
    }),
  );
  assert.equal(reloads, 1);
  assert.equal(store.size, 0);
});

test("duplicate install keeps the original options until uninstall and reinstall", async (t) => {
  const { installChunkReload } = await import("../dist/install.js");

  const listeners = new Map<string, (event: unknown) => void>();
  const store = new Map<string, string>();
  let reloads = 0;
  const globals = {
    window: {
      addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
      removeEventListener: (type: string) => listeners.delete(type),
    },
    document: undefined,
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    },
    location: {
      reload: () => {
        reloads += 1;
      },
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    });
  }

  const seenA: unknown[] = [];
  const seenB: unknown[] = [];
  const matchA = (error: unknown) => {
    seenA.push(error);
    return error === "from-a";
  };
  const matchB = (error: unknown) => {
    seenB.push(error);
    return error === "from-b";
  };

  const uninstall = installChunkReload({ match: matchA });
  // A second install while already installed must not replace matchA.
  assert.equal(installChunkReload({ match: matchB }), uninstall);
  listeners.get("error")!({ message: "from-b" });
  assert.deepEqual(seenA, ["from-b"]);
  assert.deepEqual(seenB, []);
  assert.equal(reloads, 0);
  listeners.get("error")!({ message: "from-a" });
  assert.equal(reloads, 1);
  uninstall();

  // After uninstall, reinstalling attaches fresh listeners using matchB.
  store.clear();
  const reinstallUninstall = installChunkReload({ match: matchB });
  listeners.get("error")!({ message: "from-a" });
  assert.deepEqual(seenA, ["from-b", "from-a"]);
  assert.deepEqual(seenB, ["from-a"]);
  assert.equal(reloads, 1);
  listeners.get("error")!({ message: "from-b" });
  assert.deepEqual(seenB, ["from-a", "from-b"]);
  assert.equal(reloads, 2);
  reinstallUninstall();
});
