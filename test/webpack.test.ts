import assert from "node:assert/strict";
import { test } from "node:test";
import { chunkReloadWebpackPlugin } from "chunk-reload/webpack";

function hook<T>() {
  const callbacks: ((data: T) => void)[] = [];
  return {
    tap(_name: string, callback: (data: T) => void) {
      callbacks.push(callback);
    },
    call(data: T) {
      for (const callback of callbacks) callback(data);
    },
  };
}

function fixture() {
  const alterAssetTagGroups = hook<{ headTags: unknown[] }>();
  class HtmlWebpackPlugin {
    static getHooks() {
      return { alterAssetTagGroups };
    }
  }
  const hooks = { afterEnvironment: hook<void>(), thisCompilation: hook<{ hash?: string | null }>() };
  const entry = { main: { import: ["./app.js"] } };
  class CustomHtml extends HtmlWebpackPlugin {}
  const compiler = { hooks, options: { entry, plugins: [new CustomHtml()] } };
  function page() {
    const headTags: unknown[] = [];
    alterAssetTagGroups.call({ headTags });
    return headTags;
  }
  return { compiler, hooks, entry, page };
}

test("uses the final compilation hash for every page and prepends the installer", () => {
  const { compiler, hooks, entry, page } = fixture();
  chunkReloadWebpackPlugin().apply(compiler);
  hooks.afterEnvironment.call();
  assert.deepEqual(entry.main.import, ["chunk-reload/install", "./app.js"]);
  const compilation = { hash: "" };
  hooks.thisCompilation.call(compilation);
  compilation.hash = "abc123";
  for (const tags of [page(), page()]) {
    assert.deepEqual(tags, [{
      tagName: "meta", voidTag: true, attributes: { name: "deploy-id", content: "abc123" },
    }]);
  }
});

test("escapes a custom Webpack ID and respects install: false", () => {
  const { compiler, hooks, entry, page } = fixture();
  chunkReloadWebpackPlugin({ deployId: 'a"&<>', install: false }).apply(compiler);
  hooks.afterEnvironment.call();
  hooks.thisCompilation.call({ hash: "ignored" });
  assert.deepEqual(entry.main.import, ["./app.js"]);
  assert.deepEqual(page(), [{
    tagName: "meta", voidTag: true,
    attributes: { name: "deploy-id", content: "a&quot;&amp;&lt;&gt;" },
  }]);
});

test("leaves escaping to HtmlRspackPlugin", () => {
  const { compiler, hooks } = fixture();
  const alterAssetTagGroups = hook<{ headTags: unknown[] }>();
  class HtmlRspackPlugin {
    static getCompilationHooks() {
      return { alterAssetTagGroups };
    }
  }
  compiler.options.plugins = [new HtmlRspackPlugin()];
  chunkReloadWebpackPlugin({ deployId: "a&b" }).apply(compiler);
  hooks.thisCompilation.call({});
  const headTags: unknown[] = [];
  alterAssetTagGroups.call({ headTags });
  assert.deepEqual(headTags, [{
    tagName: "meta", voidTag: true, attributes: { name: "deploy-id", content: "a&b" },
  }]);
});

test("can install without an HTML plugin", () => {
  const { compiler, hooks, entry, page } = fixture();
  compiler.options.plugins = [];
  chunkReloadWebpackPlugin().apply(compiler);
  hooks.afterEnvironment.call();
  hooks.thisCompilation.call({ hash: "abc" });
  assert.deepEqual(page(), []);
  assert.equal(entry.main.import[0], "chunk-reload/install");
});

test("disabled plugin leaves entries and HTML alone", () => {
  const { compiler, hooks, entry, page } = fixture();
  chunkReloadWebpackPlugin({ enabled: false }).apply(compiler);
  hooks.afterEnvironment.call();
  hooks.thisCompilation.call({ hash: "abc" });
  assert.deepEqual(page(), []);
  assert.deepEqual(entry.main.import, ["./app.js"]);
});

test("moves an existing installer to the front once for each entry", () => {
  const { compiler, hooks, entry } = fixture();
  const id = "chunk-reload/install";
  entry.main.import.push(id, id);
  const other = { import: ["./other.js"] };
  Object.assign(entry, { other });
  chunkReloadWebpackPlugin().apply(compiler);
  hooks.afterEnvironment.call();
  assert.deepEqual(entry.main.import, [id, "./app.js"]);
  assert.deepEqual(other.import, [id, "./other.js"]);
});

test("rejects invalid options before compilation", () => {
  // @ts-expect-error Invalid JavaScript input
  assert.throws(() => chunkReloadWebpackPlugin({ deployId: 42 }), /deployId/);
  // @ts-expect-error Invalid JavaScript input
  assert.throws(() => chunkReloadWebpackPlugin({ install: "false" }), /install/);
});
