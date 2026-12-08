import { findAttempt } from "./questionAttempts";
import { redactCredentialText } from "./errorMessage";
import { generateId } from "../db/storage";
import { createSeedAiConfig, getTodayStr } from "../db/studySeed";
import type {
  BankQuestion,
  QuestionAttempt,
  QuestionBankPack,
  QuestionDifficulty,
  QuestionType,
} from "../types/questionBank";
import type { AiConfig, SubjectCategory } from "../types/study";
import { callAiJson } from "./aiClient";
import { isAiReady } from "./aiConfig";
import { extractPdfMaterial } from "./materialExtractor";
import { generateBankFromMaterial } from "./questionBankGenerator";

export interface UploadedPdfExamSource {
  id: string;
  fileName: string;
  yearLabel: string;
  pageCount: number;
  questions: BankQuestion[];
  extractedText: string;
  outlineItems: string[];
  sliceCount: number;
  formulaLossDetected: boolean;
  warnings: string[];
}

export interface TaggedExamQuestion extends BankQuestion {
  yearLabel: string;
  sourceBankId?: string;
}

export interface ExamSourceInput {
  id: string;
  bankId?: string;
  label: string;
  yearLabel: string;
  questions: BankQuestion[];
  rawText?: string;
}

export interface ChapterWeightItem {
  chapter: string;
  count: number;
  weightPct: number;
}

export interface ExamPatternBlueprint {
  sourceCount: number;
  totalSampleQuestions: number;
  yearsCovered: string[];
  typeCounts: Record<QuestionType, number>;
  recommendedCounts: Record<QuestionType, number>;
  difficultyDistribution: Record<QuestionDifficulty, number>;
  chapterWeights: ChapterWeightItem[];
  styleSummary: string;
  aiInsights: string[];
  recommendedDurationMin: number;
  analyzedBy: "offline" | "ai";
}

export function inferYearFromText(text: string): string {
  const match = text.match(/(?:^|[^\d])(20(?:1\d|2\d|30))(?:[^\d]|$)/);
  return match ? match[1] : "未标年份";
}

export function estimateRecommendedMinutes(counts: Record<QuestionType, number>): number {
  const raw = counts.single * 2 + counts.multiple * 3 + counts.short * 10;
  return Math.max(15, Math.min(180, Math.round(raw / 5) * 5));
}

export async function parseUploadedExamPdf(
  file: File,
  subjectCategory: SubjectCategory,
): Promise<UploadedPdfExamSource> {
  const pdfRes = await extractPdfMaterial(file, {
    mode: "page_range",
    startPage: 1,
    endPage: 25,
    captureQuestionSlices: true,
    maxRenderScanPages: 2,
  });

  const nameYear = inferYearFromText(file.name);
  const yearLabel =
    nameYear !== "未标年份"
      ? nameYear
      : inferYearFromText(pdfRes.extractedText.slice(0, 800));

  const outlineTitles = pdfRes.outlineItems.map((o) => o.title);
  const targetCount = Math.max(
    8,
    Math.min(30, pdfRes.questionSlices.length || 15),
  );

  const generated = await generateBankFromMaterial({
    title: file.name.replace(/\.pdf$/i, ""),
    subjectCategory,
    sourceSummary: `${yearLabel === "未标年份" ? "" : `${yearLabel}年 · `}${file.name}`,
    selectedChapters: outlineTitles,
    referenceText: pdfRes.extractedText,
    referenceImages: pdfRes.scannedPageImages,
    questionCount: targetCount,
    types: ["single", "multiple", "short"],
    difficulty: "medium",
    aiConfig: createSeedAiConfig(),
    preferAi: false,
    extractMode: "parse_existing_questions",
    pdfQuestionSlices: pdfRes.questionSlices,
  });

  const taggedQuestions: BankQuestion[] = generated.pack.questions.map((q) => ({
    ...q,
    subjectCategory,
    sourceRef: `${yearLabel !== "未标年份" ? `${yearLabel}年 · ` : ""}${file.name}`,
    tags: Array.from(
      new Set([...(q.tags ?? []), ...(yearLabel !== "未标年份" ? [yearLabel] : [])]),
    ),
  }));

  return {
    id: generateId("pdfsrc"),
    fileName: file.name,
    yearLabel,
    pageCount: pdfRes.pageCount,
    questions: taggedQuestions,
    extractedText: pdfRes.extractedText,
    outlineItems: outlineTitles,
    sliceCount: pdfRes.questionSlices.length,
    formulaLossDetected: pdfRes.formulaLossDetected,
    warnings: Array.from(new Set([...pdfRes.warnings, ...generated.warnings])),
  };
}

