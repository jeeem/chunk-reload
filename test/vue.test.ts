import assert from "node:assert/strict";
import { test } from "node:test";
import { installVueRouterChunkReload } from "../dist/vue.js";
import { installChunkReload } from "../dist/index.js";

function mockRouter() {
  const handlers = new Set<(error: unknown) => void>();
  let removed = 0;
  return {
    handlers,
    get removed() { return removed; },
    onError(handler: (error: unknown) => void) {
      handlers.add(handler);
      return () => {
        removed++;
        handlers.delete(handler);
      };
    },
    fire(error: unknown) {
      for (const handler of handlers) handler(error);
    },
  };
}

test("Vue Router adapter is a no-op in SSR", () => {
  const router = mockRouter();
  installVueRouterChunkReload(router)();
  assert.equal(router.handlers.size, 0);
  assert.equal(router.removed, 0);
});

test("Vue Router adapter shares detection, storage and reload behavior", async (t) => {
  const router = mockRouter();
  const store = new Map<string, string>();
  const listeners = new Map<string, (event: unknown) => void>();
  let reloads = 0;
  let blocked = false;
  const globals = {
    window: {
      __CHUNK_RELOAD_DEPLOY_ID: "new",
      addEventListener(type: string, listener: (event: unknown) => void) {
        listeners.set(type, listener);
      },
      removeEventListener(type: string) { listeners.delete(type); },
    },
    document: undefined,
    sessionStorage: {
      getItem: (key: string) => {
        if (blocked) throw new Error("storage blocked");
        return store.get(key) ?? null;
      },
      setItem: (key: string, value: string) => store.set(key, value),
    },
    location: {
      reload() {
        assert.equal(store.get("chunk-reload:once"), "1");
        reloads++;
      },
    },
  };
  let stopGlobal = () => {};
  t.after(() => stopGlobal());
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else Reflect.deleteProperty(globalThis, key);
    });
  }

  const failure = new TypeError("Failed to fetch dynamically imported module");
  let beforeReload: unknown;
  const stop = installVueRouterChunkReload(router, {
    onBeforeReload(context) {
      beforeReload = context;
      assert.equal(store.get("chunk-reload:once"), "1");
      assert.equal(reloads, 0);
    },
  });
  stopGlobal = installChunkReload();
  t.after(stop);

  router.fire(new Error("navigation aborted"));
  assert.equal(reloads, 0);
  assert.equal(store.size, 0);

  blocked = true;
  router.fire(failure);
  blocked = false;
  assert.equal(reloads, 0);
  assert.equal(store.size, 0);

  Reflect.deleteProperty(globalThis, "sessionStorage");
  router.fire(failure);
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true, writable: true, value: globals.sessionStorage,
  });
  assert.equal(reloads, 0);

  store.set("chunk-reload:deploy", JSON.stringify({ previous: null, next: "old" }));
  router.fire(failure);
  assert.deepEqual(beforeReload, { error: failure, previousDeployId: "old", nextDeployId: "new" });
  assert.equal(store.get("chunk-reload:deploy"), JSON.stringify({ previous: "old", next: "new" }));
  assert.equal(reloads, 1);
  router.fire(failure);
  listeners.get("error")?.({ error: failure });
  assert.equal(reloads, 1);

  const stale = Array.from(router.handlers)[0]!;
  stop();
  stop();
  store.clear();
  router.fire(failure);
  stale(failure);
  assert.equal(router.removed, 1);
  assert.equal(reloads, 1);

  // A global reload must also consume the router's allowance.
  listeners.get("error")?.({ error: failure });
  const stopAgain = installVueRouterChunkReload(router);
  router.fire(failure);
  assert.equal(reloads, 2);
  stopAgain();
});
