import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { createEmptyStudyState, createSeedStudyState } from "../src/db/studySeed";
import { runCopilotTurn } from "../src/utils/aiCopilot";
import {
  buildUpdaterEndpoints,
  compareSemver,
  formatBytes,
  isNewerVersion,
} from "../src/utils/appUpdater";
import { buildSyncEnvelope, parseSyncPayload, sanitizeWorkspaceForSync } from "../src/utils/cloudSync";
import { composeExtractedMockPaper, type TaggedExamQuestion } from "../src/utils/examPaperComposer";
import { parseExistingQuestionsFromText } from "../src/utils/questionBankGenerator";
import { evaluatePreliminaryScore, inferDisciplineKeyFromMajorCode } from "../src/utils/retestAdvisor";
import { CHINA_UNIVERSITY_CATALOG } from "../src/db/chinaUniversityCatalog";
import {
  DISCIPLINE_CATEGORIES,
  FLAT_MAJOR_DIRECTORY,
  findMajorDirectoryEntry,
  getMajorDirectoryStats,
  searchMajorDirectory,
} from "../src/db/majorDirectory";
import {
  buildRecommendedMaterialsForMajor,
  MAJOR_KNOWLEDGE_BASE,
} from "../src/db/majorKnowledgeBase";
import {
  doesUniversityOfferMajor,
  findSchoolMajorRecord,
  getUndergradMajorsByUniversity,
  getUniversityMajorDbStats,
  mergeSchoolUndergradMajors,
} from "../src/db/universityMajorDb";
import { buildStudyMaterialsFromMajor } from "../src/utils/planSync";
import {
  expandOfflineSchoolMajors,
  parseGaokaoPcSpecialPayload,
  type OfflineUndergradMajorCatalog,
} from "../src/utils/schoolMajorLiveSync";
import { deriveStep2FromProfile } from "../src/utils/schoolRecommender";

test("parseExistingQuestionsFromText: 行内答案解析不截断后续题目，且支持文末集中答案", () => {
  const inlineText = `
1. 快速排序平均时间复杂度是（）
A. O(n)
B. O(nlogn)
C. O(n^2)
D. O(1)
答案：B
解析：快排平均复杂度为 O(nlogn)。

2. 栈的特点是（）
A. 先进先出
B. 后进先出
C. 随机访问
D. 链式唯一
答案：B
解析：栈是 LIFO 结构。
`;
  const inlineRes = parseExistingQuestionsFromText(inlineText, "专业课");
  assert.equal(inlineRes.questions.length, 2);
  assert.equal(inlineRes.questions[0].answer, "B");
  assert.equal(inlineRes.questions[1].answer, "B");

  const tailAnswerText = `
1. 马克思主义哲学最显著的特点是（）
A. 科学性
B. 实践性
C. 阶级性
D. 革命性

2. 物质的唯一特性是（）
A. 运动
B. 客观实在性
C. 可知性
D. 永恒性

参考答案：
1. B  2. B
`;
  const tailRes = parseExistingQuestionsFromText(tailAnswerText, "政治");
  assert.equal(tailRes.questions.length, 2);
  assert.equal(tailRes.questions[0].answer, "B");
  assert.equal(tailRes.questions[1].answer, "B");
});

test("composeExtractedMockPaper: 跨年均衡抽题并准确统计年份分布", () => {
  const pool: TaggedExamQuestion[] = [
    ...["1", "2", "3"].map((n) => ({
      id: `q24-${n}`,
      type: "single" as const,
      subjectCategory: "专业课" as const,
      chapter: "数据结构",
      stem: `2024 真题 ${n}`,
      options: ["A. 1", "B. 2", "C. 3", "D. 4"],
      answer: "A",
      analysis: "解析",
      difficulty: "medium" as const,
      tags: ["2024"],
      sourceRef: "2024真题",
      yearLabel: "2024",
    })),
    ...["1", "2", "3"].map((n) => ({
      id: `q25-${n}`,
      type: "single" as const,
      subjectCategory: "专业课" as const,
      chapter: "操作系统",
      stem: `2025 真题 ${n}`,
      options: ["A. 1", "B. 2", "C. 3", "D. 4"],
      answer: "B",
      analysis: "解析",
      difficulty: "medium" as const,
      tags: ["2025"],
      sourceRef: "2025真题",
      yearLabel: "2025",
    })),
  ];

  const composed = composeExtractedMockPaper({
    title: "2024-2025 均衡卷",
    subjectCategory: "专业课",
    pool,
    targetCounts: { single: 4, multiple: 0, short: 0 },
    difficultyBias: "balanced",
    preferWeakOrUnattempted: true,
    questionAttempts: {},
  });

  assert.equal(composed.pack.questions.length, 4);
  const yearMap = new Map(composed.yearDistribution.map((y) => [y.year, y.count]));
  assert.equal(yearMap.get("2024"), 2);
  assert.equal(yearMap.get("2025"), 2);
});

