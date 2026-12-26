import { calcDaysUntilExam, parseLocalExamDate } from "./examMilestones";
import { errorMessage, redactCredentialText, redactStreamingCredentialText } from "./errorMessage";
import { getTodayStr } from "../db/studySeed";
import type { QuestionBankPack } from "../types/questionBank";
import {
  MISTAKE_REASON_TAGS,
  type AiConfig,
  type SearchConfig,
  type StudyState,
  type SubjectCategory,
} from "../types/study";
import { streamChatCompletion } from "./aiClient";
import { isAiReady } from "./aiConfig";
import {
  generateBankFromMaterial,
  parseImportedBankJson,
} from "./questionBankGenerator";
import type { SearchResourceResult } from "./resourceSearch";
import { fetchResourcePageText } from "./resourcePageText";
import { getSearchPreset } from "./searchConfig";
import type { NavTab } from "../components/Sidebar";


export type CopilotActionType =
  | { kind: "tab"; tab: NavTab; label: string }
  | { kind: "bank_compose"; label: string }
  | {
      kind: "add_task";
      title: string;
      subjectCategory: SubjectCategory | "通用";
      estimatedMinutes: number;
      label: string;
    }
  | {
      kind: "modal";
      modal:
        | "guide"
        | "target"
        | "ai_config"
        | "search_config"
        | "backup";
      label: string;
    };

export interface CopilotTurnResult {
  reply: string;
  actions: CopilotActionType[];
  interrupted?: boolean;
  searchResults?: SearchResourceResult[];
  searchQueryUsed?: string;
  draftBank?: QuestionBankPack;
  sourceBadge: "ai" | "local_guide" | "web_search" | "bank_parser";
}

const APP_CAPABILITY_GUIDE = `你是「研路 GradPath」桌面端考研助手的内置 AI 副驾。请用简洁、友好、专业的简体中文回答。
软件现有功能模块与入口：
1. 顶栏「设置 → 新手指南」：5分钟扫盲（学硕/专硕、A/B区、500分结构）、全年9大官方时间节点一键导入日程、5步实操路线。
2. 我的信息（profile）：填写本科背景、英语/数学基础、区域与预算偏好，生成冲/稳/保三梯队择校方案。
3. 院校与择校：在「我的志愿池」（overview）管理目标及分数线，在「全国院校与专业库」（directory）查高校官网、院校代码和专业代码。
4. 考试科目（subjects）：同步目标考纲，在「套卷与模考台账」管理成绩。学习资料（materials）：导入书单、管理 PDF 和讲义。
5. 资料搜索（search）：支持 GitHub 免Key开源库、博查、Tavily、Serper、Brave、SearXNG 全网搜真题大纲。
6. 刷题题库（bank）：支持专项刷题、限时模考（倒计时/答题卡/批量导错题）、以及「制题与组卷中心」（资料生题、跨年真题拼卷、AI 仿写组卷和 A4 PDF 导出）。
7. 错题本（侧栏「错题与翻卡」，mistakes）：艾宾浩斯到期复习和沉浸翻卡（Space 翻面、123 评级）。
8. 复习日程（schedule）：倒推备考阶段周规划、每日时间块、番茄钟与离线白噪音自习室（雨声/图书馆/棕噪/微风）。
9. 复试与调剂（retest）：初试查分诊断、A/B区参考国家线对比、复试材料清单、联系导师邮件/英文自我介绍模板、B区调剂选校。
10. 顶栏「设置 → 备份与同步」（backup）：支持坚果云/AList/NAS 等 WebDAV 同步及本地同步盘文件夹（OneDrive/iCloud）防冲突自动同步。`;

interface LocalRule {
  keywords: string[];
  reply: string;
  actions: CopilotActionType[];
}

