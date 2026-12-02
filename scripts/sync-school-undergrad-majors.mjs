import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const GAOKAO_BASE = "https://static-data.gaokao.cn/www/2.0/school";
const CONCURRENCY = 12;
const REQUEST_TIMEOUT_MS = 8000;
const MAX_RETRIES = 2;

function loadCatalogUniversities() {
  const pnpmDir = path.join(rootDir, "node_modules", ".pnpm");
  const esbuildDir = readdirSync(pnpmDir).find((d) => d.startsWith("esbuild@"));
  if (!esbuildDir) {
    throw new Error("未在 node_modules/.pnpm 中找到 esbuild，请先执行 pnpm install");
  }
  const esbuild = require(path.join(pnpmDir, esbuildDir, "node_modules", "esbuild", "lib", "main.js"));
  const compiled = esbuild.buildSync({
    entryPoints: [path.join(rootDir, "src", "db", "chinaUniversityCatalog.ts")],
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
  });
  const mod = { exports: {} };
  new Function("exports", "require", "module", compiled.outputFiles[0].text)(
    mod.exports,
    require,
    mod,
  );
  return mod.exports.CHINA_UNIVERSITY_CATALOG;
}

function normalizeNameKey(raw) {
  return String(raw || "")
    .trim()
    .replace(/（/g, "(")
    .replace(/）/g, ")")
    .replace(/\s+/g, "");
}

async function fetchJsonWithRetry(url, retries = MAX_RETRIES) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
    try {
      const resp = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) GradPath/0.2",
        },
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      return await resp.json();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

function buildSchoolNameLookup(items) {
  const byExact = new Map();
  const byShort = new Map();
  const byOld = new Map();

  for (const s of items) {
    const sid = String(s.school_id || "").trim();
    if (!sid) continue;
    const n1 = normalizeNameKey(s.name);
    if (n1 && !byExact.has(n1)) byExact.set(n1, sid);

    for (const candidate of [s.short, s.answer_short]) {
      const k = normalizeNameKey(candidate);
      if (k && !byShort.has(k)) byShort.set(k, sid);
    }

    if (s.old_name) {
      for (const part of String(s.old_name).split(/[,，、/]/)) {
        const k = normalizeNameKey(part);
        if (k && !byOld.has(k)) byOld.set(k, sid);
      }
    }
  }

  return { byExact, byShort, byOld };
}

function matchSchoolId(entry, lookup, rawItems) {
  const keys = [
    normalizeNameKey(entry.name),
    normalizeNameKey(entry.shortName),
    ...(Array.isArray(entry.aliases) ? entry.aliases.map(normalizeNameKey) : []),
  ].filter(Boolean);

  for (const k of keys) {
    if (lookup.byExact.has(k)) return lookup.byExact.get(k);
  }
  for (const k of keys) {
    if (lookup.byShort.has(k)) return lookup.byShort.get(k);
  }
  for (const k of keys) {
    if (lookup.byOld.has(k)) return lookup.byOld.get(k);
  }
  // 末位回退：如 "内蒙古科技大学包头医学院" 包含 "包头医学院"
  const fullKey = normalizeNameKey(entry.name);
  if (fullKey.length >= 4) {
    const hit = rawItems.find((s) => normalizeNameKey(s.name).endsWith(fullKey));
    if (hit?.school_id) return String(hit.school_id).trim();
  }
  return null;
}

function extractUndergradMajors(payload) {
  const data = payload?.data || {};
  const detailList = Array.isArray(data?.special_detail?.["1"])
    ? data.special_detail["1"]
    : [];
  const fallbackList = Array.isArray(data?.["1"]) ? data["1"] : [];
  const rawList = detailList.length > 0 ? detailList : fallbackList;

  const seen = new Set();
  const majors = [];
  for (const item of rawList) {
    const name = String(item?.special_name || item?.name || "").trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const disciplineName = String(item?.level2_name || "").trim() || "其他";
    const categoryName = String(item?.level3_name || "").trim() || disciplineName;
    const categoryCode = String(item?.code || "").trim();
    const isFeatured =
      String(item?.nation_first_class || "") === "1" ||
      String(item?.nation_feature || "") === "1";
    majors.push({
      name,
      disciplineName,
      categoryName,
      categoryCode,
      isFeatured,
    });
  }
  return majors;
}