test("retestAdvisor: 专业代码推断门类与 5 种初试分数诊断结论", () => {
  assert.equal(inferDisciplineKeyFromMajorCode("025100"), "02");
  assert.equal(inferDisciplineKeyFromMajorCode("085404"), "08");

  const incomplete = evaluatePreliminaryScore({
    disciplineKey: "08",
    politics: 65,
    english: null,
    pro1: 110,
    pro2: 110,
  });
  assert.equal(incomplete.level, "incomplete");

  const belowLine = evaluatePreliminaryScore({
    disciplineKey: "08",
    politics: 30,
    english: 60,
    pro1: 90,
    pro2: 95,
  });
  assert.equal(belowLine.level, "below_line");

  const adjustB = evaluatePreliminaryScore({
    disciplineKey: "08",
    politics: 36,
    english: 55,
    pro1: 90,
    pro2: 90,
  });
  assert.equal(adjustB.level, "adjust_b");
  assert.equal(adjustB.passAreaA, false);
  assert.equal(adjustB.passAreaB, true);

  const mockUniv = {
    regionZone: "A区" as const,
    shortName: "测试大学",
  } as Parameters<typeof evaluatePreliminaryScore>[0]["targetUniv"];
  const mockMajor = {
    stats: [
      {
        year: 2026,
        retestScore: 340,
      },
    ],
  } as Parameters<typeof evaluatePreliminaryScore>[0]["targetMajor"];

  const borderline = evaluatePreliminaryScore({
    disciplineKey: "08",
    politics: 68,
    english: 70,
    pro1: 100,
    pro2: 100,
    targetUniv: mockUniv,
    targetMajor: mockMajor,
  });
  assert.equal(borderline.level, "borderline");

  const safe = evaluatePreliminaryScore({
    disciplineKey: "08",
    politics: 75,
    english: 75,
    pro1: 110,
    pro2: 110,
    targetUniv: mockUniv,
    targetMajor: mockMajor,
  });
  assert.equal(safe.level, "safe");
});

test("runCopilotTurn: 离线数据诊断与一键加待办解析", async () => {
  const seed = createSeedStudyState();
  const diagTurn = await runCopilotTurn({
    userInput: "分析我今天该先复习什么？",
    history: [],
    studyState: seed,
    aiConfig: { ...seed.aiConfig, enabled: false, apiKey: "" },
    searchConfig: seed.searchConfig,
  });
  assert.equal(diagTurn.sourceBadge, "local_guide");
  assert.ok(diagTurn.reply.includes("到期错题"));
  assert.ok(diagTurn.actions.some((a) => a.kind === "add_task"));

  const addTaskTurn = await runCopilotTurn({
    userInput: "帮我加个今日待办：刷完408操作系统PV原语20题",
    history: [],
    studyState: seed,
    aiConfig: { ...seed.aiConfig, enabled: false, apiKey: "" },
    searchConfig: seed.searchConfig,
  });
  const addAct = addTaskTurn.actions.find((a) => a.kind === "add_task");
  assert.ok(addAct && addAct.kind === "add_task");
  assert.equal(addAct.title, "刷完408操作系统PV原语20题");
});

test("cloudSync: 脱敏必须清空敏感 API Key 且保留核心业务数据", () => {
  const state = createEmptyStudyState();
  state.aiConfig.apiKey = "sk-super-secret-key";
  state.searchConfig.apiKey = "tvly-secret-search-key";
  state.retestPrep.politicsScore = 72;

  const sanitized = sanitizeWorkspaceForSync([], state);
  assert.equal(sanitized.aiConfig.apiKey, "");
  assert.equal(sanitized.searchConfig.apiKey, "");
  assert.equal(sanitized.retestPrep.politicsScore, 72);

  const envelope = buildSyncEnvelope([], state, "MacBook-Test");
  const parsed = parseSyncPayload(JSON.stringify(envelope));
  assert.ok(parsed.workspace);
  assert.equal(parsed.workspace.aiConfig.apiKey, "");
  assert.equal(parsed.workspace.retestPrep.politicsScore, 72);
});

