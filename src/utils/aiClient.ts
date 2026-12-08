import { isAiReady, isLocalEndpoint } from "./aiConfig";
import { parseHttpJson, requestHttpStream, requestHttpText } from "./runtimeHttp";
import { createChatCompletionStream } from "./chatCompletionStream";
import { redactCredentialText } from "./errorMessage";
import {
  findCatalogUniversity,
  matchMajorRule,
  type CatalogUniversityEntry,
} from "../db/chinaUniversityCatalog";
import { generateId } from "../db/storage";
import { getTodayStr } from "../db/studySeed";
import type {
  AiConfig,
  DailyTimeBlock,
  StudyState,
} from "../types/study";
import {
  BADGE_COLORS,
  type AdmissionStat,
  type DegreeType,
  type Major,
  type RegionZone,
  type University,
  type UniversityTag,
} from "../types/university";

import {
  applyGeneratedSchedule, blockMinutes, blockRange, buffered, buildPlanningContext, eligibleSchedulingTasks, findTimeSlot,
  minutesToTime, preferredSubjectWindow, resolvePlanningSubject, retainedScheduleBlocks, scheduleBlockKey,
  subjectStudyTitle, taskMinutes, timeToMinutes,
  validateScheduleBlocks, type PlanningData, type ScheduleApplyMode, type ScheduleConstraints, type WindowPreference,
} from "./schedulePlanning";

export async function detectLocalOllama(signal?: AbortSignal): Promise<{
  running: boolean;
  models: string[];
  baseUrl: string;
}> {
  const baseUrl = "http://127.0.0.1:11434/v1";
  try {
    const resp = await requestHttpText("http://127.0.0.1:11434/api/tags", { timeoutMs: 2_500, signal });
    if (!resp.ok) {
      return { running: false, models: [], baseUrl };
    }
    const json = parseHttpJson<{ models?: Array<{ name?: string; model?: string }> }>(resp.body);
    const models = Array.isArray(json.models)
      ? json.models
          .map((m) => (m.name || m.model || "").trim())
          .filter(Boolean)
      : [];
    return {
      running: true,
      models,
      baseUrl,
    };
  } catch {
    signal?.throwIfAborted();
    return { running: false, models: [], baseUrl };
  }
}

function normalizeEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (trimmed.endsWith("/chat/completions")) return trimmed;
  return `${trimmed}/chat/completions`;
}

export async function streamChatCompletion(
  config: AiConfig, systemPrompt: string, userPrompt: string,
  options: { signal?: AbortSignal; onContent: (part: string) => void },
) {
  const key = config.apiKey.trim();
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "text/event-stream, application/json" };
  if (key) headers.Authorization = `Bearer ${key}`;
  const stream = createChatCompletionStream((part) => {
    options.signal?.throwIfAborted();
    options.onContent(part);
  });
  await requestHttpStream(normalizeEndpoint(config.baseUrl), {
    method: "POST", headers, signal: options.signal, secrets: [key],
    body: JSON.stringify({
      model: config.model.trim(), temperature: 0.25, stream: true,
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }],
    }),
  }, stream.write);
  stream.finish();
}

type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

