import assert from "node:assert/strict";
import { test } from "node:test";
import { installChunkReload } from "../dist/index.js";

test("a custom matcher extends detection without bypassing the reload guard", (t) => {
  const listeners = new Map<string, (event: unknown) => void>();
  const store = new Map<string, string>();
  let reloads = 0;
  const globals = {
    window: {
      __CHUNK_RELOAD_DEPLOY_ID: "new",
      addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
      removeEventListener: (type: string) => listeners.delete(type),
    },
    document: undefined,
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    },
    location: {
      reload() {
        assert.equal(store.get("chunk-reload:once"), "1");
        assert.deepEqual(JSON.parse(store.get("chunk-reload:deploy")!), { previous: "old", next: "new" });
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

  const message = "App loader: bundle missing";
  const seen: unknown[] = [];
  const uninstall = installChunkReload({
    match(error) {
      seen.push(error);
      if (error === null) throw new Error("unexpected input");
      return error === message;
    },
  });
  const onError = listeners.get("error")!;
  const onRejection = listeners.get("unhandledrejection")!;
  assert.doesNotThrow(() => onRejection({ reason: null }));
  onError({ message: "unrelated" });
  assert.deepEqual(seen, [null, "unrelated"]);
  assert.equal(reloads, 0);
  assert.equal(store.size, 0);

  store.set("chunk-reload:deploy", JSON.stringify({ next: "old" }));
  onError({ message });
  assert.equal(reloads, 1);
  onRejection({ reason: message });
  assert.equal(reloads, 1);

  store.delete("chunk-reload:once");
  store.set("chunk-reload:deploy", JSON.stringify({ next: "old" }));
  const calls = seen.length;
  onError({ error: new Error("Loading chunk 9 failed.") });
  assert.equal(seen.length, calls);
  assert.equal(reloads, 2);
  uninstall();
});

test("match handles vite:preloadError and rejects truthy non-boolean return values", (t) => {
  const listeners = new Map<string, (event: unknown) => void>();
  const store = new Map<string, string>();
  let reloads = 0;
  const globals = {
    window: {
      __CHUNK_RELOAD_DEPLOY_ID: "new",
      addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
      removeEventListener: (type: string) => listeners.delete(type),
    },
    document: undefined,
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

  const uninstall = installChunkReload({
    match: (event) => {
      if (typeof event === "object" && event !== null && "payload" in event) {
        return ((event as { payload: unknown }).payload === "custom-preload") as unknown as boolean;
      }
      return "yes" as unknown as boolean;
    },
  });

  const onError = listeners.get("error")!;
  const onPreloadError = listeners.get("vite:preloadError")!;

  // Truthy non-boolean return value must not reload or write to sessionStorage.
  onError({ message: "non-boolean-case" });
  assert.equal(reloads, 0);
  assert.equal(store.size, 0);

  // Matching vite:preloadError reloads once and respects chunk-reload:once.
  onPreloadError({ payload: "custom-preload" });
  assert.equal(reloads, 1);
  assert.equal(store.get("chunk-reload:once"), "1");
  onPreloadError({ payload: "custom-preload" });
  assert.equal(reloads, 1);
  uninstall();
});

test("custom match controls preventDefault on vite:preloadError", (t) => {
  const listeners = new Map<string, (event: unknown) => void>();
  const store = new Map<string, string>();
  let reloads = 0;
  const globals = {
    window: {
      __CHUNK_RELOAD_DEPLOY_ID: "new",
      addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
      removeEventListener: (type: string) => listeners.delete(type),
    },
    document: undefined,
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

  let mode: "match" | "no-match" | "throw" = "match";
  const uninstall = installChunkReload({
    match() {
      if (mode === "throw") throw new Error("matcher failed");
      return mode === "match";
    },
  });
  const onPreloadError = listeners.get("vite:preloadError")!;
  let prevented = 0;
  const event = {
    payload: "custom-preload",
    preventDefault() {
      prevented++;
    },
  };

  // Match returns true and a reload is triggered: preventDefault once.
  onPreloadError(event);
  assert.equal(reloads, 1);
  assert.equal(prevented, 1);
  assert.equal(store.get("chunk-reload:once"), "1");

  // chunk-reload:once is already set: no reload, no preventDefault.
  onPreloadError(event);
  assert.equal(reloads, 1);
  assert.equal(prevented, 1);

  // Match returns false: no reload, no preventDefault.
  store.delete("chunk-reload:once");
  mode = "no-match";
  onPreloadError(event);
  assert.equal(reloads, 1);
  assert.equal(prevented, 1);

  // Match throws: treated as a non-match, no reload, no preventDefault.
  mode = "throw";
  assert.doesNotThrow(() => onPreloadError(event));
  assert.equal(reloads, 1);
  assert.equal(prevented, 1);
  assert.equal(store.has("chunk-reload:once"), false);
  uninstall();
});
