import { redactCredentialText } from "./errorMessage";
import { parseHttpJson, requestHttpText } from "./runtimeHttp";
import { matchKnowledgePool } from "../db/offlineKnowledgePool";
import { generateId } from "../db/storage";
import { getTodayStr } from "../db/studySeed";
import type {
  BankQuestion,
  QuestionBankExportSchema,
  QuestionBankPack,
  QuestionDifficulty,
  QuestionType,
  RemoteBankManifest,
  RemoteBankManifestEntry,
} from "../types/questionBank";
import type { AiConfig, SubjectCategory } from "../types/study";
import { callAiMultimodalJson } from "./aiClient";
import { isAiReady } from "./aiConfig";
import { extractChoiceLetters } from "./questionPractice";
import type { ExtractedPdfQuestionSlice } from "./materialExtractor";

export interface GenerateMaterialBankParams {
  title: string;
  subjectCategory: SubjectCategory;
  sourceSummary: string;
  selectedChapters: string[];
  referenceText: string;
  referenceImages: string[];
  questionCount: number;
  types: QuestionType[];
  difficulty: QuestionDifficulty;
  aiConfig: AiConfig;
  preferAi: boolean;
  extractMode?: "auto" | "parse_existing_questions";
  pdfQuestionSlices?: ExtractedPdfQuestionSlice[];
}

export interface GenerateMaterialBankResult {
  pack: QuestionBankPack;
  engine: "offline" | "ai";
  statsSummary: string;
  warnings: string[];
}

function cleanInlineChoiceText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function extractBatchAnswersFromText(rawText: string): {
  bodyText: string;
  choiceAnswers: Map<number, string>;
  textAnswers: Map<number, string>;
} {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  let bodyText = normalized;
  let answerSection = "";
  const answerHeaderMatch = normalized.match(
    /\n\s*(?:【?(?:参考)?答案(?:与解析|及解析)?】?|【?标准答案】?|答案速览|Answers?)[:：\s]*\n?([\s\S]+)$/i,
  );
  if (
    answerHeaderMatch &&
    answerHeaderMatch.index !== undefined &&
    answerHeaderMatch.index > 30 &&
    !/\n\s*[A-D][.、．\s]/i.test(answerHeaderMatch[1])
  ) {
    bodyText = normalized.slice(0, answerHeaderMatch.index).trim();
    answerSection = answerHeaderMatch[1].trim();
  }

  const choiceAnswers = new Map<number, string>();
  const textAnswers = new Map<number, string>();
  if (answerSection) {
    // 识别如 "1. C" "1. ABD" "(2) B"
    const pairRegex =
      /(?:^|[\s，,;；])(?:第\s*)?(\d{1,3})\s*(?:[\.\、\)\）题:：]+)\s*([A-F]{1,6})(?=$|[\s，,;；])/gi;
    let m: RegExpExecArray | null;
    while ((m = pairRegex.exec(answerSection)) !== null) {
      const num = Number(m[1]);
      const ans = m[2].toUpperCase().split("").sort().join("");
      if (num > 0 && ans) choiceAnswers.set(num, ans);
    }

    // 识别逐行文本答案（含填空/计算题答案，如 "1. e^{-2}" 或 "(1) 2/3"）
    const lineAnsRegex =
      /(?:^|\n)\s*(?:第\s*)?(\d{1,3})\s*(?:[\.\、\)\）题:：]+)\s*([^\n]+)/g;
    let lm: RegExpExecArray | null;
    while ((lm = lineAnsRegex.exec(answerSection)) !== null) {
      const num = Number(lm[1]);
      const val = lm[2].trim();
      if (num > 0 && val) textAnswers.set(num, val);
    }
  }
  return { bodyText, choiceAnswers, textAnswers };
}

function parseQuestionBlockDetail(block: string): {
  stem: string;
  options: string[];
  hasBrokenOption: boolean;
  inlineAnswer: string;
  inlineAnalysis: string;
} {
  let mainPart = block;
  let inlineAnswer = "";
  let inlineAnalysis = "";

  const inlineAnsMatch = block.match(
    /(?:^|\n|\s)(?:【?(?:参考)?答案】?|正确答案)\s*[:：]?\s*([A-F]{1,6})\b/i,
  );
  if (inlineAnsMatch && inlineAnsMatch.index !== undefined) {
    inlineAnswer = inlineAnsMatch[1].toUpperCase().split("").sort().join("");
  }

  const inlineExpMatch = block.match(
    /(?:^|\n)(?:【?(?:答案)?解析】?|解析|思路)\s*[:：]\s*([\s\S]+)$/,
  );
  if (inlineExpMatch) {
    inlineAnalysis = inlineExpMatch[1].trim();
  }

  const cutIndexes = [inlineAnsMatch?.index, inlineExpMatch?.index].filter(
    (v): v is number => typeof v === "number" && v > 0,
  );
  if (cutIndexes.length > 0) {
    mainPart = block.slice(0, Math.min(...cutIndexes)).trim();
  }

  const expanded = mainPart.replace(/[ \t]+([A-D])[ \t]*[\.、．\)）]/g, "\n$1.");
  const firstOptMatch = expanded.match(/(?:^|\n)[ \t]*A[ \t]*[\.、．\)）]/);
  if (!firstOptMatch || firstOptMatch.index === undefined) {
    return {
      stem: cleanInlineChoiceText(mainPart),
      options: [],
      hasBrokenOption: false,
      inlineAnswer,
      inlineAnalysis,
    };
  }

  const stem = cleanInlineChoiceText(expanded.slice(0, firstOptMatch.index));
  const optBlock = expanded.slice(firstOptMatch.index).trim();
  const optMatches = Array.from(
    optBlock.matchAll(/(?:^|\n)[ \t]*([A-F])[ \t]*[\.、．\)）][ \t]*([^\n]*)/g),
  );

  let hasBrokenOption = false;
  const options = optMatches.map((m) => {
    const letter = m[1].toUpperCase();
    const rawBody = cleanInlineChoiceText(m[2]).replace(/^[,，;；、]+/, "").trim();
    if (!rawBody || rawBody.length <= 1) {
      hasBrokenOption = true;
      return `${letter}. （公式详见上方原题图）`;
    }
    return `${letter}. ${rawBody}`;
  });

  return {
    stem,
    options,
    hasBrokenOption,
    inlineAnswer,
    inlineAnalysis,
  };
}

