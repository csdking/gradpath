import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes("node_modules") &&
            (id.includes("/react/") || id.includes("/react-dom/") || id.includes("/scheduler/"))
          ) {
            return "vendor-react";
          }
          if (id.includes("node_modules") && id.includes("lucide-react")) {
            return "vendor-icons";
          }
          if (
            id.includes("node_modules") &&
            id.includes("pdfjs-dist") &&
            !id.includes("worker")
          ) {
            return "vendor-pdf";
          }
        },
      },
    },
  },
});
