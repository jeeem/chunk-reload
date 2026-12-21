import assert from "node:assert/strict";
import { test } from "node:test";
import { CHUNK_LOAD_MESSAGES, isChunkLoadFailure } from "../src/detect.ts";

/** Strings browsers and webpack use when a JS chunk 404s after a deploy. */
const KNOWN_CHUNK_LOAD_MESSAGES = [
  "Loading chunk",
  "Loading CSS chunk",
  "Loading css chunk",
  "Failed to load chunk",
  "Failed to fetch dynamically imported module",
  "error loading dynamically imported module",
  "Importing a module script failed",
  "Unable to preload CSS for",
] as const;

test("chunk-load message list matches the known strings", () => {
  assert.deepEqual([...CHUNK_LOAD_MESSAGES], [...KNOWN_CHUNK_LOAD_MESSAGES]);
});

test("ignores empty, primitive and message-less values", () => {
  for (const value of [null, undefined, 0, 42, true, false, "", {}, { code: 404 }]) {
    assert.equal(isChunkLoadFailure(value), false);
  }
});

test("ignores self-references without skipping a different nested error", () => {
  const wrapper: Record<string, unknown> = {};
  wrapper.error = wrapper;
  wrapper.reason = wrapper;
  wrapper.payload = wrapper;
  assert.equal(isChunkLoadFailure(wrapper), false);

  wrapper.payload = new Error("Loading chunk 9 failed");
  assert.equal(isChunkLoadFailure(wrapper), true);
});

test("each known chunk-load string is detected", () => {
  for (const marker of KNOWN_CHUNK_LOAD_MESSAGES) {
    assert.equal(isChunkLoadFailure(new Error(`before ${marker} after`)), true);
    assert.equal(isChunkLoadFailure({ message: marker }), true);
  }
  assert.equal(isChunkLoadFailure({ name: "ChunkLoadError" }), true);
  assert.equal(
    isChunkLoadFailure({ reason: new Error("Loading chunk 9 failed") }),
    true,
  );
  assert.equal(
    isChunkLoadFailure({ error: { message: "Importing a module script failed." } }),
    true,
  );
  assert.equal(isChunkLoadFailure("Loading chunk"), true);
  assert.equal(isChunkLoadFailure(new Error("Failed to fetch")), false);
  assert.equal(isChunkLoadFailure({ name: "TypeError", message: "x" }), false);
});

test("detects a named chunk-load error in a rejection reason", () => {
  assert.equal(isChunkLoadFailure({ reason: { name: "ChunkLoadError" } }), true);
  assert.equal(isChunkLoadFailure({ reason: { name: "TypeError" } }), false);
});

test("detects Vite CSS preload failures without matching unrelated errors", () => {
  const error = new Error("Unable to preload CSS for /assets/App-BBLnt7oG.css");
  assert.equal(isChunkLoadFailure(error), true);
  assert.equal(isChunkLoadFailure({ reason: error }), true);
  assert.equal(isChunkLoadFailure(new Error("Failed to fetch")), false);
  assert.equal(isChunkLoadFailure(new TypeError()), false);
});

test("detects a full dynamic import failure with a chunk URL", () => {
  const error = new TypeError(
    "Failed to fetch dynamically imported module: https://example.com/assets/chunk-3f2a1b.js",
  );
  assert.equal(isChunkLoadFailure(error), true);
  assert.equal(isChunkLoadFailure({ reason: error }), true);
});

test("detects Turbopack Failed to load chunk errors without matching unrelated errors", () => {
  const message = "Failed to load chunk /_next/static/chunks/23984.js from module 123";
  assert.equal(isChunkLoadFailure(message), true);
  assert.equal(isChunkLoadFailure(new Error(message)), true);
  assert.equal(isChunkLoadFailure({ reason: message }), true);
  assert.equal(isChunkLoadFailure({ reason: new Error(message) }), true);
  assert.equal(isChunkLoadFailure(new Error("Failed to fetch")), false);
  assert.equal(isChunkLoadFailure(new TypeError()), false);
});

test("detects webpack CSS chunk failures without matching unrelated errors", () => {
  for (const message of [
    "Loading CSS chunk 5 failed. (error: https://example.com/5.css)",
    "Loading css chunk 5 failed. (error: https://example.com/5.css)",
  ]) {
    assert.equal(isChunkLoadFailure(message), true);
    assert.equal(isChunkLoadFailure(new Error(message)), true);
    assert.equal(isChunkLoadFailure({ reason: message }), true);
    assert.equal(isChunkLoadFailure({ reason: new Error(message) }), true);
  }
  assert.equal(isChunkLoadFailure(new Error("Failed to fetch")), false);
  assert.equal(isChunkLoadFailure(new TypeError()), false);
});

