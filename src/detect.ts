export const CHUNK_LOAD_MESSAGES = [
  "Loading chunk",
  "Loading CSS chunk",
  "Loading css chunk",
  "Failed to load chunk",
  "Failed to fetch dynamically imported module",
  "error loading dynamically imported module",
  "Importing a module script failed",
  "Unable to preload CSS for",
] as const;

function readName(error: unknown): string {
  if (typeof error === "object" && error !== null && "name" in error) {
    const name = (error as { name: unknown }).name;
    if (typeof name === "string") return name;
  }
  return "";
}

function readMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message: unknown }).message;
    if (typeof message === "string") return message;
  }
  return "";
}

function matchesChunkLoadFailure(error: unknown): boolean {
  if (readName(error) === "ChunkLoadError") return true;
  const message = readMessage(error);
  return CHUNK_LOAD_MESSAGES.some((marker) => message.includes(marker));
}

const WRAPPER_KEYS = ["error", "reason", "payload"] as const;

function matchesCauseChain(value: unknown, seen: Set<object>): boolean {
  let current: unknown = value;
  while (current != null) {
    if (matchesChunkLoadFailure(current)) return true;
    if (typeof current !== "object" || seen.has(current)) return false;
    seen.add(current);
    if (!("cause" in current)) return false;
    current = (current as { cause: unknown }).cause;
  }
  return false;
}

export function isChunkLoadFailure(error: unknown): boolean {
  if (matchesChunkLoadFailure(error)) return true;
  if (typeof error !== "object" || error === null) return false;

  const seen = new Set<object>([error]);
  if ("cause" in error && matchesCauseChain((error as { cause: unknown }).cause, seen)) {
    return true;
  }
  for (const key of WRAPPER_KEYS) {
    if (key in error) {
      const inner = (error as Record<string, unknown>)[key];
      if (inner != null && matchesCauseChain(inner, seen)) return true;
    }
  }
  return false;
}