/**
 * 基于 PDF 按题号坐标裁剪的高清原题切片构建题库（完整保留数学公式与图表）
 */
function buildQuestionsFromPdfSlices(
  slices: ExtractedPdfQuestionSlice[],
  fullText: string,
  subjectCategory: SubjectCategory,
  sourceRef = "PDF 自动切分原题",
): { questions: BankQuestion[]; missingAnswerCount: number; formulaImageCount: number } {
  const { choiceAnswers, textAnswers } = extractBatchAnswersFromText(fullText);
  const questions: BankQuestion[] = [];
  let missingAnswerCount = 0;
  let formulaImageCount = 0;

  for (const slice of slices) {
    const detail = parseQuestionBlockDetail(slice.rawBlockText);
    const hasChoices = detail.options.length >= 2;
    if (slice.imageDataUrl) formulaImageCount += 1;

    if (hasChoices) {
      const finalAns =
        detail.inlineAnswer || choiceAnswers.get(slice.questionNumber) || "";
      const hasRealAns = finalAns.length > 0;
      if (!hasRealAns) missingAnswerCount += 1;
      const qType: QuestionType = finalAns.length > 1 ? "multiple" : "single";

      questions.push({
        id: generateId("q"),
        type: qType,
        subjectCategory,
        chapter: `第 ${slice.pageNumber} 页 · 第 ${slice.questionNumber} 题`,
        stem: detail.stem || `第 ${slice.questionNumber} 题（见下方原题高清图）`,
        options: detail.options,
        answer: hasRealAns ? finalAns : "A",
        analysis: detail.inlineAnalysis
          ? detail.inlineAnalysis
          : hasRealAns
            ? `已自动提取第 ${slice.pageNumber} 页第 ${slice.questionNumber} 题原图与答案，完整保留原卷公式。`
            : `已保留第 ${slice.questionNumber} 题高清原图（未检测到文末答案，暂标记为 A，请对照参考答案核对）。`,
        difficulty: "medium",
        tags: slice.hasFormulaLoss ? ["PDF高清原图", "含公式"] : ["PDF高清原图"],
        sourceRef,
        imageDataUrl: slice.imageDataUrl,
        preferImageDisplay: true,
      });
    } else {
      const batchTextAns = textAnswers.get(slice.questionNumber) || "";
      const finalAns =
        detail.inlineAnswer ||
        batchTextAns ||
        "暂未在所选页码范围内匹配到参考答案，请翻阅原资料答案区自评。";
      if (!detail.inlineAnswer && !batchTextAns) missingAnswerCount += 1;

      questions.push({
        id: generateId("q"),
        type: "short",
        subjectCategory,
        chapter: `第 ${slice.pageNumber} 页 · 第 ${slice.questionNumber} 题`,
        stem: detail.stem || `第 ${slice.questionNumber} 题（填空 / 解答题，见原题高清图）`,
        answer: finalAns,
        analysis:
          detail.inlineAnalysis ||
          "非选择题（填空/计算/证明）已自动切分为高清原题图，作答后可点击自评并一键加入错题本。",
        difficulty: "medium",
        tags: slice.hasFormulaLoss
          ? ["填空/解答", "PDF高清原图", "含公式"]
          : ["填空/解答", "PDF高清原图"],
        sourceRef,
        imageDataUrl: slice.imageDataUrl,
        preferImageDisplay: true,
      });
    }
  }

  return { questions, missingAnswerCount, formulaImageCount };
}

/**
 * 引擎 1：离线习题/试卷自动切题解析器
 * 识别题号（1. / 1、 / (1) / 第1题）+ A./B./C./D. 选项 + 题内或文末集中答案区
 */