async function runPool(items, concurrency, worker) {
  let cursor = 0;
  async function next() {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      await worker(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => next()));
}

async function main() {
  const catalog = loadCatalogUniversities();
  console.log(`已读取内置高校目录：${catalog.length} 所`);

  const nameJson = await fetchJsonWithRetry(`${GAOKAO_BASE}/name.json`);
  const allSchoolItems = Array.isArray(nameJson?.data) ? nameJson.data : [];
  if (allSchoolItems.length === 0) {
    throw new Error("拉取 name.json 返回为空");
  }
  const lookup = buildSchoolNameLookup(allSchoolItems);

  const matchedTargets = [];
  const unmatched = [];
  for (const entry of catalog) {
    const sid = matchSchoolId(entry, lookup, allSchoolItems);
    if (sid) {
      matchedTargets.push({ entry, sid });
    } else {
      unmatched.push(entry.name);
    }
  }
  console.log(`全国库匹配：${matchedTargets.length}/${catalog.length} 所，未匹配：${unmatched.length}`);
  if (unmatched.length > 0) {
    console.log("未匹配列表：", unmatched.join("、"));
  }

  const fetchedResults = new Array(matchedTargets.length);
  const failedSchools = [];

  await runPool(matchedTargets, CONCURRENCY, async ({ entry, sid }, idx) => {
    try {
      const payload = await fetchJsonWithRetry(`${GAOKAO_BASE}/${sid}/pc_special.json`);
      const majors = extractUndergradMajors(payload);
      fetchedResults[idx] = { name: entry.name, sid, majors };
    } catch (err) {
      failedSchools.push({ name: entry.name, sid, err: err?.message || String(err) });
      fetchedResults[idx] = { name: entry.name, sid, majors: [] };
    }
  });

  // 压缩去重：全局词典 majors = [[name, disciplineName, categoryName, categoryCode], ...]
  const dictMap = new Map();
  const dictList = [];
  const schoolsObj = {};
  let totalRecordCount = 0;
  let successSchoolCount = 0;

  for (const row of fetchedResults) {
    if (!row) continue;
    const majorIndices = [];
    const featuredIndices = [];
    for (const m of row.majors) {
      const key = `${m.name}\u0000${m.disciplineName}\u0000${m.categoryName}\u0000${m.categoryCode}`;
      let idx = dictMap.get(key);
      if (idx === undefined) {
        idx = dictList.length;
        dictMap.set(key, idx);
        dictList.push([m.name, m.disciplineName, m.categoryName, m.categoryCode]);
      }
      majorIndices.push(idx);
      if (m.isFeatured) {
        featuredIndices.push(idx);
      }
    }
    if (majorIndices.length > 0) {
      successSchoolCount++;
      totalRecordCount += majorIndices.length;
    }
    schoolsObj[row.name] = [row.sid, majorIndices, featuredIndices];
  }

  const output = {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: "static-data.gaokao.cn",
    schoolCount: Object.keys(schoolsObj).length,
    recordCount: totalRecordCount,
    majors: dictList,
    schools: schoolsObj,
  };

  const outDir = path.join(rootDir, "public", "data");
  mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "school-undergrad-majors.json");
  const jsonStr = JSON.stringify(output);
  writeFileSync(outPath, jsonStr, "utf8");

  const njnuCount = schoolsObj["南京师范大学"]?.[1]?.length ?? 0;
  const sizeKb = (Buffer.byteLength(jsonStr, "utf8") / 1024).toFixed(1);
  console.log(`同步完成！成功有专业高校：${successSchoolCount}/${matchedTargets.length}`);
  console.log(`唯一本科专业词条：${dictList.length}，总「校×本科专业」记录：${totalRecordCount}`);
  console.log(`输出路径：${outPath}（${sizeKb} KB），南京师范大学收录：${njnuCount} 个`);
  if (failedSchools.length > 0) {
    console.warn(`失败院校（${failedSchools.length}）：`, failedSchools);
  }
}

main().catch((err) => {
  console.error("同步脚本执行失败：", err);
  process.exit(1);
});