test("appUpdater: 版本号比较、字节格式化与镜像端点拼接正确", () => {
  assert.equal(compareSemver("v0.1.1", "0.1.0"), 1);
  assert.equal(compareSemver("0.1.0", "0.1.0"), 0);
  assert.equal(compareSemver("0.1.0-beta.1", "0.1.0"), -1);
  assert.equal(isNewerVersion("0.1.0", "v0.1.2"), true);
  assert.equal(isNewerVersion("0.2.0", "0.1.9"), false);

  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(2048), "2.0 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");

  const defaults = buildUpdaterEndpoints();
  assert.equal(defaults.length, 1);
  const mirrored = buildUpdaterEndpoints("https://ghproxy.net");
  assert.equal(mirrored.length, 2);
  assert.ok(mirrored[0].startsWith("https://ghproxy.net/https://github.com/"));
});

test("majorDirectory: 800+ 标准专业代码无重复且覆盖全 14 门类，O(1) 检索精准命中", () => {
  const stats = getMajorDirectoryStats();
  assert.ok(FLAT_MAJOR_DIRECTORY.length >= 800, `实际专业数 ${FLAT_MAJOR_DIRECTORY.length}`);
  assert.ok(stats.majorCount >= 800);
  assert.equal(stats.disciplineCount, 14);

  const uniqueCodes = new Set(FLAT_MAJOR_DIRECTORY.map((m) => m.code));
  assert.equal(uniqueCodes.size, FLAT_MAJOR_DIRECTORY.length, "存在重复 6 位专业代码");

  const coveredDisc = new Set(FLAT_MAJOR_DIRECTORY.map((m) => m.disciplineCode));
  for (const d of DISCIPLINE_CATEGORIES) {
    assert.ok(coveredDisc.has(d.code), `缺少门类 ${d.code} ${d.name}`);
  }

  const hits = searchMajorDirectory("085801", 8);
  assert.ok(hits.length > 0);
  assert.equal(hits[0].code, "085801");
  assert.ok(hits[0].name.includes("电气"));

  assert.equal(findMajorDirectoryEntry("135600")?.name, "美术与书法");
  assert.equal(findMajorDirectoryEntry("140100")?.name, "集成电路科学与工程");
  assert.equal(findMajorDirectoryEntry("065100")?.name, "博物馆");
  assert.ok(findMajorDirectoryEntry("105101")?.name.includes("内科学"));
});

