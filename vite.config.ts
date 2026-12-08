import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const host = process.env.TAURI_DEV_HOST;
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as {
  version?: string;
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [{ find: /^pdfjs-dist$/, replacement: "pdfjs-dist/build/pdf.min.mjs" }],
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version || "0.1.0"),
  },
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
    proxy: {
      "/api/gaokao-static": {
        target: "https://static-data.gaokao.cn/www/2.0/school",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/gaokao-static/, ""),
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (
            id.includes("node_modules") &&
            (id.includes("/react/") || id.includes("/react-dom/") || id.includes("/scheduler/"))
          ) {
            return "vendor-react";
          }
          if (
            id.includes("node_modules") &&
            id.includes("pdfjs-dist") &&
            !id.includes("worker")
          ) {
            return "vendor-pdf";
          }
          if (id.includes("/src/db/chinaUniversityCatalog")) return "data-university-catalog";
          if (id.includes("/src/db/majorDirectory")) return "data-major-directory";
          if (id.includes("/src/db/majorKnowledge")) return "data-major-knowledge";
          if (id.includes("/src/db/universityMajor")) return "data-university-majors";
        },
      },
    },
  },
});
