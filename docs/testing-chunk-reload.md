# Testing chunk recovery

Use an end-to-end test to prove that a stale lazy chunk recovers after one
reload, and a unit test to pin down the guard and deploy-transition behavior
without reloading the test runner. Both recipes below are self-contained: no
tracking endpoint or backend is involved.

Two `sessionStorage` keys are worth asserting directly:

- `chunk-reload:once` — the reload guard. It is set to `"1"` immediately
  before the reload, and while it is present no second reload happens in
  that tab.
- `chunk-reload:deploy` — JSON such as `{"previous":"deploy-1","next":"deploy-2"}`,
  read back with `readDeployTransition()`.

## Playwright: fail the first chunk request, then recover

Intercept the lazy chunk with `page.route()`. Fail only its first request —
with a `404`, or with a `200` `text/html` SPA fallback (swap the `fulfill`
call, shown below) — and let later requests reach the real server, so the
reloaded page loads the real chunk.

Count document loads with a marker that survives the reload:
`page.addInitScript()` runs before every document load, including the
initial one, so a counter in `sessionStorage` reads `2` after exactly one
reload. (Counting main-frame `framenavigated` events registered before
`page.goto()` works too; the initial navigation is one of the events.)

```ts
import { expect, test } from '@playwright/test';

test('recovers from a stale lazy chunk with one reload', async ({ page }) => {
  await page.addInitScript(() => {
    const loads = Number(sessionStorage.getItem('test:document-loads') ?? 0);
    sessionStorage.setItem('test:document-loads', String(loads + 1));
  });

  let chunkRequests = 0;
  await page.route('**/assets/Settings-*.js', async (route) => {
    chunkRequests += 1;
    if (chunkRequests === 1) {
      // Stale chunk after a deploy. For an SPA fallback instead:
      // route.fulfill({ status: 200, contentType: 'text/html',
      //   body: '<!doctype html><title>app</title>' })
      await route.fulfill({ status: 404, body: 'Not found' });
    } else {
      await route.continue(); // serve the real chunk after the reload
    }
  });

  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();

  // The lazy route renders once the reloaded page fetches the real chunk.
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  expect(chunkRequests).toBeGreaterThanOrEqual(2);

  const state = await page.evaluate(() => ({
    loads: Number(sessionStorage.getItem('test:document-loads')),
    guard: sessionStorage.getItem('chunk-reload:once'),
  }));
  expect(state.loads).toBe(2); // initial load + exactly one reload
  expect(state.guard).toBe('1');
});
```

Adjust the route pattern and selectors to your build output and app. The
lazy route must be reachable from the URL (or re-triggered after the
reload) so the reloaded page requests the chunk again.

### Persistent failure must not reload twice

Fail every chunk request and assert the load count stays at `2`:

```ts
test('does not reload twice when the chunk stays missing', async ({ page }) => {
  await page.addInitScript(() => {
    const loads = Number(sessionStorage.getItem('test:document-loads') ?? 0);
    sessionStorage.setItem('test:document-loads', String(loads + 1));
  });
  await page.route('**/assets/Settings-*.js', (route) =>
    route.fulfill({ status: 404, body: 'Not found' }),
  );

  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();

  // Wait for the single reload, then give a would-be second reload a
  // bounded chance to happen before asserting it did not.
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('test:document-loads')))
    .toBe('2');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);

  const state = await page.evaluate(() => ({
    loads: Number(sessionStorage.getItem('test:document-loads')),
    guard: sessionStorage.getItem('chunk-reload:once'),
  }));
  expect(state).toEqual({ loads: 2, guard: '1' });
});
```

Each Playwright test gets a fresh browser context, so `sessionStorage`
starts empty. If you reuse a context or page across cases, clear
`sessionStorage` before navigating, or the guard from an earlier case will
suppress the reload you are trying to observe.

## Unit tests: install, dispatch, uninstall

`installChunkReload()` returns an uninstall function. Always call it —
and clear `sessionStorage` — between cases, so listeners and the guard do
not leak into the next test. Stub `window.location.reload` (jsdom does not
implement it) and observe the reload through `onBeforeReload`.

Note that `installChunkReload()` has no `deployId` option. The deploy ID
comes from `<meta name="deploy-id">` if present, otherwise from
`window.__CHUNK_RELOAD_DEPLOY_ID`; set one of those before installing.
(`deployId` and `storageKey` props exist only on the React
`ChunkReloadBoundary`.)

```ts
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installChunkReload, readDeployTransition } from 'chunk-reload';

const chunkError = () =>
  new ErrorEvent('error', {
    error: new Error(
      'Failed to fetch dynamically imported module: /assets/Settings-a1b2.js',
    ),
  });

function setDeployId(id: string) {
  document.head.innerHTML = `<meta name="deploy-id" content="${id}">`;
}

describe('chunk recovery', () => {
  let uninstall: (() => void) | undefined;
  let reload: ReturnType<typeof vi.fn>;
  const originalLocation = window.location;

  beforeEach(() => {
    sessionStorage.clear();
    reload = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, reload },
    });
  });

  afterEach(() => {
    uninstall?.();
    uninstall = undefined;
    sessionStorage.clear();
    document.head.innerHTML = '';
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
    vi.restoreAllMocks();
  });

  it('reloads once, then suppresses repeats on the same deploy', () => {
    setDeployId('deploy-1');
    const onBeforeReload = vi.fn();
    uninstall = installChunkReload({ onBeforeReload });

    window.dispatchEvent(chunkError());
    window.dispatchEvent(chunkError());

    expect(onBeforeReload).toHaveBeenCalledTimes(1);
    expect(onBeforeReload.mock.calls[0][0]).toMatchObject({
      previousDeployId: null,
      nextDeployId: 'deploy-1',
    });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('chunk-reload:once')).toBe('1');
  });

  it('records a deploy transition but keeps the guard', () => {
    setDeployId('deploy-1');
    uninstall = installChunkReload();
    window.dispatchEvent(chunkError());
    expect(reload).toHaveBeenCalledTimes(1);
    uninstall();

    // Simulate the reloaded document on the next deploy, same tab:
    // sessionStorage (and therefore the guard) carries over.
    setDeployId('deploy-2');
    const onBeforeReload = vi.fn();
    uninstall = installChunkReload({ onBeforeReload });

    expect(readDeployTransition()).toEqual({
      previous: 'deploy-1',
      next: 'deploy-2',
    });

    window.dispatchEvent(chunkError());
    // The transition is recorded, but the once-per-tab guard is not reset
    // by a new deploy ID, so there is no second reload.
    expect(onBeforeReload).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
```

To test a fresh recovery in the same suite, clear `sessionStorage` (as
`beforeEach` above does) rather than only changing the deploy ID.

The same shape works in Jest (`jest.fn()` in place of `vi.fn()`, with the
jsdom test environment) and in `node:test` if you provide DOM globals
(`window`, `document`, `sessionStorage`) from jsdom or happy-dom before
importing the package.
