import assert from "node:assert/strict";
import { test } from "node:test";

test("installChunkReload keeps the one-reload contract", async (t) => {
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const store = new Map<string, string>();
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
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
    },
    location: {
      reload() {
        assert.equal(sessionStorage.getItem("chunk-reload:once"), "1");
        reloads += 1;
      },
    },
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

  await t.test("installing twice does not attach duplicate listeners", () => {
    installChunkReload();
    for (const type of ["error", "unhandledrejection", "vite:preloadError"]) {
      assert.equal(listeners.get(type)?.length, 1, type);
    }
  });

  await t.test("unrelated errors leave storage and reload count unchanged", () => {
    fire("error", { error: new TypeError("Failed to fetch") });
    fire("error", { message: "App loader: bundle missing" });
    fire("unhandledrejection", { reason: new TypeError("Failed to fetch") });
    assert.equal(reloads, 0);
    assert.equal(store.has("chunk-reload:once"), false);
  });

  const failure = new Error("Loading chunk 9 failed.");
  failure.name = "ChunkLoadError";
  await t.test("a matching error reloads once and later events cannot reload again", () => {
    fire("error", { error: failure });
    assert.equal(reloads, 1);
    assert.equal(store.get("chunk-reload:once"), "1");
    fire("error", { error: failure });
    fire("unhandledrejection", { reason: failure });
    assert.equal(reloads, 1);
  });

  await t.test("a matching rejection can initiate the reload in a fresh session", () => {
    store.clear();
    fire("unhandledrejection", { reason: failure });
    assert.equal(reloads, 2);
    assert.equal(store.get("chunk-reload:once"), "1");
    fire("error", { error: failure });
    assert.equal(reloads, 2);
  });

  const message = "Uncaught ChunkLoadError: Loading chunk 12 failed.";
  for (const [name, fields] of [["null", { error: null }], ["absent", {}]] as const) {
    await t.test(`the error listener uses the message when error is ${name}`, () => {
      store.clear();
      reloads = 0;

      fire("error", { ...fields, message: "Script error." });
      assert.equal(reloads, 0);
      assert.equal(store.size, 0);

      fire("error", { ...fields, message });
      assert.equal(reloads, 1);
      assert.equal(sessionStorage.getItem("chunk-reload:once"), "1");
      fire("error", { ...fields, message });
      assert.equal(reloads, 1);
      assert.equal(sessionStorage.getItem("chunk-reload:once"), "1");
    });
  }

  await t.test("a non-null error takes precedence over a matching message", () => {
    store.clear();
    reloads = 0;
    for (const error of [new Error("Script error."), 0]) {
      fire("error", { error, message });
      assert.equal(reloads, 0);
      assert.equal(store.size, 0);
    }
  });

  await t.test("unhandledrejection with a matching string reason reloads once", () => {
    store.clear();
    reloads = 0;
    const reason = "Loading chunk 42 failed.";
    fire("unhandledrejection", { reason });
    assert.equal(reloads, 1);
    assert.equal(store.get("chunk-reload:once"), "1");
    fire("unhandledrejection", { reason });
    assert.equal(reloads, 1);
    assert.equal(store.get("chunk-reload:once"), "1");
  });

  await t.test("unhandledrejection with a wrapped error.cause reloads once", () => {
    store.clear();
    reloads = 0;
    const wrapped = new Error("Route failed", {
      cause: new TypeError(
        "Failed to fetch dynamically imported module: https://example.com/a.js"
      ),
    });
    fire("unhandledrejection", { reason: wrapped });
    assert.equal(reloads, 1);
    assert.equal(store.get("chunk-reload:once"), "1");
    fire("unhandledrejection", { reason: wrapped });
    assert.equal(reloads, 1);
    assert.equal(store.get("chunk-reload:once"), "1");
  });
});
