import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const nextVersion = (process.argv[2] || "").trim().replace(/^[vV]/, "");
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(nextVersion)) {
  console.error("用法错误：请传入合法的语义化版本号，例如 pnpm release:bump 0.1.1");
  process.exit(1);
}

// 1. 更新 package.json
const pkgPath = path.join(rootDir, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const oldVersion = pkg.version;
pkg.version = nextVersion;
writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");

// 2. 更新 src-tauri/tauri.conf.json
const tauriConfPath = path.join(rootDir, "src-tauri", "tauri.conf.json");
const tauriConf = JSON.parse(readFileSync(tauriConfPath, "utf8"));
tauriConf.version = nextVersion;
writeFileSync(tauriConfPath, `${JSON.stringify(tauriConf, null, 2)}\n`, "utf8");

// 3. 更新 src-tauri/Cargo.toml（仅替换 [package] 段落的第一个 version 行）
const cargoPath = path.join(rootDir, "src-tauri", "Cargo.toml");
const cargoText = readFileSync(cargoPath, "utf8");
const updatedCargo = cargoText.replace(
  /^(version\s*=\s*")([^"]+)(")/m,
  `$1${nextVersion}$3`,
);
if (updatedCargo === cargoText && oldVersion !== nextVersion) {
  console.warn("警告：未在 src-tauri/Cargo.toml 找到匹配的 version 字段");
}
writeFileSync(cargoPath, updatedCargo, "utf8");

console.log(`已将项目版本号从 ${oldVersion} 同步更新为 ${nextVersion}：`);
console.log("  - package.json");
console.log("  - src-tauri/tauri.conf.json");
console.log("  - src-tauri/Cargo.toml\n");
console.log("下一步推送发布命令：");
console.log(`  git add -A && git commit -m "chore: release v${nextVersion}"`);
console.log(`  git tag v${nextVersion} && git push origin main --tags`);
