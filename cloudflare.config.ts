import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  accountId: "383609f248392448ee2d77f1995a367d",
  worker: defineWorker({
    name: "vet",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-12",
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: [
        "/*",
        "!/_next/static/*",
        "!/*/_next/static/*",
        "!/manifest.webmanifest",
        "!/sw.js",
        "!/icon-*.png",
        "!/apple-touch-icon.png",
        "!/zervy-logo.jpg",
        "!/demo-xray.jpg",
        "!/demo-xray-dog.png",
      ],
    },
    env: {
      ASSETS: bindings.assets(),
    },
  }),
});
