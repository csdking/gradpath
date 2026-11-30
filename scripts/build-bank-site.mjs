#!/usr/bin/env node
/**
 * 研路 GradPath 静态题库站构建与校验脚本
 * 功能：
 * 1. 从客户端内置题库源码（questionBankSeed.ts / offlineKnowledgePool.ts）导出标准 gradpath-bank-v1 JSON 题包
 * 2. 扫描 bank-site/banks/*.json（含用户自定义上传的题包）并执行严格 Schema 校验
 * 3. 自动生成客户端直连订阅清单 bank-site/manifest.json
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const BANK_SITE_DIR = path.join(ROOT_DIR, "bank-site");
const BANKS_DIR = path.join(BANK_SITE_DIR, "banks");
const MANIFEST_PATH = path.join(BANK_SITE_DIR, "manifest.json");

const TODAY = new Date().toISOString().slice(0, 10);
const VALID_SUBJECTS = new Set(["政治", "英语", "数学", "专业课", "通用"]);
const VALID_TYPES = new Set(["single", "multiple", "short"]);

/**
 * 剥离相对模块 import 并在内存里转译执行项目内的 TypeScript 数据源
 */
function loadTsDataModule(relPath, injectedPrologue) {
  const absPath = path.join(ROOT_DIR, relPath);
  const raw = fs.readFileSync(absPath, "utf8");
  const stripped = raw.replace(
    /^\s*import\s+(?:type\s+)?[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm,
    "",
  );
  const { outputText } = ts.transpileModule(stripped, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });

  const module = { exports: {} };
  const fn = new Function(
    "exports",
    "module",
    `${injectedPrologue}\n${outputText}`,
  );
  fn(module.exports, module);
  return module.exports;
}

/**
 * 规范化导出的单个题库包为 gradpath-bank-v1 格式
 */
function toExportSchema({
  id,
  title,
  subjectCategory,
  description,
  author,
  version,
  tags,
  questions,
}) {
  return {
    schema: "gradpath-bank-v1",
    exportedAt: `${TODAY}T00:00:00.000Z`,
    pack: {
      id,
      title,
      subjectCategory,
      description,
      origin: "remote",
      author: author || "GradPath 原创教研",
      version: version || "1.0.0",
      tags: Array.isArray(tags) ? tags : [],
      remoteId: id,
      createdAt: TODAY,
      updatedAt: TODAY,
      questions: questions.map((q, idx) => {
        const clean = {
          id: q.id || `${id}-q${idx + 1}`,
          type: q.type,
          subjectCategory: q.subjectCategory || subjectCategory,
          chapter: q.chapter || "综合考点",
          stem: q.stem,
          ...(Array.isArray(q.options) && q.options.length > 0
            ? { options: q.options }
            : {}),
          answer: q.answer,
          analysis: q.analysis || "暂无解析",
          difficulty:
            q.difficulty === "easy" || q.difficulty === "hard"
              ? q.difficulty
              : "medium",
          tags: Array.isArray(q.tags) ? q.tags : [],
          ...(q.sourceRef ? { sourceRef: q.sourceRef } : {}),
        };
        return clean;
      }),
    },
  };
}

/**
 * 校验一个已解析的题库包 JSON 是否满足 gradpath-bank-v1 规范
 */
function validateBankJson(data, fileName) {
  const errors = [];
  if (!data || typeof data !== "object") {
    return [`${fileName}: 根节点必须为 JSON 对象`];
  }
  if (data.schema !== "gradpath-bank-v1") {
    errors.push(`${fileName}: schema 必须为 "gradpath-bank-v1"`);
  }
  const pack = data.pack;
  if (!pack || typeof pack !== "object") {
    errors.push(`${fileName}: 缺少 pack 对象`);
    return errors;
  }
  if (typeof pack.id !== "string" || !pack.id.trim()) {
    errors.push(`${fileName}: pack.id 不能为空`);
  }
  if (typeof pack.title !== "string" || !pack.title.trim()) {
    errors.push(`${fileName}: pack.title 不能为空`);
  }
  if (!VALID_SUBJECTS.has(pack.subjectCategory)) {
    errors.push(
      `${fileName}: pack.subjectCategory 必须为 政治/英语/数学/专业课/通用 之一`,
    );
  }
  if (!Array.isArray(pack.questions) || pack.questions.length === 0) {
    errors.push(`${fileName}: pack.questions 必须为非空数组`);
    return errors;
  }

  pack.questions.forEach((q, idx) => {
    const label = `${fileName} 第 ${idx + 1} 题`;
    if (!q || typeof q !== "object") {
      errors.push(`${label}: 题目必须为对象`);
      return;
    }
    if (!VALID_TYPES.has(q.type)) {
      errors.push(`${label}: type 必须为 single / multiple / short`);
    }
    if (typeof q.stem !== "string" || !q.stem.trim()) {
      errors.push(`${label}: 题干 stem 不能为空`);
    }
    if (typeof q.answer !== "string" || !q.answer.trim()) {
      errors.push(`${label}: 参考答案 answer 不能为空`);
    }
    if (
      (q.type === "single" || q.type === "multiple") &&
      (!Array.isArray(q.options) || q.options.length < 2)
    ) {
      errors.push(`${label}: 选择题至少需要 2 个选项`);
    }
  });

  return errors;
}

