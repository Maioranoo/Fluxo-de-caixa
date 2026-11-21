import path from "node:path";
import vinext from "vinext";
import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { configPath, guardLocalEnvironment, localDirectory, statePath } from "./tooling/finora-local/settings.mjs";

// Development only. This file never imports hosting.json or the Sites build plugin.
export default defineConfig(({ command, isPreview }) => {
  guardLocalEnvironment();
  if (command !== "serve" || isPreview) throw new Error("Configuração exclusiva para desenvolvimento local; build/preview recusados.");
  return {
    envDir: path.dirname(configPath),
    envPrefix: [],
    cacheDir: path.join(localDirectory, "vite-cache"),
    server: { host: "127.0.0.1", port: 5174, strictPort: true },
    plugins: [vinext(), cloudflare({
      configPath,
      remoteBindings: false,
      tunnel: false,
      inspectorPort: false,
      persistState: { path: statePath },
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
    })],
  };
});
