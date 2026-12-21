import assert from "node:assert/strict";
import { test } from "node:test";

class FakeMetaElement {
  readonly content: string;

  constructor(content: string) {
    this.content = content;
  }
}

test("meta deploy-id takes precedence over window.__CHUNK_RELOAD_DEPLOY_ID", async (t) => {
  const deployKey = "chunk-reload:deploy";
  const store = new Map<string, string>();
  const storedAtReload: Array<string | null> = [];
  const fakeWindow = new EventTarget() as EventTarget & {
    __CHUNK_RELOAD_DEPLOY_ID?: string;
  };
  const meta = new FakeMetaElement("meta-2");
  fakeWindow.__CHUNK_RELOAD_DEPLOY_ID = "win-2";

  const globals = {
    window: fakeWindow,
    document: {
      querySelector: (selector: string) =>
        selector === 'meta[name="deploy-id"]' ? meta : null,
    },
    HTMLMetaElement: FakeMetaElement,
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    },
    location: {
      reload: () => storedAtReload.push(store.get(deployKey) ?? null),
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

  const { installChunkReload } = await import("../dist/install.js");
  installChunkReload();

  fakeWindow.dispatchEvent(
    Object.assign(new Event("error"), {
      error: new Error("Loading chunk 9 failed."),
    }),
  );

  assert.equal(storedAtReload.length, 1);
  assert.ok(storedAtReload[0], "deploy IDs must be in storage when reload is called");
  assert.deepEqual(JSON.parse(storedAtReload[0]), {
    previous: null,
    next: "meta-2",
  });
});
