import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { build, version as viteVersion } from "vite";
import { chunkReloadPlugin } from "chunk-reload/vite";

const viteMajor = Number.parseInt(viteVersion, 10);

async function withFixture(run: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(process.cwd(), ".vite-test-"));
  try {
    await writeFile(
      join(root, "index.html"),
      '<!doctype html><html><head></head><body><script type="module" src="/entry.js"></script></body></html>',
    );
    await writeFile(join(root, "entry.js"), 'console.log("first build");');
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function fixtureBuild(
  root: string,
  options?: Parameters<typeof chunkReloadPlugin>[0],
  ssr?: string,
) {
  const result = await build({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [chunkReloadPlugin(options)],
    build: { write: false, minify: false, ssr },
  });
  assert(!Array.isArray(result) && "output" in result);
  const html = result.output.find((o) => o.type === "asset" && o.fileName === "index.html");
  const js = result.output
    .filter((o) => o.type === "chunk")
    .map((o) => o.code)
    .join("\n");
  return { html: html && "source" in html ? String(html.source) : "", js };
}

const readId = (html: string) => /<meta name="deploy-id" content="([^"]+)"/.exec(html)?.[1];

test("Vite client build injects a deterministic deploy ID and bundles the installer", () =>
  withFixture(async (root) => {
    const first = await fixtureBuild(root);
    const id = readId(first.html);
    assert.match(id ?? "", /^[a-f0-9]{16}$/);
    assert.match(first.js, /vite:preloadError/);
    assert.equal(readId((await fixtureBuild(root)).html), id);
    await writeFile(join(root, "entry.js"), 'console.log("second build");');
    assert.notEqual(readId((await fixtureBuild(root)).html), id);
  }));

// Vite 5 does not HTML-escape attribute values returned from transformIndexHtml,
// so special characters like double quotes produce a broken meta tag on Vite 5.
test(
  "Vite client build inserts an explicit deploy ID and escapes special characters",
  { skip: viteMajor < 6 && "Vite 5 does not escape transformIndexHtml attribute values" },
  () =>
    withFixture(async (root) => {
      const { html } = await fixtureBuild(root, { deployId: "release<&\"'>" });
      assert.equal(readId(html), "release&lt;&amp;&quot;&#39;&gt;");
      assert(!html.includes('release<&"'));
    }),
);

test("Vite client build can inject only the meta tag or disable the plugin", () =>
  withFixture(async (root) => {
    const metaOnly = await fixtureBuild(root, { deployId: "meta-only", install: false });
    assert.equal(readId(metaOnly.html), "meta-only");
    assert(!metaOnly.js.includes("vite:preloadError"));
    const disabled = await fixtureBuild(root, { deployId: "disabled", enabled: false });
    assert(!disabled.html.includes("deploy-id"));
    assert(!disabled.js.includes("vite:preloadError"));
    assert.match(disabled.js, /first build/);
  }));

test("Vite SSR output does not include the installer", () =>
  withFixture(async (root) => {
    await writeFile(join(root, "entry.js"), 'export const render = () => "server";');
    const { html, js } = await fixtureBuild(root, { deployId: "server" }, "entry.js");
    assert.equal(html, "");
    assert(!js.includes("vite:preloadError"));
    assert.match(js, /server/);
  }));