test("detects a full Firefox dynamic import failure with a chunk URL", () => {
  const error = new TypeError(
    "error loading dynamically imported module: https://example.com/assets/chunk-3f2a1b.js",
  );
  assert.equal(isChunkLoadFailure(error), true);
  assert.equal(isChunkLoadFailure({ reason: error }), true);
  assert.equal(
    isChunkLoadFailure(new TypeError("NetworkError when attempting to fetch resource.")),
    false,
  );
});

test("detects chunk-load failures wrapped in error.cause without looping on self-references", () => {
  const chunkError = new Error("Loading chunk 42 failed.");
  const namedChunkError = Object.assign(new Error("boom"), { name: "ChunkLoadError" });

  assert.equal(isChunkLoadFailure(new Error("Route failed", { cause: chunkError })), true);
  assert.equal(isChunkLoadFailure(new Error("Route failed", { cause: namedChunkError })), true);
  assert.equal(isChunkLoadFailure({ cause: "Failed to load chunk /_next/static/1.js" }), true);
  assert.equal(isChunkLoadFailure(new Error("Route failed", { cause: new Error("timeout") })), false);
  assert.equal(isChunkLoadFailure({ cause: null }), false);

  const selfReferential: Record<string, unknown> = { message: "unrelated" };
  selfReferential.cause = selfReferential;
  assert.equal(isChunkLoadFailure(selfReferential), false);
});

test("detects chunk-load failures wrapped in cause inside payload, error, or reason without looping", () => {
  const dynamicImportError = new TypeError(
    "Failed to fetch dynamically imported module: /assets/a.js",
  );
  const chunkError = new Error("Loading chunk 9 failed");

  assert.equal(
    isChunkLoadFailure({ payload: new Error("outer", { cause: dynamicImportError }) }),
    true,
  );
  assert.equal(
    isChunkLoadFailure({ error: new Error("outer", { cause: chunkError }) }),
    true,
  );
  assert.equal(
    isChunkLoadFailure({ reason: new Error("outer", { cause: chunkError }) }),
    true,
  );
  assert.equal(
    isChunkLoadFailure({
      payload: new Error("outer", { cause: new Error("middle", { cause: chunkError }) }),
    }),
    true,
  );

  const cycleA: Record<string, unknown> = { message: "a" };
  const cycleB: Record<string, unknown> = { message: "b", cause: cycleA };
  cycleA.cause = cycleB;
  assert.equal(isChunkLoadFailure({ payload: cycleA }), false);
  assert.equal(isChunkLoadFailure({ error: cycleA }), false);
  assert.equal(isChunkLoadFailure({ reason: cycleA }), false);
});

test("detects Safari dynamic import failure directly and when wrapped", () => {
  const error = new TypeError("Importing a module script failed.");
  assert.equal(isChunkLoadFailure(error), true);
  assert.equal(isChunkLoadFailure({ reason: error }), true);
  assert.equal(isChunkLoadFailure({ payload: error }), true);
});

test("detects ChunkLoadError by name directly and when wrapped", () => {
  const error = Object.assign(new Error("boom"), { name: "ChunkLoadError" });
  assert.equal(isChunkLoadFailure(error), true);
  assert.equal(isChunkLoadFailure({ error }), true);
  assert.equal(isChunkLoadFailure({ reason: error }), true);
  assert.equal(isChunkLoadFailure({ payload: error }), true);
});

test("detects chunk-load failures nested three levels deep in cause", () => {
  const byName = Object.assign(new Error("boom"), { name: "ChunkLoadError" });
  const deepByName = new Error("level 1", {
    cause: new Error("level 2", { cause: byName }),
  });
  assert.equal(isChunkLoadFailure(deepByName), true);

  const byMessage = new TypeError(
    "Failed to fetch dynamically imported module: /assets/app.js",
  );
  const deepByMessage = new Error("level 1", {
    cause: new Error("level 2", { cause: byMessage }),
  });
  assert.equal(isChunkLoadFailure(deepByMessage), true);
});

test("terminates on two-node cause cycles directly and through wrappers", () => {
  const a: Record<string, unknown> = { message: "first unrelated error" };
  const b: Record<string, unknown> = { message: "second unrelated error", cause: a };
  a.cause = b;

  assert.equal(isChunkLoadFailure(a), false);
  assert.equal(isChunkLoadFailure({ error: a }), false);
  assert.equal(isChunkLoadFailure({ reason: a }), false);
  assert.equal(isChunkLoadFailure({ payload: a }), false);
});