const LOCAL_FEATURE_RULES: LocalRule[] = [
  {
    keywords: ["新手", "零基础", "怎么用", "从哪开始", "不会", "入门", "流程", "路线"],
    reply:
      "如果你刚开始准备考研，建议先打开「设置 → 新手指南」花 5 分钟看懂学硕/专硕、A/B 区与全年 9 大报名时间节点；接着去「我的信息」填写个人背景生成冲/稳/保院校梯队，确定目标后系统会自动同步科目和每日计划。",
    actions: [
      { kind: "modal", modal: "guide", label: "打开设置 · 新手指南" },
      { kind: "tab", tab: "profile", label: "去填写我的信息" },
    ],
  },
  {
    keywords: ["组卷", "拼卷", "导出pdf", "pdf", "模拟卷", "试卷", "仿写"],
    reply:
      "打开「刷题题库 → 制题与组卷中心 → 跨年真题拼卷 / AI 仿写组卷」，你可以批量上传 1–5 份历年真题 PDF 或勾选本地题库，选择跨年均衡拼卷或 AI 分析规律仿写整卷，组好后点击「导出 A4 笔试 PDF」即可直接下载排版好的 .pdf 文件。",
    actions: [{ kind: "bank_compose", label: "进入制题与组卷中心" }],
  },
  {
    keywords: ["模考", "倒计时", "限时", "考试"],
    reply:
      "进入「刷题题库」后，在任意题包卡片上点击「限时模考」，即可设置时长并开启倒计时、标星待查答题卡、自动交卷诊断，还能把错题一键批量导入错题本、成绩同步计入「考试科目 → 套卷与模考台账」。",
    actions: [{ kind: "tab", tab: "bank", label: "去题库开启限时模考" }],
  },
  {
    keywords: ["同步", "webdav", "坚果云", "alist", "nas", "云盘", "备份", "多设备"],
    reply:
      "打开顶栏「设置 → 备份与同步」，支持 2 种免费方案：1) WebDAV（内置坚果云 3 步应用密码引导、AList、私有 NAS、Koofr）；2) 本地同步盘文件夹（OneDrive / iCloud / 坚果云同步盘）。同步数据排除 API Key 和 WebDAV 密码，并支持冲突检测与本地回滚快照。",
    actions: [{ kind: "modal", modal: "backup", label: "打开设置 · 备份与同步" }],
  },
  {
    keywords: ["错题", "翻卡", "背诵", "艾宾浩斯", "记忆"],
    reply:
      "在侧栏「错题与翻卡」打开错题本，即可开启「沉浸翻卡背诵」，支持键盘 Space 翻面、按 1（没记住）/ 2（模糊）/ 3（已掌握）自动计算艾宾浩斯下次复习时间。",
    actions: [{ kind: "tab", tab: "mistakes", label: "前往错题本" }],
  },
  {
    keywords: ["白噪音", "番茄", "日程", "周规划", "计划", "倒推"],
    reply:
      "在「复习日程」页面可以一键按距初试天数自动生成当前阶段（基础/强化/真题/冲刺）的本周任务；页面右侧与侧栏联动番茄钟，并内置纯本地合成的雨声/图书馆/棕噪/微风白噪音自习室。",
    actions: [{ kind: "tab", tab: "schedule", label: "前往复习日程" }],
  },
  {
    keywords: ["复试", "调剂", "查分", "国家线", "导师", "自我介绍"],
    reply:
      "在「复试与调剂」中，可以录入初试各科成绩自动对比 A/B 区参考国家线与目标校线，勾选复试资格审查清单、一键生成联系导师自荐信与英文自我介绍，还能直接筛选 B 区调剂备选高校。",
    actions: [{ kind: "tab", tab: "retest", label: "前往复试与调剂" }],
  },
  {
    keywords: ["择校", "院校", "专业代码", "官网", "校徽", "分数线"],
    reply:
      "你可以在「我的信息」通过个人资历智能匹配冲/稳/保院校；也可以在「院校与择校 → 全国院校与专业库」查询全国高校官网、5 位院校代码和 14 大学科门类考研专业代码。",
    actions: [
      { kind: "tab", tab: "profile", label: "我的信息智能择校" },
      { kind: "tab", tab: "directory", label: "查院校与专业代码" },
    ],
  },
  {
    keywords: ["ai", "deepseek", "ollama", "api", "模型", "密钥", "搜索设置"],
    reply:
      "在顶栏「设置 → AI 服务」可配置 DeepSeek、通义千问、Kimi 或本地 Ollama 模型；在「设置 → 搜索」可切换免 Key 的 GitHub 开源库，或配置博查、Tavily、Serper 等全网搜索引擎。",
    actions: [
      { kind: "modal", modal: "ai_config", label: "打开设置 · AI 服务" },
      { kind: "modal", modal: "search_config", label: "打开设置 · 搜索" },
    ],
  },
];

function inferSubjectCategoryFromText(text: string): SubjectCategory {
  if (/政治|马原|毛中特|史纲|思修|肖四|肖八|腿姐/.test(text)) return "政治";
  if (/英语|阅读|完形|翻译|作文|词汇|英一|英二/.test(text)) return "英语";
  if (/数学|高数|线代|概率|数一|数二|数三|396/.test(text)) return "数学";
  return "专业课";
}

