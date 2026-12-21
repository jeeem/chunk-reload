import assert from "node:assert/strict";
import { test } from "node:test";

test("blocked or missing sessionStorage does not reload or throw", async (t) => {
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  let reloads = 0;

  const globals = {
    window: {
      addEventListener(type: string, listener: (event: unknown) => void) {
        const list = listeners.get(type) ?? [];
        list.push(listener);
        listeners.set(type, list);
      },
    },
    document: undefined,
    location: { reload: () => { reloads += 1; } },
  };
  for (const key of [...Object.keys(globals), "sessionStorage"]) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }

  const { installChunkReload } = await import("../dist/install.js");
  installChunkReload();
  const fire = (type: string, event: unknown) => {
    for (const listener of listeners.get(type) ?? []) listener(event);
  };

  const failure = new Error("Loading chunk 9 failed.");
  failure.name = "ChunkLoadError";

  const assertNoReload = () => {
    let prevented = 0;
    const preventDefault = () => { prevented += 1; };
    assert.doesNotThrow(() => fire("error", { error: failure, preventDefault }));
    assert.doesNotThrow(() => fire("unhandledrejection", { reason: failure, preventDefault }));
    assert.doesNotThrow(() => fire("vite:preloadError", { payload: failure, preventDefault }));
    assert.equal(reloads, 0);
    assert.equal(prevented, 0);
  };

  await t.test("when the sessionStorage getter throws SecurityError", () => {
    Object.defineProperty(globalThis, "sessionStorage", {
      configurable: true,
      get() {
        throw new DOMException("Storage access blocked", "SecurityError");
      },
    });
    assertNoReload();
  });

  await t.test("when sessionStorage is undefined", () => {
    Object.defineProperty(globalThis, "sessionStorage", {
      configurable: true,
      writable: true,
      value: undefined,
    });
    assertNoReload();
  });
});
