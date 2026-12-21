import assert from "node:assert/strict";
import { test } from "node:test";

class FakeMetaElement {
  readonly content: string;

  constructor(content: string) {
    this.content = content;
  }
}

test("stores previous and current deploy IDs before reloading", async (t) => {
  const deployKey = "chunk-reload:deploy";
  const store = new Map<string, string>();
  const storedAtReload: Array<string | null> = [];
  const fakeWindow = new EventTarget() as EventTarget & {
    __CHUNK_RELOAD_DEPLOY_ID?: string;
  };
  let meta: FakeMetaElement | null = null;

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

  function assertReloadRecord(previous: string | null, next: string | null) {
    const reloadCount = storedAtReload.length;
    fakeWindow.dispatchEvent(
      Object.assign(new Event("error"), {
        error: new Error("Loading chunk 9 failed."),
      }),
    );
    assert.equal(storedAtReload.length, reloadCount + 1);
    const record = storedAtReload[reloadCount];
    assert.ok(record, "deploy IDs must be in storage when reload is called");
    assert.deepEqual(JSON.parse(record), { previous, next });
  }

  await t.test("reads the meta tag on the first reload", () => {
    meta = new FakeMetaElement("release-1");
    assertReloadRecord(null, "release-1");
  });

  await t.test("uses window as a fallback and carries forward the last next ID", () => {
    // Seed the last deploy record without setting the one-reload flag.
    store.clear();
    store.set(
      deployKey,
      JSON.stringify({ previous: "release-0", next: "release-1" }),
    );
    meta = null;
    fakeWindow.__CHUNK_RELOAD_DEPLOY_ID = "release-2";
    assertReloadRecord("release-1", "release-2");
  });

  for (const raw of ["not json", "null", "42", "{}", '{"next":5}']) {
    await t.test(`reloads and replaces an invalid deploy record: ${raw}`, () => {
      store.clear();
      store.set(deployKey, raw);
      meta = new FakeMetaElement("release-3");
      assertReloadRecord(null, "release-3");
    });
  }

  await t.test("records null for a whitespace-only window deploy ID and still reloads", () => {
    store.clear();
    meta = null;
    fakeWindow.__CHUNK_RELOAD_DEPLOY_ID = "   ";
    assertReloadRecord(null, null);
  });

  await t.test("records null for a missing current deploy ID and still reloads", () => {
    store.clear();
    meta = null;
    delete fakeWindow.__CHUNK_RELOAD_DEPLOY_ID;
    assertReloadRecord(null, null);
  });

  await t.test("trims meta deploy ID and falls back to trimmed window ID when meta is blank", () => {
    store.clear();
    meta = new FakeMetaElement("  meta-1  ");
    delete fakeWindow.__CHUNK_RELOAD_DEPLOY_ID;
    assertReloadRecord(null, "meta-1");

    store.clear();
    meta = new FakeMetaElement("   ");
    fakeWindow.__CHUNK_RELOAD_DEPLOY_ID = "  win-1 ";
    assertReloadRecord(null, "win-1");
  });

  await t.test("falls back to window ID when HTMLMetaElement is not defined", () => {
    Reflect.deleteProperty(globalThis, "HTMLMetaElement");
    store.clear();
    meta = new FakeMetaElement("meta-2");
    fakeWindow.__CHUNK_RELOAD_DEPLOY_ID = "win-2";
    assertReloadRecord(null, "win-2");

    store.clear();
    delete fakeWindow.__CHUNK_RELOAD_DEPLOY_ID;
    assertReloadRecord(null, null);
  });
});