function shouldSearchExternalBank(prompt: string): boolean {
  const lower = prompt.toLowerCase();
  const hasSearchVerb = /搜|找|查|下载|获取|导入|推荐/.test(prompt);
  const hasBankNoun = /题库|真题|题目|刷题|模拟题|试题|开源题|github/.test(lower);
  const isHowToAsk = /怎么|如何|在哪|哪里|为什么|教程|无法/.test(prompt);
  if (hasSearchVerb && hasBankNoun) return true;
  // 如直接输入 "408 数据结构题库" / "考研政治开源题库"（非询问软件用法）
  if (!isHowToAsk && /(?:题库|开源题)/.test(lower) && prompt.trim().length <= 36) {
    return true;
  }
  return false;
}

function looksLikePastedQuestions(prompt: string): boolean {
  const trimmed = prompt.trim();
  if (trimmed.length < 90) return false;
  if (/^\s*\{[\s\S]*"questions"[\s\S]*\}\s*$/.test(trimmed)) return true;
  const hasNumbers = /(?:^|\n)\s*(?:\d{1,2}[.、．)]|[（(]\d{1,2}[）)])/.test(trimmed);
  const hasOptions = /(?:A[.、．]|B[.、．]|答案[:：]|解析[:：])/.test(trimmed);
  return hasNumbers && hasOptions;
}

