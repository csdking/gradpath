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
  ScheduleTask,
  SubjectCategory,
  SubjectItem,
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

export interface AiProviderPreset {
  id: string;
  providerLabel: string;
  baseUrl: string;
  model: string;
  requiresKey: boolean;
  hint: string;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: "deepseek",
    providerLabel: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    requiresKey: true,
    hint: "性价比高，中文考研政策与排程理解稳定",
  },
  {
    id: "qwen",
    providerLabel: "通义千问 (DashScope)",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus",
    requiresKey: true,
    hint: "阿里云百炼 OpenAI 兼容接口",
  },
  {
    id: "kimi",
    providerLabel: "Kimi (Moonshot)",
    baseUrl: "https://api.moonshot.cn/v1",
    model: "moonshot-v1-8k",
    requiresKey: true,
    hint: "长文本简章解析能力强",
  },
  {
    id: "zhipu",
    providerLabel: "智谱 GLM",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    model: "glm-4-flash",
    requiresKey: true,
    hint: "GLM-4-Flash 响应速度快",
  },
  {
    id: "openai",
    providerLabel: "OpenAI / 中转站",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    requiresKey: true,
    hint: "标准 OpenAI 接口或任意兼容代理地址",
  },
  {
    id: "ollama",
    providerLabel: "本地 Ollama（免 Key）",
    baseUrl: "http://127.0.0.1:11434/v1",
    model: "qwen2.5:7b",
    requiresKey: false,
    hint: "本机离线大模型，无需联网和 API Key",
  },
];

export function isLocalEndpoint(baseUrl: string): boolean {
  const lower = baseUrl.trim().toLowerCase();
  return (
    lower.includes("127.0.0.1") ||
    lower.includes("localhost") ||
    lower.includes("0.0.0.0")
  );
}

export function isAiReady(config: AiConfig): boolean {
  if (!config.enabled || !config.baseUrl.trim() || !config.model.trim()) return false;
  return isLocalEndpoint(config.baseUrl) || config.apiKey.trim().length > 0;
}

export async function detectLocalOllama(): Promise<{
  running: boolean;
  models: string[];
  baseUrl: string;
}> {
  const baseUrl = "http://127.0.0.1:11434/v1";
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 2500);
  try {
    const resp = await fetch("http://127.0.0.1:11434/api/tags", {
      method: "GET",
      signal: controller.signal,
    });
    if (!resp.ok) {
      return { running: false, models: [], baseUrl };
    }
    const json = (await resp.json()) as {
      models?: Array<{ name?: string; model?: string }>;
    };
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
    return { running: false, models: [], baseUrl };
  } finally {
    window.clearTimeout(timer);
  }
}

function normalizeEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (trimmed.endsWith("/chat/completions")) return trimmed;
  return `${trimmed}/chat/completions`;
}

type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

async function callChatCompletionWithMessages(
  config: AiConfig,
  messages: Array<{ role: "system" | "user"; content: string | ChatContentPart[] }>,
  timeoutMs = 28000,
): Promise<string> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (config.apiKey.trim()) {
      headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    }
    const resp = await fetch(normalizeEndpoint(config.baseUrl), {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: config.model.trim(),
        temperature: 0.25,
        messages,
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`HTTP ${resp.status}：${errText.slice(0, 140) || "接口调用失败"}`);
    }
    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content;
    if (!content) throw new Error("模型未返回有效文本内容");
    return content;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("请求超时，请检查网络或模型地址");
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