export function parseExistingQuestionsFromText(
  rawText: string,
  subjectCategory: SubjectCategory,
  sourceRef = "习题文本自动切分",
): { questions: BankQuestion[]; missingAnswerCount: number } {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return { questions: [], missingAnswerCount: 0 };

  const { bodyText, choiceAnswers } = extractBatchAnswersFromText(normalized);

  const qStartRegex =
    /(?:^|\n)\s*(?:第\s*(\d{1,3})\s*题[：:\.\s]*|[（(](\d{1,3})[）)]\s*|(\d{1,3})\s*[\.、．]\s*)/g;
  const starts: Array<{ num: number; idx: number; contentStart: number }> = [];
  let sm: RegExpExecArray | null;
  while ((sm = qStartRegex.exec(bodyText)) !== null) {
    const num = Number(sm[1] || sm[2] || sm[3]);
    if (num > 0 && num <= 300) {
      starts.push({
        num,
        idx: sm.index,
        contentStart: sm.index + sm[0].length,
      });
    }
  }

  if (starts.length === 0) {
    return { questions: [], missingAnswerCount: 0 };
  }

  const parsed: BankQuestion[] = [];
  let missingAnswerCount = 0;

  for (let i = 0; i < starts.length; i++) {
    const curr = starts[i];
    const nextIdx = i + 1 < starts.length ? starts[i + 1].idx : bodyText.length;
    const block = bodyText.slice(curr.contentStart, nextIdx).trim();
    if (!block) continue;

    const detail = parseQuestionBlockDetail(block);
    if (detail.stem.length < 4 || detail.options.length < 2) continue;

    const finalAns = detail.inlineAnswer || choiceAnswers.get(curr.num) || "";
    const hasRealAns = finalAns.length > 0;
    if (!hasRealAns) missingAnswerCount += 1;

    const qType: QuestionType = finalAns.length > 1 ? "multiple" : "single";

    parsed.push({
      id: generateId("q"),
      type: qType,
      subjectCategory,
      chapter: `自动切分原题 · 第 ${curr.num} 题`,
      stem: detail.stem,
      options: detail.options,
      answer: hasRealAns ? finalAns : "A",
      analysis: detail.inlineAnalysis
        ? detail.inlineAnalysis
        : hasRealAns
          ? `由本地切题引擎自动提取原题与答案（第 ${curr.num} 题），建议结合错因复盘。`
          : `原文本中未检测到第 ${curr.num} 题答案（暂标记为 A），请在「答案：X」中补充或对照资料核对。`,
      difficulty: "medium",
      tags: ["原题自动切分"],
      sourceRef,
    });
  }

  return { questions: parsed, missingAnswerCount };
}

/**
 * 引擎 2：教材 / 讲义 / 笔记正文 NLP 智能抽题
 * 自动识别“定义概念句”“列举要素句”“条件/对比/复杂度句”，交叉构造真实题元
 */
