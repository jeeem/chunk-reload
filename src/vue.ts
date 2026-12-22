import { reloadOnce } from "./install.js";
import type { ChunkReloadOptions } from "./install.js";

interface Router {
  onError(handler: (error: unknown) => void): () => void;
}

/** Recover chunk failures caught by Vue Router's navigation error handler. */
export function installVueRouterChunkReload(
  router: Router,
  options?: ChunkReloadOptions,
): () => void {
  if (typeof window === "undefined") return () => {};

  let removed = false;
  const unsubscribe = router.onError(error => {
    if (!removed) reloadOnce(error, options);
  });
  return () => {
    if (removed) return;
    removed = true;
    unsubscribe();
  };
}
