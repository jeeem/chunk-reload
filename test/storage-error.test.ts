import assert from "node:assert/strict";
import { test } from "node:test";

test("throwing sessionStorage does not reload or throw", async (t) => {
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  let reloads = 0;
  let getItemImpl: (key: string) => string | null = () => {
    throw new DOMException("Storage access blocked", "SecurityError");
  };
  let setItemImpl: (key: string, value: string) => void = () => {};

  const globals = {
    window: {
      addEventListener(type: string, listener: (event: unknown) => void) {
        const list = listeners.get(type) ?? [];
        list.push(listener);
        listeners.set(type, list);
      },
    },
    document: undefined,
    sessionStorage: {
      getItem: (key: string) => getItemImpl(key),
      setItem: (key: string, value: string) => setItemImpl(key, value),
    },
    location: { reload: () => { reloads += 1; } },
  };
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else Reflect.deleteProperty(globalThis, key);
    });
  }

  const { installChunkReload } = await import("../dist/install.js");
  installChunkReload();
  const fire = (type: string, event: unknown) => {
    for (const listener of listeners.get(type) ?? []) listener(event);
  };

  const failure = new Error("Loading chunk 9 failed.");
  failure.name = "ChunkLoadError";

  await t.test("when sessionStorage.getItem throws, listener does not throw or reload", () => {
    getItemImpl = () => {
      throw new DOMException("Storage access blocked", "SecurityError");
    };
    setItemImpl = () => {};
    assert.doesNotThrow(() => fire("error", { error: failure }));
    assert.doesNotThrow(() => fire("unhandledrejection", { reason: failure }));
    assert.equal(reloads, 0);
  });

  await t.test("when sessionStorage.setItem throws, listener does not throw or reload", () => {
    getItemImpl = () => null;
    setItemImpl = () => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    };
    assert.doesNotThrow(() => fire("error", { error: failure }));
    assert.doesNotThrow(() => fire("unhandledrejection", { reason: failure }));
    assert.equal(reloads, 0);
  });
});
test("vite:preloadError does not preventDefault when sessionStorage throws", async (t) => {
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  let reloads = 0;
  let preventDefaults = 0;
  let getItemImpl: (key: string) => string | null = () => null;
  let setItemImpl: (key: string, value: string) => void = () => {};

  const globals = {
    window: {
      addEventListener(type: string, listener: (event: unknown) => void) {
        const list = listeners.get(type) ?? [];
        list.push(listener);
        listeners.set(type, list);
      },
    },
    document: undefined,
    sessionStorage: {
      getItem: (key: string) => getItemImpl(key),
      setItem: (key: string, value: string) => setItemImpl(key, value),
    },
    location: { reload: () => { reloads += 1; } },
  };
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else Reflect.deleteProperty(globalThis, key);
    });
  }

  const { installChunkReload } = await import("../dist/install.js");
  installChunkReload();
  const firePreloadError = () => {
    const event = { preventDefault: () => { preventDefaults += 1; } };
    for (const listener of listeners.get("vite:preloadError") ?? []) listener(event);
  };

  await t.test("getItem throws", () => {
    getItemImpl = () => {
      throw new DOMException("Storage access blocked", "SecurityError");
    };
    setItemImpl = () => {};
    assert.doesNotThrow(firePreloadError);
    assert.equal(reloads, 0);
    assert.equal(preventDefaults, 0);
  });

  await t.test("setItem throws", () => {
    getItemImpl = () => null;
    setItemImpl = () => {
      throw new DOMException("Storage access blocked", "SecurityError");
    };
    assert.doesNotThrow(firePreloadError);
    assert.equal(reloads, 0);
    assert.equal(preventDefaults, 0);
  });
});