test("chinaUniversityCatalog & universityMajorDb: 450+ 校齐备无重复，360+ 精确档案与开校校验", () => {
  assert.ok(CHINA_UNIVERSITY_CATALOG.length >= 450, `实际高校数 ${CHINA_UNIVERSITY_CATALOG.length}`);

  const codeSet = new Set(CHINA_UNIVERSITY_CATALOG.map((u) => u.schoolCode));
  const nameSet = new Set(CHINA_UNIVERSITY_CATALOG.map((u) => u.name));
  assert.equal(codeSet.size, CHINA_UNIVERSITY_CATALOG.length, "存在重复高校代码");
  assert.equal(nameSet.size, CHINA_UNIVERSITY_CATALOG.length, "存在重复高校名称");

  const c985 = CHINA_UNIVERSITY_CATALOG.filter((u) => u.tags.includes("985")).length;
  const c211 = CHINA_UNIVERSITY_CATALOG.filter((u) => u.tags.includes("211")).length;
  const csyl = CHINA_UNIVERSITY_CATALOG.filter((u) => u.tags.includes("双一流")).length;
  const provSet = new Set(CHINA_UNIVERSITY_CATALOG.map((u) => u.province));
  assert.equal(c985, 39);
  assert.ok(c211 >= 115, `211 数 ${c211}`);
  assert.ok(csyl >= 145, `双一流数 ${csyl}`);
  assert.equal(provSet.size, 31);

  assert.ok(MAJOR_KNOWLEDGE_BASE.length >= 65, `知识库条目 ${MAJOR_KNOWLEDGE_BASE.length}`);

  const t0 = performance.now();
  const dbStats = getUniversityMajorDbStats();
  const buildMs = performance.now() - t0;
  assert.ok(buildMs < 500, `构库耗时过长: ${buildMs}ms`);
  assert.ok(dbStats.universityCount >= 450);
  assert.ok(dbStats.exactRecordCount >= 360, `精确记录数 ${dbStats.exactRecordCount}`);
  assert.ok(dbStats.totalOfferingCount >= 8000, `总开设记录 ${dbStats.totalOfferingCount}`);

  // 专业特征过滤：上财和央美均不开设临床医学
  assert.equal(doesUniversityOfferMajor("上海财经大学", "105101 临床医学"), false);
  assert.equal(doesUniversityOfferMajor("中央美术学院", "105101 临床医学"), false);
  assert.equal(doesUniversityOfferMajor("中央美术学院", "135600 美术与书法"), true);

  // 真实校×专业自命题科目与参考书校验
  const tsinghuaEe = findSchoolMajorRecord("清华大学", "085801");
  assert.ok(tsinghuaEe);
  assert.ok(tsinghuaEe.examMajor.includes("827") || tsinghuaEe.examMajor.includes("电路"));
  assert.ok(tsinghuaEe.referenceBooks.includes("电路"));

  const ncepuEe = findSchoolMajorRecord("华北电力大学", "085801");
  assert.ok(ncepuEe);
  assert.ok(ncepuEe.examMajor.includes("811") || ncepuEe.examMajor.includes("813"));

  // 按高校反查本科对应专业校验（含南京师范大学跨门类工科档案与财经校隔离）
  const njnuMajors = getUndergradMajorsByUniversity("南京师范大学");
  const njnuPower = njnuMajors.find((m) => m.name === "能源与动力工程");
  assert.ok(njnuPower, "南京师范大学应包含能源与动力工程");
  assert.equal(njnuPower.majorCode, "085802");
  assert.ok(njnuPower.college.includes("能源与机械工程学院"));
  assert.ok(njnuMajors.some((m) => m.name === "地理科学"));
  assert.ok(njnuMajors.some((m) => m.name === "教育学"));

  const sufeMajors = getUndergradMajorsByUniversity("上海财经大学");
  assert.ok(sufeMajors.some((m) => m.name === "金融学"));
  assert.ok(sufeMajors.some((m) => m.name === "会计学"));
  assert.equal(sufeMajors.some((m) => m.name === "临床医学"), false);
  assert.equal(sufeMajors.some((m) => m.name === "能源与动力工程"), false);
});

test("schoolRecommender: 第 2 步专业推荐均附带推荐理由、参考书预览与开设校数量", () => {
  const seed = createEmptyStudyState();
  const res = deriveStep2FromProfile({
    ...seed.userProfile,
    undergradMajor: "电气工程及其自动化",
    crossMajorMode: "same",
  });
  assert.ok(res.suggestedGroups.length >= 2);
  for (const g of res.suggestedGroups) {
    assert.ok((g.recommendReason ?? "").trim().length >= 8, `${g.label} 缺少推荐理由`);
    assert.ok((g.recommendedBooksBrief ?? "").trim().length >= 4, `${g.label} 缺少参考书预览`);
    assert.ok(typeof g.offeringSchoolCount === "number" && g.offeringSchoolCount > 0);
  }

  // 验证 30 项细分专业背景均不被前面大类关键词遮蔽
  const histRes = deriveStep2FromProfile({
    ...seed.userProfile,
    undergradMajor: "历史学",
    crossMajorMode: "same",
  });
  assert.equal(histRes.detectedTrackId, "history_phil");
  assert.ok(histRes.suggestedGroups.some((g) => g.query.includes("065100")));

  const oralRes = deriveStep2FromProfile({
    ...seed.userProfile,
    undergradMajor: "口腔医学",
    crossMajorMode: "same",
  });
  assert.equal(oralRes.detectedTrackId, "pharmacy_oral_tcm");

  const bmeRes = deriveStep2FromProfile({
    ...seed.userProfile,
    undergradMajor: "生物医学工程",
    crossMajorMode: "same",
  });
  assert.equal(bmeRes.detectedTrackId, "bme_instrument_optics");

  const peRes = deriveStep2FromProfile({
    ...seed.userProfile,
    undergradMajor: "体育教育",
    crossMajorMode: "same",
  });
  assert.equal(peRes.detectedTrackId, "sports_pe");

  for (const inputMajor of ["动力工程", "能源与动力工程"]) {
    const powerRes = deriveStep2FromProfile({
      ...seed.userProfile,
      undergradSchool: "南京师范大学",
      undergradMajor: inputMajor,
      crossMajorMode: "same",
    });
    assert.equal(powerRes.detectedTrackId, "energy_power");
    assert.ok(powerRes.suggestedGroups.some((g) => g.query.includes("085802")));
    assert.ok(powerRes.suggestedGroups.some((g) => g.query.includes("080700")));
  }
});