function extractQuestionsFromProseText(
  rawText: string,
  selectedChapters: string[],
  subjectCategory: SubjectCategory,
  allowedTypes: QuestionType[],
  difficulty: QuestionDifficulty,
  limit: number,
  sourceRef: string,
): BankQuestion[] {
  const cleanedLines = rawText
    .replace(/\r\n/g, "\n")
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(
      (l) =>
        l.length >= 10 &&
        !/^---\s*第\s*\d+\s*页\s*---$/.test(l) &&
        !/^\d{1,4}$/.test(l),
    );

  if (cleanedLines.length === 0 || limit <= 0) return [];

  const sentences = cleanedLines
    .join("\n")
    .split(/[。！？；\n]+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= 12 && s.length <= 180);

  interface ExtractedConcept {
    term: string;
    def: string;
    full: string;
  }

  const concepts: ExtractedConcept[] = [];
  const listFacts: Array<{ topic: string; items: string[]; full: string }> = [];
  const keyRules: Array<{ focus: string; full: string }> = [];

  for (const s of sentences) {
    // 1. 定义/概念句
    const defMatch =
      s.match(/^(?:所谓)?([\u4e00-\u9fa5A-Za-z0-9\(\)（）\-]{2,22}?)(?:是指|指的是|定义为|的本质是|就是指|通常指|称为)\s*(.{8,110})$/) ||
      s.match(/^([\u4e00-\u9fa5A-Za-z0-9\-]{2,20})\s*[：:]\s*(.{10,100})$/);
    if (defMatch) {
      const term = defMatch[1].replace(/^(?:所谓|其中|这里)/, "").trim();
      const def = defMatch[2].trim();
      if (term.length >= 2 && term.length <= 22 && def.length >= 8 && !/^\d+$/.test(term)) {
        concepts.push({ term, def, full: s });
      }
    }

    // 2. 列举/要素/条件句
    const listMatch = s.match(
      /^(.{2,26}?)(?:主要包括|包括|由|分为|特点有|特征有|必要条件包括|基本要素包括|核心步骤为|组成包括)\s*[:：]?\s*(.{6,120})$/,
    );
    if (listMatch) {
      const topic = listMatch[1].trim();
      const items = listMatch[2]
        .replace(/等[。]?$/, "")
        .split(/[、，,和及与]+/)
        .map((x) => x.trim())
        .filter((x) => x.length >= 2 && x.length <= 30);
      if (items.length >= 2 && items.length <= 6) {
        listFacts.push({ topic, items, full: s });
      }
    }

    // 3. 条件 / 对比 / 复杂度 / 充要性句
    if (
      /(?:时间复杂度|空间复杂度|充要条件|必要条件|区别在于|取决于|前提是|当且仅当|唯一特性|核心原理)/.test(
        s,
      )
    ) {
      keyRules.push({
        focus: s.slice(0, 18),
        full: s,
      });
    }
  }

  const results: BankQuestion[] = [];
  const usedStems = new Set<string>();
  const allowSingle = allowedTypes.includes("single");
  const allowMultiple = allowedTypes.includes("multiple");
  const allowShort = allowedTypes.includes("short");
  const defaultChapter = selectedChapters[0] || `${subjectCategory} 资料正文抽取`;

  // 生成概念单选题（需要至少 3 个同资料真实概念相互作干扰项，保证选项真实有区分度）
  if (allowSingle && concepts.length >= 3) {
    for (let i = 0; i < concepts.length && results.length < limit; i++) {
      const target = concepts[i];
      const distractors = concepts
        .filter((_, idx) => idx !== i)
        .map((c) => c.def)
        .filter((d) => d !== target.def)
        .slice(0, 3);
      if (distractors.length < 3) continue;

      const insertPos = i % 4;
      const rawOpts = [...distractors];
      rawOpts.splice(insertPos, 0, target.def);
      const letter = String.fromCharCode(65 + insertPos);
      const stem = `根据资料正文表述，下列关于「${target.term}」的核心界定正确的是：`;
      if (usedStems.has(stem)) continue;
      usedStems.add(stem);

      results.push({
        id: generateId("q"),
        type: "single",
        subjectCategory,
        chapter: defaultChapter,
        stem,
        options: rawOpts.map((text, idx) => `${String.fromCharCode(65 + idx)}. ${text}`),
        answer: letter,
        analysis: `【资料原文依据】${target.full}`,
        difficulty,
        tags: [target.term.slice(0, 12), "正文定义抽题"],
        sourceRef,
      });
    }
  }

  // 生成列举要点多选题（当材料中存在其他概念项可做干扰时生成多选题，否则生成精准简答题）
  for (let i = 0; i < listFacts.length && results.length < limit; i++) {
    const fact = listFacts[i];
    const extraDistractor =
      concepts.find((c) => !fact.full.includes(c.term))?.term ||
      listFacts.find((_, idx) => idx !== i)?.items[0];

    if (allowMultiple && fact.items.length >= 2 && fact.items.length <= 3 && extraDistractor && !fact.items.includes(extraDistractor)) {
      const allOpts = [...fact.items, extraDistractor];
      const letters = fact.items
        .map((_, idx) => String.fromCharCode(65 + idx))
        .join("");
      const stem = `依据个人资料内容，「${fact.topic}」所涵盖的要点或组成包括：`;
      if (!usedStems.has(stem)) {
        usedStems.add(stem);
        results.push({
          id: generateId("q"),
          type: "multiple",
          subjectCategory,
          chapter: defaultChapter,
          stem,
          options: allOpts.map((t, idx) => `${String.fromCharCode(65 + idx)}. ${t}`),
          answer: letters,
          analysis: `【资料原文依据】${fact.full}（注意区分无关干扰项「${extraDistractor}」）。`,
          difficulty,
          tags: [fact.topic.slice(0, 12), "正文要素抽题"],
          sourceRef,
        });
        continue;
      }
    }

    if (allowShort) {
      const stem = `【正文要点默写】根据资料内容，请完整写出「${fact.topic}」所包含的核心要素（共 ${fact.items.length} 点）：`;
      if (!usedStems.has(stem)) {
        usedStems.add(stem);
        results.push({
          id: generateId("q"),
          type: "short",
          subjectCategory,
          chapter: defaultChapter,
          stem,
          answer: fact.items.map((it, idx) => `${idx + 1}. ${it}`).join("\n"),
          analysis: `【资料原文完整表述】${fact.full}`,
          difficulty,
          tags: [fact.topic.slice(0, 12), "正文要素默写"],
          sourceRef,
        });
      }
    }
  }

  // 若仍有剩余名额，用定义句或关键特征句补齐精准简答回忆题（绝不用空洞废话）
  if (allowShort || results.length < Math.min(limit, 4)) {
    for (const c of concepts) {
      if (results.length >= limit) break;
      const stem = `【核心概念辨析】结合个人参考资料，准确阐述「${c.term}」的定义或本质含义：`;
      if (usedStems.has(stem)) continue;
      usedStems.add(stem);
      results.push({
        id: generateId("q"),
        type: "short",
        subjectCategory,
        chapter: defaultChapter,
        stem,
        answer: `${c.term}：${c.def}`,
        analysis: `【资料原文定位】${c.full}`,
        difficulty,
        tags: [c.term.slice(0, 12), "正文概念抽题"],
        sourceRef,
      });
    }

    for (const rule of keyRules) {
      if (results.length >= limit) break;
      const stem = `【重点结论检验】请回忆并阐述资料中关于“${rule.focus}……”的准确条件或结论：`;
      if (usedStems.has(stem)) continue;
      usedStems.add(stem);
      results.push({
        id: generateId("q"),
        type: "short",
        subjectCategory,
        chapter: defaultChapter,
        stem,
        answer: rule.full,
        analysis: `【资料原文依据】${rule.full}`,
        difficulty,
        tags: ["正文关键结论"],
        sourceRef,
      });
    }
  }

  return results.slice(0, limit);
}

