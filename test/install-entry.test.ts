import assert from "node:assert/strict";
import { test } from "node:test";

test("the public install entry adds one listener for each expected browser event", async (t) => {
  const listeners: string[] = [];
  const store = new Map<string, string>();
  const globals = {
    window: {
      addEventListener(type: string) { listeners.push(type); },
    },
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else Reflect.deleteProperty(globalThis, name);
    });
  }

  await import("chunk-reload/install");

  assert.deepEqual(listeners.sort(), ["error", "unhandledrejection", "vite:preloadError"]);
});
