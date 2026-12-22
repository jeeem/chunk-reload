# Vite plugin

For a Vite 7 app that builds its own HTML, the plugin adds a deploy ID to
each page and bundles the listener that reloads the tab once after a chunk
fails to load.

Check your Vite version first. The declared peer range is `^7.0.0`,
so npm can report a dependency conflict (`ERESOLVE`) on Vite 8.

```sh
npm install chunk-reload
```

Add the plugin to your existing `vite.config.ts`:

```ts
import { defineConfig } from "vite"
import { chunkReloadPlugin } from "chunk-reload/vite"

export default defineConfig({
  plugins: [chunkReloadPlugin()],
})
```

Run `vite build` and check the built HTML for a single
`<meta name="deploy-id">` in the head. The installer becomes part of the
client bundle, so you won't see a bare import in the built HTML.

## Choosing a deploy ID

By default, all pages in a build share a fingerprint. The plugin sorts the
emitted filenames, skips HTML files and hashes each remaining filename,
byte length and content (chunk code or asset source). The first 16 hex
characters of the SHA-256 digest become the deploy ID.

An HTML-only change leaves that ID unchanged. If each release needs a
distinct ID, pass a commit SHA or release ID from your build environment:

```ts
chunkReloadPlugin({ deployId: process.env.GITHUB_SHA })
```

An omitted, empty or whitespace-only `deployId` falls back to the fingerprint.

## Migrating from manual setup

Remove your manual `<meta name="deploy-id">` tag. Then choose how to
install the listener:

- With `chunkReloadPlugin()`, remove `import "chunk-reload/install"` from
  your client entry. The default is `install: true`.
- With `chunkReloadPlugin({ install: false })`, keep your client import or
  custom installer. The plugin adds only the deploy ID.
  Use this setting if you call `installChunkReload({ match })` yourself.
  Only the first installation sets the listener options.

To turn off both injections for a build, use
`chunkReloadPlugin({ enabled: false })`. The default is `enabled: true`.
Disabling the plugin leaves any manual setup in place.

## Where it runs

The plugin transforms HTML during client builds. It skips the Vite dev
server and SSR builds. Library builds without HTML have no page to transform.
If your server renders the HTML, emit the deploy ID in the server template
and import `"chunk-reload/install"` once in the browser entry.