function buildRecommendedCounts(
  typeCounts: Record<QuestionType, number>,
  sourceCount: number,
): Record<QuestionType, number> {
  const total = typeCounts.single + typeCounts.multiple + typeCounts.short;
  if (total === 0) {
    return { single: 8, multiple: 3, short: 2 };
  }
  const avgPerPaper = Math.round(total / Math.max(1, sourceCount));
  const targetTotal = Math.max(8, Math.min(25, avgPerPaper || total));
  const single =
    typeCounts.single > 0
      ? Math.max(1, Math.round((typeCounts.single / total) * targetTotal))
      : 0;
  const multiple =
    typeCounts.multiple > 0
      ? Math.max(1, Math.round((typeCounts.multiple / total) * targetTotal))
      : 0;
  const short =
    typeCounts.short > 0
      ? Math.max(1, Math.round((typeCounts.short / total) * targetTotal))
      : 0;
  return { single, multiple, short };
}

interface AiPatternReply {
  styleSummary?: string;
  insights?: string[];
}

export async function analyzeExamPatterns(params: {
  sources: ExamSourceInput[];
  subjectCategory: SubjectCategory;
  aiConfig: AiConfig;
  useAi: boolean;
}): Promise<ExamPatternBlueprint> {
  const allQuestions = params.sources.flatMap((s) => s.questions);
  const typeCounts: Record<QuestionType, number> = {
    single: 0,
    multiple: 0,
    short: 0,
  };
  const difficultyDistribution: Record<QuestionDifficulty, number> = {
    easy: 0,
    medium: 0,
    hard: 0,
  };
  const chapterCounter = new Map<string, number>();

  for (const q of allQuestions) {
    typeCounts[q.type] += 1;
    difficultyDistribution[q.difficulty] += 1;
    const ch = (q.chapter || "综合专题").trim();
    chapterCounter.set(ch, (chapterCounter.get(ch) ?? 0) + 1);
  }

  const totalQ = Math.max(1, allQuestions.length);
  const chapterWeights: ChapterWeightItem[] = Array.from(chapterCounter.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([chapter, count]) => ({
      chapter,
      count,
      weightPct: Math.round((count / totalQ) * 100),
    }));

  const yearsCovered = Array.from(
    new Set(
      params.sources
        .map((s) => s.yearLabel)
        .filter((y) => y && y !== "未标年份"),
    ),
  ).sort((a, b) => b.localeCompare(a));

  const recommendedCounts = buildRecommendedCounts(
    typeCounts,
    params.sources.length,
  );
  const recommendedDurationMin = estimateRecommendedMinutes(recommendedCounts);

  const singlePct = Math.round((typeCounts.single / totalQ) * 100);
  const multiplePct = Math.round((typeCounts.multiple / totalQ) * 100);
  const shortPct = Math.round((typeCounts.short / totalQ) * 100);
  const topChapters = chapterWeights.slice(0, 3).map((c) => `${c.chapter}(${c.weightPct}%)`);

  const offlineStyleSummary = `基于 ${params.sources.length} 份来源共 ${allQuestions.length} 道样题统计：题型结构为单选 ${singlePct}% / 多选 ${multiplePct}% / 简答计算 ${shortPct}%，高频重点集中在 ${
    topChapters.join("、") || "综合核心专题"
  }。`;

  const offlineInsights: string[] = [
    `题型比例分布：单选 ${typeCounts.single} 题、多选 ${typeCounts.multiple} 题、简答与综合 ${typeCounts.short} 题。`,
    `难度梯度分布：基础 ${difficultyDistribution.easy} 题 · 中等 ${difficultyDistribution.medium} 题 · 拔高 ${difficultyDistribution.hard} 题。`,
    chapterWeights.length > 0
      ? `高频核心考点 Top 3：${chapterWeights
          .slice(0, 3)
          .map((c) => `「${c.chapter}」(${c.count}题)`)
          .join("、")}。`
      : "当前样题章节标签较少，建议生成模拟卷前先补充自定义重点章节。",
    yearsCovered.length > 0
      ? `已覆盖年份维度：${yearsCovered.join("、")} 年，可均衡跨年抽题或按规律仿写。`
      : "当前所选来源未标注具体年份，仍可按题型比例与考点权重正常组卷。",
  ];

  if (!params.useAi || !isAiReady(params.aiConfig)) {
    return {
      sourceCount: params.sources.length,
      totalSampleQuestions: allQuestions.length,
      yearsCovered,
      typeCounts,
      recommendedCounts,
      difficultyDistribution,
      chapterWeights,
      styleSummary: offlineStyleSummary,
      aiInsights: offlineInsights,
      recommendedDurationMin,
      analyzedBy: "offline",
    };
  }

  const samplePreview = allQuestions
    .slice(0, 14)
    .map(
      (q, i) =>
        `${i + 1}. [${q.type}/${q.difficulty}] (${q.chapter}) ${q.stem.slice(0, 120)}`,
    )
    .join("\n");

  const systemPrompt = `你是考研命题规律研究专家。请根据给定历年真题样本统计与题干，输出严格 JSON 分析《命题规律蓝图》，严禁编造外部统计。
JSON schema:
{
  "styleSummary": "80-140字高度凝练的命题风格、题型配比与考查深度总结",
  "insights": ["规律洞察1（含题型与难度侧重）", "规律洞察2（含高频知识点串联方式）", "规律洞察3（含备考仿写建议）"]
}`;

  const userPrompt = `科目：${params.subjectCategory}
年份覆盖：${yearsCovered.join("、") || "未标注"}
统计：单选 ${typeCounts.single}、多选 ${typeCounts.multiple}、简答 ${typeCounts.short}；难度(易/中/难)：${difficultyDistribution.easy}/${difficultyDistribution.medium}/${difficultyDistribution.hard}
高频章节：${chapterWeights.map((c) => `${c.chapter}:${c.count}`).join("；")}
样本题干节选：
${samplePreview}`;

  try {
    const aiReply = await callAiJson<AiPatternReply>(
      params.aiConfig,
      systemPrompt,
      userPrompt,
      32000,
    );
    const redact = (value: string) => redactCredentialText(value, [params.aiConfig.apiKey]);
    const cleanedInsights = Array.isArray(aiReply.insights)
      ? aiReply.insights.map((s) => redact(String(s).trim())).filter(Boolean).slice(0, 5)
      : [];

    return {
      sourceCount: params.sources.length,
      totalSampleQuestions: allQuestions.length,
      yearsCovered,
      typeCounts,
      recommendedCounts,
      difficultyDistribution,
      chapterWeights,
      styleSummary: redact(aiReply.styleSummary?.trim() || "") || offlineStyleSummary,
      aiInsights: cleanedInsights.length > 0 ? cleanedInsights : offlineInsights,
      recommendedDurationMin,
      analyzedBy: "ai",
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "AI 请求超时";
    return {
      sourceCount: params.sources.length,
      totalSampleQuestions: allQuestions.length,
      yearsCovered,
      typeCounts,
      recommendedCounts,
      difficultyDistribution,
      chapterWeights,
      styleSummary: offlineStyleSummary,
      aiInsights: [
        ...offlineInsights,
        `说明：AI 深度分析调用失败（${reason}），已自动切换为本地规律统计蓝图。`,
      ],
      recommendedDurationMin,
      analyzedBy: "offline",
    };
  }
}

export type DifficultyBias = "balanced" | "easy_first" | "hard_first";

export interface ComposeExtractedPaperResult {
  pack: QuestionBankPack;
  yearDistribution: Array<{ year: string; count: number }>;
  poolByType: Record<QuestionType, TaggedExamQuestion[]>;
  warnings: string[];
}

export function composeExtractedMockPaper(params: {
  title: string;
  subjectCategory: SubjectCategory;
  pool: TaggedExamQuestion[];
  targetCounts: Record<QuestionType, number>;
  difficultyBias: DifficultyBias;
  preferWeakOrUnattempted: boolean;
  questionAttempts: Record<string, QuestionAttempt>;
}): ComposeExtractedPaperResult {
  const warnings: string[] = [];
  const seenStems = new Set<string>();
  const dedupedPool: TaggedExamQuestion[] = [];

  for (const item of params.pool) {
    const norm = item.stem.replace(/\s+/g, "").slice(0, 80).toLowerCase();
    if (!norm || seenStems.has(norm)) continue;
    seenStems.add(norm);
    dedupedPool.push(item);
  }

  const diffRank = (d: QuestionDifficulty): number => {
    if (params.difficultyBias === "easy_first") {
      return d === "easy" ? 0 : d === "medium" ? 1 : 2;
    }
    if (params.difficultyBias === "hard_first") {
      return d === "hard" ? 0 : d === "medium" ? 1 : 2;
    }
    return d === "medium" ? 0 : 1;
  };

  const weakScore = (q: TaggedExamQuestion): number => {
    if (!params.preferWeakOrUnattempted) return Math.random();
    const att = q.sourceBankId ? findAttempt(params.questionAttempts, q.sourceBankId, q.id).item : params.questionAttempts[q.id];
    if (!att || att.attemptCount === 0) return 0; // 未刷优先
    if (!att.isCorrect) return 1; // 错题次优先
    return 2 + Math.random() * 0.3;
  };

  const poolByType: Record<QuestionType, TaggedExamQuestion[]> = {
    single: [],
    multiple: [],
    short: [],
  };
  for (const q of dedupedPool) {
    poolByType[q.type].push(q);
  }

  const picked: BankQuestion[] = [];
  const yearCounter = new Map<string, number>();

  (["single", "multiple", "short"] as const).forEach((qType) => {
    const wanted = Math.max(0, params.targetCounts[qType]);
    const candidates = [...poolByType[qType]];
    if (wanted === 0) return;
    if (candidates.length === 0) {
      warnings.push(
        `所选来源中没有${qType === "single" ? "单选题" : qType === "multiple" ? "多选题" : "简答题"}，已跳过该题型。`,
      );
      return;
    }
    if (candidates.length < wanted) {
      warnings.push(
        `${qType === "single" ? "单选" : qType === "multiple" ? "多选" : "简答"}题池仅有 ${candidates.length} 题，已全部抽入（不足目标 ${wanted} 题）。`,
      );
    }

    // 按年份分桶，轮转均衡抽题
    const buckets = new Map<string, TaggedExamQuestion[]>();
    for (const c of candidates) {
      const y = c.yearLabel || "未标年份";
      const arr = buckets.get(y) ?? [];
      arr.push(c);
      buckets.set(y, arr);
    }
    for (const arr of buckets.values()) {
      arr.sort((a, b) => {
        const ws = weakScore(a) - weakScore(b);
        if (Math.abs(ws) > 0.25) return ws;
        return diffRank(a.difficulty) - diffRank(b.difficulty);
      });
    }

    const bucketKeys = Array.from(buckets.keys()).sort((a, b) => b.localeCompare(a));
    let taken = 0;
    let guard = 0;
    while (taken < wanted && guard < candidates.length * 2 + 10) {
      let progress = false;
      for (const yKey of bucketKeys) {
        if (taken >= wanted) break;
        const arr = buckets.get(yKey);
        if (arr && arr.length > 0) {
          const chosen = arr.shift()!;
          picked.push({
            ...chosen,
            id: generateId("q"),
            sourceRef: chosen.sourceRef || `${yKey} 年真题`,
          });
          yearCounter.set(yKey, (yearCounter.get(yKey) ?? 0) + 1);
          taken += 1;
          progress = true;
        }
      }
      if (!progress) break;
      guard += 1;
    }
  });

  const yearDistribution = Array.from(yearCounter.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([year, count]) => ({ year, count }));

  const today = getTodayStr();
  const pack: QuestionBankPack = {
    id: generateId("bank"),
    title: params.title.trim() || `${params.subjectCategory} · 真题抽题模拟卷`,
    subjectCategory: params.subjectCategory,
    description: `从所选 ${yearDistribution.map((y) => y.year).join(" / ")} 真题来源中均衡抽取 ${picked.length} 题组卷。`,
    origin: "material_generated",
    author: "智能组卷（真题抽题拼卷）",
    version: "1.0.0",
    tags: [
      "智能组卷",
      "真题拼卷",
      params.subjectCategory,
      ...yearDistribution.slice(0, 3).map((y) => y.year),
    ],
    materialSourceNote: `来源年份分布：${yearDistribution
      .map((y) => `${y.year}(${y.count}题)`)
      .join("、")}`,
    createdAt: today,
    updatedAt: today,
    questions: picked,
  };

  return { pack, yearDistribution, poolByType, warnings };
}

interface AiGeneratedPaperPayload {
  questions?: Array<{
    type?: QuestionType;
    chapter?: string;
    stem?: string;
    options?: string[];
    answer?: string;
    analysis?: string;
    difficulty?: QuestionDifficulty;
    tags?: string[];
  }>;
}

export async function generatePatternMockPaper(params: {
  title: string;
  subjectCategory: SubjectCategory;
  blueprint: ExamPatternBlueprint;
  targetCounts: Record<QuestionType, number>;
  focusChapters: string[];
  sampleQuestions: BankQuestion[];
  rawReferenceText: string;
  aiConfig: AiConfig;
  preferAi: boolean;
}): Promise<{
  pack: QuestionBankPack;
  engine: "ai" | "offline";
  warnings: string[];
}> {
  const totalWanted = Math.max(
    1,
    params.targetCounts.single + params.targetCounts.multiple + params.targetCounts.short,
  );
  const effectiveChapters =
    params.focusChapters.length > 0
      ? params.focusChapters
      : params.blueprint.chapterWeights.map((c) => c.chapter);
  const warnings: string[] = [];
  const today = getTodayStr();

  if (params.preferAi && isAiReady(params.aiConfig)) {
    const sampleSnippets = params.sampleQuestions
      .slice(0, 12)
      .map(
        (q, i) =>
          `${i + 1}. [${q.type}/${q.difficulty}]（${q.chapter}）${q.stem.slice(0, 140)}`,
      )
      .join("\n");

    const systemPrompt = `你是考研命题教研组专家。请严格依照给定的《历年命题规律蓝图》与高频考点权重，原创生成一套高度仿真的考研模拟试卷。
必须只输出严格合法的 JSON（不要 markdown 代码块以外的解释）：
{
  "questions": [
    {
      "type": "single | multiple | short",
      "chapter": "所属核心考点章节",
      "stem": "完整准确的仿真题干（不要与原样本逐字重复）",
      "options": ["A. 选项", "B. 选项", "C. 选项", "D. 选项"],
      "answer": "单选填单字母如B；多选填字母组合如ACD；简答填完整采分要点",
      "analysis": "严谨的解析过程与易错选项辨析",
      "difficulty": "easy | medium | hard",
      "tags": ["仿真模考", "考点标签"]
    }
  ]
}
注意：请精准生成 ${params.targetCounts.single} 道 single、${params.targetCounts.multiple} 道 multiple、${params.targetCounts.short} 道 short（共 ${totalWanted} 题）。short 简答题不要填 options。`;

    const userPrompt = `科目：${params.subjectCategory}
命题风格总结：${params.blueprint.styleSummary}
重点考察章节：${effectiveChapters.join("、") || "学科核心综合考点"}
年份规律样本：
${sampleSnippets}
${params.rawReferenceText ? `\n参考原文片段：\n${params.rawReferenceText.slice(0, 2200)}` : ""}`;

    try {
      const payload = await callAiJson<AiGeneratedPaperPayload>(
        params.aiConfig,
        systemPrompt,
        userPrompt,
        55000,
      );
      const redact = (value: string) => redactCredentialText(value, [params.aiConfig.apiKey]);
      const rawList = Array.isArray(payload.questions) ? payload.questions : [];
      const cleaned: BankQuestion[] = rawList
        .filter((q) => q.stem && q.stem.trim().length >= 5 && q.answer && q.answer.trim())
        .map((q) => {
          let qType: QuestionType =
            q.type === "multiple" || q.type === "short" ? q.type : "single";
          const hasOpts = Array.isArray(q.options) && q.options.length >= 2;
          if (qType !== "short" && !hasOpts) qType = "short";
          const ans =
            qType === "short"
              ? redact(q.answer!.trim())
              : q.answer!
                  .toUpperCase()
                  .replace(/[^A-F]/g, "")
                  .split("")
                  .filter((ch, i, a) => a.indexOf(ch) === i)
                  .sort()
                  .join("") || "A";

          return {
            id: generateId("q"),
            type: qType,
            subjectCategory: params.subjectCategory,
            chapter: redact(q.chapter?.trim() || "") || effectiveChapters[0] || "核心重点",
            stem: redact(q.stem!.trim()),
            options:
              qType === "short"
                ? undefined
                : q.options!.map((opt, idx) => {
                    const t = redact(opt.trim());
                    const p = String.fromCharCode(65 + idx);
                    return /^[A-F][\.、\s]/.test(t) ? t : `${p}. ${t}`;
                  }),
            answer: ans,
            analysis: redact(q.analysis?.trim() || "") || "请结合命题规律与核心概念巩固。",
            difficulty:
              q.difficulty === "easy" || q.difficulty === "hard"
                ? q.difficulty
                : "medium",
            tags:
              Array.isArray(q.tags) && q.tags.length > 0
                ? q.tags.slice(0, 3).map(redact)
                : ["AI规律仿真"],
            sourceRef: `AI 按历年规律仿写（${params.aiConfig.providerLabel}）`,
          };
        });

      if (cleaned.length >= Math.max(1, Math.floor(totalWanted * 0.5))) {
        if (cleaned.length < totalWanted) {
          warnings.push(
            `大模型本次实际返回 ${cleaned.length} 题（目标 ${totalWanted} 题），已按规律完整收编入卷。`,
          );
        }
        return {
          pack: {
            id: generateId("bank"),
            title:
              params.title.trim() || `${params.subjectCategory} · AI 规律仿真模拟卷`,
            subjectCategory: params.subjectCategory,
            description: `依据 ${params.blueprint.sourceCount} 份样卷规律蓝图，由 ${params.aiConfig.providerLabel} 原创仿写 ${cleaned.length} 题。`,
            origin: "material_generated",
            author: `${params.aiConfig.providerLabel} · 规律仿真组卷`,
            version: "1.0.0",
            tags: ["智能组卷", "AI规律仿写", params.subjectCategory],
            materialSourceNote: `规律蓝图：${params.blueprint.styleSummary.slice(0, 70)}`,
            createdAt: today,
            updatedAt: today,
            questions: cleaned,
          },
          engine: "ai",
          warnings,
        };
      }
      warnings.push("AI 返回有效题量过少，已自动降级为本地规律仿写引擎补全试卷。");
    } catch (err) {
      warnings.push(
        `AI 仿写调用失败（${err instanceof Error ? err.message : "网络或格式异常"}），已自动切换为本地规律组卷兜底。`,
      );
    }
  }

  // 离线规律生成（按选中重点章节与目标题型配比生成）
  const activeTypes: QuestionType[] = (["single", "multiple", "short"] as const).filter(
    (t) => params.targetCounts[t] > 0,
  );
  const offlineTypes = activeTypes.length > 0 ? activeTypes : (["single", "short"] as QuestionType[]);
  const referenceSnippet =
    params.rawReferenceText.trim() ||
    params.sampleQuestions
      .slice(0, 12)
      .map((q) => `${q.chapter}：${q.stem}\n解析参考：${q.analysis}`)
      .join("\n\n");

  const offlineRes = await generateBankFromMaterial({
    title:
      params.title.trim() || `${params.subjectCategory} · 规律仿真模拟卷`,
    subjectCategory: params.subjectCategory,
    sourceSummary: `命题规律仿写（覆盖 ${params.blueprint.yearsCovered.join("/") || "选定题库"}）`,
    selectedChapters: effectiveChapters,
    referenceText: referenceSnippet,
    referenceImages: [],
    questionCount: totalWanted,
    types: offlineTypes,
    difficulty: "medium",
    aiConfig: params.aiConfig,
    preferAi: false,
    extractMode: "auto",
  });

  const packedQuestions: BankQuestion[] = offlineRes.pack.questions.map((q) => ({
    ...q,
    sourceRef: "命题规律离线仿真",
  }));

  return {
    pack: {
      ...offlineRes.pack,
      title:
        params.title.trim() || `${params.subjectCategory} · 规律仿真模拟卷`,
      description: `依据所选样卷的高频考点（${effectiveChapters.slice(0, 3).join("、") || "综合"}）离线规律仿真生成 ${packedQuestions.length} 题。`,
      tags: ["智能组卷", "规律仿写", params.subjectCategory],
      questions: packedQuestions,
    },
    engine: "offline",
    warnings: [...warnings, ...offlineRes.warnings],
  };
}
