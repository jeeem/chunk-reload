export interface ChunkReloadWebpackPluginOptions {
  deployId?: string;
  install?: boolean;
  enabled?: boolean;
}

type Entries = Record<string, { import?: string[] }>;
type Compilation = { hash?: string | null };
type Hook<T> = { tap(name: string, callback: (data: T) => void): void };

// Only require the shared compiler surface, so either bundler works on its own.
interface Compiler {
  options: {
    plugins: unknown[];
    entry: Entries | (() => Promise<Entries>);
  };
  hooks: {
    afterEnvironment: Hook<void>;
    thisCompilation: Hook<Compilation>;
  };
}

type GetHooks = (compilation: Compilation) => {
  alterAssetTagGroups?: Hook<{ headTags: unknown[] }>;
};

type HtmlPlugin = {
  name: string;
  getCompilationHooks?: GetHooks;
  getHooks?: GetHooks;
};

function findHtmlPlugin(plugins: unknown[]): HtmlPlugin | undefined {
  for (const plugin of plugins) {
    // Subclasses inherit the same compilation hooks and serializer.
    for (let ctor = plugin?.constructor; ctor; ctor = Object.getPrototypeOf(ctor)) {
      if (ctor.name === "HtmlWebpackPlugin" || ctor.name === "HtmlRspackPlugin") {
        return ctor;
      }
    }
  }
}

function prependInstaller(entries: Entries) {
  const installer = "chunk-reload/install";
  for (const entry of Object.values(entries)) {
    if (entry.import) {
      entry.import = [installer, ...entry.import.filter(id => id !== installer)];
    }
  }
  return entries;
}

export function chunkReloadWebpackPlugin(
  { deployId, install = true, enabled = true }: ChunkReloadWebpackPluginOptions = {},
) {
  if (deployId !== undefined && typeof deployId !== "string") {
    throw new TypeError("chunk-reload: deployId must be a string");
  }
  if (typeof enabled !== "boolean" || typeof install !== "boolean") {
    throw new TypeError("chunk-reload: enabled and install must be booleans");
  }
  const name = "chunk-reload";
  return {
    apply(compiler: Compiler) {
      if (!enabled) return;
      if (install) {
        // Wait for default entries to be normalized, before entry plugins run.
        compiler.hooks.afterEnvironment.tap(name, () => {
          const { entry } = compiler.options;
          if (typeof entry === "function") {
            compiler.options.entry = async () => prependInstaller(await entry());
          } else {
            prependInstaller(entry);
          }
        });
      }

      const html = findHtmlPlugin(compiler.options.plugins);
      const getHooks = html?.getCompilationHooks ?? html?.getHooks;
      if (!html || !getHooks) return;
      compiler.hooks.thisCompilation.tap(name, compilation => {
        getHooks.call(html, compilation)?.alterAssetTagGroups?.tap(name, data => {
          const id = deployId?.trim() ? deployId : compilation.hash;
          if (!id) return;
          // Rspack escapes attributes itself. html-webpack-plugin prints them verbatim.
          const content = html.name === "HtmlRspackPlugin" ? id : id
            .replace(/&/g, "&amp;")
            .replace(/"/g, "&quot;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
          data.headTags.unshift({
            tagName: "meta", voidTag: true, attributes: { name: "deploy-id", content },
          });
          return data;
        });
      });
    },
  };
}