function extractSearchKeywords(prompt: string): string {
  const cleaned = prompt
    .replace(
      /帮我|请|能不能|可以|查找|搜索|找一下|搜一下|查一下|外部的?|其他的?|开源的?|免费的?|网上的?|题库|题目|试题|真题|并导入|导入到软件内?|导入|推荐/g,
      " ",
    )
    .replace(/(?:^|\s)[搜找查](?=\s|$)/g, " ")
    .replace(/^[搜找查]+(?=[A-Za-z0-9\u4e00-\u9fa5])/, "")
    .replace(/[，。？！,.?!]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "考研 408";
  // 最多保留前 2 个核心词，避免 GitHub Search 全词 AND 匹配过窄导致 0 结果
  return cleaned.split(" ").slice(0, 2).join(" ");
}

function buildEffectiveSearchConfig(config: SearchConfig): {
  cfg: SearchConfig;
  fallbackToGithub: boolean;
} {
  const preset = getSearchPreset(config.provider);
  if (!preset.requiresKey || config.apiKey.trim()) {
    return { cfg: config, fallbackToGithub: false };
  }
  return {
    cfg: {
      ...config,
      provider: "github",
      providerLabel: "GitHub 开源考研库（免 Key 自动降级）",
      endpoint: "https://api.github.com/search/repositories",
      apiKey: "",
    },
    fallbackToGithub: true,
  };
}

export const MAX_COPILOT_STUDY_CONTEXT = 1_000;
const clip = (text: string, max: number) => {
  const compact = text.replace(/\s+/g, " ").trim();
  return compact.length > max ? `${compact.slice(0, max - 1)}…` : compact;
};

function buildCopilotWeaknessSummary(studyState: StudyState): string {
  const recentMistakes = studyState.mistakes.filter((mistake) => mistake.mastery !== "mastered")
    .sort((a, b) => (b.updatedAt || b.createdAt || "").localeCompare(a.updatedAt || a.createdAt || ""));
  const weakness = studyState.subjects.map((subject) => ({
    name: subject.name,
    remaining: subject.topics.filter((topic) => topic.status !== "mastered").length,
    total: subject.topics.length,
    mistakes: recentMistakes.filter((mistake) => mistake.subjectCategory === subject.category).length,
  })).filter((subject) => subject.remaining || subject.mistakes)
    .sort((a, b) => b.mistakes - a.mistakes || b.remaining / (b.total || 1) - a.remaining / (a.total || 1))
    .slice(0, 4);
  const lines = weakness.length
    ? [`薄弱科目：${weakness.map((subject) =>
      `${clip(subject.name, 30)}（未掌握知识点 ${subject.remaining}/${subject.total}，未攻克错题 ${subject.mistakes}）`,
    ).join("；")}`]
    : [];
  for (const mistake of recentMistakes.slice(0, 5)) {
    const reason = mistake.reasonTags.join("、") || mistake.chapter || "未标注";
    lines.push(`- ${mistake.subjectCategory} · ${clip(mistake.chapter || "未分类知识点", 32)} · ${clip(reason, 38)}：${clip(mistake.question, 110)}`);
  }
  return redactCredentialText(lines.join("\n")).slice(0, MAX_COPILOT_STUDY_CONTEXT);
}

export function buildStudyDiagnosticContext(studyState: StudyState, today = getTodayStr()) {
  const dueMistakes = studyState.mistakes.filter(
    (m) => m.mastery !== "mastered" && m.nextReviewDate <= today,
  );
  const pendingTodayTasks = studyState.tasks.filter(
    (t) => !t.completed && t.date <= today,
  );
  const pendingBlocks = studyState.dailyBlocks.filter((b) => b.date === today && !b.completed);
  const retestDone = studyState.retestPrep.checklist.filter((c) => c.done).length;
  const retestTotal = studyState.retestPrep.checklist.length;

  const reasonCounts = MISTAKE_REASON_TAGS.map((tag) => ({
    tag,
    count: studyState.mistakes.filter((m) => m.reasonTags.includes(tag)).length,
  })).sort((a, b) => b.count - a.count);
  const topReason = reasonCounts[0]?.count > 0 ? reasonCounts[0] : null;

  const localToday = parseLocalExamDate(today);
  const daysLeft = localToday && calcDaysUntilExam(studyState.examTarget.date, localToday);
  const countdown = daysLeft === null ? "待设有效日期" : `${Math.max(0, daysLeft)} 天`;

  const lines: string[] = [];
  if (!studyState.activeGoal) {
    lines.push("1) 尚未设定主目标院校：建议先完成「我的信息」智能择校或直接设定意向院校，系统才会同步你的专属考纲。");
  } else {
    lines.push(`1) 距「${studyState.examTarget.label}」初试倒计时：${countdown}，主目标已锁定。`);
  }

  if (dueMistakes.length > 0) {
    lines.push(
      `2) 今日有 ${dueMistakes.length} 道艾宾浩斯到期错题待复盘${
        topReason ? `（全库最高频错因：「${topReason.tag}」${topReason.count} 题）` : ""
      }，建议优先用翻卡背诵消化。`,
    );
  } else {
    lines.push(`2) 今日到期错题已清空（全库共 ${studyState.mistakes.length} 道）。`);
  }

  if (pendingBlocks.length > 0 || pendingTodayTasks.length > 0) {
    lines.push(
      `3) 今日剩余安排：时间块 ${pendingBlocks.length} 个、待办任务 ${pendingTodayTasks.length} 项。`,
    );
  } else {
    lines.push("3) 今日日程暂无待办：可前往「复习日程」按当前阶段生成本周任务。");
  }

  if (studyState.questionBanks.length > 0) {
    lines.push(
      `4) 现有 ${studyState.questionBanks.length} 套刷题题包，可随时开启限时模考或拼卷导出 A4 PDF；复试准备清单已完成 ${retestDone}/${retestTotal} 项。`,
    );
  }

  const actions: CopilotActionType[] = [];
  if (dueMistakes.length > 0) {
    const firstSubject = dueMistakes[0].subjectCategory;
    actions.push({
      kind: "add_task",
      title: `复盘 ${dueMistakes.length} 道到期错题（重点：${topReason?.tag ?? firstSubject}）`,
      subjectCategory: firstSubject,
      estimatedMinutes: Math.min(60, Math.max(20, dueMistakes.length * 5)),
      label: `一键加入今日待办：复盘 ${dueMistakes.length} 道到期错题`,
    });
    actions.push({ kind: "tab", tab: "mistakes", label: "前往错题本" });
  } else if (!studyState.activeGoal) {
    actions.push({ kind: "tab", tab: "profile", label: "去填写我的信息" });
    actions.push({ kind: "modal", modal: "guide", label: "打开设置 · 新手指南" });
  } else {
    actions.push({
      kind: "add_task",
      title: `完成 1 套${studyState.subjects[0]?.category ?? "专业课"}专项刷题与复盘`,
      subjectCategory: studyState.subjects[0]?.category ?? "专业课",
      estimatedMinutes: 45,
      label: "一键加入今日待办：专项刷题 45 分钟",
    });
    actions.push({ kind: "tab", tab: "schedule", label: "前往复习日程" });
  }

  const weaknessSummary = buildCopilotWeaknessSummary(studyState);
  return {
    weaknessSummary,
    summaryText: `主目标=${studyState.activeGoal ? "已设定" : "未设定"}，距初试=${countdown}，到期错题=${dueMistakes.length}道${topReason ? `（最高频错因:${topReason.tag}）` : ""}，今日剩余待办=${pendingTodayTasks.length}项，剩余时间块=${pendingBlocks.length}个，复试清单=${retestDone}/${retestTotal}`,
    diagnosticReply: `结合你的实时备考数据，今日建议按以下优先级推进：\n${lines.join("\n")}${weaknessSummary ? `\n\n${weaknessSummary}` : ""}`,
    recommendedActions: actions,
  };
}

function parseExplicitAddTaskCommand(prompt: string): CopilotActionType | null {
  const m = prompt.match(
    /^(?:帮我|请)?(?:加|添加|创建|新增|记)(?:个|一条)?(?:今日)?(?:待办|任务|日程)\s*[:：]?\s*(.+)$/,
  );
  if (!m || !m[1]) return null;
  const rawTitle = m[1].trim().replace(/[。！!]+$/, "");
  if (rawTitle.length < 2) return null;
  const cat = inferSubjectCategoryFromText(rawTitle);
  return {
    kind: "add_task",
    title: rawTitle,
    subjectCategory: /政治|英语|数学|专业课/.test(rawTitle) ? cat : "通用",
    estimatedMinutes: 40,
    label: `确认添加到今日日程：「${rawTitle.slice(0, 18)}」`,
  };
}

function shouldRunPersonalDiagnostic(prompt: string): boolean {
  return /(?:今天|今日|现在).*(?:复习什么|学什么|怎么学|干什么|做什么|建议|安排)|分析.*(?:复习|进度|薄弱|错题)|备考诊断/.test(
    prompt,
  );
}

const TAB_LABELS: Record<NavTab, string> = {
  dashboard: "备考总览", profile: "我的信息择校", overview: "我的志愿池", directory: "全国院校与专业库",
  subjects: "考试科目", materials: "学习资料", search: "资料搜索", bank: "刷题题库",
  mistakes: "错题本", schedule: "复习日程", retest: "复试与调剂",
};
const MODAL_LABELS = {
  guide: "打开设置 · 新手指南", target: "设定意向院校", ai_config: "打开设置 · AI 服务",
  search_config: "打开设置 · 搜索", backup: "打开设置 · 备份与同步",
};
const ACTION_FENCE = "```gradpath-actions";
const CLOSED_ACTION_BLOCK = /^```gradpath-actions[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*(?:\r?\n|$)/;

function actionFenceStart(text: string) {
  // A dedicated fence is metadata only when it starts its own line.
  if (text.startsWith(ACTION_FENCE)) return 0;
  const match = text.lastIndexOf("\n" + ACTION_FENCE);
  return match === -1 ? -1 : match + 1;
}

function pendingActionFenceStart(text: string, start: number) {
  const lineStart = text.lastIndexOf("\n") + 1;
  if (start >= 0) {
    const closed = CLOSED_ACTION_BLOCK.exec(text.slice(start));
    if (!closed) return start;
    if (lineStart < start + closed[0].length) return -1;
  }
  const tail = text.slice(lineStart).replace(/\r$/, "");
  return tail && ACTION_FENCE.startsWith(tail) ? lineStart : -1;
}

export function previewCopilotReply(text: string, secrets: string[]): string {
  const start = actionFenceStart(text);
  const fence = start >= 0 ? start : pendingActionFenceStart(text, start);
  return redactStreamingCredentialText(fence >= 0 ? text.slice(0, fence) : text, secrets);
}

export function parseCopilotReply(text: string, secrets: string[], truncated = false): Pick<CopilotTurnResult, "reply" | "actions" | "searchQueryUsed"> {
  const redact = (value: string) => truncated
    ? redactStreamingCredentialText(value, secrets, 4) : redactCredentialText(value, secrets);
  const start = actionFenceStart(text);
  const pending = truncated ? pendingActionFenceStart(text, start) : -1;
  const unchanged = { reply: redact(pending >= 0 ? text.slice(0, pending).trimEnd() : text), actions: [] };
  if (pending >= 0) return unchanged;
  if (start < 0) return unchanged;
  const fence = CLOSED_ACTION_BLOCK.exec(text.slice(start));
  if (!fence || text.slice(start + fence[0].length).trim()) return unchanged;
  let metadata: unknown;
  try {
    metadata = JSON.parse(fence[1]);
  } catch {
    return unchanged;
  }
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return unchanged;
  const info = metadata as Record<string, unknown>;
  const actions: CopilotActionType[] = [];
  const tabs = info.recommendedTabs;
  if (Array.isArray(tabs)) {
    for (const tab of [...new Set(tabs)].filter((value): value is NavTab =>
      typeof value === "string" && Object.prototype.hasOwnProperty.call(TAB_LABELS, value)).slice(0, 2)) {
      actions.push({ kind: "tab", tab, label: TAB_LABELS[tab] });
    }
  }
  const modals = info.recommendedModals;
  if (Array.isArray(modals)) {
    const modal = modals.find((value): value is keyof typeof MODAL_LABELS =>
      typeof value === "string" && Object.prototype.hasOwnProperty.call(MODAL_LABELS, value));
    if (modal) actions.push({ kind: "modal", modal, label: MODAL_LABELS[modal] });
  }
  const suggested = info.suggestSearchQuery;
  const safeQuery = typeof suggested === "string" ? redactCredentialText(suggested.trim(), secrets) : "";
  return {
    reply: redact(text.slice(0, start).trimEnd()),
    actions,
    searchQueryUsed: safeQuery && safeQuery.length <= 160 && !safeQuery.includes("[已隐藏]") ? safeQuery : undefined,
  };
}

export async function runCopilotTurn(params: {
  activeTab?: NavTab;
  userInput: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  studyState: StudyState;
  aiConfig: AiConfig;
  searchConfig: SearchConfig;
  includeStudyDetails?: boolean;
  signal?: AbortSignal;
  onDelta?: (safeText: string, finalize: () => string) => void;
}): Promise<CopilotTurnResult> {
  const { userInput, history, studyState, aiConfig, searchConfig } = params;
  const rawInput = userInput.trim();
  const secrets = [aiConfig.apiKey, searchConfig.apiKey];
  const trimmed = redactCredentialText(rawInput, secrets);
  params.signal?.throwIfAborted();

  // 1. 直接粘贴了标准题库 JSON 或大段题目文本 → 直接解析成预览题包
  if (looksLikePastedQuestions(rawInput)) {
    const jsonAttempt = parseImportedBankJson(rawInput);
    if (jsonAttempt.packs.length > 0) {
      const firstPack = jsonAttempt.packs[0];
      return {
        reply: `已识别到标准题库 JSON「${firstPack.title}」，共 ${firstPack.questions.length} 道题，确认无误后点击下方按钮即可直接入库开刷。`,
        actions: [{ kind: "tab", tab: "bank", label: "前往刷题题库" }],
        draftBank: firstPack,
        sourceBadge: "bank_parser",
      };
    }

    const cat = inferSubjectCategoryFromText(trimmed);
    const gen = await generateBankFromMaterial({
      title: `聊天框导入 · ${cat}题库`,
      subjectCategory: cat,
      sourceSummary: "来自 AI 副驾聊天框直接粘贴文本解析",
      selectedChapters: [],
      referenceText: trimmed,
      referenceImages: [],
      questionCount: 15,
      types: ["single", "multiple", "short"],
      difficulty: "medium",
      aiConfig,
      preferAi: isAiReady(aiConfig),
      extractMode: "parse_existing_questions",
    }, params.signal);
    return {
      reply: `已从你粘贴的文本中提取/整理出 ${gen.pack.questions.length} 道「${cat}」题目（${gen.statsSummary}），点击下方按钮即可一键加入题库！`,
      actions: [{ kind: "tab", tab: "bank", label: "前往刷题题库" }],
      draftBank: gen.pack,
      sourceBadge: "bank_parser",
    };
  }

  // 2. 明确要求搜索外部题库
  if (shouldSearchExternalBank(trimmed)) {
    const subjectQuery = extractSearchKeywords(trimmed);
    const { cfg, fallbackToGithub } = buildEffectiveSearchConfig(searchConfig);
    try {
      const { executeResourceSearch } = await import("./resourceSearch");
      let res = await executeResourceSearch(cfg, {
        subject: subjectQuery,
        category: "open_bank",
        yearRange: "5y",
        preferPdf: false,
        onlyTrusted: false,
      }, params.signal);

      // 多词检索为 0 条时，自动用第一个核心词放宽重搜（如 "408 数据结构" -> "408"）
      if (res.results.length === 0 && subjectQuery.includes(" ")) {
        const primaryTerm = subjectQuery.split(" ")[0];
        if (primaryTerm) {
          res = await executeResourceSearch(cfg, {
            subject: primaryTerm,
            category: "open_bank",
            yearRange: "5y",
            preferPdf: false,
            onlyTrusted: false,
          }, params.signal);
        }
      }

      const topHits = res.results.slice(0, 5);
      const fallbackNote = fallbackToGithub
        ? `（当前「${searchConfig.providerLabel}」未填密钥，已自动为你切换为免 Key 的 GitHub 开源考研库检索）`
        : "";

      if (topHits.length === 0) {
        return {
          reply: `暂时没有搜到与「${subjectQuery}」直接匹配的公开题库结果${fallbackNote}。你可以换个更具体的科目关键词（例如「408 数据结构」「考研政治 马原」），或点击下方前往「资料搜索」调整搜索引擎后查找。`,
          actions: [
            { kind: "tab", tab: "search", label: "打开资料搜索页" },
            { kind: "modal", modal: "search_config", label: "配置搜索引擎 API" },
          ],
          sourceBadge: "web_search",
        };
      }

      return {
        reply: `已为你检索到 ${topHits.length} 个与「${subjectQuery}」相关的公开题库/资料源${fallbackNote}。点击下方任意结果的「抓取并导入题库」，我会拉取页面文本并自动解析成可刷题包（注：需登录或付费的封闭网站无法直接抓取）。`,
        actions: [{ kind: "tab", tab: "search", label: "去完整资料搜索页" }],
        searchResults: topHits,
        searchQueryUsed: subjectQuery,
        sourceBadge: "web_search",
      };
    } catch (err) {
      params.signal?.throwIfAborted();
      return {
        reply: `${errorMessage("外部搜索暂时受限", err)}。你也可以直接在对话框粘贴外部题目文本或标准题库 JSON，我同样可以帮你一键建库！`,
        actions: [
          { kind: "modal", modal: "search_config", label: "检查搜索 API 配置" },
          { kind: "tab", tab: "bank", label: "手动导入题库" },
        ],
        sourceBadge: "web_search",
      };
    }
  }

  // 2.5 明确要求添加今日待办或请求今日复习诊断
  const explicitTaskAction = parseExplicitAddTaskCommand(trimmed);
  if (explicitTaskAction && explicitTaskAction.kind === "add_task") {
    return {
      reply: `好的！我已为你整理好今日待办：「${explicitTaskAction.title}」（归类：${explicitTaskAction.subjectCategory}，预计 ${explicitTaskAction.estimatedMinutes} 分钟），点击下方按钮即可写入「复习日程」。`,
      actions: [
        explicitTaskAction,
        { kind: "tab", tab: "schedule", label: "查看复习日程" },
      ],
      sourceBadge: "local_guide",
    };
  }

  const diag = buildStudyDiagnosticContext(studyState);
  if (shouldRunPersonalDiagnostic(trimmed) && !isAiReady(aiConfig)) {
    return {
      reply: diag.diagnosticReply,
      actions: diag.recommendedActions,
      sourceBadge: "local_guide",
    };
  }

  // 3. 若配置了外部大模型，走 AI 智能对话路由
  if (isAiReady(aiConfig)) {
    const recentHistory = redactCredentialText(history
      .slice(-6)
      .map((m) => `${m.role === "user" ? "用户" : "助手"}: ${clip(m.content, 500)}`)
      .join("\n"), secrets);

    const userStatusSummary = `当前用户实时数据：${diag.summaryText}，科目=${studyState.subjects.length}门，资料=${studyState.materials.length}份，题库=${studyState.questionBanks.length}套。`;

    let raw = "";
    let failed = false;
    let streamFinished = false;
    const finalize = () => parseCopilotReply(raw, secrets, !streamFinished).reply;
    try {
      await streamChatCompletion(
        aiConfig,
        `${APP_CAPABILITY_GUIDE}

用 Markdown 回答，可用 KaTeX 数学公式，行内用 $...$，独立公式用 $$...$$。需要推荐应用入口或搜索词时，可在末尾单独追加 fenced gradpath-actions 代码块。
块内容是 JSON 对象，可含 recommendedTabs（最多两个上述模块 ID）、recommendedModals（guide、target、ai_config、search_config、backup 之一）和 suggestSearchQuery（仅当用户找外部题库或真题时）。正文直接输出。`,
        redactCredentialText(`${userStatusSummary}${params.includeStudyDetails && diag.weaknessSummary ? `\n${diag.weaknessSummary}` : ""}\n历史对话：\n${recentHistory}\n当前提问：${trimmed}`, secrets),
        {
          signal: params.signal,
          onContent: (part) => {
            params.signal?.throwIfAborted();
            raw += part;
            params.onDelta?.(previewCopilotReply(raw, secrets), finalize);
          },
        },
      );
      streamFinished = true;
    } catch {
      params.signal?.throwIfAborted();
      if (raw) failed = true;
    }
    if (raw) {
      const { reply, actions, searchQueryUsed: suggestedQuery } = parseCopilotReply(raw, secrets, failed);
      if (shouldRunPersonalDiagnostic(trimmed)) {
        const taskSuggestion = diag.recommendedActions.find(
          (a) => a.kind === "add_task",
        );
        if (taskSuggestion) actions.unshift(taskSuggestion);
      }

      let searchResults: SearchResourceResult[] | undefined;
      if (suggestedQuery && !failed) {
        try {
          const { cfg } = buildEffectiveSearchConfig(searchConfig);
          const { executeResourceSearch } = await import("./resourceSearch");
          const sRes = await executeResourceSearch(cfg, {
            subject: suggestedQuery,
            category: "open_bank",
            yearRange: "5y",
            preferPdf: false,
            onlyTrusted: false,
          }, params.signal);
          searchResults = sRes.results.slice(0, 4);
        } catch {
          // 搜索失败不影响 AI 主回复
        }
      }

      params.signal?.throwIfAborted();
      return {
        reply: reply || "模型暂未返回可显示的正文。",
        interrupted: failed && Boolean(reply.trim()),
        actions,
        searchResults,
        searchQueryUsed: suggestedQuery,
        sourceBadge: "ai",
      };
    }
  }

  // 4. 本地意图规则兜底（无需外部 Key）
  const lower = trimmed.toLowerCase();
  for (const rule of LOCAL_FEATURE_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return {
        reply: params.activeTab === "retest" && lower.includes("调剂")
          ? "先在本页录入初试成绩，逐科核对总分和单科线。再到调剂选校区筛选备选院校，逐一核对专业代码、初试科目和调剂公告，记录开放时间。"
          : rule.reply,
        actions: rule.actions.filter(action => action.kind !== "tab" || action.tab !== params.activeTab),
        sourceBadge: "local_guide",
      };
    }
  }

  return {
    reply:
      "你可以这样问我：\n1) 软件用法：如「新手怎么从零开始？」「怎么把真题拼卷导出 PDF？」「坚果云 WebDAV 怎么配？」\n2) 外部搜题：如「帮我搜 408 数据结构开源题库」或「找考研政治马原题库」\n3) 直接建库：把外部复制的多道题目或 JSON 直接粘贴发给我，即可一键导入题库。",
    actions: [
      { kind: "modal", modal: "guide", label: "打开设置 · 新手指南" },
      { kind: "bank_compose", label: "进入制题与组卷中心" },
    ],
    sourceBadge: "local_guide",
  };
}

/** 从外部搜索结果抓取网页文本并解析/生成为可导入的题库包 */
export async function importExternalResourceAsBank(params: {
  result: SearchResourceResult;
  aiConfig: AiConfig;
  signal?: AbortSignal;
}): Promise<{ pack: QuestionBankPack; detail: string }> {
  const { result, aiConfig } = params;
  const fetched = await fetchResourcePageText(result.url, params.signal);
  const rawText = (fetched.text || result.snippet || "").trim();

  if (rawText.length < 30) {
    throw new Error(
      "该页面抓取到的有效正文过少（可能是纯前端渲染、登录墙或防爬限制），建议点开原网页复制题目文本直接贴回本聊天框导入。",
    );
  }

  const jsonParsed = parseImportedBankJson(rawText);
  if (jsonParsed.packs.length > 0) {
    const firstPack = jsonParsed.packs[0];
    return {
      pack: {
        ...firstPack,
        title: firstPack.title || result.title.slice(0, 40),
        origin: "imported",
      },
      detail: `已从「${result.domain}」直接解析标准题库 JSON（${firstPack.questions.length} 题）`,
    };
  }

  const cat: SubjectCategory =
    result.inferredSubjectCategory !== "通用"
      ? result.inferredSubjectCategory
      : inferSubjectCategoryFromText(`${result.title} ${rawText.slice(0, 400)}`);

  const gen = await generateBankFromMaterial({
    title: `${result.title.slice(0, 36)}（外部导入）`,
    subjectCategory: cat,
    sourceSummary: `抓取自外部来源：${result.url}`,
    selectedChapters: [],
    referenceText: rawText.slice(0, 12000),
    referenceImages: [],
    questionCount: 10,
    types: ["single", "multiple", "short"],
    difficulty: "medium",
    aiConfig,
    preferAi: isAiReady(aiConfig),
    extractMode: "auto",
  }, params.signal);

  return {
    pack: {
      ...gen.pack,
      origin: "imported",
    },
    detail: `已抓取「${result.title.slice(0, 24)}」并生成 ${gen.pack.questions.length} 道「${cat}」题目（${gen.statsSummary}）`,
  };
}
