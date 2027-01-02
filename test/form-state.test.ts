import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { installChunkReload } from "../dist/index.js";
import {
  clearFormState,
  createFormStatePreserver,
  restoreFormState,
  saveFormState,
} from "../dist/form-state.js";

function installGlobals(
  t: { after: (fn: () => void) => void },
  overrides: Record<string, unknown>,
) {
  for (const [key, value] of Object.entries(overrides)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    if (value === undefined) {
      Reflect.deleteProperty(globalThis, key);
    } else {
      Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    }
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
}

interface FakeControl {
  tagName: string;
  type?: string;
  id?: string;
  name?: string;
  value?: string;
  checked?: boolean;
  multiple?: boolean;
  options?: Array<{ value: string; selected: boolean }>;
  attrs: Record<string, string>;
  events: string[];
  getAttribute: (name: string) => string | null;
  hasAttribute: (name: string) => boolean;
  closest: (selector: string) => null;
  dispatchEvent: (event: Event) => boolean;
}

function makeControl(init: {
  tagName: string;
  type?: string;
  id?: string;
  name?: string;
  value?: string;
  checked?: boolean;
  multiple?: boolean;
  options?: Array<{ value: string; selected: boolean }>;
  attrs?: Record<string, string>;
}): FakeControl {
  const attrs = { ...(init.attrs ?? {}) };
  const events: string[] = [];
  return {
    tagName: init.tagName,
    type: init.type,
    id: init.id,
    name: init.name,
    value: init.value ?? "",
    checked: init.checked ?? false,
    multiple: init.multiple ?? false,
    options: init.options,
    attrs,
    events,
    getAttribute: (name: string) => (name in attrs ? attrs[name] : null),
    hasAttribute: (name: string) => name in attrs,
    closest: () => null,
    dispatchEvent: (event: Event) => {
      events.push(event.type);
      return true;
    },
  };
}

function createStorage() {
  const map = new Map<string, string>();
  return {
    map,
    api: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, String(v));
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    },
  };
}

test("package.json exports ./form-state subpath and keeps sideEffects minimal", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.deepEqual(pkg.exports["./form-state"], {
    types: "./dist/form-state.d.ts",
    import: "./dist/form-state.js",
  });
  assert.deepEqual(pkg.sideEffects, ["./dist/install-entry.js"]);
});

test("SSR and throwing sessionStorage safely no-op", (t) => {
  installGlobals(t, { window: undefined, document: undefined });
  assert.equal(saveFormState(), false);
  assert.equal(restoreFormState(), false);
  assert.doesNotThrow(() => clearFormState());

  installGlobals(t, {
    window: {},
    document: { querySelectorAll: () => [makeControl({ tagName: "INPUT", id: "name", value: "Ada" })] },
    location: { pathname: "/edit", search: "" },
    sessionStorage: {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    },
  });
  assert.equal(saveFormState(), false);
  assert.equal(restoreFormState(), false);
  assert.doesNotThrow(() => clearFormState());
});

