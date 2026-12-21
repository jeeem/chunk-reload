# CDN and caching headers for chunk-reload

`chunk-reload` recovers browser tabs that were already open before a deploy when a lazy-loaded chunk disappears. Proper HTTP cache headers and SPA routing prevent most stale-chunk errors from happening in the first place, and they ensure that a single reload always loads the latest build.

## Recommended Cache-Control headers

Serve HTML entrypoints and content-hashed build assets with opposite caching policies:

| File type | Example path | Recommended `Cache-Control` | Why |
| --- | --- | --- | --- |
| HTML entrypoints | `/index.html`, SPA routes | `no-cache` or `max-age=0, must-revalidate` | Browsers and CDNs check for a new deploy before reusing the HTML shell that points to chunk hashes. |
| Content-hashed JS and CSS chunks | `/assets/app.3f8a1c9b.js`, `/_next/static/*` | `public, max-age=31536000, immutable` | Every content change produces a new filename, so browsers can safely cache old and new bundles for a year. |
| Unhashed static files | `/favicon.ico`, `/robots.txt` | `public, max-age=3600` (or shorter) | Allows updates to propagate without waiting a year. |

Avoid setting `immutable` or long `max-age` values on `index.html`. If a browser caches an old `index.html` after a deploy, even reloading the page can request chunk URLs that no longer exist.

If your hosting platform removes previous build assets immediately on deploy, consider keeping previous hashed assets available for a grace window when possible. Otherwise, tabs left open during a rollout rely on `chunk-reload` to reload and pick up the new HTML shell.

## Why SPA fallbacks break missing chunks

Many single-page apps rewrite every unknown URL to `/index.html` with HTTP `200 OK` so client-side routing works on refresh.

When that catch-all rule also matches missing asset paths such as `/assets/chunk-old.js`:

1. The browser sends a module or script request for `/assets/chunk-old.js`.
2. The CDN or server responds with `200 OK` and `Content-Type: text/html` containing `index.html`.
3. The browser refuses to execute HTML as JavaScript and logs a strict MIME-type error (`MIME type of "text/html"`) instead of a clean `404 Not Found`.

Always exclude asset directories (for example `/assets/*`, `/static/*`, or `/_next/static/*`) from HTML fallback rewrites so missing chunks return `404`. See the [chunk-load error reference](error-reference.md) for how browsers report both `404` and `text/html` failures.

## Platform configuration examples

Adjust asset path prefixes (`/assets/*`) to match your bundler output directory.

### Cloudflare (Pages / `_headers`)

In `public/_headers` (Cloudflare Pages) or Workers Static Assets:

```text
/index.html
  Cache-Control: public, max-age=0, must-revalidate

/assets/*
  Cache-Control: public, max-age=31536000, immutable
```

When using Cloudflare Pages SPA routing, requests for missing files inside `/assets/*` will still serve `404.html` if you include a `404.html` file in the build output. Alternatively, configure a Transform Rule or Worker script to return `404` directly for missing `/assets/*` requests instead of falling back to `/index.html`.

### AWS CloudFront

Create two cache behaviors (ordered from most specific to default):

1. **Behavior `/assets/*`**
   - Cache policy: `CachingOptimized` (or custom policy respecting origin `public, max-age=31536000, immutable`).
   - Do not map `403`/`404` responses to `/index.html` on this behavior.
2. **Default behavior `*` (HTML and app routes)**
   - Cache policy or response header: `Cache-Control: max-age=0, must-revalidate` (or `no-cache`).
   - If you use CloudFront Functions for SPA routing, skip rewriting requests that start with `/assets/` or have a file extension:

```js
function handler(event) {
  var request = event.request;
  var uri = request.uri;
  if (uri.startsWith("/assets/") || /\.[a-z0-9]+$/i.test(uri)) {
    return request;
  }
  request.uri = "/index.html";
  return request;
}
```

### Vercel (`vercel.json`)

```json
{
  "headers": [
    {
      "source": "/assets/(.*)",
      "headers": [
        { "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }
      ]
    },
    {
      "source": "/((?!assets/).*)",
      "headers": [
        { "key": "Cache-Control", "value": "public, max-age=0, must-revalidate" }
      ]
    }
  ],
  "rewrites": [
    { "source": "/((?!assets/.*).*)", "destination": "/index.html" }
  ]
}
```

The negative lookahead `(?!assets/)` prevents missing files under `/assets/` from returning `index.html`.

### Netlify (`_headers` and `_redirects`)

In `public/_headers`:

```text
/index.html
  Cache-Control: public, max-age=0, must-revalidate

/assets/*
  Cache-Control: public, max-age=31536000, immutable
```

In `public/_redirects`, return `404` for missing assets before the SPA fallback rule (Netlify evaluates rules from top to bottom):

```text
/assets/*  /assets/:splat  404
/*         /index.html     200
```

Existing files in `/assets/*` are served normally with `200`; only missing asset URLs hit the explicit `404` rule instead of falling through to `/index.html`.

### Nginx

```nginx
server {
  root /var/www/app;
  index index.html;

  # Content-hashed bundles: cache aggressively and return 404 when missing.
  location /assets/ {
    add_header Cache-Control "public, max-age=31536000, immutable" always;
    try_files $uri =404;
  }

  # HTML entrypoint: always revalidate before reusing.
  location = /index.html {
    add_header Cache-Control "no-cache" always;
  }

  # SPA fallback for client routes only.
  location / {
    try_files $uri $uri/ /index.html;
    add_header Cache-Control "no-cache" always;
  }
}
```

## How `chunk-reload` complements caching

Cache headers solve stale HTML for new page loads and prevent `text/html` MIME errors for missing chunks. They cannot prevent a failure in a tab that was **already open** before a deploy:

1. A user opens your app at deploy `v1`. Their in-memory HTML shell references `chunk-v1.js`.
2. You ship deploy `v2`, replacing `chunk-v1.js` with `chunk-v2.js`.
3. The user navigates to a lazy route. The browser requests `chunk-v1.js` and gets a `404`.
4. `chunk-reload` catches the failed import, sets the `sessionStorage` guard (`chunk-reload:once`), and reloads the tab once.
5. Because `index.html` uses `no-cache` or `max-age=0, must-revalidate`, that single reload fetches the `v2` HTML shell and its matching `chunk-v2.js` bundle.

Note that `chunk-reload` only reloads once per tab while `chunk-reload:once` is set, so it covers a tab one deploy behind without risking a reload loop.