test("majorKnowledgeBase & planSync: 推荐书单去重且生成合法 MaterialType 与 MaterialStatus", () => {
  const raw = buildRecommendedMaterialsForMajor({
    majorQuery: "085404 计算机技术",
    degreeType: "专硕",
    schoolName: "浙江大学",
  });
  assert.ok(raw.length >= 4);

  const created = buildStudyMaterialsFromMajor({
    majorQuery: "085404 计算机技术",
    degreeType: "专硕",
    schoolName: "浙江大学",
    existingMaterials: [],
  });
  assert.equal(created.length, raw.length);
  for (const m of created) {
    assert.equal(m.status, "未开始");
    assert.ok(["教材讲义", "历年真题", "网课视频", "考试大纲"].includes(m.type));
    assert.ok(Array.isArray(m.tags) && m.tags.length > 0);
  }

  // 再次导入同一书单应自动去重为 0 条
  const deduped = buildStudyMaterialsFromMajor({
    majorQuery: "085404 计算机技术",
    degreeType: "专硕",
    schoolName: "浙江大学",
    existingMaterials: created,
  });
  assert.equal(deduped.length, 0);
});

test("schoolMajorLiveSync: 离线全量专业库覆盖完整、在线载荷解析去重及三层合并无重复", () => {
  const catalogPath = path.resolve(
    process.cwd(),
    "public/data/school-undergrad-majors.json",
  );
  const catalog = JSON.parse(
    readFileSync(catalogPath, "utf8"),
  ) as OfflineUndergradMajorCatalog;

  assert.ok(catalog.schoolCount >= 570, `离线校数 ${catalog.schoolCount}`);
  assert.ok(catalog.recordCount >= 25000, `离线总记录数 ${catalog.recordCount}`);
  assert.ok(Array.isArray(catalog.majors) && catalog.majors.length >= 2000);

  const njnu = expandOfflineSchoolMajors(catalog, "南京师范大学");
  assert.ok(njnu);
  assert.ok(njnu.majors.length >= 70, `南京师范大学实际专业数 ${njnu.majors.length}`);
  assert.ok(njnu.majors.some((m) => m.name === "能源与动力工程"));
  assert.ok(njnu.majors.some((m) => m.name === "能源与环境系统工程"));

  // 在线 JSON 解析应正确去重并识别国家一流/特色专业
  const parsed = parseGaokaoPcSpecialPayload({
    data: {
      special_detail: {
        "1": [
          {
            special_name: "能源服务工程",
            level2_name: "工学",
            level3_name: "能源动力类",
            code: "0805",
            nation_first_class: "0",
            nation_feature: "0",
          },
          {
            special_name: "能源与动力工程",
            level2_name: "工学",
            level3_name: "能源动力类",
            code: "0805",
            nation_first_class: "1",
            nation_feature: "0",
          },
          {
            special_name: "能源与动力工程",
            level2_name: "工学",
            level3_name: "能源动力类",
            code: "0805",
          },
        ],
      },
    },
  });
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, "能源与动力工程");
  assert.equal(parsed[0].isFeatured, true);

  // 三层合并应将精确考研档案学院与6位码关联到官方专业且不重复
  const merged = mergeSchoolUndergradMajors("南京师范大学", {
    liveMajors: parsed,
    offlineMajors: njnu.majors,
  });
  const uniqueNames = new Set(merged.map((x) => x.name));
  assert.equal(uniqueNames.size, merged.length, "三层合并结果存在重复专业名");
  const power = merged.find((x) => x.name === "能源与动力工程");
  assert.ok(power);
  assert.equal(power.isExact, true);
  assert.equal(power.majorCode, "085802");
  assert.ok(power.college.includes("能源与机械工程学院"));
  assert.ok(merged.some((x) => x.name === "能源与环境系统工程"));
});
