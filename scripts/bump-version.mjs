import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nextVersion = (process.argv[2] || "").trim().replace(/^[vV]/, "");
const semver = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
if (!semver.test(nextVersion)) {
  console.error("用法错误：请传入合法的语义化版本号，例如 pnpm release:bump 0.2.3");
  process.exit(1);
}

const read = (file) => readFileSync(path.join(rootDir, file), "utf8");
const jsonWithVersion = (data) => `${JSON.stringify({ ...data, version: nextVersion }, null, 2)}\n`;
const cargoPath = "src-tauri/Cargo.toml";
const lockPath = "src-tauri/Cargo.lock";
const configPath = "src-tauri/tauri.conf.json";
const pkg = JSON.parse(read("package.json"));
const tauriConf = JSON.parse(read(configPath));

const sectionPattern = /^\[package\]\r?\n(?:(?!^\[)[\s\S])*/m;
const versionPattern = /^(version\s*=\s*")([^"]+)(")/m;
const cargo = read(cargoPath);
const packageSection = cargo.match(sectionPattern)?.[0];
const name = packageSection?.match(/^name\s*=\s*"([^"]+)"/m)?.[1];
const lock = read(lockPath);
const lockSections = lock.split(/(?=^\[\[package\]\]\r?$)/m);
const localEntries = lockSections.filter((section) =>
  section.match(/^name\s*=\s*"([^"]+)"/m)?.[1] === name &&
  !/^source\s*=/m.test(section),
);
if (!name || !packageSection || !versionPattern.test(packageSection) ||
    localEntries.length !== 1 || !versionPattern.test(localEntries[0])) {
  console.error("无法识别 Cargo.toml 或 Cargo.lock 中唯一的本应用版本记录，未更新文件。");
  process.exit(1);
}

const withVersion = (section) => section.replace(versionPattern, (_, prefix, _old, suffix) =>
  `${prefix}${nextVersion}${suffix}`,
);
const updates = [
  ["package.json", jsonWithVersion(pkg)],
  [configPath, jsonWithVersion(tauriConf)],
  [cargoPath, cargo.replace(packageSection, () => withVersion(packageSection))],
  [lockPath, lockSections.map((section) =>
    section === localEntries[0] ? withVersion(section) : section,
  ).join("")],
];
for (const [file, content] of updates) {
  writeFileSync(path.join(rootDir, file), content, "utf8");
}
console.log(`已将项目版本号从 ${pkg.version} 同步更新为 ${nextVersion}（${updates.map(([file]) => file).join("、")}）`);
