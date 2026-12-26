# Use chunk-reload with Remix and React Router v7

Apps using Remix (Vite) or React Router v7 in framework mode split routes and client loaders/actions into hashed JavaScript chunks. When a user keeps a tab open across a deploy and navigates to a lazy route, the browser can request a chunk URL that no longer exists. `chunk-reload` detects those stale-chunk errors and triggers a single reload per tab session so the user receives the new build.

## Install

```sh
npm install chunk-reload
```

## Vite plugin setup

Add `chunkReloadPlugin()` from `chunk-reload/vite` to your `vite.config.ts`. The plugin checks `command === "build" && !env.isSsrBuild && !config.build?.ssr`, so SSR builds are skipped automatically.

```ts
import { vitePlugin as remix } from "@remix-run/dev"
import { defineConfig } from "vite"
import { chunkReloadPlugin } from "chunk-reload/vite"

export default defineConfig({
  plugins: [remix(), chunkReloadPlugin()],
})
```

For React Router v7 framework mode, place `chunkReloadPlugin()` alongside `reactRouter()` from `@react-router/dev/vite`:

```ts
import { reactRouter } from "@react-router/dev/vite"
import { defineConfig } from "vite"
import { chunkReloadPlugin } from "chunk-reload/vite"

export default defineConfig({
  plugins: [reactRouter(), chunkReloadPlugin()],
})
```

Options accepted by `chunkReloadPlugin`:

- `deployId`: optional non-blank release ID or commit SHA. When omitted, a fingerprint is derived from the emitted JS and asset files.
- `install: false`: inject only the `deploy-id` meta tag when you register the client installer manually.
- `enabled: false`: disable both the meta tag and the installer.

Note: `transformIndexHtml` only runs when Vite emits HTML files. In SSR framework apps where the server renders the document (`app/root.tsx`), keep the manual client installer below so listeners are always active in the browser.

## Client entry setup (`app/entry.client.tsx`)

Import `chunk-reload/install` at the top of `app/entry.client.tsx` (or call `installChunkReload()` before `hydrateRoot`) so the installer never runs during SSR or breaks hydration:

```tsx
import { StrictMode, startTransition } from "react"
import { hydrateRoot } from "react-dom/client"
import { HydratedRouter } from "react-router/dom"
import { installChunkReload } from "chunk-reload"

installChunkReload({
  onBeforeReload({ nextDeployId }) {
    console.info("Reloading to load a new deploy", nextDeployId)
  },
})

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <HydratedRouter />
    </StrictMode>,
  )
})
```

In Remix, import `RemixBrowser` from `@remix-run/react` instead of `HydratedRouter`.

## Recover route-level errors in `app/root.tsx`

When a route chunk fails during navigation, Remix and React Router catch the error and pass it to your root `ErrorBoundary` before it reaches the global listeners. Forward it to `handleRouteChunkError(error, options)` from `chunk-reload/react-router`:

```tsx
import { useEffect } from "react"
import { isRouteErrorResponse, useRouteError } from "react-router"
import { handleRouteChunkError } from "chunk-reload/react-router"

export function ErrorBoundary() {
  const error = useRouteError()

  useEffect(() => {
    handleRouteChunkError(error)
  }, [error])

  if (isRouteErrorResponse(error)) {
    return (
      <main>
        <h1>
          {error.status} {error.statusText}
        </h1>
      </main>
    )
  }

  return (
    <main>
      <h1>Something went wrong</h1>
      <p>Please reload the page to try again.</p>
    </main>
  )
}
```

`handleRouteChunkError` unwraps common wrapper keys (`error`, `reason`, `payload`, `cause`), returns `false` during SSR or for non-chunk errors, and shares the same one-reload-per-tab `sessionStorage` guard as `installChunkReload`.

## Caching checklist

- **`build/client/assets/*` (content-hashed files):** serve with `Cache-Control: public, max-age=31536000, immutable`.
- **HTML document responses:** serve with `Cache-Control: no-cache` (or short revalidation) so a reload always fetches the document pointing at the latest asset filenames.

## Related guides

- [Vite plugin guide](vite-plugin.md)
- [Framework recipes](framework-recipes.md)
- [Forwarding caught chunk errors](caught-errors.md)
- [CDN caching](cdn-caching.md)
- [Troubleshooting](troubleshooting.md)
