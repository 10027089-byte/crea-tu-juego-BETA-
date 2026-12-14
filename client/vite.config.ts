import { defineConfig, type Plugin } from "vite";

/**
 * Local development only: a standalone page is told it runs against a local
 * platform. Boxity injects the real environment into every page it serves, so
 * this never reaches a production build.
 */
function localEnvironment(): Plugin {
  return {
    name: "bloxity-local-environment",
    apply: "serve",
    transformIndexHtml(html) {
      if (!process.env.BLOXITY_LOCAL_PLATFORM) return html;
      const told = {
        env: "local",
        apiUrl: "http://localhost:4000",
        playUrl: "http://localhost:2567",
        portalUrl: "http://localhost:3000",
        staticUrl: process.env.BLOXITY_LOCAL_STATIC_URL || "",
      };
      return html.replace("<head>", `<head><script>window.BLOXITY_ENV=${JSON.stringify(told)};</script>`);
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [localEnvironment()],
  build: { outDir: "dist", target: "es2022", chunkSizeWarningLimit: 1500 },
});