async function callChatCompletionWithMessages(
  config: AiConfig,
  messages: Array<{ role: "system" | "user"; content: string | ChatContentPart[] }>,
  timeoutMs = 28000,
  signal?: AbortSignal,
): Promise<string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const key = config.apiKey.trim();
  if (key) headers.Authorization = `Bearer ${key}`;
  const secrets = [key];
  const response = await requestHttpText(normalizeEndpoint(config.baseUrl), {
    method: "POST",
    headers,
    timeoutMs,
    signal,
    secrets,
    body: JSON.stringify({ model: config.model.trim(), temperature: 0.25, messages }),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}：模型接口调用失败，请检查地址、模型与访问权限`);
  }
  let json: { choices?: Array<{ message?: { content?: string } }> };
  try {
    json = JSON.parse(response.body);
  } catch {
    throw new Error("模型接口返回内容不是有效 JSON");
  }
  const content = json.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content) throw new Error("模型未返回有效文本内容");
  return content;
}

async function callChatCompletion(
  config: AiConfig,
  systemPrompt: string,
  userPrompt: string,
  timeoutMs = 28000,
  signal?: AbortSignal,
): Promise<string> {
  return callChatCompletionWithMessages(
    config,
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    timeoutMs,
    signal,
  );
}

function extractJsonBlock<T>(rawText: string): T {
  const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : rawText).trim();
  const firstBrace = candidate.indexOf("{");
  const firstBracket = candidate.indexOf("[");
  let start = 0;
  if (firstBrace >= 0 && firstBracket >= 0) {
    start = Math.min(firstBrace, firstBracket);
  } else if (firstBrace >= 0) {
    start = firstBrace;
  } else if (firstBracket >= 0) {
    start = firstBracket;
  }
  const sliced = candidate.slice(start);
  const lastBrace = sliced.lastIndexOf("}");
  const lastBracket = sliced.lastIndexOf("]");
  const end = Math.max(lastBrace, lastBracket);
  const finalJson = end > 0 ? sliced.slice(0, end + 1) : sliced;
  return parseHttpJson<T>(finalJson);
}

export async function callAiJson<T>(
  config: AiConfig,
  systemPrompt: string,
  userPrompt: string,
  timeoutMs = 32000,
  signal?: AbortSignal,
): Promise<T> {
  const rawReply = await callChatCompletion(config, systemPrompt, userPrompt, timeoutMs, signal);
  return extractJsonBlock<T>(rawReply);
}

export async function callAiMultimodalJson<T>(
  config: AiConfig,
  systemPrompt: string,
  userPrompt: string,
  imageDataUrls: string[],
  timeoutMs = 42000,
  signal?: AbortSignal,
): Promise<T> {
  signal?.throwIfAborted();
  if (imageDataUrls.length === 0) {
    return callAiJson<T>(config, systemPrompt, userPrompt, timeoutMs, signal);
  }
  const { resolveImage } = await import("./mediaStore");
  const images = await Promise.all(imageDataUrls.slice(0, 4).map((source) => resolveImage(source)));
  const parts: ChatContentPart[] = [
    { type: "text", text: userPrompt },
    ...images.map((url) => ({
      type: "image_url" as const,
      image_url: { url },
    })),
  ];
  try {
    const rawReply = await callChatCompletionWithMessages(
      config,
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: parts },
      ],
      timeoutMs,
      signal,
    );
    return extractJsonBlock<T>(rawReply);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("400") || msg.toLowerCase().includes("image") || msg.toLowerCase().includes("multimodal")) {
      throw new Error(
        `当前模型（${redactCredentialText(config.model, [config.apiKey])}）可能不支持图片视觉输入，请切换支持视觉的模型（如 gpt-4o-mini / qwen-vl-plus / glm-4v），或补充文字目录后重试。`,
      );
    }
    throw err;
  }
}

export async function testAiConnection(
  config: AiConfig,
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  if (!config.baseUrl.trim() || !config.model.trim()) {
    return { ok: false, latencyMs: 0, message: "请填写完整的 Base URL 和模型名称" };
  }
  if (!isLocalEndpoint(config.baseUrl) && !config.apiKey.trim()) {
    return { ok: false, latencyMs: 0, message: "云端模型需要填写 API Key" };
  }
  const start = performance.now();
  try {
    const reply = await callChatCompletion(
      config,
      "你是连接测试助手。",
      '请只回复 "OK" 两个字母。',
      12000,
    );
    const latencyMs = Math.round(performance.now() - start);
    return {
      ok: true,
      latencyMs,
      message: `连接成功（耗时 ${latencyMs} ms，返回：${redactCredentialText(reply.trim(), [config.apiKey]).slice(0, 24)}）`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - start),
      message: err instanceof Error ? err.message : "连接失败，请检查接口地址与密钥",
    };
  }
}

export type AcquireSourceMode = "offline_rule" | "ai_knowledge" | "guide_ai";

export interface AcquireTargetInput {
  universityName: string;
  majorQuery: string;
  degreeType?: DegreeType;
  rawGuideText?: string;
}

export interface AcquireTargetResult {
  university: University;
  sourceMode: AcquireSourceMode;
  matchedCatalog: CatalogUniversityEntry | null;
  warnings: string[];
}

function buildOfflineUniversity(input: AcquireTargetInput): {
  university: University;
  matchedCatalog: CatalogUniversityEntry | null;
} {
  const catalog = findCatalogUniversity(input.universityName);
  const rule = matchMajorRule(input.majorQuery, input.degreeType);
  const today = getTodayStr();
  const univId = generateId("univ");
  const majorId = generateId("major");

  const cleanName = catalog?.name ?? input.universityName.trim();
  const shortName =
    catalog?.shortName ??
    (cleanName.replace(/大学|学院|研究生院/g, "").slice(0, 4) || cleanName.slice(0, 4));

  const tags: UniversityTag[] = catalog?.tags ?? ["双非强势"];
  const is34 = tags.includes("34所自划线");
  const is985 = tags.includes("985");
  const isBZone = catalog?.regionZone === "B区";

  const scoreBoost = is34 ? 22 : is985 ? 16 : tags.includes("211") ? 8 : isBZone ? -15 : 0;
  const latestRetest = Math.max(200, rule.baseRetestScore + scoreBoost);

  const stats: AdmissionStat[] = [2025, 2024, 2023].map((year, idx) => {
    const delta = idx === 0 ? 0 : idx === 1 ? 4 : 2;
    const retestScore = latestRetest + delta;
    const minAdmitScore = retestScore + 3;
    const avgAdmitScore = retestScore + 16;
    const ratioNum = parseFloat(rule.baseApplyAdmitRatio.split(":")[0]) || 8.5;
    const adjustedRatio = Math.max(3, ratioNum + (is985 ? 2 : 0) - idx * 0.3).toFixed(1);
    return {
      id: generateId("stat"),
      majorId,
      year,
      applicants: null,
      admitted: null,
      exemptAdmitted: null,
      applyAdmitRatio: `${adjustedRatio}:1`,
      retestEnterCount: null,
      retestScore,
      minAdmitScore,
      avgAdmitScore,
      singleSubjectLine: rule.singleSubjectLine,
      notes: "标准参考估算值，建议对照目标院校研招网公布的实际复试线与拟录取名单核准。",
    };
  });

  const major: Major = {
    id: majorId,
    universityId: univId,
    college: rule.college,
    code: rule.code,
    name: rule.name,
    degreeType: rule.degreeType,
    studyMode: "全日制",
    duration: rule.duration,
    tuition: rule.tuition,
    examPolitics: rule.examPolitics,
    examEnglish: rule.examEnglish,
    examMath: rule.examMath,
    examMajor: rule.examMajor,
    retestSubjects: rule.retestSubjects,
    referenceBooks: rule.referenceBooks,
    notes: "由研路专业规则库自动生成初试/复试框架，可随时按最新招生专业目录修改。",
    stats,
  };

  const hashIdx =
    cleanName.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % BADGE_COLORS.length;

  const university: University = {
    id: univId,
    name: cleanName,
    shortName,
    province: catalog?.province ?? "待核对",
    city: catalog?.city ?? "待核对",
    regionZone: catalog?.regionZone ?? "A区",
    tags,
    targetLevel: "target",
    badgeColor: catalog?.badgeColor ?? BADGE_COLORS[hashIdx],
    logoUrl: catalog?.logoUrl,
    officialUrl: catalog?.officialUrl ?? "",
    admissionGuideUrl: catalog?.admissionGuideUrl ?? "",
    policy: {
      retestRatio: is985
        ? "通常 1:1.2 ~ 1:1.4（以学院复试细则为准）"
        : "一般不低于 1:1.2（各学院按名额确定）",
      scoreWeight: is985
        ? "通常 初试 60%~70% + 复试 30%~40%"
        : "常见 初试 60%~70% + 复试 30%~40%",
      tuitionPolicy: `${rule.degreeType}标准学制 ${rule.duration}，参考学费 ${rule.tuition}`,
      scholarshipPolicy: "国家助学金 6000 元/年全覆盖 + 校级学业奖学金分层评选（按简章）",
      dormitoryPolicy: "全日制研究生通常提供校内宿舍（部分专硕分校区请核对招生简章）",
      transferPolicy: is34
        ? "热门专业多优先保护一志愿，校外调剂名额较少"
        : "一志愿生源充足专业不接收调剂，其余方向按研招网调剂系统公告",
      crossMajorPolicy: "原则上允许跨专业报考（临床医学等有前置学历要求除外），同等学力多需加试",
      englishRequirement: "多数理工/人文专业无硬性六级限制，复试含英语听说测试（部分经管建议备六级）",
      specialNotes: catalog
        ? "基础信息来自研路全国高校离线索引库，已附上官方研招网直达链接。"
        : "未在内置索引库命中该校，已生成标准考研模板，建议补充官网地址并核对信息。",
    },
    majors: [major],
    updatedAt: today,
  };

  return { university, matchedCatalog: catalog };
}

interface AiUniversityJsonPayload {
  province?: string;
  city?: string;
  regionZone?: RegionZone;
  tags?: UniversityTag[];
  officialUrl?: string;
  admissionGuideUrl?: string;
  policy?: Partial<University["policy"]>;
  major?: {
    college?: string;
    code?: string;
    name?: string;
    degreeType?: DegreeType;
    duration?: string;
    tuition?: string;
    examPolitics?: string;
    examEnglish?: string;
    examMath?: string;
    examMajor?: string;
    retestSubjects?: string;
    referenceBooks?: string;
    notes?: string;
  };
  stats?: Array<{
    year?: number;
    applicants?: number | null;
    admitted?: number | null;
    exemptAdmitted?: number | null;
    applyAdmitRatio?: string;
    retestScore?: number | null;
    minAdmitScore?: number | null;
    avgAdmitScore?: number | null;
    singleSubjectLine?: string;
    notes?: string;
  }>;
}

export async function acquireTargetUniversityInfo(
  input: AcquireTargetInput,
  aiConfig: AiConfig,
): Promise<AcquireTargetResult> {
  const { university: baseUniv, matchedCatalog } = buildOfflineUniversity(input);
  const warnings: string[] = [];

  if (!matchedCatalog) {
    warnings.push("该校暂未收录在离线索引库中，请核对省市、A/B 区与研招官网链接。");
  }

  const guideText = input.rawGuideText?.trim() ?? "";
  if (!isAiReady(aiConfig)) {
    if (guideText) {
      warnings.push("已粘贴简章文本，但尚未开启并配置 AI 接口，当前仅使用了离线规则匹配。");
    } else {
      warnings.push("当前为离线规则自动组装结果；配置 AI 服务或粘贴官网简章可自动补全自命题与细则。");
    }
    return {
      university: baseUniv,
      sourceMode: "offline_rule",
      matchedCatalog,
      warnings,
    };
  }

  const baseMajor = baseUniv.majors[0];
  const systemPrompt =
    "你是专业的中国考研信息整理助手。只输出合法 JSON 对象，不要包含额外解释或 markdown 以外的文字。若某个具体年份的报考/录取人数无法确认，请填 null，严禁编造具体统计数字。";

  const userPrompt = guideText
    ? `请严格根据下方【官网招生简章/复试细则原文】提取信息，目标院校：${baseUniv.name}，目标专业：${input.majorQuery}。
原文未提及的字段保留 null 或简短标注“简章未写明，以官网目录为准”。
【官网原文】：
${guideText.slice(0, 6500)}

请返回 JSON：
{
  "province": "省/直辖市",
  "city": "城市",
  "regionZone": "A区 或 B区",
  "officialUrl": "研究生院官网",
  "admissionGuideUrl": "招生简章网址",
  "policy": {
    "retestRatio": "",
    "scoreWeight": "",
    "tuitionPolicy": "",
    "scholarshipPolicy": "",
    "dormitoryPolicy": "",
    "transferPolicy": "",
    "crossMajorPolicy": "",
    "englishRequirement": "",
    "specialNotes": ""
  },
  "major": {
    "college": "",
    "code": "6位专业代码",
    "name": "专业名称",
    "degreeType": "学硕 或 专硕",
    "duration": "",
    "tuition": "",
    "examPolitics": "",
    "examEnglish": "",
    "examMath": "",
    "examMajor": "",
    "retestSubjects": "",
    "referenceBooks": "",
    "notes": ""
  },
  "stats": [
    {
      "year": 2025,
      "applicants": null,
      "admitted": null,
      "exemptAdmitted": null,
      "applyAdmitRatio": "如 8.5:1 或 未知",
      "retestScore": 350,
      "minAdmitScore": null,
      "avgAdmitScore": null,
      "singleSubjectLine": "",
      "notes": ""
    }
  ]
}`
    : `请整理「${baseUniv.name}」考研专业「${input.majorQuery}」（${input.degreeType ?? baseMajor.degreeType}）的常用招生政策、初复试科目、参考书目与近年复试线参考，返回严格 JSON：
{
  "province": "省/直辖市",
  "city": "城市",
  "regionZone": "A区 或 B区",
  "officialUrl": "研究生院官网",
  "admissionGuideUrl": "招生简章入口",
  "policy": {
    "retestRatio": "",
    "scoreWeight": "",
    "tuitionPolicy": "",
    "scholarshipPolicy": "",
    "dormitoryPolicy": "",
    "transferPolicy": "",
    "crossMajorPolicy": "",
    "englishRequirement": "",
    "specialNotes": ""
  },
  "major": {
    "college": "",
    "code": "6位代码",
    "name": "标准专业名",
    "degreeType": "学硕 或 专硕",
    "duration": "",
    "tuition": "",
    "examPolitics": "",
    "examEnglish": "",
    "examMath": "",
    "examMajor": "",
    "retestSubjects": "",
    "referenceBooks": "",
    "notes": ""
  },
  "stats": [
    {
      "year": 2025,
      "applicants": null,
      "admitted": null,
      "exemptAdmitted": null,
      "applyAdmitRatio": "如 9.0:1 或 未知",
      "retestScore": 355,
      "minAdmitScore": null,
      "avgAdmitScore": null,
      "singleSubjectLine": "",
      "notes": "请注明为参考估算还是历年公开线"
    }
  ]
}`;

  try {
    const rawReply = await callChatCompletion(aiConfig, systemPrompt, userPrompt);
    const parsed = extractJsonBlock<AiUniversityJsonPayload>(rawReply);
    const pick = (nextVal: string | undefined, fallbackVal: string) =>
      typeof nextVal === "string" && nextVal.trim() ? redactCredentialText(nextVal.trim(), [aiConfig.apiKey]) : fallbackVal;

    const mergedStats: AdmissionStat[] =
      Array.isArray(parsed.stats) && parsed.stats.length > 0
        ? parsed.stats
            .filter((s) => typeof s.year === "number" && s.year >= 2018 && s.year <= 2030)
            .map((s) => ({
              id: generateId("stat"),
              majorId: baseMajor.id,
              year: s.year!,
              applicants: typeof s.applicants === "number" ? s.applicants : null,
              admitted: typeof s.admitted === "number" ? s.admitted : null,
              exemptAdmitted: typeof s.exemptAdmitted === "number" ? s.exemptAdmitted : null,
              applyAdmitRatio: pick(s.applyAdmitRatio, "待核对"),
              retestEnterCount: null,
              retestScore: typeof s.retestScore === "number" ? s.retestScore : null,
              minAdmitScore: typeof s.minAdmitScore === "number" ? s.minAdmitScore : null,
              avgAdmitScore: typeof s.avgAdmitScore === "number" ? s.avgAdmitScore : null,
              singleSubjectLine: pick(s.singleSubjectLine, baseMajor.stats[0]?.singleSubjectLine ?? "参照国家线/院线"),
              notes: pick(
                s.notes,
                guideText ? "提取自用户提供的官网简章原文" : "AI 参考补全，请对照官网最新公告核准",
              ),
            }))
        : baseMajor.stats;

    const mergedMajor: Major = {
      ...baseMajor,
      college: pick(parsed.major?.college, baseMajor.college),
      code: typeof parsed.major?.code === "string" && parsed.major.code.trim() ? parsed.major.code.trim() : baseMajor.code,
      name: pick(parsed.major?.name, baseMajor.name),
      degreeType:
        parsed.major?.degreeType === "学硕" || parsed.major?.degreeType === "专硕"
          ? parsed.major.degreeType
          : baseMajor.degreeType,
      duration: pick(parsed.major?.duration, baseMajor.duration),
      tuition: pick(parsed.major?.tuition, baseMajor.tuition),
      examPolitics: pick(parsed.major?.examPolitics, baseMajor.examPolitics),
      examEnglish: pick(parsed.major?.examEnglish, baseMajor.examEnglish),
      examMath: pick(parsed.major?.examMath, baseMajor.examMath),
      examMajor: pick(parsed.major?.examMajor, baseMajor.examMajor),
      retestSubjects: pick(parsed.major?.retestSubjects, baseMajor.retestSubjects),
      referenceBooks: pick(parsed.major?.referenceBooks, baseMajor.referenceBooks),
      notes: pick(parsed.major?.notes, baseMajor.notes),
      stats: mergedStats.length > 0 ? mergedStats : baseMajor.stats,
    };

    const mergedUniv: University = {
      ...baseUniv,
      province: matchedCatalog?.province ?? pick(parsed.province, baseUniv.province),
      city: matchedCatalog?.city ?? pick(parsed.city, baseUniv.city),
      regionZone:
        matchedCatalog?.regionZone ??
        (parsed.regionZone === "B区" ? "B区" : parsed.regionZone === "A区" ? "A区" : baseUniv.regionZone),
      officialUrl: matchedCatalog?.officialUrl ?? (parsed.officialUrl?.trim() || baseUniv.officialUrl),
      admissionGuideUrl:
        matchedCatalog?.admissionGuideUrl ??
        (parsed.admissionGuideUrl?.trim() || baseUniv.admissionGuideUrl),
      policy: {
        retestRatio: pick(parsed.policy?.retestRatio, baseUniv.policy.retestRatio),
        scoreWeight: pick(parsed.policy?.scoreWeight, baseUniv.policy.scoreWeight),
        tuitionPolicy: pick(parsed.policy?.tuitionPolicy, baseUniv.policy.tuitionPolicy),
        scholarshipPolicy: pick(parsed.policy?.scholarshipPolicy, baseUniv.policy.scholarshipPolicy),
        dormitoryPolicy: pick(parsed.policy?.dormitoryPolicy, baseUniv.policy.dormitoryPolicy),
        transferPolicy: pick(parsed.policy?.transferPolicy, baseUniv.policy.transferPolicy),
        crossMajorPolicy: pick(parsed.policy?.crossMajorPolicy, baseUniv.policy.crossMajorPolicy),
        englishRequirement: pick(parsed.policy?.englishRequirement, baseUniv.policy.englishRequirement),
        specialNotes: pick(parsed.policy?.specialNotes, baseUniv.policy.specialNotes),
      },
      majors: [mergedMajor],
    };

    return {
      university: mergedUniv,
      sourceMode: guideText ? "guide_ai" : "ai_knowledge",
      matchedCatalog,
      warnings,
    };
  } catch (err) {
    warnings.push(
      `AI 解析未能完成（${err instanceof Error ? err.message : "格式异常"}），已自动降级为离线规则组装结果。`,
    );
    return {
      university: baseUniv,
      sourceMode: "offline_rule",
      matchedCatalog,
      warnings,
    };
  }
}

export type ScheduleIntensity = NonNullable<NonNullable<StudyState["schedulePreferences"]>["intensity"]>;

export interface DailyScheduleRequest extends PlanningData {
  date: string;
  wakeTime: string;
  sleepTime: string;
  lunchBreakStart: string;
  lunchBreakEnd: string;
  intensity: ScheduleIntensity;
  userNote: string;
  applyMode?: ScheduleApplyMode;
  existingCompletedBlocks?: DailyTimeBlock[];
  activeGoalInfo?: string;
}

export interface DailyScheduleResponse {
  blocks: DailyTimeBlock[];
  engine: "local" | "ai";
  rationale: string;
  warning?: string;
}

function parseUserBusySlots(note: string): Array<{ start: number; end: number; label: string }> {
  const slots: Array<{ start: number; end: number; label: string }> = [];
  // 匹配 HH:MM-HH:MM 或 HH:MM~HH:MM 或 HH点-HH点
  const colonRegex = /(\d{1,2}):(\d{2})\s*[-~至到]\s*(\d{1,2}):(\d{2})/g;
  let m: RegExpExecArray | null;
  while ((m = colonRegex.exec(note)) !== null) {
    const start = Number.parseInt(m[1], 10) * 60 + Number.parseInt(m[2], 10);
    const end = Number.parseInt(m[3], 10) * 60 + Number.parseInt(m[4], 10);
    if (end > start && start >= 360 && end <= 1430) {
      slots.push({ start, end, label: "个人占用时段（上课/事务）" });
    }
  }
  const cnRegex = /(上午|下午|晚上)?\s*(\d{1,2})点(?:半)?\s*[-~至到]\s*(\d{1,2})点(半)?/g;
  while ((m = cnRegex.exec(note)) !== null) {
    const period = m[1] ?? "";
    let h1 = Number.parseInt(m[2], 10);
    let h2 = Number.parseInt(m[3], 10);
    const m1 = m[0].includes(`${m[2]}点半`) ? 30 : 0;
    const m2 = m[4] ? 30 : 0;
    if ((period === "下午" || period === "晚上") && h1 < 12) h1 += 12;
    if ((period === "下午" || period === "晚上") && h2 < 12) h2 += 12;
    const start = h1 * 60 + m1;
    const end = h2 * 60 + m2;
    if (end > start && start >= 360 && end <= 1430) {
      slots.push({ start, end, label: "个人占用时段（上课/事务）" });
    }
  }
  return slots;
}


export function dailyScheduleConstraints(req: DailyScheduleRequest): ScheduleConstraints {
  return {
    window: {
      start: Math.max(360, timeToMinutes(req.wakeTime) + 30),
      end: Math.min(1425, timeToMinutes(req.sleepTime) - 30),
    },
    occupied: [
      { start: timeToMinutes(req.lunchBreakStart), end: timeToMinutes(req.lunchBreakEnd) },
      { start: 1080, end: 1140 },
      ...parseUserBusySlots(req.userNote.slice(0, 1000)),
    ].filter((range) => range.end > range.start),
  };
}

interface CandidateUnit {
  ref: string;
  title: string;
  subjectCategory: DailyTimeBlock["subjectCategory"];
  subjectId?: string;
  linkedTaskId?: string;
  duration: number;
  note: string;
  preferWindow: WindowPreference;
}

function prepareDailySchedule(req: DailyScheduleRequest, baseline?: DailyTimeBlock[]) {
  const dailyBlocks = req.dailyBlocks ?? req.existingCompletedBlocks ?? [];
  const retained = retainedScheduleBlocks(dailyBlocks, req.date, req.applyMode ?? "replace_uncompleted", baseline);
  const context = buildPlanningContext({ ...req, dailyBlocks }, req.date);
  const constraints = dailyScheduleConstraints(req);
  const availableTasks = eligibleSchedulingTasks(req.tasks, req.date, retained);
  const candidates: CandidateUnit[] = availableTasks.map((task, index) => {
    const subject = resolvePlanningSubject(req.subjects, task.subjectCategory, task.subjectId, task.title);
    return {
      ref: "T" + (index + 1), linkedTaskId: task.id, subjectId: subject?.id,
      title: task.title, subjectCategory: task.subjectCategory, duration: taskMinutes(task),
      note: task.note || (task.date < req.date ? "承接逾期待办" : "完成既定待办"),
      preferWindow: subject ? preferredSubjectWindow(subject) : "any",
    };
  });
  const subjectUnits: CandidateUnit[] = [];
  const scale = { light: 0.72, balanced: 1, intensive: 1.2 }[req.intensity];
  const stageMinutes = { 基础: 65, 强化: 70, 提升: 80, 冲刺: 90 }[context.stage];
  const subjectOrder = [...context.bySubject].sort((a, b) =>
    b.weakness - a.weakness || b.subject.fullScore - a.subject.fullScore);
  for (const [index, entry] of subjectOrder.entries()) {
    const subject = entry.subject;
    const subtotal = stageMinutes + (subject.fullScore > 100 ? 25 : 0) + Math.min(35, entry.weakness);
    const planned = retained.filter((block) => block.date === req.date && !block.completed &&
      resolvePlanningSubject(req.subjects, block.subjectCategory, block.subjectId, block.title)?.id === subject.id)
      .reduce((sum, block) => sum + blockMinutes(block), 0);
    const taskTime = candidates.filter((unit) => unit.subjectId === subject.id).reduce((sum, unit) => sum + unit.duration, 0);
    const focusBoost = req.userNote.includes(subject.name) || req.userNote.includes(subject.category) ? 10 : 0;
    const duration = Math.min(150, Math.round((entry.maintain ? 35 : subtotal + focusBoost) * scale)
      - entry.completedMinutes - planned - taskTime);
    if (duration < 20) continue;
    subjectUnits.push({
      ref: "S" + (index + 1), title: subjectStudyTitle(entry),
      subjectCategory: subject.category, subjectId: subject.id, duration,
      preferWindow: preferredSubjectWindow(subject), note: entry.nextTopic?.note || context.stage + "阶段复习",
    });
  }
  if (context.dueMistakes.length) {
    const count = context.dueMistakes.length;
    const subjects = Object.entries(context.dueByCategory).sort((a, b) => b[1] - a[1]);
    candidates.push({
      ref: "R1", title: "到期错题复盘 · " + count + " 道", subjectCategory: "通用",
      duration: Math.min(75, Math.max(20, count * 5)), preferWindow: "evening",
      note: subjects.map(([category, size]) => category + " " + size + " 道").join("、"),
    });
  } else if (context.stage === "提升" || context.stage === "冲刺") {
    const weak = context.weakSubjects[0];
    if (weak && weak.completedMinutes < 30) {
      candidates.push({
        ref: "R1", title: weak.subject.name + " · 薄弱点回顾", subjectCategory: weak.subject.category,
        subjectId: weak.subject.id, duration: 30, preferWindow: "evening",
        note: weak.nextTopic?.title ?? "复核薄弱考点",
      });
    }
  }
  const knownTitles = new Set(retained.filter((block) => block.date === req.date).map(scheduleBlockKey));
  return { context, retained, constraints, candidates: [...candidates, ...subjectUnits].filter((unit) =>
    !knownTitles.has(scheduleBlockKey(unit))) };
}

function candidateBlock(unit: CandidateUnit, date: string, start: number, end: number): DailyTimeBlock {
  return {
    id: generateId("blk"), date, startTime: minutesToTime(start), endTime: minutesToTime(end),
    title: unit.title, subjectCategory: unit.subjectCategory, subjectId: unit.subjectId,
    linkedTaskId: unit.linkedTaskId, note: unit.note, completed: false, source: "ai",
  };
}

function placeLocalCandidates(req: DailyScheduleRequest, plan: ReturnType<typeof prepareDailySchedule>, seed: DailyTimeBlock[] = [], used = new Set<string>()) {
  const occupied = [...plan.constraints.occupied,
    ...plan.retained.filter((block) => block.date === req.date && blockMinutes(block) > 0).map(blockRange),
    ...seed.map(blockRange)].map((range) => buffered(range));
  const generated = [...seed];
  for (const unit of plan.candidates) {
    if (used.has(unit.ref)) continue;
    const slot = findTimeSlot(plan.constraints.window, occupied, unit.duration, { prefer: unit.preferWindow });
    if (!slot) continue;
    occupied.push(buffered(slot));
    generated.push(candidateBlock(unit, req.date, slot.start, slot.end));
  }
  return validateScheduleBlocks(generated, req.date, plan.retained, req.tasks, plan.constraints)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}

export function buildLocalDailySchedule(req: DailyScheduleRequest): DailyScheduleResponse {
  const plan = prepareDailySchedule(req);
  const blocks = placeLocalCandidates(req, plan);
  return {
    blocks, engine: "local",
    rationale: "按" + plan.context.stage + "阶段、各科实际进度和当日负载安排，已预留 10 分钟间隔。",
    warning: blocks.length < plan.candidates.length
      ? "部分事项没有完整空档，已保留在原待办或学习进度中。" : undefined,
  };
}

export function applyDailySchedulePreview(state: StudyState, proposed: DailyTimeBlock[], request: DailyScheduleRequest) {
  const baseline = request.dailyBlocks ?? request.existingCompletedBlocks ?? [];
  const current = prepareDailySchedule({
    ...request,
    subjects: state.subjects, tasks: state.tasks, dailyBlocks: state.dailyBlocks, examTarget: state.examTarget,
    milestones: state.milestones, mistakes: state.mistakes, materials: state.materials, pastPapers: state.pastPapers,
    questionBanks: state.questionBanks, questionAttempts: state.questionAttempts, focusMinutesBySubject: state.focusMinutesBySubject,
  }, baseline);
  const units = new Map(current.candidates.map((unit) => [scheduleBlockKey(unit), unit]));
  const candidates = proposed.filter((block) => {
    const unit = units.get(scheduleBlockKey(block));
    return unit && unit.title === block.title && unit.subjectCategory === block.subjectCategory &&
      unit.subjectId === block.subjectId && unit.duration >= blockMinutes(block) &&
      (!unit.linkedTaskId || unit.duration === blockMinutes(block));
  });
  const applied = applyGeneratedSchedule(state, request.date, candidates, request.applyMode ?? "replace_uncompleted",
    current.constraints, baseline);
  return { ...applied, skipped: proposed.length - applied.added };
}

function buildSchedulePrompt(req: DailyScheduleRequest, plan: ReturnType<typeof prepareDailySchedule>) {
  const ctx = plan.context;
  const short = (text: string | undefined, max = 75) => text?.slice(0, max) || "";
  const details = {
    date: req.date, exam: { label: short(ctx.examTarget?.label), date: ctx.examTarget?.date },
    daysLeft: ctx.daysLeft, stage: ctx.stage, goal: short(req.activeGoalInfo),
    mode: req.applyMode ?? "replace_uncompleted", intensity: req.intensity, request: short(req.userNote, 400),
    milestones: ctx.milestones.slice(0, 6).map((m) => [m.date, short(m.title)]),
    workload: ctx.days.map((day) => [day.date, day.blockMinutes, day.pendingTaskCount]),
    due: { count: ctx.dueMistakes.length, categories: ctx.dueByCategory,
      reasons: Object.entries(ctx.dueByReason).slice(0, 12).map(([reason, count]) => [short(reason, 24), count]) },
    overdueCount: ctx.overdueTasks.length, completedMinutes: ctx.categoryCompletedMinutes,
    focusMinutes: ctx.focusMinutesBySubject,
    subjects: ctx.bySubject.slice(0, 10).map((entry) => ({
      subject: short(entry.subject.code + " " + entry.subject.name), next: short(entry.nextTopic?.title),
      mastery: [entry.mastered, entry.inProgress, entry.todo], completed: entry.completedMinutes,
      score: entry.actualScore, target: entry.subject.targetScore, gap: entry.scoreGap,
      due: entry.dueMistakes, accuracy: entry.accuracy, unpracticed: entry.unpracticed,
      materials: entry.inProgressMaterials.slice(0, 2).map((item) => short(item.title, 35)),
    })),
    window: [minutesToTime(plan.constraints.window.start), minutesToTime(plan.constraints.window.end)],
    unavailable: [...plan.constraints.occupied, ...plan.retained.filter((block) => block.date === req.date).map(blockRange)]
      .slice(0, 40).map((range) => [minutesToTime(range.start), minutesToTime(range.end)]),
    candidates: plan.candidates.slice(0, 35).map((unit) => [
      unit.ref, short(unit.title), unit.subjectCategory, unit.duration, unit.preferWindow,
      short(req.tasks.find((task) => task.id === unit.linkedTaskId)?.date, 10),
    ]),
  };
  return "时段只可使用下列候选编号，T 是既有待办，S 是实际科目，R 是真实复盘候选。优先安排待办，并按建议时长及偏好窗口安排各科学习。\n" + JSON.stringify(details);
}

export async function generateDailySchedule(req: DailyScheduleRequest, aiConfig: AiConfig, signal?: AbortSignal): Promise<DailyScheduleResponse> {
  signal?.throwIfAborted();
  if (!isAiReady(aiConfig)) return buildLocalDailySchedule(req);
  const plan = prepareDailySchedule(req);
  if (!plan.candidates.length || !(plan.constraints.window.start < plan.constraints.window.end)) {
    return buildLocalDailySchedule(req);
  }
  try {
    const system = '你是考研排程助手。输出 JSON {"rationale":"一句说明","blocks":[{"ref":"T1","startTime":"08:00","endTime":"08:45"}]}。只使用提供的编号，各编号至多一次，时段互不重叠，避开占用时段，禁止推断未提供的成绩或错题。';
    const reply = await callChatCompletion(aiConfig, system, buildSchedulePrompt(req, plan), undefined, signal);
    const parsed = extractJsonBlock<{ rationale?: unknown; blocks?: unknown }>(reply);
    const byRef = new Map(plan.candidates.slice(0, 35).map((unit) => [unit.ref, unit]));
    const proposals = (Array.isArray(parsed.blocks) ? parsed.blocks : []).slice(0, 100).flatMap((item: unknown) => {
      if (!item || typeof item !== "object" || !("ref" in item) || typeof item.ref !== "string" ||
          !("startTime" in item) || typeof item.startTime !== "string" ||
          !("endTime" in item) || typeof item.endTime !== "string") return [];
      const unit = byRef.get(item.ref);
      const start = timeToMinutes(item.startTime.trim());
      const end = timeToMinutes(item.endTime.trim());
      if (!unit || end - start !== unit.duration) return [];
      return [{ ref: unit.ref, block: candidateBlock(unit, req.date, start, end) }];
    });
    const accepted = validateScheduleBlocks(proposals.map((item) => item.block), req.date,
      plan.retained, req.tasks, plan.constraints);
    if (!accepted.length) throw new Error("大模型未返回合法时间块");
    const acceptedIds = new Set(accepted.map((block) => block.id));
    const used = new Set(proposals.filter((item) => acceptedIds.has(item.block.id)).map((item) => item.ref));
    return {
      blocks: placeLocalCandidates(req, plan, accepted, used), engine: "ai",
      rationale: typeof parsed.rationale === "string"
        ? redactCredentialText(parsed.rationale.trim().slice(0, 280), [aiConfig.apiKey]) : "已结合备考进度生成。",
    };
  } catch (error) {
    signal?.throwIfAborted();
    return {
      ...buildLocalDailySchedule(req),
      warning: "大模型排程未能完成（" + redactCredentialText(error instanceof Error ? error.message : "接口异常", [aiConfig.apiKey]) +
        "），已使用本地智能排程。",
    };
  }
}
