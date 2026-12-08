import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

function resolveEsbuild() {
  const req = createRequire(import.meta.url);
  try {
    return req("esbuild");
  } catch {
    const pnpmDir = path.join(projectRoot, "node_modules", ".pnpm");
    if (fs.existsSync(pnpmDir)) {
      const entries = fs.readdirSync(pnpmDir);
      for (const entry of entries) {
        if (entry.startsWith("esbuild@")) {
          const candidate = path.join(
            pnpmDir,
            entry,
            "node_modules",
            "esbuild",
            "lib",
            "main.js",
          );
          if (fs.existsSync(candidate)) {
            return req(candidate);
          }
        }
      }
    }
    throw new Error("未找到 esbuild，请先执行 pnpm install");
  }
}

const esbuild = resolveEsbuild();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gradpath-tests-"));
const outFile = path.join(tmpDir, "core.test.mjs");
const fontDirectory = path.join(projectRoot, "node_modules", "katex", "dist", "fonts");

const stubBrowserRuntimePlugin = {
  name: "stub-browser-runtime",
  setup(build) {
    build.onResolve({ filter: /\.css(?:\?raw)?$/ }, (args) => ({
      path: args.path,
      namespace: "stylesheet",
    }));
    build.onLoad({ filter: /.*/, namespace: "stylesheet" }, (args) => ({
      contents: `export default ${JSON.stringify(args.path.endsWith("?raw")
        ? fs.readFileSync(path.join(projectRoot, "node_modules", args.path.split("?")[0]), "utf8") : "")};`,
      loader: "js",
    }));
    build.onResolve({ filter: /^(?:pdfjs-dist(?:\/.*)?|@tauri-apps\/.*)$/ }, (args) => ({
      path: args.path,
      namespace: "stub-runtime",
    }));
    build.onLoad({ filter: /.*/, namespace: "stub-runtime" }, () => ({
      contents:
        `export default { load: (...args) => globalThis.__gradpathTestSqlite.load(...args) };
        export const GlobalWorkerOptions = {};
        export const getDocument = () => { throw new Error('stubbed'); };
        export const invoke = async (...args) => globalThis.__gradpathTestSqlite?.invoke(...args) ?? null;
        export class Channel { onmessage = () => {}; }
        export const openUrl = async () => {};
        export const openPath = async () => {};
        export const open = async () => null;
        export const homeDir = async () => '';`,
      loader: "js",
    }));
  },
};

try {
  const examFonts = Object.fromEntries(fs.readdirSync(fontDirectory).filter((name) => name.endsWith(".woff2")).map((name) => [
    `/node_modules/katex/dist/fonts/${name}`,
    `data:font/woff2;base64,${fs.readFileSync(path.join(fontDirectory, name)).toString("base64")}`,
  ]));
  await esbuild.build({
    entryPoints: [path.join(projectRoot, "tests", "core.test.ts")],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: outFile,
    external: ["node:test", "node:assert/strict"],
    define: { "import.meta.glob": "loadExamFonts" },
    banner: { js: `function loadExamFonts() { return ${JSON.stringify(examFonts)}; }` },
    plugins: [stubBrowserRuntimePlugin],
    logLevel: "silent",
  });

  const result = spawnSync(process.execPath, ["--test", outFile], {
    stdio: "inherit",
    cwd: projectRoot,
  });

  process.exitCode = result.status ?? 1;
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
