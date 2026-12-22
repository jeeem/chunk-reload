import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const repoRoot = resolve(import.meta.dirname, "..");
const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
const nodeCmd = process.execPath;

const cases = [
  { name: "no-vite", vite: null },
  { name: "vite-5", vite: "5" },
  { name: "vite-6", vite: "6" },
  { name: "vite-7", vite: "7" },
  { name: "vite-8", vite: "8" },
];

const tempRoot = mkdtempSync(join(tmpdir(), "chunk-reload-pack-"));
try {
  // Pack the built package into tempRoot so the repo working tree stays clean.
  const packOutput = execFileSync(
    npmCmd,
    ["pack", "--pack-destination", tempRoot, "--silent"],
    { cwd: repoRoot, encoding: "utf8", shell: process.platform === "win32" },
  ).trim();
  const tarball = join(tempRoot, packOutput.split(/\r?\n/).pop());
  assert.ok(tarball.endsWith(".tgz"), `expected tarball name, got: ${packOutput}`);

  for (const scenario of cases) {
    const dir = join(tempRoot, scenario.name);
    execFileSync(nodeCmd, ["-e", `require("node:fs").mkdirSync(${JSON.stringify(dir)}, { recursive: true })`]);
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ name: `smoke-${scenario.name}`, private: true, type: "module" }, null, 2),
    );

    const deps = [tarball];
    if (scenario.vite) {
      deps.push(`vite@${scenario.vite}`);
    } else {
      deps.push("typescript@^5.7.2");
    }

    // Plain npm install: no --force or --legacy-peer-deps.
    execFileSync(npmCmd, ["install", "--no-audit", "--no-fund", ...deps], {
      cwd: dir,
      stdio: "inherit",
      shell: process.platform === "win32",
    });

    // Both entrypoints must import cleanly in Node without a window global.
    execFileSync(
      nodeCmd,
      [
        "--input-type=module",
        "-e",
        [
          'import { installChunkReload } from "chunk-reload";',
          'import "chunk-reload/install";',
          'const off = installChunkReload();',
          'if (typeof off !== "function") throw new Error("expected noop uninstall function");',
          "off();",
        ].join("\n"),
      ],
      { cwd: dir, stdio: "inherit" },
    );

    if (!scenario.vite) {
      // Type-check package-root import with skipLibCheck off and no Vite installed.
      writeFileSync(
        join(dir, "check.ts"),
        'import { installChunkReload } from "chunk-reload";\nconst stop: () => void = installChunkReload();\nstop();\n',
      );
      writeFileSync(
        join(dir, "tsconfig.json"),
        JSON.stringify(
          {
            compilerOptions: {
              noEmit: true,
              strict: true,
              module: "NodeNext",
              moduleResolution: "NodeNext",
              types: [],
              skipLibCheck: false,
            },
            files: ["check.ts"],
          },
          null,
          2,
        ),
      );
      execFileSync(
        npxCmd,
        ["tsc", "-p", "tsconfig.json"],
        { cwd: dir, stdio: "inherit", shell: process.platform === "win32" },
      );
      console.log(`PASS ${scenario.name} (install + SSR import + tsc --skipLibCheck=false)`);
      continue;
    }

    // Vite production build check: HTML must contain a deploy-id meta tag.
    writeFileSync(
      join(dir, "index.html"),
      '<!doctype html><html><head></head><body><script type="module" src="/entry.js"></script></body></html>',
    );
    writeFileSync(join(dir, "entry.js"), 'console.log("smoke");');
    execFileSync(
      nodeCmd,
      [
        "--input-type=module",
        "-e",
        [
          'import { build } from "vite";',
          'import { chunkReloadPlugin } from "chunk-reload/vite";',
          'await build({ logLevel: "silent", plugins: [chunkReloadPlugin()], build: { outDir: "dist" } });',
        ].join("\n"),
      ],
      { cwd: dir, stdio: "inherit" },
    );
    const html = readFileSync(join(dir, "dist", "index.html"), "utf8");
    assert.match(html, /<meta name="deploy-id" content="[^"]+"/, `${scenario.name}: missing deploy-id meta tag`);
    console.log(`PASS ${scenario.name} (install + SSR import + Vite build)`);
  }
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}
