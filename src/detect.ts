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

export function isChunkLoadFailure(error: unknown): boolean {
  if (matchesChunkLoadFailure(error)) return true;
  if (typeof error !== "object" || error === null) return false;

  if ("error" in error) {
    const inner = (error as { error: unknown }).error;
    if (inner != null && inner !== error && matchesChunkLoadFailure(inner)) return true;
  }
  if ("reason" in error) {
    const reason = (error as { reason: unknown }).reason;
    if (reason != null && reason !== error && matchesChunkLoadFailure(reason)) return true;
  }
  if ("payload" in error) {
    const payload = (error as { payload: unknown }).payload;
    if (payload != null && payload !== error && matchesChunkLoadFailure(payload)) return true;
  }
  if ("cause" in error) {
    const cause = (error as { cause: unknown }).cause;
    if (cause != null && cause !== error && matchesChunkLoadFailure(cause)) return true;
  }
  return false;
}
