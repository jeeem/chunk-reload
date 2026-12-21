# Chunk-load error reference

Compare the value delivered to the listener with the examples below. Browser and bundler names are clues. The [detector](../src/detect.ts) checks for case-sensitive substrings in a string or an object's `message`. URLs and chunk IDs can vary.

| Example message | Possible source | Event to check | Default match |
| --- | --- | --- | --- |
| `Failed to fetch dynamically imported module: /assets/app.js` | [Chromium](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/script/dynamic_module_resolver.cc) (Chrome or Edge) | `unhandledrejection` | Yes |
| `error loading dynamically imported module: /assets/app.js` | Firefox | `unhandledrejection` | Yes |
| `Importing a module script failed.` | Safari | `unhandledrejection` | Yes |
| `Loading chunk 9 failed` | webpack | `unhandledrejection` or `error` | Yes, even without `failed` |
| `Loading CSS chunk 9 failed` | webpack with mini-css-extract-plugin | `unhandledrejection` or `error` | Yes |
| `Loading css chunk 9 failed` | webpack built-in CSS loader | `unhandledrejection` or `error` | Yes |
| `Failed to load chunk /_next/static/chunks/app.js` | Next.js with Turbopack | `unhandledrejection` or `error` | Yes |
| `Unable to preload CSS for /assets/app.css` | [Vite preload helper](https://github.com/vitejs/vite/blob/main/packages/vite/src/node/plugins/importAnalysisBuild.ts) | `vite:preloadError` | Yes |
| `Unable to preload CSS` | Shortened preload message | `vite:preloadError` if forwarded by Vite | No, custom `match` needed for this text alone |
| `MIME type of "text/html"` | Possible CDN fallback to index.html | Check for a separate import rejection or `error` | No, custom `match` needed for this text alone |

An object with `name === "ChunkLoadError"` also matches, even with an unrelated message. The string `"ChunkLoadError"` alone does not. See the [detector tests](../test/detect.test.ts) for more examples.

## Trace a missed reload

1. Check which event reached the [listener](../src/install.ts). For an unhandled import rejection, inspect `event.reason`. For an uncaught exception (`error`), inspect `event.error ?? event.message`. For `vite:preloadError`, pass the whole event to `isChunkLoadFailure()`. The detector checks its `payload` too.
2. For a MIME type warning, inspect the failed script request in the Network panel. If the response contains your HTML shell, check the CDN fallback rule. A separate import rejection may already match. Console text alone never calls the listener.
3. If the delivered value misses the detector, use `installChunkReload({ match })` only for a failure you can identify as a missing chunk. Return `true` to request a reload. Avoid matching every MIME type warning.
4. If the value matches, check `sessionStorage`. Even a custom match allows only one reload while `chunk-reload:once` is set. If storage access throws, the listener skips the reload.
