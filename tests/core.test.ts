import assert from "node:assert/strict";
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