function main() {
  fs.mkdirSync(BANKS_DIR, { recursive: true });

  // 1. 加载 4 套内置示范题库
  const seedMod = loadTsDataModule(
    "src/db/questionBankSeed.ts",
    `const getTodayStr = () => ${JSON.stringify(TODAY)};`,
  );
  const seedBanks = seedMod.createSeedQuestionBanks();
  const seedById = new Map(seedBanks.map((b) => [b.id, b]));

  // 2. 加载 104 道内置高频考点题元库
  const poolMod = loadTsDataModule(
    "src/db/offlineKnowledgePool.ts",
    `let __seq = 0; const generateId = (p) => p + "-" + (++__seq);`,
  );
  const poolItems = poolMod.OFFLINE_KNOWLEDGE_POOL;

  const is408Chapter = (chapter) =>
    /^(数据结构|计组|操作系统|计网)/.test(String(chapter || ""));

  const poolToQuestions = (items) =>
    items.map((item) => ({
      id: item.id,
      type: item.type,
      subjectCategory: item.subjectCategory,
      chapter: item.chapter,
      stem: item.stem,
      options: item.options,
      answer: item.answer,
      analysis: item.analysis,
      difficulty: item.difficulty,
      tags: item.tags,
      sourceRef: `GradPath 原创考点库 · ${item.chapter}`,
    }));

  const seedSpecs = [
    {
      sourceId: "bank-seed-politics",
      slug: "seed-politics-mayuan",
      fileName: "seed-politics-mayuan.json",
    },
    {
      sourceId: "bank-seed-english",
      slug: "seed-english-vocab",
      fileName: "seed-english-vocab.json",
    },
    {
      sourceId: "bank-seed-math",
      slug: "seed-math-core",
      fileName: "seed-math-core.json",
    },
    {
      sourceId: "bank-seed-408",
      slug: "seed-408-core",
      fileName: "seed-408-core.json",
    },
  ];

  const generatedEntries = [];

  for (const spec of seedSpecs) {
    const src = seedById.get(spec.sourceId);
    if (!src) {
      throw new Error(`未在 questionBankSeed.ts 中找到题库 ${spec.sourceId}`);
    }
    generatedEntries.push({
      fileName: spec.fileName,
      payload: toExportSchema({
        id: spec.slug,
        title: src.title,
        subjectCategory: src.subjectCategory,
        description: src.description,
        author: "GradPath 原创教研示范",
        version: src.version || "1.0.0",
        tags: [...(src.tags || []).filter((t) => t !== "示范题库"), "精选示范"],
        questions: src.questions,
      }),
    });
  }

  const poolSpecs = [
    {
      fileName: "pool-politics-full.json",
      id: "pool-politics-full",
      title: "政治 · 马原史纲毛中特思修全科精练",
      subjectCategory: "政治",
      description:
        "覆盖唯物论、辩证法、认识论、政治经济学、党史重要会议与新思想高频辨析题及简答模板。",
      tags: ["马原", "史纲", "新思想", "全科精练"],
      items: poolItems.filter((q) => q.subjectCategory === "政治"),
    },
    {
      fileName: "pool-english-full.json",
      id: "pool-english-full",
      title: "英语 · 熟词僻义阅读长难句与写作精练",
      subjectCategory: "英语",
      description:
        "精选考研阅读高频熟词僻义、让步转折定位法则、例证题技巧、虚拟倒装长难句及大小作文规范。",
      tags: ["熟词僻义", "阅读逻辑", "长难句", "写作"],
      items: poolItems.filter((q) => q.subjectCategory === "英语"),
    },
    {
      fileName: "pool-math-full.json",
      id: "pool-math-full",
      title: "数学 · 高数线代概率全科高频精练",
      subjectCategory: "数学",
      description:
        "全面涵盖极限与泰勒展开、中值定理、变限积分、微分方程、矩阵相似正定与三大抽样分布。",
      tags: ["高数", "线代", "概率论", "全科精练"],
      items: poolItems.filter((q) => q.subjectCategory === "数学"),
    },
    {
      fileName: "pool-408-full.json",
      id: "pool-408-full",
      title: "计算机 408 · 四科核心考点精练",
      subjectCategory: "专业课",
      description:
        "系统覆盖 408 统考数据结构、计算机组成原理、操作系统与计算机网络高频核心选择题与简答题。",
      tags: ["408", "数据结构", "计组", "操作系统", "计网"],
      items: poolItems.filter(
        (q) => q.subjectCategory === "专业课" && is408Chapter(q.chapter),
      ),
    },
    {
      fileName: "pool-major-selected.json",
      id: "pool-major-selected",
      title: "热门专业课 · 信号自控金融法硕教育精选",
      subjectCategory: "专业课",
      description:
        "收录信号与系统、自动控制原理、金融 431、法律硕士（刑民宪）及教育学 333 高频自测考点。",
      tags: ["信号与系统", "自动控制", "金融431", "法硕", "教育333"],
      items: poolItems.filter(
        (q) => q.subjectCategory === "专业课" && !is408Chapter(q.chapter),
      ),
    },
  ];

  for (const spec of poolSpecs) {
    generatedEntries.push({
      fileName: spec.fileName,
      payload: toExportSchema({
        id: spec.id,
        title: spec.title,
        subjectCategory: spec.subjectCategory,
        description: spec.description,
        author: "GradPath 原创教研",
        version: "1.0.0",
        tags: spec.tags,
        questions: poolToQuestions(spec.items),
      }),
    });
  }

  for (const { fileName, payload } of generatedEntries) {
    fs.writeFileSync(
      path.join(BANKS_DIR, fileName),
      `${JSON.stringify(payload, null, 2)}\n`,
      "utf8",
    );
  }

  // 3. 扫描并校验 bank-site/banks 下全部 .json（同时兼容未来新增的自定义题库）
  const preferredOrder = [
    "pool-politics-full.json",
    "pool-english-full.json",
    "pool-math-full.json",
    "pool-408-full.json",
    "pool-major-selected.json",
    "seed-politics-mayuan.json",
    "seed-english-vocab.json",
    "seed-math-core.json",
    "seed-408-core.json",
  ];
  const orderMap = new Map(preferredOrder.map((f, i) => [f, i]));

  const allFiles = fs
    .readdirSync(BANKS_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort((a, b) => {
      const ia = orderMap.has(a) ? orderMap.get(a) : 999;
      const ib = orderMap.has(b) ? orderMap.get(b) : 999;
      return ia !== ib ? ia - ib : a.localeCompare(b);
    });

  const allErrors = [];
  const manifestBanks = [];
  let totalQuestions = 0;

  for (const fileName of allFiles) {
    const absFile = path.join(BANKS_DIR, fileName);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(absFile, "utf8"));
    } catch (err) {
      allErrors.push(`${fileName}: JSON 解析失败 (${err.message})`);
      continue;
    }

    const errs = validateBankJson(parsed, fileName);
    if (errs.length > 0) {
      allErrors.push(...errs);
      continue;
    }

    const { pack } = parsed;
    totalQuestions += pack.questions.length;
    manifestBanks.push({
      id: pack.id,
      title: pack.title,
      subjectCategory: pack.subjectCategory,
      description: pack.description || `包含 ${pack.questions.length} 道练习题`,
      questionCount: pack.questions.length,
      version: pack.version || "1.0.0",
      updatedAt: pack.updatedAt || TODAY,
      tags: Array.isArray(pack.tags) ? pack.tags : [],
      downloadUrl: `./banks/${fileName}`,
    });
  }

  if (allErrors.length > 0) {
    console.error("题库包 Schema 校验失败：");
    for (const err of allErrors) console.error(`  - ${err}`);
    process.exit(1);
  }

  const manifest = {
    siteName: "研路 GradPath 开放题库站",
    description:
      "面向考研人的免费开放静态题库站，提供标准 gradpath-bank-v1 JSON 题包下载与客户端一键直连订阅。",
    updatedAt: TODAY,
    banks: manifestBanks,
  };

  fs.writeFileSync(
    MANIFEST_PATH,
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );

  console.log(
    `[bank-site:sync] 成功生成并校验 ${manifestBanks.length} 套题库（共 ${totalQuestions} 道题）-> ${MANIFEST_PATH}`,
  );
}

main();
