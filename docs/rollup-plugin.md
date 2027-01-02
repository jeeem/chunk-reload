# Rollup Plugin Guide (`chunk-reload/rollup`)

Use `chunkReloadRollupPlugin` when bundling a client application directly with Rollup.

## Basic setup

```ts
// rollup.config.mjs
import { chunkReloadRollupPlugin } from "chunk-reload/rollup"

export default {
  input: "src/main.js",
  output: { dir: "dist", format: "es" },
  plugins: [chunkReloadRollupPlugin()],
}
```

## What the plugin does

1. **Installer injection (`install: true` by default):** Prepends `import "chunk-reload/install";` to entry modules unless the entry already imports it.
2. **Deploy ID global (`defineGlobal: true` by default):** Prepends an SSR-safe `if (typeof window !== "undefined") window.__CHUNK_RELOAD_DEPLOY_ID = ...;` statement to entry chunks using either your explicit `deployId` or a deterministic SHA-256 fingerprint of the non-HTML bundle outputs.
3. **HTML meta tag (`injectMeta: true` by default):** Inserts `<meta name="deploy-id" content="...">` into `<head>` for emitted `.html` assets, decoding byte arrays as UTF-8. Without a head element, the tag goes at the start of the asset.

Both JavaScript insertions follow any leading shebang and directives such as `'use strict'`. A blank `deployId` uses the fingerprint. For HTML-only output, provide an explicit ID because there are no non-HTML files to fingerprint.

## Options

- `deployId?: string`: Override the generated fingerprint with an explicit release identifier.
- `install?: boolean`: Set `false` to manage `chunk-reload/install` yourself.
- `injectMeta?: boolean`: Set `false` to skip modifying emitted `.html` assets.
- `defineGlobal?: boolean`: Set `false` to rely only on the `<meta name="deploy-id">` tag (for example under strict CSP without inline globals).
- `enabled?: boolean`: Set `false` to disable the plugin completely (for example in SSR or Node builds).