function buildOfflinePackFromOutline(params: GenerateMaterialBankParams): {
  pack: QuestionBankPack;
  statsSummary: string;
  warnings: string[];
} {
  const today = getTodayStr();
  const warnings: string[] = [];
  const chapters =
    params.selectedChapters.length > 0
      ? params.selectedChapters
      : params.referenceText
          .split(/\n+/)
          .map((l) => l.trim())
          .filter((l) => l.length >= 2 && l.length <= 60)
          .slice(0, 12);

  const effectiveChapters =
    chapters.length > 0 ? chapters : [`${params.subjectCategory} 个人资料专题`];
  const allowedTypes: QuestionType[] =
    params.types.length > 0 ? params.types : ["single", "multiple", "short"];
  const targetCount = Math.max(3, Math.min(25, params.questionCount));
  const sourceLabel = params.sourceSummary || "个人资料";

  // 0. 若已有 PDF 坐标裁剪出的高清原题切片，优先构建带完整公式原图的交互题库
  if (
    params.extractMode === "parse_existing_questions" &&
    params.pdfQuestionSlices &&
    params.pdfQuestionSlices.length > 0
  ) {
    const slicedResult = buildQuestionsFromPdfSlices(
      params.pdfQuestionSlices,
      params.referenceText,
      params.subjectCategory,
      sourceLabel,
    );
    if (slicedResult.questions.length > 0) {
      if (slicedResult.missingAnswerCount > 0) {
        warnings.push(
          `有 ${slicedResult.missingAnswerCount} 道原题未在所选页码中识别到参考答案，刷题时已完整呈现高清原图，可在下方对照资料核对。`,
        );
      }
      const outQuestions = slicedResult.questions;
      const statsSummary = `自动切分提取 ${outQuestions.length} 道原题（含 ${slicedResult.formulaImageCount} 张高清公式原图）`;
      return {
        pack: {
          id: generateId("bank"),
          title: params.title.trim() || `${params.subjectCategory} PDF 原图切分题库`,
          subjectCategory: params.subjectCategory,
          description: `从「${sourceLabel}」中按题号裁剪生成 ${outQuestions.length} 道原题（完整保留公式与图表）。`,
          origin: "material_generated",
          author: "离线 PDF 坐标切题引擎",
          version: "1.0.0",
          tags: ["PDF原图切题", params.subjectCategory, "个人资料"],
          materialSourceNote: sourceLabel,
          createdAt: today,
          updatedAt: today,
          questions: outQuestions,
        },
        statsSummary,
        warnings,
      };
    }
  }

  // 1. 优先尝试从纯文本切分现成习题（用户明确选切题模式，或文本自然含 >= 3 道带选项原题）
  const parsedExisting = parseExistingQuestionsFromText(
    params.referenceText,
    params.subjectCategory,
    sourceLabel,
  );

  if (
    params.extractMode === "parse_existing_questions" ||
    parsedExisting.questions.length >= 3
  ) {
    if (parsedExisting.questions.length > 0) {
      if (parsedExisting.missingAnswerCount > 0) {
        warnings.push(
          `有 ${parsedExisting.missingAnswerCount} 道切分题目未在文本中检测到参考答案，已暂标为 A，可在解析区对照资料核对。`,
        );
      }
      const sliced = parsedExisting.questions.slice(0, Math.max(targetCount, parsedExisting.questions.length));
      return {
        pack: {
          id: generateId("bank"),
          title: params.title.trim() || `${params.subjectCategory} 自动切分题库`,
          subjectCategory: params.subjectCategory,
          description: `从「${sourceLabel}」中离线自动切分出 ${sliced.length} 道原题。`,
          origin: "material_generated",
          author: "离线自动切题引擎",
          version: "1.0.0",
          tags: ["自动切题", params.subjectCategory, "个人资料"],
          materialSourceNote: sourceLabel,
          createdAt: today,
          updatedAt: today,
          questions: sliced,
        },
        statsSummary: `自动切分提取 ${sliced.length} 道现成原题`,
        warnings,
      };
    } else if (params.extractMode === "parse_existing_questions") {
      warnings.push(
        "未能识别出标准的「题号 + A/B/C/D 选项」习题格式，已自动转为正文与考点库智能出题。",
      );
    }
  }

  // 2. 正文 NLP 智能抽题 + 100+ 考研考点题元库精准匹配
  const proseQuestions =
    params.referenceText.trim().length >= 50
      ? extractQuestionsFromProseText(
          params.referenceText,
          effectiveChapters,
          params.subjectCategory,
          allowedTypes,
          params.difficulty,
          Math.ceil(targetCount * 0.65),
          sourceLabel,
        )
      : [];

  const usedStems = new Set(proseQuestions.map((q) => q.stem.trim()));
  const poolNeed = targetCount - proseQuestions.length;
  const poolQuestions = matchKnowledgePool({
    chapters: effectiveChapters,
    referenceText: params.referenceText,
    subjectCategory: params.subjectCategory,
    allowedTypes,
    limit: poolNeed,
    excludeStems: usedStems,
  });

  const combined: BankQuestion[] = [...proseQuestions, ...poolQuestions];

  // 3. 若极冷门方向且未提供有效正文导致数量仍不足，才以简洁的“费曼原书定位回忆卡”补齐并明确提醒
  let recallCount = 0;
  if (combined.length < targetCount) {
    warnings.push(
      `当前资料章节超出内置考点库范围或未提取到足够正文，已用 ${
        targetCount - combined.length
      } 张「原书闭卷回忆卡」补齐；建议提取对应章节 2~5 页正文，或启用本机 Ollama / 云端 AI 获得逐句命题。`,
    );
    let idx = 0;
    while (combined.length < targetCount) {
      const ch = effectiveChapters[idx % effectiveChapters.length]
        .replace(/^\d+[\.\s、]*/, "")
        .trim();
      combined.push({
        id: generateId("q"),
        type: "short",
        subjectCategory: params.subjectCategory,
        chapter: ch,
        stem: `【原书闭卷回忆 · ${ch}】请合上参考资料「${sourceLabel}」，独立默写「${ch}」的核心定义、重要公式/法条及 1 类典型易错边界：`,
        answer: `自检方向（请翻开资料「${ch}」核对）：\n1. 核心概念与成立前提条件；\n2. 关键公式/结论的适用范围；\n3. 该章最常考的 1 个干扰陷阱。`,
        analysis: `提示：本张卡片用于定位章节盲区。若补充本章节的正文内容或开启本机 Ollama，将为你直接生成具体客观选择题。`,
        difficulty: params.difficulty,
        tags: [ch.slice(0, 12), "费曼回忆卡"],
        sourceRef: sourceLabel,
      });
      recallCount += 1;
      idx += 1;
    }
  }

  const summaryParts: string[] = [];
  if (proseQuestions.length > 0) summaryParts.push(`正文抽取 ${proseQuestions.length} 题`);
  if (poolQuestions.length > 0) summaryParts.push(`考点库精准匹配 ${poolQuestions.length} 题`);
  if (recallCount > 0) summaryParts.push(`回忆卡补齐 ${recallCount} 题`);
  const statsSummary = summaryParts.join(" + ") || `共生成 ${combined.length} 题`;

  return {
    pack: {
      id: generateId("bank"),
      title: params.title.trim() || `${params.subjectCategory} 个人资料专属题库`,
      subjectCategory: params.subjectCategory,
      description: `基于个人资料「${sourceLabel}」离线智能生成（${statsSummary}）。`,
      origin: "material_generated",
      author: "个人资料生成（离线智能引擎）",
      version: "1.0.0",
      tags: ["个人资料", params.subjectCategory, "离线智能"],
      materialSourceNote: `${sourceLabel} · ${effectiveChapters.slice(0, 4).join(" / ")}`,
      createdAt: today,
      updatedAt: today,
      questions: combined,
    },
    statsSummary,
    warnings,
  };
}

