import assert from "node:assert/strict";
import { test } from "node:test";

test("vite:preloadError reloads once for chunk failures only", async () => {
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const store = new Map<string, string>();
  let reloads = 0;

  Object.assign(globalThis, {
    window: {
      addEventListener(type: string, listener: (event: unknown) => void) {
        const list = listeners.get(type) ?? [];
        list.push(listener);
        listeners.set(type, list);
      },
    },
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
    },
    location: {
      reload: () => {
        reloads += 1;
      },
    },
  });

  const { installChunkReload } = await import("../dist/install.js");
  installChunkReload();

  const fire = (type: string, event: unknown) => {
    for (const listener of listeners.get(type) ?? []) listener(event);
  };

  let prevented = 0;
  const preventDefault = () => {
    prevented += 1;
  };

  fire("vite:preloadError", { payload: new TypeError("Failed to fetch"), preventDefault });
  assert.equal(reloads, 0);
  assert.equal(prevented, 0);
  assert.equal(store.has("chunk-reload:once"), false);

  const payload = new TypeError(
    "Failed to fetch dynamically imported module: https://example.com/a.js",
  );
  fire("vite:preloadError", { payload, preventDefault });
  assert.equal(reloads, 1);
  assert.equal(prevented, 1);
  assert.equal(store.get("chunk-reload:once"), "1");

  fire("unhandledrejection", { reason: payload });
  fire("vite:preloadError", { payload, preventDefault });
  assert.equal(reloads, 1);
  assert.equal(prevented, 1);

  store.delete("chunk-reload:once");
  assert.doesNotThrow(() => fire("vite:preloadError", { payload }));
  assert.equal(reloads, 2);
  assert.equal(store.get("chunk-reload:once"), "1");
  assert.doesNotThrow(() => fire("vite:preloadError", { payload }));
  assert.equal(reloads, 2);
});
