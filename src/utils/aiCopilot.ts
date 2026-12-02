import { getTodayStr } from "../db/studySeed";
import type { QuestionBankPack } from "../types/questionBank";
import {
  MISTAKE_REASON_TAGS,
  type AiConfig,
  type SearchConfig,
  type StudyState,
  type SubjectCategory,
} from "../types/study";
import { callAiJson, isAiReady } from "./aiClient";
import {
  generateBankFromMaterial,
  parseImportedBankJson,
} from "./questionBankGenerator";
import {
  executeResourceSearch,
  fetchResourcePageText,
  getSearchPreset,
  type SearchResourceResult,
} from "./resourceSearch";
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
  searchResults?: SearchResourceResult[];
  searchQueryUsed?: string;
  draftBank?: QuestionBankPack;
  sourceBadge: "ai" | "local_guide" | "web_search" | "bank_parser";
}

const APP_CAPABILITY_GUIDE = `你是「研路 GradPath」桌面端考研助手的内置 AI 副驾。请用简洁、友好、专业的简体中文回答。
软件现有功能模块与入口：
1. 考研新手村（弹窗）：5分钟扫盲（学硕/专硕、A/B区、500分结构）、全年9大官方时间节点一键导入日程、5步实操路线。
2. 我的信息（profile）：填写本科背景、英语/数学基础、区域与预算偏好，生成冲/稳/保三梯队择校方案。
3. 院校总览（overview）& 院校基础资料（directory）：管理目标院校/专业/分数线对比，查询全国178+高校官网、5位院校代码与14大学科专业代码。
4. 考试科目（subjects）& 学习资料（materials）：同步目标考纲，导入PDF/讲义并智能切片。
5. 资料搜索（search）：支持 GitHub 免Key开源库、博查、Tavily、Serper、Brave、SearXNG 全网搜真题大纲。
6. 刷题题库（bank）：支持专项刷题、限时模考（倒计时/答题卡/批量导错题）、以及「智能组卷（跨年真题拼卷 / AI仿写 / 直接导出A4笔试PDF）」。
7. 错题与真题（mistakes）：艾宾浩斯到期复习、沉浸翻卡背诵（Space翻面/123评级）、真题模考分数台账。
8. 复习日程（schedule）：倒推备考阶段周规划、每日时间块、番茄钟与离线白噪音自习室（雨声/图书馆/棕噪/微风）。
9. 复试与调剂（retest）：初试查分诊断、A/B区参考国家线对比、复试材料清单、联系导师邮件/英文自我介绍模板、B区调剂选校。
10. 云同步与备份（backup）：支持坚果云/AList/NAS 等 WebDAV 同步及本地同步盘文件夹（OneDrive/iCloud）防冲突自动同步。`;

interface LocalRule {
  keywords: string[];
  reply: string;
  actions: CopilotActionType[];
}

