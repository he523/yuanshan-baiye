import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    cssTarget: "chrome120",
    assetsInlineLimit: 2048,
    cssMinify: "lightningcss",
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        manualChunks: undefined,
      },
    },
  },
  server: { host: "127.0.0.1", port: 5177, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});
