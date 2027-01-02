export interface FormStateOptions {
  /** sessionStorage key used for the snapshot. Defaults to "chunk-reload:form-state". */
  storageKey?: string;
  /** Maximum snapshot age in milliseconds before restore ignores it. Defaults to 60000. */
  ttlMs?: number;
  /** Optional root container (such as a specific form) to save/restore. Defaults to document. */
  root?: Pick<ParentNode, "querySelectorAll">;
  /** Dispatch bubbling input and change events after restoring a control. Defaults to true. */
  dispatchEvents?: boolean;
  /** Optional predicate to skip additional fields. */
  shouldIgnore?: (element: Element) => boolean;
}

export interface FormStatePreserver {
  save: () => boolean;
  restore: () => boolean;
  clear: () => void;
}

interface SavedField {
  key: string;
  kind: "value" | "checked" | "multi-select";
  value?: string;
  checked?: boolean;
  values?: string[];
}

interface StoredSnapshot {
  savedAt: number;
  url: string;
  fields: SavedField[];
}

const DEFAULT_STORAGE_KEY = "chunk-reload:form-state";
const DEFAULT_TTL_MS = 60_000;
const SKIPPED_INPUT_TYPES = new Set([
  "password",
  "file",
  "hidden",
  "submit",
  "button",
  "reset",
  "image",
]);

interface FormControlLike {
  tagName?: string;
  type?: string;
  id?: string;
  name?: string;
  value?: string;
  checked?: boolean;
  multiple?: boolean;
  options?: ArrayLike<{ value: string; selected: boolean }>;
  getAttribute?: (name: string) => string | null;
  hasAttribute?: (name: string) => boolean;
  closest?: (selector: string) => Element | null;
  dispatchEvent?: (event: Event) => boolean;
}

function currentUrlKey(): string {
  if (typeof location === "undefined" || !location) return "";
  return `${location.pathname ?? ""}${location.search ?? ""}`;
}

function isIgnored(el: FormControlLike, options?: FormStateOptions): boolean {
  const tag = (el.tagName ?? "").toUpperCase();
  if (tag === "INPUT") {
    const type = (el.type ?? el.getAttribute?.("type") ?? "text").toLowerCase();
    if (SKIPPED_INPUT_TYPES.has(type)) return true;
  }
  const autocomplete = el.getAttribute?.("autocomplete")?.trim().toLowerCase();
  if (autocomplete === "off") return true;
  if (el.hasAttribute?.("data-chunk-reload-ignore")) return true;
  if (typeof el.closest === "function" && el.closest("[data-chunk-reload-ignore]")) return true;
  if (options?.shouldIgnore) {
    try {
      if (options.shouldIgnore(el as unknown as Element) === true) return true;
    } catch {
      return true;
    }
  }
  return false;
}

function getControls(options?: FormStateOptions): FormControlLike[] {
  const root =
    options?.root ??
    (typeof document === "object" && document !== null ? document : null);
  if (!root || typeof root.querySelectorAll !== "function") return [];
  return Array.from(root.querySelectorAll("input, textarea, select")) as unknown as FormControlLike[];
}

function computeFieldKeys(controls: FormControlLike[]): Array<{ el: FormControlLike; key: string }> {
  const seen = new Map<string, number>();
  const result: Array<{ el: FormControlLike; key: string }> = [];

  for (const el of controls) {
    const tag = (el.tagName ?? "").toUpperCase();
    const type = tag === "INPUT" ? (el.type ?? el.getAttribute?.("type") ?? "text").toLowerCase() : tag.toLowerCase();
    const id = el.id?.trim();
    const name = el.name?.trim();

    let base: string | null = null;
    if (id) {
      base = `id:${id}`;
    } else if (name) {
      base = type === "radio" ? `radio:${name}:${el.value ?? ""}` : `name:${tag}:${name}`;
    }
    if (!base) continue;

    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    const key = count === 0 ? base : `${base}#${count}`;
    result.push({ el, key });
  }
  return result;
}

function dispatchControlEvents(el: FormControlLike): void {
  if (typeof el.dispatchEvent !== "function" || typeof Event !== "function") return;
  try {
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  } catch {
    // Ignore environments where Event dispatch is unavailable or throws.
  }
}

