import assert from "node:assert/strict";
import { test } from "node:test";
import { installChunkReload } from "../dist/index.js";

test("readDeployId falls back when document is null or lacks querySelector", (t) => {
  const listeners = new Map<string, (event: unknown) => void>();
  const store = new Map<string, string>();
  let reloads = 0;
  const fakeWindow: {
    __CHUNK_RELOAD_DEPLOY_ID?: string;
    addEventListener: (type: string, listener: (event: unknown) => void) => void;
    removeEventListener: (type: string) => void;
  } = {
    __CHUNK_RELOAD_DEPLOY_ID: "from-window",
    addEventListener: (type, listener) => listeners.set(type, listener),
    removeEventListener: (type) => listeners.delete(type),
  };
  const globals: Record<string, unknown> = {
    window: fakeWindow,
    document: null,
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    },
    location: {
      reload() {
        reloads++;
      },
    },
  };
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else Reflect.deleteProperty(globalThis, key);
    });
  }

  const uninstall = installChunkReload();
  const onError = listeners.get("error")!;
  const fireChunkError = () =>
    onError({ error: new Error("Loading chunk 9 failed.") });

  // document = null: typeof null === "object", so the old guard let
  // document.querySelector throw and silently aborted the reload.
  fireChunkError();
  assert.equal(reloads, 1);
  assert.deepEqual(JSON.parse(store.get("chunk-reload:deploy")!), {
    previous: null,
    next: "from-window",
  });

  // A partial DOM shim without querySelector falls back the same way.
  store.clear();
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {},
  });
  fireChunkError();
  assert.equal(reloads, 2);
  assert.deepEqual(JSON.parse(store.get("chunk-reload:deploy")!), {
    previous: null,
    next: "from-window",
  });

  // Without a window deploy ID either, the record is null and it still
  // reloads exactly once.
  store.clear();
  delete fakeWindow.__CHUNK_RELOAD_DEPLOY_ID;
  fireChunkError();
  assert.equal(reloads, 3);
  assert.deepEqual(JSON.parse(store.get("chunk-reload:deploy")!), {
    previous: null,
    next: null,
  });
  fireChunkError();
  assert.equal(reloads, 3);
  uninstall();
});
