import {defineConfig, PluginOption} from "vite";
import react from "@vitejs/plugin-react";
import webExtension from "@samrum/vite-plugin-web-extension";
import path from "path";
import {createHash} from "crypto";
import { getManifest } from "./src/manifest/manifest";
import {getExtensionBrowserTarget, isFirefox} from "./src/utils/ExtensionInfo";
import EnvironmentPlugin from "vite-plugin-environment";

/**
 * A browser that already has the background script keeps running its own copy of it as long as the file has the same
 * name, also when the desktop app has replaced the files of the extension. So the name has to be new in each build.
 */
function renameServiceWorker(): PluginOption {
  const original = "serviceWorker.js"
  return {
    name: "rename-service-worker",
    enforce: "post",
    generateBundle(_options, bundle) {
      const worker = bundle[original]
      const manifest = bundle["manifest.json"]
      if (!worker) {
        // the background is a page in Firefox
        return
      }
      if (worker.type !== "asset" || manifest?.type !== "asset") {
        this.error("the service worker can't be renamed")
      }
      const hash = createHash("sha256").update(worker.source).digest("hex").slice(0, 8)
      const fileName = `serviceWorker-${hash}.js`
      const content = JSON.parse(manifest.source.toString())
      content.background.service_worker = fileName
      manifest.source = JSON.stringify(content, null, 2)
      delete bundle[original]
      this.emitFile({type: "asset", fileName, source: worker.source})
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig(() => {
  return {
    build:{
      outDir:`dist/${getExtensionBrowserTarget()}`
    },
    resolve: {
      alias: {
        "~": path.resolve(__dirname, "./src"),
      },
    },
    plugins: [
      react(),
      EnvironmentPlugin({
        EXTENSION_TARGET: undefined,
        // "owner/repo" of the desktop app, used for the links in the settings page
        FLIX_REPOSITORY: "_unset_/flix-download-manager",
      }),
      webExtension({
        manifest: getManifest(),
          additionalInputs: {
              // opened by the extension itself, no need to expose it to websites
              html: [{
                  fileName: "src/entrypoint/DeeplinkPage/index.html",
                  webAccessible: false,
              }],
          },
      }) as PluginOption,
      renameServiceWorker(),
    ],
  };
});
