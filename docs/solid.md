# Use chunk-reload with SolidJS and SolidStart

SolidJS apps built with Vite and SolidStart apps built with Vinxi split lazy routes and components into separate JavaScript chunks. After a deploy, an open tab can request a chunk filename that no longer exists. `chunk-reload` detects those stale-chunk errors and reloads the page once per tab session so the user receives the new build.

## Install

```sh
npm install chunk-reload
```

## Vite plugin setup (SolidJS SPA)

For client production builds that process HTML, add `chunkReloadPlugin()` from `chunk-reload/vite` to `vite.config.ts`:

```ts
import { defineConfig } from "vite"
import solid from "vite-plugin-solid"
import { chunkReloadPlugin } from "chunk-reload/vite"

export default defineConfig({
  plugins: [solid(), chunkReloadPlugin()],
})
```

The plugin runs only during client production builds (`command === "build"` and not SSR). It injects `<meta name="deploy-id" content="...">` into the generated HTML and prepends `import "chunk-reload/install"` to the page.

Options accepted by `chunkReloadPlugin`:

- `deployId`: optional non-blank release ID or commit SHA. When omitted, a fingerprint is derived from the emitted JS and asset files.
- `install: false`: inject only the `deploy-id` meta tag so you can keep a manual client installer.
- `enabled: false`: disable both the meta tag and the installer.

## SolidStart setup (Vinxi / SSR)

In SolidStart, HTML is rendered by the server, so `transformIndexHtml` does not run on every response. Pass `chunkReloadPlugin()` in `app.config.ts` inside `vite.plugins` only if your build emits static HTML, or use the manual client-only setup below in `src/entry-client.tsx`.

```ts
// app.config.ts
import { defineConfig } from "@solidjs/start/config"
import { chunkReloadPlugin } from "chunk-reload/vite"

export default defineConfig({
  vite: {
    plugins: [chunkReloadPlugin()],
  },
})
```

For full SSR SolidStart apps, avoid touching browser globals in `src/entry-server.tsx` and register the listener strictly inside `src/entry-client.tsx`.

## Manual client-only setup

Import `chunk-reload/install` at the top of `src/index.tsx` (SolidJS SPA) or `src/entry-client.tsx` (SolidStart):

```ts
import "chunk-reload/install"
```

To customize behavior, call `installChunkReload()` directly instead:

```ts
import { installChunkReload } from "chunk-reload"

const uninstall = installChunkReload({
  onBeforeReload({ nextDeployId }) {
    console.info("Reloading to pick up a new deploy", nextDeployId)
  },
})
```

`installChunkReload` registers global `error`, `unhandledrejection`, and `vite:preloadError` listeners, returns a cleanup function, and shares the one-reload-per-tab guard stored in `sessionStorage`.

## Handle lazy failures in Solid `<ErrorBoundary>`

If a lazy route or component created with `lazy(() => import("./Page"))` fails inside a Solid `<ErrorBoundary>`, the error may not trigger a reload automatically once the one-reload-per-tab guard is already spent (or if `sessionStorage` is unavailable). Use `isChunkLoadFailure(err)` to show a clear manual reload fallback instead of a generic crash message:

```tsx
import { ErrorBoundary, Show, type ParentProps } from "solid-js"
import { isChunkLoadFailure } from "chunk-reload"

export function RouteErrorBoundary(props: ParentProps) {
  return (
    <ErrorBoundary
      fallback={(err) => (
        <Show
          when={isChunkLoadFailure(err)}
          fallback={<p>Something went wrong.</p>}
        >
          <div>
            <p>A new version of this app is available.</p>
            <button type="button" onClick={() => window.location.reload()}>
              Reload page
            </button>
          </div>
        </Show>
      )}
    >
      {props.children}
    </ErrorBoundary>
  )
}
```

## Common SolidJS and Vite error messages

`isChunkLoadFailure` recognizes the stale-chunk messages commonly emitted by Vite, SolidJS, and browsers after a deploy, including:

- `Failed to fetch dynamically imported module`
- `vite:preloadError` (emitted by Vite when a dynamic import or CSS preload fails)
- `Expected a JavaScript module script but the server responded with a MIME type of "text/html"` (when a SPA fallback serves `index.html` for a deleted chunk URL)

## Related guides

- [Vite plugin guide](vite-plugin.md)
- [Framework recipes](framework-recipes.md)
- [Forwarding caught chunk errors](caught-errors.md)
- [CDN caching](cdn-caching.md)
- [Troubleshooting](troubleshooting.md)
