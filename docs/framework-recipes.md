# Framework recipes

Install the listener once per app. Use either `import "chunk-reload/install"` or `installChunkReload()`.

## Next.js

Both routers can use the same `components/ChunkReloadListener.tsx`. To record a deploy ID, set `NEXT_PUBLIC_BUILD_ID` to your build ID or commit SHA before running `next build`.

```tsx
"use client"

import { useEffect } from "react"
import { installChunkReload } from "chunk-reload"

export function ChunkReloadListener() {
  useEffect(() => {
    const buildId = process.env.NEXT_PUBLIC_BUILD_ID
    if (buildId) window.__CHUNK_RELOAD_DEPLOY_ID = buildId
    return installChunkReload()
  }, [])

  return null
}
```

The effect runs only in the browser. React calls the returned uninstall function on unmount.

### App Router

Render the listener in `app/layout.tsx`. The layout can stay a Server Component.

```tsx
import type { ReactNode } from "react"
import { ChunkReloadListener } from "../components/ChunkReloadListener"

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ChunkReloadListener />
        {children}
      </body>
    </html>
  )
}
```

### Pages Router

Render the listener alongside the page in `pages/_app.tsx`.

```tsx
import type { AppProps } from "next/app"
import { ChunkReloadListener } from "../components/ChunkReloadListener"

export default function App({ Component, pageProps }: AppProps) {
  return (
    <>
      <ChunkReloadListener />
      <Component {...pageProps} />
    </>
  )
}
```

## Vue 3

Add this import at the top of `src/main.ts` or your client entry if you use SSR.

```ts
import "chunk-reload/install"
```

For lazy-loaded route components, Vue Router 4+ catches errors before they reach
the global listeners. Install the router adapter alongside the global installer,
before `app.use(router)` starts the initial navigation:

```ts
import { installVueRouterChunkReload } from "chunk-reload/vue"

const stop = installVueRouterChunkReload(router)
app.use(router)
```

The adapter accepts the same options, including `onBeforeReload`, and shares the
one-reload-per-tab guard. Call `stop()` when disposing of the router. It ignores
unrelated navigation errors unless explicitly matched by the optional `match`
callback, and does nothing in SSR.

## Nuxt

Create `app/plugins/chunk-reload.client.ts` (Nuxt 4) or `plugins/chunk-reload.client.ts` (Nuxt 3). The `.client.ts` suffix keeps the plugin out of SSR.

```ts
import { installChunkReload } from "chunk-reload"
import { installVueRouterChunkReload } from "chunk-reload/vue"

export default defineNuxtPlugin(() => {
  installChunkReload()
  installVueRouterChunkReload(useRouter())
})
```

## SvelteKit

Add this import at the top of `src/hooks.client.ts`.

```ts
import "chunk-reload/install"
```

## Angular

In `src/main.ts`, call the installer before your existing `bootstrapApplication()` call.

```ts
import { installChunkReload } from "chunk-reload"

installChunkReload()
```
