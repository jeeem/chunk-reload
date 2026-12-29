# chunk-reload

After a deploy, a browser tab whose JavaScript chunk 404s reloads once and picks up the new build.

People already search for this: `ChunkLoadError: Loading chunk`.

## Install

```sh
npm install chunk-reload
```

```ts
import "chunk-reload/install"
```

That import is enough for most apps. For Vite, Webpack, Rspack, or esbuild plugins, framework adapters, options, and deploy IDs, see [Docs](#docs).

## Start

The listener is an afternoon. To run the demo:

```bash
cd demo
npm install
npm run dev
```

Click "Simulate missing chunk". The page reloads once.

## Docs

**Setup**

- [Install and options](https://github.com/jeeem/chunk-reload/blob/main/docs/install.md)
- [Deploy IDs](https://github.com/jeeem/chunk-reload/blob/main/docs/deploy-id.md)
- [Behavior](https://github.com/jeeem/chunk-reload/blob/main/docs/behavior.md)
- [First session](https://github.com/jeeem/chunk-reload/blob/main/docs/first-session.md)

**Bundler plugins**

- [Vite](https://github.com/jeeem/chunk-reload/blob/main/docs/vite-plugin.md)
- [Webpack](https://github.com/jeeem/chunk-reload/blob/main/docs/webpack-plugin.md)
- [Rspack](https://github.com/jeeem/chunk-reload/blob/main/docs/rspack-plugin.md)
- [esbuild](https://github.com/jeeem/chunk-reload/blob/main/docs/esbuild-plugin.md)

**Frameworks**

- [Framework recipes](https://github.com/jeeem/chunk-reload/blob/main/docs/framework-recipes.md)
- [React](https://github.com/jeeem/chunk-reload/blob/main/docs/react.md)
- [React Router](https://github.com/jeeem/chunk-reload/blob/main/docs/react-router.md)
- [TanStack Router](https://github.com/jeeem/chunk-reload/blob/main/docs/tanstack-router.md)
- [Next.js](https://github.com/jeeem/chunk-reload/blob/main/docs/nextjs.md)
- [Vue](https://github.com/jeeem/chunk-reload/blob/main/docs/vue.md)
- [Nuxt](https://github.com/jeeem/chunk-reload/blob/main/docs/nuxt.md)
- [SvelteKit](https://github.com/jeeem/chunk-reload/blob/main/docs/sveltekit.md)
- [Angular](https://github.com/jeeem/chunk-reload/blob/main/docs/angular.md)
- [Astro](https://github.com/jeeem/chunk-reload/blob/main/docs/astro.md)

**Also useful**

- [Version polling](https://github.com/jeeem/chunk-reload/blob/main/docs/version.md)
- [Service Worker recovery](https://github.com/jeeem/chunk-reload/blob/main/docs/sw.md)
- [Chunk-load error reference](https://github.com/jeeem/chunk-reload/blob/main/docs/error-reference.md)
- [Caught errors](https://github.com/jeeem/chunk-reload/blob/main/docs/caught-errors.md)
- [Troubleshooting](https://github.com/jeeem/chunk-reload/blob/main/docs/troubleshooting.md)
- [CDN and caching](https://github.com/jeeem/chunk-reload/blob/main/docs/cdn-caching.md)
- [Error monitoring](https://github.com/jeeem/chunk-reload/blob/main/docs/error-monitoring.md)
- [bfcache and Service Workers](https://github.com/jeeem/chunk-reload/blob/main/docs/bfcache-and-service-workers.md)
- [Content Security Policy](https://github.com/jeeem/chunk-reload/blob/main/docs/csp.md)

## Related package

If a deploy serves a module script with a `text/html` or other unexpected MIME type (`Failed to load module script: Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of "text/html"`), see the sister zero-dependency package [module-script-html](https://github.com/jeeem/module-script-html) and its open issues at https://github.com/jeeem/module-script-html/issues.

## Contributing

Issues and pull requests are welcome at https://github.com/jeeem/chunk-reload.

Run `npm test`. Keep the one-reload behavior. Keep `README.md` short; put setup and reference detail in `docs/`. A pull request should say what changed and how it was tested.

Coding agents should follow the same rules in [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md).

If you find this package useful, please star the repo on GitHub.