test("saves and restores text, textarea, select, checkbox, and radio while skipping sensitive fields", (t) => {
  const storage = createStorage();
  const text = makeControl({ tagName: "INPUT", type: "text", id: "title", value: "Draft post" });
  const area = makeControl({ tagName: "TEXTAREA", name: "body", value: "Hello world" });
  const select = makeControl({ tagName: "SELECT", id: "category", value: "release" });
  const multi = makeControl({
    tagName: "SELECT",
    id: "tags",
    multiple: true,
    options: [
      { value: "a", selected: true },
      { value: "b", selected: false },
      { value: "c", selected: true },
    ],
  });
  const check = makeControl({ tagName: "INPUT", type: "checkbox", id: "agree", checked: true });
  const radioA = makeControl({ tagName: "INPUT", type: "radio", name: "plan", value: "pro", checked: false });
  const radioB = makeControl({ tagName: "INPUT", type: "radio", name: "plan", value: "team", checked: true });

  // Must be skipped
  const pass = makeControl({ tagName: "INPUT", type: "password", id: "pw", value: "secret123" });
  const file = makeControl({ tagName: "INPUT", type: "file", id: "upload", value: "C:\\fakepath\\a.png" });
  const hidden = makeControl({ tagName: "INPUT", type: "hidden", id: "csrf", value: "tok" });
  const noAuto = makeControl({
    tagName: "INPUT",
    type: "text",
    id: "otp",
    value: "999999",
    attrs: { autocomplete: "off" },
  });
  const ignored = makeControl({
    tagName: "INPUT",
    type: "text",
    id: "skipme",
    value: "do-not-save",
    attrs: { "data-chunk-reload-ignore": "" },
  });

  const all = [text, area, select, multi, check, radioA, radioB, pass, file, hidden, noAuto, ignored];

  installGlobals(t, {
    window: {},
    document: { querySelectorAll: () => all },
    location: { pathname: "/compose", search: "?step=2" },
    sessionStorage: storage.api,
  });

  const preserver = createFormStatePreserver();
  assert.equal(preserver.save(), true);

  const raw = storage.map.get("chunk-reload:form-state") ?? "";
  assert.ok(!raw.includes("secret123"), "must never store password values");
  assert.ok(!raw.includes("fakepath"), "must never store file input values");
  assert.ok(!raw.includes("tok"), "must never store hidden input values");
  assert.ok(!raw.includes("999999"), "must never store autocomplete=off values");
  assert.ok(!raw.includes("do-not-save"), "must never store data-chunk-reload-ignore values");

  // Reset fields as after reload
  text.value = "";
  area.value = "";
  select.value = "";
  multi.options!.forEach((o) => {
    o.selected = false;
  });
  check.checked = false;
  radioB.checked = false;

  assert.equal(preserver.restore(), true);
  assert.equal(text.value, "Draft post");
  assert.equal(area.value, "Hello world");
  assert.equal(select.value, "release");
  assert.deepEqual(
    multi.options!.filter((o) => o.selected).map((o) => o.value),
    ["a", "c"],
  );
  assert.equal(check.checked, true);
  assert.equal(radioA.checked, false);
  assert.equal(radioB.checked, true);
  assert.deepEqual(text.events, ["input", "change"]);

  // One-shot restore: second restore returns false and snapshot is cleared.
  assert.equal(storage.map.has("chunk-reload:form-state"), false);
  assert.equal(preserver.restore(), false);
});

test("enforces TTL expiration and URL matching on restore", (t) => {
  const storage = createStorage();
  const field = makeControl({ tagName: "INPUT", type: "text", id: "note", value: "saved" });
  let pathname = "/form";

  installGlobals(t, {
    window: {},
    document: { querySelectorAll: () => [field] },
    location: {
      get pathname() {
        return pathname;
      },
      search: "",
    },
    sessionStorage: storage.api,
  });

  assert.equal(saveFormState(), true);
  // Simulate expired snapshot
  const expired = JSON.parse(storage.map.get("chunk-reload:form-state")!);
  expired.savedAt = Date.now() - 120_000;
  storage.map.set("chunk-reload:form-state", JSON.stringify(expired));

  field.value = "";
  assert.equal(restoreFormState({ ttlMs: 60_000 }), false);
  assert.equal(field.value, "");
  assert.equal(storage.map.has("chunk-reload:form-state"), false);

  // URL mismatch skips restore and clears snapshot
  field.value = "saved";
  assert.equal(saveFormState(), true);
  pathname = "/other";
  field.value = "";
  assert.equal(restoreFormState(), false);
  assert.equal(field.value, "");
});

test("integrates with installChunkReload({ onBeforeReload })", (t) => {
  const storage = createStorage();
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  let reloads = 0;
  const field = makeControl({ tagName: "INPUT", type: "text", id: "comment", value: "unsaved comment" });

  const win = {
    addEventListener(type: string, fn: (event: unknown) => void) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener(type: string, fn: (event: unknown) => void) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type: string, event: unknown) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn(event);
    },
  };

  installGlobals(t, {
    window: win,
    document: {
      querySelector: () => null,
      querySelectorAll: () => [field],
    },
    location: {
      pathname: "/post/1",
      search: "",
      reload: () => {
        reloads += 1;
      },
    },
    sessionStorage: storage.api,
  });

  const preserver = createFormStatePreserver({ dispatchEvents: false });
  const uninstall = installChunkReload({
    onBeforeReload: () => {
      preserver.save();
    },
  });
  try {
    win.dispatch("unhandledrejection", {
      reason: new TypeError("Failed to fetch dynamically imported module: /assets/chunk.js"),
    });
    assert.equal(reloads, 1);

    // Simulate fresh page mount after reload
    field.value = "";
    assert.equal(preserver.restore(), true);
    assert.equal(field.value, "unsaved comment");
    assert.deepEqual(field.events, []);
  } finally {
    uninstall();
  }
});
