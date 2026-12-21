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
  installChunkReload({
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
});