const LOCAL_FEATURE_RULES: LocalRule[] = [
  {
    keywords: ["新手", "零基础", "怎么用", "从哪开始", "不会", "入门", "流程", "路线"],
    reply:
      "如果你刚开始准备考研，建议先打开「考研新手村 · 路线图」花 5 分钟看懂学硕/专硕、A/B 区与全年 9 大报名时间节点；接着去「我的信息」填写个人背景生成冲/稳/保院校梯队，确定目标后系统会自动同步科目和每日计划。",
    actions: [
      { kind: "modal", modal: "guide", label: "打开考研新手村" },
      { kind: "tab", tab: "profile", label: "去填写我的信息" },
    ],
  },
  {
    keywords: ["组卷", "拼卷", "导出pdf", "pdf", "模拟卷", "试卷", "仿写"],
    reply:
      "在「刷题题库」切换到第 2 个页签「智能组卷（拼卷 / AI 仿写）」，你可以批量上传 1–5 份历年真题 PDF 或勾选本地题库，选择跨年均衡拼卷或 AI 分析规律仿写整卷，组好后点击「导出 A4 笔试 PDF」即可直接下载排版好的 .pdf 文件。",
    actions: [{ kind: "tab", tab: "bank", label: "前往刷题与智能组卷" }],
  },
  {
    keywords: ["模考", "倒计时", "限时", "考试"],
    reply:
      "进入「刷题题库」后，在任意题包卡片上点击「限时模考」，即可设置时长并开启倒计时、标星待查答题卡、自动交卷诊断，还能把错题一键批量导入错题本、成绩同步计入模考台账。",
    actions: [{ kind: "tab", tab: "bank", label: "去题库开启限时模考" }],
  },
  {
    keywords: ["同步", "webdav", "坚果云", "alist", "nas", "云盘", "备份", "多设备"],
    reply:
      "在左下角点击「云同步与备份」，支持 2 种免费方案：1) WebDAV（内置坚果云 3 步应用密码引导、AList、私有 NAS、Koofr）；2) 本地同步盘文件夹（OneDrive / iCloud / 坚果云同步盘）。已自动脱敏 API Key，并支持冲突检测与本地回滚快照。",
    actions: [{ kind: "modal", modal: "backup", label: "打开云同步与备份" }],
  },
  {
    keywords: ["错题", "翻卡", "背诵", "艾宾浩斯", "记忆"],
    reply:
      "进入「错题与真题」页签即可开启「沉浸翻卡背诵」，支持键盘 Space 翻面、按 1（没记住）/ 2（模糊）/ 3（已掌握）自动计算艾宾浩斯下次复习时间。",
    actions: [{ kind: "tab", tab: "mistakes", label: "前往错题翻卡本" }],
  },
  {
    keywords: ["白噪音", "番茄", "日程", "周规划", "计划", "倒推"],
    reply:
      "在「复习日程」页面可以一键按距初试天数自动生成当前阶段（基础/强化/真题/冲刺）的本周任务；右侧与左下角联动番茄钟，并内置纯本地合成的雨声/图书馆/棕噪/微风白噪音自习室。",
    actions: [{ kind: "tab", tab: "schedule", label: "前往复习日程" }],
  },
  {
    keywords: ["复试", "调剂", "查分", "国家线", "导师", "自我介绍"],
    reply:
      "在左侧栏点击「复试与调剂」，可以录入初试四科成绩自动对比 A/B 区参考国家线与目标校线，勾选复试资格审查清单、一键生成联系导师自荐信与英文自我介绍，还能直接筛选 B 区调剂备选高校。",
    actions: [{ kind: "tab", tab: "retest", label: "前往复试与调剂" }],
  },
  {
    keywords: ["择校", "院校", "专业代码", "官网", "校徽", "分数线"],
    reply:
      "你可以在「我的信息」通过个人资历智能匹配冲/稳/保院校；也可以在「院校基础资料」直接查全国高校官网、5 位院校代码和 14 大学科门类考研专业代码。",
    actions: [
      { kind: "tab", tab: "profile", label: "我的信息智能择校" },
      { kind: "tab", tab: "directory", label: "查院校与专业代码" },
    ],
  },
  {
    keywords: ["ai", "deepseek", "ollama", "api", "模型", "密钥", "搜索设置"],
    reply:
      "点击左下角「AI 设置」可配置 DeepSeek、通义千问、Kimi 或本地 Ollama 模型；点击「搜索 API」可切换免 Key 的 GitHub 开源库，或配置博查、Tavily、Serper 等全网搜索引擎。",
    actions: [
      { kind: "modal", modal: "ai_config", label: "打开 AI 设置" },
      { kind: "modal", modal: "search_config", label: "打开搜索 API 设置" },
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

function buildStudyDiagnosticContext(studyState: StudyState) {
  const today = getTodayStr();
  const dueMistakes = studyState.mistakes.filter(
    (m) => m.mastery !== "mastered" && m.nextReviewDate <= today,
  );
  const pendingTodayTasks = studyState.tasks.filter(
    (t) => !t.completed && t.date <= today,
  );
  const pendingBlocks = studyState.dailyBlocks.filter((b) => !b.completed);
  const retestDone = studyState.retestPrep.checklist.filter((c) => c.done).length;
  const retestTotal = studyState.retestPrep.checklist.length;

  const reasonCounts = MISTAKE_REASON_TAGS.map((tag) => ({
    tag,
    count: studyState.mistakes.filter((m) => m.reasonTags.includes(tag)).length,
  })).sort((a, b) => b.count - a.count);
  const topReason = reasonCounts[0]?.count > 0 ? reasonCounts[0] : null;

  const targetDateMs = new Date(`${studyState.examTarget.date}T00:00:00`).getTime();
  const todayMs = new Date(`${today}T00:00:00`).getTime();
  const daysLeft = Number.isNaN(targetDateMs)
    ? 0
    : Math.max(0, Math.ceil((targetDateMs - todayMs) / (1000 * 60 * 60 * 24)));

  const lines: string[] = [];
  if (!studyState.activeGoal) {
    lines.push("1) 尚未设定主目标院校：建议先完成「我的信息」智能择校或直接设定意向院校，系统才会同步你的专属考纲。");
  } else {
    lines.push(`1) 距「${studyState.examTarget.label}」初试还有 ${daysLeft} 天，主目标已锁定。`);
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
    actions.push({ kind: "tab", tab: "mistakes", label: "前往错题翻卡本" });
  } else if (!studyState.activeGoal) {
    actions.push({ kind: "tab", tab: "profile", label: "去填写我的信息" });
    actions.push({ kind: "modal", modal: "guide", label: "打开考研新手村" });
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

  return {
    summaryText: `主目标=${studyState.activeGoal ? "已设定" : "未设定"}，距初试=${daysLeft}天，到期错题=${dueMistakes.length}道${topReason ? `（最高频错因:${topReason.tag}）` : ""}，今日剩余待办=${pendingTodayTasks.length}项，剩余时间块=${pendingBlocks.length}个，复试清单=${retestDone}/${retestTotal}`,
    diagnosticReply: `结合你的实时备考数据，今日建议按以下优先级推进：\n${lines.join("\n")}`,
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

export async function runCopilotTurn(params: {
  userInput: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  studyState: StudyState;
  aiConfig: AiConfig;
  searchConfig: SearchConfig;
}): Promise<CopilotTurnResult> {
  const { userInput, history, studyState, aiConfig, searchConfig } = params;
  const trimmed = userInput.trim();

  // 1. 直接粘贴了标准题库 JSON 或大段题目文本 → 直接解析成预览题包
  if (looksLikePastedQuestions(trimmed)) {
    const jsonAttempt = parseImportedBankJson(trimmed);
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
    });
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
      let res = await executeResourceSearch(cfg, {
        subject: subjectQuery,
        category: "open_bank",
        yearRange: "5y",
        preferPdf: false,
        onlyTrusted: false,
      });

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
          });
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
      return {
        reply: `外部搜索暂时受限：${err instanceof Error ? err.message : String(err)}。你也可以直接在对话框粘贴外部题目文本或标准题库 JSON，我同样可以帮你一键建库！`,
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
    const recentHistory = history
      .slice(-6)
      .map((m) => `${m.role === "user" ? "用户" : "助手"}: ${m.content}`)
      .join("\n");

    const userStatusSummary = `当前用户实时数据：${diag.summaryText}，科目=${studyState.subjects.length}门，资料=${studyState.materials.length}份，题库=${studyState.questionBanks.length}套。`;

    try {
      const aiReply = await callAiJson<{
        reply: string;
        recommendedTabs?: NavTab[];
        recommendedModals?: Array<
          "guide" | "target" | "ai_config" | "search_config" | "backup"
        >;
        suggestSearchQuery?: string;
      }>(
        aiConfig,
        `${APP_CAPABILITY_GUIDE}

请结合用户问题与当前状态回复。
如果你认为用户想找外部资料/题库，可以在 suggestSearchQuery 填上推荐的搜索词。
严格返回 JSON：
{
  "reply": "简洁实用的中文回答（不超过220字）",
  "recommendedTabs": ["可选，从 dashboard/profile/overview/directory/subjects/materials/search/bank/mistakes/schedule/retest 中选最多2个"],
  "recommendedModals": ["可选，从 guide/target/ai_config/search_config/backup 中选最多1个"],
  "suggestSearchQuery": "可选，若用户要搜外部题库或真题则填搜索词，否则留空"
}`,
        `${userStatusSummary}\n历史对话：\n${recentHistory}\n当前提问：${trimmed}`,
      );

      const actions: CopilotActionType[] = [];
      const tabLabelMap: Record<NavTab, string> = {
        dashboard: "备考总览",
        profile: "我的信息择校",
        overview: "院校总览",
        directory: "院校基础资料",
        subjects: "考试科目",
        materials: "学习资料",
        search: "资料搜索",
        bank: "刷题题库",
        mistakes: "错题翻卡本",
        schedule: "复习日程",
        retest: "复试与调剂",
      };
      const modalLabelMap: Record<
        "guide" | "target" | "ai_config" | "search_config" | "backup",
        string
      > = {
        guide: "打开考研新手村",
        target: "设定意向院校",
        ai_config: "打开 AI 设置",
        search_config: "打开搜索 API 设置",
        backup: "打开云同步与备份",
      };

      for (const t of (aiReply.recommendedTabs ?? []).slice(0, 2)) {
        if (tabLabelMap[t]) {
          actions.push({ kind: "tab", tab: t, label: `前往：${tabLabelMap[t]}` });
        }
      }
      for (const m of (aiReply.recommendedModals ?? []).slice(0, 1)) {
        if (modalLabelMap[m]) {
          actions.push({ kind: "modal", modal: m, label: modalLabelMap[m] });
        }
      }
      if (shouldRunPersonalDiagnostic(trimmed)) {
        const taskSuggestion = diag.recommendedActions.find(
          (a) => a.kind === "add_task",
        );
        if (taskSuggestion) actions.unshift(taskSuggestion);
      }

      let searchResults: SearchResourceResult[] | undefined;
      if (aiReply.suggestSearchQuery && aiReply.suggestSearchQuery.trim()) {
        try {
          const { cfg } = buildEffectiveSearchConfig(searchConfig);
          const sRes = await executeResourceSearch(cfg, {
            subject: aiReply.suggestSearchQuery.trim(),
            category: "open_bank",
            yearRange: "5y",
            preferPdf: false,
            onlyTrusted: false,
          });
          searchResults = sRes.results.slice(0, 4);
        } catch {
          // 搜索失败不影响 AI 主回复
        }
      }

      return {
        reply: aiReply.reply || "我已收到你的问题，你可以点击下方按钮直达对应功能区。",
        actions,
        searchResults,
        searchQueryUsed: aiReply.suggestSearchQuery?.trim() || undefined,
        sourceBadge: "ai",
      };
    } catch {
      // AI 调用失败时优雅降级到本地规则引擎
    }
  }

  // 4. 本地意图规则兜底（无需外部 Key）
  const lower = trimmed.toLowerCase();
  for (const rule of LOCAL_FEATURE_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return {
        reply: rule.reply,
        actions: rule.actions,
        sourceBadge: "local_guide",
      };
    }
  }

  return {
    reply:
      "你可以这样问我：\n1) 软件用法：如「新手怎么从零开始？」「怎么把真题拼卷导出 PDF？」「坚果云 WebDAV 怎么配？」\n2) 外部搜题：如「帮我搜 408 数据结构开源题库」或「找考研政治马原题库」\n3) 直接建库：把外部复制的多道题目或 JSON 直接粘贴发给我，即可一键导入题库。",
    actions: [
      { kind: "modal", modal: "guide", label: "打开考研新手村" },
      { kind: "tab", tab: "bank", label: "前往刷题与组卷" },
    ],
    sourceBadge: "local_guide",
  };
}

/** 从外部搜索结果抓取网页文本并解析/生成为可导入的题库包 */
export async function importExternalResourceAsBank(params: {
  result: SearchResourceResult;
  aiConfig: AiConfig;
}): Promise<{ pack: QuestionBankPack; detail: string }> {
  const { result, aiConfig } = params;
  const fetched = await fetchResourcePageText(result.url);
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
  });

  return {
    pack: {
      ...gen.pack,
      origin: "imported",
    },
    detail: `已抓取「${result.title.slice(0, 24)}」并生成 ${gen.pack.questions.length} 道「${cat}」题目（${gen.statsSummary}）`,
  };
}