interface AiBankQuestionPayload {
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

export async function generateBankFromMaterial(
  params: GenerateMaterialBankParams,
  signal?: AbortSignal,
): Promise<GenerateMaterialBankResult> {
  signal?.throwIfAborted();
  if (!params.preferAi || !isAiReady(params.aiConfig)) {
    const offline = buildOfflinePackFromOutline(params);
    return {
      pack: offline.pack,
      engine: "offline",
      statsSummary: offline.statsSummary,
      warnings: offline.warnings,
    };
  }

  const today = getTodayStr();
  const allowedTypes: QuestionType[] =
    params.types.length > 0 ? params.types : ["single", "multiple", "short"];
  const typeDesc = allowedTypes
    .map((t) => (t === "single" ? "单选题(single)" : t === "multiple" ? "多选题(multiple)" : "简答填空题(short)"))
    .join("、");

  const chapterText =
    params.selectedChapters.length > 0
      ? params.selectedChapters.map((c, idx) => `${idx + 1}. ${c}`).join("\n")
      : "未指定细分子章节，请参考以下资料文本或图片主题出题。";

  const slicedText = params.referenceText.trim().slice(0, 6500);

  const systemPrompt =
    "你是资深中国考研命题教研助手。请严格依据用户提供的个人参考资料目录、文本片段或资料图片所涵盖的知识点框架，原创设计高质量的自测练习题和举一反三变式题。请严格遵守版权规范：不要逐字照搬出版物原题，而是围绕同考点重新编题。只输出合法 JSON 对象。";

  const userPrompt = `请为考研科目「${params.subjectCategory}」生成一套个人专属自测题库（题库名：${params.title}）：
【出题约束】
- 总题量：${params.questionCount} 题
- 允许题型：${typeDesc}
- 目标难度：${params.difficulty === "easy" ? "基础概念巩固" : params.difficulty === "hard" ? "高阶综合拔高" : "考研真题中等难度"}
- 参考资料说明：${params.sourceSummary || "用户个人考研参考资料"}
${params.referenceImages.length > 0 ? `- 附带了 ${params.referenceImages.length} 张资料图片，请结合图片中的核心概念、公式或图表考点原创变式出题。` : ""}

【勾选的资料目录章节】
${chapterText}

【提取的参考文本片段】
${slicedText || "（本次主要以目录章节或资料图片作为出题依据）"}

请严格输出以下 JSON 结构：
{
  "questions": [
    {
      "type": "single | multiple | short",
      "chapter": "对应资料章节名",
      "stem": "清晰完整的题干（含具体考点内容，不得泛泛而谈）",
      "options": ["A. 选项内容", "B. 选项内容", "C. 选项内容", "D. 选项内容"],
      "answer": "单选填单个大写字母如 B；多选填字母组合如 ABD；简答填完整核心要点",
      "analysis": "清晰的解题思路、选项排错或考点解析",
      "difficulty": "easy | medium | hard",
      "tags": ["考点标签1", "考点标签2"]
    }
  ]
}
注意：short 简答题无需 options 字段（或传空数组）；single/multiple 必须提供 4 个以 A./B./C./D. 开头的选项。`;

  try {
    const parsed = await callAiMultimodalJson<AiBankQuestionPayload>(
      params.aiConfig,
      systemPrompt,
      userPrompt,
      params.referenceImages,
      45000,
      signal,
    );

    const redact = (value: string) => redactCredentialText(value, [params.aiConfig.apiKey]);
    const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
    const cleaned: BankQuestion[] = rawQuestions
      .filter((q) => q.stem && q.stem.trim().length >= 6 && q.answer && q.answer.trim().length > 0)
      .map((q) => {
        let qType: QuestionType =
          q.type === "multiple" || q.type === "short" ? q.type : "single";
        const hasValidOptions = Array.isArray(q.options) && q.options.length >= 2;
        if (qType !== "short" && !hasValidOptions) {
          qType = "short";
        }
        const normalizedAnswer =
          qType === "short"
            ? redact(q.answer!.trim())
            : q.answer!
                .toUpperCase()
                .replace(/[^A-F]/g, "")
                .split("")
                .filter((ch, i, arr) => arr.indexOf(ch) === i)
                .sort()
                .join("") || "A";

        return {
          id: generateId("q"),
          type: qType,
          subjectCategory: params.subjectCategory,
          chapter: redact(q.chapter?.trim() || "") || params.selectedChapters[0] || "重点专题",
          stem: redact(q.stem!.trim()),
          options:
            qType === "short"
              ? undefined
              : q.options!.map((opt, idx) => {
                  const trimmed = redact(opt.trim());
                  const prefix = String.fromCharCode(65 + idx);
                  return /^[A-F][\.、\s]/.test(trimmed) ? trimmed : `${prefix}. ${trimmed}`;
                }),
          answer: normalizedAnswer,
          analysis: redact(q.analysis?.trim() || "") || "请结合教材对应章节复盘核心知识点。",
          difficulty:
            q.difficulty === "easy" || q.difficulty === "hard" ? q.difficulty : params.difficulty,
          tags: Array.isArray(q.tags) && q.tags.length > 0 ? q.tags.slice(0, 3).map(redact) : ["AI原创题"],
          sourceRef: params.sourceSummary || "个人资料",
        };
      });

    if (cleaned.length === 0) {
      throw new Error("大模型未返回格式有效的题目");
    }

    return {
      pack: {
        id: generateId("bank"),
        title: params.title.trim() || `${params.subjectCategory} 个人资料 AI 题库`,
        subjectCategory: params.subjectCategory,
        description: `基于个人资料「${params.sourceSummary || "参考文本/目录"}」，由 ${params.aiConfig.providerLabel} 原创生成 ${cleaned.length} 题。`,
        origin: "material_generated",
        author: `${params.aiConfig.providerLabel} · 个人资料生成`,
        version: "1.0.0",
        tags: ["个人资料", params.subjectCategory, "AI出题"],
        materialSourceNote: params.sourceSummary,
        createdAt: today,
        updatedAt: today,
        questions: cleaned,
      },
      engine: "ai",
      statsSummary: `${params.aiConfig.providerLabel} 生成 ${cleaned.length} 道原创题`,
      warnings: [],
    };
  } catch (err) {
    signal?.throwIfAborted();
    const offline = buildOfflinePackFromOutline(params);
    return {
      pack: offline.pack,
      engine: "offline",
      statsSummary: offline.statsSummary,
      warnings: [
        `AI 出题调用失败（${err instanceof Error ? err.message : "网络或模型异常"}），已自动降级为离线智能引擎（${offline.statsSummary}）。`,
        ...offline.warnings,
      ],
    };
  }
}

export function serializeBankPack(pack: QuestionBankPack): string {
  const payload: QuestionBankExportSchema = {
    schema: "gradpath-bank-v1",
    exportedAt: new Date().toISOString(),
    pack,
  };
  return JSON.stringify(payload, null, 2);
}

function sanitizePack(
  raw: Partial<QuestionBankPack>,
  fallbackOrigin: QuestionBankPack["origin"] = "imported",
  remoteId?: string,
): QuestionBankPack | null {
  if (!raw || !Array.isArray(raw.questions) || raw.questions.length === 0) {
    return null;
  }
  const today = getTodayStr();
  const validQuestions: BankQuestion[] = raw.questions
    .filter((q) => q && typeof q.stem === "string" && q.stem.trim().length > 0 && typeof q.answer === "string")
    .map((q) => {
      const rawType = typeof q.type === "string" ? q.type.trim().toLowerCase() : "";
      const isJudgment = ["judgment", "judge", "true_false", "true-false", "boolean", "判断", "判断题"].includes(rawType);
      const rawAnswer = q.answer.trim();
      const judgmentAnswer = rawAnswer.toLowerCase();
      const qType: QuestionType = rawType === "multiple" || rawType === "short" ? rawType : "single";
      const choiceAnswer = extractChoiceLetters(rawAnswer);
      const answer = qType === "short" ? rawAnswer
        : isJudgment && /^(true|t|正确|对|√)$/.test(judgmentAnswer) ? "A"
        : isJudgment && /^(false|f|错误|错|×)$/.test(judgmentAnswer) ? "B"
        : choiceAnswer || rawAnswer.toUpperCase();
      return {
        id: generateId("q"),
        type: qType,
        subjectCategory: q.subjectCategory ?? "专业课",
        chapter: q.chapter?.trim() || "综合章节",
        stem: q.stem.trim(),
        options:
          qType === "short"
            ? undefined
            : isJudgment
              ? ["A. 正确", "B. 错误"]
              : Array.isArray(q.options) && q.options.length > 0
              ? q.options.map((o) => String(o))
              : ["A. 选项A", "B. 选项B", "C. 选项C", "D. 选项D"],
        answer,
        analysis: q.analysis?.trim() || "暂无解析",
        difficulty:
          q.difficulty === "easy" || q.difficulty === "hard" ? q.difficulty : "medium",
        tags: Array.isArray(q.tags) ? q.tags.map((t) => String(t)) : [],
        sourceRef: q.sourceRef,
        imageDataUrl: typeof q.imageDataUrl === "string" ? q.imageDataUrl : undefined,
        preferImageDisplay:
          typeof q.preferImageDisplay === "boolean" ? q.preferImageDisplay : undefined,
      };
    });

  if (validQuestions.length === 0) return null;

  return {
    id: generateId("bank"),
    title: raw.title?.trim() || "导入题库包",
    subjectCategory: raw.subjectCategory ?? "通用",
    description: raw.description?.trim() || `包含 ${validQuestions.length} 道练习题`,
    origin: fallbackOrigin,
    author: raw.author?.trim() || "外部导入",
    version: raw.version?.trim() || "1.0.0",
    tags: Array.isArray(raw.tags) ? raw.tags.map((t) => String(t)) : [],
    materialSourceNote: raw.materialSourceNote,
    examSubjectId: typeof raw.examSubjectId === "string" ? raw.examSubjectId : undefined,
    examFullScore: typeof raw.examFullScore === "number" && Number.isFinite(raw.examFullScore) && raw.examFullScore > 0
      ? raw.examFullScore : undefined,
    remoteId,
    createdAt: raw.createdAt || today,
    updatedAt: today,
    questions: validQuestions,
  };
}

export function parseImportedBankJson(rawText: string): {
  packs: QuestionBankPack[];
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawText) as
      | QuestionBankExportSchema
      | QuestionBankPack
      | QuestionBankPack[];