/** Remove any saved form-state snapshot from sessionStorage. */
export function clearFormState(storageKey = DEFAULT_STORAGE_KEY): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(storageKey);
  } catch {
    // Ignore storage access errors.
  }
}

/** Save eligible form control values to sessionStorage before a guarded reload. */
export function saveFormState(options?: FormStateOptions): boolean {
  if (typeof window === "undefined") return false;
  const storageKey = options?.storageKey ?? DEFAULT_STORAGE_KEY;
  const controls = getControls(options).filter((el) => !isIgnored(el, options));
  const keyed = computeFieldKeys(controls);
  const fields: SavedField[] = [];

  for (const { el, key } of keyed) {
    const tag = (el.tagName ?? "").toUpperCase();
    if (tag === "INPUT") {
      const type = (el.type ?? el.getAttribute?.("type") ?? "text").toLowerCase();
      if (type === "checkbox" || type === "radio") {
        fields.push({ key, kind: "checked", checked: Boolean(el.checked) });
      } else {
        fields.push({ key, kind: "value", value: String(el.value ?? "") });
      }
    } else if (tag === "TEXTAREA") {
      fields.push({ key, kind: "value", value: String(el.value ?? "") });
    } else if (tag === "SELECT") {
      if (el.multiple && el.options) {
        const values: string[] = [];
        for (let i = 0; i < el.options.length; i++) {
          const opt = el.options[i];
          if (opt && opt.selected) values.push(opt.value);
        }
        fields.push({ key, kind: "multi-select", values });
      } else {
        fields.push({ key, kind: "value", value: String(el.value ?? "") });
      }
    }
  }

  if (fields.length === 0) return false;
  const snapshot: StoredSnapshot = {
    savedAt: Date.now(),
    url: currentUrlKey(),
    fields,
  };
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

/** Restore a previously saved one-shot form snapshot if it is still within ttlMs. */
export function restoreFormState(options?: FormStateOptions): boolean {
  if (typeof window === "undefined") return false;
  const storageKey = options?.storageKey ?? DEFAULT_STORAGE_KEY;
  const ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
  const shouldDispatch = options?.dispatchEvents ?? true;

  let raw: string | null;
  try {
    raw = sessionStorage.getItem(storageKey);
    if (raw === null) return false;
    sessionStorage.removeItem(storageKey);
  } catch {
    return false;
  }

  let snapshot: StoredSnapshot;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      typeof (parsed as StoredSnapshot).savedAt !== "number" ||
      typeof (parsed as StoredSnapshot).url !== "string" ||
      !Array.isArray((parsed as StoredSnapshot).fields)
    ) {
      return false;
    }
    snapshot = parsed as StoredSnapshot;
  } catch {
    return false;
  }

  if (ttlMs >= 0 && Date.now() - snapshot.savedAt > ttlMs) return false;
  if (snapshot.url !== currentUrlKey()) return false;

  const controls = getControls(options).filter((el) => !isIgnored(el, options));
  const byKey = new Map(computeFieldKeys(controls).map(({ el, key }) => [key, el]));
  let restoredAny = false;

  for (const field of snapshot.fields) {
    const el = byKey.get(field.key);
    if (!el) continue;

    if (field.kind === "checked" && typeof field.checked === "boolean") {
      el.checked = field.checked;
      restoredAny = true;
    } else if (field.kind === "multi-select" && Array.isArray(field.values) && el.options) {
      const selectedSet = new Set(field.values);
      for (let i = 0; i < el.options.length; i++) {
        const opt = el.options[i];
        if (opt) opt.selected = selectedSet.has(opt.value);
      }
      restoredAny = true;
    } else if (field.kind === "value" && typeof field.value === "string") {
      el.value = field.value;
      restoredAny = true;
    } else {
      continue;
    }

    if (shouldDispatch) dispatchControlEvents(el);
  }

  return restoredAny;
}

/** Create a reusable save/restore/clear helper bound to the given options. */
export function createFormStatePreserver(options?: FormStateOptions): FormStatePreserver {
  const storageKey = options?.storageKey ?? DEFAULT_STORAGE_KEY;
  return {
    save: () => saveFormState(options),
    restore: () => restoreFormState(options),
    clear: () => clearFormState(storageKey),
  };
}
