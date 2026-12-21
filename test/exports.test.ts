import assert from "node:assert/strict";
import { test } from "node:test";
import { CHUNK_LOAD_MESSAGES as rootMessages } from "../dist/index.js";
import { CHUNK_LOAD_MESSAGES as detectMessages } from "../src/detect.ts";

test("package root re-exports CHUNK_LOAD_MESSAGES", () => {
  assert.deepEqual([...rootMessages], [...detectMessages]);
});
