# Use chunk-reload with Module Federation and micro-frontends

In Webpack or Rspack Module Federation setups, the host shell and each remote application deploy independently. When a remote ships a new build, an already-open host tab can still hold a cached manifest or chunk URL pointing to a deleted `remoteEntry.js` or federated async chunk, causing `ChunkLoadError: Loading chunk ... failed` or `Loading script failed`.

`chunk-reload` catches those stale-chunk errors and reloads the tab once per session so the browser fetches the updated host and remote entrypoints.

## Install once in the host shell

Install `chunk-reload` in the host shell rather than calling `installChunkReload()` inside every remote. Multiple independent installers on the same page register duplicate global listeners.

### Webpack 5 host

Add `chunkReloadWebpackPlugin()` from `chunk-reload/webpack` alongside `HtmlWebpackPlugin`:

```ts
import HtmlWebpackPlugin from "html-webpack-plugin"
import { chunkReloadWebpackPlugin } from "chunk-reload/webpack"

export default {
  plugins: [
    new HtmlWebpackPlugin({ cache: false }),
    chunkReloadWebpackPlugin({
      deployId: process.env.DEPLOY_ID,
    }),
  ],
}
```

### Rspack host

Add `ChunkReloadRspackPlugin` from `chunk-reload/rspack` alongside `HtmlRspackPlugin`:

```ts
import { HtmlRspackPlugin } from "@rspack/core"
import { ChunkReloadRspackPlugin } from "chunk-reload/rspack"

export default {
  plugins: [
    new HtmlRspackPlugin(),
    new ChunkReloadRspackPlugin({
      deployId: process.env.DEPLOY_ID,
    }),
  ],
}
```

Both plugins accept `{ deployId?, install?, enabled? }`. Pass `install: false` if you already register the listener manually in your host bootstrap entry.

### Manual host bootstrap

If your host does not use an HTML plugin, install the listener once at the top of the host bootstrap entrypoint:

```ts
import { installChunkReload } from "chunk-reload"

installChunkReload({
  onBeforeReload({ nextDeployId }) {
    console.info("Reloading host after federated chunk failure", nextDeployId)
  },
})
```

## Custom remote-loader errors with `match`

If a federation runtime wraps or rewrites the underlying chunk error, use `match` in `installChunkReload` to recognize it alongside the built-in detector:

```ts
import { installChunkReload } from "chunk-reload"

installChunkReload({
  match(error) {
    return (
      error instanceof Error &&
      error.message.includes("Failed to load remote entry")
    )
  },
})
```

## Single-reload guard when a remote is down

The installer stores a one-reload-per-tab guard in `sessionStorage`. If a remote origin is actually unreachable (rather than stale after a deploy), the tab reloads at most once instead of entering an infinite reload loop. If `sessionStorage` is unavailable or blocked, no automatic reload is triggered.

## Caching recommendations

- **`remoteEntry.js` and HTML shell responses:** serve with `Cache-Control: no-cache` so a reload fetches the latest remote manifest and entry filenames.
- **Content-hashed federated async chunks:** serve with `Cache-Control: public, max-age=31536000, immutable`.

## Related guides

- [Webpack plugin guide](webpack-plugin.md)
- [Rspack plugin guide](rspack-plugin.md)
- [CDN caching](cdn-caching.md)
- [Error reference](error-reference.md)