async function callChatCompletion(
  config: AiConfig,
  systemPrompt: string,
  userPrompt: string,
  timeoutMs = 28000,
): Promise<string> {
  return callChatCompletionWithMessages(
    config,
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    timeoutMs,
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
  return JSON.parse(finalJson) as T;
}

export async function callAiJson<T>(
  config: AiConfig,
  systemPrompt: string,
  userPrompt: string,
  timeoutMs = 32000,
): Promise<T> {
  const rawReply = await callChatCompletion(config, systemPrompt, userPrompt, timeoutMs);
  return extractJsonBlock<T>(rawReply);
}

export async function callAiMultimodalJson<T>(
  config: AiConfig,
  systemPrompt: string,
  userPrompt: string,
  imageDataUrls: string[],
  timeoutMs = 42000,
): Promise<T> {
  if (imageDataUrls.length === 0) {
    return callAiJson<T>(config, systemPrompt, userPrompt, timeoutMs);
  }
  const parts: ChatContentPart[] = [
    { type: "text", text: userPrompt },
    ...imageDataUrls.slice(0, 4).map((url) => ({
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
    );
    return extractJsonBlock<T>(rawReply);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("400") || msg.toLowerCase().includes("image") || msg.toLowerCase().includes("multimodal")) {
      throw new Error(
        `当前模型（${config.model}）可能不支持图片视觉输入，请切换支持视觉的模型（如 gpt-4o-mini / qwen-vl-plus / glm-4v），或补充文字目录后重试。`,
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
      message: `连接成功（耗时 ${latencyMs} ms，返回：${reply.trim().slice(0, 24)}）`,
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
      nextVal && nextVal.trim() ? nextVal.trim() : fallbackVal;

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
      code: pick(parsed.major?.code, baseMajor.code),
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
      officialUrl: matchedCatalog?.officialUrl ?? pick(parsed.officialUrl, baseUniv.officialUrl),
      admissionGuideUrl:
        matchedCatalog?.admissionGuideUrl ??
        pick(parsed.admissionGuideUrl, baseUniv.admissionGuideUrl),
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

export type ScheduleIntensity = "balanced" | "intensive" | "light";

export interface DailyScheduleRequest {
  date: string;
  wakeTime: string;
  sleepTime: string;
  lunchBreakStart: string;
  lunchBreakEnd: string;
  intensity: ScheduleIntensity;
  userNote: string;
  subjects: SubjectItem[];
  tasks: ScheduleTask[];
  existingCompletedBlocks?: DailyTimeBlock[];
  activeGoalInfo?: string;
}

export interface DailyScheduleResponse {
  blocks: DailyTimeBlock[];
  engine: "local" | "ai";
  rationale: string;
  warning?: string;
}

export function timeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number.parseInt(hStr ?? "", 10);
  const m = Number.parseInt(mStr ?? "", 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function minutesToTime(totalMin: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin)));
  const h = String(Math.floor(clamped / 60)).padStart(2, "0");
  const m = String(clamped % 60).padStart(2, "0");
  return `${h}:${m}`;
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

export function buildLocalDailySchedule(
  req: DailyScheduleRequest,
): DailyScheduleResponse {
  const startMin = Math.max(360, timeToMinutes(req.wakeTime) + 30);
  const endMin = Math.min(23 * 60 + 45, timeToMinutes(req.sleepTime) - 30);
  const lunchStart = timeToMinutes(req.lunchBreakStart);
  const lunchEnd = timeToMinutes(req.lunchBreakEnd);
  const dinnerStart = 18 * 60;
  const dinnerEnd = 19 * 60;

  // 构建不可排程占用区间
  const blocked: Array<{ start: number; end: number }> = [
    { start: lunchStart, end: lunchEnd },
    { start: dinnerStart, end: dinnerEnd },
  ];

  for (const b of req.existingCompletedBlocks ?? []) {
    if (b.date === req.date) {
      blocked.push({
        start: timeToMinutes(b.startTime),
        end: timeToMinutes(b.endTime),
      });
    }
  }
  const userBusy = parseUserBusySlots(req.userNote);
  for (const u of userBusy) {
    blocked.push({ start: u.start, end: u.end });
  }

  blocked.sort((a, b) => a.start - b.start);

  // 合并重叠区间后提取空闲窗口
  const mergedBlocked: Array<{ start: number; end: number }> = [];
  for (const seg of blocked) {
    if (seg.end <= seg.start) continue;
    const last = mergedBlocked[mergedBlocked.length - 1];
    if (!last || seg.start > last.end) {
      mergedBlocked.push({ ...seg });
    } else {
      last.end = Math.max(last.end, seg.end);
    }
  }

  const freeWindows: Array<{ start: number; end: number }> = [];
  let cursor = startMin;
  for (const blk of mergedBlocked) {
    if (blk.start > cursor + 25) {
      freeWindows.push({ start: cursor, end: Math.min(endMin, blk.start) });
    }
    cursor = Math.max(cursor, blk.end);
  }
  if (cursor + 25 < endMin) {
    freeWindows.push({ start: cursor, end: endMin });
  }

  // 根据备考规律与当前未掌握章节、待办组装候选学习单元
  const pendingTasks = req.tasks.filter((t) => !t.completed && t.date === req.date);
  const subjectsByCat = new Map<SubjectCategory, SubjectItem>();
  for (const s of req.subjects) {
    if (!subjectsByCat.has(s.category)) subjectsByCat.set(s.category, s);
  }

  const findNextTopicTitle = (cat: SubjectCategory, fallbackTitle: string): string => {
    const sub = subjectsByCat.get(cat);
    if (!sub) return fallbackTitle;
    const unfinished =
      sub.topics.find((t) => t.status === "in_progress") ??
      sub.topics.find((t) => t.status === "todo");
    return unfinished ? `${sub.name}：${unfinished.title}` : `${sub.name}综合复习与刷题`;
  };

  const focusHint = req.userNote.trim();
  const blockLenScale = req.intensity === "intensive" ? 1.15 : req.intensity === "light" ? 0.78 : 1;

  interface CandidateUnit {
    title: string;
    category: SubjectCategory | "通用";
    duration: number;
    note: string;
    preferWindow: "morning" | "afternoon" | "evening" | "any";
  }

  const candidates: CandidateUnit[] = [];

  for (const task of pendingTasks.slice(0, 3)) {
    const cat = task.subjectCategory === "通用" ? "通用" : task.subjectCategory;
    candidates.push({
      title: task.title,
      category: cat,
      duration: Math.max(35, Math.min(120, Math.round(task.estimatedMinutes * blockLenScale))),
      note: task.note || "优先完成今日既定待办任务",
      preferWindow: cat === "数学" ? "morning" : cat === "专业课" ? "afternoon" : "any",
    });
  }

  if (subjectsByCat.has("英语")) {
    candidates.push({
      title: "考研核心词汇打卡 + 长难句/阅读精读",
      category: "英语",
      duration: Math.round(55 * blockLenScale),
      note: "晨间语感最佳，重点积累熟词僻义与阅读逻辑",
      preferWindow: "morning",
    });
  }

  if (subjectsByCat.has("数学")) {
    candidates.push({
      title: findNextTopicTitle("数学", "数学核心题型专练与错题推导"),
      category: "数学",
      duration: Math.round(135 * blockLenScale),
      note: focusHint.includes("数") ? `结合需求：${focusHint}` : "上午高强度运算时段，建议整块练习不间断",
      preferWindow: "morning",
    });
  }

  if (subjectsByCat.has("专业课")) {
    candidates.push({
      title: findNextTopicTitle("专业课", "专业课核心章节精讲与大题训练"),
      category: "专业课",
      duration: Math.round(130 * blockLenScale),
      note: focusHint.includes("专业") || focusHint.includes("408")
        ? `结合需求：${focusHint}`
        : "下午整块时间攻克核心难点与真题大题",
      preferWindow: "afternoon",
    });
  }

  if (subjectsByCat.has("英语")) {
    candidates.push({
      title: findNextTopicTitle("英语", "英语作文模板整理与新题型训练"),
      category: "英语",
      duration: Math.round(65 * blockLenScale),
      note: "傍晚切换思维，保持每日输出与真题手感",
      preferWindow: "afternoon",
    });
  }

  if (subjectsByCat.has("政治")) {
    candidates.push({
      title: findNextTopicTitle("政治", "政治选择题刷题复盘与核心原理背诵"),
      category: "政治",
      duration: Math.round(75 * blockLenScale),
      note: "晚间适合梳理马原/史纲框架与错题选项辨析",
      preferWindow: "evening",
    });
  }

  candidates.push({
    title: "今日错题回顾 + 明日进度检查",
    category: "通用",
    duration: 45,
    note: "睡前复盘当日薄弱点，保持节奏稳健",
    preferWindow: "evening",
  });

  // 若用户在备注中强调重点复习某科，提高其时长配比
  for (const unit of candidates) {
    if (
      (focusHint.includes("数学") || focusHint.includes("高数")) &&
      unit.category === "数学"
    ) {
      unit.duration = Math.min(165, Math.round(unit.duration * 1.15));
    }
    if (
      (focusHint.includes("专业") || focusHint.includes("408")) &&
      unit.category === "专业课"
    ) {
      unit.duration = Math.min(165, Math.round(unit.duration * 1.15));
    }
  }

  const generated: DailyTimeBlock[] = [];
  let unitIdx = 0;

  for (const win of freeWindows) {
    let winCursor = win.start;
    while (winCursor + 30 <= win.end && unitIdx < candidates.length) {
      const unit = candidates[unitIdx];
      unitIdx += 1;
      const available = win.end - winCursor;
      const actualDur = Math.min(unit.duration, available);
      if (actualDur < 25) break;

      generated.push({
        id: generateId("blk"),
        date: req.date,
        startTime: minutesToTime(winCursor),
        endTime: minutesToTime(winCursor + actualDur),
        title: unit.title,
        subjectCategory: unit.category,
        completed: false,
        source: "ai",
        note: unit.note,
      });

      winCursor += actualDur + 10; // 每个时段之间预留 10 分钟休息衔接
    }
  }

  const busyDesc =
    userBusy.length > 0
      ? `已自动避开你填写的 ${userBusy.length} 段占用时间`
      : "已按早中晚黄金记忆规律排布";
  const goalDesc = req.activeGoalInfo ? `围绕当前目标「${req.activeGoalInfo}」科目权重生成` : "已结合当前各科阶段生成";

  return {
    blocks: generated,
    engine: "local",
    rationale: `${goalDesc}，${busyDesc}（含 10 分钟课间缓冲）。`,
  };
}

interface AiScheduleJsonPayload {
  rationale?: string;
  blocks?: Array<{
    startTime?: string;
    endTime?: string;
    title?: string;
    subjectCategory?: SubjectCategory | "通用" | "休息";
    note?: string;
  }>;
}

const VALID_TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

function padTime(t: string): string {
  const m = t.trim().match(VALID_TIME_RE);
  if (!m) return "09:00";
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

export async function generateDailySchedule(
  req: DailyScheduleRequest,
  aiConfig: AiConfig,
): Promise<DailyScheduleResponse> {
  if (!isAiReady(aiConfig)) {
    return buildLocalDailySchedule(req);
  }

  const subjectSummary = req.subjects
    .map((s) => {
      const pendingTopics = s.topics
        .filter((t) => t.status !== "mastered")
        .slice(0, 3)
        .map((t) => t.title)
        .join("、");
      return `- ${s.code} ${s.name}（${s.category}，满分${s.fullScore}，目标${s.targetScore}，阶段:${s.stage}${pendingTopics ? `，待攻克:${pendingTopics}` : ""}）`;
    })
    .join("\n");

  const pendingTaskSummary = req.tasks
    .filter((t) => !t.completed && t.date === req.date)
    .map((t) => `- [${t.subjectCategory}] ${t.title}（约${t.estimatedMinutes}分钟）`)
    .join("\n");

  const completedStr = (req.existingCompletedBlocks ?? [])
    .filter((b) => b.date === req.date)
    .map((b) => `${b.startTime}-${b.endTime} ${b.title}`)
    .join("；");

  const systemPrompt =
    "你是考研时间管理规划师。请输出严格 JSON 对象，不要包含额外说明。所有时间块必须按时间顺序排列、互不重叠、startTime < endTime（24小时制 HH:MM），且绝对不能安排在与【当日已完成不可变动时段】重叠的时间区间内。";
  const userPrompt = `请为考生制定 ${req.date} 的每日安排表（时间块）：
- 主目标院校专业：${req.activeGoalInfo || "常规考研规划"}
- 作息范围：${req.wakeTime} 起床 ~ ${req.sleepTime} 休息，午休 ${req.lunchBreakStart}-${req.lunchBreakEnd}，晚饭建议 18:00-19:00
- 学习强度：${req.intensity === "intensive" ? "高强度冲刺" : req.intensity === "light" ? "轻松调整" : "均衡高效"}
- 考生今日特殊要求：${req.userNote || "无特殊限制"}
- 当日已完成不可变动时段（请严格避开这些时间段）：${completedStr || "无"}
- 当前备考科目与薄弱点：\n${subjectSummary || "常规四科"}
- 今日待办任务：\n${pendingTaskSummary || "暂无指定待办"}

请返回 JSON：
{
  "rationale": "一句中文说明你的排程思路",
  "blocks": [
    {
      "startTime": "08:00",
      "endTime": "09:00",
      "title": "具体学习内容",
      "subjectCategory": "政治 或 英语 或 数学 或 专业课 或 通用 或 休息",
      "note": "执行要点"
    }
  ]
}`;

  try {
    const rawReply = await callChatCompletion(aiConfig, systemPrompt, userPrompt);
    const parsed = extractJsonBlock<AiScheduleJsonPayload>(rawReply);
    const rawBlocks = Array.isArray(parsed.blocks) ? parsed.blocks : [];
    const allowedCats = new Set(["政治", "英语", "数学", "专业课", "其他", "通用", "休息"]);

    const cleaned: DailyTimeBlock[] = rawBlocks
      .filter(
        (b) =>
          b.startTime &&
          b.endTime &&
          VALID_TIME_RE.test(b.startTime.trim()) &&
          VALID_TIME_RE.test(b.endTime.trim()) &&
          b.title &&
          b.title.trim().length > 0,
      )
      .map((b) => {
        const startTime = padTime(b.startTime!);
        const endTime = padTime(b.endTime!);
        const cat =
          b.subjectCategory && allowedCats.has(b.subjectCategory)
            ? b.subjectCategory
            : "通用";
        return {
          id: generateId("blk"),
          date: req.date,
          startTime,
          endTime,
          title: b.title!.trim(),
          subjectCategory: cat,
          completed: false,
          source: "ai" as const,
          note: b.note?.trim() ?? "",
        };
      })
      .filter((b) => timeToMinutes(b.endTime) > timeToMinutes(b.startTime))
      .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

    // 去重重叠（含避开当日已完成时段），优先保留更早时段
    const completedRanges = (req.existingCompletedBlocks ?? [])
      .filter((b) => b.date === req.date)
      .map((b) => ({
        start: timeToMinutes(b.startTime),
        end: timeToMinutes(b.endTime),
      }));

    const nonOverlapping: DailyTimeBlock[] = [];
    for (const blk of cleaned) {
      const bStart = timeToMinutes(blk.startTime);
      const bEnd = timeToMinutes(blk.endTime);
      const hitsCompleted = completedRanges.some(
        (r) => bStart < r.end && bEnd > r.start,
      );
      if (hitsCompleted) continue;

      const prev = nonOverlapping[nonOverlapping.length - 1];
      if (!prev || bStart >= timeToMinutes(prev.endTime)) {
        nonOverlapping.push(blk);
      }
    }

    if (nonOverlapping.length === 0) {
      throw new Error("大模型未返回合法时间块");
    }

    return {
      blocks: nonOverlapping,
      engine: "ai",
      rationale: parsed.rationale?.trim() || "由本地配置的大模型结合目标院校与个人要求生成。",
    };
  } catch (err) {
    const localFallback = buildLocalDailySchedule(req);
    return {
      ...localFallback,
      warning: `大模型调用失败（${err instanceof Error ? err.message : "接口异常"}），已自动使用本地智能排程引擎生成。`,
    };
  }
}
