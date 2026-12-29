# Parcel

Parcel gives each bundle a content-hashed filename, so a deploy replaces the JavaScript a cached HTML shell points at. An open tab can then request a bundle that no longer exists and fail to load a lazy route. Install chunk-reload once, before your lazy routes run, so the first stale-bundle failure reloads the page a single time and the browser fetches the new shell.

## Install

```sh
npm install chunk-reload
```

## Usage

Import the listener as the first line of your Parcel entry file, before importing the rest of the app:

```ts
// src/index.ts — Parcel entry
import 'chunk-reload';
import './app';
```

If your app renders through React, see [React](./react.md) for error-boundary wiring; the listener above is enough for plain script entries.

## Notes

- Parcel emits hashed bundle names by default in production builds, so keep long-lived caching on the bundles and a short or no cache on the HTML shell that references them.
- Lazy imports created with dynamic `import()` are the usual stale-bundle failure after a deploy; the listener covers the resulting script-load error.
- The reload happens once per tab session. If the new shell is also broken, the error surfaces instead of looping.