    if (Array.isArray(parsed)) {
      const packs = parsed
        .map((item) => sanitizePack(item, "imported"))
        .filter((p): p is QuestionBankPack => p !== null);
      return packs.length > 0
        ? { packs }
        : { packs: [], error: "JSON 数组中没有包含有效的题目。" };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      "pack" in parsed &&
      parsed.pack &&
      typeof parsed.pack === "object"
    ) {
      const single = sanitizePack(parsed.pack, "imported");
      return single
        ? { packs: [single] }
        : { packs: [], error: "题库包中缺少有效题目列表。" };
    }

    if (parsed && typeof parsed === "object" && "questions" in parsed) {
      const single = sanitizePack(parsed as QuestionBankPack, "imported");
      return single
        ? { packs: [single] }
        : { packs: [], error: "题库包中缺少有效题目列表。" };
    }

    return { packs: [], error: "未能识别的 JSON 题库结构，请对照标准模板。" };
  } catch {
    return { packs: [], error: "JSON 语法解析失败，请检查文本格式完整。" };
  }
}

export async function fetchRemoteManifest(
  manifestUrl: string,
  signal?: AbortSignal,
): Promise<RemoteBankManifest> {
  const safeUrl = manifestUrl.trim();
  if (!safeUrl) {
    throw new Error("请输入有效的 manifest.json 链接");
  }
  const resp = await requestHttpText(safeUrl, { cache: "no-store", signal });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}：无法读取题库索引清单`);
  }
  const data = parseHttpJson<Partial<RemoteBankManifest>>(resp.body);
  if (!data || !Array.isArray(data.banks)) {
    throw new Error("远程 manifest.json 格式不正确（缺少 banks 数组）");
  }
  return {
    siteName: (typeof data.siteName === "string" ? data.siteName.trim() : "") || "在线开放题库源",
    description: typeof data.description === "string" ? data.description.trim() : undefined,
    updatedAt: (typeof data.updatedAt === "string" ? data.updatedAt.trim() : "") || getTodayStr(),
    banks: data.banks.filter(
      (b): b is RemoteBankManifestEntry =>
        Boolean(b && typeof b.id === "string" && b.id.trim() && typeof b.title === "string" && b.title.trim() && typeof b.downloadUrl === "string" && b.downloadUrl.trim()),
    ),
  };
}

export async function downloadRemoteBankPack(
  entry: RemoteBankManifestEntry,
  manifestUrl: string,
  signal?: AbortSignal,
): Promise<QuestionBankPack> {
  let resolvedUrl: URL;
  try {
    resolvedUrl = new URL(entry.downloadUrl, manifestUrl);
    if (resolvedUrl.protocol !== "http:" && resolvedUrl.protocol !== "https:") {
      throw new Error("invalid protocol");
    }
  } catch {
    throw new Error("题包下载仅支持有效的 HTTP 或 HTTPS 地址");
  }
  const resp = await requestHttpText(resolvedUrl.href, { cache: "no-store", signal, timeoutMs: 45_000 });
  if (!resp.ok) {
    throw new Error(`下载失败 HTTP ${resp.status}`);
  }
  const parsed = parseImportedBankJson(resp.body);
  if (parsed.packs.length === 0) {
    throw new Error(parsed.error || "远程题库包内容无效");
  }
  const { restoreWorkspaceMedia } = await import("./workspaceMedia");
  const { questionBanks } = await restoreWorkspaceMedia({ mistakes: [], questionBanks: parsed.packs.slice(0, 1) });
  return {
    ...questionBanks[0],
    origin: "remote",
    remoteId: entry.id,
    title: entry.title || parsed.packs[0].title,
  };
}
