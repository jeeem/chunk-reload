import { isChunkLoadFailure } from "./detect.js";

const ONCE_KEY = "chunk-reload:once";
const DEPLOY_KEY = "chunk-reload:deploy";

export interface ChunkReloadOptions {
  // v0 has no settings. The argument is reserved.
}

declare global {
  interface Window {
    __CHUNK_RELOAD_DEPLOY_ID?: string;
  }
}

let installed = false;

export function installChunkReload(options?: ChunkReloadOptions): void {
  void options;
  if (typeof window === "undefined") return;
  if (installed) return;
  installed = true;

  window.addEventListener("error", (event) => {
    reloadOnce(event.error ?? event.message);
  });

  window.addEventListener("unhandledrejection", (event) => {
    reloadOnce(event.reason);
  });

  window.addEventListener("vite:preloadError", (event) => {
    reloadOnce(event);
  });
}

function readDeployId(): string | null {
  if (typeof document !== "undefined") {
    const meta = document.querySelector('meta[name="deploy-id"]');
    if (meta instanceof HTMLMetaElement) {
      const content = meta.content.trim();
      if (content !== "") return content;
    }
  }
  const fromWindow = window.__CHUNK_RELOAD_DEPLOY_ID;
  if (typeof fromWindow === "string" && fromWindow.trim() !== "") return fromWindow.trim();
  return null;
}

function previousDeployId(): string | null {
  const raw = sessionStorage.getItem(DEPLOY_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null && "next" in parsed) {
      const next = (parsed as { next: unknown }).next;
      return typeof next === "string" ? next : null;
    }
  } catch {
    return null;
  }
  return null;
}

function reloadOnce(error: unknown): void {
  if (!isChunkLoadFailure(error)) return;
  try {
    if (sessionStorage.getItem(ONCE_KEY)) return;
    const previous = previousDeployId();
    const next = readDeployId();
    sessionStorage.setItem(DEPLOY_KEY, JSON.stringify({ previous, next }));
    sessionStorage.setItem(ONCE_KEY, "1");
  } catch {
    return;
  }
  location.reload();
}

export default installChunkReload;
