import assert from "node:assert/strict";
import { test } from "node:test";

test("installChunkReload returns an uninstall function and SSR returns a no-op", async (t) => {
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

  // Reinstall and confirm a matching failure reloads once.
  const reinstallUninstall = installChunkReload();
  fakeWindow.dispatchEvent(
    Object.assign(new Event("error"), { error: new Error("Loading chunk 2 failed.") }),
  );
  assert.equal(reloads, 1);
  reinstallUninstall();
});
